# threat-model-api/app/services/analysis_service.py
"""
Threat analysis engine - ported from predixor/src/lib/analysis.ts
Evaluates threats against a product graph with full support for:
- Node and edge targets
- Scoped predicates (self/from/to/edge)
- Access selector evaluation
"""

import re
from typing import Any
from pydantic import BaseModel
import yaml

from app.schemas.analysis import AnalysisResult, AssessmentMatch, AnalysisSummary, ControlSummary


# ============================================================================
# YAML Input Schemas
# ============================================================================


class AccessSelector(BaseModel):
    """Access selector for edge filtering."""
    selects_from: str
    mode: str = "all"  # "all" | "by_tags" | "by_list"
    allowed_tags: list[str] | None = None
    allowed_ids: list[str] | None = None


class YamlNode(BaseModel):
    """Node from YAML product definition."""
    id: str
    type: str
    name: str
    description: str | None = None
    tags: list[str] | None = None
    predicates: dict[str, bool | str | dict] | None = None


class YamlEdge(BaseModel):
    """Edge from YAML product definition."""
    from_id: str = None  # Maps from 'from' in YAML
    to: str
    name: str | None = None
    description: str | None = None
    predicates: dict[str, bool | str | dict] | None = None
    access_selector: AccessSelector | None = None

    class Config:
        populate_by_name = True

    @classmethod
    def model_validate(cls, obj: dict) -> "YamlEdge":
        # Handle 'from' keyword mapping
        if "from" in obj:
            obj["from_id"] = obj.pop("from")
        return super().model_validate(obj)


class YamlProductMetadata(BaseModel):
    """Product metadata from YAML."""
    name: str = ""
    version: str | None = None
    assessor: str | None = None


class YamlProduct(BaseModel):
    """Full product definition from YAML."""
    product: YamlProductMetadata = YamlProductMetadata()
    nodes: list[YamlNode] = []
    edges: list[YamlEdge] = []


# ============================================================================
# Internal Graph Representation
# ============================================================================


class GraphNode(BaseModel):
    """Internal node representation."""
    node_id: str
    node_type: str
    name: str
    description: str | None = None
    tags: list[str] = []
    predicate_values: dict[str, Any] = {}


class GraphEdge(BaseModel):
    """Internal edge representation."""
    edge_id: str
    from_node_id: str
    to_node_id: str
    name: str | None = None
    description: str | None = None
    access_selector: AccessSelector | None = None
    predicate_values: dict[str, Any] = {}


class GraphState(BaseModel):
    """Complete graph state for analysis."""
    nodes: list[GraphNode] = []
    edges: list[GraphEdge] = []


# ============================================================================
# YAML Parsing
# ============================================================================


def parse_product_yaml(yaml_content: str) -> tuple[YamlProduct | None, list[str]]:
    """
    Parse YAML product definition.

    Returns:
        Tuple of (parsed product, list of errors)
    """
    errors = []
    try:
        data = yaml.safe_load(yaml_content)
        if not data or not isinstance(data, dict):
            return None, ["Invalid YAML structure"]

        # Parse edges with 'from' keyword handling
        edges_data = data.get("edges", [])
        for edge in edges_data:
            if "from" in edge:
                edge["from_id"] = edge.pop("from")

        product = YamlProduct(**data)
        return product, errors
    except yaml.YAMLError as e:
        return None, [f"YAML parse error: {e}"]
    except Exception as e:
        return None, [f"Validation error: {e}"]


def _extract_predicate_values(predicates: dict[str, bool | str | dict] | None) -> dict[str, Any]:
    """Normalize predicates — both scalar and {value, comment} forms — to {key: value}."""
    if not predicates:
        return {}
    return {
        k: (v["value"] if isinstance(v, dict) and "value" in v else v)
        for k, v in predicates.items()
    }


def yaml_to_graph_state(product: YamlProduct) -> GraphState:
    """Convert parsed YAML product to internal graph state."""
    nodes = []
    for n in product.nodes:
        nodes.append(GraphNode(
            node_id=n.id,
            node_type=n.type,
            name=n.name,
            description=n.description,
            tags=n.tags or [],
            predicate_values=_extract_predicate_values(n.predicates),
        ))

    edges = []
    for i, e in enumerate(product.edges):
        edge_id = f"edge-{i}-{e.from_id}-{e.to}"
        edges.append(GraphEdge(
            edge_id=edge_id,
            from_node_id=e.from_id,
            to_node_id=e.to,
            name=e.name,
            description=e.description,
            access_selector=e.access_selector,
            predicate_values=_extract_predicate_values(e.predicates),
        ))

    return GraphState(nodes=nodes, edges=edges)


