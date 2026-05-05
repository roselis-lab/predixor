"""MCP tools for control operations."""
from app.mcp.registry import register_tool
from app.services.control_service import (
    list_controls as _list_controls,
    get_control as _get_control,
    create_control as _create_control,
    update_control as _update_control,
    delete_control as _delete_control,
    batch_update_controls as _batch_update_controls,
    link_control_to_case as _link_control_to_case,
    unlink_control_from_case as _unlink_control_from_case,
    update_control_rationale as _update_control_rationale,
    get_case_controls as _get_case_controls,
    get_control_cases as _get_control_cases,
)
from app.schemas.control import ControlCreate, ControlUpdate


@register_tool(annotations={"readOnlyHint": True, "destructiveHint": False, "idempotentHint": True, "openWorldHint": False})
async def list_controls(session, brief: bool = True, include: list[str] | None = None, lang: str = "ru") -> dict:
    """List controls."""
    return await _list_controls(session, brief=brief, include=include)


@register_tool(annotations={"readOnlyHint": True, "destructiveHint": False, "idempotentHint": True, "openWorldHint": False})
async def get_control(session, control_id: str, include: list[str] | None = None, lang: str = "ru") -> dict:
    """Get control details."""
    return await _get_control(session, control_id, include=include)


@register_tool(annotations={"readOnlyHint": False, "destructiveHint": False, "idempotentHint": True, "openWorldHint": False}, entity_type="control")
async def create_control(session, control_id: str, title: str, control_type: str, requirement_level: str | None = None, description: str | None = None, prerequisites: list | None = None, implementations: list | None = None, notes: str | None = None) -> dict:
    """Create a new control."""
    return await _create_control(session, ControlCreate(
        id=control_id, title=title, control_type=control_type,
        requirement_level=requirement_level, description=description,
        control_prerequisites=prerequisites, implementations=implementations, notes=notes
    ))


@register_tool(annotations={"readOnlyHint": False, "destructiveHint": False, "idempotentHint": True, "openWorldHint": False}, entity_type="control")
async def update_control(session, control_id: str, title: str | None = None, description: str | None = None, notes: str | None = None, control_type: str | None = None, requirement_level: str | None = None, control_prerequisites: list | None = None, implementations: list | None = None) -> dict:
    """Update control content."""
    return await _update_control(session, control_id, ControlUpdate(
        title=title, description=description, notes=notes,
        control_type=control_type, requirement_level=requirement_level,
        control_prerequisites=control_prerequisites, implementations=implementations
    ))


@register_tool(annotations={"readOnlyHint": False, "destructiveHint": True, "idempotentHint": True, "openWorldHint": False})
async def delete_control(session, control_id: str, confirm: bool = False) -> dict:
    """Delete a control."""
    return await _delete_control(session, control_id, confirm=confirm)


@register_tool(annotations={"readOnlyHint": False, "destructiveHint": False, "idempotentHint": True, "openWorldHint": False}, entity_type="control")
async def batch_update_controls(session, updates: list[dict], confirm: bool = False) -> dict:
    """Batch update controls."""
    return await _batch_update_controls(session, updates, confirm=confirm)


# Control-Case Links

@register_tool(annotations={"readOnlyHint": False, "destructiveHint": False, "idempotentHint": True, "openWorldHint": False})
async def link_control_to_case(session, case_id: str, control_id: str, rationale: str, applies_to: str | None = None) -> dict:
    """Link a control to a threat case with rationale."""
    return await _link_control_to_case(session, case_id, control_id, rationale, applies_to=applies_to)


@register_tool(annotations={"readOnlyHint": False, "destructiveHint": True, "idempotentHint": True, "openWorldHint": False})
async def unlink_control_from_case(session, case_id: str, control_id: str, confirm: bool = False) -> dict:
    """Remove a control-to-case link."""
    return await _unlink_control_from_case(session, case_id, control_id, confirm=confirm)


@register_tool(annotations={"readOnlyHint": False, "destructiveHint": False, "idempotentHint": True, "openWorldHint": False})
async def update_control_rationale(session, case_id: str, control_id: str, rationale: str) -> dict:
    """Update the rationale for a control-to-case link."""
    return await _update_control_rationale(session, case_id, control_id, rationale)


@register_tool(annotations={"readOnlyHint": True, "destructiveHint": False, "idempotentHint": True, "openWorldHint": False})
async def get_case_controls(session, case_id: str) -> dict:
    """List all controls linked to a threat case."""
    return await _get_case_controls(session, case_id)


@register_tool(annotations={"readOnlyHint": True, "destructiveHint": False, "idempotentHint": True, "openWorldHint": False})
async def get_control_cases(session, control_id: str) -> dict:
    """List all threat cases linked to a control."""
    return await _get_control_cases(session, control_id)
