// predixor/src/lib/access-selector.ts
/**
 * Access selector validation and reachability computation.
 */

import type { GraphState, Node, Edge, AccessSelector } from "./types";

// ============================================
// TYPES
// ============================================

export type AccessScopeStatus =
  | "unrestricted"
  | "scoped"
  | "invalid"
  | "not_applicable"
  | "unknown";

export interface AccessScopeResult {
  status: AccessScopeStatus;
  accessible_nodes: Node[] | null;
  scope_count: number | undefined;
  errors: string[];
}

// ============================================
// VALIDATION
// ============================================

/**
 * Validate an access selector configuration.
 */
export function validateSelector(
  selector: AccessSelector,
  graph: GraphState
): { valid: true } | { valid: false; errors: string[] } {
  const errors: string[] = [];

  // Get valid node types from graph (as strings for comparison)
  const validNodeTypes = new Set<string>(graph.nodes.map((n) => n.object_type_id));

  // selects_from must reference existing node type
  if (!validNodeTypes.has(selector.selects_from)) {
    errors.push(
      `selects_from "${selector.selects_from}" is not a valid node type`
    );
  }

  if (selector.mode === "by_tags") {
    if (!selector.allowed_tags?.length) {
      errors.push("by_tags requires non-empty allowed_tags");
    }
  }

  if (selector.mode === "by_list") {
    if (!selector.allowed_ids?.length) {
      errors.push("by_list requires non-empty allowed_ids");
    } else {
      // Validate IDs reference existing nodes of correct type
      const validIds = new Set(
        graph.nodes
          .filter((n) => n.object_type_id === selector.selects_from)
          .map((n) => n.node_id)
      );
      const missingIds = selector.allowed_ids.filter((id) => !validIds.has(id));
      if (missingIds.length) {
        errors.push(
          `allowed_ids references non-existent nodes: ${missingIds.join(", ")}`
        );
      }
    }
  }

  return errors.length ? { valid: false, errors } : { valid: true };
}

// ============================================
// REACHABILITY
// ============================================

/**
 * Get accessible downstream nodes based on access selector.
 * Returns null if selector is not applicable or invalid.
 */
export function getAccessibleDownstreamNodes(
  edge: Edge,
  graph: GraphState
): Node[] | null {
  const selector = edge.access_selector;
  if (!selector) return null;

  // Unknown mode
  if (!["all", "by_tags", "by_list"].includes(selector.mode)) {
    return null;
  }

  // Validate
  const validation = validateSelector(selector, graph);
  if (!validation.valid) return null;

  // Get candidates: direct children of selects_from type
  const candidates = graph.edges
    .filter((e) => e.from_node_id === edge.to_node_id)
    .map((e) => graph.nodes.find((n) => n.node_id === e.to_node_id))
    .filter((n): n is Node => n?.object_type_id === selector.selects_from);

  switch (selector.mode) {
    case "all":
      return candidates;
    case "by_tags":
      // OR semantics: matches ANY of the specified tags
      return candidates.filter((n) =>
        n.tags?.some((tag) => selector.allowed_tags!.includes(tag))
      );
    case "by_list":
      return candidates.filter((n) =>
        selector.allowed_ids!.includes(n.node_id)
      );
    default:
      return null;
  }
}

/**
 * Compute access scope status for an edge.
 */
export function getAccessScopeStatus(
  edge: Edge,
  graph: GraphState
): AccessScopeStatus {
  const selector = edge.access_selector;

  if (!selector) return "not_applicable";

  if (!["all", "by_tags", "by_list"].includes(selector.mode)) {
    return "unknown";
  }

  const validation = validateSelector(selector, graph);
  if (!validation.valid) return "invalid";

  if (selector.mode === "all") return "unrestricted";
  return "scoped";
}

/**
 * Get full access scope result for an edge.
 */
export function getAccessScope(edge: Edge, graph: GraphState): AccessScopeResult {
  const status = getAccessScopeStatus(edge, graph);
  const errors: string[] =
    status === "invalid" && edge.access_selector
      ? (() => {
          const v = validateSelector(edge.access_selector, graph);
          return v.valid ? [] : v.errors;
        })()
      : [];

  if (status === "unrestricted" || status === "scoped") {
    const accessible = getAccessibleDownstreamNodes(edge, graph);
    return {
      status,
      accessible_nodes: accessible,
      scope_count: accessible?.length,
      errors: [],
    };
  }

  return {
    status,
    accessible_nodes: null,
    scope_count: undefined,
    errors,
  };
}

// ============================================
// BADGE HELPERS
// ============================================

/**
 * Get badge text for access selector.
 */
export function getAccessBadgeText(selector?: AccessSelector): string {
  if (!selector) return "";

  switch (selector.mode) {
    case "all":
      return "ALL";
    case "by_tags":
      return `TAGS(${selector.allowed_tags?.length || 0})`;
    case "by_list":
      return `LIST(${selector.allowed_ids?.length || 0})`;
    default:
      return "?";
  }
}

/**
 * Get badge tooltip for access selector.
 */
export function getAccessBadgeTooltip(selector?: AccessSelector): string {
  if (!selector) return "";

  const lines: string[] = [`Mode: ${selector.mode}`, `Selects: ${selector.selects_from}`];

  if (selector.mode === "by_tags" && selector.allowed_tags?.length) {
    lines.push(`Tags: ${selector.allowed_tags.join(", ")}`);
  }
  if (selector.mode === "by_list" && selector.allowed_ids?.length) {
    lines.push(`IDs: ${selector.allowed_ids.length} items`);
  }

  return lines.join("\n");
}

/**
 * Normalize a tag string.
 */
export function normalizeTag(tag: string): string {
  return tag.toLowerCase().replace(/\s+/g, "-");
}
