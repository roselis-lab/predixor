import type {
  ExportSettings,
  ReportModel,
  ReportSection,
  ReportLabels,
  MetadataView,
  NodeGroupView,
  NodeView,
  EdgeRowView,
  EdgeGroupView,
  NodePredicateView,
  ThreatCaseRow,
  ThreatView,
  ControlGroup,
  ControlView,
  CoverageRow,
  MatrixRow,
  RiskLevel,
} from "./types";
import type {
  GraphState,
  ProductMetadata,
  PredicateDefinition,
  Threat,
  Control,
  ImpactAnalysis,
  ControlImplementation,
} from "../types";

export interface BuildModelInput {
  draft: GraphState;
  draftMetadata: ProductMetadata;
  predicates: PredicateDefinition[];
  threats: Threat[];
  controls: Control[];
  analysis: ImpactAnalysis | null;
  coverageByRiskLevel: Record<string, { covered: number; total: number }>;
  currentProductId: string | null;
  controlImplementations: ControlImplementation[];
  diagramPngDataUrl: string | null;
  objectTypes: { id: string; description?: string }[];
  labels: ReportLabels;
}

export function buildReportModel(input: BuildModelInput, settings: ExportSettings): ReportModel {
  const sections: ReportSection[] = [];

  if (settings.metadata) sections.push({ kind: "metadata", data: buildMetadata(input) });
  if (settings.architecture) sections.push({ kind: "architecture", nodeGroups: buildNodeGroups(input), showSources: settings.architectureSources });
  if (settings.diagram) sections.push({ kind: "diagram", pngDataUrl: input.diagramPngDataUrl });
  if (settings.threats) {
    let threats = buildThreats(input);
    if (!settings.threatsIncludeNotApplicable) {
      threats = threats.filter((t) => t.applicableCount > 0);
    }
    sections.push({
      kind: "threats",
      threats,
      detail: settings.threatDetail,
      showApplicability: settings.threatApplicability,
      showExamples: settings.threatExamples,
    });
  }
  if (settings.controls) {
    let groups = buildControlGroups(input);
    if (!settings.controlsIncludeNotApplicable) {
      groups = groups
        .map((g) => ({ ...g, controls: g.controls.filter((c) => c.status !== "not-applicable") }))
        .filter((g) => g.controls.length > 0);
    }
    sections.push({ kind: "controls", groups });
  }
  if (settings.coverage) sections.push({ kind: "coverage", rows: buildCoverageRows(input) });
  if (settings.matrix && settings.threats && settings.controls) {
    sections.push({ kind: "matrix", rows: buildMatrixRows(input) });
  }

  return {
    productName: input.draftMetadata.name || "Untitled product",
    labels: input.labels,
    sections,
  };
}

function buildMetadata(input: BuildModelInput): MetadataView {
  return {
    name: input.draftMetadata.name || "Untitled product",
    version: input.draftMetadata.version || null,
    description: input.draftMetadata.description || null,
    comment: input.draftMetadata.comment || null,
    repositoryUrl: input.draftMetadata.repository_url || null,
    contact: input.draftMetadata.contact || null,
    assessor: input.draftMetadata.assessor || null,
    assessedAt: input.draftMetadata.assessed_at || null,
    createdAt: input.draftMetadata.created_at || null,
    generatedAt: new Date().toISOString().split("T")[0],
    productId: input.currentProductId,
  };
}

function predicateType(def: PredicateDefinition | undefined): "boolean" | "enum" | "string" {
  if (!def) return "string";
  if (def.type === "boolean") return "boolean";
  if (def.type === "enum" || def.allowed_values) return "enum";
  return "string";
}

function humanizeKey(key: string): string {
  return key.replace(/_/g, " ");
}

export function humanizePredicateForTest(
  key: string,
  rawValue: unknown,
  predicates: PredicateDefinition[],
  objectTypeId: string | null,
  labels: ReportLabels,
): NodePredicateView {
  const def = predicates.find(
    (p) =>
      p.key === key &&
      (objectTypeId === null ||
        !p.applies_to_object_type_ids ||
        p.applies_to_object_type_ids.includes(objectTypeId)),
  );
  const label = def?.title || humanizeKey(key);
  const type = predicateType(def);
  let valueStr: string;
  if (type === "boolean") {
    valueStr = rawValue === true || rawValue === "true" ? labels.yes : labels.no;
  } else {
    valueStr = String(rawValue);
  }
  const lookupKey = type === "boolean" ? String(rawValue) : valueStr;
  const valueDescription = def?.value_descriptions?.[lookupKey] ?? null;
  return { label, value: valueStr, valueDescription, source: null, type };
}

