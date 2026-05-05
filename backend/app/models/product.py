# threat-model-api/app/models/product.py
"""
Product graph models - instance layer for threat assessment.

Nodes are typed by ObjectType.
Edges are typed by EdgeSchema (derived from endpoint types).
Predicate values reference predicate definitions.
"""
from datetime import datetime
from typing import TYPE_CHECKING
from uuid import UUID, uuid4
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy import String, Text, ForeignKey, DateTime, JSON
from sqlalchemy.dialects.postgresql import UUID as PG_UUID

from app.database import Base

if TYPE_CHECKING:
    from app.models.assessment import Assessment
    from app.models.object_type import NodePredicateDefinition, EdgePredicateDefinition


class Product(Base):
    """Product/system being analyzed."""

    __tablename__ = "products"

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    name: Mapped[str] = mapped_column(String(255))
    version: Mapped[str | None] = mapped_column(String(50), nullable=True)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    comment: Mapped[str | None] = mapped_column(Text, nullable=True)
    repository_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    contact: Mapped[str | None] = mapped_column(String(255), nullable=True)
    assessor: Mapped[str | None] = mapped_column(String(255), nullable=True)
    assessed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    nodes: Mapped[list["Node"]] = relationship(back_populates="product", cascade="all, delete-orphan")
    edges: Mapped[list["Edge"]] = relationship(back_populates="product", cascade="all, delete-orphan")
    assessments: Mapped[list["Assessment"]] = relationship(back_populates="product", cascade="all, delete-orphan")


class Node(Base):
    """Node in the product architecture graph.

    Typed by ObjectType (via object_type_id).
    Predicate values validated against NodePredicateDefinition for this ObjectType.
    """

    __tablename__ = "nodes"

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    product_id: Mapped[UUID] = mapped_column(ForeignKey("products.id"))
    object_type_id: Mapped[str] = mapped_column(ForeignKey("object_types.id"))
    name: Mapped[str] = mapped_column(String(255))
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    comment: Mapped[str | None] = mapped_column(Text, nullable=True)

    product: Mapped["Product"] = relationship(back_populates="nodes")
    predicate_values: Mapped[list["NodePredicateValue"]] = relationship(
        back_populates="node", cascade="all, delete-orphan"
    )


class Edge(Base):
    """Edge in the product architecture graph.

    Typed by EdgeSchema (via edge_schema_id), derived from endpoint types.
    Predicate values validated against EdgePredicateDefinition for this EdgeSchema.
    """

    __tablename__ = "edges"

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    product_id: Mapped[UUID] = mapped_column(ForeignKey("products.id"))
    from_node_id: Mapped[UUID] = mapped_column(ForeignKey("nodes.id"))
    to_node_id: Mapped[UUID] = mapped_column(ForeignKey("nodes.id"))
    edge_schema_id: Mapped[str | None] = mapped_column(
        ForeignKey("edge_schemas.id"), nullable=True
    )  # New: derived from endpoint types
    name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    comment: Mapped[str | None] = mapped_column(Text, nullable=True)

    product: Mapped["Product"] = relationship(back_populates="edges")
    predicate_values: Mapped[list["EdgePredicateValue"]] = relationship(
        back_populates="edge", cascade="all, delete-orphan"
    )


# =============================================================================
# Predicate Value Models (Object-Centric)
# =============================================================================


class NodePredicateValue(Base):
    """Predicate value for a specific node.

    References NodePredicateDefinition.
    Validates that predicate is defined for node's ObjectType.
    """

    __tablename__ = "node_predicate_values"

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    node_id: Mapped[UUID] = mapped_column(ForeignKey("nodes.id"))
    predicate_definition_id: Mapped[str] = mapped_column(
        ForeignKey("node_predicate_definitions.id")
    )
    value: Mapped[bool | str | None] = mapped_column(JSON, nullable=True)
    source: Mapped[str | None] = mapped_column(Text, nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    node: Mapped["Node"] = relationship(back_populates="predicate_values")
    predicate_definition: Mapped["NodePredicateDefinition"] = relationship()

    @property
    def predicate_key(self) -> str:
        return self.predicate_definition.key if self.predicate_definition else ""


class EdgePredicateValue(Base):
    """Predicate value for a specific edge.

    References EdgePredicateDefinition.
    Validates that predicate is defined for edge's EdgeSchema.
    """

    __tablename__ = "edge_predicate_values"

    id: Mapped[UUID] = mapped_column(PG_UUID(as_uuid=True), primary_key=True, default=uuid4)
    edge_id: Mapped[UUID] = mapped_column(ForeignKey("edges.id"))
    predicate_definition_id: Mapped[str] = mapped_column(
        ForeignKey("edge_predicate_definitions.id")
    )
    value: Mapped[bool | str | None] = mapped_column(JSON, nullable=True)
    source: Mapped[str | None] = mapped_column(Text, nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    edge: Mapped["Edge"] = relationship(back_populates="predicate_values")
    predicate_definition: Mapped["EdgePredicateDefinition"] = relationship()

    @property
    def predicate_key(self) -> str:
        return self.predicate_definition.key if self.predicate_definition else ""
