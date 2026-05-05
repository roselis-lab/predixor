# threat-model-api/tests/test_routes_assessments.py
"""Tests for assessment routes."""
import pytest
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine, async_sessionmaker

from httpx import ASGITransport, AsyncClient

from app.main import app
from app.database import Base, get_session
from app.models import ObjectType, Product, Assessment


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
async def setup_product(async_session: AsyncSession):
    """Create prerequisite data."""
    object_type = ObjectType(id="agent", description="AI agent")
    async_session.add(object_type)
    await async_session.commit()

    product = Product(name="Test Product", version="1.0")
    async_session.add(product)
    await async_session.commit()
    await async_session.refresh(product)
    return product


@pytest.mark.asyncio
async def test_create_assessment(async_client: AsyncClient, setup_product):
    """Test creating an assessment."""
    response = await async_client.post(
        "/api/v1/assessments",
        json={
            "product_id": str(setup_product.id),
            "library_version": "1.0.0",
        },
    )
    assert response.status_code == 201
    data = response.json()
    assert data["product_id"] == str(setup_product.id)
    assert data["library_version"] == "1.0.0"
    assert data["status"] == "draft"
    assert "id" in data


@pytest.mark.asyncio
async def test_list_assessments_for_product(async_client: AsyncClient, setup_product):
    """Test listing assessments for a product."""
    # Create two assessments
    await async_client.post(
        "/api/v1/assessments",
        json={"product_id": str(setup_product.id), "library_version": "1.0.0"},
    )
    await async_client.post(
        "/api/v1/assessments",
        json={"product_id": str(setup_product.id), "library_version": "1.1.0"},
    )

    response = await async_client.get(f"/api/v1/products/{setup_product.id}/assessments")
    assert response.status_code == 200
    data = response.json()
    assert len(data) == 2


@pytest.mark.asyncio
async def test_get_assessment(async_client: AsyncClient, setup_product):
    """Test getting a specific assessment."""
    create_response = await async_client.post(
        "/api/v1/assessments",
        json={"product_id": str(setup_product.id), "library_version": "1.0.0"},
    )
    assessment_id = create_response.json()["id"]

    response = await async_client.get(f"/api/v1/assessments/{assessment_id}")
    assert response.status_code == 200
    data = response.json()
    assert data["id"] == assessment_id


@pytest.mark.asyncio
async def test_update_assessment_status(async_client: AsyncClient, setup_product):
    """Test updating assessment status."""
    create_response = await async_client.post(
        "/api/v1/assessments",
        json={"product_id": str(setup_product.id), "library_version": "1.0.0"},
    )
    assessment_id = create_response.json()["id"]

    response = await async_client.patch(
        f"/api/v1/assessments/{assessment_id}",
        json={"status": "final", "updated_by": "test@example.com"},
    )
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "final"


@pytest.mark.asyncio
async def test_delete_assessment(async_client: AsyncClient, setup_product):
    """Test deleting an assessment."""
    create_response = await async_client.post(
        "/api/v1/assessments",
        json={"product_id": str(setup_product.id), "library_version": "1.0.0"},
    )
    assessment_id = create_response.json()["id"]

    response = await async_client.delete(f"/api/v1/assessments/{assessment_id}")
    assert response.status_code == 204

    # Verify deleted
    get_response = await async_client.get(f"/api/v1/assessments/{assessment_id}")
    assert get_response.status_code == 404
