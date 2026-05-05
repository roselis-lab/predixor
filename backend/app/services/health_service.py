"""
Library health check service.
Validates completeness, referential integrity, and predicate usage correctness.
"""
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models import (
    Threat,
    ThreatCase,
    Control,
    ObjectType,
    NodePredicateDefinition,
    EdgeSchema,
    EdgePredicateDefinition,
    ThreatCaseControl,
)


# Categories for the checks parameter
VALID_CATEGORIES = {"empty_fields", "references", "orphaned", "predicates", "all"}


def _normalize_ref(ref: str) -> str:
    """Extract the predicate key from a ref string, stripping operators if present."""
    if " == " in ref:
        return ref.split(" == ")[0].strip()
    if " != " in ref:
        return ref.split(" != ")[0].strip()
    if " in " in ref:
        return ref.split(" in ")[0].strip()
    return ref


def _extract_predicate_refs(applicability: dict | None) -> set[str]:
    """Extract all predicate references from an applicability condition.

    Handles formats:
      - "self.some_key" (boolean check)
      - "self.some_key == VALUE" (inline equality shorthand)
      - {"any_of": [...]}, {"all_of": [...]}, {"none_of": [...]} (nested combinators)
    """
    refs: set[str] = set()
    if not applicability:
        return refs

    for op in ("all_of", "any_of", "none_of"):
        conditions = applicability.get(op, [])
        if not conditions:
            continue
        for cond in conditions:
            if isinstance(cond, str):
                refs.add(_normalize_ref(cond))
            elif isinstance(cond, dict):
                # Nested combinator: {"any_of": [...], ...}
                for _op, val in cond.items():
                    if isinstance(val, str):
                        refs.add(_normalize_ref(val))
                    elif isinstance(val, list):
                        for v in val:
                            if isinstance(v, str):
                                refs.add(_normalize_ref(v))
    return refs


def _get_unscoped_key(ref: str) -> str:
    """Strip scope prefix (self/from/to/edge) from a predicate reference."""
    for prefix in ("self.", "from.", "to.", "edge."):
        if ref.startswith(prefix):
            return ref[len(prefix):]
    return ref


def _get_scope(ref: str) -> str:
    """Get the scope prefix from a predicate reference."""
    for prefix in ("self.", "from.", "to.", "edge."):
        if ref.startswith(prefix):
            return prefix.rstrip(".")
    return "unknown"


def _is_node_scoped(ref: str) -> bool:
    return ref.startswith("self.")


def _is_edge_scoped(ref: str) -> bool:
    return ref.startswith("edge.")


