import { describe, it, expect } from "vitest";
import { buildReportModel, humanizePredicateForTest, type BuildModelInput } from "../lib/product-report/build-model";
import { DEFAULT_EXPORT_SETTINGS, DEFAULT_LABELS, type ReportLabels } from "../lib/product-report/types";
import type { GraphState, ProductMetadata, Threat, Control, PredicateDefinition, ImpactAnalysis, ControlImplementation } from "../lib/types";

const minimalInput = (): BuildModelInput => ({
  draft: {
    nodes: [{ node_id: "n1", object_type_id: "agent", name: "Agent A", description: null }],
    edges: [],
    node_predicate_values: [],
    edge_predicate_values: [],
  } as unknown as GraphState,
  draftMetadata: { name: "Test Product", version: "v1", assessor: "Alice", assessed_at: "2026-05-01" } as ProductMetadata,
  predicates: [] as PredicateDefinition[],
  threats: [] as Threat[],
  controls: [] as Control[],
  controlImplementations: [],
  analysis: null as ImpactAnalysis | null,
  coverageByRiskLevel: { critical: { covered: 0, total: 0 }, high: { covered: 0, total: 0 }, medium: { covered: 0, total: 0 }, low: { covered: 0, total: 0 } },
  currentProductId: "prod-1",
  diagramPngDataUrl: null,
  objectTypes: [],
  labels: DEFAULT_LABELS,
});

