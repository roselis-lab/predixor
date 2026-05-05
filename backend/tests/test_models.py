# threat-model-api/tests/test_models.py
"""Tests for models."""
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.database import Base
from app.models.threat import Threat, ThreatCase
from app.models.control import Control


@pytest.fixture
def db_session():
    engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine)
    session = Session()
    yield session
    session.close()


def test_create_threat_with_case(db_session):
    """Test creating a threat with a case."""
    threat = Threat(
        id="T-INJECT",
        title="Prompt Injection",
        description="Attacker injects malicious instructions",
    )
    db_session.add(threat)
    db_session.commit()

    case = ThreatCase(
        id="T-INJECT-direct",
        threat_id="T-INJECT",
        description="Direct injection through user input",
        target_kind="node",
        target_node_types=["agent"],
        applicability={"all_of": ["self.user_input_channels != NONE"]},
    )
    db_session.add(case)
    db_session.commit()

    # Add control via junction table
    from app.models.threat import ThreatCaseControl

    junction = ThreatCaseControl(
        id="T-INJECT-direct::CTRL-INPUT-FILTERING",
        case_id="T-INJECT-direct",
        control_id="CTRL-INPUT-FILTERING",
        rationale="Filters user input",
    )
    db_session.add(junction)
    db_session.commit()

    result = db_session.get(Threat, "T-INJECT")
    assert len(result.cases) == 1
    assert result.cases[0].id == "T-INJECT-direct"


def test_create_control(db_session):
    """Test creating a control."""
    control = Control(
        id="CTRL-INPUT-FILTERING",
        title="Input filtering and sanitization",
        description="Filter and sanitize user input",
        control_type="PREVENTIVE_HARD",
        requirement_level="MANDATORY",
    )
    db_session.add(control)
    db_session.commit()

    result = db_session.get(Control, "CTRL-INPUT-FILTERING")
    assert result.id == "CTRL-INPUT-FILTERING"
    assert result.control_type == "PREVENTIVE_HARD"
    assert result.requirement_level == "MANDATORY"


# =============================================================================
# Product model tests
# =============================================================================


def test_create_product_with_node(db_session):
    """Test creating a product with nodes."""
    from app.models.product import Product, Node
    from app.models import ObjectType

    # First create an object type
    object_type = ObjectType(id="agent", description="AI agent")
    db_session.add(object_type)
    db_session.commit()

    product = Product(name="Test Product", version="1.0")
    db_session.add(product)
    db_session.commit()

    node = Node(
        product_id=product.id,
        object_type_id="agent",
        name="MyAgent",
    )
    db_session.add(node)
    db_session.commit()

    result = db_session.get(Product, product.id)
    assert result.name == "Test Product"
    assert len(result.nodes) == 1
    assert result.nodes[0].name == "MyAgent"


# =============================================================================
# Audit model tests
# =============================================================================


def test_create_change_history(db_session):
    """Test creating change history entry."""
    from app.models.audit import ChangeHistory

    history = ChangeHistory(
        entity_type="control",
        entity_id="CTRL-INPUT-FILTERING",
        action="update",
        old_value={"description": "old"},
        new_value={"description": "new"},
        changed_by="agent",
    )
    db_session.add(history)
    db_session.commit()

    result = db_session.get(ChangeHistory, history.id)
    assert result.entity_type == "control"
    assert result.action == "update"
    assert result.changed_by == "agent"


# =============================================================================
# Assessment model tests
# =============================================================================


def test_create_assessment(db_session):
    """Test creating an assessment for a product."""
    from app.models.product import Product
    from app.models.assessment import Assessment

    # Create product
    product = Product(name="Test Product", version="1.0")
    db_session.add(product)
    db_session.commit()

    # Create assessment
    assessment = Assessment(
        product_id=product.id,
        library_version="1.0.0",
        status="draft",
    )
    db_session.add(assessment)
    db_session.commit()

    result = db_session.get(Assessment, assessment.id)
    assert result.product_id == product.id
    assert result.library_version == "1.0.0"
    assert result.status == "draft"
    assert result.revision_number == 1


# =============================================================================
# ControlImplementation model tests
# =============================================================================


def test_create_control_implementation(db_session):
    """Test creating a control implementation."""
    from app.models.product import Product, Node
    from app.models.assessment import Assessment
    from app.models.control import ControlImplementation
    from app.models import ObjectType

    # Setup prerequisites
    object_type = ObjectType(id="agent", description="AI agent")
    db_session.add(object_type)

    control = Control(
        id="CTRL-INPUT-VAL",
        title="Input Validation",
        control_type="preventive",
        requirement_level="MANDATORY",
    )
    db_session.add(control)
    db_session.commit()

    product = Product(name="Test")
    db_session.add(product)
    db_session.commit()

    node = Node(product_id=product.id, object_type_id="agent", name="Agent")
    db_session.add(node)
    db_session.commit()

    assessment = Assessment(product_id=product.id, library_version="1.0.0")
    db_session.add(assessment)
    db_session.commit()

    # Create control implementation
    impl = ControlImplementation(
        assessment_id=assessment.id,
        control_id="CTRL-INPUT-VAL",
        target_kind="node",
        target_id=node.id,
        status="implemented",
        assessor_notes="Implemented via sanitization library",
    )
    db_session.add(impl)
    db_session.commit()

    result = db_session.get(ControlImplementation, impl.id)
    assert result.status == "implemented"
    assert result.target_kind == "node"
    assert result.target_id == node.id


def test_create_system_level_control_implementation(db_session):
    """Test creating a system-level control implementation."""
    from app.models.product import Product
    from app.models.assessment import Assessment
    from app.models.control import ControlImplementation

    control = Control(
        id="CTRL-AUDIT",
        title="Audit Logging",
        control_type="detective",
        requirement_level="MANDATORY",
    )
    db_session.add(control)

    product = Product(name="Test")
    db_session.add(product)
    db_session.commit()

    assessment = Assessment(product_id=product.id, library_version="1.0.0")
    db_session.add(assessment)
    db_session.commit()

    # System-level (no target_id)
    impl = ControlImplementation(
        assessment_id=assessment.id,
        control_id="CTRL-AUDIT",
        target_kind="system",
        target_id=None,
        status="implemented",
    )
    db_session.add(impl)
    db_session.commit()

    result = db_session.get(ControlImplementation, impl.id)
    assert result.target_kind == "system"
    assert result.target_id is None
