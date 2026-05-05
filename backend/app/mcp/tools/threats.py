# backend/app/mcp/tools/threats.py
"""MCP tools for threat operations."""
from app.mcp.registry import register_tool
from app.services.threat_service import (
    list_threats as _list_threats,
    get_threat as _get_threat,
    create_threat as _create_threat,
    update_threat as _update_threat,
    delete_threat as _delete_threat,
    batch_update_threats as _batch_update_threats,
)
from app.schemas.threat import ThreatCreate, ThreatUpdate


@register_tool(annotations={"readOnlyHint": True, "destructiveHint": False, "idempotentHint": True, "openWorldHint": False})
async def list_threats(session, brief: bool = True, include: list[str] | None = None, lang: str = "ru") -> dict:
    """List threats."""
    return await _list_threats(session, brief=brief, include=include)


@register_tool(annotations={"readOnlyHint": True, "destructiveHint": False, "idempotentHint": True, "openWorldHint": False})
async def get_threat(session, threat_id: str, include: list[str] | None = None, lang: str = "ru") -> dict:
    """Get threat details."""
    return await _get_threat(session, threat_id, include=include, lang=lang)


@register_tool(annotations={"readOnlyHint": False, "destructiveHint": False, "idempotentHint": True, "openWorldHint": False}, entity_type="threat")
async def create_threat(session, threat_id: str, title: str, description: str | None = None, examples: list | None = None, consequences: str | None = None) -> dict:
    """Create a new threat."""
    return await _create_threat(session, ThreatCreate(
        id=threat_id, title=title, description=description,
        examples=examples, consequences=consequences
    ))


@register_tool(annotations={"readOnlyHint": False, "destructiveHint": False, "idempotentHint": True, "openWorldHint": False}, entity_type="threat")
async def update_threat(session, threat_id: str, title: str | None = None, description: str | None = None, examples: list | None = None, consequences: str | None = None) -> dict:
    """Update threat content."""
    return await _update_threat(session, threat_id, ThreatUpdate(
        title=title, description=description, examples=examples, consequences=consequences
    ))


@register_tool(annotations={"readOnlyHint": False, "destructiveHint": True, "idempotentHint": True, "openWorldHint": False})
async def delete_threat(session, threat_id: str, confirm: bool = False) -> dict:
    """Delete a threat."""
    return await _delete_threat(session, threat_id, confirm=confirm)


@register_tool(annotations={"readOnlyHint": False, "destructiveHint": False, "idempotentHint": True, "openWorldHint": False}, entity_type="threat")
async def batch_update_threats(session, updates: list[dict], confirm: bool = False) -> dict:
    """Batch update threats."""
    return await _batch_update_threats(session, updates, confirm=confirm)
