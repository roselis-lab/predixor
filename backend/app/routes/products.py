# threat-model-api/app/routes/products.py
"""Routes for product management."""
import logging
import yaml
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload
from sqlalchemy.exc import IntegrityError, SQLAlchemyError

logger = logging.getLogger(__name__)

from app.database import get_session
from app.models import Product, Node, Edge
from app.services.assess_service import get_product_schema
from app.services.export_service import _QuotingDumper
from app.models.product import NodePredicateValue, EdgePredicateValue
from app.models.object_type import NodePredicateDefinition, EdgePredicateDefinition
from app.schemas.product import (
    Product as ProductSchema,
    ProductCreate,
    ProductUpdate,
    ProductSummary,
)


router = APIRouter(prefix="/api/v1/products", tags=["products"])


# ============================================================================
# Helper Functions
# ============================================================================


async def get_product_with_graph(session: AsyncSession, product_id: UUID) -> Product | None:
    """Get a product with its nodes and edges loaded."""
    result = await session.execute(
        select(Product)
        .options(
            selectinload(Product.nodes)
                .selectinload(Node.predicate_values)
                .selectinload(NodePredicateValue.predicate_definition),
            selectinload(Product.edges)
                .selectinload(Edge.predicate_values)
                .selectinload(EdgePredicateValue.predicate_definition),
        )
        .where(Product.id == product_id)
    )
    return result.scalar_one_or_none()


async def sync_node_predicate_values(
    session: AsyncSession,
    node: Node,
    incoming_pvs: list,
) -> None:
    """Replace node predicate values with incoming set."""
    # Delete existing (explicit query to avoid lazy-loading in async)
    result = await session.execute(
        select(NodePredicateValue).where(NodePredicateValue.node_id == node.id)
    )
    for pv in result.scalars().all():
        await session.delete(pv)

    if not incoming_pvs:
        return

    # Batch lookup definitions for this object type
    result = await session.execute(
        select(NodePredicateDefinition).where(
            NodePredicateDefinition.object_type_id == node.object_type_id
        )
    )
    defs_by_key = {d.key: d.id for d in result.scalars().all()}

    for pv_data in incoming_pvs:
        def_id = defs_by_key.get(pv_data.predicate_key)
        if not def_id:
            continue
        new_pv = NodePredicateValue(
            node_id=node.id,
            predicate_definition_id=def_id,
            value=pv_data.value,
            source=pv_data.source,
        )
        session.add(new_pv)


async def sync_edge_predicate_values(
    session: AsyncSession,
    edge: Edge,
    incoming_pvs: list,
    from_object_type_id: str | None = None,
    to_object_type_id: str | None = None,
) -> None:
    """Replace edge predicate values with incoming set."""
    # Delete existing (explicit query to avoid lazy-loading in async)
    result = await session.execute(
        select(EdgePredicateValue).where(EdgePredicateValue.edge_id == edge.id)
    )
    for pv in result.scalars().all():
        await session.delete(pv)

    if not incoming_pvs:
        return

    # Resolve edge_schema_id: use stored value or derive from node types
    edge_schema_id = edge.edge_schema_id
    if not edge_schema_id and from_object_type_id and to_object_type_id:
        from app.models.object_type import EdgeSchema
        result = await session.execute(
            select(EdgeSchema).where(
                EdgeSchema.from_object_type_id == from_object_type_id,
                EdgeSchema.to_object_type_id == to_object_type_id,
            )
        )
        schema = result.scalar_one_or_none()
        if schema:
            edge_schema_id = schema.id
            edge.edge_schema_id = schema.id

    if not edge_schema_id:
        return

    # Batch lookup definitions for this edge schema
    result = await session.execute(
        select(EdgePredicateDefinition).where(
            EdgePredicateDefinition.edge_schema_id == edge_schema_id
        )
    )
    defs_by_key = {d.key: d.id for d in result.scalars().all()}

    for pv_data in incoming_pvs:
        def_id = defs_by_key.get(pv_data.predicate_key)
        if not def_id:
            continue
        new_pv = EdgePredicateValue(
            edge_id=edge.id,
            predicate_definition_id=def_id,
            value=pv_data.value,
            source=pv_data.source,
        )
        session.add(new_pv)