async def check_empty_fields(session: AsyncSession) -> dict[str, Any]:
    """Level 1: Check for missing required/suggested fields across all entities."""
    issues: list[dict[str, Any]] = []

    # --- Threats ---
    result = await session.execute(select(Threat))
    threats = result.scalars().all()
    for t in threats:
        if not t.title:
            issues.append({"entity": "threat", "id": t.id, "field": "title", "severity": "error", "message": "Missing title"})
        if not t.description:
            issues.append({"entity": "threat", "id": t.id, "field": "description", "severity": "warning", "message": "Missing description"})
        if not t.examples or len(t.examples) == 0:
            issues.append({"entity": "threat", "id": t.id, "field": "examples", "severity": "warning", "message": "Missing examples"})
        elif isinstance(t.examples, list) and len(t.examples) < 2:
            issues.append({"entity": "threat", "id": t.id, "field": "examples", "severity": "info", "message": f"Only {len(t.examples)} example(s), style guide recommends 2+"})
        if not t.consequences:
            issues.append({"entity": "threat", "id": t.id, "field": "consequences", "severity": "warning", "message": "Missing consequences"})

    # --- Threat Cases ---
    result = await session.execute(select(ThreatCase))
    cases = result.scalars().all()
    for c in cases:
        if not c.title:
            issues.append({"entity": "threat_case", "id": c.id, "field": "title", "severity": "warning", "message": "Missing title"})
        if not c.description:
            issues.append({"entity": "threat_case", "id": c.id, "field": "description", "severity": "warning", "message": "Missing description"})
        if not c.target_node_types and not c.target_from_node_types and not c.target_to_node_types:
            issues.append({"entity": "threat_case", "id": c.id, "field": "target", "severity": "error", "message": "Missing target types"})
        if not c.applicability:
            issues.append({"entity": "threat_case", "id": c.id, "field": "applicability", "severity": "warning", "message": "Missing applicability condition"})
        # Check required controls via junction table
        result_links = await session.execute(
            select(ThreatCaseControl).where(ThreatCaseControl.case_id == c.id)
        )
        links = result_links.scalars().all()
        if len(links) == 0:
            issues.append({"entity": "threat_case", "id": c.id, "field": "required_controls", "severity": "info", "message": "No required controls specified"})
        else:
            # Check each control link has rationale
            for link in links:
                if not link.rationale:
                    issues.append({
                        "entity": "threat_case_control_link",
                        "id": f"{c.id}->{link.control_id}",
                        "field": "rationale",
                        "severity": "warning",
                        "message": f"Control link to '{link.control_id}' missing rationale",
                    })

    # --- Controls ---
    result = await session.execute(select(Control))
    controls = result.scalars().all()
    for c in controls:
        if not c.title:
            issues.append({"entity": "control", "id": c.id, "field": "title", "severity": "error", "message": "Missing title"})
        if not c.description:
            issues.append({"entity": "control", "id": c.id, "field": "description", "severity": "warning", "message": "Missing description"})
        if not c.control_type:
            issues.append({"entity": "control", "id": c.id, "field": "control_type", "severity": "error", "message": "Missing control_type"})
        if not c.requirement_level:
            issues.append({"entity": "control", "id": c.id, "field": "requirement_level", "severity": "error", "message": "Missing requirement_level"})
        if not c.implementations or len(c.implementations) == 0:
            issues.append({"entity": "control", "id": c.id, "field": "implementations", "severity": "info", "message": "No implementations specified"})
        else:
            # Validate implementation complexity
            for i, impl in enumerate(c.implementations):
                impl_name = impl.get("name", f"#{i}")
                impl_complexity = impl.get("complexity")
                if not impl_complexity:
                    issues.append({"entity": "control", "id": c.id, "field": f"implementations[{i}].complexity", "severity": "info", "message": f"Implementation '{impl_name}' missing complexity"})
                elif impl_complexity not in ("low", "medium", "high"):
                    issues.append({"entity": "control", "id": c.id, "field": f"implementations[{i}].complexity", "severity": "warning", "message": f"Implementation '{impl_name}' has invalid complexity '{impl_complexity}', must be low/medium/high"})
        # control_type enum validation
        if c.control_type and c.control_type not in ("PREVENTIVE_HARD", "PREVENTIVE_SOFT", "DETECTIVE", "CORRECTIVE"):
            issues.append({"entity": "control", "id": c.id, "field": "control_type", "severity": "error", "message": f"Invalid control_type '{c.control_type}', must be PREVENTIVE_HARD/PREVENTIVE_SOFT/DETECTIVE/CORRECTIVE"})
        # requirement_level enum validation
        if c.requirement_level and c.requirement_level not in ("MANDATORY", "RECOMMENDED"):
            issues.append({"entity": "control", "id": c.id, "field": "requirement_level", "severity": "error", "message": f"Invalid requirement_level '{c.requirement_level}', must be MANDATORY/RECOMMENDED"})
        # notes
        if not c.notes:
            issues.append({"entity": "control", "id": c.id, "field": "notes", "severity": "info", "message": "Missing notes"})

    # --- Object Types ---
    result = await session.execute(
        select(ObjectType).options(selectinload(ObjectType.node_predicate_definitions))
    )
    object_types = result.scalars().all()
    for ot in object_types:
        if not ot.description:
            issues.append({"entity": "object_type", "id": ot.id, "field": "description", "severity": "info", "message": "Missing description"})
        if len(ot.node_predicate_definitions) == 0:
            issues.append({"entity": "object_type", "id": ot.id, "field": "predicates", "severity": "info", "message": "No predicates defined"})

    # --- Node Predicates ---
    result = await session.execute(select(NodePredicateDefinition))
    node_preds = result.scalars().all()
    for p in node_preds:
        if not p.title:
            issues.append({"entity": "node_predicate", "id": p.id, "field": "title", "severity": "warning", "message": "Missing title"})
        if not p.description:
            issues.append({"entity": "node_predicate", "id": p.id, "field": "description", "severity": "warning", "message": "Missing description"})
        if not p.examples or len(p.examples) == 0:
            issues.append({"entity": "node_predicate", "id": p.id, "field": "examples", "severity": "warning", "message": "Missing examples"})
        elif isinstance(p.examples, list) and len(p.examples) < 2:
            issues.append({"entity": "node_predicate", "id": p.id, "field": "examples", "severity": "info", "message": f"Only {len(p.examples)} example(s), style guide recommends 2+"})
        # type validation
        if not p.type:
            issues.append({"entity": "node_predicate", "id": p.id, "field": "type", "severity": "error", "message": "Missing type"})
        elif p.type not in ("boolean", "enum", "string"):
            issues.append({"entity": "node_predicate", "id": p.id, "field": "type", "severity": "error", "message": f"Invalid type '{p.type}', must be boolean, enum, or string"})
        # enum-specific checks
        if p.type == "enum":
            if not p.allowed_values or len(p.allowed_values) == 0:
                issues.append({"entity": "node_predicate", "id": p.id, "field": "allowed_values", "severity": "error", "message": "Enum predicate missing allowed_values"})
            if not p.value_descriptions or len(p.value_descriptions) == 0:
                issues.append({"entity": "node_predicate", "id": p.id, "field": "value_descriptions", "severity": "warning", "message": "Enum predicate missing value_descriptions"})

    # --- Edge Schemas ---
    result = await session.execute(
        select(EdgeSchema).options(selectinload(EdgeSchema.edge_predicate_definitions))
    )
    edge_schemas = result.scalars().all()
    for es in edge_schemas:
        if not es.description:
            issues.append({"entity": "edge_schema", "id": es.id, "field": "description", "severity": "info", "message": "Missing description"})
        if len(es.edge_predicate_definitions) == 0:
            issues.append({"entity": "edge_schema", "id": es.id, "field": "predicates", "severity": "info", "message": "No predicates defined"})

    # --- Edge Predicates ---
    result = await session.execute(select(EdgePredicateDefinition))
    edge_preds = result.scalars().all()
    for p in edge_preds:
        if not p.title:
            issues.append({"entity": "edge_predicate", "id": p.id, "field": "title", "severity": "warning", "message": "Missing title"})
        if not p.description:
            issues.append({"entity": "edge_predicate", "id": p.id, "field": "description", "severity": "warning", "message": "Missing description"})
        if not p.examples or len(p.examples) == 0:
            issues.append({"entity": "edge_predicate", "id": p.id, "field": "examples", "severity": "warning", "message": "Missing examples"})
        elif isinstance(p.examples, list) and len(p.examples) < 2:
            issues.append({"entity": "edge_predicate", "id": p.id, "field": "examples", "severity": "info", "message": f"Only {len(p.examples)} example(s), style guide recommends 2+"})
        # type validation
        if not p.type:
            issues.append({"entity": "edge_predicate", "id": p.id, "field": "type", "severity": "error", "message": "Missing type"})
        elif p.type not in ("boolean", "enum"):
            issues.append({"entity": "edge_predicate", "id": p.id, "field": "type", "severity": "error", "message": f"Invalid type '{p.type}', must be boolean or enum"})
        # enum-specific checks
        if p.type == "enum":
            if not p.allowed_values or len(p.allowed_values) == 0:
                issues.append({"entity": "edge_predicate", "id": p.id, "field": "allowed_values", "severity": "error", "message": "Enum predicate missing allowed_values"})
            if not p.value_descriptions or len(p.value_descriptions) == 0:
                issues.append({"entity": "edge_predicate", "id": p.id, "field": "value_descriptions", "severity": "warning", "message": "Enum predicate missing value_descriptions"})

    severity_counts = {"error": 0, "warning": 0, "info": 0}
    for issue in issues:
        severity_counts[issue["severity"]] += 1

    return {
        "category": "empty_fields",
        "total_issues": len(issues),
        "severity_counts": severity_counts,
        "issues": issues,
    }


