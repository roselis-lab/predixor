# backend/app/services/library_service.py
"""Service layer for library operations (stats, history, import, export)."""
from typing import Any

from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Threat, ThreatCase, Control, ObjectType, EdgeSchema, ChangeHistory
from app.services.export_service import ExportService
from app.services.import_service import ImportService


async def get_stats(session: AsyncSession) -> dict:
    """Get library statistics."""
    threat_count = await session.execute(select(func.count(Threat.id)))
    control_count = await session.execute(select(func.count(Control.id)))
    case_count = await session.execute(select(func.count(ThreatCase.id)))
    object_type_count = await session.execute(select(func.count(ObjectType.id)))
    edge_schema_count = await session.execute(select(func.count(EdgeSchema.id)))

    return {
        "threats": threat_count.scalar(),
        "controls": control_count.scalar(),
        "cases": case_count.scalar(),
        "object_types": object_type_count.scalar(),
        "edge_schemas": edge_schema_count.scalar(),
    }


async def get_history(
    session: AsyncSession,
    entity_type: str | None = None,
    entity_id: str | None = None,
    limit: int = 20,
) -> dict:
    """Get change history."""
    query = select(ChangeHistory).order_by(ChangeHistory.changed_at.desc())

    if entity_type:
        query = query.where(ChangeHistory.entity_type == entity_type)
    if entity_id:
        query = query.where(ChangeHistory.entity_id == entity_id)

    query = query.limit(limit)

    result = await session.execute(query)
    history = result.scalars().all()

    return {
        "history": [
            [h.entity_type, h.entity_id, h.action, h.changed_at.isoformat() if h.changed_at else None]
            for h in history
        ],
        "count": len(history),
    }


async def export_yaml(session: AsyncSession) -> dict[str, Any]:
    """Export library to YAML."""
    def _do_export(sync_session):
        return ExportService(sync_session).export_yaml()

    try:
        yaml_content = await session.run_sync(_do_export)
        return {"yaml": yaml_content, "success": True}
    except Exception as e:
        return {"error": f"Export failed: {str(e)}", "success": False}


async def import_yaml(
    session: AsyncSession,
    yaml_content: str,
    merge: bool = True,
    confirm: bool = False,
) -> dict[str, Any]:
    """Import from YAML."""
    if not merge and not confirm:
        return {"message": "Set confirm=true for replace mode", "confirm_required": True}

    def _do_import(sync_session):
        return ImportService(sync_session).import_yaml(yaml_content, merge=merge)

    try:
        stats = await session.run_sync(_do_import)
        return {"success": True, "stats": stats}
    except ValueError as e:
        return {"error": str(e), "success": False}
    except Exception as e:
        return {"error": f"Import failed: {str(e)}", "success": False}
