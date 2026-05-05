# backend/app/mcp/tools/health.py
"""MCP tools for library health and stats. Style guide tools live in style_guide.py."""
from app.mcp.registry import register_tool
from app.services.health_service import check_library_health as _check_library_health
from app.services.library_service import get_stats as _get_stats, get_history as _get_history


@register_tool(annotations={"readOnlyHint": True, "destructiveHint": False, "idempotentHint": True, "openWorldHint": False})
async def get_stats(session) -> dict:
    """Get library statistics."""
    return await _get_stats(session)


@register_tool(annotations={"readOnlyHint": True, "destructiveHint": False, "idempotentHint": True, "openWorldHint": False})
async def check_library_health(session, checks: list[str] | None = None) -> dict:
    """Run health checks on the threat model library."""
    return await _check_library_health(session, checks)


@register_tool(annotations={"readOnlyHint": True, "destructiveHint": False, "idempotentHint": True, "openWorldHint": False})
async def get_history(session, entity_type: str | None = None, entity_id: str | None = None, limit: int = 20) -> dict:
    """Get change history."""
    return await _get_history(session, entity_type, entity_id, limit)