async def check_references(session: AsyncSession) -> dict[str, Any]:
    """Level 2: Check referential integrity between entities."""
    issues: list[dict[str, Any]] = []

    # Build lookup sets
    result = await session.execute(select(Control.id))
    control_ids: set[str] = {row[0] for row in result.all()}

    result = await session.execute(select(ObjectType.id))
    object_type_ids: set[str] = {row[0] for row in result.all()}

    # Check ThreatCase -> Control references via junction table
    result = await session.execute(select(ThreatCase))
    cases = result.scalars().all()
    for c in cases:
        # Get controls linked to this case via junction table
        result_links = await session.execute(
            select(ThreatCaseControl.control_id).where(ThreatCaseControl.case_id == c.id)
        )
        linked_control_ids = [row[0] for row in result_links.all()]

        for ctrl_id in linked_control_ids:
            if ctrl_id not in control_ids:
                issues.append({
                    "entity": "threat_case",
                    "id": c.id,
                    "field": "required_controls",
                    "severity": "error",
                    "message": f"References non-existent control '{ctrl_id}'",
                })

        # Check target_node_types reference existing ObjectTypes
        if c.target_node_types:
            for ot_id in c.target_node_types:
                if ot_id not in object_type_ids:
                    issues.append({
                        "entity": "threat_case",
                        "id": c.id,
                        "field": "target_node_types",
                        "severity": "error",
                        "message": f"References non-existent object_type '{ot_id}'",
                    })

        if c.target_from_node_types:
            for ot_id in c.target_from_node_types:
                if ot_id not in object_type_ids:
                    issues.append({
                        "entity": "threat_case",
                        "id": c.id,
                        "field": "target_from_node_types",
                        "severity": "error",
                        "message": f"References non-existent object_type '{ot_id}'",
                    })

        if c.target_to_node_types:
            for ot_id in c.target_to_node_types:
                if ot_id not in object_type_ids:
                    issues.append({
                        "entity": "threat_case",
                        "id": c.id,
                        "field": "target_to_node_types",
                        "severity": "error",
                        "message": f"References non-existent object_type '{ot_id}'",
                    })

    severity_counts = {"error": 0, "warning": 0, "info": 0}
    for issue in issues:
        severity_counts[issue["severity"]] += 1

    return {
        "category": "references",
        "total_issues": len(issues),
        "severity_counts": severity_counts,
        "issues": issues,
    }


