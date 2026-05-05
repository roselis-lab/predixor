# backend/app/schemas/predicate.py
"""Schema for predicate responses."""
from pydantic import BaseModel


class PredicateResponseSchema(BaseModel):
    """Schema for predicate in responses (derived from PredicateDefinitions)."""

    key: str
    title: str | None = None
    description: str | None = None
    examples: list[str] | None = None
    value_descriptions: dict[str, str] | None = None
    type: str  # "boolean" | "enum" | "string"
    scope: str  # "node" | "edge"
    allowed_values: list[str] | None = None
    applies_to_object_type_ids: list[str] | None = None
    applies_to_edges_from: list[str] | None = None
    applies_to_edges_to: list[str] | None = None
    applicable_when: dict | None = None
