# threat-model-api/app/schemas/export.py
from pydantic import BaseModel, Field

from app.schemas.threat import (
    ThreatTargetBase,
    ApplicabilityCondition,
    RequiredControlWithRationale,
)
from app.schemas.control import ImplementationItem, ControlType, RequirementLevel


class ThreatCaseExport(BaseModel):
    id: str
    title: str | None = None
    description: str | None = None
    target: ThreatTargetBase | None = None
    applicability: ApplicabilityCondition | None = None
    required_controls: list[RequiredControlWithRationale] = Field(default_factory=list)


class ThreatExport(BaseModel):
    id: str
    title: str | None = None
    description: str | None = None
    examples: list[str | dict] = Field(default_factory=list)
    consequences: str | None = None
    cases: list[ThreatCaseExport] = Field(default_factory=list)


class ControlExport(BaseModel):
    id: str
    title: str | None = None
    description: str | None = None
    control_type: ControlType | None = None
    requirement_level: RequirementLevel | None = None
    control_prerequisites: list[str] = Field(default_factory=list)
    implementations: list[ImplementationItem] = Field(default_factory=list)
    notes: str | None = None
