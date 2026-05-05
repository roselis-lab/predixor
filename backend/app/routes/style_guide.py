"""Routes for the methodology style guide."""
from fastapi import APIRouter, Body, Depends, HTTPException, Query
from fastapi.responses import PlainTextResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_session
from app.schemas.style_guide import (
    CoverageReport,
    StyleGuideEntity,
    StyleGuideFieldRead,
    StyleGuideFieldUpdate,
    StyleGuideFull,
)
from app.services import style_guide_service as svc


router = APIRouter(prefix="/api/v1/style-guide", tags=["style-guide"])


@router.get("/coverage", response_model=CoverageReport)
async def get_coverage(session: AsyncSession = Depends(get_session)):
    return await svc.get_coverage(session)


@router.post("/sync")
async def sync(session: AsyncSession = Depends(get_session)):
    return await svc.sync_skeletons(session)


@router.post("/import")
async def import_yaml_endpoint(
    mode: str = Query("merge", pattern="^(merge|replace)$"),
    body: bytes = Body(..., media_type="application/x-yaml"),
    session: AsyncSession = Depends(get_session),
):
    text = body.decode("utf-8")
    return await svc.import_yaml(session, text, mode=mode, updated_by="api:import")


@router.get("/export", response_class=PlainTextResponse)
async def export_yaml_endpoint(session: AsyncSession = Depends(get_session)):
    text = await svc.export_yaml(session)
    return PlainTextResponse(content=text, media_type="application/x-yaml")


@router.get("", response_model=StyleGuideFull)
async def get_full(session: AsyncSession = Depends(get_session)):
    return await svc.get_full_guide(session)


@router.get("/{entity_type}", response_model=StyleGuideEntity)
async def get_entity(entity_type: str, session: AsyncSession = Depends(get_session)):
    return await svc.get_entity(session, entity_type)


@router.get("/{entity_type}/{field_name}", response_model=StyleGuideFieldRead)
async def get_field(
    entity_type: str,
    field_name: str,
    session: AsyncSession = Depends(get_session),
):
    try:
        return await svc.get_field(session, entity_type, field_name)
    except KeyError:
        raise HTTPException(status_code=404, detail=f"{entity_type}.{field_name} not found")


@router.put("/{entity_type}/{field_name}", response_model=StyleGuideFieldRead)
async def put_field(
    entity_type: str,
    field_name: str,
    payload: StyleGuideFieldUpdate,
    session: AsyncSession = Depends(get_session),
):
    try:
        return await svc.update_field(
            session,
            entity_type,
            field_name,
            payload.model_dump(exclude_unset=True),
            updated_by="api",
        )
    except KeyError:
        raise HTTPException(status_code=404, detail=f"{entity_type}.{field_name} not found")
