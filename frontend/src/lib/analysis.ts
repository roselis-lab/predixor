// predixor/src/lib/analysis.ts
/**
 * Client-side threat analysis engine.
 * Evaluates threats against the current graph state.
 */

import type {
  GraphState,
  Threat,
  ThreatCase,
  ThreatTarget,
  ImpactAnalysis,
  ApplicableThreat,
  ControlStatus,
  PredicateDefinition,
  MatchedCondition,
  Node,
  RiskLevel,
} from "./types";
import {
  getAccessScopeStatus,
  getAccessibleDownstreamNodes,
} from "./access-selector";
import { getRiskLevel } from "./risk-level";

// ============================================================================
// Types
// ============================================================================

export interface AnalysisResult {
  applicable_threats: ApplicableThreatResult[];
  summary: {
    applicable_threat_count: number;
    deployable_controls: number;
    gaps: number;
  };
}

export interface ApplicableThreatResult {
  threat_id: string;
  case_id: string;
  target_kind: "node" | "edge";
  target_id: string;
  matched: boolean;
  required_controls: string[];
  reason?: string;
  matched_conditions: MatchedCondition[];
  risk_level: RiskLevel;
}

// ============================================================================
// Predicate Evaluation
// ============================================================================

/**
 * Build a lookup map of predicate values for a target (node or edge).
 */
function getPredicateValues(
  targetId: string,
  nodePredicateValues: GraphState["node_predicate_values"],
  edgePredicateValues: GraphState["edge_predicate_values"]
): Record<string, boolean | string | number> {
  const values: Record<string, boolean | string | number> = {};

  // Add node predicate values
  for (const pv of nodePredicateValues) {
    if (pv.node_id === targetId) {
      values[pv.predicate_key] = pv.predicate_value;
    }
  }

  // Add edge predicate values
  for (const pv of edgePredicateValues) {
    if (pv.edge_id === targetId) {
      values[pv.predicate_key] = pv.predicate_value;
    }
  }

  return values;
}

/**
 * Evaluate an applicability condition against predicate values.
 * Returns [is_applicable, reason]
 */
export function evaluateApplicabilityCondition(
  condition: ThreatCase["applicability"],
  predicateValues: Record<string, boolean | string | number>
): [boolean, string | undefined] {
  if (!condition) {
    return [true, undefined];
  }

  const { all_of, any_of, none_of } = condition;
  const reasons: string[] = [];

  // Check all_of - all must be satisfied
  if (all_of && all_of.length > 0) {
    for (const item of all_of) {
      const [satisfied, key] = evaluatePredicateRef(item, predicateValues);
      if (!satisfied) {
        return [false, `'${key}' is not satisfied`];
      }
      reasons.push(`'${key}' is true`);
    }
  }

  // Check any_of - at least one must be satisfied
  if (any_of && any_of.length > 0) {
    let anySatisfied = false;
    for (const item of any_of) {
      const [satisfied, key] = evaluatePredicateRef(item, predicateValues);
      if (satisfied) {
        anySatisfied = true;
        reasons.push(`'${key}' is true (any_of)`);
        break;
      }
    }
    if (!anySatisfied) {
      return [false, "No 'any_of' conditions satisfied"];
    }
  }

  // Check none_of - none should be satisfied
  if (none_of && none_of.length > 0) {
    for (const item of none_of) {
      const [satisfied, key] = evaluatePredicateRef(item, predicateValues);
      if (satisfied) {
        return [false, `'${key}' should not be true`];
      }
    }
  }

  const reason = reasons.length > 0 ? reasons.join("; ") : undefined;
  return [true, reason];
}

/**
 * Strip scope prefix from a predicate key.
 * "self.accepts_user_input" -> "accepts_user_input"
 * "from.some_predicate" -> "some_predicate"
 * "accepts_user_input" -> "accepts_user_input" (no prefix)
 */
