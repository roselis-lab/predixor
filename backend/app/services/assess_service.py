# backend/app/services/assess_service.py
"""Service layer for analysis operations."""
from datetime import date
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models import (
    Threat,
    ThreatCase,
    Control,
    ObjectType,
    NodePredicateDefinition,
    EdgeSchema,
    EdgePredicateDefinition,
)
from app.services.analysis_service import (
    parse_product_yaml,
    yaml_to_graph_state,
    analyze_graph,
)


async def assess_product(
    session: AsyncSession,
    yaml_content: str,
) -> dict[str, Any]:
    """
    Analyze a YAML product definition for applicable threats.

    Returns full threat objects with cases, required controls, and enriched context
    (why threat applies, matched conditions).
    """
    # Parse YAML
    yaml_product, errors = parse_product_yaml(yaml_content)
    if errors or not yaml_product:
        return {"success": False, "errors": errors}

    # Convert to graph state
    graph = yaml_to_graph_state(yaml_product)

    # Load threat library from DB
    threats_result = await session.execute(
        select(Threat).options(
            selectinload(Threat.cases).selectinload(ThreatCase.control_links)
        ).order_by(Threat.id)
    )
    all_threats = threats_result.scalars().all()

    # Load property definitions for matched_conditions descriptions
    node_props_result = await session.execute(select(NodePredicateDefinition))
    edge_props_result = await session.execute(select(EdgePredicateDefinition))

    predicates = {}
    for p in node_props_result.scalars().all():
        predicates[p.key] = {"description": p.description, "type": p.type}
    for p in edge_props_result.scalars().all():
        predicates[p.key] = {"description": p.description, "type": p.type}

    # Load controls
    controls_result = await session.execute(select(Control))
    controls = {
        c.id: {
            "title": c.title,
            "description": c.description,
            "control_type": c.control_type,
            "requirement_level": c.requirement_level,
            "implementations": c.implementations or [],
        }
        for c in controls_result.scalars().all()
    }

    # Convert threats to dict format for analysis
    threats_dict = [
        {
            "id": t.id,
            "title": t.title,
            "description": t.description,
            "cases": [
                {
                    "id": c.id,
                    "title": c.title,
                    "description": c.description,
                    "target": {
                        "kind": c.target_kind,
                        "node_types": c.target_node_types,
                        "from_node_types": c.target_from_node_types,
                        "to_node_types": c.target_to_node_types,
                    },
                    "applicability": c.applicability,
                    "required_controls": [{"control_id": link.control_id, "rationale": link.rationale} for link in c.control_links] or [],
                }
                for c in t.cases
            ],
        }
        for t in all_threats
    ]

    # Run analysis
    result = await analyze_graph(graph, threats_dict, predicates, controls)

    return {
        "success": True,
        "product": {
            "name": yaml_product.product.name,
            "version": yaml_product.product.version,
            "assessor": yaml_product.product.assessor,
        },
        "analysis": result.model_dump(),
        "errors": [],
    }


def _wrap_comment(text: str, prefix: str, width: int = 78) -> list[str]:
    """Wrap text into comment lines of given width."""
    import textwrap
    available = width - len(prefix)
    lines = []
    for chunk in textwrap.wrap(text, width=available):
        lines.append(f"{prefix}{chunk}")
    return lines


