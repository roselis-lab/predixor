# backend/app/services/metadata_service.py
"""Service layer for metadata operations (object types, edge schemas, predicates)."""
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from sqlalchemy import func

from app.models import (
    ObjectType,
    NodePredicateDefinition,
    EdgeSchema,
    EdgePredicateDefinition,
    Node,
    NodePredicateValue,
    EdgePredicateValue,
)


# ============================================================================
# Object Types
# ============================================================================


_OBJECT_TYPE_DISPLAY_FIELDS = ("display_name", "icon", "color")


def _object_type_payload(ot: ObjectType) -> dict[str, Any]:
    return {
        "id": ot.id,
        "description": ot.description,
        "display_name": ot.display_name,
        "icon": ot.icon,
        "color": ot.color,
    }


async def list_object_types(
    session: AsyncSession,
    brief: bool = True,
    include: list[str] | None = None,
) -> dict[str, Any]:
    """List object types (node types for product architecture)."""
    include = include or []
    needs_predicates = not brief or "predicates" in include

    if needs_predicates:
        result = await session.execute(
            select(ObjectType).options(
                selectinload(ObjectType.node_predicate_definitions)
            ).order_by(ObjectType.id)
        )
    else:
        result = await session.execute(select(ObjectType).order_by(ObjectType.id))

    object_types = result.scalars().all()

    if brief and "predicates" not in include:
        return {
            "object_types": [_object_type_payload(ot) for ot in object_types],
            "count": len(object_types),
        }

    items = []
    for ot in object_types:
        item = _object_type_payload(ot)
        if "predicates" in include:
            item["predicates"] = [
                {"key": p.key, "type": p.type, "description": p.description}
                for p in ot.node_predicate_definitions
            ]
            item["predicates_count"] = len(ot.node_predicate_definitions)
        items.append(item)

    return {"object_types": items, "count": len(object_types)}


async def get_object_type(
    session: AsyncSession,
    object_type_id: str,
) -> dict[str, Any]:
    """Get full object type details with predicate definitions."""
    result = await session.execute(
        select(ObjectType).options(
            selectinload(ObjectType.node_predicate_definitions)
        ).where(ObjectType.id == object_type_id)
    )
    object_type = result.scalar_one_or_none()

    if not object_type:
        return {"error": f"Object type '{object_type_id}' not found", "success": False}

    return {
        **_object_type_payload(object_type),
        "predicates": [
            {
                "key": p.key,
                "type": p.type,
                "allowed_values": p.allowed_values,
                "description": p.description,
            }
            for p in object_type.node_predicate_definitions
        ],
        "success": True,
    }


async def create_object_type(
    session: AsyncSession,
    object_type_id: str,
    description: str | None = None,
    display_name: str | None = None,
    icon: str | None = None,
    color: str | None = None,
) -> dict[str, Any]:
    """Create a new object type."""
    existing = await session.get(ObjectType, object_type_id)
    if existing:
        return {"error": f"ObjectType '{object_type_id}' already exists", "success": False}

    object_type = ObjectType(
        id=object_type_id,
        description=description,
        display_name=display_name,
        icon=icon,
        color=color,
    )

    session.add(object_type)
    await session.commit()

    return {**_object_type_payload(object_type), "success": True}


async def update_object_type(
    session: AsyncSession,
    object_type_id: str,
    description: str | None = None,
    display_name: str | None = None,
    icon: str | None = None,
    color: str | None = None,
) -> dict[str, Any]:
    """Update object type metadata. Only non-None args are applied."""
    result = await session.execute(select(ObjectType).where(ObjectType.id == object_type_id))
    obj_type = result.scalar_one_or_none()

    if not obj_type:
        return {"error": f"Object type '{object_type_id}' not found", "success": False}

    updated_fields: list[str] = []
    changes = {
        "description": description,
        "display_name": display_name,
        "icon": icon,
        "color": color,
    }
    for field, value in changes.items():
        if value is not None:
            setattr(obj_type, field, value)
            updated_fields.append(field)

    if updated_fields:
        await session.commit()

    return {"id": obj_type.id, "updated": updated_fields, "success": True}


