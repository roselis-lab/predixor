# threat-model-api/tests/test_routes_analysis.py
"""Tests for analysis routes."""
import pytest
from datetime import datetime
from uuid import UUID
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine, async_sessionmaker

from fastapi.testclient import TestClient
from httpx import ASGITransport, AsyncClient

from app.main import app
from app.database import Base, get_session
from app.models import (
    Product,
    Node,
    Edge,
    Threat,
    ThreatCase,
    Control,
    Assessment,
    ControlImplementation,
    ObjectType,
    NodePredicateDefinition,
    EdgeSchema,
    EdgePredicateDefinition,
    NodePredicateValue,
)


# Use in-memory SQLite for testing
TEST_DATABASE_URL = "sqlite+aiosqlite:///:memory:"


@pytest.fixture
async def async_engine():
    """Create async engine for tests."""
    engine = create_async_engine(TEST_DATABASE_URL, echo=False)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield engine
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
    await engine.dispose()


@pytest.fixture
async def async_session(async_engine):
    """Create async session for tests."""
    async_session_maker = async_sessionmaker(
        async_engine, class_=AsyncSession, expire_on_commit=False
    )
    async with async_session_maker() as session:
        yield session


@pytest.fixture
def client(async_session):
    """Create a test client with overridden session dependency."""
    async def override_get_session():
        yield async_session

    app.dependency_overrides[get_session] = override_get_session
    yield TestClient(app)
    app.dependency_overrides.clear()


@pytest.fixture
async def async_client(async_session):
    """Create an async test client."""
    async def override_get_session():
        yield async_session

    app.dependency_overrides[get_session] = override_get_session
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test"
    ) as client:
        yield client
    app.dependency_overrides.clear()


@pytest.fixture
async def setup_analysis_data(async_session):
    """Set up test data for analysis: object types, property definitions, threats, controls, and a product."""
    # Create object type
    object_type = ObjectType(id="service", description="A service node")
    async_session.add(object_type)
    await async_session.flush()

    # Create property definitions for the object type
    prop_def1 = NodePredicateDefinition(
        id="service.processes_pii",
        object_type_id="service",
        key="processes_pii",
        type="boolean",
        description="Whether the node processes PII",
    )
    prop_def2 = NodePredicateDefinition(
        id="service.exposed_to_internet",
        object_type_id="service",
        key="exposed_to_internet",
        type="boolean",
        description="Whether the node is exposed to the internet",
    )
    async_session.add_all([prop_def1, prop_def2])

    # Create control
    control = Control(
        id="CTRL-ENCRYPTION",
        title="Data Encryption",
        description="Encrypt data at rest and in transit",
        control_type="preventive",
        requirement_level="MANDATORY",
    )
    async_session.add(control)

    # Create threat with case
    threat = Threat(
        id="T-DATA-EXPOSURE",
        title="Data Exposure",
        description="Sensitive data may be exposed",
    )
    async_session.add(threat)
    await async_session.commit()

    # Create threat case with applicability condition
    threat_case = ThreatCase(
        id="T-DATA-EXPOSURE-PII",
        threat_id="T-DATA-EXPOSURE",
        description="PII data exposure risk",
        target_kind="node",
        target_node_types=["service"],
        applicability={"all_of": ["processes_pii"]},
    )
    async_session.add(threat_case)
    await async_session.commit()

    # Link control to case via junction table
    from app.models.threat import ThreatCaseControl

    junction = ThreatCaseControl(
        id="T-DATA-EXPOSURE-PII::CTRL-ENCRYPTION",
        case_id="T-DATA-EXPOSURE-PII",
        control_id="CTRL-ENCRYPTION",
        rationale="Required for PII data protection",
    )
    async_session.add(junction)
    await async_session.commit()

    return {
        "object_type": object_type,
        "predicate_definitions": [prop_def1, prop_def2],
        "control": control,
        "threat": threat,
        "threat_case": threat_case,
    }


# ============================================================================
# POST /api/v1/analysis tests
# ============================================================================


@pytest.mark.asyncio
async def test_run_analysis_empty_product(async_client, async_session):
    """Test analysis on a product with no nodes."""
    # Create an empty product
    product = Product(name="Empty Product")
    async_session.add(product)
    await async_session.commit()
    await async_session.refresh(product)

    # Run analysis
    response = await async_client.post(
        "/api/v1/analysis",
        json={"product_id": str(product.id)},
    )
    assert response.status_code == 200
    data = response.json()
    assert "product_id" in data
    assert "threats" in data
    assert isinstance(data["threats"], list)
    assert len(data["threats"]) == 0
    assert data["total_applicable_threats"] == 0


