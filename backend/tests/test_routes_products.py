# threat-model-api/tests/test_routes_products.py
"""Tests for products routes."""
import pytest
from datetime import datetime
from uuid import UUID
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine, async_sessionmaker

from fastapi.testclient import TestClient
from httpx import ASGITransport, AsyncClient

from app.main import app
from app.database import Base, get_session
from app.models import Product, Node, Edge, ObjectType


# Use in-memory SQLite for testing
TEST_DATABASE_URL = "sqlite+aiosqlite:///:memory:"


@pytest.fixture
async def async_engine():
    """Create async engine for tests."""
    engine = create_async_engine(TEST_DATABASE_URL, echo=False)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield engine
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
    await engine.dispose()


@pytest.fixture
async def async_session(async_engine):
    """Create async session for tests."""
    async_session_maker = async_sessionmaker(
        async_engine, class_=AsyncSession, expire_on_commit=False
    )
    async with async_session_maker() as session:
        yield session


@pytest.fixture
def client(async_session):
    """Create a test client with overridden session dependency."""
    async def override_get_session():
        yield async_session

    app.dependency_overrides[get_session] = override_get_session
    yield TestClient(app)
    app.dependency_overrides.clear()


@pytest.fixture
async def async_client(async_session):
    """Create an async test client."""
    async def override_get_session():
        yield async_session

    app.dependency_overrides[get_session] = override_get_session
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test"
    ) as client:
        yield client
    app.dependency_overrides.clear()


@pytest.fixture
async def setup_object_type(async_session):
    """Create an object type for testing."""
    object_type = ObjectType(id="service", description="A service node")
    async_session.add(object_type)
    await async_session.commit()
    return object_type


# ============================================================================
# GET /api/v1/products tests
# ============================================================================


@pytest.mark.asyncio
async def test_list_products_empty(async_client):
    """Test listing products when empty."""
    response = await async_client.get("/api/v1/products")
    assert response.status_code == 200
    data = response.json()
    assert isinstance(data, list)
    assert len(data) == 0


@pytest.mark.asyncio
async def test_list_products_with_data(async_client, async_session):
    """Test listing products with data."""
    # Add test products
    prod1 = Product(name="Product 1", version="1.0")
    prod2 = Product(name="Product 2", version="2.0")
    async_session.add_all([prod1, prod2])
    await async_session.commit()

    response = await async_client.get("/api/v1/products")
    assert response.status_code == 200
    data = response.json()
    assert len(data) == 2


# ============================================================================
# POST /api/v1/products tests
# ============================================================================


@pytest.mark.asyncio
async def test_create_product(async_client, setup_object_type):
    """Test creating a product."""
    product_data = {
        "name": "Test Product",
        "version": "1.0.0",
        "assessor": "Test Assessor",
    }
    response = await async_client.post("/api/v1/products", json=product_data)
    assert response.status_code == 201
    data = response.json()
    assert data["name"] == "Test Product"
    assert data["version"] == "1.0.0"
    assert data["assessor"] == "Test Assessor"
    assert "id" in data


@pytest.mark.asyncio
async def test_create_product_with_nodes_and_edges(async_client, setup_object_type):
    """Test creating a product with nodes and edges."""
    product_data = {
        "name": "Product With Architecture",
        "version": "1.0.0",
        "nodes": [
            {
                "object_type_id": "service",
                "name": "Frontend",
                "description": "Frontend service",
                "predicate_values": [],
            },
            {
                "object_type_id": "service",
                "name": "Backend",
                "description": "Backend service",
                "predicate_values": [],
            },
        ],
    }
    response = await async_client.post("/api/v1/products", json=product_data)
    assert response.status_code == 201
    data = response.json()
    assert data["name"] == "Product With Architecture"
    assert len(data["nodes"]) == 2


# ============================================================================
# GET /api/v1/products/{id} tests
# ============================================================================


