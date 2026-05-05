# threat-model-api/app/schemas/threat.py
from pydantic import BaseModel, ConfigDict, Field, model_validator
from typing import Any, Optional

from app.schemas.common import ORMModel


class ThreatTargetBase(BaseModel):
    kind: str = Field(..., description="Target kind: node or edge")
    node_types: list[str] | None = Field(None)
    from_node_types: list[str] | None = Field(None)
    to_node_types: list[str] | None = Field(None)


class ApplicabilityCondition(BaseModel):
    all_of: list[str | dict] | None = None
    any_of: list[str | dict] | None = None
    none_of: list[str | dict] | None = None


class RequiredControlWithRationale(BaseModel):
    """Control reference with rationale for threat case."""
    control_id: str
    rationale: str | None = None
    applies_to: str | None = None


class ThreatCaseBase(BaseModel):
    title: str | None = None
    description: str | None = None
    target: ThreatTargetBase | None = None
    applicability: ApplicabilityCondition | None = None
    required_controls: list[RequiredControlWithRationale] | None = None
    notes: str | None = None


class ThreatCaseCreate(ThreatCaseBase):
    id: str = Field(..., description="Unique case ID")


class ThreatCaseUpdate(BaseModel):
    title: str | None = None
    description: str | None = None
    applicability: ApplicabilityCondition | None = None
    required_controls: list[RequiredControlWithRationale] | None = None
    notes: str | None = None


class ThreatCase(BaseModel):
    """Schema for ThreatCase in responses."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    threat_id: str
    title: str | None = None
    description: str | None = None
    target: ThreatTargetBase | None = None
    applicability: dict | None = None
    resolved_applicability: dict | None = None
    required_controls: list[RequiredControlWithRationale] = Field(default_factory=list)
    _canonical: Optional[dict] = None

    @model_validator(mode="before")
    @classmethod
    def build_target_from_orm(cls, data: Any) -> Any:
        """Build target object from database columns."""
        if isinstance(data, dict):
            return data
        target_kind = getattr(data, "target_kind", None)
        if target_kind:
            target = {
                "kind": target_kind,
                "node_types": getattr(data, "target_node_types", None),
                "from_node_types": getattr(data, "target_from_node_types", None),
                "to_node_types": getattr(data, "target_to_node_types", None),
            }
            return {
                "id": data.id,
                "threat_id": data.threat_id,
                "title": getattr(data, "title", None),
                "description": data.description,
                "target": target,
                "applicability": data.applicability,
                "resolved_applicability": getattr(data, "resolved_applicability", None),
                "required_controls": getattr(data, "_required_controls", []) if hasattr(data, "_required_controls") else [],
            }
        return data


class ThreatBase(BaseModel):
    title: str | None = Field(None, description="Threat title")
    description: str | None = Field(None, description="Threat description")
    examples: list[str | dict] | None = Field(None, description="Example scenarios")
    consequences: str | None = Field(None, description="Impact description")


class ThreatCreate(ThreatBase):
    id: str = Field(..., description="Unique threat ID (e.g., T-INJECT)")


class ThreatUpdate(BaseModel):
    title: str | None = None
    description: str | None = None
    examples: list[str | dict] | None = None
    consequences: str | None = None


class Threat(BaseModel):
    """Schema for Threat in responses."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    title: str | None = None
    description: str | None = None
    examples: list[str | dict] | None = None
    consequences: str | None = None
    cases: list[ThreatCase] = Field(default_factory=list)
    _canonical: Optional[dict] = None


class ThreatSummary(BaseModel):
    """Brief threat info for list views."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    title: str | None = None
    description: str | None = None
    case_count: int = 0
    _canonical: Optional[dict] = None
