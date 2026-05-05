// predixor/src/components/NodeDetailPanel.tsx

import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router-dom";
import { X, AlertTriangle, ShieldCheck } from "lucide-react";
import { useGraphStore } from "../lib/store";
import type { Node, Edge, AccessSelector, NodeType, RiskLevel } from "../lib/types";
import {
  getAccessScope,
  normalizeTag,
} from "../lib/access-selector";

interface NodeDetailPanelProps {
  node: Node | null;
  edge: Edge | null;
  onClose: () => void;
}

const riskDot: Record<RiskLevel, string> = {
  critical: "bg-red-500",
  high: "bg-orange-400",
  medium: "bg-amber-400",
  low: "bg-emerald-400",
};

// ============================================
// ACCESS CONTROL EDITOR
// ============================================

interface AccessControlEditorProps {
  edge: Edge;
  onUpdate: (selector: AccessSelector | undefined) => void;
}

function AccessControlEditor({ edge, onUpdate }: AccessControlEditorProps) {
  const { t } = useTranslation();
  const { draft } = useGraphStore();
  const scope = useMemo(() => getAccessScope(edge, draft), [edge, draft]);

  const downstreamNodeTypes = useMemo(() => {
    const types = new Set<NodeType>();
    for (const e of draft.edges) {
      if (e.from_node_id === edge.to_node_id) {
        const node = draft.nodes.find((n) => n.node_id === e.to_node_id);
        if (node) types.add(node.object_type_id);
      }
    }
    return Array.from(types);
  }, [draft.edges, draft.nodes, edge.to_node_id]);

  const candidateNodes = useMemo(() => {
    if (!edge.access_selector?.selects_from) return [];
    return draft.nodes.filter(
      (n) => n.object_type_id === edge.access_selector?.selects_from
    );
  }, [draft.nodes, edge.access_selector?.selects_from]);

  const availableTags = useMemo(() => {
    const tags = new Set<string>();
    for (const node of candidateNodes) {
      node.tags?.forEach((t) => tags.add(t));
    }
    return Array.from(tags).sort();
  }, [candidateNodes]);

  const selector = edge.access_selector;

  const handleEnable = () => {
    const defaultType = downstreamNodeTypes[0] || "tool";
    onUpdate({
      selects_from: defaultType,
      mode: "all",
    });
  };

  const handleDisable = () => {
    onUpdate(undefined);
  };

  const handleSelectsFromChange = (value: string) => {
    if (!selector) return;
    onUpdate({ ...selector, selects_from: value });
  };

  const handleModeChange = (mode: AccessSelector["mode"]) => {
    if (!selector) return;
    onUpdate({
      ...selector,
      mode,
      allowed_tags: mode === "by_tags" ? [] : undefined,
      allowed_ids: mode === "by_list" ? [] : undefined,
    });
  };

  const handleTagToggle = (tag: string) => {
    if (!selector || selector.mode !== "by_tags") return;
    const current = selector.allowed_tags || [];
    const normalized = normalizeTag(tag);
    if (current.includes(normalized)) {
      onUpdate({
        ...selector,
        allowed_tags: current.filter((t) => t !== normalized),
      });
    } else {
      onUpdate({
        ...selector,
        allowed_tags: [...current, normalized],
      });
    }
  };

  const handleIdToggle = (nodeId: string) => {
    if (!selector || selector.mode !== "by_list") return;
    const current = selector.allowed_ids || [];
    if (current.includes(nodeId)) {
      onUpdate({
        ...selector,
        allowed_ids: current.filter((id) => id !== nodeId),
      });
    } else {
      onUpdate({
        ...selector,
        allowed_ids: [...current, nodeId],
      });
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h4 className="text-[10px] uppercase tracking-wider font-semibold text-navy-500">
          {t("productEditor.nodeDetail.accessControl")}
        </h4>
        {selector ? (
          <button
            onClick={handleDisable}
            className="text-[11px] font-medium text-crimson-600 hover:text-crimson-700 hover:underline underline-offset-2"
          >
            {t("productEditor.nodeDetail.remove")}
          </button>
        ) : (
          <button
            onClick={handleEnable}
            className="text-[11px] font-medium text-crimson-600 hover:text-crimson-700 hover:underline underline-offset-2"
          >
            {t("productEditor.nodeDetail.add")}
          </button>
        )}
      </div>

      {!selector && (
        <p className="text-xs text-navy-400">
          {t("productEditor.nodeDetail.noRestrictions")}
        </p>
      )}

      {selector && (
        <>
          <div className="flex items-center gap-2">
            <span
              className={`text-xs px-2 py-0.5 rounded ${
                scope.status === "unrestricted"
                  ? "bg-amber-100 text-amber-700"
                  : scope.status === "scoped"
                  ? "bg-green-100 text-green-700"
                  : scope.status === "invalid"
                  ? "bg-crimson-100 text-crimson-700"
                  : "bg-navy-50 text-navy-500"
              }`}
            >
              {scope.status}
            </span>
            {scope.scope_count !== undefined && (
              <span className="text-xs text-navy-400">
                {t("productEditor.nodeDetail.nodesAccessible", { count: scope.scope_count })}
              </span>
            )}
          </div>

          {scope.errors.length > 0 && (
            <div className="text-xs text-crimson-600 space-y-1">
              {scope.errors.map((e, i) => (
                <p key={i}>&#9888; {e}</p>
              ))}
            </div>
          )}

          <div>
            <label className="block text-xs text-navy-500 mb-1">
              {t("productEditor.nodeDetail.selectsFrom")}
            </label>
            <select
              value={selector.selects_from}
              onChange={(e) => handleSelectsFromChange(e.target.value)}
              className="w-full px-2 py-1 text-xs border border-navy-200 rounded focus:outline-none focus:ring-1 focus:ring-crimson-500"
            >
              {downstreamNodeTypes.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs text-navy-500 mb-1">{t("productEditor.nodeDetail.mode")}</label>
            <div className="flex gap-1">
              {(["all", "by_tags", "by_list"] as const).map((m) => (
                <button
                  key={m}
                  onClick={() => handleModeChange(m)}
                  className={`flex-1 px-2 py-1 text-xs rounded border transition-colors ${
                    selector.mode === m
                      ? "bg-crimson-50 border-crimson-300 text-crimson-700"
                      : "bg-white border-navy-200 text-navy-600 hover:bg-navy-50"
                  }`}
                >
                  {m === "all" ? t("productEditor.nodeDetail.modeAll") : m === "by_tags" ? t("productEditor.nodeDetail.modeTags") : t("productEditor.nodeDetail.modeList")}
                </button>
              ))}
            </div>
          </div>

          {selector.mode === "by_tags" && (
            <div>
              <label className="block text-xs text-navy-500 mb-1">
                {t("productEditor.nodeDetail.allowedTags")}
              </label>
              <div className="flex flex-wrap gap-1">
                {availableTags.map((tag) => (
                  <button
                    key={tag}
                    onClick={() => handleTagToggle(tag)}
                    className={`px-2 py-0.5 text-xs rounded transition-colors ${
                      selector.allowed_tags?.includes(tag)
                        ? "bg-crimson-600 text-white"
                        : "bg-navy-50 text-navy-600 hover:bg-navy-100"
                    }`}
                  >
                    {tag}
                  </button>
                ))}
                {availableTags.length === 0 && (
                  <span className="text-xs text-navy-400">
                    {t("productEditor.nodeDetail.noTags")}
                  </span>
                )}
              </div>
              {selector.allowed_tags?.length === 0 && (
                <p className="text-xs text-amber-600 mt-1">
                  &#9888; {t("productEditor.nodeDetail.selectTag")}
                </p>
              )}
            </div>
          )}

          {selector.mode === "by_list" && (
            <div>
              <label className="block text-xs text-navy-500 mb-1">
                {t("productEditor.nodeDetail.allowedNodes")}
              </label>
              <div className="max-h-32 overflow-y-auto space-y-1 border border-navy-200 rounded p-1">
                {candidateNodes.map((node) => (
                  <label
                    key={node.node_id}
                    className="flex items-center gap-2 text-xs cursor-pointer hover:bg-navy-50 p-1 rounded"
                  >
                    <input
                      type="checkbox"
                      checked={selector.allowed_ids?.includes(node.node_id) || false}
                      onChange={() => handleIdToggle(node.node_id)}
                      className="w-3 h-3"
                    />
                    <span className="text-navy-700">{node.name}</span>
                    {node.tags && node.tags.length > 0 && (
                      <span className="text-navy-400">
                        [{node.tags.join(", ")}]
                      </span>
                    )}
                  </label>
                ))}
                {candidateNodes.length === 0 && (
                  <span className="text-xs text-navy-400 p-1">
                    {t("productEditor.nodeDetail.noDownstream", { type: selector.selects_from })}
                  </span>
                )}
              </div>
              {selector.allowed_ids?.length === 0 && (
                <p className="text-xs text-amber-600 mt-1">
                  &#9888; {t("productEditor.nodeDetail.selectNode")}
                </p>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ============================================
// NODE DETAIL PANEL
// ============================================

export function NodeDetailPanel({ node, edge, onClose }: NodeDetailPanelProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { productId } = useParams<{ productId: string }>();
  const { analysis, threats, controls, draft, updateEdge } = useGraphStore();

  const getControlDisplay = (controlId: string): string => {
    const control = controls.find((c) => c.control_id === controlId);
    return control?.title || controlId;
  };

  const handleAccessSelectorUpdate = (selector: AccessSelector | undefined) => {
    if (!edge) return;
    updateEdge(edge.edge_id, { access_selector: selector });
  };

  const openThreatOnPage = (threatId: string) => {
    if (!productId) return;
    navigate(`/product/${productId}?tab=threats&focus=${encodeURIComponent(threatId)}`);
  };

  if (!node && !edge) return null;

  const applicableHere = analysis?.applicable_threats.filter((th) => {
    if (node) return th.target_kind === "node" && th.target_id === node.node_id && th.matched;
    if (edge) return th.target_kind === "edge" && th.target_id === edge.edge_id && th.matched;
    return false;
  }) || [];

  return (
    <div className="h-full bg-white border-l border-navy-200 shadow-[-12px_0_28px_-16px_rgba(15,23,42,0.25)] overflow-hidden flex flex-col">
      <div className="px-4 py-3 border-b border-navy-100 flex items-center gap-2.5">
        <span className="w-1 h-4 rounded-sm bg-crimson-500 flex-shrink-0" />
        <div className="flex-1 min-w-0">
          <h3 className="font-semibold text-sm text-navy-900 truncate leading-tight">
            {node ? node.name : `${t("productEditor.nodeDetail.edge")} → ${edge?.to_node_id}`}
          </h3>
          <div className="text-[10px] uppercase tracking-wider font-semibold text-navy-400 mt-0.5">
            {node?.object_type_id || "edge"}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="w-7 h-7 flex items-center justify-center text-navy-400 hover:text-navy-700 hover:bg-navy-100 rounded-md transition-colors flex-shrink-0"
          aria-label="close"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto">
        {edge && (
          <div className="px-4 py-3 border-b border-navy-100">
            <AccessControlEditor
              edge={edge}
              onUpdate={handleAccessSelectorUpdate}
            />
          </div>
        )}

        <div className="px-4 py-3">
          <h4 className="text-[10px] uppercase tracking-wider font-semibold text-navy-500 mb-2.5 flex items-center gap-1.5">
            <AlertTriangle className="w-3 h-3 text-amber-500" />
            {applicableHere.length > 0
              ? t("productEditor.nodeDetail.applicableThreats", { count: applicableHere.length })
              : t("productEditor.nodeDetail.noThreatsHere")}
          </h4>

          {applicableHere.length === 0 ? (
            <div className="flex items-center gap-2 text-xs text-navy-500 bg-emerald-50/60 ring-1 ring-inset ring-emerald-200/50 rounded-md px-3 py-2.5">
              <ShieldCheck className="w-4 h-4 text-emerald-500 flex-shrink-0" />
              <span>{t("productEditor.nodeDetail.noThreatsHere")}</span>
            </div>
          ) : (
            <div className="space-y-2">
              {applicableHere.map((th) => {
                const threat = threats.find((tt) => tt.threat_id === th.threat_id);
                const dotClass = riskDot[th.risk_level] ?? riskDot.medium;
                const reasons = th.matched_conditions ?? [];
                return (
                  <button
                    key={`${th.threat_id}:${th.case_id}`}
                    type="button"
                    onClick={() => openThreatOnPage(th.threat_id)}
                    className="group block w-full text-left rounded-md border border-navy-200 bg-white overflow-hidden hover:border-crimson-300 hover:shadow-[0_2px_8px_-4px_rgba(15,23,42,0.18)] focus:outline-none focus-visible:ring-2 focus-visible:ring-crimson-500/40 transition-all"
                  >
                    <header className="px-2.5 py-2 border-b border-navy-100">
                      <div className="flex items-start gap-2">
                        <span className={`mt-1 w-2 h-2 rounded-full flex-shrink-0 ${dotClass}`} />
                        <div className="flex-1 min-w-0">
                          <div className="text-xs font-semibold text-navy-900 leading-snug group-hover:text-crimson-700 transition-colors">
                            {threat?.title || th.threat_id}
                          </div>
                          <div className="mt-0.5 flex items-center gap-1.5 text-[10px] font-mono text-navy-400">
                            <span>{th.threat_id}</span>
                            <span className="text-navy-300">·</span>
                            <span>{th.case_id}</span>
                          </div>
                        </div>
                      </div>
                      {threat?.description && (
                        <p className="mt-1.5 ml-4 text-[11px] text-navy-600 leading-relaxed line-clamp-3">
                          {threat.description}
                        </p>
                      )}
                    </header>

                    {reasons.length > 0 && (
                      <div className="px-2.5 py-2 bg-navy-50/50 border-b border-navy-100">
                        <div className="text-[10px] uppercase tracking-wider font-semibold text-navy-500 mb-1">
                          {t("productEditor.nodeDetail.reasons")}
                        </div>
                        <ul className="space-y-1">
                          {reasons.map((mc, i) => (
                            <li key={i} className="text-[11px] text-navy-700 flex items-start gap-1.5 leading-snug">
                              <span className="text-emerald-500 mt-px">✓</span>
                              <span className="flex-1">
                                {mc.description}
                                {(mc.node_name || mc.node_id) && (
                                  <span className="text-navy-400 ml-1">
                                    ({mc.node_name || mc.node_id}: <span className="font-mono">{String(mc.value)}</span>)
                                  </span>
                                )}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {th.required_controls.length > 0 && (
                      <div className="px-2.5 py-2">
                        <div className="text-[10px] uppercase tracking-wider font-semibold text-navy-500 mb-1.5">
                          {t("productEditor.threatCard.controlsLabel")}
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {th.required_controls.map((cId) => (
                            <span
                              key={cId}
                              className="text-[10px] px-1.5 py-0.5 bg-navy-50 text-navy-700 rounded ring-1 ring-inset ring-navy-200 truncate max-w-full"
                              title={cId}
                            >
                              {getControlDisplay(cId)}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