@pytest.mark.asyncio
async def test_get_product_by_id(async_client, async_session, setup_object_type):
    """Test getting a product by id with nodes and edges."""
    # Create a product with nodes
    product = Product(name="Get Test Product", version="1.0")
    async_session.add(product)
    await async_session.commit()
    await async_session.refresh(product)

    # Add nodes
    node1 = Node(
        product_id=product.id,
        object_type_id="service",
        name="Service A",
    )
    node2 = Node(
        product_id=product.id,
        object_type_id="service",
        name="Service B",
    )
    async_session.add_all([node1, node2])
    await async_session.commit()
    await async_session.refresh(node1)
    await async_session.refresh(node2)

    # Add an edge
    edge = Edge(
        product_id=product.id,
        from_node_id=node1.id,
        to_node_id=node2.id,
        name="A to B",
    )
    async_session.add(edge)
    await async_session.commit()

    # Get the product
    response = await async_client.get(f"/api/v1/products/{product.id}")
    assert response.status_code == 200
    data = response.json()
    assert data["name"] == "Get Test Product"
    assert len(data["nodes"]) == 2
    assert len(data["edges"]) == 1


@pytest.mark.asyncio
async def test_get_product_not_found(async_client):
    """Test getting a non-existent product."""
    response = await async_client.get("/api/v1/products/00000000-0000-0000-0000-000000000000")
    assert response.status_code == 404


# ============================================================================
# PUT /api/v1/products/{id} tests
# ============================================================================


@pytest.mark.asyncio
async def test_update_product(async_client, async_session):
    """Test updating a product."""
    # Create a product
    product = Product(name="Original Name", version="1.0")
    async_session.add(product)
    await async_session.commit()
    await async_session.refresh(product)

    # Update it
    update_data = {
        "name": "Updated Name",
        "version": "2.0",
        "assessor": "New Assessor",
    }
    response = await async_client.put(f"/api/v1/products/{product.id}", json=update_data)
    assert response.status_code == 200
    data = response.json()
    assert data["name"] == "Updated Name"
    assert data["version"] == "2.0"
    assert data["assessor"] == "New Assessor"


@pytest.mark.asyncio
async def test_update_product_not_found(async_client):
    """Test updating a non-existent product."""
    update_data = {"name": "Updated Name"}
    response = await async_client.put(
        "/api/v1/products/00000000-0000-0000-0000-000000000000", json=update_data
    )
    assert response.status_code == 404


@pytest.mark.asyncio
async def test_create_and_get_product_with_metadata(async_client, setup_object_type):
    """New metadata fields are accepted on create and returned on GET."""
    payload = {
        "name": "Test Product",
        "version": "1.0",
        "description": "Multi-line\ndescription",
        "comment": "Free notes",
        "repository_url": "https://github.com/org/repo",
        "contact": "ivan@example.com",
        "assessor": "Sec Team",
        "assessed_at": "2026-05-04T00:00:00",
        "nodes": [],
        "edges": [],
    }
    resp = await async_client.post("/api/v1/products", json=payload)
    assert resp.status_code == 201, resp.text
    body = resp.json()
    assert body["description"] == "Multi-line\ndescription"
    assert body["comment"] == "Free notes"
    assert body["repository_url"] == "https://github.com/org/repo"
    assert body["contact"] == "ivan@example.com"

    product_id = body["id"]
    get_resp = await async_client.get(f"/api/v1/products/{product_id}")
    assert get_resp.status_code == 200
    g = get_resp.json()
    assert g["description"] == "Multi-line\ndescription"
    assert g["comment"] == "Free notes"
    assert g["repository_url"] == "https://github.com/org/repo"
    assert g["contact"] == "ivan@example.com"


@pytest.mark.asyncio
async def test_product_schema_template_contains_new_metadata_keys(async_client, setup_object_type):
    """Generated YAML template includes new metadata keys."""
    resp = await async_client.get("/api/v1/products/schema?format=yaml")
    assert resp.status_code == 200
    text = resp.text
    assert "description:" in text
    assert "comment:" in text
    assert "repository_url:" in text
    assert "contact:" in text


