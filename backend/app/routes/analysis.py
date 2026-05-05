# threat-model-api/app/routes/analysis.py
"""Routes for threat analysis."""
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.database import get_session
from app.models import (
    Product,
    Node,
    Threat,
    ThreatCase,
    Control,
    Assessment,
    ControlImplementation,
    ObjectType,
    NodePredicateDefinition,
    EdgeSchema,
    EdgePredicateDefinition,
    NodePredicateValue,
)
from app.schemas.assessment import (
    AnalysisResponseEnhanced,
    ThreatAssessmentEnhanced,
    ApplicableCaseEnhanced,
    ControlSummary,
    MatchedCondition,
)
from app.schemas.threat import Threat as ThreatSchema
from app.services.analysis_service import (
    parse_product_yaml,
    yaml_to_graph_state,
    analyze_graph,
    AnalysisResult,
)


router = APIRouter(prefix="/api/v1", tags=["analysis"])


# ============================================================================
# Request/Response Models
# ============================================================================


class AnalysisRequest(BaseModel):
    """Request model for running threat analysis."""

    product_id: UUID = Field(..., description="UUID of the product to analyze")


class ApplicableCase(BaseModel):
    """Details about an applicable threat case."""

    case_id: str
    description: str | None = None
    target_node_ids: list[UUID] = []
    required_controls: list[str] = []
    applicability_reason: str | None = None


class ThreatAssessment(BaseModel):
    """Assessment result for a single threat."""

    threat_id: str
    title: str
    description: str | None = None
    applicable_cases: list[ApplicableCase] = []
    risk_level: str = "unknown"  # low, medium, high, critical


class AnalysisResponse(BaseModel):
    """Response model for threat analysis."""

    product_id: UUID
    product_name: str
    threats: list[ThreatAssessment] = []
    total_applicable_threats: int = 0


# ============================================================================
# Analysis Logic
# ============================================================================


def evaluate_applicability_condition(
    condition: dict | None,
    predicate_values: dict[str, Any],
) -> tuple[bool, str | None]:
    """
    Evaluate an applicability condition against a node's predicate values.

    Returns:
        Tuple of (is_applicable, reason)
    """
    if not condition:
        return True, None

    all_of = condition.get("all_of", [])
    any_of = condition.get("any_of", [])
    none_of = condition.get("none_of", [])

    reasons = []

    # Check all_of conditions - all must be true
    if all_of:
        for item in all_of:
            if isinstance(item, str):
                # Simple predicate key - check if true
                value = predicate_values.get(item)
                if value is not True:
                    return False, f"'{item}' is not satisfied"
                reasons.append(f"'{item}' is true")
            elif isinstance(item, dict):
                # Complex condition - for now, just check predicate keys
                for key, expected_value in item.items():
                    actual_value = predicate_values.get(key)
                    if actual_value != expected_value:
                        return False, f"'{key}' != {expected_value}"
                    reasons.append(f"'{key}' = {expected_value}")

    # Check any_of conditions - at least one must be true
    if any_of:
        any_satisfied = False
        for item in any_of:
            if isinstance(item, str):
                if predicate_values.get(item) is True:
                    any_satisfied = True
                    reasons.append(f"'{item}' is true (any_of)")
                    break
            elif isinstance(item, dict):
                for key, expected_value in item.items():
                    if predicate_values.get(key) == expected_value:
                        any_satisfied = True
                        reasons.append(f"'{key}' = {expected_value} (any_of)")
                        break
        if not any_satisfied:
            return False, "No 'any_of' conditions satisfied"

    # Check none_of conditions - none should be true
    if none_of:
        for item in none_of:
            if isinstance(item, str):
                if predicate_values.get(item) is True:
                    return False, f"'{item}' should not be true"
            elif isinstance(item, dict):
                for key, expected_value in item.items():
                    if predicate_values.get(key) == expected_value:
                        return False, f"'{key}' should not be {expected_value}"

    reason = "; ".join(reasons) if reasons else None
    return True, reason