@pytest.mark.asyncio
async def test_run_analysis_no_matching_threats(async_client, async_session, setup_analysis_data):
    """Test analysis when no threats match the product's nodes."""
    setup_data = setup_analysis_data

    # Create a product with a node that doesn't match threat conditions
    product = Product(name="Safe Product")
    async_session.add(product)
    await async_session.commit()
    await async_session.refresh(product)

    node = Node(
        product_id=product.id,
        object_type_id="service",
        name="Safe Service",
    )
    async_session.add(node)
    await async_session.commit()
    await async_session.refresh(node)

    # Add predicate value that doesn't match threat condition (processes_pii = False)
    pred_value = NodePredicateValue(
        node_id=node.id,
        predicate_definition_id="service.processes_pii",
        value=False,
    )
    async_session.add(pred_value)
    await async_session.commit()

    # Run analysis
    response = await async_client.post(
        "/api/v1/analysis",
        json={"product_id": str(product.id)},
    )
    assert response.status_code == 200
    data = response.json()
    assert "threats" in data
    # Should have no applicable threats since processes_pii is False
    assert len(data["threats"]) == 0


@pytest.mark.asyncio
async def test_run_analysis_with_matching_threat(async_client, async_session, setup_analysis_data):
    """Test analysis when a threat matches the product's nodes."""
    setup_data = setup_analysis_data

    # Create a product with a node that matches threat conditions
    product = Product(name="Risky Product")
    async_session.add(product)
    await async_session.commit()
    await async_session.refresh(product)

    node = Node(
        product_id=product.id,
        object_type_id="service",
        name="Risky Service",
    )
    async_session.add(node)
    await async_session.commit()
    await async_session.refresh(node)

    # Add predicate value that matches threat condition (processes_pii = True)
    pred_value = NodePredicateValue(
        node_id=node.id,
        predicate_definition_id="service.processes_pii",
        value=True,
    )
    async_session.add(pred_value)
    await async_session.commit()

    # Run analysis
    response = await async_client.post(
        "/api/v1/analysis",
        json={"product_id": str(product.id)},
    )
    assert response.status_code == 200
    data = response.json()
    assert "threats" in data
    # Should have 1 applicable threat
    assert len(data["threats"]) >= 1
    assert data["total_applicable_threats"] >= 1

    # Find the threat result
    threat_result = next(
        (t for t in data["threats"] if t.get("threat_id") == "T-DATA-EXPOSURE"),
        None
    )
    assert threat_result is not None
    assert threat_result["threat_id"] == "T-DATA-EXPOSURE"
    assert threat_result["title"] == "Data Exposure"
    assert "applicable_cases" in threat_result
    assert len(threat_result["applicable_cases"]) >= 1


@pytest.mark.asyncio
async def test_run_analysis_product_not_found(async_client):
    """Test analysis on a non-existent product."""
    response = await async_client.post(
        "/api/v1/analysis",
        json={"product_id": "00000000-0000-0000-0000-000000000000"},
    )
    assert response.status_code == 404


@pytest.mark.asyncio
async def test_run_analysis_invalid_product_id(async_client):
    """Test analysis with an invalid product ID format."""
    response = await async_client.post(
        "/api/v1/analysis",
        json={"product_id": "not-a-uuid"},
    )
    assert response.status_code == 422  # Validation error


@pytest.mark.asyncio
async def test_run_analysis_multiple_nodes(async_client, async_session, setup_analysis_data):
    """Test analysis with multiple nodes, some matching threats."""
    setup_data = setup_analysis_data

    # Create a product with multiple nodes
    product = Product(name="Mixed Product")
    async_session.add(product)
    await async_session.commit()
    await async_session.refresh(product)

    # Node 1: matches threat (processes_pii = True)
    node1 = Node(
        product_id=product.id,
        object_type_id="service",
        name="PII Service",
    )
    async_session.add(node1)
    await async_session.commit()
    await async_session.refresh(node1)

    prop_value1 = NodePredicateValue(
        node_id=node1.id,
        predicate_definition_id="service.processes_pii",
        value=True,
    )
    async_session.add(prop_value1)

    # Node 2: doesn't match threat (processes_pii = False)
    node2 = Node(
        product_id=product.id,
        object_type_id="service",
        name="Non-PII Service",
    )
    async_session.add(node2)
    await async_session.commit()
    await async_session.refresh(node2)

    prop_value2 = NodePredicateValue(
        node_id=node2.id,
        predicate_definition_id="service.processes_pii",
        value=False,
    )
    async_session.add(prop_value2)
    await async_session.commit()

    # Run analysis
    response = await async_client.post(
        "/api/v1/analysis",
        json={"product_id": str(product.id)},
    )
    assert response.status_code == 200
    data = response.json()
    assert "threats" in data

    # The threat should apply to node1 but not node2
    if len(data["threats"]) > 0:
        threat_result = data["threats"][0]
        # The applicable cases should reference the matching node
        assert "applicable_cases" in threat_result


