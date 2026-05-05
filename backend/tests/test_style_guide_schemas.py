"""Tests for style guide pydantic schemas."""
from app.schemas.style_guide import (
    StyleGuideFieldRead,
    StyleGuideFieldUpdate,
    StyleGuideEntity,
    StyleGuideFull,
    CoverageReport,
)


def test_field_read_minimal():
    payload = {
        "entity_type": "threat",
        "field_name": "title",
    }
    obj = StyleGuideFieldRead.model_validate(payload)
    assert obj.entity_type == "threat"
    assert obj.purpose is None
    assert obj.is_orphan is False


def test_update_partial_excludes_unset():
    upd = StyleGuideFieldUpdate(purpose="A purpose", examples=["one", "two"])
    dumped = upd.model_dump(exclude_unset=True)
    assert "purpose" in dumped and "examples" in dumped
    assert "avoid" not in dumped
    assert "instructions" not in dumped


def test_full_guide_nesting():
    payload = {
        "entities": {
            "threat": {
                "entity_type": "threat",
                "fields": {
                    "title": {"entity_type": "threat", "field_name": "title", "purpose": "x"},
                },
            },
        }
    }
    obj = StyleGuideFull.model_validate(payload)
    assert obj.entities["threat"].fields["title"].purpose == "x"


def test_coverage_report_bounds():
    payload = {
        "overall": 50,
        "entities": [
            {
                "entity_type": "threat",
                "overall": 50,
                "fields": [{"field_name": "title", "completeness": 50, "is_orphan": False}],
            }
        ],
    }
    obj = CoverageReport.model_validate(payload)
    assert obj.overall == 50
    assert obj.entities[0].fields[0].completeness == 50