async def build_matched_conditions(
    session: AsyncSession,
    applicability: dict | None,
    predicate_values: dict[str, Any],
    node_id: str,
    node_name: str,
) -> list[MatchedCondition]:
    """
    Build human-readable matched conditions from applicability rules.

    Args:
        session: Database session
        applicability: The applicability conditions (all_of, any_of)
        predicate_values: The node's predicate values
        node_id: The node's ID
        node_name: The node's display name

    Returns:
        List of MatchedCondition objects with human-readable descriptions
    """
    if not applicability:
        return []

    conditions = []

    # Collect all condition keys from all_of and any_of
    all_keys = set()
    all_of = applicability.get("all_of", [])
    any_of = applicability.get("any_of", [])

    for item in all_of + any_of:
        if isinstance(item, str):
            # Strip scope prefix if present
            key = item.split(".", 1)[-1] if "." in item else item
            all_keys.add(key)
        elif isinstance(item, dict):
            for key in item.keys():
                # Strip scope prefix if present
                clean_key = key.split(".", 1)[-1] if "." in key else key
                all_keys.add(clean_key)

    if not all_keys:
        return []

    # Load predicate definitions for descriptions
    result = await session.execute(
        select(NodePredicateDefinition).where(NodePredicateDefinition.key.in_(all_keys))
    )
    predicate_defs = {p.key: p for p in result.scalars().all()}

    # Build matched conditions
    for key in all_keys:
        pred_def = predicate_defs.get(key)
        if pred_def:
            # Get actual value from node
            value = predicate_values.get(key)
            if value is not None:
                conditions.append(MatchedCondition(
                    predicate_key=key,
                    description=pred_def.description or key,
                    node_id=node_id,
                    node_name=node_name,
                    value=value,
                ))

    return conditions


def get_node_predicate_values(node: Node) -> dict[str, Any]:
    """Get a dictionary of property values for a node.

    Returns dict mapping property KEY to value.
    """
    values = {}
    for pv in node.predicate_values:
        # Get property key from the property definition
        # pv.predicate_definition is loaded via relationship
        if pv.predicate_definition:
            values[pv.predicate_definition.key] = pv.value
    return values


async def analyze_product(
    session: AsyncSession,
    product: Product,
) -> AnalysisResponse:
    """
    Analyze a product for applicable threats.

    This evaluates each threat case against each node in the product
    based on node type and predicate values.
    """
    # Load all threats with their cases AND control_links (via ORM relationship)
    threats_result = await session.execute(
        select(Threat).options(
            selectinload(Threat.cases).selectinload(ThreatCase.control_links)
        ).order_by(Threat.id)
    )
    all_threats = threats_result.scalars().all()

    # Build node property values lookup
    node_data = {}
    for node in product.nodes:
        node_data[node.id] = {
            "node": node,
            "object_type_id": node.object_type_id,
            "predicate_values": get_node_predicate_values(node),
        }

    # Evaluate each threat
    threat_assessments = []
    total_applicable = 0

    for threat in all_threats:
        applicable_cases = []

        for case in threat.cases:
            # Find nodes that match the case's target
            matching_nodes = []

            for node_id, data in node_data.items():
                node = data["node"]
                object_type_id = data["object_type_id"]
                predicate_values = data["predicate_values"]

                # Check if node type matches
                if case.target_node_types:
                    if object_type_id not in case.target_node_types:
                        continue

                # Check applicability conditions
                is_applicable, reason = evaluate_applicability_condition(
                    case.applicability, predicate_values
                )

                if is_applicable:
                    matching_nodes.append((node_id, reason))

            if matching_nodes:
                # Build list of node IDs with reasons
                target_node_ids = [n[0] for n in matching_nodes]
                reasons = [n[1] for n in matching_nodes if n[1]]
                applicability_reason = "; ".join(reasons) if reasons else None

                # Get controls via ORM relationship (control_links)
                case_controls = [link.control_id for link in case.control_links]

                applicable_case = ApplicableCase(
                    case_id=case.id,
                    description=case.description,
                    target_node_ids=target_node_ids,
                    required_controls=case_controls,
                    applicability_reason=applicability_reason,
                )
                applicable_cases.append(applicable_case)

        if applicable_cases:
            # Determine risk level based on number of applicable cases
            # and required controls
            total_controls = sum(
                len(c.required_controls) for c in applicable_cases
            )
            if len(applicable_cases) >= 3:
                risk_level = "high"
            elif len(applicable_cases) >= 2:
                risk_level = "medium"
            elif total_controls > 2:
                risk_level = "medium"
            else:
                risk_level = "low"

            assessment = ThreatAssessment(
                threat_id=threat.id,
                title=threat.title,
                description=threat.description,
                applicable_cases=applicable_cases,
                risk_level=risk_level,
            )
            threat_assessments.append(assessment)
            total_applicable += 1

    return AnalysisResponse(
        product_id=product.id,
        product_name=product.name,
        threats=threat_assessments,
        total_applicable_threats=total_applicable,
    )


