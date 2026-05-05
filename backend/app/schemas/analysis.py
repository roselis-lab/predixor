# threat-model-api/app/schemas/analysis.py
from typing import Literal

from pydantic import BaseModel, Field


class MatchedCondition(BaseModel):
    predicate_key: str
    description: str
    node_id: str
    node_name: str
    value: bool | str
    scope: Literal["self", "from", "to", "edge"] | None = None


class AssessmentMatch(BaseModel):
    threat_id: str
    threat_title: str | None = None
    threat_description: str | None = None
    case_id: str
    case_title: str | None = None
    case_description: str | None = None
    target_kind: Literal["node", "edge"]
    target_id: str
    target_name: str
    required_controls: list[str] = Field(default_factory=list)
    reason: str
    matched_conditions: list[MatchedCondition] = Field(default_factory=list)


class ControlSummary(BaseModel):
    """Control snapshot in analysis results (not full Control schema)."""

    control_id: str
    title: str | None = None
    description: str | None = None
    control_type: str | None = None
    requirement_level: str | None = None
    implementations: list[dict[str, str]] | None = None
    complexity: str | None = None


class AnalysisSummary(BaseModel):
    applicable_threat_count: int = 0
    unique_controls_count: int = 0
    by_target_kind: dict[Literal["node", "edge"], int] = Field(default_factory=dict)


class AnalysisResult(BaseModel):
    applicable_threats: list[AssessmentMatch] = Field(default_factory=list)
    controls: dict[str, ControlSummary] = Field(default_factory=dict)
    summary: AnalysisSummary = Field(default_factory=AnalysisSummary)
