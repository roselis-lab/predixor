// predixor/src/lib/types.ts

export type RiskLevel = "critical" | "high" | "medium" | "low";

// ============================================
// OBJECT TYPE METADATA
// ============================================

/**
 * Display metadata for a node type, shipped from the backend so the catalogue
 * stays self-describing — adding a new type at runtime gives the UI everything
 * it needs without code edits.
 */
export interface ObjectTypeBrief {
  id: string;
  /** Long description (the same field used as fallback for label / detail). */
  description?: string;
  /** Short label for chips/headers. Preferred over `description`. */
  display_name?: string;
  /** Icon token resolved by `icon-registry.ts`; falls back to a default box. */
  icon?: string;
  /** Optional accent colour token or hex string. */
  color?: string;
}

// ============================================
// GRAPH STRUCTURE
// ============================================

export interface Node {
  node_id: string;
  object_type_id: string;  // References object_types.id (agent, mcp_server, tool, info_system)
  name: string;
  description?: string;
  comment?: string;
  /** Optional tags for access selector filtering; normalized: lowercase, hyphens */
  tags?: string[];
}

export type NodeType = string;

export interface Edge {
  edge_id: string;
  from_node_id: string;
  to_node_id: string;
  edge_type?: EdgeType;
  name?: string;
  description?: string;
  comment?: string;
  // Access selector for Agent→MCP edges
  access_selector?: AccessSelector;
}

export type EdgeType = "invokes" | "reads" | "writes" | string;

// Edge Schema - defines allowed edges between object types
export interface EdgeSchemaPredicate {
  key: string;
  type: string;
  title?: string;
  description?: string;
  examples?: string[];
  value_descriptions?: Record<string, string>;
  allowed_values?: string[];
  applicable_when?: { field: string; equals?: string; not_equals?: string } | null;
}

export interface EdgeSchema {
  id: string;
  from_object_type: NodeType;
  to_object_type: NodeType;
  description?: string;
  predicates: EdgeSchemaPredicate[];
}

// ============================================
// SCOPE KINDS for predicate evaluation
// ============================================

export type ScopeKind = "self" | "from" | "to" | "edge";

// Context for threat/predicate evaluation
export interface ThreatEvaluationContext {
  // self - the target being evaluated
  node?: Node;
  edge?: Edge;
  // from - source node of edge (for edge targets)
  from_node?: Node;
  // to - destination node of edge (for edge targets)
  to_node?: Node;
}

// ============================================
// ACCESS SELECTOR (for edges with downstream filtering)
// ============================================

export interface AccessSelector {
  /** Target node type to filter (e.g., "tool") */
  selects_from: string;
  /** Selection mode */
  mode: "all" | "by_tags" | "by_list";
  /** Tags to match (required if mode === "by_tags") */
  allowed_tags?: string[];
  /** Explicit node IDs to allow (required if mode === "by_list") */
  allowed_ids?: string[];
}

// ============================================
// PREDICATES
// ============================================

export interface PredicateDefinition {
  key: string;
  title?: string;
  description?: string;
  value_descriptions?: Record<string, string>;
  examples?: string[];
  type: "boolean" | "enum";
  allowed_values?: string[];
  scope: "node" | "edge";
  // For scope="node": which object types this predicate applies to
  applies_to_object_type_ids?: string[];
  // For scope="edge": filter by source/target object types (computed from edge)
  applies_to_edges_from_object_type_ids?: string[];
  applies_to_edges_to_object_type_ids?: string[];
  // For scope="edge": which subject the predicate describes
  // "from" - Facts about source side
  // "to" - Facts about destination side
  // "channel" - Facts about the integration channel itself
  subject_scope?: "from" | "to" | "channel";
  applicable_when?: { field: string; equals?: string; not_equals?: string } | null;
}

export interface NodePredicateValue {
  node_id: string;
  predicate_key: string;
  predicate_value: boolean | string;
  source?: string;
  updated_at: string;
}

