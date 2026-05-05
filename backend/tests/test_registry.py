"""Tests for MCP tool registry."""
import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from app.mcp.registry import (
    TOOL_REGISTRY,
    register_tool,
    get_tool_list,
    build_input_schema,
    dispatch_tool,
)


# --- Test handlers (named sample_* to avoid pytest collection) ---

@register_tool(
    annotations={"readOnlyHint": True, "destructiveHint": False,
                  "idempotentHint": True, "openWorldHint": False},
)
async def sample_read_tool(session: AsyncSession, name: str, brief: bool = True) -> dict:
    """Read something by name."""
    return {"name": name, "brief": brief}


@register_tool(
    param_descriptions={"item_id": "Unique item identifier"},
    annotations={"readOnlyHint": False, "destructiveHint": False,
                  "idempotentHint": False, "openWorldHint": False},
)
async def sample_write_tool(
    session: AsyncSession,
    item_id: str,
    title: str | None = None,
) -> dict:
    """Create or update an item."""
    return {"item_id": item_id, "title": title}


@register_tool(
    annotations={"readOnlyHint": False, "destructiveHint": True,
                  "idempotentHint": False, "openWorldHint": False},
)
async def sample_delete_tool(
    session: AsyncSession, item_id: str, confirm: bool = False
) -> dict:
    """Delete an item."""
    return {"deleted": item_id}


# --- Tests ---


def test_registry_populated():
    assert "sample_read_tool" in TOOL_REGISTRY
    assert "sample_write_tool" in TOOL_REGISTRY
    assert "sample_delete_tool" in TOOL_REGISTRY


def test_input_schema_required_fields():
    schema = TOOL_REGISTRY["sample_read_tool"].input_schema
    props = schema["properties"]
    assert "name" in props
    assert "brief" in props
    assert "session" not in props  # session excluded
    assert "name" in schema["required"]
    assert "brief" not in schema.get("required", [])


def test_input_schema_descriptions():
    schema = TOOL_REGISTRY["sample_write_tool"].input_schema
    assert schema["properties"]["item_id"]["description"] == "Unique item identifier"


def test_input_schema_optional_with_default():
    schema = TOOL_REGISTRY["sample_delete_tool"].input_schema
    assert schema["properties"]["confirm"]["default"] is False


def test_get_tool_list():
    tools = get_tool_list()
    # Should include at least our test tools
    names = [t["name"] for t in tools]
    assert "sample_read_tool" in names
    for t in tools:
        assert "name" in t
        assert "description" in t
        assert "inputSchema" in t


def test_tool_description_from_docstring():
    assert TOOL_REGISTRY["sample_read_tool"].description == "Read something by name."


def test_annotations_stored():
    assert TOOL_REGISTRY["sample_read_tool"].annotations["readOnlyHint"] is True
    assert TOOL_REGISTRY["sample_delete_tool"].annotations["destructiveHint"] is True