function stripScopePrefix(key: string): string {
  const scopePrefixes = ["self.", "from.", "to.", "edge."];
  for (const prefix of scopePrefixes) {
    if (key.startsWith(prefix)) {
      return key.slice(prefix.length);
    }
  }
  return key;
}

/**
 * Compute synthetic has_edge_to() predicates for an edge.
 * For edge E (from=A, to=B), checks downstream nodes reachable from A or B.
 */
function computeHasEdgeToPredicates(
  edge: { from_node_id: string; to_node_id: string },
  state: GraphState
): Record<string, boolean> {
  const result: Record<string, boolean> = {};

  const nodeMap = new Map(state.nodes.map(n => [n.node_id, n]));

  for (const [scope, nodeId] of [["from", edge.from_node_id], ["to", edge.to_node_id]] as const) {
    for (const otherEdge of state.edges) {
      if (otherEdge.from_node_id !== nodeId) continue;
      const targetNode = nodeMap.get(otherEdge.to_node_id);
      if (!targetNode) continue;

      // Get downstream node's predicate values
      const downstreamValues = getPredicateValues(
        targetNode.node_id,
        state.node_predicate_values,
        state.edge_predicate_values
      );

      for (const [key, value] of Object.entries(downstreamValues)) {
        if (value === true) {
          result[`${scope}.has_edge_to(${key})`] = true;
        } else if (typeof value === "string") {
          result[`${scope}.has_edge_to(${key} == ${value})`] = true;
        }
      }
    }
  }

  return result;
}

/**
 * Convert a condition dict to a readable string for synthetic predicate keys.
 */
function conditionToStr(condition: Record<string, unknown>): string {
  if ("eq" in condition && typeof condition.eq === "object" && condition.eq !== null) {
    const eq = condition.eq as { key?: string; value?: unknown };
    return `${eq.key || ""} == ${eq.value || ""}`;
  }
  if ("in" in condition && typeof condition.in === "object" && condition.in !== null) {
    const inRef = condition.in as { key?: string; values?: unknown[] };
    return `${inRef.key || ""} in ${JSON.stringify(inRef.values || [])}`;
  }
  // Simple {key: value} format
  for (const [k, v] of Object.entries(condition)) {
    return `${k} == ${v}`;
  }
  return JSON.stringify(condition);
}

/**
 * Recursively extract original predicate keys from an applicability tree
 * (preserving scope prefixes like from./to./edge./self.).
 */
