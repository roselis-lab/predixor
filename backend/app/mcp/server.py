# threat-model-api/app/mcp/server.py
"""MCP server for threat model database.

Two transport modes via the same code path:
  - stdio (default, no args)        — for local Claude Code subprocess use
  - Streamable HTTP (--http)        — for Docker / any remote MCP client
"""
import asyncio
import json
import sys
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

import mcp.server.stdio
import mcp.types as types
from mcp.server.lowlevel import NotificationOptions, Server
from mcp.server.models import InitializationOptions
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine, async_sessionmaker

from app.config import settings
from app.mcp.registry import get_tool_list
from app.mcp.tools import dispatch_tool


@asynccontextmanager
async def server_lifespan(server: Server) -> AsyncIterator[dict[str, Any]]:
    """Manage server lifespan with database connection."""
    print("Threat Model MCP Server starting...", file=sys.stderr)

    engine = create_async_engine(settings.database_url, echo=settings.debug)
    async_session_maker = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)

    # Sync style guide skeletons so newly-added model fields surface as coverage gaps.
    async with async_session_maker() as session:
        from app.services.style_guide_service import sync_skeletons
        await sync_skeletons(session)

    try:
        yield {"engine": engine, "session_maker": async_session_maker}
    finally:
        print("Threat Model MCP Server shutting down...", file=sys.stderr)
        await engine.dispose()


server = Server(settings.mcp_server_name, lifespan=server_lifespan)


@server.list_tools()
async def list_tools() -> list[types.Tool]:
    """List available MCP tools. Write tools include a pointer to get_style_guide."""
    return [
        types.Tool(
            name=t["name"],
            description=t["description"],
            inputSchema=t["inputSchema"],
        )
        for t in get_tool_list()
    ]


@server.call_tool()
async def call_tool(name: str, arguments: dict[str, Any]) -> list[types.TextContent]:
    """Handle tool calls."""
    session_maker = server.request_context.lifespan_context["session_maker"]
    async with session_maker() as session:
        try:
            result = await dispatch_tool(name, arguments, session)
            return [types.TextContent(type="text", text=json.dumps(result, indent=2, default=str))]
        except Exception as e:
            error_result = {"error": str(e), "success": False}
            return [types.TextContent(type="text", text=json.dumps(error_result, indent=2))]


async def run_stdio() -> None:
    """Run with stdio transport (local subprocess clients like Claude Code)."""
    async with mcp.server.stdio.stdio_server() as (read_stream, write_stream):
        await server.run(
            read_stream,
            write_stream,
            InitializationOptions(
                server_name=settings.mcp_server_name,
                server_version=settings.mcp_server_version,
                capabilities=server.get_capabilities(
                    notification_options=NotificationOptions(),
                    experimental_capabilities={},
                ),
            ),
        )


def run_http() -> None:
    """Run with Streamable HTTP transport on settings.mcp_http_port.

    Mounts the MCP server under /mcp on a Starlette ASGI app and serves it
    via uvicorn. Stateless mode — no per-session state persisted between
    requests, so the server works behind load balancers and supports
    horizontal scaling.
    """
    import uvicorn
    from contextlib import asynccontextmanager as _asynccontextmanager
    from mcp.server.streamable_http_manager import StreamableHTTPSessionManager
    from starlette.applications import Starlette
    from starlette.routing import Mount

    session_manager = StreamableHTTPSessionManager(app=server, stateless=True)

    async def handle_streamable_http(scope, receive, send):
        await session_manager.handle_request(scope, receive, send)

    @_asynccontextmanager
    async def app_lifespan(_app):
        async with session_manager.run():
            print(
                f"Threat Model MCP HTTP listening on "
                f"http://{settings.mcp_http_host}:{settings.mcp_http_port}/mcp",
                file=sys.stderr,
            )
            yield

    app = Starlette(
        routes=[Mount("/mcp", app=handle_streamable_http)],
        lifespan=app_lifespan,
    )
    uvicorn.run(
        app,
        host=settings.mcp_http_host,
        port=settings.mcp_http_port,
        log_level="info",
    )


def main():
    """Entry point. `--http` selects Streamable HTTP, otherwise stdio."""
    if "--http" in sys.argv:
        run_http()
    else:
        asyncio.run(run_stdio())


if __name__ == "__main__":
    main()
