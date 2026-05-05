# threat-model-api/app/routes/threat_library.py
"""Routes for threat library management."""
from datetime import datetime
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.database import get_session
from app.lib.i18n import get_request_locale
from app.services.export_service import ExportService
from app.services.predicate_resolver import resolve_applicability, resolve_prerequisites
from app.services.predicate_validator import (
    validate_case_applicability,
    validate_control_prerequisites,
    ValidationError as PredicateValidationError,
)
from app.services.threat_service import (
    list_threats as svc_list_threats,
    get_threat as svc_get_threat,
    create_threat as svc_create_threat,
    update_threat as svc_update_threat,
    list_threat_cases as svc_list_threat_cases,
    get_threat_case as svc_get_threat_case,
)
from app.services.control_service import (
    list_controls as svc_list_controls,
    get_control as svc_get_control,
    create_control as svc_create_control,
    update_control as svc_update_control,
)
from app.services.library_service import get_stats, get_history
from app.models import (
    Threat,
    ThreatCase,
    ThreatCaseControl,
    Control,
    ObjectType,
    EdgeSchema,
    NodePredicateDefinition,
    EdgePredicateDefinition,
)
from app.schemas.threat import (
    Threat as ThreatSchema,
    ThreatCreate,
    ThreatUpdate,
    ThreatCase as ThreatCaseSchema,
    ThreatCaseCreate,
    ThreatCaseUpdate,
    ThreatSummary,
)
from app.schemas.control import (
    Control as ControlSchema,
    ControlCreate,
    ControlUpdate,
    ControlDetailResponse,
    LinkedCase,
)
from app.schemas.predicate import PredicateResponseSchema
from app.schemas.edge_schema import EdgeSchemaSchema, EdgePredicateSchema
from app.schemas.object_type import ObjectTypeBrief
from app.schemas.threat_library import ThreatLibraryResponse


router = APIRouter(prefix="/api/v1/threat-library", tags=["threat-library"])


async def _get_case_required_controls(
    session: AsyncSession, case_id: str
) -> list[dict]:
    """Fetch required controls from junction table for a threat case."""
    result = await session.execute(
        select(ThreatCaseControl).where(ThreatCaseControl.case_id == case_id)
    )
    links = result.scalars().all()
    return [
        {
            "control_id": link.control_id,
            "rationale": link.rationale,
            **({"applies_to": link.applies_to} if link.applies_to else {}),
        }
        for link in links
    ]


def _enrich_case_with_controls(case: ThreatCase, controls: list[dict]) -> None:
    """Attach junction-table controls to a ThreatCase ORM object for schema validation."""
    case._required_controls = controls


def _build_predicates_list(
    node_props: list[NodePredicateDefinition],
    edge_props: list[EdgePredicateDefinition]
) -> list[dict]:
    """Build predicates list for resolver from property definitions."""
    predicates = []
    for p in node_props:
        predicates.append({
            "key": p.key,
            "title": p.title,
            "description": p.description,
            "value_descriptions": p.value_descriptions,
            "type": p.type,
        })
    for p in edge_props:
        predicates.append({
            "key": p.key,
            "title": p.title,
            "description": p.description,
            "value_descriptions": p.value_descriptions,
            "type": p.type,
        })
    return predicates


async def _get_control_linked_cases(
    session: AsyncSession, control_id: str
) -> list[dict]:
    """Fetch linked cases from junction table for a control."""
    result = await session.execute(
        select(ThreatCaseControl).where(ThreatCaseControl.control_id == control_id)
    )
    links = result.scalars().all()
    return [
        {"case_id": link.case_id, "rationale": link.rationale}
        for link in links
    ]


# ============================================================================
# GET /api/v1/threat-library - Get full threat library
# ============================================================================