@pytest.mark.asyncio
async def test_import_yaml_with_metadata_fields(async_client, setup_object_type):
    """Imported YAML carries new metadata fields into the created product."""
    yaml_body = """
name: ImportedProduct
version: "2.0"
description: |
  Multi-line
  description
comment: |
  Notes from assessor
repository_url: https://github.com/org/repo
contact: ops@example.com
assessor: Imported Team
nodes: []
edges: []
"""
    resp = await async_client.post(
        "/api/v1/products/import",
        content=yaml_body,
        headers={"content-type": "application/yaml"},
    )
    assert resp.status_code == 201, resp.text
    body = resp.json()
    assert body["name"] == "ImportedProduct"
    assert body["description"] == "Multi-line\ndescription\n"
    assert body["comment"] == "Notes from assessor\n"
    assert body["repository_url"] == "https://github.com/org/repo"
    assert body["contact"] == "ops@example.com"


@pytest.mark.asyncio
async def test_export_yaml_contains_metadata_fields(async_client, setup_object_type):
    """Exported YAML round-trips the new metadata fields."""
    create = await async_client.post("/api/v1/products", json={
        "name": "P",
        "description": "Desc line 1\nDesc line 2",
        "comment": "Notes",
        "repository_url": "https://github.com/org/repo",
        "contact": "x@y.z",
        "nodes": [],
        "edges": [],
    })
    pid = create.json()["id"]

    export = await async_client.get(f"/api/v1/products/{pid}/export")
    assert export.status_code == 200
    import yaml
    data = yaml.safe_load(export.text)
    assert data["description"] == "Desc line 1\nDesc line 2"
    assert data["comment"] == "Notes"
    assert data["repository_url"] == "https://github.com/org/repo"
    assert data["contact"] == "x@y.z"


@pytest.mark.asyncio
async def test_update_product_metadata_fields(async_client, setup_object_type):
    """New metadata fields are updatable via PUT."""
    create = await async_client.post("/api/v1/products", json={"name": "P", "nodes": [], "edges": []})
    pid = create.json()["id"]

    update = await async_client.put(f"/api/v1/products/{pid}", json={
        "description": "new desc",
        "comment": "new comment",
        "repository_url": "https://example.com",
        "contact": "team@example.com",
    })
    assert update.status_code == 200, update.text
    b = update.json()
    assert b["description"] == "new desc"
    assert b["comment"] == "new comment"
    assert b["repository_url"] == "https://example.com"
    assert b["contact"] == "team@example.com"


# ============================================================================
# DELETE /api/v1/products/{id} tests
# ============================================================================


@pytest.mark.asyncio
async def test_delete_product(async_client, async_session):
    """Test delete of a product."""
    product = Product(name="Delete Test")
    async_session.add(product)
    await async_session.commit()
    await async_session.refresh(product)

    response = await async_client.delete(f"/api/v1/products/{product.id}")
    assert response.status_code == 204

    get_response = await async_client.get(f"/api/v1/products/{product.id}")
    assert get_response.status_code == 404


@pytest.mark.asyncio
async def test_delete_product_cascades(async_client, async_session, setup_object_type):
    """Test that deleting a product also deletes its nodes and edges."""
    # Create a product with nodes
    product = Product(name="Cascade Delete Test")
    async_session.add(product)
    await async_session.commit()
    await async_session.refresh(product)

    node1 = Node(
        product_id=product.id,
        object_type_id="service",
        name="Service A",
    )
    node2 = Node(
        product_id=product.id,
        object_type_id="service",
        name="Service B",
    )
    async_session.add_all([node1, node2])
    await async_session.commit()
    await async_session.refresh(node1)
    await async_session.refresh(node2)

    edge = Edge(
        product_id=product.id,
        from_node_id=node1.id,
        to_node_id=node2.id,
    )
    async_session.add(edge)
    await async_session.commit()

    # Delete the product
    response = await async_client.delete(f"/api/v1/products/{product.id}")
    assert response.status_code == 204

    # Verify nodes are also deleted (check by trying to query the product's nodes)
    from sqlalchemy import select
    nodes_result = await async_session.execute(
        select(Node).where(Node.product_id == product.id)
    )
    assert nodes_result.scalars().first() is None