async def check_orphaned(session: AsyncSession) -> dict[str, Any]:
    """Level 2.5: Find orphaned entities that aren't referenced anywhere."""
    issues: list[dict[str, Any]] = []

    # Controls not referenced by any ThreatCase (via junction table)
    result = await session.execute(select(Control))
    all_controls = result.scalars().all()

    # Get all control_ids used in junction table
    result = await session.execute(
        select(ThreatCaseControl.control_id).distinct()
    )
    used_control_ids: set[str] = {row[0] for row in result.all()}

    for c in all_controls:
        if c.id not in used_control_ids:
            issues.append({
                "entity": "control",
                "id": c.id,
                "field": "usage",
                "severity": "info",
                "message": f"Control '{c.title or c.id}' is not referenced by any threat case",
            })

    # Threats without any cases
    result = await session.execute(
        select(Threat).options(selectinload(Threat.cases))
    )
    threats = result.scalars().all()
    for t in threats:
        if len(t.cases) == 0:
            issues.append({
                "entity": "threat",
                "id": t.id,
                "field": "cases",
                "severity": "warning",
                "message": "Threat has no cases defined",
            })

    # Object types not used as target in any case
    result = await session.execute(select(ThreatCase))
    cases = result.scalars().all()
    used_object_types: set[str] = set()
    for c in cases:
        if c.target_node_types:
            used_object_types.update(c.target_node_types)
        if c.target_from_node_types:
            used_object_types.update(c.target_from_node_types)
        if c.target_to_node_types:
            used_object_types.update(c.target_to_node_types)

    result = await session.execute(select(ObjectType))
    object_types = result.scalars().all()
    for ot in object_types:
        if ot.id not in used_object_types:
            issues.append({
                "entity": "object_type",
                "id": ot.id,
                "field": "usage",
                "severity": "info",
                "message": f"Object type '{ot.id}' is not targeted by any threat case",
            })

    severity_counts = {"error": 0, "warning": 0, "info": 0}
    for issue in issues:
        severity_counts[issue["severity"]] += 1

    return {
        "category": "orphaned",
        "total_issues": len(issues),
        "severity_counts": severity_counts,
        "issues": issues,
    }