@router.get("", response_model=ThreatLibraryResponse)
async def get_threat_library(
    request: Request,
    session: AsyncSession = Depends(get_session),
):
    """Get the full threat library including threats, controls, and edge schemas."""
    lang = get_request_locale(request)

    # Fetch threats with their cases
    threats_result = await session.execute(
        select(Threat).options(selectinload(Threat.cases)).order_by(Threat.id)
    )
    threats = threats_result.scalars().all()

    # Enrich each case with junction table controls
    for t in threats:
        for c in t.cases:
            controls = await _get_case_required_controls(session, c.id)
            _enrich_case_with_controls(c, controls)

    # Fetch controls
    controls_result = await session.execute(select(Control).order_by(Control.id))
    controls = controls_result.scalars().all()

    # Fetch predicates from PredicateDefinitions
    predicates: list[PredicateResponseSchema] = []

    # Node predicates from NodePredicateDefinitions
    node_props_result = await session.execute(
        select(NodePredicateDefinition).order_by(NodePredicateDefinition.key)
    )
    node_props_raw = node_props_result.scalars().all()
    for p in node_props_raw:
        predicates.append(PredicateResponseSchema(
            key=p.key,
            title=p.title,
            description=p.description,
            examples=p.examples,
            value_descriptions=p.value_descriptions,
            type=p.type,
            scope="node",
            allowed_values=p.allowed_values,
            applies_to_object_type_ids=[p.object_type_id],
            applicable_when=p.applicable_when,
        ))

    # Edge predicates from EdgePredicateDefinitions
    edge_props_result = await session.execute(
        select(EdgePredicateDefinition).order_by(EdgePredicateDefinition.key)
    )
    edge_props_raw = edge_props_result.scalars().all()

    # Build edge schema → from/to type lookup for resolving predicate applicability
    edge_schemas_for_lookup_result = await session.execute(
        select(EdgeSchema.id, EdgeSchema.from_object_type_id, EdgeSchema.to_object_type_id)
    )
    edge_schema_types = {
        es_id: (from_type, to_type)
        for es_id, from_type, to_type in edge_schemas_for_lookup_result
    }

    edge_props_by_schema: dict[str, list[str]] = {}
    for p in edge_props_raw:
        from_type, to_type = edge_schema_types.get(p.edge_schema_id, (None, None))
        predicates.append(PredicateResponseSchema(
            key=p.key,
            title=p.title,
            description=p.description,
            examples=p.examples,
            value_descriptions=p.value_descriptions,
            type=p.type,
            scope="edge",
            allowed_values=p.allowed_values,
            applies_to_edges_from=[from_type] if from_type else None,
            applies_to_edges_to=[to_type] if to_type else None,
            applicable_when=p.applicable_when,
        ))
        if p.key not in edge_props_by_schema:
            edge_props_by_schema[p.key] = []
        edge_props_by_schema[p.key].append(p.edge_schema_id)

    # Build predicates list for resolution
    predicates_list = _build_predicates_list(node_props_raw, edge_props_raw)

    # Resolve applicability for each case
    for t in threats:
        for c in t.cases:
            if c.applicability:
                c.resolved_applicability = resolve_applicability(
                    c.applicability, predicates_list, lang
                )

    # Resolve prerequisites for each control
    for ctrl in controls:
        if ctrl.control_prerequisites:
            ctrl.resolved_prerequisites = resolve_prerequisites(
                ctrl.control_prerequisites, predicates_list, lang
            )

    # Fetch edge schemas with properties
    edge_schemas_result = await session.execute(
        select(EdgeSchema)
        .options(selectinload(EdgeSchema.edge_predicate_definitions))
        .order_by(EdgeSchema.id)
    )
    edge_schemas_raw = edge_schemas_result.scalars().all()
    edge_schemas = [
        EdgeSchemaSchema(
            id=es.id,
            from_object_type=es.from_object_type_id,
            to_object_type=es.to_object_type_id,
            description=es.description,
            predicates=[
                EdgePredicateSchema(
                    key=p.key,
                    type=p.type,
                    title=p.title,
                    description=p.description,
                    examples=p.examples,
                    value_descriptions=p.value_descriptions,
                    allowed_values=p.allowed_values,
                )
                for p in es.edge_predicate_definitions
            ],
        )
        for es in edge_schemas_raw
    ]

    # Fetch object types so the frontend can render a dynamic node palette.
    object_types_result = await session.execute(select(ObjectType).order_by(ObjectType.id))
    object_types = object_types_result.scalars().all()

    return ThreatLibraryResponse(
        threats=[ThreatSchema.model_validate(t) for t in threats],
        controls=[ControlSchema.model_validate(c) for c in controls],
        predicates=predicates,
        edge_schemas=edge_schemas,
        object_types=[ObjectTypeBrief.model_validate(ot) for ot in object_types],
    )


# ============================================================================
# THREATS CRUD
# ============================================================================


# ============================================================================
# GET /api/v1/threat-library/threats - List threats
# ============================================================================


@router.get("/threats", response_model=list[ThreatSummary])
async def list_threats(
    session: AsyncSession = Depends(get_session),
):
    """List all threats with summary info."""
    result = await svc_list_threats(session, brief=True)

    return [
        ThreatSummary(
            id=t[0],
            title=t[1],
            description=None,
            case_count=0,  # Brief mode doesn't include cases
        )
        for t in result["threats"]
    ]


# ============================================================================
# POST /api/v1/threat-library/threats - Create threat
# ============================================================================


@router.post("/threats", response_model=ThreatSchema, status_code=201)
async def create_threat(
    threat_data: ThreatCreate, session: AsyncSession = Depends(get_session)
):
    """Create a new threat."""
    # Check if threat already exists
    existing = await session.get(Threat, threat_data.id)
    if existing:
        raise HTTPException(
            status_code=409, detail=f"Threat '{threat_data.id}' already exists"
        )

    # Create new threat
    threat = Threat(
        id=threat_data.id,
        title=threat_data.title,
        description=threat_data.description,
        examples=threat_data.examples,
        consequences=threat_data.consequences,
    )

    session.add(threat)
    await session.commit()

    # Reload with relationships
    result = await session.execute(
        select(Threat)
        .options(selectinload(Threat.cases))
        .where(Threat.id == threat_data.id)
    )
    threat = result.scalar_one()

    # Enrich cases with junction table controls
    for c in threat.cases:
        controls = await _get_case_required_controls(session, c.id)
        _enrich_case_with_controls(c, controls)

    return ThreatSchema.model_validate(threat)


# ============================================================================
# GET /api/v1/threat-library/threats/{id} - Get threat with cases
# ============================================================================


@router.get("/threats/{threat_id}", response_model=ThreatSchema)
async def get_threat(
    threat_id: str,
    request: Request,
    session: AsyncSession = Depends(get_session),
):
    """Get a specific threat with its cases."""
    lang = get_request_locale(request)
    result = await session.execute(
        select(Threat)
        .options(selectinload(Threat.cases))
        .where(Threat.id == threat_id)
    )
    threat = result.scalar_one_or_none()

    if not threat:
        raise HTTPException(status_code=404, detail=f"Threat '{threat_id}' not found")

    # Enrich cases with junction table controls
    for c in threat.cases:
        controls = await _get_case_required_controls(session, c.id)
        _enrich_case_with_controls(c, controls)

    # Fetch predicates for resolution
    node_props = (await session.execute(select(NodePredicateDefinition))).scalars().all()
    edge_props = (await session.execute(select(EdgePredicateDefinition))).scalars().all()
    predicates = _build_predicates_list(node_props, edge_props)

    # Resolve applicability for each case
    for c in threat.cases:
        if c.applicability:
            c.resolved_applicability = resolve_applicability(c.applicability, predicates, lang)

    return ThreatSchema.model_validate(threat)