def product_to_yaml(product: Product) -> str:
    """Convert a product to YAML format."""
    data: dict[str, Any] = {
        "name": product.name,
        "version": product.version,
        "description": product.description,
        "comment": product.comment,
        "repository_url": product.repository_url,
        "contact": product.contact,
        "assessor": product.assessor,
        "assessed_at": product.assessed_at.isoformat() if product.assessed_at else None,
    }
    for k in ("description", "comment", "repository_url", "contact"):
        if data[k] is None:
            del data[k]

    # Add nodes
    if product.nodes:
        data["nodes"] = []
        for node in product.nodes:
            node_data: dict[str, Any] = {
                "id": str(node.id),
                "object_type_id": node.object_type_id,
                "name": node.name,
            }
            if node.description is not None:
                node_data["description"] = node.description
            if node.comment is not None:
                node_data["comment"] = node.comment
            data["nodes"].append(node_data)

    # Add edges
    if product.edges:
        data["edges"] = []
        for edge in product.edges:
            edge_data: dict[str, Any] = {
                "from_node_id": str(edge.from_node_id),
                "to_node_id": str(edge.to_node_id),
                "edge_schema_id": edge.edge_schema_id,
                "name": edge.name,
            }
            if edge.description is not None:
                edge_data["description"] = edge.description
            if edge.comment is not None:
                edge_data["comment"] = edge.comment
            data["edges"].append(edge_data)

    return yaml.dump(data, Dumper=_QuotingDumper, allow_unicode=True, sort_keys=False, default_flow_style=False)


# ============================================================================
# GET /api/v1/products/schema - Product YAML template
# ============================================================================


@router.get("/schema")
async def get_product_schema_endpoint(
    format: str = "yaml",
    include_predicates: bool = True,
    session: AsyncSession = Depends(get_session),
):
    result = await get_product_schema(session, format=format, include_predicates=include_predicates)
    if format == "yaml":
        return Response(content=result["template"], media_type="text/plain; charset=utf-8")
    return result


# ============================================================================
# GET /api/v1/products - List products
# ============================================================================


@router.get("", response_model=list[ProductSummary])
async def list_products(session: AsyncSession = Depends(get_session)):
    """List all products with summary info."""
    result = await session.execute(select(Product).order_by(Product.created_at.desc()))
    products = result.scalars().all()

    return [
        ProductSummary(
            id=p.id,
            name=p.name,
            version=p.version,
            assessor=p.assessor,
            created_at=p.created_at,
        )
        for p in products
    ]


# ============================================================================
# POST /api/v1/products - Create product
# ============================================================================


@router.post("", response_model=ProductSchema, status_code=201)
async def create_product(
    product_data: ProductCreate, session: AsyncSession = Depends(get_session)
):
    """Create a new product with optional nodes and edges."""
    # Create the product
    product = Product(
        name=product_data.name,
        version=product_data.version,
        description=product_data.description,
        comment=product_data.comment,
        repository_url=product_data.repository_url,
        contact=product_data.contact,
        assessor=product_data.assessor,
        assessed_at=product_data.assessed_at,
    )
    session.add(product)
    await session.flush()  # Get the product ID

    # Create nodes
    node_id_map = {}  # Map temp IDs to real IDs if needed
    for node_data in product_data.nodes:
        node = Node(
            product_id=product.id,
            object_type_id=node_data.object_type_id,
            name=node_data.name,
            description=node_data.description,
            comment=node_data.comment,
        )
        session.add(node)
        await session.flush()
        node_id_map[node.id] = node

    # Create edges
    for edge_data in product_data.edges:
        edge = Edge(
            product_id=product.id,
            from_node_id=edge_data.from_node_id,
            to_node_id=edge_data.to_node_id,
            edge_schema_id=edge_data.edge_schema_id,
            name=edge_data.name,
            description=edge_data.description,
            comment=edge_data.comment,
        )
        session.add(edge)

    await session.commit()
    await session.refresh(product)

    # Reload with relationships
    product = await get_product_with_graph(session, product.id)
    return ProductSchema.model_validate(product)