# ============================================================================
# Access Selector Logic
# ============================================================================


def get_access_scope_status(edge: GraphEdge, graph: GraphState) -> str:
    """
    Compute access scope status for an edge.

    Returns: "unrestricted" | "scoped" | "invalid" | "not_applicable" | "unknown"
    """
    selector = edge.access_selector
    if not selector:
        return "not_applicable"

    if selector.mode not in ["all", "by_tags", "by_list"]:
        return "unknown"

    # Validate selects_from references existing node type
    node_types = set(n.node_type for n in graph.nodes)
    if selector.selects_from not in node_types:
        return "invalid"

    if selector.mode == "by_tags" and not selector.allowed_tags:
        return "invalid"

    if selector.mode == "by_list":
        if not selector.allowed_ids:
            return "invalid"
        # Validate IDs reference existing nodes of correct type
        valid_ids = set(
            n.node_id for n in graph.nodes
            if n.node_type == selector.selects_from
        )
        if not all(id in valid_ids for id in selector.allowed_ids):
            return "invalid"

    if selector.mode == "all":
        return "unrestricted"
    return "scoped"


def get_accessible_downstream_nodes(edge: GraphEdge, graph: GraphState) -> list[GraphNode]:
    """
    Get accessible downstream nodes based on access selector.
    Returns nodes of selects_from type that are direct children of edge.to_node_id.
    """
    selector = edge.access_selector
    if not selector:
        return []

    if selector.mode not in ["all", "by_tags", "by_list"]:
        return []

    # Get candidates: direct children of selects_from type
    candidates = [
        n for n in graph.nodes
        for e in graph.edges
        if e.from_node_id == edge.to_node_id and e.to_node_id == n.node_id
        and n.node_type == selector.selects_from
    ]

    if selector.mode == "all":
        return candidates

    if selector.mode == "by_tags":
        # OR semantics: matches ANY of the specified tags
        return [
            n for n in candidates
            if n.tags and any(tag in selector.allowed_tags for tag in n.tags)
        ]

    if selector.mode == "by_list":
        return [n for n in candidates if n.node_id in selector.allowed_ids]

    return []


# ============================================================================
# Predicate Evaluation
# ============================================================================


def resolve_context_predicate(
    context: str,
    predicate_key: str,
    self_obj: dict,
    edge_obj: dict,
    to_obj: dict,
    from_obj: dict,
) -> Any:
    """
    Resolve a predicate value from a context-bound reference.

    In the object-centric model, properties belong to objects (nodes) or edges.
    Context determines which object's properties to resolve.

    Args:
        context: One of "self", "from", "to", "edge"
        predicate_key: The predicate key to resolve
        self_obj: The self object (node or edge depending on target.kind)
        edge_obj: The edge object (for edge targets)
        to_obj: The to node (for edge targets)
        from_obj: The from node (for edge targets)

    Returns:
        The predicate value, or None if not found
    """
    context_map = {
        "self": self_obj,
        "edge": edge_obj,
        "to": to_obj,
        "from": from_obj,
    }

    obj = context_map.get(context)
    if not obj:
        return None

    return obj.get("predicate_values", {}).get(predicate_key)


def build_context_objects(
    target_kind: str,
    self_obj: dict = None,
    edge_obj: dict = None,
    to_obj: dict = None,
    from_obj: dict = None,
) -> dict[str, dict]:
    """
    Build context objects dict for property resolution.

    Args:
        target_kind: "node" or "edge"
        self_obj: For node targets, the node. For edge targets, the edge.
        edge_obj: For edge targets, the edge.
        to_obj: For edge targets, the target node.
        from_obj: For edge targets, the source node.

    Returns:
        Dict with keys "self", "from", "to", "edge" mapping to context objects
    """
    if target_kind == "node":
        return {
            "self": self_obj or {},
            "from": {},
            "to": {},
            "edge": {},
        }

    # Edge target
    return {
        "self": self_obj or {},
        "edge": edge_obj or {},
        "to": to_obj or {},
        "from": from_obj or {},
    }


def strip_scope_prefix(key: str) -> str:
    """Strip scope prefix from predicate key."""
    prefixes = ["self.", "from.", "to.", "edge."]
    for prefix in prefixes:
        if key.startswith(prefix):
            return key[len(prefix):]
    return key


