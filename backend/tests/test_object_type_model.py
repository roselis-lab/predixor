# tests/test_object_type_model.py
"""Tests for ObjectType and NodePredicateDefinition models."""
import pytest
from app.models import ObjectType, NodePredicateDefinition


class TestObjectType:
    """Tests for ObjectType model."""

    def test_object_type_creation(self):
        """ObjectType should be created with id and description."""
        ot = ObjectType(id="agent", description="AI agent")
        assert ot.id == "agent"
        assert ot.description == "AI agent"

    def test_object_type_has_predicate_definitions(self):
        """ObjectType should own a collection of NodePredicateDefinitions."""
        ot = ObjectType(id="agent", description="AI agent")
        assert ot.node_predicate_definitions == []


class TestNodePredicateDefinition:
    """Tests for NodePredicateDefinition model."""

    def test_node_predicate_definition_belongs_to_object_type(self):
        """NodePredicateDefinition must belong to an ObjectType."""
        prop = NodePredicateDefinition(
            id="agent.has_role",
            object_type_id="agent",
            key="has_role",
            type="boolean",
            description="Whether the agent has an assigned role"
        )
        assert prop.id == "agent.has_role"
        assert prop.object_type_id == "agent"
        assert prop.key == "has_role"
        assert prop.type == "boolean"

    def test_node_predicate_definition_with_enum(self):
        """NodePredicateDefinition can have enum type with allowed values."""
        prop = NodePredicateDefinition(
            id="info_system.data_sensitivity",
            object_type_id="info_system",
            key="data_sensitivity",
            type="enum",
            allowed_values=["PUBLIC", "INTERNAL", "PII", "PCI"],
            description="Data sensitivity level"
        )
        assert prop.type == "enum"
        assert prop.allowed_values == ["PUBLIC", "INTERNAL", "PII", "PCI"]