async def check_predicates(session: AsyncSession) -> dict[str, Any]:
    """Level 3: Check predicate usage correctness.

    Validates:
    - Predicate references in applicability exist as predicate definitions
    - Scope matches context (node predicates in node targets, edge in edge targets)
    - Predicates defined but never used in any applicability
    - Applicability structure validity
    """
    issues: list[dict[str, Any]] = []

    # Build lookup: node_predicate_keys and edge_predicate_keys
    # key -> set of object_type_ids (a predicate can apply to multiple types)
    result = await session.execute(select(NodePredicateDefinition))
    node_props = result.scalars().all()
    node_pred_keys: dict[str, set[str]] = {}
    for p in node_props:
        node_pred_keys.setdefault(p.key, set()).add(p.object_type_id)

    result = await session.execute(select(EdgePredicateDefinition))
    edge_props = result.scalars().all()
    edge_pred_keys: dict[str, set[str]] = {}
    for p in edge_props:
        edge_pred_keys.setdefault(p.key, set()).add(p.edge_schema_id)

    all_pred_keys: set[str] = set(node_pred_keys.keys()) | set(edge_pred_keys.keys())

    # Check each ThreatCase
    result = await session.execute(select(ThreatCase))
    cases = result.scalars().all()

    used_pred_keys: set[str] = set()

    for c in cases:
        if not c.applicability:
            continue

        # Validate applicability structure
        has_valid_op = False
        for op in ("all_of", "any_of", "none_of"):
            if op in c.applicability:
                has_valid_op = True
                val = c.applicability[op]
                if not isinstance(val, list):
                    issues.append({
                        "entity": "threat_case",
                        "id": c.id,
                        "field": "applicability",
                        "severity": "error",
                        "message": f"'{op}' must be a list, got {type(val).__name__}",
                    })
        if not has_valid_op:
            issues.append({
                "entity": "threat_case",
                "id": c.id,
                "field": "applicability",
                "severity": "warning",
                "message": "No valid operator (all_of/any_of/none_of) in applicability",
            })

        # Check predicate references
        refs = _extract_predicate_refs(c.applicability)
        for ref in refs:
            unscoped_key = _get_unscoped_key(ref)
            scope = _get_scope(ref)
            used_pred_keys.add(unscoped_key)

            # Check if predicate exists at all
            if unscoped_key not in all_pred_keys:
                issues.append({
                    "entity": "threat_case",
                    "id": c.id,
                    "field": "applicability",
                    "severity": "error",
                    "message": f"Predicate '{ref}' references '{unscoped_key}' which does not exist as any property definition",
                })
                continue

            # Check scope correctness
            is_node_pred = unscoped_key in node_pred_keys
            is_edge_pred = unscoped_key in edge_pred_keys

            if scope in ("self", "from", "to") and not is_node_pred and is_edge_pred:
                issues.append({
                    "entity": "threat_case",
                    "id": c.id,
                    "field": "applicability",
                    "severity": "error",
                    "message": f"Predicate '{ref}' uses node scope but '{unscoped_key}' is an edge predicate",
                })
            elif scope == "edge" and not is_edge_pred and is_node_pred:
                issues.append({
                    "entity": "threat_case",
                    "id": c.id,
                    "field": "applicability",
                    "severity": "error",
                    "message": f"Predicate '{ref}' uses edge scope but '{unscoped_key}' is a node predicate",
                })

            # Check target consistency: node-scoped predicates should target nodes, edge-scoped should target edges
            if scope in ("from", "to") and c.target_kind == "node":
                issues.append({
                    "entity": "threat_case",
                    "id": c.id,
                    "field": "applicability",
                    "severity": "warning",
                    "message": f"Predicate '{ref}' uses '{scope}.' scope but target_kind is 'node' (expected 'edge')",
                })
            elif scope == "edge" and c.target_kind == "node":
                issues.append({
                    "entity": "threat_case",
                    "id": c.id,
                    "field": "applicability",
                    "severity": "warning",
                    "message": f"Predicate '{ref}' uses 'edge.' scope but target_kind is 'node'",
                })

            # Check target-type correspondence: self. scoped predicates must belong to the target node type
            if scope == "self" and is_node_pred and c.target_kind == "node":
                target_types = c.target_node_types or []
                if target_types:
                    applicable_types = node_pred_keys.get(unscoped_key, set())
                    if not (applicable_types & set(target_types)):
                        issues.append({
                            "entity": "threat_case",
                            "id": c.id,
                            "field": "applicability",
                            "severity": "error",
                            "message": (
                                f"Predicate '{ref}': '{unscoped_key}' does not apply to "
                                f"target type(s) {sorted(target_types)}. "
                                f"Applies to: {sorted(applicable_types)}"
                            ),
                        })

            # Check from./to. scoped predicates match the declared from/to node types
            if scope == "from" and is_node_pred:
                from_types = c.target_from_node_types or []
                if from_types:
                    applicable_types = node_pred_keys.get(unscoped_key, set())
                    if not (applicable_types & set(from_types)):
                        issues.append({
                            "entity": "threat_case",
                            "id": c.id,
                            "field": "applicability",
                            "severity": "error",
                            "message": (
                                f"Predicate '{ref}': '{unscoped_key}' does not apply to "
                                f"from-node type(s) {sorted(from_types)}. "
                                f"Applies to: {sorted(applicable_types)}"
                            ),
                        })

            if scope == "to" and is_node_pred:
                to_types = c.target_to_node_types or []
                if to_types:
                    applicable_types = node_pred_keys.get(unscoped_key, set())
                    if not (applicable_types & set(to_types)):
                        issues.append({
                            "entity": "threat_case",
                            "id": c.id,
                            "field": "applicability",
                            "severity": "error",
                            "message": (
                                f"Predicate '{ref}': '{unscoped_key}' does not apply to "
                                f"to-node type(s) {sorted(to_types)}. "
                                f"Applies to: {sorted(applicable_types)}"
                            ),
                        })

    # Check for unused predicates
    unused_node = set(node_pred_keys.keys()) - used_pred_keys
    unused_edge = set(edge_pred_keys.keys()) - used_pred_keys

    for key in unused_node:
        type_ids = node_pred_keys[key]
        issues.append({
            "entity": "node_predicate",
            "id": next(iter(type_ids)) + "." + key,
            "field": "usage",
            "severity": "info",
            "message": f"Node predicate '{key}' is defined but never used in any applicability condition",
        })

    for key in unused_edge:
        schema_ids = edge_pred_keys[key]
        issues.append({
            "entity": "edge_predicate",
            "id": next(iter(schema_ids)) + "." + key,
            "field": "usage",
            "severity": "info",
            "message": f"Edge predicate '{key}' is defined but never used in any applicability condition",
        })

    severity_counts = {"error": 0, "warning": 0, "info": 0}
    for issue in issues:
        severity_counts[issue["severity"]] += 1

    return {
        "category": "predicates",
        "total_issues": len(issues),
        "severity_counts": severity_counts,
        "issues": issues,
    }