# ============================================================================
# PUT /api/v1/threat-library/threats/{id} - Update threat
# ============================================================================


@router.put("/threats/{threat_id}", response_model=ThreatSchema)
async def update_threat(
    threat_id: str,
    threat_data: ThreatUpdate,
    session: AsyncSession = Depends(get_session),
):
    """Update a threat."""
    result = await session.execute(
        select(Threat)
        .options(selectinload(Threat.cases))
        .where(Threat.id == threat_id)
    )
    threat = result.scalar_one_or_none()

    if not threat:
        raise HTTPException(status_code=404, detail=f"Threat '{threat_id}' not found")

    # Update only provided fields
    update_data = threat_data.model_dump(exclude_unset=True, exclude_none=True)
    for field, value in update_data.items():
        setattr(threat, field, value)

    await session.commit()

    # Reload with relationships
    result = await session.execute(
        select(Threat)
        .options(selectinload(Threat.cases))
        .where(Threat.id == threat_id)
    )
    threat = result.scalar_one()

    # Enrich cases with junction table controls
    for c in threat.cases:
        controls = await _get_case_required_controls(session, c.id)
        _enrich_case_with_controls(c, controls)

    return ThreatSchema.model_validate(threat)


# ============================================================================
# DELETE /api/v1/threat-library/threats/{id} - Delete threat
# ============================================================================


@router.delete("/threats/{threat_id}", status_code=204)
async def delete_threat(
    threat_id: str,
    session: AsyncSession = Depends(get_session),
):
    """Delete a threat. Cases cascade-delete."""
    threat = await session.get(Threat, threat_id)

    if not threat:
        raise HTTPException(status_code=404, detail=f"Threat '{threat_id}' not found")

    await session.delete(threat)
    await session.commit()

    return Response(status_code=204)


# ============================================================================
# POST /api/v1/threat-library/threats/{id}/cases - Add case to threat
# ============================================================================


@router.post("/threats/{threat_id}/cases", response_model=ThreatCaseSchema, status_code=201)
async def add_threat_case(
    threat_id: str,
    case_data: ThreatCaseCreate,
    session: AsyncSession = Depends(get_session),
):
    """Add a case to a threat."""
    # Check if threat exists
    threat = await session.get(Threat, threat_id)
    if not threat:
        raise HTTPException(status_code=404, detail=f"Threat '{threat_id}' not found")

    # Check if case already exists
    existing_case = await session.get(ThreatCase, case_data.id)
    if existing_case:
        raise HTTPException(
            status_code=409, detail=f"ThreatCase '{case_data.id}' already exists"
        )

    # Validate applicability if provided
    if case_data.applicability:
        try:
            await validate_case_applicability(session, case_data.applicability.model_dump())
        except PredicateValidationError as e:
            raise HTTPException(status_code=400, detail=str(e))

    # Build target fields from ThreatTargetBase
    target = case_data.target
    target_kind = target.kind if target else "node"
    target_node_types = target.node_types if target else None
    target_from_node_types = target.from_node_types if target else None
    target_to_node_types = target.to_node_types if target else None

    # Create new case
    case = ThreatCase(
        id=case_data.id,
        threat_id=threat_id,
        title=case_data.title,
        description=case_data.description,
        target_kind=target_kind,
        target_node_types=target_node_types,
        target_from_node_types=target_from_node_types,
        target_to_node_types=target_to_node_types,
        applicability=case_data.applicability.model_dump() if case_data.applicability else None,
    )

    session.add(case)

    # Create junction table entries for required_controls
    if case_data.required_controls:
        for rc in case_data.required_controls:
            junction = ThreatCaseControl(
                id=f"{case_data.id}::{rc.control_id}",
                case_id=case_data.id,
                control_id=rc.control_id,
                rationale=rc.rationale or "",
                applies_to=rc.applies_to,
            )
            session.add(junction)

    await session.commit()
    await session.refresh(case)

    # Enrich with junction table controls
    controls = await _get_case_required_controls(session, case.id)
    _enrich_case_with_controls(case, controls)

    return ThreatCaseSchema.model_validate(case)


# ============================================================================
# PUT /api/v1/threat-library/threats/{id}/cases/{case_id} - Update case
# ============================================================================


