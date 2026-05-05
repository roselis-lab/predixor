// Utility for building a predicate dependency tree from applicable_when relations

import type { PredicateDefinition } from "./types";

export interface PredicateNode {
  predicate: PredicateDefinition;
  children: PredicateNode[];
  /** The applicable_when condition that makes this node visible */
  condition?: { field: string; equals?: string; not_equals?: string } | null;
}

/**
 * Build a tree of predicates based on applicable_when dependencies.
 * Root nodes have no applicable_when. Children are predicates whose
 * applicable_when.field references a parent's key.
 */
export function buildPredicateTree(
  predicates: PredicateDefinition[],
  currentValues: Record<string, boolean | string | undefined>
): PredicateNode[] {
  // Map: parent_key -> children
  const childrenMap = new Map<string, PredicateNode[]>();
  const roots: PredicateNode[] = [];

  for (const pred of predicates) {
    const cond = pred.applicable_when;
    const node: PredicateNode = { predicate: pred, children: [], condition: cond };

    if (!cond) {
      roots.push(node);
    } else {
      const parentKey = cond.field;
      if (!childrenMap.has(parentKey)) {
        childrenMap.set(parentKey, []);
      }
      childrenMap.get(parentKey)!.push(node);
    }
  }

  // Attach children to their parent nodes
  for (const root of roots) {
    const children = childrenMap.get(root.predicate.key);
    if (children) {
      root.children = children;
      childrenMap.delete(root.predicate.key);
    }
  }

  // Orphans (parent not in this predicate set) — append to roots
  for (const [, orphans] of childrenMap) {
    roots.push(...orphans);
  }

  return roots;
}

/**
 * Build a human-readable label for the condition.
 * E.g. "sensitive_data = true" or "auth_type ≠ none"
 */
export function formatConditionLabel(
  condition: { field: string; equals?: string; not_equals?: string },
  currentValues: Record<string, boolean | string | undefined>,
  predicates: PredicateDefinition[]
): string {
  const parentPred = predicates.find((p) => p.key === condition.field);
  const parentTitle = parentPred?.title || condition.field;
  const parentValue = currentValues[condition.field];

  if (condition.equals !== undefined) {
    const displayVal = condition.equals;
    return `${parentTitle} = ${displayVal}`;
  }
  if (condition.not_equals !== undefined) {
    return `${parentTitle} ≠ ${condition.not_equals}`;
  }
  return parentTitle;
}

/**
 * Check if a predicate node should be visible based on current values.
 */
export function isNodeVisible(
  node: PredicateNode,
  currentValues: Record<string, boolean | string | undefined>
): boolean {
  if (!node.condition) return true;
  const actual = currentValues[node.condition.field];
  if (node.condition.equals !== undefined) {
    return actual === node.condition.equals;
  }
  if (node.condition.not_equals !== undefined) {
    return actual !== node.condition.not_equals;
  }
  return true;
}
