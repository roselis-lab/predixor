// predixor/src/lib/id-mapping.ts
import type { GraphState } from "./types";

/**
 * Build mapping from temp IDs to server IDs by position.
 * Order is preserved in API responses, so we match by index.
 */
export function buildIdMapping(
  draft: GraphState,
  saved: GraphState
): Record<string, string> {
  const mapping: Record<string, string> = {};

  // Map node IDs
  draft.nodes.forEach((draftNode, i) => {
    const savedNode = saved.nodes[i];
    if (savedNode && draftNode.node_id !== savedNode.node_id) {
      mapping[draftNode.node_id] = savedNode.node_id;
    }
  });

  // Map edge IDs
  draft.edges.forEach((draftEdge, i) => {
    const savedEdge = saved.edges[i];
    if (savedEdge && draftEdge.edge_id !== savedEdge.edge_id) {
      mapping[draftEdge.edge_id] = savedEdge.edge_id;
    }
  });

  return mapping;
}

/**
 * Apply ID mapping to a GraphState, replacing temp IDs with server IDs.
 * Only creates new objects when IDs actually change to prevent unnecessary re-renders.
 */
export function applyIdMapping(
  state: GraphState,
  mapping: Record<string, string>
): GraphState {
  // Check if any node IDs need remapping
  const nodesChanged = state.nodes.some((n) => mapping[n.node_id]);
  const edgesChanged = state.edges.some(
    (e) => mapping[e.edge_id] || mapping[e.from_node_id] || mapping[e.to_node_id]
  );
  const nodePVChanged = state.node_predicate_values.some((pv) => mapping[pv.node_id]);
  const edgePVChanged = state.edge_predicate_values.some((pv) => mapping[pv.edge_id]);

  // If nothing changed, return original state (prevents re-renders)
  if (!nodesChanged && !edgesChanged && !nodePVChanged && !edgePVChanged) {
    return state;
  }

  return {
    nodes: nodesChanged
      ? state.nodes.map((n) => {
          const newId = mapping[n.node_id];
          return newId ? { ...n, node_id: newId } : n;
        })
      : state.nodes,
    edges: edgesChanged
      ? state.edges.map((e) => {
          const newEdgeId = mapping[e.edge_id];
          const newFromId = mapping[e.from_node_id];
          const newToId = mapping[e.to_node_id];
          return newEdgeId || newFromId || newToId
            ? {
                ...e,
                edge_id: newEdgeId || e.edge_id,
                from_node_id: newFromId || e.from_node_id,
                to_node_id: newToId || e.to_node_id,
              }
            : e;
        })
      : state.edges,
    node_predicate_values: nodePVChanged
      ? state.node_predicate_values.map((pv) => {
          const newId = mapping[pv.node_id];
          return newId ? { ...pv, node_id: newId } : pv;
        })
      : state.node_predicate_values,
    edge_predicate_values: edgePVChanged
      ? state.edge_predicate_values.map((pv) => {
          const newId = mapping[pv.edge_id];
          return newId ? { ...pv, edge_id: newId } : pv;
        })
      : state.edge_predicate_values,
  };
}