@pytest.mark.asyncio
async def test_delete_product_not_found(async_client):
    """Test deleting a non-existent product."""
    response = await async_client.delete(
        "/api/v1/products/00000000-0000-0000-0000-000000000000"
    )
    assert response.status_code == 404


# ============================================================================
# POST /api/v1/products/import tests
# ============================================================================


@pytest.mark.asyncio
async def test_import_product_from_json(async_client, setup_object_type):
    """Test importing a product from JSON."""
    import_data = {
        "name": "Imported Product",
        "version": "1.0.0",
        "nodes": [
            {
                "object_type_id": "service",
                "name": "Imported Service",
            }
        ],
    }
    response = await async_client.post(
        "/api/v1/products/import",
        json=import_data,
        headers={"Content-Type": "application/json"},
    )
    assert response.status_code == 201
    data = response.json()
    assert data["name"] == "Imported Product"
    assert len(data["nodes"]) == 1


@pytest.mark.asyncio
async def test_import_product_from_yaml(async_client, setup_object_type):
    """Test importing a product from YAML."""
    yaml_content = """
name: YAML Imported Product
version: 2.0.0
nodes:
  - object_type_id: service
    name: YAML Service
"""
    response = await async_client.post(
        "/api/v1/products/import",
        content=yaml_content,
        headers={"Content-Type": "application/yaml"},
    )
    assert response.status_code == 201
    data = response.json()
    assert data["name"] == "YAML Imported Product"
    assert len(data["nodes"]) == 1


@pytest.mark.asyncio
async def test_import_preserves_node_edge_comment(async_client, setup_object_type):
    """Importing a product with node and edge comments persists them verbatim."""
    yaml_content = """
name: Comment Import Test
version: 1.0.0
nodes:
  - id: node-frontend
    object_type_id: service
    name: Frontend
    description: Frontend service
    comment: imported-node-note
  - id: node-backend
    object_type_id: service
    name: Backend
    description: Backend service
edges:
  - from_node_id: node-frontend
    to_node_id: node-backend
    comment: imported-edge-note
"""
    response = await async_client.post(
        "/api/v1/products/import",
        content=yaml_content,
        headers={"Content-Type": "application/yaml"},
    )
    assert response.status_code == 201
    data = response.json()

    nodes_by_name = {n["name"]: n for n in data["nodes"]}
    assert nodes_by_name["Frontend"]["comment"] == "imported-node-note"
    assert nodes_by_name["Backend"]["comment"] is None

    assert len(data["edges"]) == 1
    assert data["edges"][0]["comment"] == "imported-edge-note"


@pytest.mark.asyncio
async def test_import_without_comment_persists_null(async_client, setup_object_type):
    """Templates without a `comment` field still import cleanly; comment is None (not '')."""
    yaml_content = """
name: No Comment Import
version: 1.0.0
nodes:
  - id: alpha-1
    object_type_id: service
    name: Alpha
    description: First node
  - id: beta-1
    object_type_id: service
    name: Beta
    description: Second node
edges:
  - from_node_id: alpha-1
    to_node_id: beta-1
"""
    response = await async_client.post(
        "/api/v1/products/import",
        content=yaml_content,
        headers={"Content-Type": "application/yaml"},
    )
    assert response.status_code == 201
    data = response.json()

    for node in data["nodes"]:
        assert node["comment"] is None

    assert len(data["edges"]) == 1
    assert data["edges"][0]["comment"] is None


@pytest.mark.asyncio
async def test_import_rejects_duplicate_node_id(async_client, setup_object_type):
    """Two nodes sharing the same `id` is malformed; reject with 400 instead of silently overwriting."""
    yaml_content = """
name: Duplicate Node Id
version: 1.0.0
nodes:
  - id: same-id
    object_type_id: service
    name: First
  - id: same-id
    object_type_id: service
    name: Second
"""
    response = await async_client.post(
        "/api/v1/products/import",
        content=yaml_content,
        headers={"Content-Type": "application/yaml"},
    )
    assert response.status_code == 400
    assert "same-id" in response.json()["detail"]