@router.put(
    "/threats/{threat_id}/cases/{case_id}", response_model=ThreatCaseSchema
)
async def update_threat_case(
    threat_id: str,
    case_id: str,
    case_data: ThreatCaseUpdate,
    session: AsyncSession = Depends(get_session),
):
    """Update a threat case."""
    case = await session.get(ThreatCase, case_id)

    if not case or case.threat_id != threat_id:
        raise HTTPException(
            status_code=404, detail=f"ThreatCase '{case_id}' not found for threat '{threat_id}'"
        )

    # Validate applicability if being updated
    update_data = case_data.model_dump(exclude_unset=True, exclude_none=True)
    if "applicability" in update_data and update_data["applicability"]:
        try:
            await validate_case_applicability(session, update_data["applicability"].model_dump())
        except PredicateValidationError as e:
            raise HTTPException(status_code=400, detail=str(e))

    # Handle required_controls separately through junction table
    required_controls_data = update_data.pop("required_controls", None)

    for field, value in update_data.items():
        if field == "applicability" and value is not None:
            value = value.model_dump() if hasattr(value, "model_dump") else value
        setattr(case, field, value)

    # Update junction table entries if required_controls provided
    if required_controls_data is not None:
        # Delete existing junction entries
        existing_links = await session.execute(
            select(ThreatCaseControl).where(ThreatCaseControl.case_id == case_id)
        )
        for link in existing_links.scalars().all():
            await session.delete(link)

        # Create new junction entries
        for rc in required_controls_data:
            junction = ThreatCaseControl(
                id=f"{case_id}::{rc['control_id']}",
                case_id=case_id,
                control_id=rc["control_id"],
                rationale=rc.get("rationale", ""),
                applies_to=rc.get("applies_to"),
            )
            session.add(junction)

    await session.commit()
    await session.refresh(case)

    # Enrich with junction table controls
    controls = await _get_case_required_controls(session, case.id)
    _enrich_case_with_controls(case, controls)

    return ThreatCaseSchema.model_validate(case)


# ============================================================================
# DELETE /api/v1/threat-library/threats/{id}/cases/{case_id} - Delete case
# ============================================================================


@router.delete("/threats/{threat_id}/cases/{case_id}")
async def delete_threat_case(
    threat_id: str,
    case_id: str,
    session: AsyncSession = Depends(get_session),
):
    """Delete a threat case."""
    case = await session.get(ThreatCase, case_id)

    if not case or case.threat_id != threat_id:
        raise HTTPException(
            status_code=404, detail=f"ThreatCase '{case_id}' not found for threat '{threat_id}'"
        )

    await session.delete(case)
    await session.commit()

    # Return 204 No Content on successful deletion
    return Response(status_code=204)


# ============================================================================
# CONTROLS CRUD
# ============================================================================


# ============================================================================
# GET /api/v1/threat-library/controls - List controls
# ============================================================================


@router.get("/controls", response_model=list[ControlSchema])
async def list_controls(
    session: AsyncSession = Depends(get_session),
):
    """List all controls."""
    result = await session.execute(select(Control).order_by(Control.id))
    controls = result.scalars().all()

    return [ControlSchema.model_validate(c) for c in controls]


# ============================================================================
# POST /api/v1/threat-library/controls - Create control
# ============================================================================


@router.post("/controls", response_model=ControlSchema, status_code=201)
async def create_control(
    control_data: ControlCreate, session: AsyncSession = Depends(get_session)
):
    """Create a new control."""
    # Check if control already exists
    existing = await session.get(Control, control_data.id)
    if existing:
        raise HTTPException(
            status_code=409, detail=f"Control '{control_data.id}' already exists"
        )

    # Validate prerequisites if provided
    if control_data.control_prerequisites:
        try:
            await validate_control_prerequisites(session, control_data.control_prerequisites)
        except PredicateValidationError as e:
            raise HTTPException(status_code=400, detail=str(e))

    # Create new control
    control = Control(
        id=control_data.id,
        title=control_data.title,
        description=control_data.description,
        control_type=control_data.control_type,
        requirement_level=control_data.requirement_level,
        control_prerequisites=control_data.control_prerequisites,
        implementations=control_data.implementations,
        notes=control_data.notes,
    )

    session.add(control)
    await session.commit()
    await session.refresh(control)

    return ControlSchema.model_validate(control)


# ============================================================================
# GET /api/v1/threat-library/controls/{id} - Get control
# ============================================================================


@router.get("/controls/{control_id}", response_model=ControlDetailResponse)
async def get_control(
    control_id: str,
    session: AsyncSession = Depends(get_session),
):
    """Get a specific control with linked cases."""
    control = await session.get(Control, control_id)

    if not control:
        raise HTTPException(
            status_code=404, detail=f"Control '{control_id}' not found"
        )

    # Fetch linked cases with rationales
    linked_cases = await _get_control_linked_cases(session, control_id)

    return ControlDetailResponse(
        id=control.id,
        title=control.title,
        description=control.description,
        control_type=control.control_type,
        requirement_level=control.requirement_level,
        control_prerequisites=control.control_prerequisites,
        implementations=control.implementations,
        notes=control.notes,
        linked_cases=[LinkedCase(case_id=lc["case_id"], rationale=lc["rationale"]) for lc in linked_cases],
    )


# ============================================================================
# PUT /api/v1/threat-library/controls/{id} - Update control
# ============================================================================


@router.put("/controls/{control_id}", response_model=ControlSchema)
async def update_control(
    control_id: str,
    control_data: ControlUpdate,
    session: AsyncSession = Depends(get_session),
):
    """Update a control."""
    control = await session.get(Control, control_id)

    if not control:
        raise HTTPException(
            status_code=404, detail=f"Control '{control_id}' not found"
        )

    # Validate prerequisites if being updated
    update_data = control_data.model_dump(exclude_unset=True, exclude_none=True)
    if "control_prerequisites" in update_data and update_data["control_prerequisites"]:
        try:
            await validate_control_prerequisites(session, update_data["control_prerequisites"])
        except PredicateValidationError as e:
            raise HTTPException(status_code=400, detail=str(e))

    for field, value in update_data.items():
        setattr(control, field, value)

    await session.commit()
    await session.refresh(control)

    return ControlSchema.model_validate(control)


