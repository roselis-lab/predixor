"""
Parser for extracting structured data from markdown descriptions.

Extracts:
- title (human-readable from key)
- Brief description (first paragraph)
- Value descriptions (from ## Values section, for enum)
- Examples (from ## Examples section)
"""
import re
from typing import Any


def humanize_key(key: str) -> str:
    """Convert snake_case key to human-readable title."""
    return key.replace("_", " ").title()


def parse_description(
    description: str | None,
    key: str,
    predicate_type: str = "enum"
) -> dict[str, Any]:
    """
    Parse markdown description into structured fields.

    Args:
        description: Full markdown description
        key: Property key (snake_case)
        predicate_type: "enum" or "boolean"

    Returns:
        dict with keys: title, description, value_descriptions, examples
    """
    result = {
        "title": humanize_key(key),
        "description": None,
        "value_descriptions": None,
        "examples": None,
    }

    if not description:
        return result

    # Split into sections
    sections = _split_sections(description)

    # Extract brief description (first paragraph before any ## header)
    result["description"] = _extract_brief_description(sections.get("main", ""))

    # Extract value descriptions (only for enum type)
    if predicate_type == "enum" and "Values" in sections:
        result["value_descriptions"] = _extract_value_descriptions(sections["Values"])

    # Extract examples
    if "Examples" in sections:
        result["examples"] = _extract_examples(sections["Examples"])

    return result


def _split_sections(text: str) -> dict[str, str]:
    """Split text into sections by ## headers."""
    sections = {}
    current_section = "main"
    current_content = []

    for line in text.split("\n"):
        if line.startswith("## "):
            if current_content:
                sections[current_section] = "\n".join(current_content).strip()
            current_section = line[3:].strip()
            current_content = []
        else:
            current_content.append(line)

    if current_content:
        sections[current_section] = "\n".join(current_content).strip()

    return sections


def _extract_brief_description(text: str) -> str | None:
    """Extract first paragraph as brief description."""
    if not text:
        return None

    # Get first paragraph (text before empty line or ###)
    paragraphs = re.split(r"\n\s*\n", text)
    if paragraphs:
        first = paragraphs[0].strip()
        # Remove any ### headers that might be in first paragraph
        lines = [l for l in first.split("\n") if not l.startswith("###")]
        return " ".join(lines).strip() or None
    return None


def _extract_value_descriptions(text: str) -> dict[str, str] | None:
    """Extract value descriptions from ### VALUE blocks."""
    result = {}

    # Match ### VALUE_NAME followed by description
    pattern = r"### (\w+)\s*\n([\s\S]*?)(?=### |\Z)"
    matches = re.findall(pattern, text)
    for value_name, desc in matches:
        # Clean up description
        clean_desc = desc.strip()
        if clean_desc:
            result[value_name] = clean_desc

    return result if result else None


def _extract_examples(text: str) -> list[str] | None:
    """Extract examples from ### Example N blocks."""
    result = []
    pattern = r"### Example \d+\s*\n([\s\S]*?)(?=### Example |\Z)"
    matches = re.findall(pattern, text)
    for example_content in matches:
        # Clean up example
        clean_example = example_content.strip()
        if clean_example:
            result.append(clean_example)

    return result if result else None
