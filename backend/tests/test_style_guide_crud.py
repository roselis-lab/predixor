"""Tests for style guide CRUD service operations."""
import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.database import Base
from app.services.style_guide_service import (
    sync_skeletons,
    get_full_guide,
    get_entity,
    get_field,
    update_field,
)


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
async def session(async_engine):
    async_session = async_sessionmaker(async_engine, expire_on_commit=False)
    async with async_session() as session:
        yield session


@pytest.mark.asyncio
async def test_get_full_guide_returns_all_entities(session):
    await sync_skeletons(session)
    guide = await get_full_guide(session)
    assert {"threat", "threat_case", "control", "predicate"} <= set(guide.entities.keys())


@pytest.mark.asyncio
async def test_get_entity(session):
    await sync_skeletons(session)
    ent = await get_entity(session, "threat")
    assert ent.entity_type == "threat"
    assert "title" in ent.fields


@pytest.mark.asyncio
async def test_get_field_known(session):
    await sync_skeletons(session)
    field = await get_field(session, "threat", "title")
    assert field.field_name == "title"
    assert field.purpose is None


@pytest.mark.asyncio
async def test_get_field_unknown_raises(session):
    await sync_skeletons(session)
    with pytest.raises(KeyError):
        await get_field(session, "threat", "no_such_field")


@pytest.mark.asyncio
async def test_update_field_partial(session):
    await sync_skeletons(session)
    result = await update_field(session, "threat", "title", {
        "purpose": "Short summary",
        "examples": ["A", "B"],
    }, updated_by="test:user")
    assert result.purpose == "Short summary"
    assert result.examples == ["A", "B"]
    assert result.avoid is None  # untouched

    field = await get_field(session, "threat", "title")
    assert field.purpose == "Short summary"
    assert field.updated_by == "test:user"


@pytest.mark.asyncio
async def test_update_field_unknown_raises(session):
    await sync_skeletons(session)
    with pytest.raises(KeyError):
        await update_field(session, "threat", "no_such_field",
                           {"purpose": "x"}, updated_by="t")
