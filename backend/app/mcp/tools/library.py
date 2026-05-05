# backend/app/mcp/tools/library.py
"""MCP tools for library import/export operations."""
from app.mcp.registry import register_tool
from app.services.library_service import (
    export_yaml as _export_yaml,
    import_yaml as _import_yaml,
)


@register_tool(annotations={"readOnlyHint": True, "destructiveHint": False, "idempotentHint": True, "openWorldHint": False})
async def export_yaml(session) -> dict:
    """Export library to YAML.

    Returns the complete threat library as a YAML string.
    """
    return await _export_yaml(session)


@register_tool(annotations={"readOnlyHint": False, "destructiveHint": True, "idempotentHint": False, "openWorldHint": False})
async def import_yaml(session, yaml_content: str, merge: bool = True, confirm: bool = False) -> dict:
    """Import from YAML.

    Args:
        yaml_content: YAML content to import
        merge: If true (default), merge with existing. If false, replace all.
        confirm: Set true to confirm replace mode (when merge=false)
    """
    return await _import_yaml(session, yaml_content=yaml_content, merge=merge, confirm=confirm)
