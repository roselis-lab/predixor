# threat-model-api/app/schemas/control_implementation.py
"""Schemas for ControlImplementation endpoints."""
from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class ControlImplementationBase(BaseModel):
    """Base fields for control implementation."""

    control_id: str = Field(..., description="Control ID from library")
    target_kind: str = Field(..., description="Target scope: node, edge, or system")
    target_id: UUID | None = Field(None, description="Target ID (null for system-level)")
    status: str = Field(default="not_implemented", description="Implementation status")
    assessor_notes: str | None = Field(None, description="Notes from assessor")


class ControlImplementationCreate(ControlImplementationBase):
    """Schema for creating a control implementation."""

    pass


class ControlImplementationUpdate(BaseModel):
    """Schema for updating a control implementation."""

    status: str | None = None
    assessor_notes: str | None = None


class ControlImplementation(ControlImplementationBase):
    """Schema for ControlImplementation in responses."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    assessment_id: UUID
    updated_at: datetime

    # Enriched fields (populated from control library)
    control_title: str | None = None
    control_type: str | None = None
    requirement_level: str | None = None