# ============================================================================
# GET /api/v1/products/{id} - Get product with nodes and edges
# ============================================================================


@router.get("/{product_id}", response_model=ProductSchema)
async def get_product(product_id: UUID, session: AsyncSession = Depends(get_session)):
    """Get a specific product with its nodes and edges."""
    product = await get_product_with_graph(session, product_id)

    if not product:
        raise HTTPException(status_code=404, detail=f"Product '{product_id}' not found")

    return ProductSchema.model_validate(product)


# ============================================================================
# PUT /api/v1/products/{id} - Update product metadata
# ============================================================================


@router.put("/{product_id}", response_model=ProductSchema)
async def update_product(
    product_id: UUID,
    product_data: ProductUpdate,
    session: AsyncSession = Depends(get_session),
):
    """Update product including metadata, nodes, and edges.

    Frontend uses string IDs (e.g., "1740123456789-abc123"), while database uses UUIDs.
    We maintain a mapping from frontend IDs to database UUIDs.
    """
    product = await get_product_with_graph(session, product_id)

    if not product:
        raise HTTPException(status_code=404, detail=f"Product '{product_id}' not found")

    # Validate object_type_ids against the library upfront so we return a useful 400
    # instead of letting an IntegrityError surface deep in flush().
    if product_data.nodes is not None:
        from app.models.object_type import ObjectType
        result = await session.execute(select(ObjectType.id))
        valid_object_type_ids = {row[0] for row in result}
        unknown = sorted({n.object_type_id for n in product_data.nodes if n.object_type_id not in valid_object_type_ids})
        if unknown:
            raise HTTPException(
                status_code=400,
                detail=(
                    f"Unknown object_type_id(s): {', '.join(unknown)}. "
                    f"Allowed: {', '.join(sorted(valid_object_type_ids))}."
                ),
            )

    # Update metadata fields
    update_data = product_data.model_dump(exclude_unset=True, exclude={"nodes", "edges"})
    for field, value in update_data.items():
        setattr(product, field, value)

    # Build mapping: frontend_id -> database_uuid for existing nodes
    frontend_to_db_id: dict[str, UUID] = {}

    # Handle nodes update if provided
    if product_data.nodes is not None:
        existing_nodes_by_id = {str(n.id): n for n in product.nodes}
        incoming_node_ids = set()

        for node_data in product_data.nodes:
            frontend_id = node_data.id

            if frontend_id and frontend_id in existing_nodes_by_id:
                # Update existing node
                incoming_node_ids.add(frontend_id)
                existing_node = existing_nodes_by_id[frontend_id]
                existing_node.object_type_id = node_data.object_type_id
                existing_node.name = node_data.name
                existing_node.description = node_data.description
                existing_node.comment = node_data.comment

                # Sync predicate values
                await sync_node_predicate_values(session, existing_node, node_data.predicate_values)

                # Store mapping for edges
                frontend_to_db_id[frontend_id] = existing_node.id
            else:
                # Create new node - database will generate UUID
                new_node = Node(
                    product_id=product.id,
                    object_type_id=node_data.object_type_id,
                    name=node_data.name,
                    description=node_data.description,
                    comment=node_data.comment,
                )
                session.add(new_node)
                await session.flush()  # Get the database-generated UUID

                # Sync predicate values for new node
                await sync_node_predicate_values(session, new_node, node_data.predicate_values)

                # Map frontend ID to database UUID (for edges)
                if frontend_id:
                    frontend_to_db_id[frontend_id] = new_node.id
                    incoming_node_ids.add(frontend_id)
                else:
                    incoming_node_ids.add(str(new_node.id))

        # Delete nodes that are no longer in the update
        nodes_to_delete = [
            existing_nodes_by_id[existing_id]
            for existing_id in existing_nodes_by_id
            if existing_id not in incoming_node_ids
        ]
        node_ids_to_delete = {str(n.id) for n in nodes_to_delete}

        for edge in list(product.edges):
            if str(edge.from_node_id) in node_ids_to_delete or str(edge.to_node_id) in node_ids_to_delete:
                await session.delete(edge)

        # Now delete the nodes
        for node in nodes_to_delete:
            await session.delete(node)

    # Handle edges update if provided
    if product_data.edges is not None:
        existing_edges_by_id = {str(e.id): e for e in product.edges}
        incoming_edge_ids = set()

        # Build map: db_uuid -> object_type_id for resolving edge schemas
        db_id_to_object_type: dict[str, str] = {}
        for n in product.nodes:
            db_id_to_object_type[str(n.id)] = n.object_type_id
        for node_data in (product_data.nodes or []):
            if node_data.id and node_data.id in frontend_to_db_id:
                db_id_to_object_type[str(frontend_to_db_id[node_data.id])] = node_data.object_type_id

        for edge_data in product_data.edges:
            # Resolve frontend node IDs to database UUIDs
            from_uuid = frontend_to_db_id.get(edge_data.from_node_id)
            to_uuid = frontend_to_db_id.get(edge_data.to_node_id)

            # If we can't resolve the node IDs, try to parse as UUID directly
            if not from_uuid:
                try:
                    from_uuid = UUID(edge_data.from_node_id)
                except ValueError:
                    pass
            if not to_uuid:
                try:
                    to_uuid = UUID(edge_data.to_node_id)
                except ValueError:
                    pass

            # Skip edge if we can't resolve node IDs
            if not from_uuid or not to_uuid:
                continue

            frontend_id = edge_data.id

            if frontend_id and frontend_id in existing_edges_by_id:
                # Update existing edge
                incoming_edge_ids.add(frontend_id)
                existing_edge = existing_edges_by_id[frontend_id]
                existing_edge.from_node_id = from_uuid
                existing_edge.to_node_id = to_uuid
                existing_edge.edge_schema_id = edge_data.edge_schema_id
                existing_edge.comment = edge_data.comment

                # Sync predicate values
                await sync_edge_predicate_values(
                    session, existing_edge, edge_data.predicate_values,
                    from_object_type_id=db_id_to_object_type.get(str(from_uuid)),
                    to_object_type_id=db_id_to_object_type.get(str(to_uuid)),
                )
            else:
                # Create new edge
                new_edge = Edge(
                    product_id=product.id,
                    from_node_id=from_uuid,
                    to_node_id=to_uuid,
                    edge_schema_id=edge_data.edge_schema_id,
                    comment=edge_data.comment,
                )
                session.add(new_edge)
                await session.flush()

                # Sync predicate values for new edge
                await sync_edge_predicate_values(
                    session, new_edge, edge_data.predicate_values,
                    from_object_type_id=db_id_to_object_type.get(str(from_uuid)),
                    to_object_type_id=db_id_to_object_type.get(str(to_uuid)),
                )

                if frontend_id:
                    incoming_edge_ids.add(frontend_id)
                else:
                    incoming_edge_ids.add(str(new_edge.id))

        # Delete edges that are no longer in the update
        for existing_id in existing_edges_by_id:
            if existing_id not in incoming_edge_ids:
                await session.delete(existing_edges_by_id[existing_id])

    try:
        await session.commit()
    except IntegrityError as exc:
        await session.rollback()
        detail = str(getattr(exc, "orig", exc))
        logger.warning("update_product %s integrity error: %s", product_id, detail)
        raise HTTPException(
            status_code=400,
            detail=f"Database constraint violation while saving product: {detail}",
        )
    except SQLAlchemyError as exc:
        await session.rollback()
        logger.exception("update_product %s SQLAlchemy error", product_id)
        raise HTTPException(
            status_code=500,
            detail=f"Database error while saving product: {type(exc).__name__}",
        )

    # Reload with relationships
    product = await get_product_with_graph(session, product_id)
    return ProductSchema.model_validate(product)