function extractKeys(condition: unknown): string[] {
  const keys: string[] = [];
  if (!condition) return keys;

  if (typeof condition === "string") {
    const inMatch = condition.match(/^([\w.]+)\s+in\s+\[/);
    if (inMatch) { keys.push(inMatch[1]); return keys; }
    const eqMatch = condition.match(/^([\w.]+)\s*(==|!=)/);
    if (eqMatch) { keys.push(eqMatch[1]); return keys; }
    keys.push(condition);
    return keys;
  }

  if (typeof condition === "object" && condition !== null) {
    const c = condition as Record<string, unknown>;
    for (const combinator of ["all_of", "any_of", "none_of"] as const) {
      const items = c[combinator];
      if (Array.isArray(items)) {
        for (const item of items) keys.push(...extractKeys(item));
      }
    }
    for (const op of ["eq", "neq", "in"] as const) {
      const opVal = c[op];
      if (opVal && typeof opVal === "object") {
        const k = (opVal as { key?: string }).key;
        if (k) keys.push(k);
      }
    }
    if (c.has_edge_to && typeof c.has_edge_to === "object") {
      const het = c.has_edge_to as { scope?: string; condition?: Record<string, unknown> };
      const scope = het.scope || "to";
      const condStr = conditionToStr(het.condition || {});
      keys.push(`${scope}.has_edge_to(${condStr})`);
    }
    const isCombinatorOrOp = ["all_of", "any_of", "none_of", "eq", "neq", "in", "has_edge_to"]
      .some(k => k in c);
    if (!isCombinatorOrOp) {
      for (const k of Object.keys(c)) { keys.push(k); break; }
    }
  }

  return keys;
}

function detectScope(key: string, targetKind: "node" | "edge"): "self" | "from" | "to" | "edge" {
  if (key.startsWith("from.")) return "from";
  if (key.startsWith("to.")) return "to";
  if (key.startsWith("edge.")) return "edge";
  if (key.startsWith("self.")) return "self";
  return targetKind === "edge" ? "edge" : "self";
}

interface ScopeNode { node_id: string; name: string; }

/**
 * Build human-readable matched conditions from applicability rules.
 *
 * For edge targets, attributes scope (from/to/edge) and substitutes the
 * actual side-node id/name so the explanation pinpoints which component
 * of the connection contributed each predicate value.
 */
function buildMatchedConditions(
  applicability: ThreatCase["applicability"],
  predicateValues: Record<string, boolean | string | number>,
  predicates: Map<string, PredicateDefinition>,
  targetId: string,
  targetName: string,
  targetKind: "node" | "edge" = "node",
  fromNode?: ScopeNode,
  toNode?: ScopeNode,
): MatchedCondition[] {
  if (!applicability) return [];

  const conditions: MatchedCondition[] = [];
  const processed = new Set<string>();

  for (const originalKey of extractKeys(applicability)) {
    const cleanKey = stripScopePrefix(originalKey);
    const scope = detectScope(originalKey, targetKind);
    const dedup = `${cleanKey}::${scope}`;
    if (processed.has(dedup)) continue;
    processed.add(dedup);

    let value = predicateValues[originalKey];
    if (value === undefined) value = predicateValues[cleanKey];
    if (value === undefined) continue;

    let subjectId = targetId;
    let subjectName = targetName;
    if (scope === "from" && fromNode) {
      subjectId = fromNode.node_id;
      subjectName = fromNode.name;
    } else if (scope === "to" && toNode) {
      subjectId = toNode.node_id;
      subjectName = toNode.name;
    }

    const predicate = predicates.get(cleanKey);
    conditions.push({
      predicate_key: cleanKey,
      description: predicate?.description || cleanKey,
      node_id: subjectId,
      node_name: subjectName,
      value: typeof value === "boolean" ? value : String(value),
      scope,
    });
  }

  return conditions;
}

/**
 * Evaluate a single predicate reference.
 * Returns [is_satisfied, key]
 */
function evaluatePredicateRef(
  ref: string | Record<string, unknown>,
  predicateValues: Record<string, boolean | string | number>
): [boolean, string] {
  if (typeof ref === "string") {
    const key = stripScopePrefix(ref);

    // Pattern: "key in [VALUE1, VALUE2]"
    const inMatch = key.match(/^(.+?)\s+in\s+\[([^\]]+)\]$/);
    if (inMatch) {
      const predKey = inMatch[1].trim();
      const values = inMatch[2].split(",").map((v) => v.trim());
      const actualValue = predicateValues[predKey];
      return [values.includes(String(actualValue)), predKey];
    }

    // Pattern: "key != VALUE"
    const neqMatch = key.match(/^(.+?)\s+!=\s+(.+)$/);
    if (neqMatch) {
      const predKey = neqMatch[1].trim();
      const expected = neqMatch[2].trim();
      const actualValue = predicateValues[predKey];
      return [actualValue !== undefined && String(actualValue) !== expected, predKey];
    }

    // Pattern: "key == VALUE"
    const eqMatch = key.match(/^(.+?)\s+==\s+(.+)$/);
    if (eqMatch) {
      const predKey = eqMatch[1].trim();
      const expected = eqMatch[2].trim();
      const actualValue = predicateValues[predKey];
      return [String(actualValue) === expected, predKey];
    }

    // Simple boolean check
    const value = predicateValues[key];
    return [value === true, key];
  } else if (typeof ref === "object" && ref !== null) {
    // Handle nested combinators inside all_of/any_of/none_of leaves
    if ("all_of" in ref || "any_of" in ref || "none_of" in ref) {
      const [ok, reason] = evaluateApplicabilityCondition(
        ref as ThreatCase["applicability"],
        predicateValues
      );
      return [ok, reason || "nested condition"];
    }
    // Handle { has_edge_to: { scope: "to", condition: {...} } } format
    if ("has_edge_to" in ref && typeof ref.has_edge_to === "object" && ref.has_edge_to !== null) {
      const het = ref.has_edge_to as { scope?: string; condition?: Record<string, unknown> };
      const scope = het.scope || "to";
      const condition = het.condition || {};
      const condStr = conditionToStr(condition);
      const syntheticKey = `${scope}.has_edge_to(${condStr})`;
      const value = predicateValues[syntheticKey];
      return [value === true, syntheticKey];
    }
    // Complex condition like { eq: { key: "...", value: "..." } }
    if ("eq" in ref && typeof ref.eq === "object" && ref.eq !== null) {
      const eq = ref.eq as { key?: string; value?: unknown };
      if (eq.key && "value" in eq) {
        const key = stripScopePrefix(eq.key);
        const actualValue = predicateValues[key];
        return [actualValue === eq.value, key];
      }
    }
    // Fallback: check if any key matches
    const keys = Object.keys(ref);
    if (keys.length > 0) {
      const key = stripScopePrefix(keys[0]);
      const expectedValue = ref[keys[0]];
      const actualValue = predicateValues[key];
      return [actualValue === expectedValue, key];
    }
  }
  return [false, "unknown"];
}