def _condition_to_str(condition: dict) -> str:
    """Convert a condition dict to a readable string for synthetic predicate keys."""
    if "eq" in condition:
        eq = condition["eq"]
        return f"{eq.get('key', '')} == {eq.get('value', '')}"
    if "in" in condition:
        in_ref = condition["in"]
        return f"{in_ref.get('key', '')} in {in_ref.get('values', [])}"
    # Simple {key: value} format
    for k, v in condition.items():
        return f"{k} == {v}"
    return str(condition)


def evaluate_predicate_ref(
    ref: str | dict,
    predicate_values: dict[str, Any]
) -> tuple[bool, str]:
    """
    Evaluate a single predicate reference.

    Supports string formats:
      "self.key == VALUE" / "key == VALUE"  — equality
      "self.key != VALUE" / "key != VALUE"  — inequality
      "self.key in [A, B]"                  — membership
      "self.key"                            — boolean (value is True)

    Returns:
        Tuple of (is_satisfied, key)
    """
    if isinstance(ref, str):
        # Parse "key in [A, B, ...]"
        in_match = re.match(r'^([\w.]+)\s+in\s+\[(.+)]$', ref)
        if in_match:
            key_part = in_match.group(1)
            expected = [v.strip() for v in in_match.group(2).split(",")]
            actual = predicate_values.get(key_part)
            if actual is None:
                actual = predicate_values.get(strip_scope_prefix(key_part))
            return actual in expected, key_part

        # Parse "key == VALUE" or "key != VALUE"
        eq_match = re.match(r'^([\w.]+)\s*(==|!=)\s*(.+)$', ref)
        if eq_match:
            key_part = eq_match.group(1)
            op = eq_match.group(2)
            expected = eq_match.group(3).strip()
            actual = predicate_values.get(key_part)
            if actual is None:
                actual = predicate_values.get(strip_scope_prefix(key_part))
            return (actual != expected if op == "!=" else actual == expected), key_part

        # Boolean: key must be True
        if ref in predicate_values:
            value = predicate_values[ref]
            return value is True, ref
        key = strip_scope_prefix(ref)
        value = predicate_values.get(key)
        return value is True, key

    if isinstance(ref, dict):
        # Handle nested combinators inside all_of/any_of/none_of leaves
        if any(c in ref for c in ("all_of", "any_of", "none_of")):
            ok, reason = evaluate_applicability_condition(ref, predicate_values)
            return ok, reason or "nested condition"

        # Handle { has_edge_to: { scope: "to", condition: {...} } } format
        if "has_edge_to" in ref and isinstance(ref["has_edge_to"], dict):
            het = ref["has_edge_to"]
            scope = het.get("scope", "to")
            condition = het.get("condition", {})
            # Build synthetic key from scope + condition
            # e.g. "to.has_edge_to(data_sensitivity == SENSITIVE)"
            cond_str = _condition_to_str(condition)
            synthetic_key = f"{scope}.has_edge_to({cond_str})"
            value = predicate_values.get(synthetic_key, False)
            return value is True, synthetic_key

        # Handle { eq: { key: "...", value: "..." } } format
        if "eq" in ref and isinstance(ref["eq"], dict):
            eq = ref["eq"]
            original_key = eq.get("key", "")
            expected = eq.get("value")
            # Try with original key first (for scoped predicates)
            if original_key in predicate_values:
                actual = predicate_values[original_key]
                return actual == expected, original_key
            # Fall back to stripped key
            key = strip_scope_prefix(original_key)
            actual = predicate_values.get(key)
            return actual == expected, key

        # Handle { neq: { key: "...", value: "..." } } format
        if "neq" in ref and isinstance(ref["neq"], dict):
            neq = ref["neq"]
            original_key = neq.get("key", "")
            expected = neq.get("value")
            if original_key in predicate_values:
                actual = predicate_values[original_key]
                return actual != expected, original_key
            key = strip_scope_prefix(original_key)
            actual = predicate_values.get(key)
            return actual != expected, key

        # Handle { in: { key: "...", values: [...] } } format
        if "in" in ref and isinstance(ref["in"], dict):
            in_ref = ref["in"]
            original_key = in_ref.get("key", "")
            expected_values = in_ref.get("values", [])
            # Try with original key first
            if original_key in predicate_values:
                actual = predicate_values[original_key]
                return actual in expected_values, original_key
            # Fall back to stripped key
            key = strip_scope_prefix(original_key)
            actual = predicate_values.get(key)
            return actual in expected_values, key

        # Simple object format { key: value }
        keys = list(ref.keys())
        if keys:
            original_key = keys[0]
            expected = ref[original_key]
            # Try with original key first
            if original_key in predicate_values:
                actual = predicate_values[original_key]
                return actual == expected, original_key
            # Fall back to stripped key
            key = strip_scope_prefix(original_key)
            actual = predicate_values.get(key)
            return actual == expected, key

    return False, "unknown"


