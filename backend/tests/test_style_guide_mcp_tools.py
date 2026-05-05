"""Tests for style guide MCP tools."""
import pytest
import yaml as yaml_mod
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.database import Base
from app.mcp.registry import dispatch_tool
from app.services.style_guide_service import sync_skeletons, update_field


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
    async with async_session() as s:
        yield s


@pytest.mark.asyncio
async def test_get_style_guide_full(session):
    await sync_skeletons(session)
    res = await dispatch_tool("get_style_guide", {}, session)
    assert "entities" in res
    assert "threat" in res["entities"]


@pytest.mark.asyncio
async def test_get_style_guide_entity(session):
    await sync_skeletons(session)
    res = await dispatch_tool("get_style_guide", {"entity_type": "threat"}, session)
    assert res["entity_type"] == "threat"
    assert "title" in res["fields"]


@pytest.mark.asyncio
async def test_get_style_guide_single_field_returns_all_slots(session):
    await sync_skeletons(session)
    await update_field(session, "threat", "title", {
        "purpose": "Short summary",
        "content_requirements": ["3-7 words"],
        "instructions": ["Capitalize first word"],
        "avoid": ["jargon"],
        "examples": ["Tool misuse"],
    }, updated_by="test")

    res = await dispatch_tool("get_style_guide", {
        "entity_type": "threat",
        "field_name": "title",
    }, session)
    # Always full slots — no truncation
    assert res["field_name"] == "title"
    assert res["purpose"] == "Short summary"
    assert res["content_requirements"] == ["3-7 words"]
    assert res["instructions"] == ["Capitalize first word"]
    assert res["avoid"] == ["jargon"]
    assert res["examples"] == ["Tool misuse"]


@pytest.mark.asyncio
async def test_get_style_guide_field_name_without_entity_errors(session):
    await sync_skeletons(session)
    res = await dispatch_tool("get_style_guide", {"field_name": "title"}, session)
    assert res.get("success") is False
    assert "entity_type" in res["error"].lower()


@pytest.mark.asyncio
async def test_get_style_guide_unknown_field_errors(session):
    await sync_skeletons(session)
    res = await dispatch_tool("get_style_guide", {
        "entity_type": "threat",
        "field_name": "no_such_field_xyz",
    }, session)
    assert res.get("success") is False


@pytest.mark.asyncio
async def test_update_style_guide_field(session):
    await sync_skeletons(session)
    res = await dispatch_tool("update_style_guide_field", {
        "entity_type": "threat",
        "field_name": "title",
        "purpose": "Short summary",
        "content_requirements": ["3-7 words"],
    }, session)
    assert res["purpose"] == "Short summary"
    assert res["content_requirements"] == ["3-7 words"]


@pytest.mark.asyncio
async def test_update_style_guide_field_unknown_returns_error(session):
    await sync_skeletons(session)
    res = await dispatch_tool("update_style_guide_field", {
        "entity_type": "threat",
        "field_name": "no_such_field_zzz",
        "purpose": "x",
    }, session)
    assert res.get("success") is False
    assert "error" in res


@pytest.mark.asyncio
async def test_list_incomplete_style_fields(session):
    await sync_skeletons(session)
    res = await dispatch_tool("list_incomplete_style_fields", {}, session)
    assert res["count"] > 0
    assert any(
        i["entity_type"] == "threat" and i["field_name"] == "title"
        for i in res["items"]
    )


@pytest.mark.asyncio
async def test_import_export_yaml_roundtrip(session):
    await sync_skeletons(session)
    yaml_text = """
version: '1.0'
entities:
  threat:
    fields:
      title:
        purpose: From tool
        content_requirements: [a, b]
"""
    imp = await dispatch_tool("import_style_guide_yaml", {
        "yaml_text": yaml_text,
        "mode": "merge",
    }, session)
    assert imp["updated"] >= 1

    exp = await dispatch_tool("export_style_guide_yaml", {}, session)
    parsed = yaml_mod.safe_load(exp["yaml"])
    assert parsed["entities"]["threat"]["fields"]["title"]["purpose"] == "From tool"