# ============================================================================
# DELETE /api/v1/products/{id} - Delete product
# ============================================================================


@router.delete("/{product_id}", status_code=204)
async def delete_product(
    product_id: UUID,
    session: AsyncSession = Depends(get_session),
):
    """Delete a product. Nodes and edges cascade-delete."""
    product = await get_product_with_graph(session, product_id)

    if not product:
        raise HTTPException(status_code=404, detail=f"Product '{product_id}' not found")

    await session.delete(product)
    await session.commit()

    return Response(status_code=204)


# ============================================================================
# POST /api/v1/products/import - Import product from YAML/JSON
# ============================================================================


@router.post("/import", response_model=ProductSchema, status_code=201)
async def import_product(
    request: Request,
    session: AsyncSession = Depends(get_session),
):
    """Import a product from YAML/JSON."""
    content_type = request.headers.get("content-type", "application/json")

    # Read request body
    body = await request.body()
    body_str = body.decode("utf-8")

    try:
        if "yaml" in content_type:
            data = yaml.safe_load(body_str)
        else:
            import json
            data = json.loads(body_str)
    except Exception as e:
        raise HTTPException(
            status_code=400,
            detail=f"Failed to parse request body: {str(e)}"
        )

    if not data:
        raise HTTPException(status_code=400, detail="Empty request body")

    # Validate required fields
    if "name" not in data:
        raise HTTPException(status_code=400, detail="'name' is required")

    # Create the product shell.
    product = Product(
        name=data["name"],
        version=data.get("version"),
        description=data.get("description"),
        comment=data.get("comment"),
        repository_url=data.get("repository_url"),
        contact=data.get("contact"),
        assessor=data.get("assessor"),
        assessed_at=data.get("assessed_at"),
    )
    session.add(product)
    await session.flush()

    # Create nodes and build a yaml-id -> db-uuid map. The yaml `id` is a
    # free-form handle (export emits the DB UUID, but any unique-within-payload
    # string works). Nodes without an `id` cannot be referenced by edges.
    yaml_id_to_uuid: dict[str, UUID] = {}
    for node_data in data.get("nodes", []) or []:
        object_type_id = node_data.get("object_type_id")
        if not object_type_id:
            continue

        node = Node(
            product_id=product.id,
            object_type_id=object_type_id,
            name=node_data.get("name", "Unnamed Node"),
            description=node_data.get("description"),
            comment=node_data.get("comment"),
        )
        session.add(node)
        await session.flush()

        yaml_id = node_data.get("id")
        if yaml_id:
            yaml_id_str = str(yaml_id)
            if yaml_id_str in yaml_id_to_uuid:
                raise HTTPException(
                    status_code=400,
                    detail=f"Duplicate node id in payload: {yaml_id}",
                )
            yaml_id_to_uuid[yaml_id_str] = node.id

    # Resolve edges through the yaml-id map.
    for edge_data in data.get("edges") or []:
        from_ref = edge_data.get("from_node_id")
        to_ref = edge_data.get("to_node_id")
        if not from_ref:
            raise HTTPException(status_code=400, detail="Edge missing from_node_id")
        if not to_ref:
            raise HTTPException(status_code=400, detail="Edge missing to_node_id")
        from_uuid = yaml_id_to_uuid.get(str(from_ref))
        to_uuid = yaml_id_to_uuid.get(str(to_ref))
        if not from_uuid:
            raise HTTPException(
                status_code=400,
                detail=f"Edge references unknown node id: {from_ref}",
            )
        if not to_uuid:
            raise HTTPException(
                status_code=400,
                detail=f"Edge references unknown node id: {to_ref}",
            )
        edge = Edge(
            product_id=product.id,
            from_node_id=from_uuid,
            to_node_id=to_uuid,
            edge_schema_id=edge_data.get("edge_schema_id"),
            name=edge_data.get("name"),
            description=edge_data.get("description"),
            comment=edge_data.get("comment"),
        )
        session.add(edge)

    await session.commit()

    reloaded = await get_product_with_graph(session, product.id)
    return ProductSchema.model_validate(reloaded)


# ============================================================================
# GET /api/v1/products/{id}/export - Export product to YAML
# ============================================================================


@router.get("/{product_id}/export")
async def export_product(
    product_id: UUID,
    session: AsyncSession = Depends(get_session),
):
    """Export a product to YAML format."""
    product = await get_product_with_graph(session, product_id)

    if not product:
        raise HTTPException(status_code=404, detail=f"Product '{product_id}' not found")

    yaml_content = product_to_yaml(product)

    return Response(
        content=yaml_content,
        media_type="application/yaml",
        headers={"Content-Disposition": f"attachment; filename=product-{product_id}.yaml"},
    )
