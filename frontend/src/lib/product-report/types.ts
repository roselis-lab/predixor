export type ExportFormat = "markdown" | "confluence" | "html";

export type ThreatDetail = "summary" | "full";

export interface ExportSettings {
  metadata: boolean;
  architecture: boolean;
  architecturePredicates: boolean;
  architectureSources: boolean;
  diagram: boolean;
  threats: boolean;
  threatDetail: ThreatDetail;
  threatApplicability: boolean;
  threatExamples: boolean;
  threatsIncludeNotApplicable: boolean;
  controls: boolean;
  controlsIncludeNotApplicable: boolean;
  coverage: boolean;
  matrix: boolean;
}

export const DEFAULT_EXPORT_SETTINGS: ExportSettings = {
  metadata: true,
  architecture: true,
  architecturePredicates: true,
  architectureSources: true,
  diagram: true,
  threats: true,
  threatDetail: "full",
  threatApplicability: true,
  threatExamples: true,
  threatsIncludeNotApplicable: false,
  controls: true,
  controlsIncludeNotApplicable: false,
  coverage: true,
  matrix: true,
};

export interface ReportLabels {
  metadata: string;
  architecture: string;
  diagram: string;
  threats: string;
  controls: string;
  coverage: string;
  matrix: string;
  product: string;
  version: string;
  assessor: string;
  assessedAt: string;
  createdAt: string;
  generatedAt: string;
  productId: string;
  description: string;
  repositoryUrl: string;
  contact: string;
  comment: string;
  field: string;
  value: string;
  source: string;
  outgoingEdges: string;
  toGroupHeader: string;
  target: string;
  examples: string;
  consequences: string;
  applicableCases: string;
  case: string;
  conditions: string;
  title: string;
  status: string;
  usageCount: string;
  controlType: string;
  statusLegend: string;
  statusImplemented: string;
  statusGap: string;
  statusNeglected: string;
  statusNotApplicable: string;
  riskLevel: string;
  covered: string;
  total: string;
  threat: string;
  applicable: string;
  yes: string;
  no: string;
  objectTypeNames: Record<string, string>;
  requirementLevelNames: Record<string, string>;
  controlTypeNames: Record<string, string>;
  riskLevelNames: Record<"critical" | "high" | "medium" | "low", string>;
}

export const DEFAULT_LABELS: ReportLabels = {
  metadata: "Metadata",
  architecture: "Architecture",
  diagram: "Architecture diagram",
  threats: "Threats",
  controls: "Controls",
  coverage: "Coverage",
  matrix: "Threat × Control matrix",
  product: "Product",
  version: "Version",
  assessor: "Assessor",
  assessedAt: "Assessed at",
  createdAt: "Created at",
  generatedAt: "Generated at",
  productId: "Product ID",
  description: "Description",
  repositoryUrl: "Repository",
  contact: "Contact",
  comment: "Comment",
  field: "Field",
  value: "Value",
  source: "Source",
  outgoingEdges: "Outgoing connections",
  toGroupHeader: "To",
  target: "Target",
  examples: "Examples",
  consequences: "Consequences",
  applicableCases: "Applicable cases",
  case: "Case",
  conditions: "Conditions",
  title: "Title",
  status: "Status",
  usageCount: "Usage count",
  controlType: "Type",
  statusLegend: "Status legend",
  statusImplemented: "implemented",
  statusGap: "gap",
  statusNeglected: "accepted as risk",
  statusNotApplicable: "not applicable",
  riskLevel: "Risk level",
  covered: "Covered",
  total: "Total",
  threat: "Threat",
  applicable: "applicable",
  yes: "Yes",
  no: "No",
  objectTypeNames: {},
  requirementLevelNames: {},
  controlTypeNames: {},
  riskLevelNames: { critical: "Critical", high: "High", medium: "Medium", low: "Low" },
};

export interface MetadataView {
  name: string;
  version: string | null;
  description: string | null;
  comment: string | null;
  repositoryUrl: string | null;
  contact: string | null;
  assessor: string | null;
  assessedAt: string | null;
  createdAt: string | null;
  generatedAt: string;
  productId: string | null;
}

export interface NodePredicateView {
  label: string;
  value: string;
  valueDescription: string | null;
  source: string | null;
  type: "boolean" | "enum" | "string";
}

export interface EdgeRowView {
  edgeId: string;
  toName: string;
  description: string | null;
  comment: string | null;
  predicates: NodePredicateView[];
}

export interface EdgeGroupView {
  toObjectTypeId: string;
  toTypeLabel: string;
  edges: EdgeRowView[];
}

export interface NodeView {
  nodeId: string;
  name: string;
  objectTypeId: string;
  description: string | null;
  comment: string | null;
  predicates: NodePredicateView[];
  outgoingEdges: EdgeGroupView[];
}

export interface NodeGroupView {
  objectTypeId: string;
  typeLabel: string;
  nodes: NodeView[];
}

export interface ThreatCaseRow {
  caseId: string;
  caseTitle: string | null;
  targetLabel: string;
  applicability: string[];
  controlIds: string[];
}

export interface ThreatView {
  threatId: string;
  title: string;
  description: string | null;
  examples: string[];
  consequences: string[];
  caseRows: ThreatCaseRow[];
  applicableCount: number;
}

export interface ControlView {
  controlId: string;
  title: string;
  description: string | null;
  type: string;
  requirementLevel: string;
  status: "implemented" | "gap" | "neglected" | "not-applicable";
  usageCount: number;
}

export interface ControlGroup {
  level: string;
  levelLabel: string;
  controls: ControlView[];
}

export type RiskLevel = "critical" | "high" | "medium" | "low";

export interface CoverageRow {
  level: RiskLevel;
  covered: number;
  total: number;
}

export interface MatrixRow {
  threatId: string;
  threatTitle: string;
  controlIds: string[];
}

export type ReportSection =
  | { kind: "metadata"; data: MetadataView }
  | { kind: "architecture"; nodeGroups: NodeGroupView[]; showSources: boolean }
  | { kind: "diagram"; pngDataUrl: string | null }
  | {
      kind: "threats";
      threats: ThreatView[];
      detail: ThreatDetail;
      showApplicability: boolean;
      showExamples: boolean;
    }
  | { kind: "controls"; groups: ControlGroup[] }
  | { kind: "coverage"; rows: CoverageRow[] }
  | { kind: "matrix"; rows: MatrixRow[] };

export interface ReportModel {
  productName: string;
  labels: ReportLabels;
  sections: ReportSection[];
}
