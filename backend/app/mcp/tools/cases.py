# backend/app/mcp/tools/cases.py
"""MCP tools for threat case operations."""
from app.mcp.registry import register_tool
from app.services.threat_service import (
    list_threat_cases as _list_threat_cases,
    get_threat_case as _get_threat_case,
)
from app.services.case_service import (
    add_threat_case as _add_threat_case,
    update_threat_case as _update_threat_case,
    delete_threat_case as _delete_threat_case,
    batch_update_threat_cases as _batch_update_threat_cases,
)


# ============================================================================
# Read Operations
# ============================================================================


@register_tool(annotations={"readOnlyHint": True, "destructiveHint": False, "idempotentHint": True, "openWorldHint": False})
async def list_threat_cases(session, brief: bool = True, include: list[str] | None = None, lang: str = "ru") -> dict:
    """List threat cases.

    WARNING: Library contains many threat cases. Use brief=true (default) for [[id, title, threat_id], ...].
    Set brief=false and use include parameter only when you need more details.

    Args:
        brief: If true (default), returns compact [[id, title, threat_id], ...] format.
        include: Optional fields when brief=false: "description", "target", "applicability", "required_controls"
        lang: Language code (default: "ru")
    """
    return await _list_threat_cases(session, brief=brief, include=include)


@register_tool(annotations={"readOnlyHint": True, "destructiveHint": False, "idempotentHint": True, "openWorldHint": False})
async def get_threat_case(session, case_id: str, include: list[str] | None = None, lang: str = "ru") -> dict:
    """Get threat case details.

    WARNING: By default returns only basic fields (id, threat_id, title, description, target).
    Use include parameter to load related data only when needed:
    - "applicability": Load applicability predicates (can be complex)
    - "required_controls": Load required controls with rationales

    Args:
        case_id: Threat case identifier
        include: Optional list of related data to include: "applicability", "required_controls"
        lang: Language code (default: "ru")
    """
    return await _get_threat_case(session, case_id, include=include)


# ============================================================================
# Write Operations
# ============================================================================


@register_tool(annotations={"readOnlyHint": False, "destructiveHint": False, "idempotentHint": False, "openWorldHint": False}, entity_type="threat_case")
async def add_threat_case(
    session,
    threat_id: str,
    case_id: str,
    target: dict,
    title: str | None = None,
    description: str | None = None,
    applicability: dict | None = None,
    required_controls: list[dict[str, str]] | None = None,
) -> dict:
    """Add a case to a threat.

    Args:
        threat_id: Parent threat ID
        case_id: Unique case identifier
        target: Target specification with kind, node_types, from_node_types, to_node_types
        title: Case title
        description: Case description
        applicability: Applicability predicates
        required_controls: List of {control_id, rationale, applies_to} dicts. applies_to: self|from|to|edge|from_downstream|to_downstream
    """
    return await _add_threat_case(
        session,
        threat_id=threat_id,
        case_id=case_id,
        target=target,
        title=title,
        description=description,
        applicability=applicability,
        required_controls=required_controls,
    )


@register_tool(annotations={"readOnlyHint": False, "destructiveHint": False, "idempotentHint": True, "openWorldHint": False}, entity_type="threat_case")
async def update_threat_case(
    session,
    case_id: str,
    title: str | None = None,
    description: str | None = None,
    applicability: dict | None = None,
    required_controls: list[dict[str, str]] | None = None,
) -> dict:
    """Update a threat case.

    Args:
        case_id: Threat case identifier
        title: New title
        description: New description
        applicability: New applicability predicates
        required_controls: New list of {control_id, rationale} dicts
    """
    return await _update_threat_case(
        session,
        case_id=case_id,
        title=title,
        description=description,
        applicability=applicability,
        required_controls=required_controls,
    )


@register_tool(annotations={"readOnlyHint": False, "destructiveHint": True, "idempotentHint": True, "openWorldHint": False})
async def delete_threat_case(session, case_id: str, confirm: bool = False) -> dict:
    """Delete a threat case.

    Args:
        case_id: Threat case identifier
        confirm: Set true to confirm deletion
    """
    return await _delete_threat_case(session, case_id, confirm=confirm)


@register_tool(annotations={"readOnlyHint": False, "destructiveHint": False, "idempotentHint": True, "openWorldHint": False}, entity_type="threat_case")
async def batch_update_threat_cases(
    session,
    patch: dict,
    case_pattern: str | None = None,
    case_ids: list[str] | None = None,
    merge_mode: str = "merge",
    confirm: bool = False,
) -> dict:
    """Mass update ThreatCases matching a pattern or list.

    Args:
        patch: Fields to update (applicability, required_controls, description)
        case_pattern: Glob pattern to match case IDs (e.g., T-MAS-*)
        case_ids: Or explicit list of case IDs
        merge_mode: "merge" (add to existing) or "replace" (overwrite)
        confirm: Set true to apply changes
    """
    return await _batch_update_threat_cases(
        session,
        patch=patch,
        case_pattern=case_pattern,
        case_ids=case_ids,
        merge_mode=merge_mode,
        confirm=confirm,
    )
