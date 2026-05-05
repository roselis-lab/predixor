from typing import Optional
from pydantic import BaseModel, ConfigDict, Field
from enum import Enum


class Complexity(str, Enum):
    """Implementation complexity levels."""
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"


class ResolvedPredicate(BaseModel):
    """Structured resolved predicate for display."""
    title: Optional[str] = None
    value: Optional[str] = None
    values: Optional[list[str]] = None
    key: Optional[str] = None
    raw_value: Optional[str] = None
    negated: Optional[bool] = None
    combinator: Optional[str] = None  # "any_of", "all_of", "none_of"
    items: Optional[list["ResolvedPredicate"]] = None
    raw: Optional[str] = None


class ControlType(str, Enum):
    """Control classification by nature of impact."""
    PREVENTIVE_HARD = "PREVENTIVE_HARD"
    PREVENTIVE_SOFT = "PREVENTIVE_SOFT"
    DETECTIVE = "DETECTIVE"
    CORRECTIVE = "CORRECTIVE"


class RequirementLevel(str, Enum):
    """Control application requirement level."""
    MANDATORY = "MANDATORY"
    RECOMMENDED = "RECOMMENDED"


class ImplementationItem(BaseModel):
    name: str = Field(..., description="Approach name")
    complexity: Complexity | None = Field(None, description="Implementation effort: low, medium, high")
    description: str | None = Field(None, description="Description with trade-offs")


class ControlBase(BaseModel):
    title: str | None = Field(None, description="Control title")
    description: str | None = Field(None, description="Core protective mechanism — what it does and how it works")
    notes: str | None = Field(None, description="Additional notes")
    requirement_level: RequirementLevel | None = Field(None, description="MANDATORY or RECOMMENDED")
    control_type: ControlType = Field(..., description="Type: PREVENTIVE_HARD, PREVENTIVE_SOFT, DETECTIVE, CORRECTIVE")
    control_prerequisites: list[str] | None = Field(None, description="Prerequisites for control (as condition strings)")
    resolved_prerequisites: list[ResolvedPredicate] | None = None
    implementations: list[ImplementationItem] | None = Field(None, description="Technical implementation options")


class ControlCreate(ControlBase):
    id: str = Field(..., description="Unique control ID (e.g., CTRL-INPUT-FILTERING)")


class ControlUpdate(BaseModel):
    title: str | None = None
    description: str | None = None
    notes: str | None = None
    control_type: ControlType | None = None
    requirement_level: RequirementLevel | None = None
    control_prerequisites: list[str] | None = None
    implementations: list[ImplementationItem] | None = None


class Control(ControlBase):
    model_config = ConfigDict(from_attributes=True)

    id: str


class LinkedCase(BaseModel):
    """Linked case with rationale."""

    case_id: str
    rationale: str


class ControlDetailResponse(BaseModel):
    """Full control details with linked cases."""

    id: str
    title: str | None = None
    description: str | None = None
    control_type: ControlType
    requirement_level: RequirementLevel | None = None
    control_prerequisites: list[str] | None = None
    implementations: list[ImplementationItem] | None = None
    notes: str | None = None
    linked_cases: list[LinkedCase] = []