async def delete_object_type(
    session: AsyncSession,
    object_type_id: str,
    confirm: bool = False,
) -> dict[str, Any]:
    """Delete an object type."""
    if not confirm:
        result = await session.execute(
            select(ObjectType).options(
                selectinload(ObjectType.node_predicate_definitions)
            ).where(ObjectType.id == object_type_id)
        )
        obj_type = result.scalar_one_or_none()
        if not obj_type:
            return {"error": f"ObjectType '{object_type_id}' not found", "success": False}
        return {
            "preview": {
                "id": obj_type.id,
                "predicates_count": len(obj_type.node_predicate_definitions),
            },
            "confirm_required": True,
        }

    result = await session.execute(select(ObjectType).where(ObjectType.id == object_type_id))
    obj_type = result.scalar_one_or_none()

    if not obj_type:
        return {"error": f"ObjectType '{object_type_id}' not found", "success": False}

    # Check usage in product graphs
    node_count = await session.scalar(
        select(func.count()).select_from(Node).where(Node.object_type_id == object_type_id)
    )
    if node_count > 0:
        return {
            "error": f"Cannot delete: '{object_type_id}' is used by {node_count} node(s) in product graphs. "
                     f"Remove all nodes of this type first.",
            "success": False,
        }

    # Check usage in edge schemas
    edge_count = await session.scalar(
        select(func.count()).select_from(EdgeSchema).where(
            (EdgeSchema.from_object_type_id == object_type_id)
            | (EdgeSchema.to_object_type_id == object_type_id)
        )
    )
    if edge_count > 0:
        return {
            "error": f"Cannot delete: '{object_type_id}' is used by {edge_count} edge schema(s). "
                     f"Remove those edge schemas first.",
            "success": False,
        }

    await session.delete(obj_type)
    await session.commit()

    return {"success": True, "deleted": object_type_id}


# ============================================================================
# Node Predicates
# ============================================================================


async def list_node_predicates(
    session: AsyncSession,
    object_type_id: str,
) -> dict[str, Any]:
    """List all predicate definitions for an object type."""
    result = await session.execute(
        select(NodePredicateDefinition)
        .where(NodePredicateDefinition.object_type_id == object_type_id)
        .order_by(NodePredicateDefinition.key)
    )
    predicates = result.scalars().all()

    return {
        "predicates": [
            {
                "key": p.key,
                "type": p.type,
                "title": p.title,
                "description": p.description,
            }
            for p in predicates
        ],
        "count": len(predicates),
    }


async def get_node_predicate(
    session: AsyncSession,
    object_type_id: str,
    key: str,
) -> dict[str, Any]:
    """Get full details of a node predicate definition."""
    result = await session.execute(
        select(NodePredicateDefinition).where(
            NodePredicateDefinition.object_type_id == object_type_id,
            NodePredicateDefinition.key == key,
        )
    )
    pred = result.scalar_one_or_none()

    if not pred:
        return {"error": f"NodePredicate '{object_type_id}.{key}' not found", "success": False}

    return {
        "object_type_id": object_type_id,
        "key": pred.key,
        "type": pred.type,
        "title": pred.title,
        "description": pred.description,
        "examples": pred.examples,
        "allowed_values": pred.allowed_values,
        "value_descriptions": pred.value_descriptions,
        "success": True,
    }


async def create_node_predicate(
    session: AsyncSession,
    object_type_id: str,
    key: str,
    type: str,
    title: str | None = None,
    description: str | None = None,
    examples: list | None = None,
    allowed_values: list[str] | None = None,
    value_descriptions: dict | None = None,
) -> dict[str, Any]:
    """Create a new predicate definition on an object type."""
    # Verify parent exists
    parent = await session.get(ObjectType, object_type_id)
    if not parent:
        return {"error": f"ObjectType '{object_type_id}' not found", "success": False}

    # Check for duplicate
    result = await session.execute(
        select(NodePredicateDefinition).where(
            NodePredicateDefinition.object_type_id == object_type_id,
            NodePredicateDefinition.key == key,
        )
    )
    if result.scalar_one_or_none():
        return {"error": f"NodePredicate '{object_type_id}.{key}' already exists", "success": False}

    pred_id = f"{object_type_id}.{key}"
    pred = NodePredicateDefinition(
        id=pred_id,
        object_type_id=object_type_id,
        key=key,
        type=type,
        title=title,
        description=description,
        examples=examples,
        allowed_values=allowed_values,
        value_descriptions=value_descriptions,
    )

    session.add(pred)
    await session.commit()

    return {"key": key, "object_type_id": object_type_id, "success": True}