def evaluate_applicability_condition(
    condition: dict | None,
    predicate_values: dict[str, Any]
) -> tuple[bool, str | None]:
    """
    Evaluate an applicability condition against predicate values.

    Returns:
        Tuple of (is_applicable, reason)
    """
    if not condition:
        return True, None

    all_of = condition.get("all_of", [])
    any_of = condition.get("any_of", [])
    none_of = condition.get("none_of", [])

    reasons = []

    # Check all_of - all must be satisfied
    if all_of:
        for item in all_of:
            satisfied, key = evaluate_predicate_ref(item, predicate_values)
            if not satisfied:
                return False, f"'{key}' is not satisfied"
            reasons.append(f"'{key}' is true")

    # Check any_of - at least one must be satisfied
    if any_of:
        any_satisfied = False
        for item in any_of:
            satisfied, key = evaluate_predicate_ref(item, predicate_values)
            if satisfied:
                any_satisfied = True
                reasons.append(f"'{key}' is true (any_of)")
                break
        if not any_satisfied:
            return False, "No 'any_of' conditions satisfied"

    # Check none_of - none should be satisfied
    if none_of:
        for item in none_of:
            satisfied, key = evaluate_predicate_ref(item, predicate_values)
            if satisfied:
                return False, f"'{key}' should not be true"

    reason = "; ".join(reasons) if reasons else None
    return True, reason


# ============================================================================
# Target Matching
# ============================================================================


def node_matches_target(node_type: str, target: dict) -> bool:
    """Check if a node matches a threat target specification."""
    if target.get("kind") != "node":
        return False

    node_types = target.get("node_types")
    if not node_types:
        return True

    return node_type in node_types


def edge_matches_target(from_type: str, to_type: str, target: dict) -> bool:
    """Check if an edge matches a threat target specification."""
    if target.get("kind") != "edge":
        return False

    from_types = target.get("from_node_types")
    if from_types and from_type not in from_types:
        return False

    to_types = target.get("to_node_types")
    if to_types and to_type not in to_types:
        return False

    return True


# ============================================================================
# Matched Conditions Builder
# ============================================================================


def _extract_keys(condition: Any) -> list[str]:
    """Recursively walk an applicability tree and yield original predicate keys (with scope prefix preserved)."""
    keys: list[str] = []
    if not condition:
        return keys

    if isinstance(condition, str):
        in_match = re.match(r"^([\w.]+)\s+in\s+\[", condition)
        if in_match:
            keys.append(in_match.group(1))
            return keys
        eq_match = re.match(r"^([\w.]+)\s*(==|!=)", condition)
        if eq_match:
            keys.append(eq_match.group(1))
            return keys
        keys.append(condition)
        return keys

    if isinstance(condition, dict):
        for combinator in ("all_of", "any_of", "none_of"):
            for item in condition.get(combinator, []):
                keys.extend(_extract_keys(item))

        for op in ("eq", "neq", "in"):
            if op in condition and isinstance(condition[op], dict):
                k = condition[op].get("key")
                if k:
                    keys.append(k)

        if "has_edge_to" in condition and isinstance(condition["has_edge_to"], dict):
            het = condition["has_edge_to"]
            scope = het.get("scope", "to")
            cond_str = _condition_to_str(het.get("condition", {}))
            keys.append(f"{scope}.has_edge_to({cond_str})")

        # Simple {key: value} format — only when no combinator/op matched
        if not any(k in condition for k in ("all_of", "any_of", "none_of", "eq", "neq", "in", "has_edge_to")):
            for k in condition.keys():
                keys.append(k)
                break

    return keys


def _detect_scope(key: str, target_kind: str) -> str:
    if key.startswith("from."):
        return "from"
    if key.startswith("to."):
        return "to"
    if key.startswith("edge."):
        return "edge"
    if key.startswith("self."):
        return "self"
    return "edge" if target_kind == "edge" else "self"


