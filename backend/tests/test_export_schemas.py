"""Tests for export schemas."""
from app.schemas.export import ThreatCaseExport, ThreatExport, ControlExport
from app.schemas.threat import ThreatTargetBase, ApplicabilityCondition


def test_threat_case_export_minimal():
    ce = ThreatCaseExport(id="T-INJECT-direct")
    dumped = ce.model_dump(exclude_none=True, exclude_defaults=True)
    assert dumped == {"id": "T-INJECT-direct"}
    assert "title" not in dumped
    assert "description" not in dumped


def test_threat_case_export_full():
    ce = ThreatCaseExport(
        id="T-INJECT-direct",
        title="Direct prompt injection",
        description="User input directly in prompt",
        target=ThreatTargetBase(kind="node", node_types=["agent"]),
        applicability=ApplicabilityCondition(all_of=["user_input_channels != NONE"]),
    )
    dumped = ce.model_dump(exclude_none=True)
    assert dumped["title"] == "Direct prompt injection"
    assert dumped["target"]["kind"] == "node"


def test_threat_export_with_cases():
    te = ThreatExport(
        id="T-INJECT",
        title="Prompt Injection",
        cases=[ThreatCaseExport(id="T-INJECT-direct", title="Direct")],
    )
    assert len(te.cases) == 1
    assert te.cases[0].title == "Direct"


def test_control_export():
    ce = ControlExport(id="CTRL-INPUT-FILTERING", title="Input Filtering")
    dumped = ce.model_dump(exclude_none=True, exclude_defaults=True)
    assert dumped == {"id": "CTRL-INPUT-FILTERING", "title": "Input Filtering"}
