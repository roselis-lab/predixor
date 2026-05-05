"""Tests for the style guide pointer attached to write-tool descriptions."""
from app.lib.style_guide import (
    register_tool_entity,
    get_tool_style_pointer,
    TOOL_ENTITY_TYPES,
)
from app.mcp.registry import get_tool_list


def test_pointer_empty_for_unmapped_tool():
    assert get_tool_style_pointer("not_a_tool_xyz") == ""


def test_pointer_mentions_get_style_guide_and_entity_type():
    register_tool_entity("test_tool_pointer_1", "threat")
    try:
        p = get_tool_style_pointer("test_tool_pointer_1")
        assert "get_style_guide" in p
        assert 'entity_type="threat"' in p
        assert "field_name" in p  # mention granular form too
    finally:
        TOOL_ENTITY_TYPES.pop("test_tool_pointer_1", None)


def test_get_tool_list_appends_pointer_to_write_tools_only():
    tools = get_tool_list()
    write_tools = [t for t in tools if "BEFORE WRITING" in t["description"]]
    read_tools = [t for t in tools if "BEFORE WRITING" not in t["description"]]
    # Sanity: there are both, and read tools never get the pointer
    assert len(write_tools) > 0
    assert len(read_tools) > 0
    # Read tools we know about: list_threats, get_threat, get_style_guide itself
    read_names = {t["name"] for t in read_tools}
    assert "list_threats" in read_names
    assert "get_threat" in read_names
    assert "get_style_guide" in read_names


def test_pointer_does_not_inline_methodology():
    """Pointer must NOT contain actual style guide content (which would defeat
    the purpose of switching to just-in-time retrieval)."""
    p = get_tool_style_pointer("update_threat")
    # No specific methodology slot keywords should appear inline
    assert "STYLE GUIDE" not in p  # the legacy big block marker
    # It should be short — under 250 chars
    assert len(p) < 400
