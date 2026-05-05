# backend/app/mcp/tools/metadata.py
"""MCP tools for metadata operations (object types, edge schemas, predicates)."""
from app.mcp.registry import register_tool
from app.services.metadata_service import (
    # Object Types
    list_object_types as _list_object_types,
    get_object_type as _get_object_type,
    create_object_type as _create_object_type,
    update_object_type as _update_object_type,
    delete_object_type as _delete_object_type,
    # Node Predicates
    list_node_predicates as _list_node_predicates,
    get_node_predicate as _get_node_predicate,
    create_node_predicate as _create_node_predicate,
    update_node_predicate as _update_node_predicate,
    delete_node_predicate as _delete_node_predicate,
    # Edge Schemas
    list_edge_schemas as _list_edge_schemas,
    get_edge_schema as _get_edge_schema,
    create_edge_schema as _create_edge_schema,
    update_edge_schema as _update_edge_schema,
    delete_edge_schema as _delete_edge_schema,
    # Edge Predicates
    list_edge_predicates as _list_edge_predicates,
    get_edge_predicate as _get_edge_predicate,
    create_edge_predicate as _create_edge_predicate,
    update_edge_predicate as _update_edge_predicate,
    delete_edge_predicate as _delete_edge_predicate,
)


# ============================================================================
# Object Types
# ============================================================================


@register_tool(annotations={"readOnlyHint": True, "destructiveHint": False, "idempotentHint": True, "openWorldHint": False})
async def list_object_types(session, brief: bool = True, include: list[str] | None = None, lang: str = "ru") -> dict:
    """List object types (node types for product architecture).

    Use brief=true (default) for lightweight listing.
    Use include=["predicates"] to get predicate definitions for each type.

    Args:
        brief: If true (default), returns only id and description per type.
        include: Optional: "predicates" to include predicate definitions
        lang: Language code (default: "ru")
    """
    return await _list_object_types(session, brief=brief, include=include)


@register_tool(annotations={"readOnlyHint": True, "destructiveHint": False, "idempotentHint": True, "openWorldHint": False})
async def get_object_type(session, object_type_id: str, lang: str = "ru") -> dict:
    """Get full object type details with predicate definitions.

    Args:
        object_type_id: Object type identifier
        lang: Language code (default: "ru")
    """
    return await _get_object_type(session, object_type_id)


@register_tool(annotations={"readOnlyHint": False, "destructiveHint": False, "idempotentHint": False, "openWorldHint": False})
async def create_object_type(
    session,
    object_type_id: str,
    description: str | None = None,
    display_name: str | None = None,
    icon: str | None = None,
    color: str | None = None,
) -> dict:
    """Create a new object type.

    Args:
        object_type_id: Unique object type identifier
        description: Long description of the object type
        display_name: Short label shown in UI lists (e.g. "Agent")
        icon: Icon token resolved by the frontend (e.g. "bot", "server")
        color: Optional accent colour token or hex string
    """
    return await _create_object_type(
        session,
        object_type_id,
        description=description,
        display_name=display_name,
        icon=icon,
        color=color,
    )


@register_tool(annotations={"readOnlyHint": False, "destructiveHint": False, "idempotentHint": True, "openWorldHint": False})
async def update_object_type(
    session,
    object_type_id: str,
    description: str | None = None,
    display_name: str | None = None,
    icon: str | None = None,
    color: str | None = None,
) -> dict:
    """Update object type metadata. Only non-null arguments are applied.

    Args:
        object_type_id: Object type identifier
        description: New long description
        display_name: New short UI label
        icon: New icon token
        color: New accent colour
    """
    return await _update_object_type(
        session,
        object_type_id,
        description=description,
        display_name=display_name,
        icon=icon,
        color=color,
    )


@register_tool(annotations={"readOnlyHint": False, "destructiveHint": True, "idempotentHint": True, "openWorldHint": False})
async def delete_object_type(session, object_type_id: str, confirm: bool = False) -> dict:
    """Delete an object type.

    Args:
        object_type_id: Object type identifier
        confirm: Set true to confirm deletion
    """
    return await _delete_object_type(session, object_type_id, confirm=confirm)


# ============================================================================
# Node Predicates
# ============================================================================


