# backend/app/schemas/threat_library.py
"""Schemas for threat library responses."""
from pydantic import BaseModel

from app.schemas.threat import Threat
from app.schemas.control import Control
from app.schemas.predicate import PredicateResponseSchema
from app.schemas.edge_schema import EdgeSchemaSchema
from app.schemas.object_type import ObjectTypeBrief


class ThreatLibraryResponse(BaseModel):
    """Response for full threat library."""

    threats: list[Threat]
    controls: list[Control]
    predicates: list[PredicateResponseSchema]
    edge_schemas: list[EdgeSchemaSchema]
    object_types: list[ObjectTypeBrief]
