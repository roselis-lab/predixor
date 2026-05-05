// frontend/src/components/configure/NodeListPanel.tsx
import { useMemo } from "react";
import { useGraphStore } from "../../lib/store";
import type { Node, NodeType } from "../../lib/types";

interface NodeListPanelProps {
  selectedNodeId: string | null;
  onSelectNode: (nodeId: string | null) => void;
}

function formatTypeName(typeId: string): string {
  return typeId
    .replace(/_/g, " ")
    .replace(/\b\w/g, (l) => l.toUpperCase());
}

export function NodeListPanel({
  selectedNodeId,
  onSelectNode,
}: NodeListPanelProps) {
  const { draft, predicates, addNode } = useGraphStore();

  // Available node types: from predicates with scope="node" + existing node types
  const availableTypes = useMemo(() => {
    const types = new Set<string>();
    predicates.forEach((p) => {
      if (p.scope === "node" && p.applies_to_object_type_ids) {
        p.applies_to_object_type_ids.forEach((t) => types.add(t));
      }
    });
    draft.nodes.forEach((n) => {
      if (n.object_type_id) types.add(n.object_type_id);
    });
    return Array.from(types).sort();
  }, [predicates, draft.nodes]);

  // Group nodes by object_type_id
  const groupedNodes = useMemo(() => {
    const groups = new Map<string, Node[]>();
    for (const node of draft.nodes) {
      const type = node.object_type_id || "unknown";
      if (!groups.has(type)) groups.set(type, []);
      groups.get(type)!.push(node);
    }
    return groups;
  }, [draft.nodes]);

  // Total applicable predicates per node type
  const totalPredicatesByType = useMemo(() => {
    const counts = new Map<string, number>();
    for (const type of availableTypes) {
      counts.set(
        type,
        predicates.filter(
          (p) =>
            p.scope === "node" &&
            p.applies_to_object_type_ids?.includes(type)
        ).length
      );
    }
    return counts;
  }, [predicates, availableTypes]);

  // Set predicate values count per node
  const setCountByNode = useMemo(() => {
    const counts = new Map<string, number>();
    for (const node of draft.nodes) {
      const count = draft.node_predicate_values.filter(
        (v) =>
          v.node_id === node.node_id &&
          v.predicate_value !== undefined &&
          v.predicate_value !== ""
      ).length;
      counts.set(node.node_id, count);
    }
    return counts;
  }, [draft.nodes, draft.node_predicate_values]);

  const handleAddNode = (type: string) => {
    const realId = `node-${Date.now()}`;
    addNode({
      node_id: realId,
      object_type_id: type as NodeType,
      name: `New ${type.replace(/_/g, " ").replace(/\b\w/g, (l) => l.toUpperCase())}`,
    });
  };

  const hasNodes = draft.nodes.length > 0;

  return (
    <div className="w-80 border-r border-navy-200 bg-white overflow-y-auto flex-shrink-0 h-full flex flex-col">
      {/* Header */}
      <div className="px-4 py-3 border-b border-navy-200 flex items-center justify-between">
        <span className="text-sm font-semibold text-navy-900">Components</span>
        {availableTypes.length > 0 && (
          <select
            value=""
            onChange={(e) => {
              if (e.target.value) handleAddNode(e.target.value);
            }}
            className="text-xs font-semibold text-crimson-600 hover:text-crimson-700 cursor-pointer bg-transparent border-none focus:outline-none"
          >
            <option value="">+ Add</option>
            {availableTypes.map((type) => (
              <option key={type} value={type}>
                {formatTypeName(type)}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Node groups */}
      {hasNodes ? (
        Array.from(groupedNodes.entries())
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([type, nodes]) => (
            <div key={type}>
              {/* Section header */}
              <div className="text-[10px] text-navy-400 uppercase tracking-wider font-semibold px-4 py-2 bg-navy-50 border-b border-navy-100">
                {formatTypeName(type)}
              </div>

              {/* Node items */}
              {nodes.map((node) => {
                const isSelected = node.node_id === selectedNodeId;
                const setCount = setCountByNode.get(node.node_id) || 0;
                const totalCount =
                  totalPredicatesByType.get(node.object_type_id) || 0;

                return (
                  <button
                    key={node.node_id}
                    onClick={() => onSelectNode(node.node_id)}
                    className={`w-full text-left px-4 py-3 border-b border-navy-100 transition-colors ${
                      isSelected
                        ? "bg-crimson-50 border-l-[3px] border-l-crimson-500"
                        : "hover:bg-navy-50 border-l-[3px] border-l-transparent"
                    }`}
                  >
                    <div className="text-sm font-medium text-navy-900">
                      {node.name}
                    </div>
                    <div className="text-xs text-navy-400 mt-0.5">
                      {setCount}/{totalCount} predicates
                    </div>
                  </button>
                );
              })}
            </div>
          ))
      ) : (
        <div className="text-center text-navy-400 text-sm py-8">
          No components yet
        </div>
      )}
    </div>
  );
}
