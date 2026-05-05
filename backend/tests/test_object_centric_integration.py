# tests/test_object_centric_integration.py
"""
Integration tests for object-centric backend model.

Tests the complete flow:
1. Import library with object types and edge schemas
2. Export library
3. Analyze a product graph
"""
import pytest
import yaml
from sqlalchemy import create_engine, select, text
from sqlalchemy.orm import Session, sessionmaker

from app.database import Base
from app.models import (
    ObjectType,
    NodePredicateDefinition,
    EdgeSchema,
    EdgePredicateDefinition,
    Threat,
    ThreatCase,
    Control,
)
from app.services.export_service import ExportService
from app.services.import_service import ImportService


# Use in-memory SQLite for testing
TEST_DATABASE_URL = "sqlite:///:memory:"


@pytest.fixture
def db_engine():
    """Create sync engine for tests."""
    engine = create_engine(TEST_DATABASE_URL, echo=False)
    Base.metadata.create_all(engine)
    yield engine
    Base.metadata.drop_all(engine)
    engine.dispose()


@pytest.fixture
def session(db_engine):
    """Create sync session for tests."""
    SessionMaker = sessionmaker(bind=db_engine)
    session = SessionMaker()
    yield session
    session.close()


# Sample library with object-centric model
SAMPLE_LIBRARY = """
object_types:
  - id: agent
    description: AI Agent component
    predicates:
      - key: user_input_channels
        type: enum
        allowed_values: [NONE, DIRECT, INDIRECT, BOTH]
        description: Channels through which the agent receives user input
      - key: has_role
        type: boolean
        description: Whether the agent has an assigned role

  - id: info_system
    description: Information System or data store
    predicates:
      - key: data_sensitivity
        type: enum
        allowed_values: [PUBLIC, INTERNAL, PII, PCI]
        description: Data sensitivity classification

  - id: tool
    description: External tool or API
    predicates:
      - key: executes_code
        type: boolean
        description: Whether the tool can execute code

edge_schemas:
  - from: agent
    to: info_system
    description: Agent connection to information system
    predicates:
      - key: auth_mode
        type: enum
        allowed_values: [NONE, API_KEY, OAUTH, MUTUAL_TLS]
        description: Authentication mode
      - key: encrypted
        type: boolean
        description: Whether the connection is encrypted

  - from: agent
    to: tool
    description: Agent uses external tool
    predicates:
      - key: access_selector
        type: json
        description: Access selector configuration

threats:
  - threat_id: DATA_EXFILTRATION
    title: Data Exfiltration
    description: Unauthorized data extraction from information systems
    cases:
      - case_id: DATA_EXFILTRATION_UNAUTH_ACCESS
        description: Unauthenticated access to sensitive data
        target:
          kind: edge
          from_node_types: [agent]
          to_node_types: [info_system]
        applicability:
          all_of:
            - from.user_input_channels != NONE
            - to.data_sensitivity == PII
            - edge.auth_mode == NONE
        required_controls:
          - control_id: AUTH_MANDATORY
            rationale: "Unauthenticated connections allow unauthorized data access"
          - control_id: ENCRYPTION_AT_REST
            rationale: "Encrypted data remains protected even if accessed"

controls:
  - control_id: AUTH_MANDATORY
    title: Mandatory Authentication
    control_type: PREVENTIVE_HARD
    requirement_level: MANDATORY
    description: All connections must use authentication
  - control_id: ENCRYPTION_AT_REST
    title: Encryption at Rest
    control_type: PREVENTIVE_HARD
    requirement_level: MANDATORY
    description: All sensitive data must be encrypted at rest
"""


@pytest.fixture
def setup_session(session):
    """Set up test data - clears tables before test."""
    session.execute(text("DELETE FROM threat_cases"))
    session.execute(text("DELETE FROM threats"))
    session.execute(text("DELETE FROM controls"))
    session.execute(text("DELETE FROM edge_predicate_definitions"))
    session.execute(text("DELETE FROM edge_schemas"))
    session.execute(text("DELETE FROM node_predicate_definitions"))
    session.execute(text("DELETE FROM object_types"))
    session.commit()


