# backend/app/schemas/edge_schema.py
"""Schemas for edge schema responses."""
from pydantic import BaseModel


class EdgePredicateSchema(BaseModel):
    """Schema for edge predicate in responses."""

    key: str
    type: str
    title: str | None = None
    description: str | None = None
    examples: list[str] | None = None
    value_descriptions: dict[str, str] | None = None
    allowed_values: list[str] | None = None


class EdgeSchemaSchema(BaseModel):
    """Schema for EdgeSchema in responses."""

    id: str
    from_object_type: str
    to_object_type: str
    description: str | None = None
    predicates: list[EdgePredicateSchema] = []
