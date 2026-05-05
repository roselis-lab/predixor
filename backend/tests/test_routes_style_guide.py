"""Tests for style guide REST routes."""
import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.database import Base, get_session
from app.main import app
from app.services.style_guide_service import sync_skeletons


TEST_DATABASE_URL = "sqlite+aiosqlite:///:memory:"


@pytest.fixture
async def async_engine():
    engine = create_async_engine(TEST_DATABASE_URL, echo=False)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield engine
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
    await engine.dispose()


@pytest.fixture
async def async_session(async_engine):
    maker = async_sessionmaker(async_engine, class_=AsyncSession, expire_on_commit=False)
    async with maker() as session:
        yield session


@pytest.fixture
async def client(async_session):
    async def override_get_session():
        yield async_session

    app.dependency_overrides[get_session] = override_get_session
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c
    app.dependency_overrides.clear()


@pytest.fixture
async def seeded_session(async_session):
    await sync_skeletons(async_session)
    return async_session


# ─── GET endpoints ──────────────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_get_full_guide(client: AsyncClient, seeded_session):
    r = await client.get("/api/v1/style-guide")
    assert r.status_code == 200
    body = r.json()
    assert "entities" in body
    assert "threat" in body["entities"]


@pytest.mark.asyncio
async def test_get_entity(client: AsyncClient, seeded_session):
    r = await client.get("/api/v1/style-guide/threat")
    assert r.status_code == 200
    body = r.json()
    assert body["entity_type"] == "threat"
    assert "fields" in body and "title" in body["fields"]


@pytest.mark.asyncio
async def test_get_field(client: AsyncClient, seeded_session):
    r = await client.get("/api/v1/style-guide/threat/title")
    assert r.status_code == 200
    body = r.json()
    assert body["field_name"] == "title"
    assert body["entity_type"] == "threat"


@pytest.mark.asyncio
async def test_get_field_404(client: AsyncClient, seeded_session):
    r = await client.get("/api/v1/style-guide/threat/no_such_xxx")
    assert r.status_code == 404


# ─── PUT endpoint ───────────────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_put_field_updates(client: AsyncClient, seeded_session):
    payload = {"purpose": "Title is a short summary", "examples": ["X", "Y"]}
    r = await client.put("/api/v1/style-guide/threat/title", json=payload)
    assert r.status_code == 200
    body = r.json()
    assert body["purpose"] == "Title is a short summary"
    assert body["examples"] == ["X", "Y"]


@pytest.mark.asyncio
async def test_put_field_404(client: AsyncClient, seeded_session):
    r = await client.put(
        "/api/v1/style-guide/threat/no_such_xxx",
        json={"purpose": "x"},
    )
    assert r.status_code == 404


# ─── Coverage + sync ─────────────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_get_coverage(client: AsyncClient, seeded_session):
    r = await client.get("/api/v1/style-guide/coverage")
    assert r.status_code == 200
    body = r.json()
    assert "overall" in body
    assert "entities" in body and len(body["entities"]) >= 4


@pytest.mark.asyncio
async def test_post_sync(client: AsyncClient, seeded_session):
    r = await client.post("/api/v1/style-guide/sync")
    assert r.status_code == 200
    body = r.json()
    # Already synced via fixture, so re-sync inserts 0
    assert body["inserted"] == 0


# ─── Import / Export ─────────────────────────────────────────────────────────


SAMPLE_YAML = """
version: '1.0'
entities:
  threat:
    fields:
      title:
        purpose: From import
        examples: [a, b]
"""


@pytest.mark.asyncio
async def test_post_import(client: AsyncClient, seeded_session):
    r = await client.post(
        "/api/v1/style-guide/import?mode=merge",
        content=SAMPLE_YAML,
        headers={"Content-Type": "application/x-yaml"},
    )
    assert r.status_code == 200
    chk = await client.get("/api/v1/style-guide/threat/title")
    assert chk.status_code == 200
    assert chk.json()["purpose"] == "From import"


@pytest.mark.asyncio
async def test_post_import_invalid_mode(client: AsyncClient, seeded_session):
    r = await client.post(
        "/api/v1/style-guide/import?mode=bogus",
        content=SAMPLE_YAML,
        headers={"Content-Type": "application/x-yaml"},
    )
    assert r.status_code == 422  # pattern validation


@pytest.mark.asyncio
async def test_get_export(client: AsyncClient, seeded_session):
    r = await client.get("/api/v1/style-guide/export")
    assert r.status_code == 200
    assert "entities" in r.text