// ============================================================================
// Target Matching
// ============================================================================

/**
 * Check if a node matches a threat target specification.
 */
function nodeMatchesTarget(
  nodeType: string,
  target: ThreatTarget
): boolean {
  if (target.kind !== "node") {
    return false;
  }

  // If no object_type_ids specified, all nodes match
  if (!target.object_type_ids || target.object_type_ids.length === 0) {
    return true;
  }

  return target.object_type_ids.includes(nodeType as never);
}

/**
 * Check if an edge matches a threat target specification.
 */
function edgeMatchesTarget(
  fromNodeType: string,
  toNodeType: string,
  target: ThreatTarget
): boolean {
  if (target.kind !== "edge") {
    return false;
  }

  // Check from_object_type_ids if specified
  if (target.from_object_type_ids && target.from_object_type_ids.length > 0) {
    if (!target.from_object_type_ids.includes(fromNodeType as never)) {
      return false;
    }
  }

  // Check to_object_type_ids if specified
  if (target.to_object_type_ids && target.to_object_type_ids.length > 0) {
    if (!target.to_object_type_ids.includes(toNodeType as never)) {
      return false;
    }
  }

  return true;
}

/**
 * Build the full predicate-values dict for a single target as analyzeGraphState
 * would for evaluation. Mirrors the per-target logic in the analyze loop.
 *
 * For node targets: stored predicate values for that node.
 * For edge targets: edge-level predicates + scoped from./to. node predicates +
 * access selector predicates + has_edge_to(...) computed predicates.
 *
 * Used by suggesters to do an O(conditions) "would case still match?" check
 * without paying for a full analyzeGraphState run per candidate.
 */