def build_matched_conditions(
    applicability: dict | None,
    predicate_values: dict[str, Any],
    predicates: dict[str, Any],  # Predicate DB records by key
    target_id: str,
    target_name: str,
    target_kind: str = "node",
    from_node: GraphNode | None = None,
    to_node: GraphNode | None = None,
) -> list[dict]:
    """Build human-readable matched conditions from applicability rules.

    For edge targets, attributes scope (from/to/edge) and substitutes the
    actual side-node id/name so the explanation pinpoints which component
    of the connection contributed each predicate value.
    """
    if not applicability:
        return []

    conditions = []
    processed = set()

    for original_key in _extract_keys(applicability):
        clean_key = strip_scope_prefix(original_key)
        scope = _detect_scope(original_key, target_kind)
        dedup = (clean_key, scope)
        if dedup in processed:
            continue
        processed.add(dedup)

        value = predicate_values.get(original_key)
        if value is None:
            value = predicate_values.get(clean_key)
        if value is None:
            continue

        if scope == "from" and from_node is not None:
            subject_id, subject_name = from_node.node_id, from_node.name
        elif scope == "to" and to_node is not None:
            subject_id, subject_name = to_node.node_id, to_node.name
        else:
            subject_id, subject_name = target_id, target_name

        predicate = predicates.get(clean_key)
        conditions.append({
            "predicate_key": clean_key,
            "description": predicate.get("description", clean_key) if predicate else clean_key,
            "node_id": subject_id,
            "node_name": subject_name,
            "value": value,
            "scope": scope,
        })

    return conditions


# ============================================================================
# One-hop lookup: has_edge_to
# ============================================================================


def compute_has_edge_to_predicates(
    edge: GraphEdge,
    graph: GraphState,
) -> dict[str, bool]:
    """Compute synthetic has_edge_to() predicates for an edge.

    For edge E (from=A, to=B), checks:
    - from.has_edge_to(...): does A have an edge to some node matching condition?
    - to.has_edge_to(...): does B have an edge to some node matching condition?

    Returns a flat dict of synthetic_key -> bool.
    We pre-compute for ALL reachable downstream predicates to support any condition.
    """
    result: dict[str, bool] = {}

    node_map = {n.node_id: n for n in graph.nodes}

    # For each scope (from, to), find adjacent edges and build synthetic predicates
    for scope, node_id in [("from", edge.from_node_id), ("to", edge.to_node_id)]:
        # Find all edges where node_id is the source
        for other_edge in graph.edges:
            if other_edge.from_node_id != node_id:
                continue
            target_node = node_map.get(other_edge.to_node_id)
            if not target_node:
                continue
            # For each predicate value on the downstream node, create a synthetic entry
            for key, value in target_node.predicate_values.items():
                if value is True:
                    synthetic_key = f"{scope}.has_edge_to({key})"
                    result[synthetic_key] = True
                elif isinstance(value, str):
                    synthetic_key = f"{scope}.has_edge_to({key} == {value})"
                    result[synthetic_key] = True

    return result


# ============================================================================
# Main Analysis Function
# ============================================================================


