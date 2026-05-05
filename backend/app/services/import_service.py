# threat-model-api/app/services/import_service.py
"""
Service for importing threat library from YAML.

Uses object-centric model (ObjectType, EdgeSchema with PredicateDefinitions).
"""
import yaml
from sqlalchemy.orm import Session

from app.models import (
    Threat,
    ThreatCase,
    Control,
    ObjectType,
    NodePredicateDefinition,
    EdgeSchema,
    EdgePredicateDefinition,
)


class ImportService:
    """Service for importing threat library from YAML."""

    def __init__(self, session: Session):
        self.session = session

    def import_yaml(self, yaml_content: str, merge: bool = False) -> dict:
        """Import threat library from YAML content.

        Args:
            yaml_content: YAML string containing threat library data
            merge: If True, add to existing data. If False, replace existing data.

        Returns:
            Dictionary with counts of imported entities by type
        """
        try:
            data = yaml.safe_load(yaml_content)
        except yaml.YAMLError as e:
            raise ValueError(f"Invalid YAML content: {e}") from e

        if data is None:
            data = {}

        stats = {
            "object_types": 0,
            "node_predicate_definitions": 0,
            "edge_schemas": 0,
            "edge_predicate_definitions": 0,
            "threats": 0,
            "threat_cases": 0,
            "controls": 0,
        }

        try:
            if not merge:
                self._clear_existing_data()

            # Import object types (object-centric model)
            if "object_types" in data:
                stats["object_types"] += self._import_object_types(data["object_types"])

            # Import edge schemas (object-centric model)
            if "edge_schemas" in data:
                stats["edge_schemas"] += self._import_edge_schemas(data["edge_schemas"])

            # Import threats
            if "threats" in data:
                for t in data["threats"]:
                    if "threat_id" not in t:
                        raise ValueError(f"threat missing required field 'threat_id'")

                    threat = Threat(
                        id=t["threat_id"],
                        # Canonical fields
                        title=t.get("title") or f"Threat {t['threat_id']}",
                        description=t.get("description"),
                        examples=t.get("examples"),
                        consequences=t.get("consequences"),
                    )
                    self.session.merge(threat)

                    # Import cases
                    for c in t.get("cases", []):
                        if "case_id" not in c:
                            raise ValueError(f"threat_case missing required field 'case_id'")
                        target = c.get("target", {})
                        case = ThreatCase(
                            id=c["case_id"],
                            threat_id=t["threat_id"],
                            # Canonical fields
                            title=c.get("title"),
                            description=c.get("description"),
                            target_kind=target.get("kind", "node"),
                            target_node_types=target.get("node_types"),
                            target_from_node_types=target.get("from_node_types"),
                            target_to_node_types=target.get("to_node_types"),
                            applicability=c.get("applicability"),
                        )
                        self.session.merge(case)

                        # Import case-control links with rationale
                        from app.models import ThreatCaseControl

                        for item in c.get("required_controls", []):
                            if not isinstance(item, dict):
                                raise ValueError(
                                    f"required_controls must be objects with 'control_id' and 'rationale', "
                                    f"got: {item}"
                                )
                            ctrl_id = item.get("control_id")
                            rationale = item.get("rationale")
                            if not ctrl_id:
                                raise ValueError("required_controls item missing 'control_id'")
                            if not rationale:
                                raise ValueError(
                                    f"required_controls item '{ctrl_id}' missing 'rationale'"
                                )

                            junction = ThreatCaseControl(
                                id=f"{c['case_id']}::{ctrl_id}",
                                case_id=c["case_id"],
                                control_id=ctrl_id,
                                rationale=rationale,
                                applies_to=item.get("applies_to"),
                            )
                            self.session.merge(junction)

                        stats["threat_cases"] += 1
                    stats["threats"] += 1

            # Import controls
            if "controls" in data:
                for c in data["controls"]:
                    if "control_id" not in c:
                        raise ValueError(f"control missing required field 'control_id'")

                    control = Control(
                        id=c["control_id"],
                        # Canonical fields
                        title=c.get("title") or f"Control {c['control_id']}",
                        description=c.get("description"),
                        notes=c.get("notes"),
                        # Non-localized fields
                        control_type=c.get("control_type", "PREVENTIVE_HARD"),
                        requirement_level=c.get("requirement_level", "MANDATORY"),
                        control_prerequisites=c.get("control_prerequisites"),
                        implementations=c.get("implementations"),
                    )
                    self.session.merge(control)
                    stats["controls"] += 1

            self.session.commit()
        except Exception:
            self.session.rollback()
            raise
        return stats

    def _clear_existing_data(self) -> None:
        """Clear all existing data in correct order (reverse of foreign keys)."""
        # Clear in reverse dependency order
        self.session.query(ThreatCase).delete()
        self.session.query(Threat).delete()
        self.session.query(Control).delete()
        self.session.query(EdgePredicateDefinition).delete()
        self.session.query(EdgeSchema).delete()
        self.session.query(NodePredicateDefinition).delete()
        self.session.query(ObjectType).delete()

    def _import_object_types(self, object_types_data: list) -> int:
        """Import object types with their property definitions."""
        count = 0
        for ot_data in object_types_data:
            if "id" not in ot_data:
                raise ValueError(f"object_type missing required field 'id'")

            object_type = ObjectType(
                id=ot_data["id"],
                # Canonical field
                description=ot_data.get("description"),
                # Display metadata
                display_name=ot_data.get("display_name"),
                icon=ot_data.get("icon"),
                color=ot_data.get("color"),
            )
            self.session.merge(object_type)
            count += 1

            # Import predicate definitions
            for prop_data in ot_data.get("predicates", []):
                if "key" not in prop_data:
                    raise ValueError(f"node_predicate_definition missing required field 'key'")
                if "type" not in prop_data:
                    raise ValueError(f"node_predicate_definition missing required field 'type'")

                prop_id = f"{ot_data['id']}.{prop_data['key']}"
                prop = NodePredicateDefinition(
                    id=prop_id,
                    object_type_id=ot_data["id"],
                    key=prop_data["key"],
                    # Canonical fields
                    title=prop_data.get("title"),
                    description=prop_data.get("description"),
                    value_descriptions=prop_data.get("value_descriptions"),
                    examples=prop_data.get("examples"),
                    # Non-localized fields
                    type=prop_data["type"],
                    allowed_values=prop_data.get("allowed_values"),
                )
                self.session.merge(prop)
                count += 1

        return count

    def _import_edge_schemas(self, edge_schemas_data: list) -> int:
        """Import edge schemas with their property definitions."""
        count = 0
        for es_data in edge_schemas_data:
            if "from" not in es_data:
                raise ValueError(f"edge_schema missing required field 'from'")
            if "to" not in es_data:
                raise ValueError(f"edge_schema missing required field 'to'")

            # Generate schema ID from from/to types
            schema_id = f"{es_data['from']}-to-{es_data['to']}"

            edge_schema = EdgeSchema(
                id=schema_id,
                from_object_type_id=es_data["from"],
                to_object_type_id=es_data["to"],
                # Canonical field
                description=es_data.get("description"),
            )
            self.session.merge(edge_schema)
            count += 1

            # Import predicate definitions
            for prop_data in es_data.get("predicates", []):
                if "key" not in prop_data:
                    raise ValueError(f"edge_predicate_definition missing required field 'key'")
                if "type" not in prop_data:
                    raise ValueError(f"edge_predicate_definition missing required field 'type'")

                prop_id = f"{schema_id}.{prop_data['key']}"
                prop = EdgePredicateDefinition(
                    id=prop_id,
                    edge_schema_id=schema_id,
                    key=prop_data["key"],
                    # Canonical fields
                    title=prop_data.get("title"),
                    description=prop_data.get("description"),
                    value_descriptions=prop_data.get("value_descriptions"),
                    examples=prop_data.get("examples"),
                    # Non-localized fields
                    type=prop_data["type"],
                    allowed_values=prop_data.get("allowed_values"),
                )
                self.session.merge(prop)
                count += 1

        return count