@pytest.mark.asyncio
async def test_import_rejects_unknown_edge_target(async_client, setup_object_type):
    """An edge referencing an id no node has is malformed; reject with 400 instead of dropping."""
    yaml_content = """
name: Unknown Edge Target
version: 1.0.0
nodes:
  - id: alpha
    object_type_id: service
    name: Alpha
edges:
  - from_node_id: alpha
    to_node_id: ghost
"""
    response = await async_client.post(
        "/api/v1/products/import",
        content=yaml_content,
        headers={"Content-Type": "application/yaml"},
    )
    assert response.status_code == 400
    assert "ghost" in response.json()["detail"]


@pytest.mark.asyncio
async def test_import_rejects_edge_without_node_refs(async_client, setup_object_type):
    """An edge missing from_node_id is malformed; reject with 400 instead of dropping."""
    yaml_content = """
name: Edge Missing Ref
version: 1.0.0
nodes:
  - id: alpha
    object_type_id: service
    name: Alpha
edges:
  - to_node_id: alpha
"""
    response = await async_client.post(
        "/api/v1/products/import",
        content=yaml_content,
        headers={"Content-Type": "application/yaml"},
    )
    assert response.status_code == 400
    assert "from_node_id" in response.json()["detail"]


@pytest.mark.asyncio
async def test_export_import_round_trip_preserves_comment(async_client, setup_object_type):
    """A product created via POST, exported, then re-imported keeps node and edge comments."""
    create_payload = {
        "name": "Round Trip Product",
        "version": "1.0.0",
        "nodes": [
            {
                "object_type_id": "service",
                "name": "Frontend",
                "description": "Frontend service",
                "comment": "orig",
                "predicate_values": [],
            },
            {
                "object_type_id": "service",
                "name": "Backend",
                "description": "Backend service",
                "predicate_values": [],
            },
        ],
    }
    create_resp = await async_client.post("/api/v1/products", json=create_payload)
    assert create_resp.status_code == 201
    created = create_resp.json()
    nodes_by_name = {n["name"]: n for n in created["nodes"]}
    frontend_id = nodes_by_name["Frontend"]["id"]
    backend_id = nodes_by_name["Backend"]["id"]

    # Add an edge via PUT so the source product has a comment-bearing edge.
    update_payload = {
        "name": "Round Trip Product",
        "nodes": [
            {
                "id": frontend_id,
                "object_type_id": "service",
                "name": "Frontend",
                "description": "Frontend service",
                "comment": "orig",
                "predicate_values": [],
            },
            {
                "id": backend_id,
                "object_type_id": "service",
                "name": "Backend",
                "description": "Backend service",
                "predicate_values": [],
            },
        ],
        "edges": [
            {
                "from_node_id": frontend_id,
                "to_node_id": backend_id,
                "comment": "orig-edge",
                "predicate_values": [],
            }
        ],
    }
    put_resp = await async_client.put(
        f"/api/v1/products/{created['id']}", json=update_payload
    )
    assert put_resp.status_code == 200

    # Export the source product.
    export_resp = await async_client.get(f"/api/v1/products/{created['id']}/export")
    assert export_resp.status_code == 200
    yaml_content = export_resp.text

    # Re-import the exported YAML.
    import_resp = await async_client.post(
        "/api/v1/products/import",
        content=yaml_content,
        headers={"Content-Type": "application/yaml"},
    )
    assert import_resp.status_code == 201
    imported = import_resp.json()

    imported_nodes_by_name = {n["name"]: n for n in imported["nodes"]}
    assert len(imported_nodes_by_name) == 2
    assert imported_nodes_by_name["Frontend"]["comment"] == "orig"
    assert imported_nodes_by_name["Backend"]["comment"] is None

    assert len(imported["edges"]) == 1
    edge = imported["edges"][0]
    assert edge["comment"] == "orig-edge"
    assert edge["from_node_id"] == imported_nodes_by_name["Frontend"]["id"]
    assert edge["to_node_id"] == imported_nodes_by_name["Backend"]["id"]


