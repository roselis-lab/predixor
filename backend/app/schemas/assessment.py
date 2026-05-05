# threat-model-api/app/schemas/assessment.py
"""Schemas for Assessment endpoints."""
from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.common import ORMModel


class AssessmentBase(BaseModel):
    """Base fields for assessment."""

    library_version: str = Field(..., description="Pinned library version")
    status: str = Field(default="draft", description="Assessment status: draft or final")


class AssessmentCreate(AssessmentBase):
    """Schema for creating an assessment."""

    product_id: UUID = Field(..., description="Product to assess")


class AssessmentUpdate(BaseModel):
    """Schema for updating an assessment."""

    status: str | None = None
    updated_by: str | None = None


class Assessment(AssessmentBase):
    """Schema for Assessment in responses."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    product_id: UUID
    revision_number: int
    created_at: datetime
    updated_at: datetime
    updated_by: str | None = None


class AssessmentSummary(BaseModel):
    """Brief assessment info for list views."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    product_id: UUID
    product_name: str | None = None
    library_version: str
    status: str
    revision_number: int
    created_at: datetime
    updated_at: datetime


# ============================================================================
# Enhanced Analysis Response Schemas
# ============================================================================


class ControlSummary(BaseModel):
    """Brief control info for analysis response."""

    control_id: str
    title: str
    description: str | None = None
    control_type: str
    requirement_level: str


class MatchedCondition(BaseModel):
    """Human-readable matched condition for tracing why a threat applies."""

    predicate_key: str           # e.g., "accepts_user_input"
    description: str             # e.g., "Agent accepts free-form user input"
    node_id: str | None = None   # e.g., "agent-1"
    node_name: str | None = None # e.g., "Customer Service Agent"
    value: str | bool            # e.g., "true" or "FILE_HTML"


class ApplicableCaseEnhanced(BaseModel):
    """Enhanced applicable case with full details."""

    case_id: str
    description: str | None = None
    target_kind: str
    target_ids: list[str]
    target_names: list[str]
    required_controls: list[ControlSummary]
    applicability_reason: str | None = None
    implementation_status: dict[str, str] | None = None  # control_id -> status
    matched_conditions: list[MatchedCondition] = []  # Human-readable tracing


class ThreatAssessmentEnhanced(BaseModel):
    """Enhanced threat assessment with full details."""

    threat_id: str
    title: str
    description: str | None = None
    examples: list[dict] | None = None
    consequences: dict | None = None
    applicable_cases: list[ApplicableCaseEnhanced]
    risk_level: str
    coverage_percent: int = 0


class AnalysisSummary(BaseModel):
    """Summary statistics for an analysis."""

    total_threats: int
    total_required_controls: int
    total_implemented_controls: int
    overall_coverage_percent: int
    high_risk_count: int
    medium_risk_count: int
    low_risk_count: int


class ControlImplementationSummary(BaseModel):
    """Summary of a control implementation."""

    id: str
    control_id: str
    control_title: str | None
    target_kind: str
    target_id: str | None
    status: str
    assessor_notes: str | None


class AnalysisResponseEnhanced(BaseModel):
    """Enhanced analysis response."""

    assessment_id: UUID
    product_id: UUID
    product_name: str
    library_version: str
    threats: list[ThreatAssessmentEnhanced]
    control_implementations: list[ControlImplementationSummary]
    summary: AnalysisSummary