# ============================================================================
# POST /api/v1/analysis - Run threat analysis
# ============================================================================


@router.post("/analysis", response_model=AnalysisResponse)
async def run_analysis(
    request: AnalysisRequest,
    session: AsyncSession = Depends(get_session),
):
    """
    Run threat analysis for a product.

    This endpoint evaluates all threat cases against the product's nodes
    and returns a list of applicable threats with risk assessment.
    """
    # Load product with nodes, property values, and property definitions
    result = await session.execute(
        select(Product)
        .options(
            selectinload(Product.nodes)
            .selectinload(Node.predicate_values)
            .selectinload(NodePredicateValue.predicate_definition),
            selectinload(Product.edges),
        )
        .where(Product.id == request.product_id)
    )
    product = result.scalar_one_or_none()

    if not product:
        raise HTTPException(
            status_code=404,
            detail=f"Product '{request.product_id}' not found"
        )

    # Run the analysis
    return await analyze_product(session, product)


# ============================================================================
# GET /api/v1/analysis/{assessment_id} - Get enhanced analysis with coverage
# ============================================================================


@router.get("/analysis/{assessment_id}", response_model=AnalysisResponseEnhanced)
async def get_enhanced_analysis(
    assessment_id: UUID,
    session: AsyncSession = Depends(get_session),
):
    """
    Get enhanced analysis with control coverage for an assessment.

    This endpoint loads an existing assessment and calculates:
    - Applicable threats and cases
    - Control implementation status per case
    - Coverage percentage per threat
    - Overall summary statistics
    """
    # Load the assessment with product
    result = await session.execute(
        select(Assessment)
        .options(
            selectinload(Assessment.product)
            .selectinload(Product.nodes)
            .selectinload(Node.predicate_values)
            .selectinload(NodePredicateValue.predicate_definition),
        )
        .where(Assessment.id == assessment_id)
    )
    assessment = result.scalar_one_or_none()

    if not assessment:
        raise HTTPException(
            status_code=404,
            detail=f"Assessment '{assessment_id}' not found"
        )

    product = assessment.product

    # Load control implementations for this assessment with control details
    impl_result = await session.execute(
        select(ControlImplementation)
        .options(selectinload(ControlImplementation.control))
        .where(ControlImplementation.assessment_id == assessment_id)
    )
    implementations = impl_result.scalars().all()

    # Build implementation lookup: (control_id, target_kind, target_id) -> status
    impl_lookup = {}
    for impl in implementations:
        key = (impl.control_id, impl.target_kind, str(impl.target_id) if impl.target_id else None)
        impl_lookup[key] = impl.status

    # Build control lookup with full details
    controls_result = await session.execute(select(Control))
    all_controls = {c.id: c for c in controls_result.scalars().all()}

    # Load all threats with their cases AND control_links (via ORM relationship)
    threats_result = await session.execute(
        select(Threat).options(
            selectinload(Threat.cases).selectinload(ThreatCase.control_links)
        ).order_by(Threat.id)
    )
    all_threats = threats_result.scalars().all()

    # Build node data with predicate values and names
    node_data = {}
    node_id_to_name = {}
    for node in product.nodes:
        node_data[node.id] = {
            "node": node,
            "object_type_id": node.object_type_id,
            "predicate_values": get_node_predicate_values(node),
        }
        node_id_to_name[str(node.id)] = node.name

    # Evaluate each threat and calculate coverage
    threat_assessments = []
    total_required_controls = 0
    total_implemented_controls = 0

    for threat in all_threats:
        applicable_cases = []
        threat_required = 0
        threat_implemented = 0

        for case in threat.cases:
            # Find nodes that match the case's target
            matching_nodes = []

            for node_id, data in node_data.items():
                node = data["node"]
                object_type_id = data["object_type_id"]
                predicate_values = data["predicate_values"]

                # Check if node type matches
                if case.target_node_types:
                    if object_type_id not in case.target_node_types:
                        continue

                # Check applicability conditions
                is_applicable, reason = evaluate_applicability_condition(
                    case.applicability, predicate_values
                )

                if is_applicable:
                    matching_nodes.append((node_id, reason))

            if matching_nodes:
                target_ids = [str(n[0]) for n in matching_nodes]
                target_names = [node_id_to_name.get(tid, tid) for tid in target_ids]
                reasons = [n[1] for n in matching_nodes if n[1]]
                applicability_reason = "; ".join(reasons) if reasons else None

                # Build required controls with full details
                required_controls = []
                impl_status = {}

                # Get controls via ORM relationship (control_links)
                for link in case.control_links:
                    ctrl_id = link.control_id
                    ctrl = all_controls.get(ctrl_id)
                    if ctrl:
                        required_controls.append(ControlSummary(
                            control_id=ctrl.id,
                            title=ctrl.title,
                            description=ctrl.description,
                            control_type=ctrl.control_type,
                            requirement_level=ctrl.requirement_level,
                        ))

                        # Check implementation status for each matching node
                        # Use composite key to store per-node status
                        for target_id in target_ids:
                            key = (ctrl_id, "node", target_id)
                            status = impl_lookup.get(key, "not_implemented")
                            composite_key = f"{ctrl_id}:{target_id}"
                            impl_status[composite_key] = status

                            threat_required += 1
                            total_required_controls += 1
                            if status == "implemented":
                                threat_implemented += 1
                                total_implemented_controls += 1

                # Build matched conditions for each matching node
                all_matched_conditions = []
                for node_id, _ in matching_nodes:
                    node_data_entry = node_data[node_id]
                    node = node_data_entry["node"]
                    matched = await build_matched_conditions(
                        session,
                        case.applicability,
                        node_data_entry["predicate_values"],
                        str(node.id),
                        node.name,
                    )
                    all_matched_conditions.extend(matched)

                applicable_case = ApplicableCaseEnhanced(
                    case_id=case.id,
                    description=case.description,
                    target_kind=case.target_kind,
                    target_ids=target_ids,
                    target_names=target_names,
                    required_controls=required_controls,
                    applicability_reason=applicability_reason,
                    implementation_status=impl_status if impl_status else None,
                    matched_conditions=all_matched_conditions,
                )
                applicable_cases.append(applicable_case)

        if applicable_cases:
            # Determine risk level based on number of applicable cases
            total_required_count = sum(len(c.required_controls) for c in applicable_cases)
            if len(applicable_cases) >= 3:
                risk_level = "high"
            elif len(applicable_cases) >= 2:
                risk_level = "medium"
            elif total_required_count > 2:
                risk_level = "medium"
            else:
                risk_level = "low"

            # Calculate coverage percentage
            if threat_required > 0:
                coverage_percent = int((threat_implemented / threat_required) * 100)
            else:
                coverage_percent = 100  # No controls required means full coverage

            assessment_enhanced = ThreatAssessmentEnhanced(
                threat_id=threat.id,
                title=threat.title,
                description=threat.description,
                examples=threat.examples,
                consequences=threat.consequences,
                applicable_cases=applicable_cases,
                risk_level=risk_level,
                coverage_percent=coverage_percent,
            )
            threat_assessments.append(assessment_enhanced)

    # Build summary
    if total_required_controls > 0:
        overall_coverage = int((total_implemented_controls / total_required_controls) * 100)
    else:
        overall_coverage = 100

    summary = {
        "total_threats": len(threat_assessments),
        "total_required_controls": total_required_controls,
        "total_implemented_controls": total_implemented_controls,
        "overall_coverage_percent": overall_coverage,
        "high_risk_count": sum(1 for t in threat_assessments if t.risk_level == "high"),
        "medium_risk_count": sum(1 for t in threat_assessments if t.risk_level == "medium"),
        "low_risk_count": sum(1 for t in threat_assessments if t.risk_level == "low"),
    }

    # Serialize control implementations
    impl_list = [
        {
            "id": str(impl.id),
            "control_id": impl.control_id,
            "control_title": impl.control.title if impl.control else None,
            "target_kind": impl.target_kind,
            "target_id": str(impl.target_id) if impl.target_id else None,
            "status": impl.status,
            "assessor_notes": impl.assessor_notes,
        }
        for impl in implementations
    ]

    return AnalysisResponseEnhanced(
        assessment_id=assessment.id,
        product_id=product.id,
        product_name=product.name,
        library_version=assessment.library_version,
        threats=threat_assessments,
        control_implementations=impl_list,
        summary=summary,
    )