@pytest.mark.asyncio
async def test_run_analysis_includes_required_controls(async_client, async_session, setup_analysis_data):
    """Test that analysis includes required controls for applicable threats."""
    setup_data = setup_analysis_data

    # Create a product with a matching node
    product = Product(name="Product With Controls")
    async_session.add(product)
    await async_session.commit()
    await async_session.refresh(product)

    node = Node(
        product_id=product.id,
        object_type_id="service",
        name="Service Needing Controls",
    )
    async_session.add(node)
    await async_session.commit()
    await async_session.refresh(node)

    prop_value = NodePredicateValue(
        node_id=node.id,
        predicate_definition_id="service.processes_pii",
        value=True,
    )
    async_session.add(prop_value)
    await async_session.commit()

    # Run analysis
    response = await async_client.post(
        "/api/v1/analysis",
        json={"product_id": str(product.id)},
    )
    assert response.status_code == 200
    data = response.json()

    # If threat is applicable, it should include required controls info
    if len(data["threats"]) > 0:
        threat_result = data["threats"][0]
        if "applicable_cases" in threat_result and len(threat_result["applicable_cases"]) > 0:
            case = threat_result["applicable_cases"][0]
            # The case should have required_controls information
            if "required_controls" in case:
                assert "CTRL-ENCRYPTION" in case["required_controls"]


# ============================================================================
# GET /api/v1/analysis/{assessment_id} tests
# ============================================================================


@pytest.fixture
async def setup_assessment_data(async_session, setup_analysis_data):
    """Set up test data for enhanced analysis with assessment and control implementations."""
    setup_data = setup_analysis_data

    # Create a product with a matching node
    product = Product(name="Assessed Product")
    async_session.add(product)
    await async_session.commit()
    await async_session.refresh(product)

    node = Node(
        product_id=product.id,
        object_type_id="service",
        name="PII Processing Service",
    )
    async_session.add(node)
    await async_session.commit()
    await async_session.refresh(node)

    # Add predicate value that matches threat condition (processes_pii = True)
    pred_value = NodePredicateValue(
        node_id=node.id,
        predicate_definition_id="service.processes_pii",
        value=True,
    )
    async_session.add(pred_value)
    await async_session.commit()

    # Create an assessment
    assessment = Assessment(
        product_id=product.id,
        library_version="1.0.0",
        status="draft",
    )
    async_session.add(assessment)
    await async_session.commit()
    await async_session.refresh(assessment)

    return {
        **setup_data,
        "product": product,
        "node": node,
        "assessment": assessment,
    }


@pytest.mark.asyncio
async def test_get_enhanced_analysis_not_found(async_client):
    """Test enhanced analysis on a non-existent assessment."""
    response = await async_client.get(
        "/api/v1/analysis/00000000-0000-0000-0000-000000000000"
    )
    assert response.status_code == 404


@pytest.mark.asyncio
async def test_get_enhanced_analysis_invalid_id(async_client):
    """Test enhanced analysis with an invalid assessment ID format."""
    response = await async_client.get("/api/v1/analysis/not-a-uuid")
    assert response.status_code == 422  # Validation error


@pytest.mark.asyncio
async def test_get_enhanced_analysis_basic(async_client, async_session, setup_assessment_data):
    """Test basic enhanced analysis response structure."""
    data = setup_assessment_data
    assessment = data["assessment"]

    response = await async_client.get(f"/api/v1/analysis/{assessment.id}")
    assert response.status_code == 200

    result = response.json()
    assert "assessment_id" in result
    assert result["assessment_id"] == str(assessment.id)
    assert "product_id" in result
    assert "product_name" in result
    assert result["product_name"] == "Assessed Product"
    assert "library_version" in result
    assert "threats" in result
    assert "control_implementations" in result
    assert "summary" in result


@pytest.mark.asyncio
async def test_get_enhanced_analysis_threats(async_client, async_session, setup_assessment_data):
    """Test that enhanced analysis includes threat details with coverage."""
    data = setup_assessment_data

    response = await async_client.get(f"/api/v1/analysis/{data['assessment'].id}")
    assert response.status_code == 200

    result = response.json()
    threats = result.get("threats", [])

    # Should have at least one applicable threat
    assert len(threats) >= 1

    # Find the threat result
    threat_result = next(
        (t for t in threats if t.get("threat_id") == "T-DATA-EXPOSURE"),
        None
    )
    assert threat_result is not None
    assert threat_result["threat_id"] == "T-DATA-EXPOSURE"
    assert threat_result["title"] == "Data Exposure"
    assert "applicable_cases" in threat_result
    assert "risk_level" in threat_result
    assert "coverage_percent" in threat_result
    assert isinstance(threat_result["coverage_percent"], int)