# ============================================================================
# DELETE /api/v1/threat-library/controls/{id} - Delete control
# ============================================================================


@router.delete("/controls/{control_id}", status_code=204)
async def delete_control(
    control_id: str,
    session: AsyncSession = Depends(get_session),
):
    """Delete a control."""
    control = await session.get(Control, control_id)

    if not control:
        raise HTTPException(
            status_code=404, detail=f"Control '{control_id}' not found"
        )

    await session.delete(control)
    await session.commit()

    return Response(status_code=204)


# ============================================================================
# GET /api/v1/threat-library/export/markdown - Export as Markdown
# ============================================================================


def _slugify(text: str) -> str:
    """Convert text to markdown anchor slug."""
    slug = text.lower().replace(" ", "-")
    return "".join(c for c in slug if c.isalnum() or c == "-")


def _humanize_key(key: str) -> str:
    """Convert snake_case key to human-readable title."""
    return key.replace("_", " ").title()


def _generate_markdown(
    object_types: list[dict],
    edge_schemas: list[dict],
    threats: list[dict],
    controls: list[dict],
    options: dict[str, Any],
) -> str:
    """Generate compact markdown document with collapsible sections."""
    lines: list[str] = []

    # Build control-to-threats mapping for cross-links
    control_to_threats: dict[str, list[str]] = {}
    for threat in threats:
        for case in threat.get("cases", []):
            for ctrl_ref in case.get("required_controls", []):
                ctrl_id = ctrl_ref["control_id"] if isinstance(ctrl_ref, dict) else ctrl_ref
                if ctrl_id not in control_to_threats:
                    control_to_threats[ctrl_id] = []
                if threat["id"] not in control_to_threats[ctrl_id]:
                    control_to_threats[ctrl_id].append(threat["id"])

    # Title and metadata
    lines.append("# Библиотека угроз")
    lines.append(f"> Версия 3.0.0 | {datetime.now().strftime('%Y-%m-%d')} | MCP-based AI systems")
    lines.append("")

    threat_detail = options.get("threat_detail", "full")
    control_detail = options.get("control_detail", "full")

    # === QUICK REFERENCE: Summary Tables ===
    lines.append("## 📋 Краткий справочник")
    lines.append("")

    # Threat summary table
    if threat_detail != "none":
        total_cases = sum(len(t.get("cases", [])) for t in threats)
        lines.append(f"**Угрозы:** {len(threats)} | **Вариантов:** {total_cases}")
        lines.append("")
        lines.append("| ID | Название | Cases | Контроли |")
        lines.append("|----|----------|-------|----------|")
        for t in threats:
            all_ctrls: set[str] = set()
            for case in t.get("cases", []):
                for ctrl_ref in case.get("required_controls", []):
                    ctrl_id = ctrl_ref["control_id"] if isinstance(ctrl_ref, dict) else ctrl_ref
                    all_ctrls.add(ctrl_id)
            slug = _slugify(f"{t['id']}-{t['title']}")
            ctrl_str = ", ".join(sorted(all_ctrls)) if all_ctrls else "-"
            lines.append(f"| [{t['id']}](#{slug}) | {t['title']} | {len(t.get('cases', []))} | {ctrl_str} |")
        lines.append("")

    # Control summary table
    if control_detail != "none":
        lines.append(f"**Контроли:** {len(controls)}")
        lines.append("")
        lines.append("| ID | Название | Тип | Используется |")
        lines.append("|----|----------|-----|--------------|")
        for c in controls:
            slug = _slugify(c["id"])
            used_in = len(control_to_threats.get(c["id"], []))
            lines.append(f"| [{c['id']}](#{slug}) | {c['title']} | {c.get('control_type', '-')} | {used_in} угроз |")
        lines.append("")

    # === DETAILS: Collapsible sections ===
    lines.append("---")
    lines.append("")
    lines.append("## 📚 Детали")
    lines.append("")

    # Object Types (collapsible)
    if options.get("include_object_types", True) and object_types:
        lines.append("<details>")
        lines.append("<summary><b>🏗️ Архитектурная модель</b></summary>")
        lines.append("")
        lines.append("```")
        lines.append("Agent → MCP Server → Tool → Info System")
        lines.append("```")
        lines.append("")
        for ot in object_types:
            slug = _slugify(ot["id"])
            lines.append(f"### {ot['id']} {{#{slug}}}")
            if ot.get("description"):
                lines.append(ot["description"])
            preds = ot.get("predicates", [])
            if preds:
                lines.append("")
                lines.append("| Предикат | Тип | Описание |")
                lines.append("|----------|-----|----------|")
                for pred in preds:
                    pred_name = _humanize_key(pred["key"])
                    desc = pred.get("description", "")[:80] + "..." if len(pred.get("description", "")) > 80 else pred.get("description", "")
                    lines.append(f"| {pred_name} | {pred['type']} | {desc} |")
                lines.append("")
        lines.append("</details>")
        lines.append("")

    # Edge Schemas (collapsible)
    if options.get("include_edge_schemas", True) and edge_schemas:
        lines.append("<details>")
        lines.append("<summary><b>🔗 Схемы связей</b></summary>")
        lines.append("")
        for es in edge_schemas:
            slug = _slugify(f"{es['from']}-to-{es['to']}")
            lines.append(f"### {es['from']} → {es['to']} {{#{slug}}}")
            if es.get("description"):
                lines.append(es["description"])
            preds = es.get("predicates", [])
            if preds:
                lines.append("")
                lines.append("| Предикат | Тип | Описание |")
                lines.append("|----------|-----|----------|")
                for pred in preds:
                    pred_name = _humanize_key(pred["key"])
                    desc = pred.get("description", "")[:80] + "..." if len(pred.get("description", "")) > 80 else pred.get("description", "")
                    lines.append(f"| {pred_name} | {pred['type']} | {desc} |")
                lines.append("")
        lines.append("</details>")
        lines.append("")

    # Threats with compact case tables
    if threat_detail == "full":
        lines.append("### ⚠️ Угрозы {#угрозы}")
        lines.append("")

        for t in threats:
            slug = _slugify(f"{t['id']}-{t['title']}")
            lines.append(f"#### {t['id']}: {t['title']} {{#{slug}}}")

            # Threat description - shown once
            if t.get("description"):
                lines.append(t["description"])

            # Examples and consequences in collapsible
            if (options.get("include_examples", True) and t.get("examples")) or t.get("consequences"):
                lines.append("<details>")
                lines.append("<summary>Примеры и последствия</summary>")
                lines.append("")
                if t.get("examples"):
                    for ex in t["examples"]:
                        if isinstance(ex, dict):
                            txt = ex.get("description") or ex.get("attack", "")
                        elif isinstance(ex, str):
                            txt = ex
                        else:
                            txt = ""
                        if txt:
                            lines.append(f"- {txt}")
                if t.get("consequences"):
                    lines.append("")
                    lines.append("**Последствия:**")
                    cons = t["consequences"]
                    if isinstance(cons, dict):
                        for key, val in cons.items():
                            lines.append(f"- {_humanize_key(key)}: {val}")
                lines.append("")
                lines.append("</details>")
                lines.append("")

            # Cases as compact table
            cases = t.get("cases", [])
            if cases:
                lines.append("**Варианты:**")
                lines.append("")
                lines.append("| Case | Цель | Условия | Контроли |")
                lines.append("|------|------|---------|----------|")
                for case in cases:
                    case_id = case["id"]
                    # Target
                    target = case.get("target", {})
                    if target.get("kind") == "node" and target.get("node_types"):
                        target_str = ", ".join(target["node_types"])
                    else:
                        target_str = "-"

                    # Applicability (compact)
                    if options.get("include_applicability", True) and case.get("applicability"):
                        all_of = case["applicability"].get("all_of", [])
                        conds = []
                        for cond in all_of:
                            if isinstance(cond, str):
                                prop_name = cond.split(".")[-1] if "." in cond else cond
                                conds.append(_humanize_key(prop_name))
                        cond_str = ", ".join(conds[:2])  # Max 2 conditions
                        if len(conds) > 2:
                            cond_str += f" +{len(conds)-2}"
                    else:
                        cond_str = "-"

                    # Controls (compact)
                    required = case.get("required_controls", [])
                    if required:
                        ctrl_strs = []
                        for ctrl_ref in required:
                            ctrl_id = ctrl_ref["control_id"] if isinstance(ctrl_ref, dict) else ctrl_ref
                            ctrl_strs.append(f"[{ctrl_id}](#{_slugify(ctrl_id)})")
                        ctrl_str = ", ".join(ctrl_strs)
                    else:
                        ctrl_str = "-"

                    lines.append(f"| {case_id} | {target_str} | {cond_str} | {ctrl_str} |")
                lines.append("")

    # Controls (collapsible details)
    if control_detail == "full":
        lines.append("### 🛡️ Контроли {#контроли}")
        lines.append("")

        for c in controls:
            slug = _slugify(c["id"])
            lines.append(f"#### {c['id']}: {c['title']} {{#{slug}}}")

            # Basic info inline
            lines.append(f"`{c.get('control_type', '-')}` | `{c.get('requirement_level', '-')}`")

            if c.get("description"):
                lines.append(c["description"])

            threat_ids = control_to_threats.get(c["id"], [])
            if threat_ids:
                links = [f"[{tid}](#{_slugify(tid)})" for tid in threat_ids]
                lines.append(f"**Используется:** {', '.join(links)}")
            lines.append("")

    return "\n".join(lines)