function buildNodeGroups(input: BuildModelInput): NodeGroupView[] {
  const nodeNameById = new Map(input.draft.nodes.map((n) => [n.node_id, n.name || n.node_id]));
  const nodeTypeById = new Map(input.draft.nodes.map((n) => [n.node_id, n.object_type_id]));

  const typeLabel = (id: string): string => {
    return (
      input.labels.objectTypeNames[id] ||
      input.objectTypes.find((t) => t.id === id)?.description ||
      id
    );
  };

  // Preserve insertion order: known objectTypes first, then any extras encountered in nodes.
  const groups = new Map<string, NodeView[]>();
  for (const otype of input.objectTypes) groups.set(otype.id, []);
  for (const n of input.draft.nodes) {
    if (!groups.has(n.object_type_id)) groups.set(n.object_type_id, []);
    groups.get(n.object_type_id)!.push(buildNodeView(n, input, nodeNameById, nodeTypeById, typeLabel));
  }
  const result: NodeGroupView[] = [];
  for (const [id, nodes] of groups) {
    if (nodes.length === 0) continue;
    result.push({ objectTypeId: id, typeLabel: typeLabel(id), nodes });
  }
  return result;
}

function buildNodeView(
  n: GraphState["nodes"][number],
  input: BuildModelInput,
  nodeNameById: Map<string, string>,
  nodeTypeById: Map<string, string>,
  typeLabel: (id: string) => string,
): NodeView {
  const predicates: NodePredicateView[] = input.draft.node_predicate_values
    .filter((pv) => pv.node_id === n.node_id)
    .map((pv) => ({
      ...humanizePredicateForTest(pv.predicate_key, pv.predicate_value, input.predicates, n.object_type_id, input.labels),
      source: pv.source?.trim() || null,
    }));

  const outgoing = input.draft.edges.filter((e) => e.from_node_id === n.node_id);
  const byToType = new Map<string, EdgeRowView[]>();
  for (const e of outgoing) {
    const toType = nodeTypeById.get(e.to_node_id) || "";
    if (!byToType.has(toType)) byToType.set(toType, []);
    const edgePreds: NodePredicateView[] = input.draft.edge_predicate_values
      .filter((pv) => pv.edge_id === e.edge_id)
      .map((pv) => ({
        ...humanizePredicateForTest(pv.predicate_key, pv.predicate_value, input.predicates, null, input.labels),
        source: pv.source?.trim() || null,
      }));
    byToType.get(toType)!.push({
      edgeId: e.edge_id,
      toName: nodeNameById.get(e.to_node_id) || e.to_node_id,
      description: (e as { description?: string | null }).description ?? null,
      comment: (e as { comment?: string | null }).comment ?? null,
      predicates: edgePreds,
    });
  }
  const outgoingEdges: EdgeGroupView[] = Array.from(byToType.entries()).map(([toId, edges]) => ({
    toObjectTypeId: toId,
    toTypeLabel: typeLabel(toId),
    edges,
  }));

  return {
    nodeId: n.node_id,
    name: n.name || n.node_id,
    objectTypeId: n.object_type_id,
    description: n.description ?? null,
    comment: (n as { comment?: string | null }).comment ?? null,
    predicates,
    outgoingEdges,
  };
}

function buildThreats(input: BuildModelInput): ThreatView[] {
  const nodeNameById = new Map(input.draft.nodes.map((n) => [n.node_id, n.name || n.node_id]));
  const edgeLabelById = new Map<string, string>();
  for (const e of input.draft.edges) {
    const from = nodeNameById.get(e.from_node_id) || e.from_node_id;
    const to = nodeNameById.get(e.to_node_id) || e.to_node_id;
    edgeLabelById.set(e.edge_id, `${from} → ${to}`);
  }

  type AT = { threat_id: string; case_id: string; target_id: string; required_controls: string[] };
  const applicableByThreat = new Map<string, AT[]>();
  if (input.analysis) {
    for (const at of input.analysis.applicable_threats as unknown as AT[]) {
      const list = applicableByThreat.get(at.threat_id) || [];
      list.push(at);
      applicableByThreat.set(at.threat_id, list);
    }
  }

  return input.threats.map((t) => {
    const applicable = applicableByThreat.get(t.threat_id) || [];
    const caseRows: ThreatCaseRow[] = applicable.map((at) => {
      const tcase = t.cases.find((c) => c.case_id === at.case_id);
      const targetKind = tcase?.target?.kind ?? "node";
      const label =
        targetKind === "edge"
          ? edgeLabelById.get(at.target_id) || at.target_id
          : nodeNameById.get(at.target_id) || at.target_id;
      return {
        caseId: at.case_id,
        caseTitle: tcase?.title ?? null,
        targetLabel: label,
        applicability: applicabilityToStrings(tcase),
        controlIds: at.required_controls,
      };
    });
    return {
      threatId: t.threat_id,
      title: t.title,
      description: t.description ?? null,
      examples: extractExamples(t),
      consequences: extractConsequences(t),
      caseRows,
      applicableCount: caseRows.length,
    };
  });
}

