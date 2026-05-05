# threat-model-api/app/routes/control_implementations.py
"""Routes for control implementation management."""
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_session
from app.models import Assessment, Control, ControlImplementation
from app.schemas.control_implementation import (
    ControlImplementationCreate,
    ControlImplementationUpdate,
)


router = APIRouter(prefix="/api/v1", tags=["control-implementations"])


def enrich_implementation(impl: ControlImplementation, control: Control | None) -> dict:
    """Enrich implementation with control details."""
    return {
        "id": impl.id,
        "assessment_id": impl.assessment_id,
        "control_id": impl.control_id,
        "target_kind": impl.target_kind,
        "target_id": impl.target_id,
        "status": impl.status,
        "assessor_notes": impl.assessor_notes,
        "updated_at": impl.updated_at,
        "control_title": control.title if control else None,
        "control_type": control.control_type if control else None,
        "requirement_level": control.requirement_level if control else None,
    }


@router.get(
    "/assessments/{assessment_id}/control-implementations",
    response_model=list[dict],
)
async def list_control_implementations(
    assessment_id: UUID,
    target_kind: str | None = None,
    session: AsyncSession = Depends(get_session),
):
    """List all control implementations for an assessment."""
    assessment = await session.get(Assessment, assessment_id)
    if not assessment:
        raise HTTPException(status_code=404, detail="Assessment not found")

    query = select(ControlImplementation).where(
        ControlImplementation.assessment_id == assessment_id
    )

    if target_kind:
        query = query.where(ControlImplementation.target_kind == target_kind)

    result = await session.execute(query)
    implementations = result.scalars().all()

    enriched = []
    for impl in implementations:
        control = await session.get(Control, impl.control_id)
        enriched.append(enrich_implementation(impl, control))

    return enriched


@router.post(
    "/assessments/{assessment_id}/control-implementations",
    status_code=201,
    response_model=dict,
)
async def create_control_implementation(
    assessment_id: UUID,
    data: ControlImplementationCreate,
    session: AsyncSession = Depends(get_session),
):
    """Create a control implementation."""
    assessment = await session.get(Assessment, assessment_id)
    if not assessment:
        raise HTTPException(status_code=404, detail="Assessment not found")

    control = await session.get(Control, data.control_id)
    if not control:
        raise HTTPException(status_code=400, detail=f"Control '{data.control_id}' not found")

    impl = ControlImplementation(
        assessment_id=assessment_id,
        control_id=data.control_id,
        target_kind=data.target_kind,
        target_id=data.target_id,
        status=data.status,
        assessor_notes=data.assessor_notes,
    )
    session.add(impl)
    await session.commit()
    await session.refresh(impl)

    return enrich_implementation(impl, control)


@router.patch(
    "/assessments/{assessment_id}/control-implementations/{impl_id}",
    response_model=dict,
)
async def update_control_implementation(
    assessment_id: UUID,
    impl_id: UUID,
    data: ControlImplementationUpdate,
    session: AsyncSession = Depends(get_session),
):
    """Update a control implementation."""
    impl = await session.get(ControlImplementation, impl_id)
    if not impl or impl.assessment_id != assessment_id:
        raise HTTPException(status_code=404, detail="Implementation not found")

    update_data = data.model_dump(exclude_unset=True, exclude_none=True)
    for field, value in update_data.items():
        setattr(impl, field, value)

    await session.commit()
    await session.refresh(impl)

    control = await session.get(Control, impl.control_id)
    return enrich_implementation(impl, control)


@router.delete(
    "/assessments/{assessment_id}/control-implementations/{impl_id}",
    status_code=204,
)
async def delete_control_implementation(
    assessment_id: UUID,
    impl_id: UUID,
    session: AsyncSession = Depends(get_session),
):
    """Delete a control implementation."""
    impl = await session.get(ControlImplementation, impl_id)
    if not impl or impl.assessment_id != assessment_id:
        raise HTTPException(status_code=404, detail="Implementation not found")

    await session.delete(impl)
    await session.commit()

    return None
