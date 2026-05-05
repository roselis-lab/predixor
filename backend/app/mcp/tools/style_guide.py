# backend/app/mcp/tools/style_guide.py
"""MCP tools for the methodology style guide."""
from typing import Any

from app.mcp.registry import register_tool
from app.services import style_guide_service as svc


@register_tool(annotations={"readOnlyHint": True, "destructiveHint": False, "idempotentHint": True, "openWorldHint": False})
async def get_style_guide(
    session,
    entity_type: str | None = None,
    field_name: str | None = None,
) -> dict[str, Any]:
    """Return methodology for an entity / field.

    Granularity:
      - no args                          → full guide (all entities, all fields)
      - entity_type only                 → all fields of that entity
      - entity_type + field_name         → just that field
      - field_name without entity_type   → error (field names are not unique)

    All slots (purpose, content_requirements, instructions, avoid, examples,
    subfields, allowed_values) are always returned in full. Slots are not
    parameterizable — the model gets the complete methodology for whatever
    scope it asks for.

    Call this BEFORE writing/updating an entity to follow current methodology.
    """
    if field_name and not entity_type:
        return {
            "error": "field_name requires entity_type (field names are not unique across entities)",
            "success": False,
        }
    if entity_type and field_name:
        try:
            f = await svc.get_field(session, entity_type, field_name)
            return f.model_dump()
        except KeyError as e:
            return {"error": str(e), "success": False}
    if entity_type:
        ent = await svc.get_entity(session, entity_type)
        return ent.model_dump()
    full = await svc.get_full_guide(session)
    return full.model_dump()


@register_tool(annotations={"readOnlyHint": False, "destructiveHint": False, "idempotentHint": True, "openWorldHint": False})
async def update_style_guide_field(
    session,
    entity_type: str,
    field_name: str,
    purpose: str | None = None,
    content_requirements: list[str] | None = None,
    instructions: list[str] | None = None,
    avoid: list[str] | None = None,
    examples: list[str] | None = None,
    subfields: dict[str, Any] | None = None,
    allowed_values: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Partial update of a style guide field. Only provided slots are written.

    Use this to fill methodology for an empty field surfaced by
    `list_incomplete_style_fields`, or to refine existing methodology.
    """
    patch = {k: v for k, v in {
        "purpose": purpose,
        "content_requirements": content_requirements,
        "instructions": instructions,
        "avoid": avoid,
        "examples": examples,
        "subfields": subfields,
        "allowed_values": allowed_values,
    }.items() if v is not None}
    try:
        result = await svc.update_field(
            session, entity_type, field_name, patch, updated_by="mcp",
        )
        return result.model_dump()
    except KeyError as e:
        return {"error": str(e), "success": False}


@register_tool(annotations={"readOnlyHint": True, "destructiveHint": False, "idempotentHint": True, "openWorldHint": False})
async def list_incomplete_style_fields(session) -> dict[str, Any]:
    """List fields whose methodology is empty (purpose or any tracked slot missing).

    Returns {items: [{entity_type, field_name, missing_slots}], count}.
    """
    items = await svc.list_incomplete(session)
    return {"items": items, "count": len(items)}


@register_tool(annotations={"readOnlyHint": False, "destructiveHint": False, "idempotentHint": True, "openWorldHint": False})
async def import_style_guide_yaml(
    session,
    yaml_text: str,
    mode: str = "merge",
) -> dict[str, Any]:
    """Import style guide from YAML text.

    mode='merge' (default) UPSERTs by (entity_type, field_name) — slots not
    present in the YAML are preserved. mode='replace' clears all slots for
    entities present in the YAML before importing (destructive).
    """
    return await svc.import_yaml(session, yaml_text, mode=mode, updated_by="mcp:import")


@register_tool(annotations={"readOnlyHint": True, "destructiveHint": False, "idempotentHint": True, "openWorldHint": False})
async def export_style_guide_yaml(session) -> dict[str, str]:
    """Export the full style guide as YAML text. Returns {yaml: <text>}."""
    return {"yaml": await svc.export_yaml(session)}
