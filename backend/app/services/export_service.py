# threat-model-api/app/services/export_service.py
"""
Service for exporting threat library to YAML and Markdown.

Uses object-centric model (ObjectType, EdgeSchema with PredicateDefinitions).
"""
import re
import yaml
from datetime import date, datetime
from typing import Any
from sqlalchemy import select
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
from app.schemas.threat import ThreatCase as ThreatCaseSchema

# Characters/patterns that force YAML quoting to avoid parse errors on round-trip
_YAML_SPECIAL = re.compile(r'[:\{\}\[\],&\*#?|\-<=!>%@`\\]')


class _QuotingDumper(yaml.SafeDumper):
    """Custom dumper that quotes strings containing YAML-special characters."""
    pass


def _str_representer(dumper: yaml.SafeDumper, data: str) -> yaml.ScalarNode:
    if _YAML_SPECIAL.search(data):
        return dumper.represent_scalar('tag:yaml.org,2002:str', data, style='"')
    return dumper.represent_scalar('tag:yaml.org,2002:str', data)


_QuotingDumper.add_representer(str, _str_representer)


class ExportService:
    """Service for exporting threat library to YAML."""

    LIBRARY_ID = "ai-mcp-threat-library"
    VERSION = "3.0.0"  # Bumped for object-centric model

    def __init__(self, session: Session):
        self.session = session

    def export_yaml(self) -> str:
        """Export threat library to YAML content.

        Returns:
            YAML string containing all threat library data
        """
        data: dict[str, Any] = {}

        # Meta section
        data["meta"] = {
            "library_id": self.LIBRARY_ID,
            "version": self.VERSION,
            "exported_at": date.today().isoformat(),
        }

        # Export object types with property definitions (new object-centric model)
        object_types = self._export_object_types()
        if object_types:
            data["object_types"] = object_types

        # Export edge schemas with property definitions (new object-centric model)
        edge_schemas = self._export_edge_schemas()
        if edge_schemas:
            data["edge_schemas"] = edge_schemas

        # Export threats
        threats = self._export_threats()
        if threats:
            data["threats"] = threats

        # Export controls
        controls = self._export_controls()
        if controls:
            data["controls"] = controls

        return yaml.dump(
            data,
            Dumper=_QuotingDumper,
            allow_unicode=True,
            sort_keys=False,
            default_flow_style=False,
        )

    def _export_object_types(self) -> list[dict]:
        """Export object types with their property definitions."""
        object_types = self.session.query(ObjectType).order_by(ObjectType.id).all()
        result = []
        for ot in object_types:
            item: dict[str, Any] = {"id": ot.id}

            # Canonical field
            if ot.description is not None:
                item["description"] = ot.description

            # Display metadata travels with the type so re-imports keep visuals.
            if ot.display_name is not None:
                item["display_name"] = ot.display_name
            if ot.icon is not None:
                item["icon"] = ot.icon
            if ot.color is not None:
                item["color"] = ot.color

            # Export predicate definitions
            props = (
                self.session.query(NodePredicateDefinition)
                .filter(NodePredicateDefinition.object_type_id == ot.id)
                .order_by(NodePredicateDefinition.key)
                .all()
            )
            if props:
                item["predicates"] = [
                    self._export_node_predicate_definition(prop) for prop in props
                ]

            result.append(item)
        return result

    def _export_node_predicate_definition(self, prop: NodePredicateDefinition) -> dict:
        """Export a single node predicate definition."""
        item: dict[str, Any] = {
            "key": prop.key,
            "type": prop.type,
        }

        # Canonical fields
        if prop.title is not None:
            item["title"] = prop.title
        if prop.description is not None:
            item["description"] = prop.description
        if prop.value_descriptions is not None:
            item["value_descriptions"] = prop.value_descriptions
        if prop.examples is not None:
            item["examples"] = prop.examples

        # Non-localized fields
        if prop.allowed_values is not None:
            item["allowed_values"] = prop.allowed_values
        return item

    def _export_edge_schemas(self) -> list[dict]:
        """Export edge schemas with their property definitions."""
        edge_schemas = self.session.query(EdgeSchema).order_by(EdgeSchema.id).all()
        result = []
        for es in edge_schemas:
            item: dict[str, Any] = {
                "from": es.from_object_type_id,
                "to": es.to_object_type_id,
            }

            # Canonical field
            if es.description is not None:
                item["description"] = es.description

            # Export predicate definitions
            props = (
                self.session.query(EdgePredicateDefinition)
                .filter(EdgePredicateDefinition.edge_schema_id == es.id)
                .order_by(EdgePredicateDefinition.key)
                .all()
            )
            if props:
                item["predicates"] = [
                    self._export_edge_predicate_definition(prop) for prop in props
                ]

            result.append(item)
        return result

    def _export_edge_predicate_definition(self, prop: EdgePredicateDefinition) -> dict:
        """Export a single edge predicate definition."""
        item: dict[str, Any] = {
            "key": prop.key,
            "type": prop.type,
        }

        # Canonical fields
        if prop.title is not None:
            item["title"] = prop.title
        if prop.description is not None:
            item["description"] = prop.description
        if prop.value_descriptions is not None:
            item["value_descriptions"] = prop.value_descriptions
        if prop.examples is not None:
            item["examples"] = prop.examples

        # Non-localized fields
        if prop.allowed_values is not None:
            item["allowed_values"] = prop.allowed_values
        return item

    def _export_threats(self) -> list[dict]:
        """Export threats with nested cases."""
        from sqlalchemy.orm import selectinload

        threats = (
            self.session.query(Threat)
            .options(
                selectinload(Threat.cases).selectinload(ThreatCase.control_links)
            )
            .order_by(Threat.id)
            .all()
        )
        result = []
        for threat in threats:
            item: dict[str, Any] = {"threat_id": threat.id}

            # Canonical fields
            if threat.title:
                item["title"] = threat.title
            if threat.description:
                item["description"] = threat.description
            if threat.examples:
                item["examples"] = threat.examples
            if threat.consequences:
                item["consequences"] = threat.consequences

            # Export cases with control_links already loaded
            cases = self._export_threat_cases(threat.cases)
            if cases:
                item["cases"] = cases

            result.append(item)
        return result

    def _export_threat_cases(self, cases: list[ThreatCase]) -> list[dict]:
        """Export threat cases with required controls (control_links already loaded)."""
        result = []
        for case in cases:
            # Attach _required_controls so the Pydantic validator can read them
            case._required_controls = [
                {
                    "control_id": link.control_id,
                    "rationale": link.rationale,
                    **({"applies_to": link.applies_to} if link.applies_to else {}),
                }
                for link in case.control_links
            ]
            schema = ThreatCaseSchema.model_validate(case)
            dumped = schema.model_dump(exclude_none=True)
            if "id" in dumped:
                dumped["case_id"] = dumped.pop("id")
            dumped.pop("threat_id", None)
            if not dumped.get("required_controls"):
                dumped.pop("required_controls", None)
            result.append(dumped)
        return result

    def _build_target(self, case: ThreatCase) -> dict:
        """Build target specification for a threat case."""
        target: dict[str, Any] = {"kind": case.target_kind}

        if case.target_node_types is not None:
            target["node_types"] = case.target_node_types
        if case.target_from_node_types is not None:
            target["from_node_types"] = case.target_from_node_types
        if case.target_to_node_types is not None:
            target["to_node_types"] = case.target_to_node_types

        return target

    def _export_controls(self) -> list[dict]:
        """Export controls with canonical content."""
        controls = self.session.query(Control).order_by(Control.id).all()
        result = []
        for ctrl in controls:
            item: dict[str, Any] = {
                "control_id": ctrl.id,
                "control_type": ctrl.control_type,
                "requirement_level": ctrl.requirement_level,
            }

            # Canonical fields
            if ctrl.title:
                item["title"] = ctrl.title
            if ctrl.description:
                item["description"] = ctrl.description
            if ctrl.notes:
                item["notes"] = ctrl.notes

            # Non-localized fields
            if ctrl.control_prerequisites is not None:
                item["control_prerequisites"] = ctrl.control_prerequisites
            if ctrl.implementations is not None:
                item["implementations"] = ctrl.implementations

            result.append(item)
        return result

    # ========================================================================
    # Markdown Export
    # ========================================================================

    def export_markdown(self, options: dict[str, Any] | None = None) -> str:
        """Export threat library to Markdown.

        Args:
            options: Export options dict with keys:
                - include_object_types: bool (default True)
                - include_edge_schemas: bool (default True)
                - threat_detail: "none" | "summary" | "full" (default "full")
                - control_detail: "none" | "summary" | "full" (default "full")
                - include_applicability: bool (default True)
                - include_examples: bool (default True)
                - include_control_matrix: bool (default True)

        Returns:
            Markdown string containing formatted threat library
        """
        options = options or {}
        lines: list[str] = []

        # Build control-to-threats mapping for cross-links
        control_to_threats = self._build_control_to_threats_mapping()

        # Title and metadata
        lines.append("# Библиотека угроз")
        lines.append("")
        lines.append(
            f"> **Версия:** {self.VERSION} | **Обновлено:** {datetime.now().strftime('%Y-%m-%d')} | **Область:** MCP-based AI systems"
        )
        lines.append("")

        # Table of Contents
        lines = self._generate_toc(lines, options)

        # Architecture model
        if options.get("include_object_types", True):
            lines = self._generate_architecture_section(lines)

        # Object Types
        if options.get("include_object_types", True):
            lines = self._generate_object_types_markdown(lines)

        # Edge Schemas
        if options.get("include_edge_schemas", True):
            lines = self._generate_edge_schemas_markdown(lines)

        # Threats
        threat_detail = options.get("threat_detail", "full")
        if threat_detail != "none":
            lines = self._generate_threats_markdown(lines, options)

        # Controls
        control_detail = options.get("control_detail", "full")
        if control_detail != "none":
            lines = self._generate_controls_markdown(lines, control_to_threats, options)

        # Control Matrix
        if (
            options.get("include_control_matrix", True)
            and threat_detail != "none"
            and control_detail != "none"
        ):
            lines = self._generate_control_matrix(lines)

        return "\n".join(lines)

    def _build_control_to_threats_mapping(self) -> dict[str, list[str]]:
        """Build mapping from control IDs to threat IDs that use them."""
        from app.models.threat import ThreatCaseControl

        control_to_threats: dict[str, list[str]] = {}
        threats = self.session.query(Threat).all()

        # Load all junction records
        case_ids = []
        for t in threats:
            for c in t.cases:
                case_ids.append(c.id)

        junctions = self.session.execute(
            select(ThreatCaseControl).where(ThreatCaseControl.case_id.in_(case_ids))
        ).scalars().all()

        for junction in junctions:
            ctrl_id = junction.control_id
            # Map back to threat ID from case ID (format: "THREAT-ID::case-suffix")
            threat_id = junction.case_id.split("::")[0]
            if ctrl_id not in control_to_threats:
                control_to_threats[ctrl_id] = []
            if threat_id not in control_to_threats[ctrl_id]:
                control_to_threats[ctrl_id].append(threat_id)

        return control_to_threats

    def _slugify(self, text: str) -> str:
        """Convert text to markdown anchor slug."""
        slug = text.lower().replace(" ", "-")
        return "".join(c for c in slug if c.isalnum() or c == "-")

    def _humanize_key(self, key: str) -> str:
        """Convert snake_case key to human-readable title."""
        return key.replace("_", " ").title()

    def _generate_toc(self, lines: list[str], options: dict[str, Any]) -> list[str]:
        """Generate table of contents."""
        lines.append("## Содержание {#содержание}")
        lines.append("")

        if options.get("include_object_types", True):
            object_types = self.session.query(ObjectType).order_by(ObjectType.id).all()
            lines.append("- [Архитектурная модель](#архитектурная-модель)")
            lines.append("- [Типы объектов](#типы-объектов)")
            for ot in object_types:
                slug = self._slugify(ot.id)
                lines.append(f"  - [{ot.id}](#{slug})")

        if options.get("include_edge_schemas", True):
            edge_schemas = self.session.query(EdgeSchema).order_by(EdgeSchema.id).all()
            if edge_schemas:
                lines.append("- [Схемы связей](#схемы-связей)")

        threat_detail = options.get("threat_detail", "full")
        if threat_detail != "none":
            threats = self.session.query(Threat).order_by(Threat.id).all()
            lines.append("- [Угрозы](#угрозы)")
            for t in threats:
                slug = self._slugify(f"{t.id}-{t.title}")
                lines.append(f"  - [{t.id} {t.title}](#{slug})")

        control_detail = options.get("control_detail", "full")
        if control_detail != "none":
            controls = self.session.query(Control).order_by(Control.id).all()
            lines.append("- [Контроли](#контроли)")
            for c in controls:
                slug = self._slugify(c.id)
                lines.append(f"  - [{c.id}](#{slug})")

        if options.get("include_control_matrix", True) and threat_detail != "none" and control_detail != "none":
            lines.append("- [Матрица угроз и контролей](#матрица-угроз-и-контролей)")

        lines.append("")
        lines.append("---")
        lines.append("")
        return lines

    def _generate_architecture_section(self, lines: list[str]) -> list[str]:
        """Generate architecture overview section."""
        lines.append("## Архитектурная модель {#архитектурная-модель}")
        lines.append("")
        lines.append("Библиотека описывает угрозы для систем следующей архитектуры:")
        lines.append("")
        lines.append("```")
        lines.append("Agent → MCP Server → Tool → Info System")
        lines.append("```")
        lines.append("")
        lines.append("---")
        lines.append("")
        return lines

    def _generate_object_types_markdown(self, lines: list[str]) -> list[str]:
        """Generate object types section in markdown."""
        lines.append("## Типы объектов {#типы-объектов}")
        lines.append("")

        object_types = self.session.query(ObjectType).order_by(ObjectType.id).all()
        for ot in object_types:
            slug = self._slugify(ot.id)
            lines.append(f"### {ot.id} {{#{slug}}}")
            lines.append("")
            if ot.description:
                lines.append(ot.description)
                lines.append("")

            # Get properties
            props = (
                self.session.query(NodePredicateDefinition)
                .filter(NodePredicateDefinition.object_type_id == ot.id)
                .order_by(NodePredicateDefinition.key)
                .all()
            )
            if props:
                lines.append("| Свойство | Тип | Описание |")
                lines.append("|----------|------|-------------|")
                for prop in props:
                    prop_name = self._humanize_key(prop.key)
                    desc = prop.description or ""
                    lines.append(f"| {prop_name} | {prop.type} | {desc} |")
                lines.append("")

        lines.append("---")
        lines.append("")
        return lines

    def _generate_edge_schemas_markdown(self, lines: list[str]) -> list[str]:
        """Generate edge schemas section in markdown."""
        edge_schemas = self.session.query(EdgeSchema).order_by(EdgeSchema.id).all()
        if not edge_schemas:
            return lines

        lines.append("## Схемы связей {#схемы-связей}")
        lines.append("")

        for es in edge_schemas:
            slug = self._slugify(f"{es.from_object_type_id}-to-{es.to_object_type_id}")
            lines.append(f"### {es.from_object_type_id} → {es.to_object_type_id} {{#{slug}}}")
            lines.append("")
            if es.description:
                lines.append(es.description)
                lines.append("")

            # Get properties
            props = (
                self.session.query(EdgePredicateDefinition)
                .filter(EdgePredicateDefinition.edge_schema_id == es.id)
                .order_by(EdgePredicateDefinition.key)
                .all()
            )
            if props:
                lines.append("| Свойство | Тип | Описание |")
                lines.append("|----------|------|-------------|")
                for prop in props:
                    prop_name = self._humanize_key(prop.key)
                    desc = prop.description or ""
                    lines.append(f"| {prop_name} | {prop.type} | {desc} |")
                lines.append("")

        lines.append("---")
        lines.append("")
        return lines

    def _generate_threats_markdown(
        self, lines: list[str], options: dict[str, Any]
    ) -> list[str]:
        """Generate threats section in markdown."""
        lines.append("## Угрозы {#угрозы}")
        lines.append("")

        threats = self.session.query(Threat).order_by(Threat.id).all()
        total_cases = sum(len(t.cases) for t in threats)
        lines.append(f"**Всего:** {len(threats)} угроз, {total_cases} вариантов")
        lines.append("")

        # Summary table
        lines.append("| ID | Угроза | Вариантов |")
        lines.append("|----|-------|-----------|")
        for t in threats:
            case_count = len(t.cases)
            slug = self._slugify(f"{t.id}-{t.title}")
            lines.append(f"| [{t.id}](#{slug}) | {t.title} | {case_count} |")
        lines.append("")
        lines.append("---")
        lines.append("")

        # Detailed threats
        detail = options.get("threat_detail", "full")
        for t in threats:
            slug = self._slugify(f"{t.id}-{t.title}")
            lines.append(f"### {t.id}: {t.title} {{#{slug}}}")
            lines.append("")

            if t.description:
                lines.append(t.description)
                lines.append("")

            if detail == "full":
                # Examples
                if options.get("include_examples", True) and t.examples:
                    lines.append("**Примеры:**")
                    for ex in t.examples:
                        if isinstance(ex, dict):
                            txt = ex.get("description") or ex.get("attack", "")
                        elif isinstance(ex, str):
                            txt = ex
                        else:
                            txt = ""
                        if txt:
                            lines.append(f"- {txt}")
                    lines.append("")

                # Consequences
                if t.consequences:
                    lines.append("**Последствия:**")
                    cons = t.consequences
                    if isinstance(cons, dict):
                        for key, val in cons.items():
                            lines.append(f"- {self._humanize_key(key)}: {val}")
                    elif isinstance(cons, str):
                        lines.append(cons)
                    lines.append("")

                cases = t.cases
                if cases:
                    # Load controls for all cases from junction table
                    from app.models.threat import ThreatCaseControl

                    case_ids = [c.id for c in cases]
                    controls_result = self.session.execute(
                        select(ThreatCaseControl).where(ThreatCaseControl.case_id.in_(case_ids))
                    )
                    controls_by_case: dict[str, list[str]] = {}
                    for ctrl in controls_result.scalars().all():
                        case_id = ctrl.case_id
                        if case_id not in controls_by_case:
                            controls_by_case[case_id] = []
                        controls_by_case[case_id].append(ctrl.control_id)

                    lines.append("**Варианты:**")
                    lines.append("")

                    for case in cases:
                        case_slug = self._slugify(case.id)
                        case_heading = f"{case.id}: {case.title}" if case.title else case.id
                        lines.append(f"#### {case_heading} {{#{case_slug}}}")
                        lines.append("")

                        # Target
                        target = case.target
                        if target.get("kind") == "node" and target.get("node_types"):
                            lines.append(f"**Цель:** {', '.join(target['node_types'])}")
                            lines.append("")

                        # Applicability
                        if options.get("include_applicability", True):
                            if case.applicability and case.applicability.get("all_of"):
                                lines.append("**Применимость:**")
                                lines.append("")
                                for cond in case.applicability.get("all_of", []):
                                    if isinstance(cond, str):
                                        prop_name = cond.split(".")[-1] if "." in cond else cond
                                        lines.append(f"- {self._humanize_key(prop_name)}")
                                lines.append("")
                            else:
                                lines.append("**Применимость:** Всегда актуальна")
                                lines.append("")

                        # Required controls
                        required = controls_by_case.get(case.id, [])
                        if required:
                            lines.append("**Требуемые контроли:**")
                            lines.append("")
                            for ctrl_id in required:
                                ctrl_slug = self._slugify(ctrl_id)
                                lines.append(f"- [{ctrl_id}](#{ctrl_slug})")
                            lines.append("")

            lines.append("---")
            lines.append("")

        return lines

    def _generate_controls_markdown(
        self,
        lines: list[str],
        control_to_threats: dict[str, list[str]],
        options: dict[str, Any],
    ) -> list[str]:
        """Generate controls section in markdown."""
        lines.append("## Контроли {#контроли}")
        lines.append("")

        detail = options.get("control_detail", "full")
        controls = self.session.query(Control).order_by(Control.id).all()

        for c in controls:
            slug = self._slugify(c.id)
            lines.append(f"### {c.id}: {c.title} {{#{slug}}}")
            lines.append("")

            if c.description:
                lines.append(c.description)
                lines.append("")

            if detail == "full":
                lines.append("| Атрибут | Значение |")
                lines.append("|---------|----------|")
                lines.append(f"| Тип | {c.control_type} |")
                lines.append(f"| Применение | {c.requirement_level} |")
                lines.append("")

                # Cross-link to threats
                threat_ids = control_to_threats.get(c.id, [])
                if threat_ids:
                    lines.append("**Используется в угрозах:**")
                    lines.append("")
                    for tid in threat_ids:
                        lines.append(f"- [{tid}](#{self._slugify(tid)})")
                    lines.append("")

            lines.append("---")
            lines.append("")

        return lines

    def _generate_control_matrix(self, lines: list[str]) -> list[str]:
        """Generate threat-control matrix."""
        from app.models.threat import ThreatCaseControl

        lines.append("## Матрица угроз и контролей {#матрица-угроз-и-контролей}")
        lines.append("")
        lines.append("| Угроза | Контроли |")
        lines.append("|--------|----------|")

        threats = self.session.query(Threat).order_by(Threat.id).all()

        # Load all controls from junction table
        case_ids = []
        for t in threats:
            case_ids.extend([c.id for c in t.cases])

        controls_result = self.session.execute(
            select(ThreatCaseControl).where(ThreatCaseControl.case_id.in_(case_ids))
        )
        controls_by_case: dict[str, list[str]] = {}
        for ctrl in controls_result.scalars().all():
            case_id = ctrl.case_id
            if case_id not in controls_by_case:
                controls_by_case[case_id] = []
            controls_by_case[case_id].append(ctrl.control_id)

        for t in threats:
            all_controls: set[str] = set()
            for case in t.cases:
                all_controls.update(controls_by_case.get(case.id, []))

            slug = self._slugify(f"{t.id}-{t.title}")
            controls_str = ", ".join(sorted(all_controls)) if all_controls else "-"
            lines.append(f"| [{t.id}](#{slug}) | {controls_str} |")

        lines.append("")
        return lines
