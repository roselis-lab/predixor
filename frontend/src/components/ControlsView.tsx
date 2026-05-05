// predixor/src/components/ControlsView.tsx
import { useState, useMemo, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { useGraphStore } from "../lib/store";
import { ControlImplementationEditor } from "./ControlImplementationEditor";
import { getIcon } from "../lib/icon-registry";
import { getObjectTypeLabel } from "../lib/object-type-label";
import { ControlTrace } from "./controls/ControlTrace";
import { traceControl } from "../lib/control-trace";
import { suggestValueToDropThreat } from "../lib/predicate-suggest";
import {
  ChevronDown,
  ChevronRight,
  Shield,
  CheckCircle2,
  XCircle,
  CircleDashed,
  Search,
  ArrowRight,
  Globe2,
} from "lucide-react";
import type { ControlImplementation, Node, ObjectTypeBrief } from "../lib/types";

type FilterStatus = "all" | "implemented" | "neglected" | "pending";

// Derive the *domain* kind for a control implementation: the object type of
// the targeted node (agent/tool/info_system/...), the literal "edge" for
// edge-scope rows, or "system" for system-wide ones. This replaces the raw
// graph-primitive target_kind with the product-level concept the user cares
// about when filtering.
function resolveDomainKind(impl: ControlImplementation, nodeMap: Map<string, Node>): string {
  if (impl.target_kind === "system") return "system";
  if (impl.target_kind === "edge") return "edge";
  if (impl.target_id) {
    const node = nodeMap.get(impl.target_id);
    if (node?.object_type_id) return node.object_type_id;
  }
  return impl.target_kind;
}

// Synthetic "kinds" produced by `resolveDomainKind` that aren't object types
// in the catalogue but still need a label and icon.
const SYNTHETIC_KIND_LABEL_KEYS: Record<string, string> = {
  edge: "productEditor.controls.kind.edge",
  system: "productEditor.controls.kind.system",
};

function getKindLabel(
  kind: string,
  t: TFunction,
  objectTypes: ObjectTypeBrief[]
): string {
  const syntheticKey = SYNTHETIC_KIND_LABEL_KEYS[kind];
  if (syntheticKey) {
    const translated = t(syntheticKey);
    if (translated && translated !== syntheticKey) return translated;
  }
  const ot = objectTypes.find((o) => o.id === kind);
  return getObjectTypeLabel(kind, ot, t);
}

export function ControlsView() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const {
    currentAssessmentId,
    controlImplementations,
    setControlImplementationStatus,
    analysis,
    controls,
    draft,
    threats,
    predicates,
    objectTypes,
  } = useGraphStore();

  const objectTypeById = useMemo(
    () => new Map(objectTypes.map((o) => [o.id, o])),
    [objectTypes]
  );

  const getKindIcon = (kind: string) => {
    if (kind === "edge" || kind === "system") return getIcon(kind);
    const ot = objectTypeById.get(kind);
    return getIcon(ot?.icon);
  };

  const [filterKind, setFilterKind] = useState<string>("all");
  const [filterStatus, setFilterStatus] = useState<FilterStatus>("all");

  const nodeMap = useMemo(
    () => new Map(draft.nodes.map((n) => [n.node_id, n])),
    [draft.nodes]
  );
  const edgeMap = useMemo(
    () => new Map(draft.edges.map((e) => [e.edge_id, e])),
    [draft.edges]
  );
  const controlMap = useMemo(
    () => new Map(controls.map((c) => [c.control_id, c])),
    [controls]
  );

  // Render a human-readable label for an implementation's target instead of
  // showing the raw UUID. For nodes uses the node's name; for edges always
  // shows the "from → to" composition (edge.name is auto-generated and often
  // unhelpful for the assessor). Falls back to "(missing)" badge if the
  // referenced entity has been deleted from the draft.
  const getTargetLabel = (impl: ControlImplementation): string | null => {
    if (impl.target_kind === "system" || !impl.target_id) return null;
    if (impl.target_kind === "node") {
      const node = nodeMap.get(impl.target_id);
      return node?.name ?? `(${t("productEditor.controls.targetMissing")})`;
    }
    if (impl.target_kind === "edge") {
      const edge = edgeMap.get(impl.target_id);
      if (!edge) return `(${t("productEditor.controls.targetMissing")})`;
      const from = nodeMap.get(edge.from_node_id)?.name ?? edge.from_node_id;
      const to = nodeMap.get(edge.to_node_id)?.name ?? edge.to_node_id;
      return `${from} → ${to}`;
    }
    return impl.target_id;
  };
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedControls, setExpandedControls] = useState<Set<string>>(new Set());

  // Merge DB-backed implementations with virtual placeholders for any
  // (control × target) pair required by an applicable threat but not yet
  // recorded. Without this the page would only count rows the user has
  // explicitly touched, producing misleading "100%" coverage when most
  // required controls are silently absent.
  const displayedImplementations = useMemo<ControlImplementation[]>(() => {
    const byKey = new Map<string, ControlImplementation>();
    for (const ci of controlImplementations) {
      byKey.set(`${ci.control_id}:${ci.target_kind}:${ci.target_id || ""}`, ci);
    }

    if (analysis) {
      const controlLookup = new Map(controls.map((c) => [c.control_id, c]));
      for (const threat of analysis.applicable_threats) {
        for (const controlId of threat.required_controls) {
          const key = `${controlId}:${threat.target_kind}:${threat.target_id}`;
          if (byKey.has(key)) continue;
          const ctrl = controlLookup.get(controlId);
          byKey.set(key, {
            id: `virtual:${key}`,
            assessment_id: currentAssessmentId || "",
            control_id: controlId,
            target_kind: threat.target_kind,
            target_id: threat.target_id,
            status: "not_implemented",
            updated_at: "",
            control_title: ctrl?.title,
            control_type: ctrl?.control_type,
            requirement_level: ctrl?.requirement_level,
          });
        }
      }
    }

    return Array.from(byKey.values());
  }, [controlImplementations, analysis, controls, currentAssessmentId]);

  // Aggregate stats across all implementations (unfiltered, for the summary)
  const overallStats = useMemo(() => {
    const total = displayedImplementations.length;
    let implemented = 0;
    let neglected = 0;
    for (const ci of displayedImplementations) {
      if (ci.status === "implemented") implemented++;
      else if (ci.status === "neglected") neglected++;
    }
    const pending = total - implemented - neglected;
    const coverage = total > 0 ? Math.round((implemented / total) * 100) : 0;
    return { total, implemented, neglected, pending, coverage };
  }, [displayedImplementations]);

  // Cheap (just a filter over applicable_threats); compute for all displayed
  // controls so re-expansion is instant and click handlers stay snappy.
  const tracesByControl = useMemo(() => {
    const m = new Map<string, ReturnType<typeof traceControl>>();
    if (!analysis) return m;
    for (const ci of displayedImplementations) {
      if (m.has(ci.control_id)) continue;
      m.set(
        ci.control_id,
        traceControl({
          controlId: ci.control_id,
          applicableThreats: analysis.applicable_threats,
          threats,
        })
      );
    }
    return m;
  }, [analysis, displayedImplementations, threats]);

  // Per-control cache for suggestions. The targeted check inside
  // suggestValueToDropThreat is O(applicability-conditions) — fast enough for
  // sync useMemo. Cache key is reference equality on draft/threats/predicates,
  // which suffices: store mutations always produce new refs.
  const suggestionCacheRef = useRef<{
    draft: typeof draft;
    threats: typeof threats;
    predicates: typeof predicates;
    byControl: Map<string, Record<string, boolean | string>>;
  } | null>(null);

  const suggestedByControl = useMemo(() => {
    const out = new Map<string, Record<string, boolean | string>>();
    if (!analysis) return out;
    if (
      !suggestionCacheRef.current ||
      suggestionCacheRef.current.draft !== draft ||
      suggestionCacheRef.current.threats !== threats ||
      suggestionCacheRef.current.predicates !== predicates
    ) {
      suggestionCacheRef.current = {
        draft,
        threats,
        predicates,
        byControl: new Map(),
      };
    }
    const cache = suggestionCacheRef.current.byControl;

    for (const controlId of expandedControls) {
      if (cache.has(controlId)) {
        out.set(controlId, cache.get(controlId)!);
        continue;
      }
      const entries = traceControl({
        controlId,
        applicableThreats: analysis.applicable_threats,
        threats,
      });
      const dict: Record<string, boolean | string> = {};
      for (const e of entries) {
        const suggested = suggestValueToDropThreat({
          state: draft,
          threats,
          predicates,
          threatId: e.threatId,
          caseId: e.caseId,
          targetKind: e.targetKind,
          targetId: e.nodeId,
          predicateKey: e.predicateKey,
        });
        if (suggested !== null) {
          dict[`${e.nodeId}::${e.predicateKey}::${e.threatId}`] = suggested;
        }
      }
      cache.set(controlId, dict);
      out.set(controlId, dict);
    }
    return out;
  }, [analysis, expandedControls, draft, threats, predicates]);

  // Group kinds present in the data so the filter row can render them with
  // visual separation: object types first, then "edge", then "system". The
  // object-type list stays dynamic — new types appear automatically.
  const presentKindGroups = useMemo(() => {
    const objects = new Set<string>();
    let hasEdge = false;
    let hasSystem = false;
    for (const ci of displayedImplementations) {
      const kind = resolveDomainKind(ci, nodeMap);
      if (kind === "edge") hasEdge = true;
      else if (kind === "system") hasSystem = true;
      else objects.add(kind);
    }
    return {
      objects: Array.from(objects).sort(),
      hasEdge,
      hasSystem,
    };
  }, [displayedImplementations, nodeMap]);

  // Group implementations by control_id, applying all active filters.
  const groupedImplementations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = displayedImplementations.filter((ci) => {
      if (filterKind !== "all" && resolveDomainKind(ci, nodeMap) !== filterKind) return false;
      if (filterStatus !== "all") {
        if (filterStatus === "pending" && ci.status !== "not_implemented") return false;
        if (filterStatus !== "pending" && ci.status !== filterStatus) return false;
      }
      if (q) {
        const hay = `${ci.control_id} ${ci.control_title || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const grouped: Record<string, ControlImplementation[]> = {};
    for (const ci of filtered) {
      if (!grouped[ci.control_id]) grouped[ci.control_id] = [];
      grouped[ci.control_id].push(ci);
    }
    return grouped;
  }, [displayedImplementations, nodeMap, filterKind, filterStatus, searchQuery]);

  const getControlInfo = (impls: ControlImplementation[]) => {
    const first = impls[0];
    const ctrl = controlMap.get(first.control_id);
    let implemented = 0;
    let neglected = 0;
    for (const i of impls) {
      if (i.status === "implemented") implemented++;
      else if (i.status === "neglected") neglected++;
    }
    const pending = impls.length - implemented - neglected;
    const progress = impls.length > 0 ? Math.round((implemented / impls.length) * 100) : 0;

    // Aggregate status drives the left stripe colour and decides overall posture
    let aggregate: "implemented" | "neglected" | "pending" | "mixed";
    if (implemented === impls.length) aggregate = "implemented";
    else if (neglected === impls.length) aggregate = "neglected";
    else if (implemented === 0 && neglected === 0) aggregate = "pending";
    else aggregate = "mixed";

    return {
      title: first.control_title || ctrl?.title || first.control_id,
      type: first.control_type ?? ctrl?.control_type,
      requirementLevel: first.requirement_level ?? ctrl?.requirement_level,
      description: ctrl?.description,
      counts: { implemented, neglected, pending, total: impls.length },
      progress,
      aggregate,
    };
  };

  const toggleExpanded = (controlId: string) => {
    setExpandedControls((prev) => {
      const next = new Set(prev);
      if (next.has(controlId)) next.delete(controlId);
      else next.add(controlId);
      return next;
    });
  };

  const handleSave = async (
    controlId: string,
    targetKind: string,
    targetId: string | null,
    status: string,
    notes: string
  ) => {
    await setControlImplementationStatus(controlId, targetKind, targetId, status, notes);
  };

  if (!currentAssessmentId) {
    return (
      <div className="h-full flex flex-col items-center justify-center bg-navy-50">
        <div className="text-center max-w-md p-8">
          <div className="w-12 h-12 mx-auto mb-4 rounded-full bg-white border border-navy-200 flex items-center justify-center">
            <Shield className="w-6 h-6 text-navy-400" />
          </div>
          <h3 className="text-lg font-semibold text-navy-900 mb-2">
            {t("productEditor.controls.noAssessment")}
          </h3>
          <p className="text-sm text-navy-500">
            {t("productEditor.controls.noAssessmentDesc")}
          </p>
        </div>
      </div>
    );
  }

  const controlIds = Object.keys(groupedImplementations);
  const hasAnyControls = displayedImplementations.length > 0;

  return (
    <div className="h-full overflow-auto bg-navy-50">
      <div className="p-5 space-y-4">
        {/* Page header — matches the structure used by sibling tabs */}
        <div>
          <div className="flex items-center gap-2 mb-1">
            <Shield className="w-5 h-5 text-emerald-500" />
            <h1 className="text-lg font-semibold text-navy-900">
              {t("productEditor.controls.title")}
            </h1>
          </div>
          {hasAnyControls && (
            <p className="text-sm text-navy-500 ml-7">
              {t("productEditor.controls.requiredCount", { count: overallStats.total })}
            </p>
          )}
        </div>

        {/* Summary header — coverage + status counts */}
        {hasAnyControls && (
          <div className="bg-white rounded-lg border border-navy-200 overflow-hidden">
            <div className="flex items-stretch divide-x divide-navy-100">
              {/* Coverage gauge */}
              <div className="flex-1 px-4 py-3">
                <div className="text-[10px] font-bold text-navy-500 uppercase tracking-widest mb-1.5">
                  {t("productEditor.controls.coverage")}
                </div>
                <div className="flex items-baseline gap-2 mb-2">
                  <span className="text-2xl font-semibold text-navy-900 tabular-nums">
                    {overallStats.coverage}
                  </span>
                  <span className="text-sm text-navy-400">%</span>
                  <span className="text-[11px] text-navy-400 ml-auto tabular-nums">
                    {overallStats.implemented}/{overallStats.total}
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-navy-100 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-emerald-400 transition-[width] duration-500"
                    style={{ width: `${overallStats.coverage}%` }}
                  />
                </div>
              </div>

              {/* Status counts as colored stat tiles */}
              <StatTile
                tone="emerald"
                icon={CheckCircle2}
                value={overallStats.implemented}
                label={t("productEditor.controlEditor.implemented")}
              />
              <StatTile
                tone="amber"
                icon={CircleDashed}
                value={overallStats.pending}
                label={t("productEditor.controls.pending")}
              />
              <StatTile
                tone="red"
                icon={XCircle}
                value={overallStats.neglected}
                label={t("productEditor.controlEditor.neglected")}
              />
            </div>
          </div>
        )}

        {/* Filter bar */}
        <div className="bg-white rounded-lg border border-navy-200 p-3 space-y-2">
          {/* Search */}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-navy-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t("productEditor.controls.searchPlaceholder")}
              className="w-full pl-9 pr-3 py-1.5 text-sm border border-navy-200 rounded-md focus:outline-none focus:ring-2 focus:ring-navy-300 bg-navy-50 placeholder:text-navy-400"
            />
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {/* Kind filter */}
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] font-bold text-navy-400 uppercase tracking-widest mr-1">
                {t("productEditor.controls.scope")}
              </span>
              <FilterPill
                active={filterKind === "all"}
                onClick={() => setFilterKind("all")}
              >
                {t("productEditor.threatsToolbar.all")}
              </FilterPill>
              {presentKindGroups.objects.length > 0 && <PillDivider />}
              {presentKindGroups.objects.map((kind) => {
                const Icon = getKindIcon(kind);
                return (
                  <FilterPill
                    key={kind}
                    active={filterKind === kind}
                    onClick={() => setFilterKind(kind)}
                  >
                    <Icon className="w-3 h-3" />
                    {getKindLabel(kind, t, objectTypes)}
                  </FilterPill>
                );
              })}
              {presentKindGroups.hasEdge && (
                <>
                  <PillDivider />
                  <FilterPill
                    active={filterKind === "edge"}
                    onClick={() => setFilterKind("edge")}
                  >
                    <ArrowRight className="w-3 h-3" />
                    {getKindLabel("edge", t, objectTypes)}
                  </FilterPill>
                </>
              )}
              {presentKindGroups.hasSystem && (
                <>
                  <PillDivider />
                  <FilterPill
                    active={filterKind === "system"}
                    onClick={() => setFilterKind("system")}
                  >
                    <Globe2 className="w-3 h-3" />
                    {getKindLabel("system", t, objectTypes)}
                  </FilterPill>
                </>
              )}
            </div>

            {/* Status filter */}
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] font-bold text-navy-400 uppercase tracking-widest mr-1">
                {t("productEditor.controls.status")}
              </span>
              <FilterPill
                active={filterStatus === "all"}
                onClick={() => setFilterStatus("all")}
              >
                {t("productEditor.threatsToolbar.all")}
              </FilterPill>
              <FilterPill
                active={filterStatus === "implemented"}
                onClick={() => setFilterStatus("implemented")}
                tone="emerald"
              >
                <CheckCircle2 className="w-3 h-3" />
                {t("productEditor.controlEditor.implemented")}
              </FilterPill>
              <FilterPill
                active={filterStatus === "pending"}
                onClick={() => setFilterStatus("pending")}
                tone="amber"
              >
                <CircleDashed className="w-3 h-3" />
                {t("productEditor.controls.pending")}
              </FilterPill>
              <FilterPill
                active={filterStatus === "neglected"}
                onClick={() => setFilterStatus("neglected")}
                tone="red"
              >
                <XCircle className="w-3 h-3" />
                {t("productEditor.controlEditor.neglected")}
              </FilterPill>
            </div>

            <span className="ml-auto text-[11px] text-navy-400 tabular-nums">
              {t("productEditor.controls.matched", {
                count: controlIds.length,
                total: Object.keys(
                  displayedImplementations.reduce<Record<string, true>>((acc, ci) => {
                    acc[ci.control_id] = true;
                    return acc;
                  }, {})
                ).length,
              })}
            </span>
          </div>
        </div>

        {/* Control groups */}
        <div className="space-y-2">
          {controlIds.map((controlId) => {
            const impls = groupedImplementations[controlId];
            const info = getControlInfo(impls);
            const isExpanded = expandedControls.has(controlId);
            const stripe = AGGREGATE_STRIPE[info.aggregate];

            return (
              <div
                key={controlId}
                className="relative bg-white rounded-lg border border-navy-200 overflow-hidden hover:border-navy-300 transition-colors animate-fade-in-up"
              >
                {/* Status stripe */}
                <div className={`absolute left-0 top-0 bottom-0 w-1 ${stripe}`} aria-hidden />

                {/* Header */}
                <button
                  type="button"
                  onClick={() => toggleExpanded(controlId)}
                  className="w-full flex items-center gap-3 pl-4 pr-3 py-3 text-left hover:bg-navy-50/40 transition-colors"
                >
                  <span className="text-navy-400 flex-shrink-0">
                    {isExpanded ? (
                      <ChevronDown className="w-4 h-4" />
                    ) : (
                      <ChevronRight className="w-4 h-4" />
                    )}
                  </span>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-semibold text-navy-900 truncate">
                        {info.title}
                      </span>
                      {info.type && (
                        <span className="text-[9px] font-mono px-1.5 py-px rounded bg-navy-100 text-navy-600 uppercase tracking-wider">
                          {info.type.replace(/_/g, " ")}
                        </span>
                      )}
                      {info.requirementLevel && (
                        <span
                          className={`text-[9px] px-1.5 py-px rounded font-bold uppercase tracking-wider ${
                            info.requirementLevel === "MANDATORY"
                              ? "bg-navy-800 text-white"
                              : "bg-navy-100 text-navy-600 border border-navy-200"
                          }`}
                        >
                          {info.requirementLevel}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] font-mono text-navy-400 mt-0.5 truncate">
                      {controlId}
                    </div>
                  </div>

                  {/* Status mini-chips + progress */}
                  <div className="flex items-center gap-3 flex-shrink-0">
                    <div className="hidden sm:flex items-center gap-1">
                      {info.counts.implemented > 0 && (
                        <CountChip
                          tone="emerald"
                          icon={CheckCircle2}
                          value={info.counts.implemented}
                        />
                      )}
                      {info.counts.pending > 0 && (
                        <CountChip
                          tone="amber"
                          icon={CircleDashed}
                          value={info.counts.pending}
                        />
                      )}
                      {info.counts.neglected > 0 && (
                        <CountChip
                          tone="red"
                          icon={XCircle}
                          value={info.counts.neglected}
                        />
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <div className="w-16 h-1 rounded-full bg-navy-100 overflow-hidden hidden sm:block">
                        <div
                          className={`h-full rounded-full transition-[width] duration-300 ${
                            info.progress === 100
                              ? "bg-emerald-500"
                              : info.progress > 0
                              ? "bg-amber-400"
                              : "bg-navy-200"
                          }`}
                          style={{ width: `${info.progress}%` }}
                        />
                      </div>
                      <span className="text-[11px] font-mono tabular-nums text-navy-500 min-w-[32px] text-right">
                        {info.counts.implemented}/{info.counts.total}
                      </span>
                    </div>
                  </div>
                </button>

                {/* Expanded body */}
                {isExpanded && (
                  <div className="border-t border-navy-100 pl-4 pr-3 py-3 space-y-2 animate-slide-up">
                    {info.description && (
                      <p className="text-xs text-navy-600 leading-relaxed mb-2 whitespace-pre-line">
                        {info.description}
                      </p>
                    )}
                    <ControlTrace
                      entries={tracesByControl.get(controlId) ?? []}
                      suggestedValueByEntry={suggestedByControl.get(controlId) ?? {}}
                      predicates={predicates}
                      onPickValue={(entry, suggested) => {
                        const params = new URLSearchParams();
                        params.set("tab", "data");
                        params.set("focusNode", entry.nodeId);
                        params.set("focusPredicate", entry.predicateKey);
                        params.set("suggestValue", String(suggested));
                        navigate(`?${params.toString()}`, { replace: false });
                      }}
                    />
                    {impls.map((impl) => {
                      const domainKind = resolveDomainKind(impl, nodeMap);
                      const KindIcon = getKindIcon(domainKind);
                      const targetLabel = getTargetLabel(impl);

                      return (
                        <div key={impl.id}>
                          <div className="flex items-center gap-1.5 text-[10px] text-navy-500 mb-1">
                            <KindIcon className="w-3 h-3" />
                            <span className="uppercase tracking-wider text-navy-400">
                              {getKindLabel(domainKind, t, objectTypes)}
                            </span>
                            {targetLabel && (
                              <>
                                <span className="text-navy-300">/</span>
                                <span className="text-navy-700 truncate" title={impl.target_id}>
                                  {targetLabel}
                                </span>
                              </>
                            )}
                          </div>
                          <ControlImplementationEditor
                            implementation={impl}
                            onSave={(status, notes) =>
                              handleSave(
                                impl.control_id,
                                impl.target_kind,
                                impl.target_id || null,
                                status,
                                notes
                              )
                            }
                          />
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Empty / no-match states */}
        {controlIds.length === 0 && hasAnyControls && (
          <div className="text-center py-12 bg-white rounded-lg border border-dashed border-navy-200">
            <div className="w-10 h-10 mx-auto mb-3 rounded-full bg-navy-50 flex items-center justify-center">
              <Search className="w-4 h-4 text-navy-400" />
            </div>
            <p className="text-sm font-medium text-navy-700 mb-1">
              {t("productEditor.controls.noMatch")}
            </p>
            <p className="text-xs text-navy-500">
              {t("productEditor.controls.noMatchHint")}
            </p>
          </div>
        )}

        {!hasAnyControls && (
          <div className="text-center text-navy-400 py-12">
            <div className="w-12 h-12 mx-auto mb-4 rounded-full bg-white border border-navy-200 flex items-center justify-center">
              <Shield className="w-6 h-6 text-navy-300" />
            </div>
            <p className="font-medium text-navy-600 mb-1">
              {t("productEditor.controls.none")}
            </p>
            <p className="text-sm">{t("productEditor.controls.noneDesc")}</p>
            <p className="text-sm mt-1">{t("productEditor.controls.noneHint")}</p>
          </div>
        )}
      </div>
    </div>
  );
}

const AGGREGATE_STRIPE: Record<"implemented" | "neglected" | "pending" | "mixed", string> = {
  implemented: "bg-emerald-500",
  neglected: "bg-red-500",
  pending: "bg-navy-200",
  mixed: "bg-amber-400",
};

function StatTile({
  tone,
  icon: Icon,
  value,
  label,
}: {
  tone: "emerald" | "amber" | "red";
  icon: typeof CheckCircle2;
  value: number;
  label: string;
}) {
  const toneClasses = {
    emerald: "text-emerald-600",
    amber: "text-amber-600",
    red: "text-red-600",
  }[tone];

  return (
    <div className="px-4 py-3 min-w-[110px]">
      <div className={`flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest mb-1.5 ${toneClasses}`}>
        <Icon className="w-3 h-3" />
        {label}
      </div>
      <div className="text-2xl font-semibold text-navy-900 tabular-nums">{value}</div>
    </div>
  );
}

function PillDivider() {
  return <span className="w-px h-4 bg-navy-200 mx-1" aria-hidden />;
}

function FilterPill({
  active,
  onClick,
  tone,
  children,
}: {
  active: boolean;
  onClick: () => void;
  tone?: "emerald" | "amber" | "red";
  children: React.ReactNode;
}) {
  const activeStyles = tone
    ? {
        emerald: "bg-emerald-500 text-white border-emerald-500",
        amber: "bg-amber-400 text-amber-950 border-amber-400",
        red: "bg-red-500 text-white border-red-500",
      }[tone]
    : "bg-navy-900 text-white border-navy-900";

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-md font-semibold border transition-all ${
        active
          ? activeStyles
          : "bg-white border-navy-200 text-navy-600 hover:bg-navy-50 hover:border-navy-300"
      }`}
    >
      {children}
    </button>
  );
}

function CountChip({
  tone,
  icon: Icon,
  value,
}: {
  tone: "emerald" | "amber" | "red";
  icon: typeof CheckCircle2;
  value: number;
}) {
  const toneClasses = {
    emerald: "bg-emerald-50 text-emerald-700 border-emerald-200",
    amber: "bg-amber-50 text-amber-800 border-amber-200",
    red: "bg-red-50 text-red-700 border-red-200",
  }[tone];

  return (
    <span
      className={`inline-flex items-center gap-1 text-[10px] font-semibold tabular-nums px-1.5 py-px rounded border ${toneClasses}`}
    >
      <Icon className="w-3 h-3" />
      {value}
    </span>
  );
}
