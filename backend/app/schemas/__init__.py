# threat-model-api/app/schemas/__init__.py
from app.schemas.common import ORMModel
from app.schemas.object_type import (
    # ObjectType
    ObjectType,
    ObjectTypeCreate,
    ObjectTypeUpdate,
    ObjectTypeBrief,
    NodePredicateDefinition,
    NodePredicateDefinitionCreate,
    NodePredicateDefinitionUpdate,
    # EdgeSchema
    EdgeSchema,
    EdgeSchemaCreate,
    EdgeSchemaUpdate,
    EdgeSchemaBrief,
    EdgePredicateDefinition,
    EdgePredicateDefinitionCreate,
    EdgePredicateDefinitionUpdate,
)
from app.schemas.threat import (
    Threat,
    ThreatCreate,
    ThreatUpdate,
    ThreatCase,
    ThreatCaseCreate,
    ThreatCaseUpdate,
    ThreatSummary,
)
from app.schemas.control import (
    Control,
    ControlCreate,
    ControlUpdate,
)
from app.schemas.product import (
    Product,
    ProductCreate,
    ProductUpdate,
    ProductSummary,
    Node,
    NodeCreate,
    Edge,
    EdgeCreate,
)
from app.schemas.assessment import (
    Assessment,
    AssessmentCreate,
    AssessmentUpdate,
    AssessmentSummary,
)
from app.schemas.control_implementation import (
    ControlImplementation,
    ControlImplementationCreate,
    ControlImplementationUpdate,
)

__all__ = [
    "ORMModel",
    # ObjectType
    "ObjectType",
    "ObjectTypeCreate",
    "ObjectTypeUpdate",
    "ObjectTypeBrief",
    "NodePredicateDefinition",
    "NodePredicateDefinitionCreate",
    "NodePredicateDefinitionUpdate",
    # EdgeSchema
    "EdgeSchema",
    "EdgeSchemaCreate",
    "EdgeSchemaUpdate",
    "EdgeSchemaBrief",
    "EdgePredicateDefinition",
    "EdgePredicateDefinitionCreate",
    "EdgePredicateDefinitionUpdate",
    # Threat
    "Threat",
    "ThreatCreate",
    "ThreatUpdate",
    "ThreatCase",
    "ThreatCaseCreate",
    "ThreatCaseUpdate",
    "ThreatSummary",
    # Control
    "Control",
    "ControlCreate",
    "ControlUpdate",
    # Product
    "Product",
    "ProductCreate",
    "ProductUpdate",
    "ProductSummary",
    "Node",
    "NodeCreate",
    "Edge",
    "EdgeCreate",
    # Assessment
    "Assessment",
    "AssessmentCreate",
    "AssessmentUpdate",
    "AssessmentSummary",
    # ControlImplementation
    "ControlImplementation",
    "ControlImplementationCreate",
    "ControlImplementationUpdate",
]
