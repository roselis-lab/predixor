# backend/app/services/threat_service.py
"""Service layer for threat operations."""
from typing import Any

from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models import Threat, ThreatCase, ThreatCaseControl, Control, NodePredicateDefinition, EdgePredicateDefinition
from app.schemas.threat import ThreatCreate, ThreatUpdate
from app.services.predicate_resolver import resolve_applicability
from app.services.predicate_validator import (
    validate_case_applicability,
    ValidationError as PredicateValidationError,
)


async def _get_case_required_controls(
    session: AsyncSession, case_id: str
) -> list[dict]:
    """Fetch required controls from junction table for a threat case."""
    result = await session.execute(
        select(ThreatCaseControl).where(ThreatCaseControl.case_id == case_id)
    )
    links = result.scalars().all()
    return [
        {"control_id": link.control_id, "rationale": link.rationale}
        for link in links
    ]


def _enrich_case_with_controls(case: ThreatCase, controls: list[dict]) -> None:
    """Attach junction-table controls to a ThreatCase ORM object."""
    case._required_controls = controls


# ============================================================================
# Threat CRUD
# ============================================================================


async def list_threats(
    session: AsyncSession,
    brief: bool = True,
    include: list[str] | None = None,
) -> dict[str, Any]:
    """List all threats."""
    result = await session.execute(
        select(Threat).options(selectinload(Threat.cases)).order_by(Threat.id)
    )
    threats = result.scalars().all()

    if brief:
        return {
            "threats": [[t.id, t.title] for t in threats],
            "count": len(threats),
        }

    # Enrich cases with controls
    for t in threats:
        for c in t.cases:
            controls = await _get_case_required_controls(session, c.id)
            _enrich_case_with_controls(c, controls)

    include = include or []
    items = []
    for t in threats:
        item = {"id": t.id, "title": t.title}
        if "description" in include:
            item["description"] = t.description
        if "examples" in include:
            item["examples"] = t.examples
        if "consequences" in include:
            item["consequences"] = t.consequences
        if "cases" in include:
            item["cases"] = [
                {
                    "id": c.id,
                    "title": c.title,
                    "description": c.description,
                    "target": {
                        "kind": c.target_kind,
                        "node_types": c.target_node_types,
                        "from_node_types": c.target_from_node_types,
                        "to_node_types": c.target_to_node_types,
                    },
                    "applicability": c.applicability,
                    "required_controls": getattr(c, "_required_controls", []),
                }
                for c in t.cases
            ]
        items.append(item)

    return {"threats": items, "count": len(threats)}


async def get_threat(
    session: AsyncSession,
    threat_id: str,
    include: list[str] | None = None,
    lang: str = "ru",
) -> dict[str, Any]:
    """Get a specific threat."""
    result = await session.execute(
        select(Threat)
        .options(selectinload(Threat.cases))
        .where(Threat.id == threat_id)
    )
    threat = result.scalar_one_or_none()

    if not threat:
        return {"error": f"Threat '{threat_id}' not found", "success": False}

    # Enrich cases with controls
    for c in threat.cases:
        controls = await _get_case_required_controls(session, c.id)
        _enrich_case_with_controls(c, controls)

    include = include or []
    response = {
        "id": threat.id,
        "title": threat.title,
        "description": threat.description,
        "success": True,
    }

    if "examples" in include:
        response["examples"] = threat.examples
    if "consequences" in include:
        response["consequences"] = threat.consequences
    if "cases" in include:
        # Fetch predicates for resolution
        node_props_result = await session.execute(
            select(NodePredicateDefinition).order_by(NodePredicateDefinition.key)
        )
        node_props = node_props_result.scalars().all()

        edge_props_result = await session.execute(
            select(EdgePredicateDefinition).order_by(EdgePredicateDefinition.key)
        )
        edge_props = edge_props_result.scalars().all()

        # Build predicates list for resolver
        predicates = []
        for p in node_props:
            predicates.append({
                "key": p.key,
                "title": p.title,
                "type": p.type,
                "value_descriptions": p.value_descriptions,
            })
        for p in edge_props:
            predicates.append({
                "key": p.key,
                "title": p.title,
                "type": p.type,
                "value_descriptions": p.value_descriptions,
            })

        # Resolve applicability for each case
        response["cases"] = [
            {
                "id": c.id,
                "title": c.title,
                "description": c.description,
                "target": {
                    "kind": c.target_kind,
                    "node_types": c.target_node_types,
                    "from_node_types": c.target_from_node_types,
                    "to_node_types": c.target_to_node_types,
                },
                "applicability": c.applicability,
                "resolved_applicability": resolve_applicability(c.applicability, predicates, lang) if c.applicability else None,
                "required_controls": getattr(c, "_required_controls", []),
            }
            for c in threat.cases
        ]
        response["cases_count"] = len(threat.cases)

    return response


async def create_threat(
    session: AsyncSession,
    data: ThreatCreate,
) -> dict[str, Any]:
    """Create a new threat."""
    existing = await session.get(Threat, data.id)
    if existing:
        return {"error": f"Threat '{data.id}' already exists", "success": False}

    threat = Threat(
        id=data.id,
        title=data.title,
        description=data.description,
        examples=data.examples,
        consequences=data.consequences,
    )

    session.add(threat)
    await session.commit()

    return {"id": threat.id, "title": threat.title, "success": True}


