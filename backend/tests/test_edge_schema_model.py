# tests/test_edge_schema_model.py
"""Tests for EdgeSchema and EdgePredicateDefinition models."""
import pytest
from app.models import EdgeSchema, EdgePredicateDefinition


class TestEdgeSchema:
    """Tests for EdgeSchema model."""

    def test_edge_schema_has_from_and_to_types(self):
        """EdgeSchema defines an allowed interaction between two object types."""
        schema = EdgeSchema(
            id="agent-to-mcp-server",
            from_object_type_id="agent",
            to_object_type_id="mcp_server"
        )
        assert schema.id == "agent-to-mcp-server"
        assert schema.from_object_type_id == "agent"
        assert schema.to_object_type_id == "mcp_server"

    def test_edge_schema_owns_predicate_definitions(self):
        """EdgeSchema should own a collection of EdgePredicateDefinitions."""
        schema = EdgeSchema(
            id="agent-to-mcp-server",
            from_object_type_id="agent",
            to_object_type_id="mcp_server"
        )
        assert schema.edge_predicate_definitions == []

    def test_edge_schema_with_description(self):
        """EdgeSchema can have a description."""
        schema = EdgeSchema(
            id="agent-to-info-system",
            from_object_type_id="agent",
            to_object_type_id="info_system",
            description="Connection from agent to information system"
        )
        assert schema.description == "Connection from agent to information system"


class TestEdgePredicateDefinition:
    """Tests for EdgePredicateDefinition model."""

    def test_edge_predicate_definition_belongs_to_edge_schema(self):
        """EdgePredicateDefinition must belong to an EdgeSchema."""
        prop = EdgePredicateDefinition(
            id="agent-to-mcp-server.access_selector",
            edge_schema_id="agent-to-mcp-server",
            key="access_selector",
            type="json",
            description="Access selector configuration"
        )
        assert prop.key == "access_selector"
        assert prop.edge_schema_id == "agent-to-mcp-server"
        assert prop.type == "json"

    def test_edge_predicate_definition_with_enum(self):
        """EdgePredicateDefinition can have enum type with allowed values."""
        prop = EdgePredicateDefinition(
            id="agent-to-info-system.auth_mode",
            edge_schema_id="agent-to-info-system",
            key="auth_mode",
            type="enum",
            allowed_values=["NONE", "API_KEY", "OAUTH"],
            description="Authentication mode for the connection"
        )
        assert prop.type == "enum"
        assert prop.allowed_values == ["NONE", "API_KEY", "OAUTH"]

    def test_edge_predicate_definition_boolean(self):
        """EdgePredicateDefinition can be boolean type."""
        prop = EdgePredicateDefinition(
            id="tool-to-info-system.encrypted",
            edge_schema_id="tool-to-info-system",
            key="encrypted",
            type="boolean",
            description="Whether the connection is encrypted"
        )
        assert prop.type == "boolean"
