# threat-model-api/app/models/object_type.py
"""
Object-centric metamodel entities.

ObjectType owns NodePredicateDefinition.
EdgeSchema owns EdgePredicateDefinition.
"""
from typing import TYPE_CHECKING
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy import String, Text, JSON, ForeignKey

from app.database import Base

if TYPE_CHECKING:
    pass


class ObjectType(Base):
    """Defines node types in the architecture."""

    __tablename__ = "object_types"

    id: Mapped[str] = mapped_column(String(50), primary_key=True)
    description: Mapped[str | None] = mapped_column(Text)
    # Short canonical label for UI lists (e.g. "Agent", "MCP Server").
    # Frontend prefers this over the long `description` for chips/headers.
    display_name: Mapped[str | None] = mapped_column(String(100))
    # Icon token resolved by frontend's icon registry to a Lucide component
    # (e.g. "bot", "server", "wrench"). Storage is decoupled from rendering.
    icon: Mapped[str | None] = mapped_column(String(50))
    # Optional accent colour token or hex string; frontend may ignore it.
    color: Mapped[str | None] = mapped_column(String(20))

    node_predicate_definitions: Mapped[list["NodePredicateDefinition"]] = relationship(
        back_populates="object_type", cascade="all, delete-orphan"
    )


class NodePredicateDefinition(Base):
    """Defines a predicate that belongs to a specific ObjectType."""

    __tablename__ = "node_predicate_definitions"

    id: Mapped[str] = mapped_column(String(100), primary_key=True)
    object_type_id: Mapped[str] = mapped_column(ForeignKey("object_types.id"))
    key: Mapped[str] = mapped_column(String(100))

    # Canonical fields
    title: Mapped[str | None] = mapped_column(String(200), nullable=True)
    description: Mapped[str | None] = mapped_column(Text)
    value_descriptions: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    examples: Mapped[list | None] = mapped_column(JSON, nullable=True)

    # Non-localized fields
    type: Mapped[str] = mapped_column(String(20))  # "boolean" | "enum" | "string"
    allowed_values: Mapped[list[str] | None] = mapped_column(JSON, nullable=True)
    applicable_when: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    object_type: Mapped["ObjectType"] = relationship(back_populates="node_predicate_definitions")


class EdgeSchema(Base):
    """Defines an allowed interaction pattern between two object types."""

    __tablename__ = "edge_schemas"

    id: Mapped[str] = mapped_column(String(100), primary_key=True)
    from_object_type_id: Mapped[str] = mapped_column(ForeignKey("object_types.id"))
    to_object_type_id: Mapped[str] = mapped_column(ForeignKey("object_types.id"))
    description: Mapped[str | None] = mapped_column(Text)

    edge_predicate_definitions: Mapped[list["EdgePredicateDefinition"]] = relationship(
        back_populates="edge_schema", cascade="all, delete-orphan"
    )


class EdgePredicateDefinition(Base):
    """Defines a predicate that belongs to an EdgeSchema."""

    __tablename__ = "edge_predicate_definitions"

    id: Mapped[str] = mapped_column(String(100), primary_key=True)
    edge_schema_id: Mapped[str] = mapped_column(ForeignKey("edge_schemas.id"))
    key: Mapped[str] = mapped_column(String(100))

    # Canonical fields
    title: Mapped[str | None] = mapped_column(String(200), nullable=True)
    description: Mapped[str | None] = mapped_column(Text)
    value_descriptions: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    examples: Mapped[list | None] = mapped_column(JSON, nullable=True)

    # Non-localized fields
    type: Mapped[str] = mapped_column(String(20))  # "boolean" | "enum" | "string" | "json"
    allowed_values: Mapped[list[str] | None] = mapped_column(JSON, nullable=True)
    applicable_when: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    edge_schema: Mapped["EdgeSchema"] = relationship(back_populates="edge_predicate_definitions")
