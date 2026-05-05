"""Tests for style guide coverage report and incomplete listing."""
import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.database import Base
from app.services.style_guide_service import (
    sync_skeletons,
    update_field,
    get_coverage,
    list_incomplete,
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
async def test_coverage_zero_on_fresh_skeletons(session):
    await sync_skeletons(session)
    cov = await get_coverage(session)
    assert cov.overall == 0
    threat_ent = next(e for e in cov.entities if e.entity_type == "threat")
    assert threat_ent.overall == 0


@pytest.mark.asyncio
async def test_coverage_grows_with_edits(session):
    await sync_skeletons(session)
    await update_field(session, "threat", "title", {
        "purpose": "Title is a short summary",
        "content_requirements": ["3-7 words"],
        "examples": ["A", "B"],
    }, updated_by="test")
    cov = await get_coverage(session)
    threat_ent = next(e for e in cov.entities if e.entity_type == "threat")
    title = next(f for f in threat_ent.fields if f.field_name == "title")
    # 3 of 5 tracked slots → 60%
    assert title.completeness == 60


@pytest.mark.asyncio
async def test_list_incomplete_includes_skeletons(session):
    await sync_skeletons(session)
    items = await list_incomplete(session)
    assert any(i["entity_type"] == "threat" and i["field_name"] == "title" for i in items)


@pytest.mark.asyncio
async def test_list_incomplete_excludes_fully_filled(session):
    await sync_skeletons(session)
    await update_field(session, "threat", "title", {
        "purpose": "x",
        "content_requirements": ["a"],
        "instructions": ["b"],
        "avoid": ["c"],
        "examples": ["d"],
    }, updated_by="test")
    items = await list_incomplete(session)
    assert not any(
        i["entity_type"] == "threat" and i["field_name"] == "title"
        for i in items
    )
