# backend/app/services/case_service.py
"""Service layer for threat case operations."""
from typing import Any
import fnmatch

from sqlalchemy import select, delete
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models import Threat, ThreatCase, ThreatCaseControl
from app.services.predicate_validator import (
    validate_case_applicability,
    build_predicate_registry,
    validate_applicability_for_target,
    ValidationError as PredicateValidationError,
)


def _case_target(case: ThreatCase) -> dict[str, Any]:
    """Build target dict from a ThreatCase model."""
    return {
        "kind": case.target_kind,
        "node_types": case.target_node_types,
        "from_node_types": case.target_from_node_types,
        "to_node_types": case.target_to_node_types,
    }


async def add_threat_case(
    session: AsyncSession,
    threat_id: str,
    case_id: str,
    target: dict[str, Any],
    title: str | None = None,
    description: str | None = None,
    applicability: dict[str, Any] | None = None,
    required_controls: list[dict[str, str]] | None = None,
) -> dict[str, Any]:
    """Add a case to a threat."""
    threat = await session.get(Threat, threat_id)
    if not threat:
        return {"error": f"Threat '{threat_id}' not found", "success": False}

    existing_case = await session.get(ThreatCase, case_id)
    if existing_case:
        return {"error": f"ThreatCase '{case_id}' already exists", "success": False}

    # Validate applicability with target-type checking
    if applicability:
        try:
            await validate_case_applicability(session, applicability, target=target)
        except PredicateValidationError as e:
            return {"error": f"Invalid applicability: {e}", "success": False}

    case = ThreatCase(
        id=case_id,
        threat_id=threat_id,
        title=title,
        description=description,
        target_kind=target.get("kind", "node"),
        target_node_types=target.get("node_types"),
        target_from_node_types=target.get("from_node_types"),
        target_to_node_types=target.get("to_node_types"),
        applicability=applicability,
    )

    session.add(case)
    await session.flush()  # Flush to ensure case exists before adding controls

    # Create control links if provided
    if required_controls:
        for ctrl in required_controls:
            control_id = ctrl.get("control_id")
            rationale = ctrl.get("rationale", "")
            applies_to = ctrl.get("applies_to")
            if control_id:
                link = ThreatCaseControl(
                    id=f"{case_id}::{control_id}",
                    case_id=case_id,
                    control_id=control_id,
                    rationale=rationale,
                    applies_to=applies_to,
                )
                session.add(link)

    await session.commit()

    return {"case_id": case.id, "threat_id": case.threat_id, "success": True}


async def update_threat_case(
    session: AsyncSession,
    case_id: str,
    title: str | None = None,
    description: str | None = None,
    applicability: dict[str, Any] | None = None,
    required_controls: list[dict[str, str]] | None = None,
) -> dict[str, Any]:
    """Update a threat case."""
    case = await session.get(ThreatCase, case_id)

    if not case:
        return {"error": f"ThreatCase '{case_id}' not found", "success": False}

    # Validate applicability with existing target
    if applicability is not None:
        try:
            await validate_case_applicability(
                session, applicability, target=_case_target(case)
            )
        except PredicateValidationError as e:
            return {"error": f"Invalid applicability: {e}", "success": False}

    updated_fields = []

    if title is not None:
        case.title = title
        updated_fields.append("title")
    if description is not None:
        case.description = description
        updated_fields.append("description")
    if applicability is not None:
        case.applicability = applicability
        updated_fields.append("applicability")
    if required_controls is not None:
        # Delete existing control links
        await session.execute(
            delete(ThreatCaseControl).where(ThreatCaseControl.case_id == case_id)
        )
        # Add new control links
        for ctrl in required_controls:
            control_id = ctrl.get("control_id")
            rationale = ctrl.get("rationale", "")
            applies_to = ctrl.get("applies_to")
            if control_id:
                link = ThreatCaseControl(
                    id=f"{case_id}::{control_id}",
                    case_id=case_id,
                    control_id=control_id,
                    rationale=rationale,
                    applies_to=applies_to,
                )
                session.add(link)
        updated_fields.append("required_controls")

    await session.commit()

    return {
        "case_id": case.id,
        "threat_id": case.threat_id,
        "updated": updated_fields,
        "success": True,
    }


async def delete_threat_case(
    session: AsyncSession,
    case_id: str,
    confirm: bool = False,
) -> dict[str, Any]:
    """Delete a threat case."""
    if not confirm:
        case = await session.get(ThreatCase, case_id)
        if not case:
            return {"error": f"ThreatCase '{case_id}' not found", "success": False}
        return {
            "preview": {
                "id": case.id,
                "threat_id": case.threat_id,
                "description": case.description,
            },
            "confirm_required": True,
        }

    case = await session.get(ThreatCase, case_id)

    if not case:
        return {"error": f"ThreatCase '{case_id}' not found", "success": False}

    await session.delete(case)
    await session.commit()

    return {"success": True, "deleted": case_id}


