// frontend/src/components/configure/ConnectionRow.tsx
import { useMemo, useState } from "react";
import { useGraphStore } from "../../lib/store";
import type { Edge, Node, EdgeSchema, PredicateDefinition } from "../../lib/types";
import { PredicateTreeRenderer } from "./PredicateTreeRenderer";
import { isPredicateApplicable } from "../../lib/applicable-when";
import { X, ArrowRight, ChevronDown, ChevronRight, ToggleLeft } from "lucide-react";

interface ConnectionRowProps {
  edge: Edge;
  targetNode: Node | undefined;
  onDelete: () => void;
}

export function ConnectionRow({ edge, targetNode, onDelete }: ConnectionRowProps) {
  const { draft, predicates, edgeSchemas, setEdgePredicate } = useGraphStore();
  const [predicatesOpen, setPredicatesOpen] = useState(true);

  // Find source node
  const sourceNode = draft.nodes.find((n) => n.node_id === edge.from_node_id);

  // Find edge schema and its predicates
  const edgeSchema = useMemo((): EdgeSchema | undefined => {
    if (!sourceNode || !targetNode) return undefined;
    return edgeSchemas.find(
      (es) =>
        es.from_object_type === sourceNode.object_type_id &&
        es.to_object_type === targetNode.object_type_id
    );
  }, [edgeSchemas, sourceNode, targetNode]);

  // Get predicates for this edge schema
  const edgePredicates = useMemo((): PredicateDefinition[] => {
    if (!edgeSchema) return [];
    return predicates.filter(
      (p) =>
        p.scope === "edge" &&
        (!p.applies_to_edges_from_object_type_ids ||
          p.applies_to_edges_from_object_type_ids.includes(sourceNode?.object_type_id as any)) &&
        (!p.applies_to_edges_to_object_type_ids ||
          p.applies_to_edges_to_object_type_ids.includes(targetNode?.object_type_id as any))
    );
  }, [predicates, edgeSchema, sourceNode, targetNode]);

  // Get current predicate values for this edge
  const getPredicateValue = (key: string): boolean | string | undefined => {
    const pv = draft.edge_predicate_values.find(
      (v) => v.edge_id === edge.edge_id && v.predicate_key === key
    );
    return pv?.predicate_value;
  };

  const getPredicateSource = (key: string): string | undefined => {
    return draft.edge_predicate_values.find(
      (v) => v.edge_id === edge.edge_id && v.predicate_key === key
    )?.source;
  };

  // Build current values map for applicable_when checks
  const currentEdgeValues = useMemo(() => {
    const map: Record<string, boolean | string | undefined> = {};
    for (const pv of draft.edge_predicate_values) {
      if (pv.edge_id === edge.edge_id) {
        map[pv.predicate_key] = pv.predicate_value;
      }
    }
    return map;
  }, [draft.edge_predicate_values, edge.edge_id]);

  // Filter predicates by applicable_when
  const visibleEdgePredicates = useMemo(() => {
    return edgePredicates.filter((p) => isPredicateApplicable(p, currentEdgeValues));
  }, [edgePredicates, currentEdgeValues]);

  if (!targetNode) return null;

  // Count set predicates
  const setPredicateCount = visibleEdgePredicates.filter(
    (p) => getPredicateValue(p.key) !== undefined && getPredicateValue(p.key) !== ""
  ).length;

  return (
    <div className="py-2 border-b border-navy-100 last:border-0">
      {/* Row 1: target name + delete */}
      <div className="flex items-center gap-2">
        <ArrowRight className="w-4 h-4 text-navy-400 flex-shrink-0" />
        <span className="text-sm font-medium text-navy-900 truncate">
          {targetNode.name}
        </span>
        <span className="text-xs text-navy-400 flex-shrink-0">
          ({targetNode.object_type_id})
        </span>
        <button
          onClick={onDelete}
          className="p-1 ml-auto text-navy-400 hover:text-crimson-600 transition-colors flex-shrink-0"
          title="Remove connection"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Row 2: edge predicates */}
      {visibleEdgePredicates.length > 0 && (
        <div className="mt-1 ml-6">
          <button
            onClick={() => setPredicatesOpen(!predicatesOpen)}
            className="flex items-center gap-1.5 text-xs text-navy-400 hover:text-navy-600 transition-colors mb-1"
          >
            {predicatesOpen ? (
              <ChevronDown className="w-3 h-3" />
            ) : (
              <ChevronRight className="w-3 h-3" />
            )}
            <ToggleLeft className="w-3 h-3" />
            <span>Edge predicates</span>
            <span className="text-navy-300">({setPredicateCount}/{visibleEdgePredicates.length})</span>
          </button>
          {predicatesOpen && (
            <PredicateTreeRenderer
              predicates={visibleEdgePredicates}
              getValue={(key) => getPredicateValue(key)}
              onChange={(key, value) => setEdgePredicate(edge.edge_id, key, value)}
              targetId={edge.edge_id}
              targetType="edge"
              getSource={(key) => getPredicateSource(key)}
            />
          )}
        </div>
      )}
    </div>
  );
}
