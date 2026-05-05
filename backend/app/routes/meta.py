# backend/app/routes/meta.py
"""Routes for library metadata. Style guide endpoints live in routes/style_guide.py."""
from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_session
from app.services.library_service import get_stats, get_history
from app.services.health_service import check_library_health


router = APIRouter(prefix="/api/v1/meta", tags=["meta"])


@router.get("/stats")
async def stats_endpoint(session: AsyncSession = Depends(get_session)):
    """Get library statistics."""
    return await get_stats(session)


@router.get("/history")
async def history_endpoint(
    entity_type: str | None = None,
    entity_id: str | None = None,
    limit: int = Query(20, le=100),
    session: AsyncSession = Depends(get_session),
):
    """Get change history."""
    return await get_history(session, entity_type, entity_id, limit)


@router.get("/health")
async def health_endpoint(
    checks: list[str] | None = Query(None),
    session: AsyncSession = Depends(get_session),
):
    """Run health checks on the threat model library."""
    return await check_library_health(session, checks)
