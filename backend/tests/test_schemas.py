# threat-model-api/tests/test_schemas.py
"""Tests for Pydantic schemas."""
import pytest
from datetime import datetime
from uuid import uuid4

from app.schemas.assessment import Assessment, AssessmentCreate, AssessmentUpdate


def test_assessment_create_schema():
    """Test AssessmentCreate validation."""
    product_id = uuid4()
    schema = AssessmentCreate(
        product_id=product_id,
        library_version="1.0.0",
    )
    assert schema.product_id == product_id
    assert schema.library_version == "1.0.0"
    assert schema.status == "draft"  # default


def test_assessment_update_schema():
    """Test AssessmentUpdate validation."""
    schema = AssessmentUpdate(status="final")
    assert schema.status == "final"


def test_assessment_response_schema():
    """Test Assessment response schema."""
    assessment_id = uuid4()
    product_id = uuid4()
    now = datetime.utcnow()

    schema = Assessment(
        id=assessment_id,
        product_id=product_id,
        library_version="1.0.0",
        status="draft",
        revision_number=1,
        created_at=now,
        updated_at=now,
    )
    assert schema.id == assessment_id
    assert schema.library_version == "1.0.0"