async def check_library_health(
    session: AsyncSession,
    checks: list[str] | None = None,
) -> dict[str, Any]:
    """Run health checks on the threat model library.

    Args:
        session: Database session
        checks: List of check categories to run.
            Options: "empty_fields", "references", "orphaned", "predicates", "all"
            Default: ["all"]
    """
    if not checks:
        checks = ["all"]

    # Validate check categories
    invalid = set(checks) - VALID_CATEGORIES
    if invalid:
        return {
            "error": f"Invalid check categories: {invalid}. Valid: {VALID_CATEGORIES}",
            "success": False,
        }

    run_all = "all" in checks
    results: list[dict[str, Any]] = []

    if run_all or "empty_fields" in checks:
        results.append(await check_empty_fields(session))
    if run_all or "references" in checks:
        results.append(await check_references(session))
    if run_all or "orphaned" in checks:
        results.append(await check_orphaned(session))
    if run_all or "predicates" in checks:
        results.append(await check_predicates(session))

    # Aggregate summary
    total_issues = sum(r["total_issues"] for r in results)
    total_errors = sum(r["severity_counts"]["error"] for r in results)
    total_warnings = sum(r["severity_counts"]["warning"] for r in results)
    total_infos = sum(r["severity_counts"]["info"] for r in results)

    # Overall health status
    if total_errors > 0:
        status = "unhealthy"
    elif total_warnings > 0:
        status = "needs_attention"
    else:
        status = "healthy"

    return {
        "status": status,
        "total_issues": total_issues,
        "errors": total_errors,
        "warnings": total_warnings,
        "infos": total_infos,
        "checks_run": [r["category"] for r in results],
        "results": results,
        "success": True,
    }