async def update_node_predicate(
    session: AsyncSession,
    object_type_id: str,
    key: str,
    title: str | None = None,
    description: str | None = None,
    examples: list | None = None,
    value_descriptions: dict | None = None,
) -> dict[str, Any]:
    """Update node predicate definition - only provided fields are modified."""
    result = await session.execute(
        select(NodePredicateDefinition).where(
            NodePredicateDefinition.object_type_id == object_type_id,
            NodePredicateDefinition.key == key,
        )
    )
    pred = result.scalar_one_or_none()

    if not pred:
        return {"error": f"Node predicate '{object_type_id}.{key}' not found", "success": False}

    updated_fields = []

    if title is not None:
        pred.title = title
        updated_fields.append("title")
    if description is not None:
        pred.description = description
        updated_fields.append("description")
    if examples is not None:
        pred.examples = examples
        updated_fields.append("examples")
    if value_descriptions is not None:
        pred.value_descriptions = value_descriptions
        updated_fields.append("value_descriptions")

    if updated_fields:
        await session.commit()

    return {
        "object_type_id": object_type_id,
        "key": key,
        "updated": updated_fields,
        "success": True,
    }


async def delete_node_predicate(
    session: AsyncSession,
    object_type_id: str,
    key: str,
    confirm: bool = False,
) -> dict[str, Any]:
    """Delete a node predicate definition."""
    result = await session.execute(
        select(NodePredicateDefinition).where(
            NodePredicateDefinition.object_type_id == object_type_id,
            NodePredicateDefinition.key == key,
        )
    )
    pred = result.scalar_one_or_none()

    if not pred:
        return {"error": f"NodePredicate '{object_type_id}.{key}' not found", "success": False}

    usage_count = await session.scalar(
        select(func.count()).select_from(NodePredicateValue).where(
            NodePredicateValue.predicate_definition_id == pred.id
        )
    )

    if not confirm:
        return {
            "preview": {
                "key": pred.key,
                "object_type_id": object_type_id,
                "usage_count": usage_count,
            },
            "confirm_required": True,
        }

    if usage_count > 0:
        return {
            "error": f"Cannot delete: '{object_type_id}.{key}' is set on {usage_count} node(s) "
                     f"in product graphs. Clear those predicate values first.",
            "success": False,
        }

    await session.delete(pred)
    await session.commit()

    return {"success": True, "deleted": f"{object_type_id}.{key}"}


# ============================================================================
# Edge Schemas
# ============================================================================


async def list_edge_schemas(
    session: AsyncSession,
    brief: bool = True,
    include: list[str] | None = None,
) -> dict[str, Any]:
    """List edge schemas (allowed interactions between object types)."""
    include = include or []
    needs_predicates = not brief or "predicates" in include

    if needs_predicates:
        result = await session.execute(
            select(EdgeSchema).options(
                selectinload(EdgeSchema.edge_predicate_definitions)
            ).order_by(EdgeSchema.id)
        )
    else:
        result = await session.execute(select(EdgeSchema).order_by(EdgeSchema.id))

    edge_schemas = result.scalars().all()

    if brief and "predicates" not in include:
        return {
            "edge_schemas": [
                {"id": es.id, "from": es.from_object_type_id, "to": es.to_object_type_id}
                for es in edge_schemas
            ],
            "count": len(edge_schemas),
        }

    items = []
    for es in edge_schemas:
        item = {
            "id": es.id,
            "from": es.from_object_type_id,
            "to": es.to_object_type_id,
        }
        if "predicates" in include:
            item["description"] = es.description
            item["predicates"] = [
                {"key": p.key, "type": p.type, "description": p.description}
                for p in es.edge_predicate_definitions
            ]
            item["predicates_count"] = len(es.edge_predicate_definitions)
        items.append(item)

    return {"edge_schemas": items, "count": len(edge_schemas)}