function applicabilityToStrings(tcase?: { applicability?: { all_of?: unknown[] } } | null): string[] {
  if (!tcase?.applicability?.all_of) return [];
  return tcase.applicability.all_of
    .map((cond) => {
      if (typeof cond === "string") return humanizeKey(cond.split(".").pop() || cond);
      if (typeof cond === "object" && cond && "eq" in cond) {
        const eq = (cond as { eq: { key: string; value: unknown } }).eq;
        return `${humanizeKey(eq.key.split(".").pop() || eq.key)} = ${eq.value}`;
      }
      return JSON.stringify(cond);
    })
    .filter(Boolean);
}

function extractExamples(t: Threat): string[] {
  if (!t.examples || !Array.isArray(t.examples)) return [];
  return t.examples
    .map((e) => {
      if (typeof e === "string") return e;
      if (typeof e === "object" && e !== null) {
        const obj = e as { description?: unknown; attack?: unknown };
        return typeof obj.description === "string"
          ? obj.description
          : typeof obj.attack === "string"
            ? obj.attack
            : "";
      }
      return "";
    })
    .filter(Boolean);
}

function extractConsequences(t: Threat): string[] {
  if (!t.consequences) return [];
  if (typeof t.consequences === "string") return [t.consequences];
  return [];
}

function buildControlGroups(input: BuildModelInput): ControlGroup[] {
  const requiredCtrlIds = new Set<string>();
  const usageCount = new Map<string, number>();
  if (input.analysis) {
    for (const at of input.analysis.applicable_threats as unknown as { required_controls: string[] }[]) {
      const seenInCase = new Set<string>();
      for (const cid of at.required_controls) {
        requiredCtrlIds.add(cid);
        if (!seenInCase.has(cid)) {
          usageCount.set(cid, (usageCount.get(cid) ?? 0) + 1);
          seenInCase.add(cid);
        }
      }
    }
  }
  const implementedIds = new Set<string>();
  const neglectedIds = new Set<string>();
  for (const impl of input.controlImplementations) {
    if (impl.status === "implemented") implementedIds.add(impl.control_id);
    else if (impl.status === "neglected") neglectedIds.add(impl.control_id);
  }
  const views: ControlView[] = input.controls.map((c) => {
    let status: ControlView["status"];
    if (implementedIds.has(c.control_id)) status = "implemented";
    else if (neglectedIds.has(c.control_id)) status = "neglected";
    else if (requiredCtrlIds.has(c.control_id)) status = "gap";
    else status = "not-applicable";
    return {
      controlId: c.control_id,
      title: c.title || c.control_id,
      description: c.description ?? null,
      type: c.control_type ?? "",
      requirementLevel: c.requirement_level ?? "",
      status,
      usageCount: usageCount.get(c.control_id) ?? 0,
    };
  });
  const groupsMap = new Map<string, ControlView[]>();
  for (const v of views) {
    if (!groupsMap.has(v.requirementLevel)) groupsMap.set(v.requirementLevel, []);
    groupsMap.get(v.requirementLevel)!.push(v);
  }
  return Array.from(groupsMap.entries()).map(([level, ctrls]) => {
    ctrls.sort((a, b) => b.usageCount - a.usageCount || a.controlId.localeCompare(b.controlId));
    return {
      level,
      levelLabel: input.labels.requirementLevelNames[level] || level,
      controls: ctrls,
    };
  });
}

function buildCoverageRows(input: BuildModelInput): CoverageRow[] {
  const levels: RiskLevel[] = ["critical", "high", "medium", "low"];
  return levels.map((level) => ({
    level,
    covered: input.coverageByRiskLevel[level]?.covered ?? 0,
    total: input.coverageByRiskLevel[level]?.total ?? 0,
  }));
}

function buildMatrixRows(input: BuildModelInput): MatrixRow[] {
  const map = new Map<string, { title: string; ctrls: Set<string> }>();
  if (input.analysis) {
    for (const at of input.analysis.applicable_threats as unknown as {
      threat_id: string;
      required_controls: string[];
    }[]) {
      const t = input.threats.find((x) => x.threat_id === at.threat_id);
      if (!map.has(at.threat_id))
        map.set(at.threat_id, { title: t?.title || at.threat_id, ctrls: new Set() });
      for (const cid of at.required_controls) map.get(at.threat_id)!.ctrls.add(cid);
    }
  }
  return Array.from(map.entries()).map(([threatId, { title, ctrls }]) => ({
    threatId,
    threatTitle: title,
    controlIds: Array.from(ctrls).sort(),
  }));
}
