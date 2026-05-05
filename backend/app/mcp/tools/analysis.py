# backend/app/mcp/tools/analysis.py
"""MCP tools for analysis operations."""
from app.mcp.registry import register_tool
from app.services.assess_service import (
    assess_product as _assess_product,
    get_product_schema as _get_product_schema,
)


@register_tool(annotations={"readOnlyHint": True, "destructiveHint": False, "idempotentHint": True, "openWorldHint": False})
async def assess_product(session, yaml_content: str) -> dict:
    """Analyze a YAML product definition for applicable threats.

    Returns full threat objects with cases, required controls, and enriched context
    (why threat applies, matched conditions).

    Args:
        yaml_content: YAML product definition string
    """
    return await _assess_product(session, yaml_content=yaml_content)


@register_tool(annotations={"readOnlyHint": True, "destructiveHint": False, "idempotentHint": True, "openWorldHint": False})
async def get_product_schema(session, format: str = "json", include_predicates: bool = True) -> dict:
    """Generate a product schema template.

    Args:
        format: "yaml" for full template with docs, "json" for compact schema
        include_predicates: Include property reference (yaml only)
    """
    return await _get_product_schema(session, format=format, include_predicates=include_predicates)