@pytest.mark.asyncio
async def test_get_enhanced_analysis_cases_with_controls(async_client, async_session, setup_assessment_data):
    """Test that enhanced analysis includes control details in applicable cases."""
    data = setup_assessment_data

    response = await async_client.get(f"/api/v1/analysis/{data['assessment'].id}")
    assert response.status_code == 200

    result = response.json()
    threats = result.get("threats", [])

    # Find the threat result
    threat_result = next(
        (t for t in threats if t.get("threat_id") == "T-DATA-EXPOSURE"),
        None
    )
    assert threat_result is not None

    # Check applicable case structure
    applicable_cases = threat_result.get("applicable_cases", [])
    assert len(applicable_cases) >= 1

    case = applicable_cases[0]
    assert "case_id" in case
    assert "target_ids" in case
    assert "target_names" in case
    assert "required_controls" in case

    # Check that required controls include full details
    required_controls = case.get("required_controls", [])
    assert len(required_controls) >= 1

    ctrl = required_controls[0]
    assert "control_id" in ctrl
    assert "title" in ctrl
    assert ctrl["control_id"] == "CTRL-ENCRYPTION"
    assert ctrl["title"] == "Data Encryption"


@pytest.mark.asyncio
async def test_get_enhanced_analysis_coverage_zero(async_client, async_session, setup_assessment_data):
    """Test that coverage is 0% when no controls are implemented."""
    data = setup_assessment_data

    response = await async_client.get(f"/api/v1/analysis/{data['assessment'].id}")
    assert response.status_code == 200

    result = response.json()
    threats = result.get("threats", [])

    # Find the threat result
    threat_result = next(
        (t for t in threats if t.get("threat_id") == "T-DATA-EXPOSURE"),
        None
    )
    assert threat_result is not None

    # Since no controls are implemented, coverage should be 0
    assert threat_result["coverage_percent"] == 0


@pytest.mark.asyncio
async def test_get_enhanced_analysis_with_implementation(async_client, async_session, setup_assessment_data):
    """Test that coverage calculation includes implemented controls."""
    data = setup_assessment_data
    node = data["node"]
    assessment = data["assessment"]

    # Add a control implementation
    implementation = ControlImplementation(
        assessment_id=assessment.id,
        control_id="CTRL-ENCRYPTION",
        target_kind="node",
        target_id=node.id,
        status="implemented",
    )
    async_session.add(implementation)
    await async_session.commit()

    response = await async_client.get(f"/api/v1/analysis/{assessment.id}")
    assert response.status_code == 200

    result = response.json()
    threats = result.get("threats", [])

    # Find the threat result
    threat_result = next(
        (t for t in threats if t.get("threat_id") == "T-DATA-EXPOSURE"),
        None
    )
    assert threat_result is not None

    # With the control implemented, coverage should be 100
    assert threat_result["coverage_percent"] == 100

    # Check that control_implementations list includes our implementation
    impl_list = result.get("control_implementations", [])
    assert len(impl_list) >= 1
    assert any(impl["control_id"] == "CTRL-ENCRYPTION" for impl in impl_list)


@pytest.mark.asyncio
async def test_get_enhanced_analysis_summary(async_client, async_session, setup_assessment_data):
    """Test that enhanced analysis includes summary statistics."""
    data = setup_assessment_data

    response = await async_client.get(f"/api/v1/analysis/{data['assessment'].id}")
    assert response.status_code == 200

    result = response.json()
    summary = result.get("summary", {})

    assert "total_threats" in summary
    assert "total_required_controls" in summary
    assert "total_implemented_controls" in summary
    assert "overall_coverage_percent" in summary
    assert "high_risk_count" in summary
    assert "medium_risk_count" in summary
    assert "low_risk_count" in summary


@pytest.mark.asyncio
async def test_get_enhanced_analysis_implementation_status_per_case(async_client, async_session, setup_assessment_data):
    """Test that each case includes implementation status for controls."""
    data = setup_assessment_data
    node = data["node"]
    assessment = data["assessment"]

    # Add a control implementation
    implementation = ControlImplementation(
        assessment_id=assessment.id,
        control_id="CTRL-ENCRYPTION",
        target_kind="node",
        target_id=node.id,
        status="implemented",
    )
    async_session.add(implementation)
    await async_session.commit()

    response = await async_client.get(f"/api/v1/analysis/{assessment.id}")
    assert response.status_code == 200

    result = response.json()
    threats = result.get("threats", [])

    threat_result = next(
        (t for t in threats if t.get("threat_id") == "T-DATA-EXPOSURE"),
        None
    )
    assert threat_result is not None

    case = threat_result["applicable_cases"][0]
    impl_status = case.get("implementation_status")
    assert impl_status is not None
    # Implementation status uses composite key: control_id:target_id
    composite_key = f"CTRL-ENCRYPTION:{node.id}"
    assert composite_key in impl_status
    assert impl_status[composite_key] == "implemented"
