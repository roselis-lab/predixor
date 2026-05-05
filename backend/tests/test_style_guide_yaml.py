"""Tests for style guide YAML import/export."""
import pytest
import yaml as yaml_mod
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.database import Base
from app.services.style_guide_service import (
    sync_skeletons,
    import_yaml,
    export_yaml,
    get_field,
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


SAMPLE_YAML = """
version: '1.0'
entities:
  threat:
    fields:
      title:
        purpose: A
        content_requirements: [one, two]
        avoid: [bad]
        examples: [ex1]
"""


@pytest.mark.asyncio
async def test_import_merge_writes_slots(session):
    await sync_skeletons(session)
    result = await import_yaml(session, SAMPLE_YAML, mode="merge", updated_by="test:import")
    assert result["updated"] == 1

    f = await get_field(session, "threat", "title")
    assert f.purpose == "A"
    assert f.content_requirements == ["one", "two"]
    assert f.avoid == ["bad"]
    assert f.examples == ["ex1"]


@pytest.mark.asyncio
async def test_import_merge_preserves_unmentioned_fields(session):
    await sync_skeletons(session)
    # First, set instructions on title manually (not in SAMPLE_YAML)
    from app.services.style_guide_service import update_field
    await update_field(session, "threat", "title", {"instructions": ["keep me"]}, updated_by="seed")

    await import_yaml(session, SAMPLE_YAML, mode="merge", updated_by="test")
    f = await get_field(session, "threat", "title")
    # purpose came from YAML, instructions preserved from earlier edit
    assert f.purpose == "A"
    assert f.instructions == ["keep me"]


@pytest.mark.asyncio
async def test_import_replace_clears_other_slots(session):
    await sync_skeletons(session)
    from app.services.style_guide_service import update_field
    await update_field(session, "threat", "title", {"instructions": ["wipe me"]}, updated_by="seed")

    await import_yaml(session, SAMPLE_YAML, mode="replace", updated_by="test")
    f = await get_field(session, "threat", "title")
    assert f.purpose == "A"
    assert f.instructions is None  # cleared by replace


@pytest.mark.asyncio
async def test_export_roundtrip(session):
    await sync_skeletons(session)
    await import_yaml(session, SAMPLE_YAML, mode="merge", updated_by="test")
    text = await export_yaml(session)
    parsed = yaml_mod.safe_load(text)
    assert parsed["entities"]["threat"]["fields"]["title"]["purpose"] == "A"
    assert parsed["entities"]["threat"]["fields"]["title"]["content_requirements"] == ["one", "two"]


@pytest.mark.asyncio
async def test_import_invalid_mode_raises(session):
    await sync_skeletons(session)
    with pytest.raises(ValueError):
        await import_yaml(session, SAMPLE_YAML, mode="invalid", updated_by="t")
