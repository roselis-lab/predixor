# backend/app/services/control_service.py
"""Service layer for control operations."""
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Control, ThreatCaseControl
from app.schemas.control import ControlCreate, ControlUpdate
from app.services.predicate_validator import (
    validate_control_prerequisites,
    ValidationError as PredicateValidationError,
)


async def list_controls(
    session: AsyncSession,
    brief: bool = True,
    include: list[str] | None = None,
) -> dict[str, Any]:
    """List all controls."""
    result = await session.execute(select(Control).order_by(Control.id))
    controls = result.scalars().all()

    if brief:
        return {"controls": [[c.id, c.title] for c in controls], "count": len(controls)}

    include = include or []
    items = []
    for c in controls:
        item = {"id": c.id, "title": c.title}
        if "description" in include:
            item["description"] = c.description
        if "control_type" in include:
            item["control_type"] = c.control_type
        if "requirement_level" in include:
            item["requirement_level"] = c.requirement_level
        if "implementations" in include:
            item["implementations"] = c.implementations
        items.append(item)

    return {"controls": items, "count": len(controls)}


async def get_control(
    session: AsyncSession,
    control_id: str,
    include: list[str] | None = None,
) -> dict[str, Any]:
    """Get a specific control."""
    control = await session.get(Control, control_id)

    if not control:
        return {"error": f"Control '{control_id}' not found", "success": False}

    response = {
        "id": control.id,
        "title": control.title,
        "control_type": control.control_type,
        "requirement_level": control.requirement_level,
        "success": True,
    }

    if "description" in (include or []):
        response["description"] = control.description

    if "notes" in (include or []):
        response["notes"] = control.notes

    if "prerequisites" in (include or []):
        response["control_prerequisites"] = control.control_prerequisites

    if "implementations" in (include or []):
        response["implementations"] = control.implementations

    if "linked_cases" in (include or []):
        result = await session.execute(
            select(ThreatCaseControl).where(ThreatCaseControl.control_id == control_id)
        )
        links = result.scalars().all()
        response["linked_cases"] = [
            {"case_id": link.case_id, "rationale": link.rationale}
            for link in links
        ]
        response["linked_cases_count"] = len(links)

    return response


async def create_control(
    session: AsyncSession,
    data: ControlCreate,
) -> dict[str, Any]:
    """Create a new control."""
    existing = await session.get(Control, data.id)
    if existing:
        return {"error": f"Control '{data.id}' already exists", "success": False}

    if data.control_prerequisites:
        try:
            await validate_control_prerequisites(session, data.control_prerequisites)
        except PredicateValidationError as e:
            return {"error": f"Invalid prerequisites: {e}", "success": False}

    control = Control(
        id=data.id,
        title=data.title,
        description=data.description,
        control_type=data.control_type,
        requirement_level=data.requirement_level,
        control_prerequisites=data.control_prerequisites,
        implementations=data.implementations,
        notes=data.notes,
    )

    session.add(control)
    await session.commit()

    return {"id": control.id, "title": control.title, "success": True}


async def update_control(
    session: AsyncSession,
    control_id: str,
    data: ControlUpdate,
) -> dict[str, Any]:
    """Update a control."""
    control = await session.get(Control, control_id)

    if not control:
        return {"error": f"Control '{control_id}' not found", "success": False}

    update_data = data.model_dump(exclude_unset=True, exclude_none=True)

    if "control_prerequisites" in update_data and update_data["control_prerequisites"]:
        try:
            await validate_control_prerequisites(session, update_data["control_prerequisites"])
        except PredicateValidationError as e:
            return {"error": f"Invalid prerequisites: {e}", "success": False}

    updated_fields = []
    for field, value in update_data.items():
        setattr(control, field, value)
        updated_fields.append(field)

    await session.commit()

    return {"id": control.id, "updated": updated_fields, "success": True}


async def delete_control(
    session: AsyncSession,
    control_id: str,
    confirm: bool = False,
) -> dict[str, Any]:
    """Delete a control."""
    if not confirm:
        control = await session.get(Control, control_id)
        if not control:
            return {"error": f"Control '{control_id}' not found", "success": False}
        return {"preview": {"id": control.id, "title": control.title}, "confirm_required": True}

    control = await session.get(Control, control_id)

    if not control:
        return {"error": f"Control '{control_id}' not found", "success": False}

    await session.delete(control)
    await session.commit()

    return {"success": True, "deleted": control_id}


