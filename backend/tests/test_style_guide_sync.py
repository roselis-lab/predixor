"""Tests for style guide skeleton sync."""
import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.database import Base
from app.models import StyleGuideField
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
async def session(async_engine):
    async_session = async_sessionmaker(async_engine, expire_on_commit=False)
    async with async_session() as session:
        yield session


@pytest.mark.asyncio
async def test_sync_inserts_skeletons_for_all_entities(session):
    result = await sync_skeletons(session)
    assert result["inserted"] > 0

    rows = (await session.execute(select(StyleGuideField))).scalars().all()
    entity_types = {r.entity_type for r in rows}
    assert {"threat", "threat_case", "control", "predicate"} <= entity_types


@pytest.mark.asyncio
async def test_sync_is_idempotent(session):
    first = await sync_skeletons(session)
    assert first["inserted"] > 0
    second = await sync_skeletons(session)
    assert second["inserted"] == 0
    assert second["orphaned"] == 0


@pytest.mark.asyncio
async def test_sync_marks_orphans_for_removed_fields(session):
    session.add(StyleGuideField(
        entity_type="threat",
        field_name="nonexistent_field_xyz",
        purpose="legacy",
        updated_by="test",
    ))
    await session.commit()

    result = await sync_skeletons(session)
    assert result["orphaned"] == 1

    row = (await session.execute(
        select(StyleGuideField).where(
            StyleGuideField.entity_type == "threat",
            StyleGuideField.field_name == "nonexistent_field_xyz",
        )
    )).scalar_one()
    assert row.is_orphan is True


@pytest.mark.asyncio
async def test_sync_unorphans_when_field_returns(session):
    session.add(StyleGuideField(
        entity_type="threat",
        field_name="title",
        is_orphan=True,
        updated_by="test",
    ))
    await session.commit()

    result = await sync_skeletons(session)
    assert result["unorphaned"] == 1

    row = (await session.execute(
        select(StyleGuideField).where(
            StyleGuideField.entity_type == "threat",
            StyleGuideField.field_name == "title",
        )
    )).scalar_one()
    assert row.is_orphan is False