export interface EdgePredicateValue {
  edge_id: string;
  predicate_key: string;
  predicate_value: boolean | string;
  source?: string;
  updated_at: string;
}

// ============================================
// THREAT MODEL
// ============================================

export interface Threat {
  threat_id: string;
  title: string;
  description?: string;
  examples?: Record<string, unknown>[];
  consequences?: string;
  cases: ThreatCase[];
  source_model: string;
}

export type ThreatTarget =
  | { kind: "node"; object_type_ids?: NodeType[] }
  | {
      kind: "edge";
      from_object_type_ids?: NodeType[];
      to_object_type_ids?: NodeType[];
    };

export interface ThreatCaseControl {
  control_id: string;
  rationale: string;
  applies_to?: string;
}

export interface ResolvedPredicate {
  title: string;
  value?: string;
  values?: string[];
  key?: string;
  raw_value?: string;
  negated?: boolean;
  boolean_value?: boolean;
  combinator?: "any_of" | "all_of" | "none_of";
  items?: ResolvedPredicate[];
  raw?: string;
}

export interface ResolvedApplicability {
  all_of?: ResolvedPredicate[];
  any_of?: ResolvedPredicate[];
  none_of?: ResolvedPredicate[];
}

export interface ThreatCase {
  case_id: string;
  target: ThreatTarget;
  applicability: ApplicabilityCondition;
  resolved_applicability?: ResolvedApplicability;
  required_controls: ThreatCaseControl[];
  title?: string;
  description?: string;
  notes?: string;
}

export interface ApplicabilityCondition {
  all_of?: ScopedPredicateRef[];
  any_of?: ScopedPredicateRef[];
  none_of?: ScopedPredicateRef[];
}

export type ScopedPredicateRef =
  | string
  | { eq: { key: ScopedKey; value: string } }
  | { in: { key: ScopedKey; values: string[] } };

export type ScopedKey = string; // "<scope>.<predicate_key>"

// ============================================
// CONTROLS
// ============================================

export interface ControlImplementationEntry {
  name: string;
  description: string;
}

export interface Control {
  control_id: string;
  title: string;
  description?: string;
  notes?: string;
  control_type: ControlType;
  requirement_level?: RequirementLevel;
  control_prerequisites?: ScopedPredicateRef[];
  resolved_prerequisites?: string[];
  implementations?: ControlImplementationEntry[];
  verification_artifacts?: string[];
  source_model: string;
}

export type ControlType =
  | "PREVENTIVE_HARD"
  | "PREVENTIVE_SOFT"
  | "DETECTIVE"
  | "CORRECTIVE";

export type RequirementLevel =
  | "MANDATORY"
  | "RECOMMENDED";

export type ImpactLevel = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";

// ============================================
// PRODUCT FILE TYPES
// ============================================

export interface ProductMetadata {
  name: string;
  version?: string;
  description?: string;
  comment?: string;
  repository_url?: string;
  contact?: string;
  assessor?: string;
  assessed_at?: string;
  /** DB-managed timestamp; read-only, never written by the client. */
  created_at?: string;
}

export interface ProductFile {
  product: ProductMetadata;
  nodes: Node[];
  edges: Edge[];
  predicate_values: {
    nodes: NodePredicateValueExport[];
    edges: EdgePredicateValueExport[];
  };
}

// Simplified format for export (no timestamps/confidence)
export interface NodePredicateValueExport {
  node_id: string;
  predicate_key: string;
  value: boolean | string | null;
}

export interface EdgePredicateValueExport {
  edge_id: string;
  predicate_key: string;
  value: boolean | string | null;
}

// Schema template types for export
export interface PredicateTemplate {
  predicate_key: string;
  type: "boolean" | "enum";
  description?: string;
  allowed_values?: string[];
}