async def batch_update_controls(
    session: AsyncSession,
    updates: list[dict[str, Any]],
    confirm: bool = False,
) -> dict[str, Any]:
    """Batch update controls."""
    if not confirm:
        preview = []
        for u in updates:
            cid = u.get("control_id")
            control = await session.get(Control, cid)
            if control:
                preview.append({
                    "control_id": cid,
                    "current_title": control.title,
                    "proposed": {k: v for k, v in u.items() if k != "control_id"},
                })
        return {"preview": preview, "count": len(preview), "confirm_required": True}

    updated = []
    for u in updates:
        cid = u.get("control_id")
        if not cid:
            continue

        control = await session.get(Control, cid)
        if not control:
            continue

        if "title" in u:
            control.title = u["title"]
        if "description" in u:
            control.description = u["description"]
        if "notes" in u:
            control.notes = u["notes"]
        if "implementations" in u:
            control.implementations = u["implementations"]

        updated.append(cid)

    await session.commit()
    return {"success": True, "updated": updated, "count": len(updated)}


# ============================================================================
# Control-Case Links
# ============================================================================


async def link_control_to_case(
    session: AsyncSession,
    case_id: str,
    control_id: str,
    rationale: str,
    applies_to: str | None = None,
) -> dict[str, Any]:
    """Link a control to a threat case."""
    from app.models import ThreatCase

    case = await session.get(ThreatCase, case_id)
    if not case:
        return {"error": f"Threat case '{case_id}' not found", "success": False}

    control = await session.get(Control, control_id)
    if not control:
        return {"error": f"Control '{control_id}' not found", "success": False}

    junction_id = f"{case_id}::{control_id}"
    existing = await session.get(ThreatCaseControl, junction_id)
    if existing:
        return {"error": f"Link '{junction_id}' already exists", "success": False}

    junction = ThreatCaseControl(
        id=junction_id, case_id=case_id, control_id=control_id, rationale=rationale,
        applies_to=applies_to,
    )
    session.add(junction)
    await session.commit()

    return {"success": True, "id": junction_id}


async def unlink_control_from_case(
    session: AsyncSession,
    case_id: str,
    control_id: str,
    confirm: bool = False,
) -> dict[str, Any]:
    """Remove a control-to-case link."""
    junction_id = f"{case_id}::{control_id}"
    existing = await session.get(ThreatCaseControl, junction_id)
    if not existing:
        return {"error": f"Link '{junction_id}' not found", "success": False}

    if not confirm:
        return {
            "preview": f"Will delete link {junction_id}",
            "rationale": existing.rationale,
            "confirm_required": True,
        }

    await session.delete(existing)
    await session.commit()

    return {"success": True, "deleted_id": junction_id}


async def update_control_rationale(
    session: AsyncSession,
    case_id: str,
    control_id: str,
    rationale: str,
) -> dict[str, Any]:
    """Update the rationale for a control-to-case link."""
    junction_id = f"{case_id}::{control_id}"
    junction = await session.get(ThreatCaseControl, junction_id)
    if not junction:
        return {"error": f"Link '{junction_id}' not found", "success": False}

    junction.rationale = rationale
    await session.commit()

    return {"success": True, "id": junction_id}


async def get_case_controls(
    session: AsyncSession,
    case_id: str,
) -> dict[str, Any]:
    """List all controls linked to a threat case."""
    result = await session.execute(
        select(ThreatCaseControl).where(ThreatCaseControl.case_id == case_id)
    )
    links = result.scalars().all()
    return {
        "controls": [
            {"control_id": link.control_id, "rationale": link.rationale}
            for link in links
        ],
        "success": True,
    }


async def get_control_cases(
    session: AsyncSession,
    control_id: str,
) -> dict[str, Any]:
    """List all threat cases linked to a control."""
    result = await session.execute(
        select(ThreatCaseControl).where(ThreatCaseControl.control_id == control_id)
    )
    links = result.scalars().all()
    return {
        "cases": [
            {"case_id": link.case_id, "rationale": link.rationale}
            for link in links
        ],
        "success": True,
    }
