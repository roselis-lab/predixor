"""Tests for analysis schemas."""
import pytest
from pydantic import ValidationError

from app.schemas.analysis import (
    MatchedCondition,
    AssessmentMatch,
    AnalysisSummary,
    AnalysisResult,
    ControlSummary,
)


def test_matched_condition_boolean_value():
    mc = MatchedCondition(
        predicate_key="user_input_channels",
        description="Channels for user input",
        node_id="agent-1",
        node_name="My Agent",
        value="DIRECT",
    )
    assert mc.value == "DIRECT"


def test_matched_condition_string_value():
    mc = MatchedCondition(
        predicate_key="tool_data_sensitivity",
        description="Data sensitivity",
        node_id="tool-1",
        node_name="My Tool",
        value="PII",
    )
    assert mc.value == "PII"


def test_matched_condition_rejects_invalid_value():
    with pytest.raises(ValidationError):
        MatchedCondition(
            predicate_key="test",
            description="test",
            node_id="n1",
            node_name="node",
            value=[1, 2, 3],  # not bool | str
        )


def test_assessment_match_defaults():
    am = AssessmentMatch(
        threat_id="T-INJECT",
        case_id="T-INJECT-direct",
        target_kind="node",
        target_id="agent-1",
        target_name="My Agent",
        reason="Predicate matched",
    )
    assert am.threat_title is None
    assert am.required_controls == []
    assert am.matched_conditions == []


def test_analysis_summary_defaults():
    s = AnalysisSummary()
    assert s.applicable_threat_count == 0
    assert s.by_target_kind == {}


def test_analysis_result_defaults():
    r = AnalysisResult()
    assert r.applicable_threats == []
    assert r.controls == {}
    assert isinstance(r.summary, AnalysisSummary)


def test_control_summary():
    cs = ControlSummary(control_id="CTRL-1", title="Filter input")
    assert cs.control_id == "CTRL-1"
