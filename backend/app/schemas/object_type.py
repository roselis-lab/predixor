# threat-model-api/app/schemas/object_type.py
"""
Pydantic schemas for object-centric metamodel.

ObjectType owns NodePredicateDefinition.
EdgeSchema owns EdgePredicateDefinition.
"""
from pydantic import BaseModel, ConfigDict, Field


# =============================================================================
# NodePredicateDefinition Schemas
# =============================================================================


class NodePredicateDefinitionBase(BaseModel):
    """Base schema for NodePredicateDefinition."""

    key: str = Field(..., description="Property key, unique within object type")
    title: str | None = Field(None, description="Human-readable title")
    description: str | None = Field(None, description="Property description")
    value_descriptions: dict[str, str] | None = Field(None, description="Descriptions for each enum value")
    examples: list[str] | None = Field(None, description="List of example strings")
    type: str = Field(..., description="Property type: boolean, enum, string")
    allowed_values: list[str] | None = Field(None, description="Allowed values for enum type")
    applicable_when: dict | None = Field(None, description="Condition under which this predicate is relevant")


class NodePredicateDefinitionCreate(NodePredicateDefinitionBase):
    """Schema for creating a NodePredicateDefinition."""

    pass


class NodePredicateDefinitionUpdate(BaseModel):
    """Schema for updating a NodePredicateDefinition."""

    key: str | None = None
    title: str | None = None
    description: str | None = None
    value_descriptions: dict[str, str] | None = None
    examples: list[str] | None = None
    type: str | None = None
    allowed_values: list[str] | None = None
    applicable_when: dict | None = None


class NodePredicateDefinition(NodePredicateDefinitionBase):
    """Full NodePredicateDefinition schema."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    object_type_id: str


# =============================================================================
# ObjectType Schemas
# =============================================================================


class ObjectTypeBase(BaseModel):
    """Base schema for ObjectType."""

    id: str = Field(..., description="Object type identifier")
    description: str | None = Field(None, description="Object type description")
    # Display metadata — kept on the entity so new types added at runtime carry
    # everything the UI needs without code changes.
    display_name: str | None = Field(None, description="Short label shown in UI lists")
    icon: str | None = Field(None, description="Icon token resolved by frontend registry")
    color: str | None = Field(None, description="Optional accent colour token or hex")


class ObjectTypeCreate(ObjectTypeBase):
    """Schema for creating an ObjectType with property definitions."""

    node_predicate_definitions: list[NodePredicateDefinitionCreate] = []


class ObjectTypeUpdate(BaseModel):
    """Schema for updating an ObjectType."""

    description: str | None = None
    display_name: str | None = None
    icon: str | None = None
    color: str | None = None
    node_predicate_definitions: list[NodePredicateDefinitionCreate] | None = None


class ObjectType(ObjectTypeBase):
    """Full ObjectType schema with property definitions."""

    model_config = ConfigDict(from_attributes=True)

    node_predicate_definitions: list[NodePredicateDefinition] = []


class ObjectTypeBrief(ObjectTypeBase):
    """Brief ObjectType schema without property definitions."""

    model_config = ConfigDict(from_attributes=True)

    pass


# =============================================================================
# EdgePredicateDefinition Schemas
# =============================================================================


class EdgePredicateDefinitionBase(BaseModel):
    """Base schema for EdgePredicateDefinition."""

    key: str = Field(..., description="Property key, unique within edge schema")
    title: str | None = Field(None, description="Human-readable title")
    description: str | None = Field(None, description="Property description")
    value_descriptions: dict[str, str] | None = Field(None, description="Descriptions for each enum value")
    examples: list[str] | None = Field(None, description="List of example strings")
    type: str = Field(..., description="Property type: boolean, enum, string, json")
    allowed_values: list[str] | None = Field(None, description="Allowed values for enum type")
    applicable_when: dict | None = Field(None, description="Condition under which this predicate is relevant")


class EdgePredicateDefinitionCreate(EdgePredicateDefinitionBase):
    """Schema for creating an EdgePredicateDefinition."""

    pass


class EdgePredicateDefinitionUpdate(BaseModel):
    """Schema for updating an EdgePredicateDefinition."""

    key: str | None = None
    title: str | None = None
    description: str | None = None
    value_descriptions: dict[str, str] | None = None
    examples: list[str] | None = None
    type: str | None = None
    allowed_values: list[str] | None = None
    applicable_when: dict | None = None


class EdgePredicateDefinition(EdgePredicateDefinitionBase):
    """Full EdgePredicateDefinition schema."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    edge_schema_id: str


# =============================================================================
# EdgeSchema Schemas
# =============================================================================


class EdgeSchemaBase(BaseModel):
    """Base schema for EdgeSchema."""

    from_object_type_id: str = Field(..., description="Source object type")
    to_object_type_id: str = Field(..., description="Target object type")
    description: str | None = Field(None, description="Edge schema description")


class EdgeSchemaCreate(EdgeSchemaBase):
    """Schema for creating an EdgeSchema with property definitions."""

    edge_predicate_definitions: list[EdgePredicateDefinitionCreate] = []


class EdgeSchemaUpdate(BaseModel):
    """Schema for updating an EdgeSchema."""

    description: str | None = None
    edge_predicate_definitions: list[EdgePredicateDefinitionCreate] | None = None


class EdgeSchema(EdgeSchemaBase):
    """Full EdgeSchema schema with property definitions."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    edge_predicate_definitions: list[EdgePredicateDefinition] = []


class EdgeSchemaBrief(EdgeSchemaBase):
    """Brief EdgeSchema schema without property definitions."""

    model_config = ConfigDict(from_attributes=True)

    id: str