async def get_edge_schema(
    session: AsyncSession,
    edge_schema_id: str,
) -> dict[str, Any]:
    """Get full edge schema details with predicate definitions."""
    result = await session.execute(
        select(EdgeSchema).options(
            selectinload(EdgeSchema.edge_predicate_definitions)
        ).where(EdgeSchema.id == edge_schema_id)
    )
    edge_schema = result.scalar_one_or_none()

    if not edge_schema:
        return {"error": f"Edge schema '{edge_schema_id}' not found", "success": False}

    return {
        "id": edge_schema.id,
        "from": edge_schema.from_object_type_id,
        "to": edge_schema.to_object_type_id,
        "description": edge_schema.description,
        "predicates": [
            {
                "key": p.key,
                "type": p.type,
                "allowed_values": p.allowed_values,
                "description": p.description,
            }
            for p in edge_schema.edge_predicate_definitions
        ],
        "success": True,
    }


async def create_edge_schema(
    session: AsyncSession,
    from_object_type_id: str,
    to_object_type_id: str,
    description: str | None = None,
) -> dict[str, Any]:
    """Create a new edge schema."""
    schema_id = f"{from_object_type_id}-to-{to_object_type_id}"

    existing = await session.get(EdgeSchema, schema_id)
    if existing:
        return {"error": f"EdgeSchema '{schema_id}' already exists", "success": False}

    # Verify object types exist
    from_type = await session.get(ObjectType, from_object_type_id)
    to_type = await session.get(ObjectType, to_object_type_id)
    if not from_type or not to_type:
        missing = []
        if not from_type:
            missing.append(from_object_type_id)
        if not to_type:
            missing.append(to_object_type_id)
        return {"error": f"ObjectType(s) not found: {missing}", "success": False}

    edge_schema = EdgeSchema(
        id=schema_id,
        from_object_type_id=from_object_type_id,
        to_object_type_id=to_object_type_id,
        description=description,
    )

    session.add(edge_schema)
    await session.commit()

    return {"id": schema_id, "from": from_object_type_id, "to": to_object_type_id, "success": True}


async def update_edge_schema(
    session: AsyncSession,
    edge_schema_id: str,
    description: str | None = None,
) -> dict[str, Any]:
    """Update edge schema description."""
    result = await session.execute(select(EdgeSchema).where(EdgeSchema.id == edge_schema_id))
    edge_schema = result.scalar_one_or_none()

    if not edge_schema:
        return {"error": f"Edge schema '{edge_schema_id}' not found", "success": False}

    updated_fields = []

    if description is not None:
        edge_schema.description = description
        updated_fields.append("description")

    if updated_fields:
        await session.commit()

    return {"id": edge_schema.id, "updated": updated_fields, "success": True}


async def delete_edge_schema(
    session: AsyncSession,
    edge_schema_id: str,
    confirm: bool = False,
) -> dict[str, Any]:
    """Delete an edge schema."""
    if not confirm:
        result = await session.execute(
            select(EdgeSchema).options(
                selectinload(EdgeSchema.edge_predicate_definitions)
            ).where(EdgeSchema.id == edge_schema_id)
        )
        schema = result.scalar_one_or_none()
        if not schema:
            return {"error": f"EdgeSchema '{edge_schema_id}' not found", "success": False}
        return {
            "preview": {
                "id": schema.id,
                "from": schema.from_object_type_id,
                "to": schema.to_object_type_id,
                "predicates_count": len(schema.edge_predicate_definitions),
            },
            "confirm_required": True,
        }

    result = await session.execute(select(EdgeSchema).where(EdgeSchema.id == edge_schema_id))
    schema = result.scalar_one_or_none()

    if not schema:
        return {"error": f"EdgeSchema '{edge_schema_id}' not found", "success": False}

    await session.delete(schema)
    await session.commit()

    return {"success": True, "deleted": edge_schema_id}


# ============================================================================
# Edge Predicates
# ============================================================================


async def list_edge_predicates(
    session: AsyncSession,
    edge_schema_id: str,
) -> dict[str, Any]:
    """List all predicate definitions for an edge schema."""
    result = await session.execute(
        select(EdgePredicateDefinition)
        .where(EdgePredicateDefinition.edge_schema_id == edge_schema_id)
        .order_by(EdgePredicateDefinition.key)
    )
    predicates = result.scalars().all()

    return {
        "predicates": [
            {
                "key": p.key,
                "type": p.type,
                "title": p.title,
                "description": p.description,
            }
            for p in predicates
        ],
        "count": len(predicates),
    }


