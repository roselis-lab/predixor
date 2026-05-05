# threat-model-api/tests/test_mcp_tools.py
"""Tests for MCP tools."""
import pytest
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine, async_sessionmaker

from app.database import Base
from app.models import Threat, ThreatCase, Control
from app.mcp.registry import dispatch_tool, get_tool_list
from app.mcp.tools.threats import (
    list_threats,
    get_threat,
    update_threat,
    delete_threat,
)
from app.mcp.tools.controls import (
    list_controls,
    get_control,
    create_control,
    update_control,
    delete_control,
    batch_update_controls,
)
from app.mcp.tools.health import get_stats, get_history
from app.mcp.tools.cases import (
    add_threat_case,
    update_threat_case,
)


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
async def session(async_engine):
    """Create async session for tests."""
    async_session = async_sessionmaker(async_engine, expire_on_commit=False)
    async with async_session() as session:
        yield session


# ============================================================================
# READ TOOLS
# ============================================================================


@pytest.mark.asyncio
async def test_list_threats_empty(session):
    """Test listing threats when empty."""
    result = await list_threats(session)
    assert result["count"] == 0
    assert result["threats"] == []


@pytest.mark.asyncio
async def test_get_threat_not_found(session):
    """Test getting non-existent threat."""
    result = await get_threat(session, "T-NONEXISTENT")
    assert result["success"] is False
    assert "not found" in result["error"]


@pytest.mark.asyncio
async def test_list_controls_empty(session):
    """Test listing controls when empty."""
    result = await list_controls(session)
    assert result["count"] == 0
    assert result["controls"] == []


@pytest.mark.asyncio
async def test_get_control_not_found(session):
    """Test getting non-existent control."""
    result = await get_control(session, "CTRL-NONEXISTENT")
    assert result["success"] is False
    assert "not found" in result["error"]


@pytest.mark.asyncio
async def test_get_stats_empty(session):
    """Test getting stats when empty."""
    result = await get_stats(session)
    assert result["threats"] == 0
    assert result["controls"] == 0
    assert result["cases"] == 0
    assert result["object_types"] == 0
    assert result["edge_schemas"] == 0


# ============================================================================
# WRITE TOOLS
# ============================================================================


@pytest.mark.asyncio
async def test_update_threat_not_found(session):
    """Test updating non-existent threat."""
    result = await update_threat(session, "T-NONEXISTENT", title="New title")
    assert result["success"] is False
    assert "not found" in result["error"]


@pytest.mark.asyncio
async def test_update_control_not_found(session):
    """Test updating non-existent control."""
    result = await update_control(session, "CTRL-NONEXISTENT", title="New title")
    assert result["success"] is False


    assert "not found" in result["error"]


@pytest.mark.asyncio
async def test_delete_threat_not_found(session):
    """Test deleting non-existent threat."""
    result = await delete_threat(session, "T-NONEXISTENT", confirm=True)
    assert result["success"] is False
    assert "not found" in result["error"]


# ============================================================================
# History
# ============================================================================


@pytest.mark.asyncio
async def test_get_history_empty(session):
    """Test getting history when empty."""
    result = await get_history(session)
    assert "history" in result
    assert result["count"] == 0


# ============================================================================
# Dispatch
# ============================================================================


def test_dispatch_unknown_tool():
    """Test dispatching to unknown tool."""
    import asyncio
    result = asyncio.run(dispatch_tool("unknown_tool", {}, None))
    assert result["success"] is False
    assert "Unknown tool" in result["error"]