# ============================================================================
# GET /api/v1/products/{id}/export tests
# ============================================================================


@pytest.mark.asyncio
async def test_export_product_to_yaml(async_client, async_session, setup_object_type):
    """Test exporting a product to YAML."""
    # Create a product with nodes
    product = Product(name="Export Test Product", version="1.0.0")
    async_session.add(product)
    await async_session.commit()
    await async_session.refresh(product)

    node = Node(
        product_id=product.id,
        object_type_id="service",
        name="Export Service",
        description="A service to export",
    )
    async_session.add(node)
    await async_session.commit()

    # Export the product
    response = await async_client.get(f"/api/v1/products/{product.id}/export")
    assert response.status_code == 200
    # Verify it's YAML content
    assert "name: Export Test Product" in response.text
    assert "version: 1.0.0" in response.text


@pytest.mark.asyncio
async def test_export_product_not_found(async_client):
    """Test exporting a non-existent product."""
    response = await async_client.get(
        "/api/v1/products/00000000-0000-0000-0000-000000000000/export"
    )
    assert response.status_code == 404


# ============================================================================
# Node/Edge comment round-trip tests
# ============================================================================


@pytest.mark.asyncio
async def test_node_and_edge_comment_round_trip(async_client, setup_object_type):
    """Test that node and edge `comment` is persisted on every create/update wire point.

    Covers all six wire points in routes/products.py:
      1. POST create_product -> new node `comment`
      2. POST create_product -> new edge `comment`
      3. PUT update_product -> existing node `comment` (incl. clear-to-null)
      4. PUT update_product -> new node `comment`
      5. PUT update_product -> existing edge `comment`
      6. PUT update_product -> new edge `comment`
    """
    # POST: two nodes (one carries a comment, one does not) and one edge with a comment.
    create_payload = {
        "name": "Comment Round Trip",
        "version": "1.0.0",
        "nodes": [
            {
                "object_type_id": "service",
                "name": "Frontend",
                "description": "Frontend service",
                "comment": "node-note",
                "predicate_values": [],
            },
            {
                "object_type_id": "service",
                "name": "Backend",
                "description": "Backend service",
                "predicate_values": [],
            },
        ],
    }
    create_resp = await async_client.post("/api/v1/products", json=create_payload)
    assert create_resp.status_code == 201
    created = create_resp.json()
    assert len(created["nodes"]) == 2
    # Node order from DB is not guaranteed; map by name
    nodes_by_name = {n["name"]: n for n in created["nodes"]}
    assert nodes_by_name["Frontend"]["comment"] == "node-note"  # wire point 1
    assert nodes_by_name["Backend"]["comment"] is None

    product_id = created["id"]
    frontend_id = nodes_by_name["Frontend"]["id"]
    backend_id = nodes_by_name["Backend"]["id"]

    # Pin POST-create new-edge: a second product whose POST payload carries an edge.
    # Edges in POST need real node UUIDs, which only exist after the first product was created.
    post_edge_payload = {
        "name": "POST With Edge",
        "version": "1.0.0",
        "nodes": [
            {"object_type_id": "service", "name": "X", "predicate_values": []},
            {"object_type_id": "service", "name": "Y", "predicate_values": []},
        ],
        "edges": [
            {
                "from_node_id": frontend_id,
                "to_node_id": backend_id,
                "comment": "post-edge-note",
                "predicate_values": [],
            }
        ],
    }
    post_edge_resp = await async_client.post("/api/v1/products", json=post_edge_payload)
    assert post_edge_resp.status_code == 201
    post_edge_product = post_edge_resp.json()
    assert len(post_edge_product["edges"]) == 1
    assert post_edge_product["edges"][0]["comment"] == "post-edge-note"  # wire point 2

    # PUT: clear Frontend.comment to null, update Backend.comment, add new Sidecar
    # node, and add a new edge -- pinning wire points 3, 4, and 6 in one call.
    update_payload = {
        "name": "Comment Round Trip",
        "nodes": [
            {
                "id": frontend_id,
                "object_type_id": "service",
                "name": "Frontend",
                "description": "Frontend service",
                "comment": None,
                "predicate_values": [],
            },
            {
                "id": backend_id,
                "object_type_id": "service",
                "name": "Backend",
                "description": "Backend service",
                "comment": "backend-updated",
                "predicate_values": [],
            },
            {
                "object_type_id": "service",
                "name": "Sidecar",
                "description": "New node added in PUT",
                "comment": "sidecar-note",
                "predicate_values": [],
            },
        ],
        "edges": [
            {
                "from_node_id": frontend_id,
                "to_node_id": backend_id,
                "comment": "edge-note",
                "predicate_values": [],
            }
        ],
    }
    update_resp = await async_client.put(
        f"/api/v1/products/{product_id}", json=update_payload
    )
    assert update_resp.status_code == 200
    updated = update_resp.json()

    updated_nodes_by_name = {n["name"]: n for n in updated["nodes"]}
    assert updated_nodes_by_name["Frontend"]["comment"] is None  # wire point 3 (clear-to-null)
    assert updated_nodes_by_name["Backend"]["comment"] == "backend-updated"  # wire point 3

    # GET-after-PUT: the PUT response on this in-memory session does not surface
    # freshly-created child rows (new node, new edge); GET reads committed state.
    get_resp = await async_client.get(f"/api/v1/products/{product_id}")
    assert get_resp.status_code == 200
    fetched = get_resp.json()

    fetched_nodes_by_name = {n["name"]: n for n in fetched["nodes"]}
    assert fetched_nodes_by_name["Frontend"]["comment"] is None
    assert fetched_nodes_by_name["Backend"]["comment"] == "backend-updated"
    assert fetched_nodes_by_name["Sidecar"]["comment"] == "sidecar-note"  # wire point 4

    assert len(fetched["edges"]) == 1
    existing_edge_id = fetched["edges"][0]["id"]
    assert fetched["edges"][0]["comment"] == "edge-note"  # wire point 6 (PUT new-edge create)

    # Second PUT: update the existing edge's comment (pins existing-edge update).
    # Sidecar's UUID was generated server-side; fetch it and keep it stable.
    sidecar_id = fetched_nodes_by_name["Sidecar"]["id"]
    update_existing_edge_payload = {
        "name": "Comment Round Trip",
        "nodes": [
            {
                "id": frontend_id,
                "object_type_id": "service",
                "name": "Frontend",
                "predicate_values": [],
            },
            {
                "id": backend_id,
                "object_type_id": "service",
                "name": "Backend",
                "comment": "backend-updated",
                "predicate_values": [],
            },
            {
                "id": sidecar_id,
                "object_type_id": "service",
                "name": "Sidecar",
                "comment": "sidecar-note",
                "predicate_values": [],
            },
        ],
        "edges": [
            {
                "id": existing_edge_id,
                "from_node_id": frontend_id,
                "to_node_id": backend_id,
                "comment": "edge-updated",
                "predicate_values": [],
            }
        ],
    }
    update2_resp = await async_client.put(
        f"/api/v1/products/{product_id}", json=update_existing_edge_payload
    )
    assert update2_resp.status_code == 200

    # GET-after-PUT: PUT response on the same in-memory session may not surface
    # the updated edge; a follow-up GET reads from the committed DB state.
    final_resp = await async_client.get(f"/api/v1/products/{product_id}")
    assert final_resp.status_code == 200
    final = final_resp.json()
    assert len(final["edges"]) == 1
    assert final["edges"][0]["id"] == existing_edge_id
    assert final["edges"][0]["comment"] == "edge-updated"  # wire point 5
