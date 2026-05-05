# threat-model-api/app/schemas/product.py
from datetime import datetime
from uuid import UUID
from pydantic import BaseModel, ConfigDict, Field

from app.schemas.common import ORMModel


class AccessSelectorSchema(BaseModel):
    """Access selector for edge filtering."""
    selects_from: str
    mode: str = "all"  # "all" | "by_tags" | "by_list"
    allowed_tags: list[str] | None = None
    allowed_ids: list[str] | None = None


class PredicateValueBase(BaseModel):
    """Base schema for predicate values."""
    predicate_key: str
    value: bool | str | None = None
    source: str | None = None


class NodePredicateValue(PredicateValueBase):
    """Predicate value for a node."""
    model_config = ConfigDict(from_attributes=True)

    node_id: UUID
    updated_at: datetime | None = None


class EdgePredicateValue(PredicateValueBase):
    """Predicate value for an edge."""
    model_config = ConfigDict(from_attributes=True)

    edge_id: UUID
    updated_at: datetime | None = None


class NodeBase(BaseModel):
    object_type_id: str
    name: str
    description: str | None = None
    comment: str | None = None


class NodeCreate(NodeBase):
    predicate_values: list[PredicateValueBase] = []


class Node(NodeBase):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    product_id: UUID
    predicate_values: list[NodePredicateValue] = []


class EdgeBase(BaseModel):
    from_node_id: UUID
    to_node_id: UUID
    edge_schema_id: str | None = None
    name: str | None = None
    description: str | None = None
    comment: str | None = None
    access_selector: AccessSelectorSchema | None = None


class EdgeCreate(EdgeBase):
    predicate_values: list[PredicateValueBase] = []


class Edge(EdgeBase):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    product_id: UUID
    predicate_values: list[EdgePredicateValue] = []


class ProductBase(BaseModel):
    name: str
    version: str | None = None
    description: str | None = None
    comment: str | None = None
    repository_url: str | None = None
    contact: str | None = None
    assessor: str | None = None
    assessed_at: datetime | None = None


class ProductCreate(ProductBase):
    nodes: list[NodeCreate] = []
    edges: list[EdgeCreate] = []


class NodeUpdate(BaseModel):
    """Schema for updating a node within product update."""
    id: str | None = None  # If provided, update existing; otherwise create new
    object_type_id: str
    name: str
    description: str | None = None
    comment: str | None = None
    predicate_values: list[PredicateValueBase] = []


class EdgeUpdate(BaseModel):
    """Schema for updating an edge within product update."""
    id: str | None = None  # If provided, update existing; otherwise create new
    from_node_id: str
    to_node_id: str
    edge_schema_id: str | None = None
    access_selector: AccessSelectorSchema | None = None
    comment: str | None = None
    predicate_values: list[PredicateValueBase] = []


class ProductUpdate(BaseModel):
    name: str | None = None
    version: str | None = None
    description: str | None = None
    comment: str | None = None
    repository_url: str | None = None
    contact: str | None = None
    assessor: str | None = None
    assessed_at: datetime | None = None
    nodes: list[NodeUpdate] | None = None
    edges: list[EdgeUpdate] | None = None


class Product(ProductBase):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    created_at: datetime
    updated_at: datetime
    nodes: list[Node] = []
    edges: list[Edge] = []


class ProductSummary(BaseModel):
    """Brief product info for list views."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    version: str | None = None
    assessor: str | None = None
    created_at: datetime