export function buildPredicateValuesForTarget(
  state: GraphState,
  targetKind: "node" | "edge",
  targetId: string,
): Record<string, boolean | string | number> {
  if (targetKind === "node") {
    return getPredicateValues(targetId, state.node_predicate_values, state.edge_predicate_values);
  }
  const edge = state.edges.find((e) => e.edge_id === targetId);
  if (!edge) return {};
  const predicateValues = getPredicateValues(
    targetId,
    state.node_predicate_values,
    state.edge_predicate_values,
  );
  const fromVals = getPredicateValues(
    edge.from_node_id,
    state.node_predicate_values,
    state.edge_predicate_values,
  );
  const toVals = getPredicateValues(
    edge.to_node_id,
    state.node_predicate_values,
    state.edge_predicate_values,
  );
  for (const [k, v] of Object.entries(fromVals)) predicateValues[`from.${k}`] = v;
  for (const [k, v] of Object.entries(toVals)) predicateValues[`to.${k}`] = v;
  if (edge.access_selector) {
    const status = getAccessScopeStatus(edge, state);
    predicateValues["has_access_selector"] = true;
    predicateValues["access_is_unrestricted"] = status === "unrestricted";
    predicateValues["access_is_scoped"] = status === "scoped";
    if (status === "unrestricted" || status === "scoped") {
      const accessible = getAccessibleDownstreamNodes(edge, state);
      predicateValues["access_scope_count"] = accessible?.length ?? 0;
    }
  } else {
    predicateValues["has_access_selector"] = false;
    predicateValues["access_is_unrestricted"] = false;
    predicateValues["access_is_scoped"] = false;
  }
  Object.assign(predicateValues, computeHasEdgeToPredicates(edge, state));
  return predicateValues;
}

// ============================================================================
// Main Analysis Function
// ============================================================================

/**
 * Analyze a graph state against a threat library.
 * Returns applicable threats with their targets and required controls.
 */
