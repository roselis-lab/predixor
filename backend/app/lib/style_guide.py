"""Style guide tool-name → entity-type registry and pointer-builder.

Inline style hints are intentionally NOT inlined into tool descriptions —
that bloats tools/list, costs tokens on every conversation, and dilutes
quickly in long contexts. Instead, write-tools get a short pointer telling
the model to fetch fresh methodology via the `get_style_guide` MCP tool
right before writing. See docs/plans/2026-05-03-mcp-deployment-and-style-guide-db-design.md.
"""
from __future__ import annotations


# Tool name → entity type map; populated by the registry decorator.
TOOL_ENTITY_TYPES: dict[str, str] = {}


def register_tool_entity(tool_name: str, entity_type: str) -> None:
    TOOL_ENTITY_TYPES[tool_name] = entity_type


def get_tool_style_pointer(tool_name: str) -> str:
    """Return a short reminder for the LLM to fetch methodology before writing.

    Synchronous — no DB call. The actual style guide content is served by
    the `get_style_guide` MCP tool when the model decides to fetch it.
    """
    entity_type = TOOL_ENTITY_TYPES.get(tool_name)
    if not entity_type:
        return ""
    return (
        f"\n\nBEFORE WRITING: call `get_style_guide(entity_type=\"{entity_type}\")` "
        f"to fetch current methodology — required field formats, content rules, "
        f"avoid lists, examples. For a single field, use "
        f"`get_style_guide(entity_type=\"{entity_type}\", field_name=\"<name>\")`."
    )