export interface EdgePredicateTemplate extends PredicateTemplate {
  applies_to: Array<{ from: NodeType; to: NodeType }>;
  subject_scope?: "from" | "to" | "channel";
}

export interface SchemaTemplate {
  node_predicates: Record<string, PredicateTemplate[]>;
  edge_predicates: EdgePredicateTemplate[];
}

// ============================================
// GRAPH STATE
// ============================================

export interface GraphState {
  nodes: Node[];
  edges: Edge[];
  node_predicate_values: NodePredicateValue[];
  edge_predicate_values: EdgePredicateValue[];
}

// ============================================
// COMPUTED (not stored)
// ============================================

export interface ImpactAnalysis {
  timestamp: string;
  applicable_threats: ApplicableThreat[];
  controls_status: ControlStatus[];
  summary: {
    applicable_threat_count: number;
    deployable_controls: number;
    gaps: number;
  };
}

export interface MatchedCondition {
  predicate_key: string;
  description: string;
  node_id?: string;
  node_name?: string;
  value: string | boolean;
  scope?: "self" | "from" | "to" | "edge";
}

export interface ApplicableThreat {
  threat_id: string;
  case_id: string;
  target_kind: "node" | "edge";
  target_id: string;
  matched: boolean;
  required_controls: string[];
  matched_conditions?: MatchedCondition[];
  risk_level: RiskLevel;
}

export interface ControlStatus {
  control_id: string;
  prerequisite_met: boolean;
  covers_threats: string[];
}

// ============================================
// ASSESSMENT
// ============================================

export interface Assessment {
  id: string;
  product_id: string;
  library_version: string;
  status: "draft" | "final";
  revision_number: number;
  created_at: string;
  updated_at: string;
  updated_by?: string;
}

export interface ControlImplementation {
  id: string;
  assessment_id: string;
  control_id: string;
  target_kind: "node" | "edge" | "system";
  target_id?: string;
  status: "not_implemented" | "implemented" | "neglected";
  assessor_notes?: string;
  updated_at: string;
  // Enriched fields
  control_title?: string;
  control_type?: string;
  requirement_level?: string;
}

// ============================================
// IMPORT FORMAT (YAML)
// ============================================

/** Predicate value in detailed form: { value, source } or simple boolean/string. */
export type PredicateValueEntry =
  | boolean
  | string
  | { value: boolean | string; source?: string };

export interface ProductYamlNode {
  id: string;
  type: NodeType;
  name: string;
  description?: string;
  comment?: string;
  predicates?: Record<string, PredicateValueEntry>;
}

export interface ProductYamlEdge {
  from: string;
  to: string;
  name?: string;
  description?: string;
  comment?: string;
  predicates?: Record<string, PredicateValueEntry>;
}

export interface ProductYamlFile {
  product: ProductMetadata;
  nodes: ProductYamlNode[];
  edges: ProductYamlEdge[];
}

export interface ImportError {
  line?: number;
  message: string;
  suggestion?: string;
}

export interface ImportDiff {
  summary: {
    nodesAdded: number;
    nodesRemoved: number;
    edgesAdded: number;
    edgesRemoved: number;
    predicatesChanged: number;
  };
  nodesAdded: Array<{ id: string; name: string; type: NodeType; comment?: string }>;
  nodesRemoved: Array<{ id: string; name: string; type: NodeType; comment?: string }>;
  edgesAdded: Array<{ fromId: string; fromName: string; toId: string; toName: string; comment?: string }>;
  edgesRemoved: Array<{ fromId: string; fromName: string; toId: string; toName: string; comment?: string }>;
  predicatesChanged: Array<{
    nodeId: string;
    nodeName: string;
    nodeType: NodeType;
    predicateKey: string;
    predicateTitle: string;
    oldValue: boolean | string | null;
    newValue: boolean | string | null;
  }>;
}

export interface BackupEntry {
  timestamp: string;
  state: GraphState;
  metadata: ProductMetadata;
}
