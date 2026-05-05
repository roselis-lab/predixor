# tests/test_description_parser.py
import pytest
from app.services.description_parser import parse_description, humanize_key


def test_humanize_key():
    """Test snake_case to human readable conversion."""
    assert humanize_key("accepts_arbitrary_file_paths") == "Accepts Arbitrary File Paths"
    assert humanize_key("agent_output_execution_context") == "Agent Output Execution Context"
    assert humanize_key("simple") == "Simple"
    assert humanize_key("multi_word_with_underscores") == "Multi Word With Underscores"


def test_parse_enum_description():
    """Test parsing enum description with values and examples."""
    description = """Brief description here.

Extended explanation paragraph.

## Values

### NONE
Description of NONE value.

### RENDERED
Description of RENDERED value.

### EXECUTED
Description of EXECUTED value.

## Examples

### Example 1
First example content.

### Example 2
Second example content.
"""

    result = parse_description(description, "test_enum_key")

    assert result["title"] == "Test Enum Key"
    assert result["description"] == "Brief description here."
    assert result["value_descriptions"] == {
        "NONE": "Description of NONE value.",
        "RENDERED": "Description of RENDERED value.",
        "EXECUTED": "Description of EXECUTED value.",
    }
    assert result["examples"] == [
        "First example content.",
        "Second example content.",
    ]


def test_parse_boolean_description():
    """Test parsing boolean description (skips true/false values)."""
    description = """Brief description.

## Values

### true
Set when...

### false
Set when...

## Examples

### Example 1
Example content.
"""

    result = parse_description(description, "test_boolean_key", predicate_type="boolean")

    assert result["title"] == "Test Boolean Key"
    assert result["description"] == "Brief description."
    assert result["value_descriptions"] is None
    assert result["examples"] == ["Example content."]



def test_parse_simple_description():
    """Test parsing description without sections."""
    description = "Just a simple description."

    result = parse_description(description, "simple_key")

    assert result["title"] == "Simple Key"
    assert result["description"] == "Just a simple description."
    assert result["value_descriptions"] is None
    assert result["examples"] is None