class TestObjectCentricImport:
    """Tests for importing object-centric library."""

    def test_import_object_types(self, session, setup_session):
        """Import object types with property definitions."""
        service = ImportService(session)
        stats = service.import_yaml(SAMPLE_LIBRARY, merge=False)

        assert stats["object_types"] >= 2, "Should import at least 2 object types"

        # Verify ObjectType was created
        result = session.execute(
            select(ObjectType).where(ObjectType.id == "agent")
        )
        agent_type = result.scalar_one_or_none()
        assert agent_type is not None
        assert agent_type.description == "AI Agent component"

    def test_import_node_predicate_definitions(self, session, setup_session):
        """Import node property definitions."""
        service = ImportService(session)
        service.import_yaml(SAMPLE_LIBRARY, merge=False)

        # Verify property definitions were created
        result = session.execute(
            select(NodePredicateDefinition).where(
                NodePredicateDefinition.object_type_id == "agent"
            )
        )
        props = result.scalars().all()

        prop_keys = {p.key for p in props}
        assert "user_input_channels" in prop_keys
        assert "has_role" in prop_keys

    def test_import_edge_schemas(self, session, setup_session):
        """Import edge schemas with property definitions."""
        service = ImportService(session)
        service.import_yaml(SAMPLE_LIBRARY, merge=False)

        # Verify EdgeSchema was created
        result = session.execute(
            select(EdgeSchema).where(EdgeSchema.from_object_type_id == "agent")
        )
        schemas = result.scalars().all()

        schema_ids = {s.id for s in schemas}
        assert "agent-to-info_system" in schema_ids or any("agent" in s.id for s in schemas)

    def test_import_edge_predicate_definitions(self, session, setup_session):
        """Import edge property definitions."""
        service = ImportService(session)
        service.import_yaml(SAMPLE_LIBRARY, merge=False)

        # Verify edge property definitions were created
        result = session.execute(select(EdgePredicateDefinition))
        props = result.scalars().all()

        # Check that auth_mode and encrypted were imported
        prop_keys = {p.key for p in props}
        assert "auth_mode" in prop_keys or "encrypted" in prop_keys


class TestObjectCentricExport:
    """Tests for exporting object-centric library."""

    def test_export_object_types(self, session, setup_session):
        """Export object types with property definitions."""
        # Import first
        import_service = ImportService(session)
        import_service.import_yaml(SAMPLE_LIBRARY, merge=False)

        # Export
        export_service = ExportService(session)
        yaml_content = export_service.export_yaml()
        data = yaml.safe_load(yaml_content)

        assert "object_types" in data
        assert len(data["object_types"]) >= 2

        # Verify predicate definitions are included
        agent_type = next((ot for ot in data["object_types"] if ot["id"] == "agent"), None)
        assert agent_type is not None
        assert "predicates" in agent_type

    def test_export_edge_schemas(self, session, setup_session):
        """Export edge schemas with property definitions."""
        # Import first
        import_service = ImportService(session)
        import_service.import_yaml(SAMPLE_LIBRARY, merge=False)

        # Export
        export_service = ExportService(session)
        yaml_content = export_service.export_yaml()
        data = yaml.safe_load(yaml_content)

        assert "edge_schemas" in data
        assert len(data["edge_schemas"]) >= 1


class TestRoundTrip:
    """Tests for round-trip import/export."""

    def test_roundtrip_preserves_object_types(self, session, setup_session):
        """Round-trip preserves object types."""
        # Import
        import_service = ImportService(session)
        import_service.import_yaml(SAMPLE_LIBRARY, merge=False)

        # Export
        export_service = ExportService(session)
        yaml_content = export_service.export_yaml()

        # Re-import to a clean session
        session.execute(text("DELETE FROM edge_predicate_definitions"))
        session.execute(text("DELETE FROM edge_schemas"))
        session.execute(text("DELETE FROM node_predicate_definitions"))
        session.execute(text("DELETE FROM object_types"))
        session.commit()

        import_service2 = ImportService(session)
        stats = import_service2.import_yaml(yaml_content, merge=False)

        assert stats["object_types"] >= 2

        # Verify data integrity
        result = session.execute(select(ObjectType))
        object_types = result.scalars().all()
        assert len(object_types) >= 2


class TestContextResolution:
    """Tests for context-based property resolution in analysis."""

    def test_resolve_context_predicate_from_node(self):
        """Resolve property from node context."""
        from app.services.analysis_service import resolve_context_predicate

        self_obj = {
            "object_type_id": "agent",
            "predicate_values": {"user_input_channels": "DIRECT", "has_role": False},
        }

        result = resolve_context_predicate("self", "user_input_channels", self_obj, {}, {}, {})
        assert result == "DIRECT"

        result = resolve_context_predicate("self", "has_role", self_obj, {}, {}, {})
        assert result is False

    def test_resolve_context_predicate_from_edge(self):
        """Resolve property from edge context."""
        from app.services.analysis_service import resolve_context_predicate

        edge_obj = {
            "predicate_values": {"auth_mode": "NONE", "encrypted": False},
        }

        result = resolve_context_predicate("edge", "auth_mode", {}, edge_obj, {}, {})
        assert result == "NONE"

    def test_resolve_context_predicate_to_node(self):
        """Resolve property from to node context."""
        from app.services.analysis_service import resolve_context_predicate

        to_obj = {
            "object_type_id": "info_system",
            "predicate_values": {"data_sensitivity": "PII"},
        }

        result = resolve_context_predicate("to", "data_sensitivity", {}, {}, to_obj, {})
        assert result == "PII"

    def test_resolve_context_predicate_from_node_for_edge(self):
        """Resolve property from from node context."""
        from app.services.analysis_service import resolve_context_predicate

        from_obj = {
            "object_type_id": "agent",
            "predicate_values": {"user_input_channels": "DIRECT"},
        }

        result = resolve_context_predicate("from", "user_input_channels", {}, {}, {}, from_obj)
        assert result == "DIRECT"
