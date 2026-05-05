# backend/app/mcp/tools/__init__.py
"""MCP tools package - modular structure."""
from app.mcp.registry import get_tool_list, dispatch_tool

# Import tools from submodules to register them
from app.mcp.tools import threats  # noqa: F401
from app.mcp.tools import controls  # noqa: F401
from app.mcp.tools import health  # noqa: F401
from app.mcp.tools import cases  # noqa: F401
from app.mcp.tools import metadata  # noqa: F401
from app.mcp.tools import analysis  # noqa: F401
from app.mcp.tools import library  # noqa: F401
from app.mcp.tools import style_guide  # noqa: F401

# Legacy tools are no longer needed - all tools migrated to submodules

__all__ = ["get_tool_list", "dispatch_tool"]