export function analyzeGraphState(
  state: GraphState,
  threats: Threat[],
  predicates: PredicateDefinition[]
): AnalysisResult {
  const applicableThreats: ApplicableThreatResult[] = [];

  // Build node type lookup
  const nodeTypes = new Map<string, string>();
  const nodeNames = new Map<string, string>();
  for (const node of state.nodes) {
    nodeTypes.set(node.node_id, node.object_type_id);
    nodeNames.set(node.node_id, node.name);
  }

  // Build predicates lookup for descriptions
  const predicatesMap = new Map<string, PredicateDefinition>();
  for (const pred of predicates) {
    predicatesMap.set(pred.key, pred);
  }

  // Evaluate each threat
  for (const threat of threats) {
    for (const threatCase of threat.cases) {
      const target = threatCase.target;

      // Evaluate against nodes
      if (target.kind === "node") {
        for (const node of state.nodes) {
          // Check if node type matches
          if (!nodeMatchesTarget(node.object_type_id, target)) {
            continue;
          }

          // Get predicate values for this node
          const predicateValues = getPredicateValues(
            node.node_id,
            state.node_predicate_values,
            state.edge_predicate_values
          );

          // Check applicability conditions
          const [isApplicable, reason] = evaluateApplicabilityCondition(
            threatCase.applicability,
            predicateValues
          );

          if (isApplicable) {
            // Build matched conditions
            const matchedConditions = buildMatchedConditions(
              threatCase.applicability,
              predicateValues,
              predicatesMap,
              node.node_id,
              node.name,
              "node"
            );

            applicableThreats.push({
              threat_id: threat.threat_id,
              case_id: threatCase.case_id,
              target_kind: "node",
              target_id: node.node_id,
              matched: true,
              required_controls: threatCase.required_controls.map(rc => rc.control_id),
              reason,
              matched_conditions: matchedConditions,
              risk_level: getRiskLevel(threat),
            });
          }
        }
      }

      // Evaluate against edges
      if (target.kind === "edge") {
        for (const edge of state.edges) {
          const fromNodeType = nodeTypes.get(edge.from_node_id) || "";
          const toNodeType = nodeTypes.get(edge.to_node_id) || "";
          const fromNodeName = nodeNames.get(edge.from_node_id) || edge.from_node_id;
          const toNodeName = nodeNames.get(edge.to_node_id) || edge.to_node_id;
          const edgeName = edge.name || `${fromNodeName} → ${toNodeName}`;

          // Check if edge matches target
          if (!edgeMatchesTarget(fromNodeType, toNodeType, target)) {
            continue;
          }

          // Get predicate values for this edge
          const predicateValues = getPredicateValues(
            edge.edge_id,
            state.node_predicate_values,
            state.edge_predicate_values
          );

          // Also include source/target node predicates with scope prefix
          const fromPredValues = getPredicateValues(
            edge.from_node_id,
            state.node_predicate_values,
            state.edge_predicate_values
          );
          const toPredValues = getPredicateValues(
            edge.to_node_id,
            state.node_predicate_values,
            state.edge_predicate_values
          );

          // Add scoped predicates
          for (const [key, value] of Object.entries(fromPredValues)) {
            predicateValues[`from.${key}`] = value;
          }
          for (const [key, value] of Object.entries(toPredValues)) {
            predicateValues[`to.${key}`] = value;
          }

          // Add access selector predicates
          const selector = edge.access_selector;
          if (selector) {
            const status = getAccessScopeStatus(edge, state);
            predicateValues["has_access_selector"] = true;
            predicateValues["access_is_unrestricted"] = status === "unrestricted";
            predicateValues["access_is_scoped"] = status === "scoped";

            if (status === "unrestricted" || status === "scoped") {
              const accessible = getAccessibleDownstreamNodes(edge, state);
              predicateValues["access_scope_count"] = accessible?.length ?? 0;
            }
          } else {
            predicateValues["has_access_selector"] = false;
            predicateValues["access_is_unrestricted"] = false;
            predicateValues["access_is_scoped"] = false;
          }

          // Add has_edge_to synthetic predicates (one-hop lookup)
          const hasEdgeToPreds = computeHasEdgeToPredicates(edge, state);
          Object.assign(predicateValues, hasEdgeToPreds);

          // Check applicability conditions
          const [isApplicable, reason] = evaluateApplicabilityCondition(
            threatCase.applicability,
            predicateValues
          );

          if (isApplicable) {
            // Build matched conditions
            const matchedConditions = buildMatchedConditions(
              threatCase.applicability,
              predicateValues,
              predicatesMap,
              edge.edge_id,
              edgeName,
              "edge",
              { node_id: edge.from_node_id, name: fromNodeName },
              { node_id: edge.to_node_id, name: toNodeName }
            );

            applicableThreats.push({
              threat_id: threat.threat_id,
              case_id: threatCase.case_id,
              target_kind: "edge",
              target_id: edge.edge_id,
              matched: true,
              required_controls: threatCase.required_controls.map(rc => rc.control_id),
              reason,
              matched_conditions: matchedConditions,
              risk_level: getRiskLevel(threat),
            });
          }
        }
      }
    }
  }

  // Calculate summary
  const uniqueThreats = new Set(applicableThreats.map((t) => t.threat_id));
  const uniqueControls = new Set(
    applicableThreats.flatMap((t) => t.required_controls)
  );

  return {
    applicable_threats: applicableThreats,
    summary: {
      applicable_threat_count: uniqueThreats.size,
      deployable_controls: uniqueControls.size,
      gaps: applicableThreats.length, // Simplified: each unmitigated threat is a gap
    },
  };
}

/**
 * Convert AnalysisResult to ImpactAnalysis format for backward compatibility.
 */
export function toImpactAnalysis(result: AnalysisResult): ImpactAnalysis {
  return {
    timestamp: new Date().toISOString(),
    applicable_threats: result.applicable_threats.map((t) => ({
      threat_id: t.threat_id,
      case_id: t.case_id,
      target_kind: t.target_kind,
      target_id: t.target_id,
      matched: t.matched,
      required_controls: t.required_controls,
      matched_conditions: t.matched_conditions,
      risk_level: t.risk_level,
    })),
    controls_status: [], // TODO: Add control status calculation
    summary: result.summary,
  };
}