@router.get("/export/markdown")
async def export_markdown(
    include_object_types: bool = Query(
        True, description="Include ObjectTypes with properties"
    ),
    include_edge_schemas: bool = Query(
        True, description="Include EdgeSchemas with properties"
    ),
    threat_detail: str = Query(
        "full", pattern="^(none|summary|full)$", description="Threat detail level"
    ),
    control_detail: str = Query(
        "full", pattern="^(none|summary|full)$", description="Control detail level"
    ),
    include_applicability: bool = Query(
        True, description="Include applicability conditions"
    ),
    include_examples: bool = Query(True, description="Include threat examples"),
    include_control_matrix: bool = Query(
        True, description="Include threat-control matrix"
    ),
    session: AsyncSession = Depends(get_session),
):
    """Export threat library as markdown document.

    Query parameters control which sections to include and detail level.
    Returns markdown file with download headers.
    """
    options = {
        "include_object_types": include_object_types,
        "include_edge_schemas": include_edge_schemas,
        "threat_detail": threat_detail,
        "control_detail": control_detail,
        "include_applicability": include_applicability,
        "include_examples": include_examples,
        "include_control_matrix": include_control_matrix,
    }

    # Fetch object types with predicates
    object_types_result = await session.execute(
        select(ObjectType)
        .options(selectinload(ObjectType.node_predicate_definitions))
        .order_by(ObjectType.id)
    )
    object_types_raw = object_types_result.scalars().all()
    object_types = [
        {
            "id": ot.id,
            "description": ot.description,
            "predicates": [
                {"key": p.key, "type": p.type, "description": p.description}
                for p in ot.node_predicate_definitions
            ],
        }
        for ot in object_types_raw
    ]

    # Fetch edge schemas with predicates
    edge_schemas_result = await session.execute(
        select(EdgeSchema)
        .options(selectinload(EdgeSchema.edge_predicate_definitions))
        .order_by(EdgeSchema.id)
    )
    edge_schemas_raw = edge_schemas_result.scalars().all()
    edge_schemas = [
        {
            "id": es.id,
            "from": es.from_object_type_id,
            "to": es.to_object_type_id,
            "description": es.description,
            "predicates": [
                {"key": p.key, "type": p.type, "description": p.description}
                for p in es.edge_predicate_definitions
            ],
        }
        for es in edge_schemas_raw
    ]

    # Fetch threats with cases and control_links
    threats_result = await session.execute(
        select(Threat)
        .options(selectinload(Threat.cases).selectinload(ThreatCase.control_links))
        .order_by(Threat.id)
    )
    threats_raw = threats_result.scalars().all()
    threats = [
        {
            "id": t.id,
            "title": t.title,
            "description": t.description,
            "examples": t.examples,
            "consequences": t.consequences,
            "cases": [
                {
                    "id": c.id,
                    "description": c.description,
                    "target": {
                        "kind": c.target_kind,
                        "node_types": c.target_node_types,
                        "from_node_types": c.target_from_node_types,
                        "to_node_types": c.target_to_node_types,
                    },
                    "applicability": c.applicability,
                    "required_controls": [
                        {"control_id": link.control_id, "rationale": link.rationale}
                        for link in c.control_links
                    ],
                }
                for c in t.cases
            ],
        }
        for t in threats_raw
    ]

    # Fetch controls
    controls_result = await session.execute(select(Control).order_by(Control.id))
    controls_raw = controls_result.scalars().all()
    controls = [
        {
            "id": c.id,
            "title": c.title,
            "description": c.description,
            "control_type": c.control_type,
            "requirement_level": c.requirement_level,
        }
        for c in controls_raw
    ]

    # Generate markdown
    markdown = _generate_markdown(
        object_types=object_types,
        edge_schemas=edge_schemas,
        threats=threats,
        controls=controls,
        options=options,
    )

    return Response(
        content=markdown,
        media_type="text/markdown; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="threat-library.md"'},
    )