async def get_product_schema(
    session: AsyncSession,
    format: str = "json",
    include_predicates: bool = True,
) -> dict[str, Any]:
    """Generate a product schema template for LLM-assisted product creation."""
    # Load object types with their predicate definitions
    object_types_result = await session.execute(
        select(ObjectType).options(
            selectinload(ObjectType.node_predicate_definitions)
        ).order_by(ObjectType.id)
    )
    object_types = object_types_result.scalars().all()

    # Load edge schemas with their predicate definitions
    edge_schemas_result = await session.execute(
        select(EdgeSchema).options(
            selectinload(EdgeSchema.edge_predicate_definitions)
        ).order_by(EdgeSchema.id)
    )
    edge_schemas = edge_schemas_result.scalars().all()

    node_types = [ot.id for ot in object_types]
    node_type_descriptions = {ot.id: ot.description for ot in object_types if ot.description}

    # Collect node predicate metadata (keyed by predicate key; first definition wins)
    node_predicates: dict[str, dict] = {}
    for ot in object_types:
        for p in ot.node_predicate_definitions:
            if p.key not in node_predicates:
                node_predicates[p.key] = {
                    "type": p.type,
                    "title": p.title,
                    "description": p.description,
                    "values": p.allowed_values if p.type == "enum" else None,
                    "value_descriptions": p.value_descriptions if p.type == "enum" else None,
                    "applies_to": [],
                }
            node_predicates[p.key]["applies_to"].append(ot.id)

    # Collect edge predicate metadata
    edge_predicates: dict[str, dict] = {}
    for es in edge_schemas:
        for p in es.edge_predicate_definitions:
            if p.key not in edge_predicates:
                edge_predicates[p.key] = {
                    "type": p.type,
                    "title": p.title,
                    "description": p.description,
                    "values": p.allowed_values if p.type == "enum" else None,
                    "value_descriptions": p.value_descriptions if p.type == "enum" else None,
                }

    # Valid edge connections
    edge_connections = [
        {
            "from": es.from_object_type_id,
            "to": es.to_object_type_id,
            "description": es.description,
        }
        for es in edge_schemas
    ]

    # JSON format — compact, for programmatic use
    if format == "json":
        return {
            "success": True,
            "schema": {
                "node_types": node_types,
                "node_type_descriptions": node_type_descriptions,
                "node_predicates": node_predicates,
                "edge_predicates": edge_predicates,
                "valid_edge_connections": edge_connections,
            },
            "example": {
                "product": {"name": "My System", "version": "1.0", "assessor": ""},
                "nodes": [
                    {
                        "id": "agent-1",
                        "type": "agent",
                        "name": "AI Agent",
                        "predicates": {"accepts_user_input": True},
                    }
                ],
                "edges": [
                    {
                        "from": "agent-1",
                        "to": "mcp-1",
                        "predicates": {"over_internet": True},
                        "access_selector": {"selects_from": "tool", "mode": "all"},
                    }
                ],
            },
        }

    # YAML format — full template with instructions for LLM filling
    lines = []

    lines.append("# ═══════════════════════════════════════════════════════════════")
    lines.append("# THREAT MODEL PRODUCT TEMPLATE")
    lines.append(f"# Generated: {date.today().isoformat()} by threat-model-api")
    lines.append("# ═══════════════════════════════════════════════════════════════")
    lines.append("#")
    lines.append("# TASK")
    lines.append("# You will receive source text describing a system (design docs,")
    lines.append("# architecture notes, interview transcripts, ADRs, etc.).")
    lines.append("# Fill this YAML template to model that system's architecture.")
    lines.append("# The result is used for threat model assessment — accuracy matters.")
    lines.append("#")
    lines.append("# ── ENTITY CLASSIFICATION ──────────────────────────────────────")
    lines.append("# Model only architectural components — not infrastructure, not")
    lines.append("# deployment details, not monitoring systems.")
    lines.append("# Use these node types:")
    for nt in node_types:
        desc = node_type_descriptions.get(nt, "")
        if desc:
            first_sentence = desc.split(".")[0].strip()
            lines.append(f"#   {nt}: {first_sentence}.")
        else:
            lines.append(f"#   {nt}")
    lines.append("#")
    lines.append("# ON-PREM MODELS: Do NOT create a separate node for an on-prem LLM.")
    lines.append("# The LLM is implicit in the Agent that uses it — model the Agent,")
    lines.append("# then set its predicates to reflect deployment (e.g. model_deployment:")
    lines.append("# on_prem). Proxies or API gateways to the model are infrastructure")
    lines.append("# and must NOT be modeled as Tool or InfoSystem nodes.")
    lines.append("#")
    lines.append("# ── PREDICATE VALUES ────────────────────────────────────────────")
    lines.append("# Two cases — handle each differently:")
    lines.append("#")
    lines.append("#   1. EVIDENCE in source — use detailed form with source:")
    lines.append("#      predicate_key:")
    lines.append("#        value: <value>")
    lines.append("#        source: \"<verbatim source quote, or 'inferred from: ...'\"")
    lines.append("#                in the source language>\"")
    lines.append("#")
    lines.append("#   2. NO EVIDENCE — OMIT THE PREDICATE ENTIRELY.")
    lines.append("#      Do not guess. Do not set a default. Just leave it out.")
    lines.append("#      A missing predicate is treated as unknown, not false.")
    lines.append("#")
    lines.append("# ── EDGES ───────────────────────────────────────────────────────")
    lines.append("# Model only connections explicit in the source.")
    if edge_connections:
        lines.append("# Valid connection types (from → to):")
        for ec in edge_connections:
            suffix = f"  # {ec['description']}" if ec.get("description") else ""
            lines.append(f"#   {ec['from']} → {ec['to']}{suffix}")
    lines.append("# ───────────────────────────────────────────────────────────────")
    lines.append("")

    lines.append("product:")
    lines.append("  name: \"\"")
    lines.append("  version: \"\"")
    lines.append("  # What the product does, scope, key constraints (multiline ok)")
    lines.append("  description: \"\"")
    lines.append("  # Free-form remarks from assessor (caveats, scope limits, observations)")
    lines.append("  comment: \"\"")
    lines.append("  repository_url: \"\"")
    lines.append("  # Owner — name, email, Slack handle, team")
    lines.append("  contact: \"\"")
    lines.append("  assessor: \"\"")
    lines.append("")

    lines.append("nodes:")
    lines.append("  # FORMAT:")
    lines.append("  # - id: \"<unique-slug>\"       # e.g. main-agent, github-tool, user-db")
    lines.append("  #   type: \"<node_type>\"        # one of: " + ", ".join(node_types))
    lines.append("  #   name: \"<display name>\"")
    lines.append("  #   description: \"<what this object does / its role in the architecture>\"")
    lines.append("  #   comment: \"<where this info comes from — doc page, diagram label, etc.>\"  # optional")
    lines.append("  #   predicates:")
    lines.append("  #     <key>: <value>            # short form (no source quote needed)")
    lines.append("  #     <key>:                    # detailed form with evidence")
    lines.append("  #       value: <value>")
    lines.append("  #       source: \"verbatim quote or 'inferred from: ...'\"")
    lines.append("  #")
    lines.append("  # EXAMPLE (filled):")
    lines.append("  # - id: \"support-agent\"")
    lines.append("  #   type: \"agent\"")
    lines.append("  #   name: \"Customer Support Agent\"")
    lines.append("  #   description: \"Handles customer queries via chat, can look up orders and tickets\"")
    lines.append("  #   comment: \"Architecture overview doc, section 3.2\"")
    lines.append("  #   predicates:")
    lines.append("  #     user_input_channels:")
    lines.append("  #       value: DIRECT")
    lines.append("  #       source: \"'users submit free-text queries through the chat interface'\"")
    lines.append("  #     tool_call_trigger:")
    lines.append("  #       value: MODEL_DRIVEN")
    lines.append("  #       source: \"inferred from: 'agent autonomously selects which tools to invoke'\"")
    lines.append("  #     is_multi_agent_system: false")
    lines.append("  []")
    lines.append("")

    lines.append("edges:")
    lines.append("  # FORMAT:")
    lines.append("  # - from: \"<node-id>\"")
    lines.append("  #   to: \"<node-id>\"")
    lines.append("  #   name: \"<connection name>\"")
    lines.append("  #   description: \"<what this connection does>\"                           # optional")
    lines.append("  #   comment: \"<where this info comes from — doc page, diagram label, etc.>\"  # optional")
    lines.append("  #   predicates:")
    lines.append("  #     <key>: <value>")
    # Leaf object types (appear as edge target but never as source) are the
    # natural access_selector destinations — list them dynamically so the
    # template stays accurate as new types are added.
    sources = {es.from_object_type_id for es in edge_schemas}
    leaf_types = sorted({es.to_object_type_id for es in edge_schemas} - sources)
    selects_example = leaf_types[0] if leaf_types else (node_types[0] if node_types else "")
    selects_options = " | ".join(leaf_types) if leaf_types else "<object_type_id>"
    lines.append("  #   access_selector:             # include when agent connects to multiple tools")
    lines.append(f"  #     selects_from: \"{selects_example}\"        # {selects_options}")
    lines.append("  #     mode: \"all\"                 # all | by_tags | by_list")
    lines.append("  #     # allowed_tags: []          # for by_tags mode")
    lines.append("  #     # allowed_ids: []           # for by_list mode")
    lines.append("  []")
    lines.append("")

    if include_predicates:
        lines.append("# ═══════════════════════════════════════════════════════════════")
        lines.append("# REFERENCE — predicate definitions (read-only)")
        lines.append("# ═══════════════════════════════════════════════════════════════")

        for ot in object_types:
            if not ot.node_predicate_definitions:
                continue
            type_desc = f" — {ot.description}" if ot.description else ""
            lines.append(f"#")
            lines.append(f"# [{ot.id}{type_desc}]")
            for p in sorted(ot.node_predicate_definitions, key=lambda x: x.key):
                title_str = f" ({p.title})" if p.title else ""
                if p.type == "enum" and p.allowed_values:
                    type_str = f"enum: {', '.join(p.allowed_values)}"
                else:
                    type_str = p.type
                lines.append(f"#   {p.key}{title_str}: {type_str}")
                if p.description:
                    for line in _wrap_comment(p.description, prefix="#     "):
                        lines.append(line)
                if p.value_descriptions:
                    for val, desc in p.value_descriptions.items():
                        lines.append(f"#     {val}: {desc}")

        if edge_predicates:
            lines.append("#")
            lines.append("# [edge predicates]")
            for key, info in sorted(edge_predicates.items()):
                title_str = f" ({info['title']})" if info.get("title") else ""
                if info["values"]:
                    type_str = f"enum: {', '.join(info['values'])}"
                else:
                    type_str = info["type"]
                lines.append(f"#   {key}{title_str}: {type_str}")
                if info.get("description"):
                    for line in _wrap_comment(info["description"], prefix="#     "):
                        lines.append(line)
                if info.get("value_descriptions"):
                    for val, desc in info["value_descriptions"].items():
                        lines.append(f"#     {val}: {desc}")

    template = "\n".join(lines)

    return {
        "success": True,
        "template": template,
        "node_types": node_types,
        "node_predicates_count": len(node_predicates),
        "edge_predicates_count": len(edge_predicates),
    }
