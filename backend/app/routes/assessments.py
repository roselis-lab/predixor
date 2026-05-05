# threat-model-api/app/routes/assessments.py
"""Routes for assessment management."""
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_session
from app.models import Assessment, Product
from app.schemas.assessment import (
    Assessment as AssessmentSchema,
    AssessmentCreate,
    AssessmentUpdate,
    AssessmentSummary,
)


router = APIRouter(prefix="/api/v1", tags=["assessments"])


# ============================================================================
# POST /api/v1/assessments - Create assessment
# ============================================================================


@router.post("/assessments", response_model=AssessmentSchema, status_code=201)
async def create_assessment(
    data: AssessmentCreate,
    session: AsyncSession = Depends(get_session),
):
    """Create a new assessment for a product."""
    # Verify product exists
    product = await session.get(Product, data.product_id)
    if not product:
        raise HTTPException(
            status_code=404,
            detail=f"Product '{data.product_id}' not found"
        )

    assessment = Assessment(
        product_id=data.product_id,
        library_version=data.library_version,
        status=data.status,
    )
    session.add(assessment)
    await session.commit()
    await session.refresh(assessment)

    return AssessmentSchema.model_validate(assessment)


# ============================================================================
# GET /api/v1/products/{product_id}/assessments - List assessments for product
# ============================================================================


@router.get("/products/{product_id}/assessments", response_model=list[AssessmentSummary])
async def list_product_assessments(
    product_id: UUID,
    session: AsyncSession = Depends(get_session),
):
    """List all assessments for a product."""
    # Verify product exists
    product = await session.get(Product, product_id)
    if not product:
        raise HTTPException(
            status_code=404,
            detail=f"Product '{product_id}' not found"
        )

    result = await session.execute(
        select(Assessment)
        .where(Assessment.product_id == product_id)
        .order_by(Assessment.created_at.desc())
    )
    assessments = result.scalars().all()

    return [
        AssessmentSummary(
            id=a.id,
            product_id=a.product_id,
            product_name=product.name,
            library_version=a.library_version,
            status=a.status,
            revision_number=a.revision_number,
            created_at=a.created_at,
            updated_at=a.updated_at,
        )
        for a in assessments
    ]


# ============================================================================
# GET /api/v1/assessments/{id} - Get assessment
# ============================================================================


@router.get("/assessments/{assessment_id}", response_model=AssessmentSchema)
async def get_assessment(
    assessment_id: UUID,
    session: AsyncSession = Depends(get_session),
):
    """Get a specific assessment."""
    assessment = await session.get(Assessment, assessment_id)
    if not assessment:
        raise HTTPException(
            status_code=404,
            detail=f"Assessment '{assessment_id}' not found"
        )

    return AssessmentSchema.model_validate(assessment)


# ============================================================================
# PATCH /api/v1/assessments/{id} - Update assessment
# ============================================================================


@router.patch("/assessments/{assessment_id}", response_model=AssessmentSchema)
async def update_assessment(
    assessment_id: UUID,
    data: AssessmentUpdate,
    session: AsyncSession = Depends(get_session),
):
    """Update assessment metadata."""
    assessment = await session.get(Assessment, assessment_id)
    if not assessment:
        raise HTTPException(
            status_code=404,
            detail=f"Assessment '{assessment_id}' not found"
        )

    update_data = data.model_dump(exclude_unset=True, exclude_none=True)
    for field, value in update_data.items():
        setattr(assessment, field, value)

    # Increment revision on any update
    assessment.revision_number += 1

    await session.commit()
    await session.refresh(assessment)

    return AssessmentSchema.model_validate(assessment)


# ============================================================================
# DELETE /api/v1/assessments/{id} - Delete assessment
# ============================================================================


@router.delete("/assessments/{assessment_id}", status_code=204)
async def delete_assessment(
    assessment_id: UUID,
    session: AsyncSession = Depends(get_session),
):
    """Delete an assessment."""
    assessment = await session.get(Assessment, assessment_id)
    if not assessment:
        raise HTTPException(
            status_code=404,
            detail=f"Assessment '{assessment_id}' not found"
        )

    await session.delete(assessment)
    await session.commit()

    return None
