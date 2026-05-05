"""Predicate resolution service for human-readable display.

Supported formats:
- Boolean: "self.agent_can_trigger_toolcall"
- Enum equality: "self.tool_operation_class == DELETE"
- Enum inequality: "self.tool_network_egress != NONE"
- Combinators: all_of, any_of, none_of (with nested refs)
"""
from __future__ import annotations

import re
from typing import Any


def resolve_predicate_ref(
    ref: str | dict,
    predicates: list[dict],
    lang: str = "ru"
) -> dict:
    """Convert predicate ref to structured format for display."""
    if isinstance(ref, dict):
        return _resolve_combinator(ref, predicates, lang)
    return _resolve_string_ref(ref, predicates, lang)


def _resolve_combinator(ref: dict, predicates: list[dict], lang: str) -> dict:
    """Resolve combinator (any_of, all_of, none_of) to structured format."""
    if "any_of" in ref:
        items = [resolve_predicate_ref(r, predicates, lang) for r in ref["any_of"]]
        return {"combinator": "any_of", "items": items}
    elif "all_of" in ref:
        items = [resolve_predicate_ref(r, predicates, lang) for r in ref["all_of"]]
        return {"combinator": "all_of", "items": items}
    elif "none_of" in ref:
        items = [resolve_predicate_ref(r, predicates, lang) for r in ref["none_of"]]
        return {"combinator": "none_of", "items": items}

    # Fallback for unknown dict format
    return {"raw": str(ref)}


def _resolve_string_ref(ref: str, predicates: list[dict], lang: str) -> dict:
    """Resolve string-format predicate reference to structured format."""
    # Remove scope prefix (self., from., to., edge.)
    key_part = ref
    scope = "self"
    for prefix in ("self.", "from.", "to.", "edge."):
        if key_part.startswith(prefix):
            scope = prefix.rstrip(".")
            key_part = key_part[len(prefix):]
            break

    # Pattern: "predicate == VALUE"
    eq_match = re.match(r"^([a-z_]+)\s*==\s*(.+)$", key_part)
    if eq_match:
        key = eq_match.group(1)
        value = eq_match.group(2).strip()
        return _resolve_comparison(key, value, predicates, lang, scope)


    # Pattern: "predicate != VALUE"
    neq_match = re.match(r"^([a-z_]+)\s*!=\s*(.+)$", key_part)
    if neq_match:
        key = neq_match.group(1)
        value = neq_match.group(2).strip()
        result = _resolve_comparison(key, value, predicates, lang, scope)
        result["negated"] = True
        return result

    # Pattern: "predicate" (boolean) — only title, no value for true
    simple_match = re.match(r"^([a-z_]+)$", key_part)
    if simple_match:
        key = simple_match.group(1)
        predicate = _find_predicate(key, predicates)
        if predicate and predicate.get("title"):
            return {"title": predicate["title"], "key": key}
        return {"title": _humanize_key(key), "key": key}

    # Fallback: return as-is
    return {"raw": ref}


def _resolve_comparison(key: str, value: str, predicates: list[dict], lang: str, scope: str) -> dict:
    """Resolve a comparison like 'tool_operation_class == DELETE' to structured format."""
    predicate = _find_predicate(key, predicates)
    title = predicate.get("title") if predicate else _humanize_key(key)

    # Handle boolean comparisons: == true, == false
    if value.lower() == "true":
        return {"title": title, "boolean_value": True, "key": key}
    if value.lower() == "false":
        return {"title": title, "boolean_value": False, "key": key}

    # Handle enum comparisons with value descriptions
    value_descriptions = (predicate.get("value_descriptions") if predicate else None) or {}
    value_desc = value_descriptions.get(value)
    display_value = value_desc if value_desc else value

    return {"title": title, "value": display_value, "raw_value": value, "key": key}


def _find_predicate(key: str, predicates: list[dict]) -> dict | None:
    """Find predicate definition by key."""
    for pred in predicates:
        if pred["key"] == key:
            return pred
    return None


def _humanize_key(key: str) -> str:
    """Convert snake_case to human-readable."""
    return key.replace("_", " ").title()


def _group_by_title(items: list[dict]) -> list[dict]:
    """Group items with same title (for any_of display)."""
    if not items:
        return []

    # Check if any items have combinators (nested) - don't group those
    for item in items:
        if "combinator" in item:
            return items  # Return as-is if nested combinators

    grouped = {}
    for item in items:
        title = item.get("title", "")
        if title not in grouped:
            grouped[title] = {"title": title, "values": [], "keys": []}

        # Add value if not already present
        value = item.get("value", "")
        if value and value not in grouped[title]["values"]:
            grouped[title]["values"].append(value)
        if item.get("key"):
            grouped[title]["keys"].append(item["key"])

    # Convert to list, flattening single-value groups
    result = []
    for title, group in grouped.items():
        if len(group["values"]) == 1:
            result.append({"title": title, "value": group["values"][0]})
        else:
            result.append(group)

    return result


def resolve_applicability(
    applicability: dict | None,
    predicates: list[dict],
    lang: str = "ru"
) -> dict | None:
    """Resolve all predicate refs in applicability conditions to structured format."""
    if not applicability:
        return None

    result = {}

    # all_of: keep as list (AND conditions)
    if "all_of" in applicability:
        refs = applicability["all_of"]
        items = [resolve_predicate_ref(ref, predicates, lang) for ref in refs]
        result["all_of"] = items

    # any_of: group by title for cleaner display
    if "any_of" in applicability:
        refs = applicability["any_of"]
        items = [resolve_predicate_ref(ref, predicates, lang) for ref in refs]
        result["any_of"] = _group_by_title(items)

    # none_of: keep as list
    if "none_of" in applicability:
        refs = applicability["none_of"]
        items = [resolve_predicate_ref(ref, predicates, lang) for ref in refs]
        result["none_of"] = items

    return result if result else None


def resolve_prerequisites(
    prerequisites: list | None,
    predicates: list[dict],
    lang: str = "ru"
) -> list[dict] | None:
    """Resolve control prerequisites to structured format."""
    if not prerequisites:
        return None

    return [
        resolve_predicate_ref(ref, predicates, lang)
        for ref in prerequisites
    ]
