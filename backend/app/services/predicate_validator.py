"""Validation service for applicability and prerequisites fields.

Provides validation for applicability conditions to ensure
they reference valid predicates and use correct formats.
Target-type-aware validation ensures predicates belong to the correct object type.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import NodePredicateDefinition, EdgePredicateDefinition


class ValidationError(ValueError):
    """Raised when validation fails."""
    pass


@dataclass
class PredicateRegistry:
    """Structured registry of all known predicates with type metadata."""

    # key -> set of object_type_ids the predicate applies to
    node_key_to_types: dict[str, set[str]] = field(default_factory=dict)
    # key -> set of edge_schema_ids the predicate applies to
    edge_key_to_schemas: dict[str, set[str]] = field(default_factory=dict)
    # key -> set of allowed values (for enum predicates)
    enum_values: dict[str, set[str]] = field(default_factory=dict)

    @property
    def all_keys(self) -> set[str]:
        return set(self.node_key_to_types.keys()) | set(self.edge_key_to_schemas.keys())

    def key_applies_to_node_type(self, key: str, object_type_id: str) -> bool:
        """Check if a node predicate key applies to a specific object type."""
        types = self.node_key_to_types.get(key)
        return types is not None and object_type_id in types

    def key_applies_to_any_node_type(self, key: str, object_type_ids: list[str]) -> bool:
        """Check if a node predicate key applies to at least one of the given types."""
        types = self.node_key_to_types.get(key)
        if types is None:
            return False
        return bool(types & set(object_type_ids))

    def is_node_predicate(self, key: str) -> bool:
        return key in self.node_key_to_types

    def is_edge_predicate(self, key: str) -> bool:
        return key in self.edge_key_to_schemas


async def build_predicate_registry(session: AsyncSession) -> PredicateRegistry:
    """Load all predicates from database into a structured registry."""
    registry = PredicateRegistry()

    result = await session.execute(select(NodePredicateDefinition))
    for prop in result.scalars().all():
        registry.node_key_to_types.setdefault(prop.key, set()).add(prop.object_type_id)
        if prop.type == "enum" and prop.allowed_values:
            registry.enum_values[prop.key] = set(prop.allowed_values)

    result = await session.execute(select(EdgePredicateDefinition))
    for prop in result.scalars().all():
        registry.edge_key_to_schemas.setdefault(prop.key, set()).add(prop.edge_schema_id)
        if prop.type == "enum" and prop.allowed_values:
            registry.enum_values[prop.key] = set(prop.allowed_values)

    return registry


# ---------------------------------------------------------------------------
# Target-type-aware validation (primary entry point for threat cases)
# ---------------------------------------------------------------------------

def validate_applicability_for_target(
    applicability: dict | None,
    target: dict[str, Any],
    registry: PredicateRegistry,
) -> None:
    """Validate applicability conditions against a specific target specification.

    Checks:
    - All predicate keys exist
    - Keys belong to the correct object type per scope prefix
    - Enum values are valid
    - Scope prefixes are consistent with target kind

    Args:
        applicability: The applicability dict with all_of/any_of/none_of
        target: Target specification dict with 'kind', 'node_types',
                'from_node_types', 'to_node_types'
        registry: Predicate registry with type metadata

    Raises:
        ValidationError: If any condition is invalid
    """
    if not applicability:
        return

    valid_keys = {"all_of", "any_of", "none_of"}
    invalid_keys = set(applicability.keys()) - valid_keys
    if invalid_keys:
        raise ValidationError(
            f"Invalid keys in applicability: {invalid_keys}. Allowed: {valid_keys}"
        )

    target_kind = target.get("kind", "node")

    for cond in valid_keys:
        refs = applicability.get(cond)
        if refs is not None:
            if not isinstance(refs, list):
                raise ValidationError(f"{cond} must be a list")
            if not refs:
                raise ValidationError(f"{cond} cannot be empty")
            for i, ref in enumerate(refs):
                _validate_ref_for_target(ref, target_kind, target, registry, f"{cond}[{i}]")


def _validate_ref_for_target(
    ref: Any,
    target_kind: str,
    target: dict[str, Any],
    registry: PredicateRegistry,
    path: str,
) -> None:
    """Validate a single predicate reference with target-type checking."""
    if isinstance(ref, str):
        _validate_string_ref_for_target(ref, target_kind, target, registry, path)
    elif isinstance(ref, dict):
        # Handle has_edge_to format before combinator check
        if "has_edge_to" in ref:
            _validate_has_edge_to_ref(ref, target_kind, registry, path)
        else:
            _validate_combinator_for_target(ref, target_kind, target, registry, path)
    else:
        raise ValidationError(
            f"{path}: Expected string or dict, got {type(ref).__name__}"
        )


def _validate_string_ref_for_target(
    ref: str,
    target_kind: str,
    target: dict[str, Any],
    registry: PredicateRegistry,
    path: str,
) -> None:
    """Validate string-format reference with target-type correspondence."""
    # Extract scope and bare key
    scope = "self"
    key_part = ref
    for prefix in ("self.", "from.", "to.", "edge."):
        if key_part.startswith(prefix):
            scope = prefix.rstrip(".")
            key_part = key_part[len(prefix):]
            break

    # Parse equality/inequality
    eq_match = re.match(r"^([a-z_]+)\s*(==|!=)\s*(.+)$", key_part)
    if eq_match:
        key = eq_match.group(1)
        value = eq_match.group(3).strip()
        _check_key_exists(key, ref, registry, path)
        _check_key_type_correspondence(key, scope, target_kind, target, registry, ref, path)
        _check_enum_value(key, value, registry, ref, path)
        return

    # Parse 'in' operator: key in [VAL1, VAL2, ...]
    in_match = re.match(r"^([a-z_]+)\s+in\s+\[(.+)\]$", key_part)
    if in_match:
        key = in_match.group(1)
        values = [v.strip() for v in in_match.group(2).split(",")]
        _check_key_exists(key, ref, registry, path)
        _check_key_type_correspondence(key, scope, target_kind, target, registry, ref, path)
        for value in values:
            _check_enum_value(key, value, registry, ref, path)
        return

    # Boolean pattern
    simple_match = re.match(r"^([a-z_]+)$", key_part)
    if simple_match:
        key = simple_match.group(1)
        _check_key_exists(key, ref, registry, path)
        _check_key_type_correspondence(key, scope, target_kind, target, registry, ref, path)
        return

    raise ValidationError(
        f"{path}: Invalid format '{ref}'. Expected 'predicate' or 'predicate == value'"
    )


def _check_key_exists(key: str, ref: str, registry: PredicateRegistry, path: str) -> None:
    """Check that predicate key exists in the registry."""
    if key not in registry.all_keys:
        raise ValidationError(
            f"{path}: Unknown predicate '{key}' in '{ref}'"
        )


def _check_key_type_correspondence(
    key: str,
    scope: str,
    target_kind: str,
    target: dict[str, Any],
    registry: PredicateRegistry,
    ref: str,
    path: str,
) -> None:
    """Check that predicate key belongs to the correct type for its scope."""
    is_node = registry.is_node_predicate(key)
    is_edge = registry.is_edge_predicate(key)

    # Scope vs predicate kind mismatch
    if scope in ("self", "from", "to") and not is_node and is_edge:
        raise ValidationError(
            f"{path}: '{ref}' uses {scope}. scope but '{key}' is an edge property, not a node property"
        )
    if scope == "edge" and not is_edge and is_node:
        raise ValidationError(
            f"{path}: '{ref}' uses edge. scope but '{key}' is a node property, not an edge property"
        )

    # Target-type correspondence for node-scoped predicates
    if scope == "self" and is_node:
        if target_kind == "node":
            node_types = target.get("node_types") or []
            if node_types and not registry.key_applies_to_any_node_type(key, node_types):
                applicable_types = registry.node_key_to_types.get(key, set())
                raise ValidationError(
                    f"{path}: '{key}' does not apply to target type(s) {node_types}. "
                    f"Applies to: {sorted(applicable_types)}"
                )
        elif target_kind == "edge":
            # self. on edge target = edge predicate, already checked above
            pass

    elif scope == "from" and is_node:
        from_types = target.get("from_node_types") or []
        if from_types and not registry.key_applies_to_any_node_type(key, from_types):
            applicable_types = registry.node_key_to_types.get(key, set())
            raise ValidationError(
                f"{path}: '{key}' does not apply to from-node type(s) {from_types}. "
                f"Applies to: {sorted(applicable_types)}"
            )

    elif scope == "to" and is_node:
        to_types = target.get("to_node_types") or []
        if to_types and not registry.key_applies_to_any_node_type(key, to_types):
            applicable_types = registry.node_key_to_types.get(key, set())
            raise ValidationError(
                f"{path}: '{key}' does not apply to to-node type(s) {to_types}. "
                f"Applies to: {sorted(applicable_types)}"
            )


def _check_enum_value(key: str, value: str, registry: PredicateRegistry, ref: str, path: str) -> None:
    """Check that enum value is valid."""
    if key in registry.enum_values:
        if value not in registry.enum_values[key]:
            raise ValidationError(
                f"{path}: Invalid value '{value}' for enum '{key}'. "
                f"Allowed: {sorted(registry.enum_values[key])}"
            )


def _validate_has_edge_to_ref(
    ref: dict,
    target_kind: str,
    registry: PredicateRegistry,
    path: str,
) -> None:
    """Validate {has_edge_to: {scope, condition}} format."""
    het = ref.get("has_edge_to")
    if not isinstance(het, dict):
        raise ValidationError(f"{path}: has_edge_to must be a dict, got {type(het).__name__}")

    if target_kind != "edge":
        raise ValidationError(f"{path}: has_edge_to is only valid for edge targets, got '{target_kind}'")

    scope = het.get("scope", "to")
    if scope not in ("from", "to"):
        raise ValidationError(f"{path}: has_edge_to scope must be 'from' or 'to', got '{scope}'")

    condition = het.get("condition")
    if condition is None:
        raise ValidationError(f"{path}: has_edge_to requires a 'condition' field")

    # Validate the condition references a known predicate
    if isinstance(condition, dict):
        if "eq" in condition:
            eq = condition["eq"]
            key = eq.get("key", "")
            if key not in registry.all_keys:
                raise ValidationError(f"{path}: has_edge_to references unknown predicate '{key}'")
        elif "in" in condition:
            in_ref = condition["in"]
            key = in_ref.get("key", "")
            if key not in registry.all_keys:
                raise ValidationError(f"{path}: has_edge_to references unknown predicate '{key}'")
        else:
            # Simple {key: value} format
            for key in condition:
                if key not in registry.all_keys:
                    raise ValidationError(f"{path}: has_edge_to references unknown predicate '{key}'")


def _validate_combinator_for_target(
    ref: dict,
    target_kind: str,
    target: dict[str, Any],
    registry: PredicateRegistry,
    path: str,
) -> None:
    """Validate combinator (any_of, all_of, none_of) with target checking."""
    combinators = ("any_of", "all_of", "none_of")
    found = [c for c in combinators if c in ref]

    if not found:
        raise ValidationError(
            f"{path}: Dict must contain one of: {combinators}. Got: {list(ref.keys())}"
        )

    if len(found) > 1:
        raise ValidationError(
            f"{path}: Dict must contain only one combinator. Found: {found}"
        )

    combinator = found[0]
    items = ref[combinator]

    if not isinstance(items, list):
        raise ValidationError(
            f"{path}: {combinator} must be a list, got {type(items).__name__}"
        )

    if not items:
        raise ValidationError(f"{path}: {combinator} cannot be empty")

    for i, item in enumerate(items):
        _validate_ref_for_target(item, target_kind, target, registry, f"{path}.{combinator}[{i}]")


# ---------------------------------------------------------------------------
# Convenience async entry points
# ---------------------------------------------------------------------------

async def validate_case_applicability(
    session: AsyncSession,
    applicability: dict | None,
    target: dict[str, Any] | None = None,
) -> None:
    """Validate applicability for a threat case.

    When target is provided, performs full target-type-aware validation.
    When target is None, performs basic key + enum validation only.
    """
    if not applicability:
        return

    registry = await build_predicate_registry(session)

    if target:
        validate_applicability_for_target(applicability, target, registry)
    else:
        # Fallback: basic validation without target-type checking
        validate_applicability(applicability, registry.all_keys, registry.enum_values)


async def validate_control_prerequisites(
    session: AsyncSession,
    prerequisites: list | None,
) -> None:
    """Validate prerequisites for a control.

    Controls don't have a target type, so only basic key + enum validation.
    """
    if not prerequisites:
        return

    registry = await build_predicate_registry(session)
    validate_prerequisites(prerequisites, registry.all_keys, registry.enum_values)


# ---------------------------------------------------------------------------
# Basic validation (no target-type checking, used for control prerequisites)
# ---------------------------------------------------------------------------

def validate_applicability(
    applicability: dict | None,
    known_predicates: set[str],
    enum_values: dict[str, set[str]],
) -> None:
    """Basic applicability validation without target-type checking."""
    if not applicability:
        return

    valid_keys = {"all_of", "any_of", "none_of"}
    invalid_keys = set(applicability.keys()) - valid_keys

    if invalid_keys:
        raise ValidationError(
            f"Invalid keys in applicability: {invalid_keys}. Allowed: {valid_keys}"
        )

    for cond in valid_keys:
        refs = applicability.get(cond)
        if refs is not None:
            if not isinstance(refs, list):
                raise ValidationError(f"{cond} must be a list")
            if not refs:
                raise ValidationError(f"{cond} cannot be empty")
            for i, ref in enumerate(refs):
                validate_predicate_ref(ref, known_predicates, enum_values, f"{cond}[{i}]")


def validate_predicate_ref(
    ref: Any,
    known_predicates: set[str],
    enum_values: dict[str, set[str]],
    path: str = "",
) -> None:
    """Validate a single predicate reference (basic: key exists + enum value)."""
    if isinstance(ref, str):
        _validate_string_ref(ref, known_predicates, enum_values, path)
    elif isinstance(ref, dict):
        if "has_edge_to" in ref:
            # Basic validation — just check condition predicates exist
            het = ref["has_edge_to"]
            if isinstance(het, dict):
                condition = het.get("condition", {})
                if isinstance(condition, dict):
                    if "eq" in condition:
                        key = condition["eq"].get("key", "")
                        if key and key not in known_predicates:
                            raise ValidationError(f"{path}: has_edge_to references unknown predicate '{key}'")
        else:
            _validate_combinator(ref, known_predicates, enum_values, path)
    else:
        raise ValidationError(
            f"{path}: Expected string or dict, got {type(ref).__name__}"
        )


def _validate_string_ref(
    ref: str,
    known_predicates: set[str],
    enum_values: dict[str, set[str]],
    path: str,
) -> None:
    """Validate string-format reference."""
    key_part = ref
    for prefix in ("self.", "from.", "to.", "edge."):
        if key_part.startswith(prefix):
            key_part = key_part[len(prefix):]
            break

    # Parse 'in' with bracket syntax: key in [VAL1, VAL2]
    in_match = re.match(r"^([a-z_]+)\s+in\s+\[(.+)\]$", key_part)
    if in_match:
        key = in_match.group(1)
        values = [v.strip() for v in in_match.group(2).split(",")]
        if key not in known_predicates:
            raise ValidationError(
                f"{path}: Unknown predicate '{key}' in '{ref}'"
            )
        if key in enum_values:
            for value in values:
                if value not in enum_values[key]:
                    raise ValidationError(
                        f"{path}: Invalid value '{value}' for enum '{key}'. "
                        f"Allowed: {sorted(enum_values[key])}"
                    )
        return

    # Parse equality/inequality: key == VALUE or key != VALUE
    eq_match = re.match(r"^([a-z_]+)\s*(==|!=)\s*(.+)$", key_part)
    if eq_match:
        key = eq_match.group(1)
        value = eq_match.group(3).strip()
        if key not in known_predicates:
            raise ValidationError(
                f"{path}: Unknown predicate '{key}' in '{ref}'"
            )
        if key in enum_values:
            if value not in enum_values[key]:
                raise ValidationError(
                    f"{path}: Invalid value '{value}' for enum '{key}'. "
                    f"Allowed: {sorted(enum_values[key])}"
                )
        return

    simple_match = re.match(r"^([a-z_]+)$", key_part)
    if simple_match:
        key = simple_match.group(1)
        if key not in known_predicates:
            raise ValidationError(
                f"{path}: Unknown predicate '{key}' in '{ref}'"
            )
        return

    raise ValidationError(
        f"{path}: Invalid format '{ref}'. "
        f"Expected 'predicate' or 'predicate == value'"
    )


def _validate_combinator(
    ref: dict,
    known_predicates: set[str],
    enum_values: dict[str, set[str]],
    path: str,
) -> None:
    """Validate combinator (any_of, all_of, none_of)."""
    combinators = ("any_of", "all_of", "none_of")
    found = [c for c in combinators if c in ref]

    if not found:
        raise ValidationError(
            f"{path}: Dict must contain one of: {combinators}. Got: {list(ref.keys())}"
        )

    if len(found) > 1:
        raise ValidationError(
            f"{path}: Dict must contain only one combinator. Found: {found}"
        )

    combinator = found[0]
    items = ref[combinator]

    if not isinstance(items, list):
        raise ValidationError(
            f"{path}: {combinator} must be a list, got {type(items).__name__}"
        )

    if not items:
        raise ValidationError(f"{path}: {combinator} cannot be empty")

    for i, item in enumerate(items):
        validate_predicate_ref(item, known_predicates, enum_values, f"{path}.{combinator}[{i}]")


def validate_prerequisites(
    prerequisites: list | None,
    known_predicates: set[str],
    enum_values: dict[str, set[str]],
) -> None:
    """Validate control prerequisites."""
    if not prerequisites:
        return

    if not isinstance(prerequisites, list):
        raise ValidationError(f"prerequisites must be a list")

    for i, ref in enumerate(prerequisites):
        validate_predicate_ref(ref, known_predicates, enum_values, f"prerequisites[{i}]")