# ============================================================================
# POST /api/v1/analysis/yaml - Analyze YAML product definition
# ============================================================================


class YamlAnalysisRequest(BaseModel):
    """Request model for YAML-based threat analysis."""
    yaml_content: str = Field(..., description="YAML product definition")


class YamlAnalysisResponse(BaseModel):
    """Response model for YAML-based threat analysis."""
    success: bool = True
    product: dict = {}
    analysis: AnalysisResult = AnalysisResult()
    errors: list[str] = []


@router.post("/analysis/yaml", response_model=YamlAnalysisResponse)
async def analyze_yaml(
    request: YamlAnalysisRequest,
    session: AsyncSession = Depends(get_session),
):
    """
    Analyze a YAML product definition for applicable threats.

    This endpoint:
    1. Parses the YAML product definition
    2. Loads the threat library from the database
    3. Evaluates all threat cases against the product graph
    4. Returns applicable threats with matched conditions and required controls

    The response includes enriched context for each applicable threat:
    - Which threat and case applied
    - Which node/edge triggered it
    - Why it applied (matched conditions)
    - Required controls
    """
    # Parse YAML
    yaml_product, errors = parse_product_yaml(request.yaml_content)
    if errors or not yaml_product:
        return YamlAnalysisResponse(
            success=False,
            errors=errors,
        )

    # Convert to graph state
    graph = yaml_to_graph_state(yaml_product)

    # Load threat library from DB (with control_links for required_controls)
    threats_result = await session.execute(
        select(Threat).options(
            selectinload(Threat.cases).selectinload(ThreatCase.control_links)
        ).order_by(Threat.id)
    )
    all_threats = threats_result.scalars().all()

    # Load property definitions (node and edge predicates)
    node_props_result = await session.execute(select(NodePredicateDefinition))
    edge_props_result = await session.execute(select(EdgePredicateDefinition))

    predicates = {}
    for p in node_props_result.scalars().all():
        predicates[p.key] = {"description": p.description, "type": p.type}
    for p in edge_props_result.scalars().all():
        predicates[p.key] = {"description": p.description, "type": p.type}

    # Load controls
    controls_result = await session.execute(select(Control))
    controls = {
        c.id: {
            "title": c.title,
            "description": c.description,
            "control_type": c.control_type,
            "requirement_level": c.requirement_level,
            "implementations": c.implementations,
        }
        for c in controls_result.scalars().all()
    }

    # Convert threats to dict format for analysis via Pydantic serialization
    threats_dict = []
    for t in all_threats:
        for c in t.cases:
            c._required_controls = [
                {"control_id": link.control_id, "rationale": link.rationale}
                for link in c.control_links
            ]
        dumped = ThreatSchema.model_validate(t).model_dump(exclude_none=True)
        # Transform required_controls from list[dict] to list[str] for analysis service
        for case in dumped.get("cases", []):
            case["required_controls"] = [
                rc["control_id"] for rc in case.get("required_controls", [])
            ]
        threats_dict.append(dumped)

    # Run analysis
    result = await analyze_graph(graph, threats_dict, predicates, controls)

    return YamlAnalysisResponse(
        success=True,
        product={
            "name": yaml_product.product.name,
            "version": yaml_product.product.version,
            "assessor": yaml_product.product.assessor,
        },
        analysis=result,
        errors=[],
    )