@register_tool(annotations={"readOnlyHint": True, "destructiveHint": False, "idempotentHint": True, "openWorldHint": False})
async def list_node_predicates(session, object_type_id: str, lang: str = "ru") -> dict:
    """List all predicate definitions for an object type.

    Args:
        object_type_id: Object type identifier
        lang: Language code (default: "ru")
    """
    return await _list_node_predicates(session, object_type_id)


@register_tool(annotations={"readOnlyHint": True, "destructiveHint": False, "idempotentHint": True, "openWorldHint": False})
async def get_node_predicate(session, object_type_id: str, key: str, lang: str = "ru") -> dict:
    """Get full details of a node predicate definition.

    Args:
        object_type_id: Object type identifier
        key: Predicate key
        lang: Language code (default: "ru")
    """
    return await _get_node_predicate(session, object_type_id, key)


@register_tool(annotations={"readOnlyHint": False, "destructiveHint": False, "idempotentHint": False, "openWorldHint": False}, entity_type="predicate")
async def create_node_predicate(
    session,
    object_type_id: str,
    key: str,
    type: str,
    title: str | None = None,
    description: str | None = None,
    examples: list | None = None,
    allowed_values: list[str] | None = None,
    value_descriptions: dict | None = None,
) -> dict:
    """Create a new predicate definition on an object type.

    Args:
        object_type_id: Parent object type ID
        key: Predicate key
        type: Predicate type ("boolean", "enum", "string")
        title: Predicate title
        description: Predicate description
        examples: Example values
        allowed_values: Allowed values for enum type
        value_descriptions: Descriptions for each value
    """
    return await _create_node_predicate(
        session,
        object_type_id=object_type_id,
        key=key,
        type=type,
        title=title,
        description=description,
        examples=examples,
        allowed_values=allowed_values,
        value_descriptions=value_descriptions,
    )


@register_tool(annotations={"readOnlyHint": False, "destructiveHint": False, "idempotentHint": True, "openWorldHint": False}, entity_type="predicate")
async def update_node_predicate(
    session,
    object_type_id: str,
    key: str,
    title: str | None = None,
    description: str | None = None,
    examples: list | None = None,
    value_descriptions: dict | None = None,
) -> dict:
    """Update node predicate definition - only provided fields are modified.

    Args:
        object_type_id: Object type identifier
        key: Predicate key
        title: New title
        description: New description
        examples: New examples
        value_descriptions: New value descriptions
    """
    return await _update_node_predicate(
        session,
        object_type_id=object_type_id,
        key=key,
        title=title,
        description=description,
        examples=examples,
        value_descriptions=value_descriptions,
    )


@register_tool(annotations={"readOnlyHint": False, "destructiveHint": True, "idempotentHint": True, "openWorldHint": False})
async def delete_node_predicate(session, object_type_id: str, key: str, confirm: bool = False) -> dict:
    """Delete a node predicate definition.

    Args:
        object_type_id: Object type identifier
        key: Predicate key
        confirm: Set true to confirm deletion
    """
    return await _delete_node_predicate(session, object_type_id, key, confirm=confirm)


# ============================================================================
# Edge Schemas
# ============================================================================


@register_tool(annotations={"readOnlyHint": True, "destructiveHint": False, "idempotentHint": True, "openWorldHint": False})
async def list_edge_schemas(session, brief: bool = True, include: list[str] | None = None, lang: str = "ru") -> dict:
    """List edge schemas (allowed interactions between object types).

    Use brief=true (default) for lightweight listing.
    Use include=["predicates"] to get predicate definitions for each schema.

    Args:
        brief: If true (default), returns only id, from, to per schema.
        include: Optional: "predicates" to include predicate definitions
        lang: Language code (default: "ru")
    """
    return await _list_edge_schemas(session, brief=brief, include=include)


@register_tool(annotations={"readOnlyHint": True, "destructiveHint": False, "idempotentHint": True, "openWorldHint": False})
async def get_edge_schema(session, edge_schema_id: str, lang: str = "ru") -> dict:
    """Get full edge schema details with predicate definitions.

    Args:
        edge_schema_id: Edge schema identifier
        lang: Language code (default: "ru")
    """
    return await _get_edge_schema(session, edge_schema_id)


