# tests/test_analysis_context_resolution.py
"""Tests for context-based predicate resolution in analysis service."""
import pytest
from app.services.analysis_service import (
    resolve_context_predicate,
    build_context_objects,
    evaluate_applicability_condition,
)


class TestResolveContextPredicate:
    """Tests for resolve_context_predicate function."""

    def test_resolve_self_predicate_from_node(self):
        """Resolve predicate from self context for a node."""
        self_obj = {"object_type_id": "agent", "predicate_values": {"has_role": True}}

        result = resolve_context_predicate("self", "has_role", self_obj, {}, {}, {})
        assert result is True

    def test_resolve_to_predicate_from_edge_context(self):
        """Resolve predicate from to context for an edge."""
        to_obj = {"object_type_id": "info_system", "predicate_values": {"data_sensitivity": "PII"}}

        result = resolve_context_predicate("to", "data_sensitivity", {}, {}, to_obj, {})
        assert result == "PII"

    def test_resolve_from_predicate_from_edge_context(self):
        """Resolve predicate from from context for an edge."""
        from_obj = {"object_type_id": "agent", "predicate_values": {"user_input_channels": "DIRECT"}}

        result = resolve_context_predicate("from", "user_input_channels", {}, {}, {}, from_obj)
        assert result == "DIRECT"

    def test_resolve_edge_predicate(self):
        """Resolve predicate from edge context."""
        edge_obj = {"predicate_values": {"auth_mode": "NONE"}}

        result = resolve_context_predicate("edge", "auth_mode", {}, edge_obj, {}, {})
        assert result == "NONE"

    def test_resolve_missing_predicate_returns_none(self):
        """Missing predicate returns None."""
        self_obj = {"object_type_id": "agent", "predicate_values": {}}

        result = resolve_context_predicate("self", "nonexistent", self_obj, {}, {}, {})
        assert result is None

    def test_resolve_missing_context_returns_none(self):
        """Missing context object returns None."""
        result = resolve_context_predicate("to", "data_sensitivity", {}, {}, {}, {})
        assert result is None


class TestBuildContextObjects:
    """Tests for build_context_objects function."""

    def test_build_context_for_node_target(self):
        """Build context objects for node target."""
        node = {
            "node_id": "agent-1",
            "object_type_id": "agent",
            "predicate_values": {"has_role": True},
        }

        context = build_context_objects(target_kind="node", self_obj=node)

        assert context["self"] == node
        assert context["from"] == {}
        assert context["to"] == {}
        assert context["edge"] == {}

    def test_build_context_for_edge_target(self):
        """Build context objects for edge target."""
        edge = {
            "edge_id": "edge-1",
            "predicate_values": {"auth_mode": "NONE"},
        }
        from_node = {
            "node_id": "agent-1",
            "object_type_id": "agent",
            "predicate_values": {"user_input_channels": "DIRECT"},
        }
        to_node = {
            "node_id": "info-1",
            "object_type_id": "info_system",
            "predicate_values": {"data_sensitivity": "PII"},
        }

        context = build_context_objects(
            target_kind="edge",
            self_obj=edge,
            edge_obj=edge,
            to_obj=to_node,
            from_obj=from_node,
        )

        assert context["self"] == edge
        assert context["edge"] == edge
        assert context["to"] == to_node
        assert context["from"] == from_node


class TestApplicabilityWithContextResolution:
    """Tests for applicability evaluation with context resolution."""

    def test_evaluate_with_context_prefixed_properties(self):
        """Evaluate applicability with context-prefixed property references."""
        context_objects = {
            "self": {"predicate_values": {"auth_mode": "NONE"}},
            "from": {"predicate_values": {"user_input_channels": "DIRECT"}},
            "to": {"predicate_values": {"data_sensitivity": "PII"}},
            "edge": {"predicate_values": {"auth_mode": "NONE"}},
        }

        # Build predicate values dict with prefixed keys
        predicate_values = {
            "auth_mode": "NONE",
            "from.user_input_channels": "DIRECT",
            "to.data_sensitivity": "PII",
        }

        condition = {
            "all_of": [
                {"eq": {"key": "from.user_input_channels", "value": "DIRECT"}},
                {"eq": {"key": "to.data_sensitivity", "value": "PII"}},
            ]
        }

        is_applicable, reason = evaluate_applicability_condition(condition, predicate_values)
        assert is_applicable is True
