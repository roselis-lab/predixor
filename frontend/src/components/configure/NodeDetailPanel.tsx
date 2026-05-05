import { useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useGraphStore } from "../../lib/store";
import type { PredicateDefinition } from "../../lib/types";
import { PredicateTreeRenderer } from "./PredicateTreeRenderer";
import { EditableTextField } from "../ui/EditableTextField";
import { X, Plus, ArrowRight, Shield, GitBranch, ToggleLeft } from "lucide-react";

interface NodeDetailPanelProps {
  nodeId: string | null;
  focusPredicate?: string;
  highlightValue?: boolean | string;
}

export function NodeDetailPanel({ nodeId, focusPredicate, highlightValue }: NodeDetailPanelProps) {
  const { t } = useTranslation();
  const {
    draft,
    predicates,
    updateNode,
    updateEdge,
    deleteNode,
    setNodePredicate,
    setEdgePredicate,
    setNodePredicateSource,
    setEdgePredicateSource,
    deleteEdge,
    addEdge,
  } = useGraphStore();

  const [showAddConnection, setShowAddConnection] = useState(false);

  // Find the selected node
  const node = useMemo(
    () => (nodeId ? draft.nodes.find((n) => n.node_id === nodeId) : null),
    [nodeId, draft.nodes]
  );

  // Get predicates applicable to this node type
  const nodePredicates = useMemo((): PredicateDefinition[] => {
    if (!node?.object_type_id) return [];
    return predicates.filter(
      (p) =>
        p.scope === "node" &&
        (!p.applies_to_object_type_ids ||
          p.applies_to_object_type_ids.includes(node.object_type_id))
    );
  }, [predicates, node?.object_type_id]);

  // Count set predicates
  const setPredicateCount = useMemo(() => {
    if (!node) return 0;
    return draft.node_predicate_values.filter(
      (v) =>
        v.node_id === node.node_id &&
        v.predicate_value !== undefined &&
        v.predicate_value !== ""
    ).length;
  }, [draft.node_predicate_values, node]);

  // Get outgoing edges from this node
  const outgoingEdges = useMemo(
    () => draft.edges.filter((e) => e.from_node_id === node?.node_id),
    [draft.edges, node?.node_id]
  );

  // Get node predicate value
  const getNodeValue = (key: string): boolean | string | undefined => {
    if (!node) return undefined;
    const pv = draft.node_predicate_values.find(
      (v) => v.node_id === node.node_id && v.predicate_key === key
    );
    return pv?.predicate_value;
  };

  // Get edge predicate value
  const getEdgeValue = (edgeId: string, key: string): boolean | string | undefined => {
    const pv = draft.edge_predicate_values.find(
      (v) => v.edge_id === edgeId && v.predicate_key === key
    );
    return pv?.predicate_value;
  };

  const getNodeSource = (key: string): string | undefined => {
    if (!node) return undefined;
    return draft.node_predicate_values.find(
      (v) => v.node_id === node.node_id && v.predicate_key === key
    )?.source;
  };

  const getEdgeSource = (edgeId: string, key: string): string | undefined => {
    return draft.edge_predicate_values.find(
      (v) => v.edge_id === edgeId && v.predicate_key === key
    )?.source;
  };

  // Get edge predicates for a specific edge
  const getEdgePredicates = (
    fromTypeId: string,
    toTypeId: string
  ): PredicateDefinition[] => {
    return predicates.filter(
      (p) =>
        p.scope === "edge" &&
        (!p.applies_to_edges_from_object_type_ids ||
          p.applies_to_edges_from_object_type_ids.includes(fromTypeId)) &&
        (!p.applies_to_edges_to_object_type_ids ||
          p.applies_to_edges_to_object_type_ids.includes(toTypeId))
    );
  };

  // Available target nodes for new connections
  const availableTargets = useMemo(() => {
    if (!node) return [];
    const connectedIds = new Set(outgoingEdges.map((e) => e.to_node_id));
    return draft.nodes.filter(
      (n) => n.node_id !== node.node_id && !connectedIds.has(n.node_id)
    );
  }, [draft.nodes, outgoingEdges, node]);

  const handleAddConnection = (targetId: string) => {
    if (!node) return;
    addEdge({
      edge_id: `edge-${node.node_id}-${targetId}`,
      from_node_id: node.node_id,
      to_node_id: targetId,
    });
    setShowAddConnection(false);
  };

  // Empty state
  if (!nodeId || !node) {
    return (
      <div className="flex-1 flex items-center justify-center text-navy-400">
        <div className="text-center">
          <Shield className="w-12 h-12 mx-auto mb-3 text-navy-300" />
          <p className="text-sm">{t("productEditor.configure.selectComponent")}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="px-5 py-4 border-b border-navy-200 flex items-center justify-between">
        <div className="flex-1 min-w-0">
          <input
            type="text"
            value={node.name}
            onChange={(e) => updateNode(node.node_id, { name: e.target.value })}
            className="text-base font-semibold text-navy-900 bg-transparent border-none focus:outline-none focus:ring-0 w-full"
          />
          <div className="flex items-center gap-2 mt-1">
            <span className="text-xs font-mono text-navy-400 bg-navy-50 px-2 py-0.5 rounded">
              {node.object_type_id}
            </span>
            <span className="text-xs text-navy-400">
              {t("productEditor.configure.predicatesSet", { set: setPredicateCount, total: nodePredicates.length })}
            </span>
          </div>
        </div>
        <button
          onClick={() => deleteNode(node.node_id)}
          className="p-1 text-navy-400 hover:text-crimson-600 transition-colors ml-2"
          title={t("productEditor.configure.deleteNode")}
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto">
        {/* ── Description Block ── */}
        <div className="px-5 py-3 border-b border-navy-200 bg-white">
          <h4 className="text-xs font-bold text-navy-800 uppercase tracking-wide mb-1">
            {t("productEditor.configure.descriptionLabel")}
          </h4>
          <EditableTextField
            variant="plain"
            value={node.description}
            onCommit={(next) => updateNode(node.node_id, { description: next })}
            placeholder={t("productEditor.configure.descriptionPlaceholder")}
            ariaLabel={t("productEditor.configure.descriptionLabel")}
          />
        </div>

        {/* ── Source Block ── */}
        <div className="px-5 py-3 border-b border-navy-200 bg-navy-50/30">
          <h4 className="text-xs font-bold text-navy-800 uppercase tracking-wide mb-1">
            {t("productEditor.configure.sourceLabel")}
          </h4>
          <EditableTextField
            variant="bordered"
            value={node.comment}
            onCommit={(next) => updateNode(node.node_id, { comment: next })}
            placeholder={t("productEditor.configure.sourcePlaceholder")}
            ariaLabel={t("productEditor.configure.sourceLabel")}
          />
        </div>

        {/* ── Connections Block ── */}
        <div className="border-b-2 border-navy-300">
          <div className="px-5 py-3 bg-navy-100/50 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <GitBranch className="w-4 h-4 text-navy-500" />
              <span className="text-sm font-bold text-navy-800 uppercase tracking-wide">
                {t("productEditor.configure.connections")}
              </span>
              <span className="text-xs text-navy-500 bg-navy-100 px-1.5 py-0.5 rounded-full font-medium">
                {outgoingEdges.length}
              </span>
            </div>
            <button
              onClick={() => setShowAddConnection(!showAddConnection)}
              className="flex items-center gap-1 text-xs text-crimson-600 hover:text-crimson-700 font-semibold transition-colors"
            >
              <Plus className="w-3 h-3" />
              {t("productEditor.configure.add")}
            </button>
          </div>

          {showAddConnection && (
            <div className="px-5 py-3 border-b border-navy-100 bg-white">
              <div className="text-xs text-navy-500 mb-2">{t("productEditor.configure.connectTo")}</div>
              {availableTargets.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {availableTargets.map((n) => (
                    <button
                      key={n.node_id}
                      onClick={() => handleAddConnection(n.node_id)}
                      className="flex items-center gap-1.5 px-3 py-1.5 text-sm border border-navy-200 rounded-md bg-white hover:bg-crimson-50 hover:border-crimson-300 hover:text-crimson-700 transition-colors"
                    >
                      <ArrowRight className="w-3 h-3" />
                      <span className="font-medium">{n.name}</span>
                      <span className="text-xs text-navy-400">{n.object_type_id}</span>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-amber-600 bg-amber-50 border border-amber-200 px-2.5 py-1.5 rounded">{t("productEditor.configure.allConnected")}</p>
              )}
            </div>
          )}

          {outgoingEdges.length > 0 ? (
            <div className="divide-y divide-navy-100 bg-white">
              {outgoingEdges.map((edge) => {
                const targetNode = draft.nodes.find(
                  (n) => n.node_id === edge.to_node_id
                );
                if (!targetNode) return null;

                const edgePredicates = getEdgePredicates(
                  node.object_type_id,
                  targetNode.object_type_id
                );
                const setEdgeCount = edgePredicates.filter(
                  (p) => {
                    const v = getEdgeValue(edge.edge_id, p.key);
                    return v !== undefined && v !== "";
                  }
                ).length;

                return (
                  <div key={edge.edge_id} className="px-5 py-3">
                    <div className="flex items-center gap-2">
                      <ArrowRight className="w-4 h-4 text-crimson-500 flex-shrink-0" />
                      <span className="text-sm font-medium text-navy-900 truncate">
                        {targetNode.name}
                      </span>
                      <span className="text-xs font-mono text-navy-400 bg-navy-50 px-1.5 py-0.5 rounded border border-navy-200">
                        {targetNode.object_type_id}
                      </span>
                      {edgePredicates.length > 0 && (
                        <span className="text-xs text-navy-400">
                          {setEdgeCount}/{edgePredicates.length}
                        </span>
                      )}
                      <button
                        onClick={() => deleteEdge(edge.edge_id)}
                        className="p-1 ml-auto text-navy-300 hover:text-crimson-600 transition-colors flex-shrink-0"
                        title={t("productEditor.configure.removeConnection")}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="ml-6 pl-3 mt-2">
                      <h5 className="text-[10px] font-bold text-navy-700 uppercase tracking-wide">
                        {t("productEditor.configure.descriptionLabel")}
                      </h5>
                      <EditableTextField
                        variant="plain"
                        value={edge.description}
                        onCommit={(next) =>
                          updateEdge(edge.edge_id, { description: next })
                        }
                        placeholder={t("productEditor.configure.descriptionPlaceholder")}
                        ariaLabel={`${t("productEditor.configure.descriptionLabel")} (${targetNode.name})`}
                      />
                    </div>

                    <div className="ml-6 pl-3 mt-2">
                      <h5 className="text-[10px] font-bold text-navy-700 uppercase tracking-wide">
                        {t("productEditor.configure.sourceLabel")}
                      </h5>
                      <EditableTextField
                        variant="bordered"
                        value={edge.comment}
                        onCommit={(next) =>
                          updateEdge(edge.edge_id, { comment: next })
                        }
                        placeholder={t("productEditor.configure.sourcePlaceholder")}
                        ariaLabel={`${t("productEditor.configure.sourceLabel")} (${targetNode.name})`}
                      />
                    </div>

                    {edgePredicates.length > 0 && (
                      <div className="mt-3 ml-6 pl-3 border-l-2 border-navy-200">
                        <PredicateTreeRenderer
                          predicates={edgePredicates}
                          getValue={(key) => getEdgeValue(edge.edge_id, key)}
                          onChange={(key, value) =>
                            setEdgePredicate(edge.edge_id, key, value)
                          }
                          targetId={edge.edge_id}
                          targetType="edge"
                          getSource={(key) => getEdgeSource(edge.edge_id, key)}
                          onSourceChange={(key, next) =>
                            setEdgePredicateSource(edge.edge_id, key, next)
                          }
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            !showAddConnection && (
              <div className="px-5 py-5 text-center bg-white">
                <p className="text-xs text-navy-400">{t("productEditor.configure.noConnections")}</p>
              </div>
            )
          )}
        </div>

        {/* ── Predicates Block ── */}
        {nodePredicates.length > 0 && (
          <div>
            <div className="px-5 py-3 bg-navy-100/50 flex items-center gap-2 border-b-2 border-navy-300">
              <ToggleLeft className="w-4 h-4 text-navy-500" />
              <span className="text-sm font-bold text-navy-800 uppercase tracking-wide">
                {t("productEditor.configure.predicates")}
              </span>
              <span className="text-xs text-navy-500 bg-navy-100 px-1.5 py-0.5 rounded-full font-medium">
                {t("productEditor.configure.predicatesShort", { set: setPredicateCount, total: nodePredicates.length })}
              </span>
            </div>
            <PredicateTreeRenderer
              predicates={nodePredicates}
              getValue={(key) => getNodeValue(key)}
              onChange={(key, value) =>
                setNodePredicate(node.node_id, key, value)
              }
              targetId={node.node_id}
              targetType="node"
              getSource={(key) => getNodeSource(key)}
              onSourceChange={(key, next) =>
                setNodePredicateSource(node.node_id, key, next)
              }
              focusPredicate={focusPredicate}
              highlightValue={highlightValue}
            />
          </div>
        )}
      </div>
    </div>
  );
}