@register_tool(annotations={"readOnlyHint": False, "destructiveHint": False, "idempotentHint": False, "openWorldHint": False})
async def create_edge_schema(
    session,
    from_object_type_id: str,
    to_object_type_id: str,
    description: str | None = None,
) -> dict:
    """Create a new edge schema.

    Args:
        from_object_type_id: Source object type ID
        to_object_type_id: Target object type ID
        description: Description of the edge schema
    """
    return await _create_edge_schema(
        session,
        from_object_type_id=from_object_type_id,
        to_object_type_id=to_object_type_id,
        description=description,
    )


@register_tool(annotations={"readOnlyHint": False, "destructiveHint": False, "idempotentHint": True, "openWorldHint": False})
async def update_edge_schema(session, edge_schema_id: str, description: str | None = None) -> dict:
    """Update edge schema description.

    Args:
        edge_schema_id: Edge schema identifier
        description: New description
    """
    return await _update_edge_schema(session, edge_schema_id, description=description)


@register_tool(annotations={"readOnlyHint": False, "destructiveHint": True, "idempotentHint": True, "openWorldHint": False})
async def delete_edge_schema(session, edge_schema_id: str, confirm: bool = False) -> dict:
    """Delete an edge schema.

    Args:
        edge_schema_id: Edge schema identifier
        confirm: Set true to confirm deletion
    """
    return await _delete_edge_schema(session, edge_schema_id, confirm=confirm)


# ============================================================================
# Edge Predicates
# ============================================================================


@register_tool(annotations={"readOnlyHint": True, "destructiveHint": False, "idempotentHint": True, "openWorldHint": False})
async def list_edge_predicates(session, edge_schema_id: str, lang: str = "ru") -> dict:
    """List all predicate definitions for an edge schema.

    Args:
        edge_schema_id: Edge schema identifier
        lang: Language code (default: "ru")
    """
    return await _list_edge_predicates(session, edge_schema_id)


@register_tool(annotations={"readOnlyHint": True, "destructiveHint": False, "idempotentHint": True, "openWorldHint": False})
async def get_edge_predicate(session, edge_schema_id: str, key: str, lang: str = "ru") -> dict:
    """Get full details of an edge predicate definition.

    Args:
        edge_schema_id: Edge schema identifier
        key: Predicate key
        lang: Language code (default: "ru")
    """
    return await _get_edge_predicate(session, edge_schema_id, key)


@register_tool(annotations={"readOnlyHint": False, "destructiveHint": False, "idempotentHint": False, "openWorldHint": False}, entity_type="predicate")
async def create_edge_predicate(
    session,
    edge_schema_id: str,
    key: str,
    type: str,
    title: str | None = None,
    description: str | None = None,
    examples: list | None = None,
    allowed_values: list[str] | None = None,
    value_descriptions: dict | None = None,
) -> dict:
    """Create a new predicate definition on an edge schema.

    Args:
        edge_schema_id: Parent edge schema ID
        key: Predicate key
        type: Predicate type ("boolean", "enum", "string")
        title: Predicate title
        description: Predicate description
        examples: Example values
        allowed_values: Allowed values for enum type
        value_descriptions: Descriptions for each value
    """
    return await _create_edge_predicate(
        session,
        edge_schema_id=edge_schema_id,
        key=key,
        type=type,
        title=title,
        description=description,
        examples=examples,
        allowed_values=allowed_values,
        value_descriptions=value_descriptions,
    )


@register_tool(annotations={"readOnlyHint": False, "destructiveHint": False, "idempotentHint": True, "openWorldHint": False}, entity_type="predicate")
async def update_edge_predicate(
    session,
    edge_schema_id: str,
    key: str,
    title: str | None = None,
    description: str | None = None,
    examples: list | None = None,
) -> dict:
    """Update edge predicate definition - only provided fields are modified.

    Args:
        edge_schema_id: Edge schema identifier
        key: Predicate key
        title: New title
        description: New description
        examples: New examples
    """
    return await _update_edge_predicate(
        session,
        edge_schema_id=edge_schema_id,
        key=key,
        title=title,
        description=description,
        examples=examples,
    )


@register_tool(annotations={"readOnlyHint": False, "destructiveHint": True, "idempotentHint": True, "openWorldHint": False})
async def delete_edge_predicate(session, edge_schema_id: str, key: str, confirm: bool = False) -> dict:
    """Delete an edge predicate definition.

    Args:
        edge_schema_id: Edge schema identifier
        key: Predicate key
        confirm: Set true to confirm deletion
    """
    return await _delete_edge_predicate(session, edge_schema_id, key, confirm=confirm)