describe("buildReportModel — section gating", () => {
  it("includes all enabled sections by default", () => {
    const model = buildReportModel(minimalInput(), DEFAULT_EXPORT_SETTINGS);
    const kinds = model.sections.map((s) => s.kind);
    expect(kinds).toEqual(["metadata", "architecture", "diagram", "threats", "controls", "coverage", "matrix"]);
  });

  it("omits metadata section when disabled", () => {
    const model = buildReportModel(minimalInput(), { ...DEFAULT_EXPORT_SETTINGS, metadata: false });
    expect(model.sections.find((s) => s.kind === "metadata")).toBeUndefined();
  });

  it("omits matrix when threats or controls disabled", () => {
    const noThreats = buildReportModel(minimalInput(), { ...DEFAULT_EXPORT_SETTINGS, threats: false });
    expect(noThreats.sections.find((s) => s.kind === "matrix")).toBeUndefined();
    const noControls = buildReportModel(minimalInput(), { ...DEFAULT_EXPORT_SETTINGS, controls: false });
    expect(noControls.sections.find((s) => s.kind === "matrix")).toBeUndefined();
  });

  it("propagates threat detail level into the section", () => {
    const summary = buildReportModel(minimalInput(), { ...DEFAULT_EXPORT_SETTINGS, threatDetail: "summary" });
    const section = summary.sections.find((s) => s.kind === "threats");
    expect(section).toBeDefined();
    if (section?.kind === "threats") expect(section.detail).toBe("summary");
  });

  it("uses productName from draftMetadata", () => {
    const model = buildReportModel(minimalInput(), DEFAULT_EXPORT_SETTINGS);
    expect(model.productName).toBe("Test Product");
  });

  it("includes diagram pngDataUrl when provided", () => {
    const input = { ...minimalInput(), diagramPngDataUrl: "data:image/png;base64,abc" };
    const model = buildReportModel(input, DEFAULT_EXPORT_SETTINGS);
    const section = model.sections.find((s) => s.kind === "diagram");
    if (section?.kind === "diagram") expect(section.pngDataUrl).toBe("data:image/png;base64,abc");
  });

  it("propagates labels into the model", () => {
    const model = buildReportModel(minimalInput(), DEFAULT_EXPORT_SETTINGS);
    expect(model.labels).toBe(DEFAULT_LABELS);
  });

  it("buildMetadata includes new fields and injects generatedAt", () => {
    const input: BuildModelInput = {
      ...minimalInput(),
      draftMetadata: {
        name: "P",
        version: "1.0",
        description: "Multi-line\ndesc",
        comment: "Notes",
        repository_url: "https://example.com",
        contact: "x@y.z",
        assessor: "Team",
        assessed_at: "2026-05-01",
        created_at: "2026-04-01T10:00:00Z",
      } as ProductMetadata,
    };
    const model = buildReportModel(input, DEFAULT_EXPORT_SETTINGS);
    const meta = model.sections.find((s) => s.kind === "metadata");
    expect(meta?.kind).toBe("metadata");
    if (meta?.kind !== "metadata") return;
    expect(meta.data.description).toBe("Multi-line\ndesc");
    expect(meta.data.comment).toBe("Notes");
    expect(meta.data.repositoryUrl).toBe("https://example.com");
    expect(meta.data.contact).toBe("x@y.z");
    expect(meta.data.createdAt).toBe("2026-04-01T10:00:00Z");
    expect(meta.data.generatedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("buildMetadata leaves new fields null when absent", () => {
    const model = buildReportModel(minimalInput(), DEFAULT_EXPORT_SETTINGS);
    const meta = model.sections.find((s) => s.kind === "metadata");
    if (meta?.kind !== "metadata") throw new Error("metadata missing");
    expect(meta.data.description).toBeNull();
    expect(meta.data.comment).toBeNull();
    expect(meta.data.repositoryUrl).toBeNull();
    expect(meta.data.contact).toBeNull();
    expect(meta.data.createdAt).toBeNull();
  });
});

describe("buildNodeGroups", () => {
  const minimal = (over: Partial<BuildModelInput>): BuildModelInput => ({
    ...minimalInput(),
    ...over,
  });

  it("groups nodes by object_type using objectTypes for typeLabel", () => {
    const input = minimal({
      draft: {
        nodes: [
          { node_id: "a1", object_type_id: "agent", name: "A1", description: null },
          { node_id: "t1", object_type_id: "tool", name: "T1", description: null },
          { node_id: "a2", object_type_id: "agent", name: "A2", description: null },
        ],
        edges: [],
        node_predicate_values: [],
        edge_predicate_values: [],
      } as unknown as GraphState,
      objectTypes: [{ id: "agent", description: "Agent" }, { id: "tool", description: "Tool" }],
      labels: { ...DEFAULT_LABELS, objectTypeNames: { agent: "Agents", tool: "Tools" } },
    });
    const model = buildReportModel(input, DEFAULT_EXPORT_SETTINGS);
    const arch = model.sections.find((s) => s.kind === "architecture");
    if (arch?.kind !== "architecture") throw new Error("expected architecture section");
    expect(arch.nodeGroups).toHaveLength(2);
    expect(arch.nodeGroups[0].objectTypeId).toBe("agent");
    expect(arch.nodeGroups[0].typeLabel).toBe("Agents");
    expect(arch.nodeGroups[0].nodes).toHaveLength(2);
    expect(arch.nodeGroups[1].objectTypeId).toBe("tool");
  });

  it("falls back to objectType.description then id when label not in labels.objectTypeNames", () => {
    const input = minimal({
      draft: {
        nodes: [{ node_id: "n1", object_type_id: "exotic", name: "X", description: null }],
        edges: [],
        node_predicate_values: [],
        edge_predicate_values: [],
      } as unknown as GraphState,
      objectTypes: [{ id: "exotic", description: "Exotic Type" }],
      labels: { ...DEFAULT_LABELS, objectTypeNames: {} },
    });
    const model = buildReportModel(input, DEFAULT_EXPORT_SETTINGS);
    const arch = model.sections.find((s) => s.kind === "architecture");
    if (arch?.kind !== "architecture") throw new Error("expected architecture");
    expect(arch.nodeGroups[0].typeLabel).toBe("Exotic Type");
  });

  it("populates outgoingEdges sub-grouped by to-type", () => {
    const input = minimal({
      draft: {
        nodes: [
          { node_id: "a1", object_type_id: "agent", name: "A1", description: null },
          { node_id: "t1", object_type_id: "tool", name: "T1", description: null },
          { node_id: "t2", object_type_id: "tool", name: "T2", description: null },
          { node_id: "i1", object_type_id: "info_system", name: "CRM", description: null },
        ],
        edges: [
          { edge_id: "e1", from_node_id: "a1", to_node_id: "t1" },
          { edge_id: "e2", from_node_id: "a1", to_node_id: "t2" },
          { edge_id: "e3", from_node_id: "a1", to_node_id: "i1" },
        ],
        node_predicate_values: [],
        edge_predicate_values: [],
      } as unknown as GraphState,
      objectTypes: [{ id: "agent" }, { id: "tool" }, { id: "info_system" }],
      labels: { ...DEFAULT_LABELS, objectTypeNames: { agent: "Agents", tool: "Tools", info_system: "Info" } },
    });
    const model = buildReportModel(input, DEFAULT_EXPORT_SETTINGS);
    const arch = model.sections.find((s) => s.kind === "architecture");
    if (arch?.kind !== "architecture") throw new Error("expected architecture");
    const a1 = arch.nodeGroups.find((g) => g.objectTypeId === "agent")?.nodes[0];
    expect(a1?.outgoingEdges).toHaveLength(2);
    const toTools = a1?.outgoingEdges.find((g) => g.toObjectTypeId === "tool");
    expect(toTools?.toTypeLabel).toBe("Tools");
    expect(toTools?.edges).toHaveLength(2);
    expect(toTools?.edges[0].toName).toBe("T1");
  });

  it("nodes with no outgoing edges have empty outgoingEdges array", () => {
    const input = minimal({
      draft: {
        nodes: [{ node_id: "i1", object_type_id: "info_system", name: "CRM", description: null }],
        edges: [],
        node_predicate_values: [],
        edge_predicate_values: [],
      } as unknown as GraphState,
      objectTypes: [{ id: "info_system" }],
    });
    const model = buildReportModel(input, DEFAULT_EXPORT_SETTINGS);
    const arch = model.sections.find((s) => s.kind === "architecture");
    if (arch?.kind !== "architecture") throw new Error("expected architecture");
    expect(arch.nodeGroups[0].nodes[0].outgoingEdges).toEqual([]);
  });

  it("includes node.comment in NodeView", () => {
    const input = minimal({
      draft: {
        nodes: [{ node_id: "n1", object_type_id: "agent", name: "N", description: "D", comment: "C" }],
        edges: [],
        node_predicate_values: [],
        edge_predicate_values: [],
      } as unknown as GraphState,
      objectTypes: [{ id: "agent" }],
    });
    const model = buildReportModel(input, DEFAULT_EXPORT_SETTINGS);
    const arch = model.sections.find((s) => s.kind === "architecture");
    if (arch?.kind !== "architecture") throw new Error("expected architecture");
    expect(arch.nodeGroups[0].nodes[0].comment).toBe("C");
  });
});

describe("threats not-applicable filter", () => {
  it("filters out threats with applicableCount=0 by default", () => {
    const input: BuildModelInput = {
      ...minimalInput(),
      threats: [
        { threat_id: "T1", title: "Applicable", description: null, examples: [], cases: [{ case_id: "T1::a", title: null, target: { kind: "node" }, applicability: { all_of: [] }, required_controls: [] }] } as unknown as Threat,
        { threat_id: "T2", title: "Not Applicable", description: null, examples: [], cases: [] } as unknown as Threat,
      ],
      analysis: {
        applicable_threats: [{ threat_id: "T1", case_id: "T1::a", target_id: "n1", required_controls: [] }],
      } as unknown as ImpactAnalysis,
    };
    const model = buildReportModel(input, DEFAULT_EXPORT_SETTINGS);
    const threats = model.sections.find((s) => s.kind === "threats");
    if (threats?.kind !== "threats") throw new Error("expected threats");
    expect(threats.threats.map((t) => t.threatId)).toEqual(["T1"]);
  });

  it("includes not-applicable threats when threatsIncludeNotApplicable=true", () => {
    const input: BuildModelInput = {
      ...minimalInput(),
      threats: [
        { threat_id: "T1", title: "Applicable", description: null, examples: [], cases: [] } as unknown as Threat,
        { threat_id: "T2", title: "Not Applicable", description: null, examples: [], cases: [] } as unknown as Threat,
      ],
    };
    const model = buildReportModel(input, { ...DEFAULT_EXPORT_SETTINGS, threatsIncludeNotApplicable: true });
    const threats = model.sections.find((s) => s.kind === "threats");
    if (threats?.kind !== "threats") throw new Error("expected threats");
    expect(threats.threats.map((t) => t.threatId)).toEqual(["T1", "T2"]);
  });
});

describe("buildThreats caseRows", () => {
  it("explodes one row per (case, target)", () => {
    const input: BuildModelInput = {
      ...minimalInput(),
      draft: {
        nodes: [
          { node_id: "a", object_type_id: "agent", name: "Agent A", description: null },
          { node_id: "b", object_type_id: "tool", name: "Tool B", description: null },
        ],
        edges: [],
        node_predicate_values: [],
        edge_predicate_values: [],
      } as unknown as GraphState,
      threats: [
        {
          threat_id: "T1",
          title: "Threat",
          description: null,
          examples: [],
          cases: [
            {
              case_id: "T1::a",
              title: "Case A",
              target: { kind: "node", object_type_ids: ["agent"] },
              applicability: { all_of: [] },
              required_controls: [],
            },
          ],
        } as unknown as Threat,
      ],
      analysis: {
        applicable_threats: [
          { threat_id: "T1", case_id: "T1::a", target_id: "a", required_controls: ["C1"] },
          { threat_id: "T1", case_id: "T1::a", target_id: "b", required_controls: ["C1"] },
        ],
      } as unknown as ImpactAnalysis,
    };
    const model = buildReportModel(input, DEFAULT_EXPORT_SETTINGS);
    const threats = model.sections.find((s) => s.kind === "threats");
    if (threats?.kind !== "threats") throw new Error("expected threats");
    expect(threats.threats[0].caseRows).toHaveLength(2);
    expect(threats.threats[0].caseRows[0].targetLabel).toBe("Agent A");
    expect(threats.threats[0].caseRows[1].targetLabel).toBe("Tool B");
  });

  it("resolves edge target to 'From → To' label", () => {
    const input: BuildModelInput = {
      ...minimalInput(),
      draft: {
        nodes: [
          { node_id: "a", object_type_id: "agent", name: "Agent A", description: null },
          { node_id: "t", object_type_id: "tool", name: "Tool T", description: null },
        ],
        edges: [{ edge_id: "e1", from_node_id: "a", to_node_id: "t" }],
        node_predicate_values: [],
        edge_predicate_values: [],
      } as unknown as GraphState,
      threats: [
        {
          threat_id: "T1",
          title: "Threat",
          description: null,
          examples: [],
          cases: [
            {
              case_id: "T1::edge",
              title: null,
              target: { kind: "edge", from_object_type_ids: ["agent"], to_object_type_ids: ["tool"] },
              applicability: { all_of: [] },
              required_controls: [],
            },
          ],
        } as unknown as Threat,
      ],
      analysis: {
        applicable_threats: [
          { threat_id: "T1", case_id: "T1::edge", target_id: "e1", required_controls: [] },
        ],
      } as unknown as ImpactAnalysis,
    };
    const model = buildReportModel(input, DEFAULT_EXPORT_SETTINGS);
    const threats = model.sections.find((s) => s.kind === "threats");
    if (threats?.kind !== "threats") throw new Error("expected threats");
    expect(threats.threats[0].caseRows[0].targetLabel).toBe("Agent A → Tool T");
  });

  it("falls back to raw id when target not found", () => {
    const input: BuildModelInput = {
      ...minimalInput(),
      threats: [
        {
          threat_id: "T1",
          title: "T",
          description: null,
          examples: [],
          cases: [{ case_id: "T1::x", title: null, target: { kind: "node" }, applicability: { all_of: [] }, required_controls: [] }],
        } as unknown as Threat,
      ],
      analysis: {
        applicable_threats: [{ threat_id: "T1", case_id: "T1::x", target_id: "unknown-uuid", required_controls: [] }],
      } as unknown as ImpactAnalysis,
    };
    const model = buildReportModel(input, DEFAULT_EXPORT_SETTINGS);
    const threats = model.sections.find((s) => s.kind === "threats");
    if (threats?.kind !== "threats") throw new Error("expected threats");
    expect(threats.threats[0].caseRows[0].targetLabel).toBe("unknown-uuid");
  });

  it("propagates applicability and controlIds from analysis + threat case", () => {
    const input: BuildModelInput = {
      ...minimalInput(),
      draft: {
        nodes: [{ node_id: "n", object_type_id: "agent", name: "N", description: null }],
        edges: [],
        node_predicate_values: [],
        edge_predicate_values: [],
      } as unknown as GraphState,
      threats: [
        {
          threat_id: "T1",
          title: "T",
          description: null,
          examples: [],
          cases: [
            {
              case_id: "T1::c",
              title: "C",
              target: { kind: "node" },
              applicability: { all_of: ["foo.bar", { eq: { key: "user_input", value: "DIRECT" } }] },
              required_controls: [],
            },
          ],
        } as unknown as Threat,
      ],
      analysis: {
        applicable_threats: [
          { threat_id: "T1", case_id: "T1::c", target_id: "n", required_controls: ["C1", "C2"] },
        ],
      } as unknown as ImpactAnalysis,
    };
    const model = buildReportModel(input, DEFAULT_EXPORT_SETTINGS);
    const threats = model.sections.find((s) => s.kind === "threats");
    if (threats?.kind !== "threats") throw new Error("expected threats");
    expect(threats.threats[0].caseRows[0].applicability).toEqual(["bar", "user input = DIRECT"]);
    expect(threats.threats[0].caseRows[0].controlIds).toEqual(["C1", "C2"]);
  });
});

describe("controls not-applicable filter", () => {
  it("filters out not-applicable controls by default", () => {
    const input: BuildModelInput = {
      ...minimalInput(),
      controls: [
        { control_id: "C-used", title: "Used", description: null, control_type: "p", requirement_level: "mandatory" } as unknown as Control,
        { control_id: "C-unused", title: "Unused", description: null, control_type: "p", requirement_level: "mandatory" } as unknown as Control,
      ],
      analysis: {
        applicable_threats: [{ threat_id: "T1", case_id: "T1::a", target_id: "n1", required_controls: ["C-used"] }],
      } as unknown as ImpactAnalysis,
    };
    const model = buildReportModel(input, DEFAULT_EXPORT_SETTINGS);
    const c = model.sections.find((s) => s.kind === "controls");
    if (c?.kind !== "controls") throw new Error("expected controls");
    expect(c.groups[0].controls.map((x) => x.controlId)).toEqual(["C-used"]);
  });

  it("includes not-applicable controls when controlsIncludeNotApplicable=true", () => {
    const input: BuildModelInput = {
      ...minimalInput(),
      controls: [
        { control_id: "C-used", title: "Used", description: null, control_type: "p", requirement_level: "mandatory" } as unknown as Control,
        { control_id: "C-unused", title: "Unused", description: null, control_type: "p", requirement_level: "mandatory" } as unknown as Control,
      ],
      analysis: {
        applicable_threats: [{ threat_id: "T1", case_id: "T1::a", target_id: "n1", required_controls: ["C-used"] }],
      } as unknown as ImpactAnalysis,
    };
    const model = buildReportModel(input, { ...DEFAULT_EXPORT_SETTINGS, controlsIncludeNotApplicable: true });
    const c = model.sections.find((s) => s.kind === "controls");
    if (c?.kind !== "controls") throw new Error("expected controls");
    expect(c.groups[0].controls.map((x) => x.controlId)).toEqual(["C-used", "C-unused"]);
  });

  it("drops empty groups after filtering", () => {
    const input: BuildModelInput = {
      ...minimalInput(),
      controls: [
        { control_id: "C-na", title: "NA", description: null, control_type: "p", requirement_level: "recommended" } as unknown as Control,
        { control_id: "C-used", title: "U", description: null, control_type: "p", requirement_level: "mandatory" } as unknown as Control,
      ],
      analysis: {
        applicable_threats: [{ threat_id: "T1", case_id: "T1::a", target_id: "n1", required_controls: ["C-used"] }],
      } as unknown as ImpactAnalysis,
    };
    const model = buildReportModel(input, DEFAULT_EXPORT_SETTINGS);
    const c = model.sections.find((s) => s.kind === "controls");
    if (c?.kind !== "controls") throw new Error("expected controls");
    expect(c.groups.map((g) => g.level)).toEqual(["mandatory"]);
  });
});

describe("buildControlGroups", () => {
  it("groups by requirement_level using labels.requirementLevelNames", () => {
    const input: BuildModelInput = {
      ...minimalInput(),
      controls: [
        { control_id: "C1", title: "C1", description: null, control_type: "p", requirement_level: "mandatory" } as unknown as Control,
        { control_id: "C2", title: "C2", description: null, control_type: "p", requirement_level: "recommended" } as unknown as Control,
      ],
      labels: { ...DEFAULT_LABELS, requirementLevelNames: { mandatory: "Обязательные", recommended: "Рекомендуемые" } },
    };
    const model = buildReportModel(input, { ...DEFAULT_EXPORT_SETTINGS, controlsIncludeNotApplicable: true });
    const c = model.sections.find((s) => s.kind === "controls");
    if (c?.kind !== "controls") throw new Error("expected controls");
    expect(c.groups).toHaveLength(2);
    expect(c.groups.find((g) => g.level === "mandatory")?.levelLabel).toBe("Обязательные");
  });

  it("computes usageCount from analysis (dedup within case)", () => {
    const input: BuildModelInput = {
      ...minimalInput(),
      controls: [
        { control_id: "C1", title: "C1", description: null, control_type: "p", requirement_level: "mandatory" } as unknown as Control,
      ],
      analysis: {
        applicable_threats: [
          { threat_id: "T1", case_id: "T1::a", target_id: "n1", required_controls: ["C1"] },
          { threat_id: "T2", case_id: "T2::b", target_id: "n2", required_controls: ["C1", "C1"] },
        ],
      } as unknown as ImpactAnalysis,
    };
    const model = buildReportModel(input, DEFAULT_EXPORT_SETTINGS);
    const c = model.sections.find((s) => s.kind === "controls");
    if (c?.kind !== "controls") throw new Error("expected controls");
    expect(c.groups[0].controls[0].usageCount).toBe(2);
  });

  it("sorts within group by usageCount desc, then controlId asc", () => {
    const input: BuildModelInput = {
      ...minimalInput(),
      controls: [
        { control_id: "C-Z", title: "Z", description: null, control_type: "p", requirement_level: "mandatory" } as unknown as Control,
        { control_id: "C-A", title: "A", description: null, control_type: "p", requirement_level: "mandatory" } as unknown as Control,
        { control_id: "C-B", title: "B", description: null, control_type: "p", requirement_level: "mandatory" } as unknown as Control,
      ],
      analysis: {
        applicable_threats: [
          { threat_id: "T1", case_id: "T1::a", target_id: "n1", required_controls: ["C-A", "C-Z"] },
          { threat_id: "T2", case_id: "T2::b", target_id: "n2", required_controls: ["C-A"] },
        ],
      } as unknown as ImpactAnalysis,
    };
    const model = buildReportModel(input, { ...DEFAULT_EXPORT_SETTINGS, controlsIncludeNotApplicable: true });
    const c = model.sections.find((s) => s.kind === "controls");
    if (c?.kind !== "controls") throw new Error("expected controls");
    const ids = c.groups[0].controls.map((x) => x.controlId);
    expect(ids).toEqual(["C-A", "C-Z", "C-B"]);
  });

  it("status precedence: implemented > neglected > gap > not-applicable", () => {
    const input: BuildModelInput = {
      ...minimalInput(),
      controls: [
        { control_id: "C-impl", title: "I", description: null, control_type: "p", requirement_level: "mandatory" } as unknown as Control,
        { control_id: "C-negl", title: "N", description: null, control_type: "p", requirement_level: "mandatory" } as unknown as Control,
        { control_id: "C-gap", title: "G", description: null, control_type: "p", requirement_level: "mandatory" } as unknown as Control,
        { control_id: "C-na", title: "X", description: null, control_type: "p", requirement_level: "mandatory" } as unknown as Control,
      ],
      analysis: {
        applicable_threats: [
          { threat_id: "T1", case_id: "T1::a", target_id: "n", required_controls: ["C-impl", "C-negl", "C-gap"] },
        ],
      } as unknown as ImpactAnalysis,
      controlImplementations: [
        { id: "i1", control_id: "C-impl", status: "implemented", target_kind: "system" },
        { id: "i2", control_id: "C-negl", status: "neglected", target_kind: "system" },
      ] as unknown as ControlImplementation[],
    };
    const model = buildReportModel(input, { ...DEFAULT_EXPORT_SETTINGS, controlsIncludeNotApplicable: true });
    const c = model.sections.find((s) => s.kind === "controls");
    if (c?.kind !== "controls") throw new Error("expected controls");
    const byId = new Map(c.groups[0].controls.map((x) => [x.controlId, x.status]));
    expect(byId.get("C-impl")).toBe("implemented");
    expect(byId.get("C-negl")).toBe("neglected");
    expect(byId.get("C-gap")).toBe("gap");
    expect(byId.get("C-na")).toBe("not-applicable");
  });
});

describe("humanizePredicate", () => {
  const labels: ReportLabels = { ...DEFAULT_LABELS, yes: "Да", no: "Нет" };

  it("renders boolean true as labels.yes", () => {
    const def = { key: "uses_rag", title: "Uses RAG", type: "boolean" } as PredicateDefinition;
    expect(humanizePredicateForTest("uses_rag", true, [def], "agent", labels))
      .toEqual({ label: "Uses RAG", value: "Да", valueDescription: null, source: null, type: "boolean" });
  });

  it("renders boolean false as labels.no", () => {
    const def = { key: "isolated", title: "Isolated", type: "boolean" } as PredicateDefinition;
    expect(humanizePredicateForTest("isolated", false, [def], "agent", labels).value).toBe("Нет");
  });

  it("uses value_descriptions for enum value", () => {
    const def = {
      key: "channel", title: "Channel", type: "enum",
      value_descriptions: { DIRECT: "agent has direct channel" },
    } as unknown as PredicateDefinition;
    const out = humanizePredicateForTest("channel", "DIRECT", [def], "agent", labels);
    expect(out).toEqual({ label: "Channel", value: "DIRECT", valueDescription: "agent has direct channel", source: null, type: "enum" });
  });

  it("returns null valueDescription when value not found in value_descriptions", () => {
    const def = { key: "x", title: "X", type: "string", value_descriptions: { OTHER: "..." } } as unknown as PredicateDefinition;
    expect(humanizePredicateForTest("x", "MISSING", [def], "agent", labels).valueDescription).toBe(null);
  });

  it("falls back to humanized key when no PredicateDefinition.title", () => {
    const def = { key: "user_input_channels", type: "enum" } as PredicateDefinition;
    expect(humanizePredicateForTest("user_input_channels", "DIRECT", [def], "agent", labels).label)
      .toBe("user input channels");
  });
});