async def analyze_graph(
    graph: GraphState,
    threats: list[dict],  # List of threat dicts with cases
    predicates: dict[str, Any],  # Predicate DB records by key
    controls: dict[str, Any],  # Control DB records by id
) -> AnalysisResult:
    """
    Analyze a graph state against a threat library.

    Args:
        graph: The product graph (nodes, edges, predicate values)
        threats: List of threats with their cases from DB
        predicates: Predicate definitions from DB
        controls: Control definitions from DB

    Returns:
        AnalysisResult with applicable threats and controls
    """
    applicable_threats = []

    # Build node lookups
    node_types = {n.node_id: n.node_type for n in graph.nodes}
    node_names = {n.node_id: n.name for n in graph.nodes}

    for threat in threats:
        for case in threat.get("cases", []):
            target = case.get("target", {})
            target_kind = target.get("kind")

            # Evaluate against nodes
            if target_kind == "node":
                for node in graph.nodes:
                    if not node_matches_target(node.node_type, target):
                        continue

                    is_applicable, reason = evaluate_applicability_condition(
                        case.get("applicability"),
                        node.predicate_values
                    )

                    if is_applicable:
                        matched_conditions = build_matched_conditions(
                            case.get("applicability"),
                            node.predicate_values,
                            predicates,
                            node.node_id,
                            node.name,
                            target_kind="node",
                        )

                        raw_controls = case.get("required_controls", [])
                        control_ids = [rc["control_id"] if isinstance(rc, dict) else rc for rc in raw_controls]

                        applicable_threats.append(AssessmentMatch(
                            threat_id=threat["id"],
                            threat_title=threat.get("title"),
                            threat_description=threat.get("description"),
                            case_id=case["id"],
                            case_title=case.get("title"),
                            case_description=case.get("description"),
                            target_kind="node",
                            target_id=node.node_id,
                            target_name=node.name,
                            required_controls=control_ids,
                            reason=reason,
                            matched_conditions=matched_conditions,
                        ))

            # Evaluate against edges
            if target_kind == "edge":
                for edge in graph.edges:
                    from_type = node_types.get(edge.from_node_id, "")
                    to_type = node_types.get(edge.to_node_id, "")
                    from_name = node_names.get(edge.from_node_id, edge.from_node_id)
                    to_name = node_names.get(edge.to_node_id, edge.to_node_id)
                    edge_name = edge.name or f"{from_name} → {to_name}"

                    if not edge_matches_target(from_type, to_type, target):
                        continue

                    # Build predicate values with scoped access
                    predicate_values = dict(edge.predicate_values)

                    # Add from/to node predicates with scope prefix
                    from_node = next((n for n in graph.nodes if n.node_id == edge.from_node_id), None)
                    to_node = next((n for n in graph.nodes if n.node_id == edge.to_node_id), None)

                    if from_node:
                        for k, v in from_node.predicate_values.items():
                            predicate_values[f"from.{k}"] = v
                    if to_node:
                        for k, v in to_node.predicate_values.items():
                            predicate_values[f"to.{k}"] = v

                    # Add access selector predicates
                    selector = edge.access_selector
                    if selector:
                        status = get_access_scope_status(edge, graph)
                        predicate_values["has_access_selector"] = True
                        predicate_values["access_is_unrestricted"] = status == "unrestricted"
                        predicate_values["access_is_scoped"] = status == "scoped"

                        if status in ["unrestricted", "scoped"]:
                            accessible = get_accessible_downstream_nodes(edge, graph)
                            predicate_values["access_scope_count"] = len(accessible)
                    else:
                        predicate_values["has_access_selector"] = False
                        predicate_values["access_is_unrestricted"] = False
                        predicate_values["access_is_scoped"] = False

                    # Add has_edge_to synthetic predicates (one-hop lookup)
                    has_edge_to_preds = compute_has_edge_to_predicates(edge, graph)
                    predicate_values.update(has_edge_to_preds)

                    is_applicable, reason = evaluate_applicability_condition(
                        case.get("applicability"),
                        predicate_values
                    )

                    if is_applicable:
                        matched_conditions = build_matched_conditions(
                            case.get("applicability"),
                            predicate_values,
                            predicates,
                            edge.edge_id,
                            edge_name,
                            target_kind="edge",
                            from_node=from_node,
                            to_node=to_node,
                        )

                        raw_controls = case.get("required_controls", [])
                        control_ids = [rc["control_id"] if isinstance(rc, dict) else rc for rc in raw_controls]

                        applicable_threats.append(AssessmentMatch(
                            threat_id=threat["id"],
                            threat_title=threat.get("title"),
                            threat_description=threat.get("description"),
                            case_id=case["id"],
                            case_title=case.get("title"),
                            case_description=case.get("description"),
                            target_kind="edge",
                            target_id=edge.edge_id,
                            target_name=edge_name,
                            required_controls=control_ids,
                            reason=reason,
                            matched_conditions=matched_conditions,
                        ))

    # Build unique controls lookup
    unique_controls = set()
    for t in applicable_threats:
        unique_controls.update(t.required_controls)

    controls_details = {}
    for ctrl_id in unique_controls:
        ctrl = controls.get(ctrl_id)
        if ctrl:
            controls_details[ctrl_id] = ControlSummary(
                control_id=ctrl_id,
                title=ctrl.get("title"),
                description=ctrl.get("description"),
                control_type=ctrl.get("control_type"),
                requirement_level=ctrl.get("requirement_level"),
                implementations=ctrl.get("implementations"),
                complexity=ctrl.get("complexity"),
            )

    # Calculate summary
    unique_threats = set(t.threat_id for t in applicable_threats)
    by_kind = {"node": 0, "edge": 0}
    for t in applicable_threats:
        kind = t.target_kind
        if kind in by_kind:
            by_kind[kind] += 1

    return AnalysisResult(
        applicable_threats=applicable_threats,
        controls=controls_details,
        summary=AnalysisSummary(
            applicable_threat_count=len(unique_threats),
            unique_controls_count=len(unique_controls),
            by_target_kind=by_kind,
        )
    )