async def get_edge_predicate(
    session: AsyncSession,
    edge_schema_id: str,
    key: str,
) -> dict[str, Any]:
    """Get full details of an edge predicate definition."""
    result = await session.execute(
        select(EdgePredicateDefinition).where(
            EdgePredicateDefinition.edge_schema_id == edge_schema_id,
            EdgePredicateDefinition.key == key,
        )
    )
    pred = result.scalar_one_or_none()

    if not pred:
        return {"error": f"EdgePredicate '{edge_schema_id}.{key}' not found", "success": False}

    return {
        "edge_schema_id": edge_schema_id,
        "key": pred.key,
        "type": pred.type,
        "title": pred.title,
        "description": pred.description,
        "examples": pred.examples,
        "allowed_values": pred.allowed_values,
        "value_descriptions": pred.value_descriptions,
        "success": True,
    }


async def create_edge_predicate(
    session: AsyncSession,
    edge_schema_id: str,
    key: str,
    type: str,
    title: str | None = None,
    description: str | None = None,
    examples: list | None = None,
    allowed_values: list[str] | None = None,
    value_descriptions: dict | None = None,
) -> dict[str, Any]:
    """Create a new predicate definition on an edge schema."""
    # Verify parent exists
    parent = await session.get(EdgeSchema, edge_schema_id)
    if not parent:
        return {"error": f"EdgeSchema '{edge_schema_id}' not found", "success": False}

    # Check for duplicate
    result = await session.execute(
        select(EdgePredicateDefinition).where(
            EdgePredicateDefinition.edge_schema_id == edge_schema_id,
            EdgePredicateDefinition.key == key,
        )
    )
    if result.scalar_one_or_none():
        return {"error": f"EdgePredicate '{edge_schema_id}.{key}' already exists", "success": False}

    pred_id = f"{edge_schema_id}.{key}"
    pred = EdgePredicateDefinition(
        id=pred_id,
        edge_schema_id=edge_schema_id,
        key=key,
        type=type,
        title=title,
        description=description,
        examples=examples,
        allowed_values=allowed_values,
        value_descriptions=value_descriptions,
    )

    session.add(pred)
    await session.commit()

    return {"key": key, "edge_schema_id": edge_schema_id, "success": True}


async def update_edge_predicate(
    session: AsyncSession,
    edge_schema_id: str,
    key: str,
    title: str | None = None,
    description: str | None = None,
    examples: list | None = None,
) -> dict[str, Any]:
    """Update edge predicate definition - only provided fields are modified."""
    result = await session.execute(
        select(EdgePredicateDefinition).where(
            EdgePredicateDefinition.edge_schema_id == edge_schema_id,
            EdgePredicateDefinition.key == key,
        )
    )
    pred = result.scalar_one_or_none()

    if not pred:
        return {"error": f"Edge predicate '{edge_schema_id}.{key}' not found", "success": False}

    updated_fields = []

    if title is not None:
        pred.title = title
        updated_fields.append("title")
    if description is not None:
        pred.description = description
        updated_fields.append("description")
    if examples is not None:
        pred.examples = examples
        updated_fields.append("examples")

    if updated_fields:
        await session.commit()

    return {
        "edge_schema_id": edge_schema_id,
        "key": key,
        "updated": updated_fields,
        "success": True,
    }


async def delete_edge_predicate(
    session: AsyncSession,
    edge_schema_id: str,
    key: str,
    confirm: bool = False,
) -> dict[str, Any]:
    """Delete an edge predicate definition."""
    result = await session.execute(
        select(EdgePredicateDefinition).where(
            EdgePredicateDefinition.edge_schema_id == edge_schema_id,
            EdgePredicateDefinition.key == key,
        )
    )
    pred = result.scalar_one_or_none()

    if not pred:
        return {"error": f"EdgePredicate '{edge_schema_id}.{key}' not found", "success": False}

    usage_count = await session.scalar(
        select(func.count()).select_from(EdgePredicateValue).where(
            EdgePredicateValue.predicate_definition_id == pred.id
        )
    )

    if not confirm:
        return {
            "preview": {
                "key": pred.key,
                "edge_schema_id": edge_schema_id,
                "usage_count": usage_count,
            },
            "confirm_required": True,
        }

    if usage_count > 0:
        return {
            "error": f"Cannot delete: '{edge_schema_id}.{key}' is set on {usage_count} edge(s) "
                     f"in product graphs. Clear those predicate values first.",
            "success": False,
        }

    await session.delete(pred)
    await session.commit()

    return {"success": True, "deleted": f"{edge_schema_id}.{key}"}
