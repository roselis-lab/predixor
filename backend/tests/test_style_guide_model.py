"""Tests for StyleGuideField model."""
import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine, async_sessionmaker

from app.database import Base
from app.models import StyleGuideField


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
async def test_style_guide_field_persists_all_slots(session: AsyncSession):
    f = StyleGuideField(
        entity_type="threat",
        field_name="title",
        purpose="Human-readable summary",
        content_requirements=["3-7 words"],
        avoid=["jargon"],
        examples=["Tool misuse"],
        updated_by="test",
    )
    session.add(f)
    await session.commit()

    row = (await session.execute(
        select(StyleGuideField).where(StyleGuideField.entity_type == "threat",
                                       StyleGuideField.field_name == "title")
    )).scalar_one()
    assert row.purpose == "Human-readable summary"
    assert row.content_requirements == ["3-7 words"]
    assert row.avoid == ["jargon"]
    assert row.examples == ["Tool misuse"]
    assert row.is_orphan is False


@pytest.mark.asyncio
async def test_unique_constraint_blocks_duplicates(session: AsyncSession):
    session.add(StyleGuideField(entity_type="threat", field_name="title", updated_by="t"))
    await session.commit()

    session.add(StyleGuideField(entity_type="threat", field_name="title", updated_by="t"))
    with pytest.raises(Exception):  # IntegrityError on unique constraint
        await session.commit()
