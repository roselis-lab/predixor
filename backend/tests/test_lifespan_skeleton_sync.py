"""Verify the FastAPI lifespan runs skeleton sync on startup."""
import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.database import Base
from app.models import StyleGuideField


TEST_DATABASE_URL = "sqlite+aiosqlite:///:memory:"


@pytest.mark.asyncio
async def test_lifespan_seeds_style_guide_skeletons(monkeypatch):
    """Run the lifespan body directly and verify it inserts skeleton rows."""
    engine = create_async_engine(TEST_DATABASE_URL, echo=False)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    maker = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)

    monkeypatch.setattr("app.database.async_session", maker)

    async def _noop_init_db():
        return None

    monkeypatch.setattr("app.main.init_db", _noop_init_db)

    from app.main import lifespan, app
    async with lifespan(app):
        async with maker() as s:
            rows = (await s.execute(select(StyleGuideField))).scalars().all()
            auto_synced = [r for r in rows if r.updated_by == "auto-sync"]
            assert len(auto_synced) > 0
            assert {"threat", "threat_case", "control", "predicate"} <= {
                r.entity_type for r in auto_synced
            }

    await engine.dispose()