async def update_threat(
    session: AsyncSession,
    threat_id: str,
    data: ThreatUpdate,
) -> dict[str, Any]:
    """Update a threat."""
    result = await session.execute(select(Threat).where(Threat.id == threat_id))
    threat = result.scalar_one_or_none()

    if not threat:
        return {"error": f"Threat '{threat_id}' not found", "success": False}

    update_data = data.model_dump(exclude_unset=True, exclude_none=True)
    updated_fields = []
    for field, value in update_data.items():
        setattr(threat, field, value)
        updated_fields.append(field)

    await session.commit()

    return {"id": threat.id, "updated": updated_fields, "success": True}


async def delete_threat(
    session: AsyncSession,
    threat_id: str,
    confirm: bool = False,
) -> dict[str, Any]:
    """Delete a threat."""
    if not confirm:
        result = await session.execute(
            select(Threat).options(selectinload(Threat.cases)).where(Threat.id == threat_id)
        )
        threat = result.scalar_one_or_none()
        if not threat:
            return {"error": f"Threat '{threat_id}' not found", "success": False}
        return {
            "preview": {"id": threat.id, "title": threat.title, "case_count": len(threat.cases)},
            "confirm_required": True,
        }

    result = await session.execute(select(Threat).where(Threat.id == threat_id))
    threat = result.scalar_one_or_none()

    if not threat:
        return {"error": f"Threat '{threat_id}' not found", "success": False}

    await session.delete(threat)
    await session.commit()

    return {"success": True, "deleted": threat_id}


async def batch_update_threats(
    session: AsyncSession,
    updates: list[dict[str, Any]],
    confirm: bool = False,
) -> dict[str, Any]:
    """Batch update threats."""
    if not confirm:
        preview = []
        for u in updates:
            tid = u.get("threat_id")
            threat = await session.get(Threat, tid)
            if threat:
                preview.append({
                    "threat_id": tid,
                    "current_title": threat.title,
                    "proposed": {k: v for k, v in u.items() if k != "threat_id"},
                })
        return {"preview": preview, "count": len(preview), "confirm_required": True}

    updated = []
    for u in updates:
        tid = u.get("threat_id")
        if not tid:
            continue

        threat = await session.get(Threat, tid)
        if not threat:
            continue

        if "title" in u:
            threat.title = u["title"]
        if "description" in u:
            threat.description = u["description"]
        if "examples" in u:
            threat.examples = u["examples"]
        if "consequences" in u:
            threat.consequences = u["consequences"]

        updated.append(tid)

    await session.commit()
    return {"success": True, "updated": updated, "count": len(updated)}


# ============================================================================
# Threat Cases CRUD
# ============================================================================


async def list_threat_cases(
    session: AsyncSession,
    brief: bool = True,
    include: list[str] | None = None,
) -> dict[str, Any]:
    """List all threat cases."""
    needs_controls = not brief and "required_controls" in (include or [])
    if needs_controls:
        result = await session.execute(
            select(ThreatCase).options(selectinload(ThreatCase.control_links)).order_by(ThreatCase.id)
        )
    else:
        result = await session.execute(select(ThreatCase).order_by(ThreatCase.id))

    cases = result.scalars().all()

    if brief:
        return {"cases": [[c.id, c.title, c.threat_id] for c in cases], "count": len(cases)}

    include = include or []
    items = []
    for c in cases:
        item = {
            "id": c.id,
            "threat_id": c.threat_id,
            "title": c.title,
        }
        if "description" in include:
            item["description"] = c.description
        if "target" in include:
            item["target"] = {
                "kind": c.target_kind,
                "node_types": c.target_node_types,
                "from_node_types": c.target_from_node_types,
                "to_node_types": c.target_to_node_types,
            }
        if "applicability" in include:
            item["applicability"] = c.applicability
        if "required_controls" in include and needs_controls:
            item["required_controls"] = [
                {"control_id": link.control_id, "rationale": link.rationale}
                for link in c.control_links
            ]
        items.append(item)

    return {"cases": items, "count": len(cases)}


async def get_threat_case(
    session: AsyncSession,
    case_id: str,
    include: list[str] | None = None,
) -> dict[str, Any]:
    """Get a specific threat case."""
    needs_controls = "required_controls" in (include or [])
    if needs_controls:
        result = await session.execute(
            select(ThreatCase).options(selectinload(ThreatCase.control_links)).where(ThreatCase.id == case_id)
        )
    else:
        result = await session.execute(select(ThreatCase).where(ThreatCase.id == case_id))

    case = result.scalar_one_or_none()

    if not case:
        return {"error": f"ThreatCase '{case_id}' not found", "success": False}

    response = {
        "id": case.id,
        "threat_id": case.threat_id,
        "title": case.title,
        "description": case.description,
        "target": {
            "kind": case.target_kind,
            "node_types": case.target_node_types,
            "from_node_types": case.target_from_node_types,
            "to_node_types": case.target_to_node_types,
        },
        "success": True,
    }

    if "applicability" in (include or []):
        response["applicability"] = case.applicability

    if needs_controls:
        response["required_controls"] = [
            {"control_id": link.control_id, "rationale": link.rationale}
            for link in case.control_links
        ]

    return response