async def batch_update_threat_cases(
    session: AsyncSession,
    patch: dict[str, Any],
    case_pattern: str | None = None,
    case_ids: list[str] | None = None,
    merge_mode: str = "merge",
    confirm: bool = False,
) -> dict[str, Any]:
    """Mass update ThreatCases matching a pattern or list."""
    # Build query to find matching cases
    if case_ids:
        query = select(ThreatCase).where(ThreatCase.id.in_(case_ids))
    elif case_pattern:
        # Get all cases and filter by pattern
        result = await session.execute(select(ThreatCase))
        all_cases = result.scalars().all()
        matching_cases = [c for c in all_cases if fnmatch.fnmatch(c.id, case_pattern)]
        if not matching_cases:
            return {"preview": [], "count": 0, "message": f"No cases match pattern '{case_pattern}'"}
        query = select(ThreatCase).where(ThreatCase.id.in_([c.id for c in matching_cases]))
    else:
        return {"error": "Either case_pattern or case_ids must be provided", "success": False}

    result = await session.execute(query)
    cases = result.scalars().all()

    if not cases:
        return {"preview": [], "count": 0, "message": "No matching cases found"}

    # Validate applicability changes against each case's target
    if "applicability" in patch:
        registry = await build_predicate_registry(session)

    # Build preview
    preview = []
    for case in cases:
        changes = {}
        if "applicability" in patch:
            if merge_mode == "merge" and case.applicability:
                # Merge applicability: add new conditions to all_of
                merged = dict(case.applicability)
                existing_all_of = set(merged.get("all_of", []))
                new_all_of = set(patch["applicability"].get("all_of", []))
                merged["all_of"] = list(existing_all_of | new_all_of)
                # Also merge any_of if present
                if "any_of" in patch["applicability"]:
                    existing_any_of = set(merged.get("any_of", []))
                    new_any_of = set(patch["applicability"].get("any_of", []))
                    merged["any_of"] = list(existing_any_of | new_any_of)
                changes["applicability"] = {"from": case.applicability, "to": merged}
            else:
                changes["applicability"] = {"from": case.applicability, "to": patch["applicability"]}

        if "required_controls" in patch:
            result = await session.execute(
                select(ThreatCaseControl).where(ThreatCaseControl.case_id == case.id)
            )
            links = result.scalars().all()
            existing_controls = [{"control_id": link.control_id, "rationale": link.rationale} for link in links]
            if merge_mode == "merge" and existing_controls:
                # Merge by control_id, keeping existing rationales
                existing_ids = {c["control_id"] for c in existing_controls}
                new_controls = list(existing_controls)
                for ctrl in patch["required_controls"]:
                    if ctrl.get("control_id") not in existing_ids:
                        new_controls.append(ctrl)
                changes["required_controls"] = {"from": existing_controls, "to": new_controls}
            else:
                changes["required_controls"] = {"from": existing_controls, "to": patch["required_controls"]}

        if "description" in patch:
            changes["description"] = {"from": case.description, "to": patch["description"]}

        if "title" in patch:
            changes["title"] = {"from": case.title, "to": patch["title"]}

        preview.append({
            "case_id": case.id,
            "threat_id": case.threat_id,
            "changes": changes,
        })

    if not confirm:
        return {
            "preview": preview,
            "count": len(cases),
            "confirm_required": True,
            "message": f"Will update {len(cases)} cases. Set confirm=true to apply.",
        }

    # Validate + apply changes
    updated = []
    for case in cases:
        if "applicability" in patch:
            if merge_mode == "merge" and case.applicability:
                merged = dict(case.applicability)
                existing_all_of = set(merged.get("all_of", []))
                new_all_of = set(patch["applicability"].get("all_of", []))
                merged["all_of"] = list(existing_all_of | new_all_of)
                if "any_of" in patch["applicability"]:
                    existing_any_of = set(merged.get("any_of", []))
                    new_any_of = set(patch["applicability"].get("any_of", []))
                    merged["any_of"] = list(existing_any_of | new_any_of)
                final_applicability = merged
            else:
                final_applicability = patch["applicability"]

            # Validate merged result against this case's target
            try:
                validate_applicability_for_target(
                    final_applicability, _case_target(case), registry
                )
            except PredicateValidationError as e:
                return {
                    "error": f"Invalid applicability for case '{case.id}': {e}",
                    "success": False,
                }

            case.applicability = final_applicability

        if "required_controls" in patch:
            # First capture existing controls before deleting
            result = await session.execute(
                select(ThreatCaseControl).where(ThreatCaseControl.case_id == case.id)
            )
            links = result.scalars().all()
            existing_controls = [{"control_id": link.control_id, "rationale": link.rationale} for link in links]
            # Delete existing control links for this case
            await session.execute(
                delete(ThreatCaseControl).where(ThreatCaseControl.case_id == case.id)
            )
            # Determine which controls to add
            if merge_mode == "merge" and existing_controls:
                existing_ids = {c["control_id"] for c in existing_controls}
                controls_to_add = list(existing_controls)
                for ctrl in patch["required_controls"]:
                    if ctrl.get("control_id") not in existing_ids:
                        controls_to_add.append(ctrl)
            else:
                controls_to_add = patch["required_controls"]
            # Create new control links
            for ctrl in controls_to_add:
                control_id = ctrl.get("control_id")
                rationale = ctrl.get("rationale", "")
                applies_to = ctrl.get("applies_to")
                if control_id:
                    link = ThreatCaseControl(
                        id=f"{case.id}::{control_id}",
                        case_id=case.id,
                        control_id=control_id,
                        rationale=rationale,
                        applies_to=applies_to,
                    )
                    session.add(link)

        if "description" in patch:
            case.description = patch["description"]

        if "title" in patch:
            case.title = patch["title"]

        updated.append(case.id)

    await session.commit()

    return {
        "success": True,
        "updated": updated,
        "count": len(updated),
    }
