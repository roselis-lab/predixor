# threat-model-api/tests/test_routes_control_implementations.py
"""Tests for control implementation routes."""
import pytest
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine, async_sessionmaker

from httpx import ASGITransport, AsyncClient

from app.main import app
from app.database import Base, get_session
from app.models import ObjectType, Product, Control, Assessment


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
async def client(async_session):
    """Create an async test client."""
    async def override_get_session():
        yield async_session

    app.dependency_overrides[get_session] = override_get_session
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test"
    ) as test_client:
        yield test_client
    app.dependency_overrides.clear()


@pytest.fixture
async def setup_data(async_session: AsyncSession):
    """Create prerequisite data."""
    object_type = ObjectType(id="agent", description="AI agent")
    async_session.add(object_type)

    control = Control(
        id="CTRL-INPUT-VAL",
        title="Input Validation",
        control_type="preventive",
        requirement_level="MANDATORY",
    )
    async_session.add(control)

    product = Product(name="Test Product")
    async_session.add(product)
    await async_session.commit()

    assessment = Assessment(product_id=product.id, library_version="1.0.0")
    async_session.add(assessment)
    await async_session.commit()

    return {"product": product, "assessment": assessment, "control": control, "object_type": object_type}


@pytest.mark.asyncio
async def test_create_control_implementation(client: AsyncClient, setup_data):
    """Test creating a control implementation."""
    assessment = setup_data["assessment"]

    response = await client.post(
        f"/api/v1/assessments/{assessment.id}/control-implementations",
        json={
            "control_id": "CTRL-INPUT-VAL",
            "target_kind": "system",
            "target_id": None,
            "status": "implemented",
        },
    )
    assert response.status_code == 201
    data = response.json()
    assert data["control_id"] == "CTRL-INPUT-VAL"
    assert data["target_kind"] == "system"
    assert data["status"] == "implemented"


@pytest.mark.asyncio
async def test_list_control_implementations(client: AsyncClient, setup_data):
    """Test listing control implementations."""
    assessment = setup_data["assessment"]

    # Create one
    await client.post(
        f"/api/v1/assessments/{assessment.id}/control-implementations",
        json={
            "control_id": "CTRL-INPUT-VAL",
            "target_kind": "system",
            "status": "implemented",
        },
    )

    response = await client.get(f"/api/v1/assessments/{assessment.id}/control-implementations")
    assert response.status_code == 200
    data = response.json()
    assert len(data) == 1


@pytest.mark.asyncio
async def test_update_control_implementation(client: AsyncClient, setup_data):
    """Test updating control implementation status."""
    assessment = setup_data["assessment"]

    create_response = await client.post(
        f"/api/v1/assessments/{assessment.id}/control-implementations",
        json={
            "control_id": "CTRL-INPUT-VAL",
            "target_kind": "system",
            "status": "not_implemented",
        },
    )
    impl_id = create_response.json()["id"]

    response = await client.patch(
        f"/api/v1/assessments/{assessment.id}/control-implementations/{impl_id}",
        json={"status": "implemented", "assessor_notes": "Now implemented"},
    )
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "implemented"
    assert data["assessor_notes"] == "Now implemented"


@pytest.mark.asyncio
async def test_delete_control_implementation(client: AsyncClient, setup_data):
    """Test deleting control implementation."""
    assessment = setup_data["assessment"]

    create_response = await client.post(
        f"/api/v1/assessments/{assessment.id}/control-implementations",
        json={
            "control_id": "CTRL-INPUT-VAL",
            "target_kind": "system",
            "status": "implemented",
        },
    )
    impl_id = create_response.json()["id"]

    response = await client.delete(
        f"/api/v1/assessments/{assessment.id}/control-implementations/{impl_id}"
    )
    assert response.status_code == 204


@pytest.mark.asyncio
async def test_create_control_implementation_invalid_control(client: AsyncClient, setup_data):
    """Test creating with invalid control_id returns 400."""
    assessment = setup_data["assessment"]

    response = await client.post(
        f"/api/v1/assessments/{assessment.id}/control-implementations",
        json={
            "control_id": "NONEXISTENT-CONTROL",
            "target_kind": "system",
            "status": "implemented",
        },
    )
    assert response.status_code == 400
    assert "not found" in response.json()["detail"]


@pytest.mark.asyncio
async def test_update_control_implementation_not_found(client: AsyncClient, setup_data):
    """Test updating nonexistent implementation returns 404."""
    assessment = setup_data["assessment"]
    fake_id = "00000000-0000-0000-0000-000000000000"

    response = await client.patch(
        f"/api/v1/assessments/{assessment.id}/control-implementations/{fake_id}",
        json={"status": "implemented"},
    )
    assert response.status_code == 404


@pytest.mark.asyncio
async def test_delete_control_implementation_verify_removed(client: AsyncClient, setup_data):
    """Test that delete actually removes the implementation."""
    assessment = setup_data["assessment"]

    create_response = await client.post(
        f"/api/v1/assessments/{assessment.id}/control-implementations",
        json={
            "control_id": "CTRL-INPUT-VAL",
            "target_kind": "system",
            "status": "implemented",
        },
    )
    impl_id = create_response.json()["id"]

    # Delete
    delete_response = await client.delete(
        f"/api/v1/assessments/{assessment.id}/control-implementations/{impl_id}"
    )
    assert delete_response.status_code == 204

    # Verify deleted - try to update it
    update_response = await client.patch(
        f"/api/v1/assessments/{assessment.id}/control-implementations/{impl_id}",
        json={"status": "not_implemented"},
    )
    assert update_response.status_code == 404