# ============================================================================
# Object Types Routes
# ============================================================================


_OBJECT_TYPE_DISPLAY_FIELDS = ("display_name", "icon", "color")


def _serialize_object_type(ot: ObjectType, include_predicates: bool = False) -> dict:
    out: dict = {
        "id": ot.id,
        "description": ot.description,
        "display_name": ot.display_name,
        "icon": ot.icon,
        "color": ot.color,
    }
    if include_predicates:
        out["predicates"] = [
            {
                "key": p.key,
                "type": p.type,
                "allowed_values": p.allowed_values,
                "description": p.description,
                "applicable_when": p.applicable_when,
            }
            for p in ot.node_predicate_definitions
        ]
    return out


@router.get("/object-types", response_model=list[dict])
async def list_object_types(
    session: AsyncSession = Depends(get_session),
    include_predicates: bool = Query(False, description="Include predicate definitions"),
):
    """List all object types (node types for product architecture)."""
    if include_predicates:
        result = await session.execute(
            select(ObjectType)
            .options(selectinload(ObjectType.node_predicate_definitions))
            .order_by(ObjectType.id)
        )
    else:
        result = await session.execute(select(ObjectType).order_by(ObjectType.id))

    object_types = result.scalars().all()
    return [_serialize_object_type(ot, include_predicates=include_predicates) for ot in object_types]


@router.get("/object-types/{object_type_id}", response_model=dict)
async def get_object_type(
    object_type_id: str,
    session: AsyncSession = Depends(get_session),
):
    """Get full object type details with predicate definitions."""
    result = await session.execute(
        select(ObjectType)
        .options(selectinload(ObjectType.node_predicate_definitions))
        .where(ObjectType.id == object_type_id)
    )
    object_type = result.scalar_one_or_none()

    if not object_type:
        raise HTTPException(status_code=404, detail=f"Object type '{object_type_id}' not found")

    return _serialize_object_type(object_type, include_predicates=True)


@router.post("/object-types", status_code=201, response_model=dict)
async def create_object_type(
    data: dict,
    session: AsyncSession = Depends(get_session),
):
    """Create a new object type."""
    if "id" not in data:
        raise HTTPException(status_code=400, detail="Missing required field: id")

    existing = await session.get(ObjectType, data["id"])
    if existing:
        raise HTTPException(status_code=409, detail=f"ObjectType '{data['id']}' already exists")

    object_type = ObjectType(
        id=data["id"],
        description=data.get("description"),
        **{f: data.get(f) for f in _OBJECT_TYPE_DISPLAY_FIELDS},
    )

    session.add(object_type)
    await session.commit()

    return _serialize_object_type(object_type)


@router.put("/object-types/{object_type_id}", response_model=dict)
async def update_object_type(
    object_type_id: str,
    data: dict,
    session: AsyncSession = Depends(get_session),
):
    """Update object type metadata. Only fields present in the payload are touched."""
    result = await session.execute(select(ObjectType).where(ObjectType.id == object_type_id))
    object_type = result.scalar_one_or_none()

    if not object_type:
        raise HTTPException(status_code=404, detail=f"Object type '{object_type_id}' not found")

    if "description" in data:
        object_type.description = data["description"]
    for field in _OBJECT_TYPE_DISPLAY_FIELDS:
        if field in data:
            setattr(object_type, field, data[field])

    await session.commit()

    return _serialize_object_type(object_type)


@router.delete("/object-types/{object_type_id}")
async def delete_object_type(
    object_type_id: str,
    session: AsyncSession = Depends(get_session),
):
    """Delete an object type."""
    result = await session.execute(select(ObjectType).where(ObjectType.id == object_type_id))
    object_type = result.scalar_one_or_none()

    if not object_type:
        raise HTTPException(status_code=404, detail=f"Object type '{object_type_id}' not found")

    await session.delete(object_type)
    await session.commit()

    return {"success": True, "deleted": object_type_id}


# ============================================================================
# Edge Schemas Routes
# ============================================================================


@router.get("/edge-schemas", response_model=list[dict])
async def list_edge_schemas(
    session: AsyncSession = Depends(get_session),
    include_predicates: bool = Query(False, description="Include predicate definitions"),
):
    """List all edge schemas (allowed interactions between object types)."""
    if include_predicates:
        result = await session.execute(
            select(EdgeSchema)
            .options(selectinload(EdgeSchema.edge_predicate_definitions))
            .order_by(EdgeSchema.id)
        )
    else:
        result = await session.execute(select(EdgeSchema).order_by(EdgeSchema.id))

    edge_schemas = result.scalars().all()

    return [
        {
            "id": es.id,
            "from": es.from_object_type_id,
            "to": es.to_object_type_id,
            **(
                {
                    "description": es.description,
                    "predicates": [
                        {"key": p.key, "type": p.type, "description": p.description}
                        for p in es.edge_predicate_definitions
                    ],
                }
                if include_predicates else {}
            ),
        }
        for es in edge_schemas
    ]


@router.get("/edge-schemas/{edge_schema_id}", response_model=dict)
async def get_edge_schema(
    edge_schema_id: str,
    session: AsyncSession = Depends(get_session),
):
    """Get full edge schema details with predicate definitions."""
    result = await session.execute(
        select(EdgeSchema)
        .options(selectinload(EdgeSchema.edge_predicate_definitions))
        .where(EdgeSchema.id == edge_schema_id)
    )
    edge_schema = result.scalar_one_or_none()

    if not edge_schema:
        raise HTTPException(status_code=404, detail=f"Edge schema '{edge_schema_id}' not found")

    return {
        "id": edge_schema.id,
        "from": edge_schema.from_object_type_id,
        "to": edge_schema.to_object_type_id,
        "description": edge_schema.description,
        "predicates": [
            {
                "key": p.key,
                "type": p.type,
                "allowed_values": p.allowed_values,
                "description": p.description,
                "applicable_when": p.applicable_when,
            }
            for p in edge_schema.edge_predicate_definitions
        ],
    }


@router.post("/edge-schemas", status_code=201, response_model=dict)
async def create_edge_schema(
    data: dict,
    session: AsyncSession = Depends(get_session),
):
    """Create a new edge schema."""
    if "from" not in data or "to" not in data:
        raise HTTPException(status_code=400, detail="Missing required fields: from, to")

    schema_id = f"{data['from']}-to-{data['to']}"

    existing = await session.get(EdgeSchema, schema_id)
    if existing:
        raise HTTPException(status_code=409, detail=f"EdgeSchema '{schema_id}' already exists")

    # Verify object types exist
    from_type = await session.get(ObjectType, data["from"])
    to_type = await session.get(ObjectType, data["to"])
    if not from_type or not to_type:
        missing = []
        if not from_type:
            missing.append(data["from"])
        if not to_type:
            missing.append(data["to"])
        raise HTTPException(status_code=400, detail=f"ObjectType(s) not found: {missing}")

    edge_schema = EdgeSchema(
        id=schema_id,
        from_object_type_id=data["from"],
        to_object_type_id=data["to"],
        description=data.get("description"),
    )

    session.add(edge_schema)
    await session.commit()

    return {"id": schema_id, "from": data["from"], "to": data["to"]}


@router.put("/edge-schemas/{edge_schema_id}", response_model=dict)
async def update_edge_schema(
    edge_schema_id: str,
    data: dict,
    session: AsyncSession = Depends(get_session),
):
    """Update edge schema description."""
    result = await session.execute(select(EdgeSchema).where(EdgeSchema.id == edge_schema_id))
    edge_schema = result.scalar_one_or_none()

    if not edge_schema:
        raise HTTPException(status_code=404, detail=f"Edge schema '{edge_schema_id}' not found")

    if "description" in data:
        edge_schema.description = data["description"]

    await session.commit()

    return {"id": edge_schema.id, "description": edge_schema.description}


@router.delete("/edge-schemas/{edge_schema_id}")
async def delete_edge_schema(
    edge_schema_id: str,
    session: AsyncSession = Depends(get_session),
):
    """Delete an edge schema."""
    result = await session.execute(select(EdgeSchema).where(EdgeSchema.id == edge_schema_id))
    edge_schema = result.scalar_one_or_none()

    if not edge_schema:
        raise HTTPException(status_code=404, detail=f"Edge schema '{edge_schema_id}' not found")

    await session.delete(edge_schema)
    await session.commit()

    return {"success": True, "deleted": edge_schema_id}
