// predixor/src/lib/api-client.ts
/**
 * API client for communicating with threat-model-api backend.
 */

import i18n from './i18n';

import type {
  PredicateDefinition,
  Threat,
  Control,
  ProductMetadata,
  GraphState,
  Node,
  ThreatTarget,
  ThreatCase,
  ApplicabilityCondition,
  ScopedPredicateRef,
  ResolvedPredicate,
  ResolvedApplicability,
  Assessment,
  ControlImplementation,
  AccessSelector,
  EdgeSchema,
  ObjectTypeBrief,
} from "./types";

// ============================================================================
// Configuration
// ============================================================================

// Use type assertion for Vite's import.meta.env
// Default to localhost API for dev mode
const API_BASE_URL: string =
  (import.meta as unknown as { env: Record<string, string> }).env?.VITE_API_URL ||
  "http://localhost:8000/api/v1";

// ============================================================================
// Generic API helper
// ============================================================================

interface ApiError {
  message: string;
  status: number;
  detail?: string;
}

async function api<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const url = `${API_BASE_URL}${endpoint}`;

  const defaultHeaders: HeadersInit = {
    "Content-Type": "application/json",
    "Accept-Language": i18n.language,
    ...options.headers,
  };

  const response = await fetch(url, {
    ...options,
    headers: defaultHeaders,
  });

  if (!response.ok) {
    let errorMessage = `HTTP ${response.status}: ${response.statusText}`;
    try {
      const errorData = await response.json();
      if (errorData.detail) {
        // Handle FastAPI validation errors (array of error objects)
        if (Array.isArray(errorData.detail)) {
          const messages = errorData.detail.map((e: { msg?: string; message?: string }) =>
            e.msg || e.message || JSON.stringify(e)
          );
          errorMessage = messages.join('; ');
        } else if (typeof errorData.detail === 'string') {
          errorMessage = errorData.detail;
        } else {
          errorMessage = JSON.stringify(errorData.detail);
        }
      }
    } catch {
      // Ignore JSON parse errors for error responses
    }
    throw new Error(errorMessage);
  }

  // Handle 204 No Content
  if (response.status === 204) {
    return undefined as T;
  }

  return response.json();
}

// ============================================================================
// API Response Types (matching backend schemas)
// ============================================================================

interface PredicateResponse {
  key: string;
  title?: string;
  description?: string;
  examples?: string[];
  value_descriptions?: Record<string, string>;
  type: "boolean" | "enum";
  scope: "node" | "edge";
  allowed_values?: string[];
  applies_to_object_type_ids?: string[];
  applies_to_edges_from?: string[];
  applies_to_edges_to?: string[];
  subject_scope?: "from" | "to" | "channel";
  applicable_when?: { field: string; equals?: string; not_equals?: string } | null;
  deprecated?: boolean;
  replaced_by?: string;
}

interface ThreatCaseResponse {
  id: string;
  threat_id: string;
  title?: string;
  description?: string;
  target?: {
    kind: "node" | "edge";
    object_type_ids?: string[];
    from_object_type_ids?: string[];
    to_object_type_ids?: string[];
  };
  applicability?: {
    all_of?: (string | Record<string, unknown>)[];
    any_of?: (string | Record<string, unknown>)[];
    none_of?: (string | Record<string, unknown>)[];
  };
  resolved_applicability?: {
    all_of?: ResolvedPredicate[];
    any_of?: ResolvedPredicate[];
    none_of?: ResolvedPredicate[];
  };
  required_controls?: (string | { control_id: string; rationale: string })[];
}

interface ThreatResponse {
  id: string;
  title: string;
  description?: string;
  examples?: Record<string, unknown>[];
  consequences?: string;
  cases: ThreatCaseResponse[];
}

interface ControlResponse {
  id: string;
  title: string;
  description?: string;
  control_type: string;
  requirement_level: string;
  control_prerequisites?: Record<string, unknown>[];
  implementations?: { name: string; description: string }[];
  complexity?: string;
  complexity_rationale?: string;
  verification_artifacts?: string[];
  notes?: string;
}

interface ObjectTypeBriefResponse {
  id: string;
  description?: string | null;
  display_name?: string | null;
  icon?: string | null;
  color?: string | null;
}

interface EdgePredicateResponse {
  key: string;
  type: string;
  title?: string;
  description?: string;
  examples?: string[];
  value_descriptions?: Record<string, string>;
  allowed_values?: string[];
}

interface EdgeSchemaResponse {
  id: string;
  from_object_type: string;
  to_object_type: string;
  description?: string;
  predicates?: EdgePredicateResponse[];
}

interface ThreatLibraryResponse {
  predicates: PredicateResponse[];
  threats: ThreatResponse[];
  controls: ControlResponse[];
  // Backend field is `object_types` (Pydantic ObjectTypeBrief). May be missing
  // on older backend builds — consumer must guard with `?? []`.
  object_types?: ObjectTypeBriefResponse[];
  edge_schemas: EdgeSchemaResponse[];
}

interface NodePredicateValueResponse {
  id: string;
  node_id: string;
  predicate_key: string;
  value: boolean | string | null;
  source?: string;
  updated_at: string;
}

interface NodeResponse {
  id: string;
  product_id: string;
  object_type_id: string;
  name: string;
  description?: string;
  comment?: string | null;
  predicate_values: NodePredicateValueResponse[];
}

interface EdgePredicateValueResponse {
  id: string;
  edge_id: string;
  predicate_key: string;
  value: boolean | string | null;
  source?: string;
  updated_at: string;
}

interface EdgeResponse {
  id: string;
  product_id: string;
  from_node_id: string;
  to_node_id: string;
  edge_type?: string;
  name?: string;
  description?: string;
  comment?: string | null;
  predicate_values?: EdgePredicateValueResponse[];
  access_selector?: {
    mode: "all" | "by_tags" | "by_list";
    allowed_tags?: string[];
    allowed_tools?: string[];
  };
}

interface ProductResponse {
  id: string;
  name: string;
  version?: string;
  description?: string | null;
  comment?: string | null;
  repository_url?: string | null;
  contact?: string | null;
  assessor?: string;
  assessed_at?: string;
  created_at: string;
  updated_at: string;
  nodes: NodeResponse[];
  edges: EdgeResponse[];
}

interface ProductSummaryResponse {
  id: string;
  name: string;
  version?: string;
  assessor?: string;
  created_at: string;
}

interface AnalysisRequest {
  product_id: string;
}

interface ApplicableCaseResponse {
  case_id: string;
  description?: string;
  target_node_ids: string[];
  required_controls: string[];
  applicability_reason?: string;
}

interface ThreatAssessmentResponse {
  threat_id: string;
  title: string;
  description?: string;
  applicable_cases: ApplicableCaseResponse[];
  risk_level: string;
}

interface AnalysisResponse {
  product_id: string;
  product_name: string;
  threats: ThreatAssessmentResponse[];
  total_applicable_threats: number;
}

// ============================================================================
// Type Converters (backend schema -> frontend types)
// ============================================================================

function predicateResponseToDefinition(
  p: PredicateResponse
): PredicateDefinition {
  return {
    key: p.key,
    title: p.title,
    description: p.description,
    examples: p.examples,
    value_descriptions: p.value_descriptions,
    type: p.type,
    scope: p.scope,
    allowed_values: p.allowed_values,
    applies_to_object_type_ids: p.applies_to_object_type_ids as
      | PredicateDefinition["applies_to_object_type_ids"],
    applies_to_edges_from_object_type_ids: p.applies_to_edges_from as
      | PredicateDefinition["applies_to_edges_from_object_type_ids"],
    applies_to_edges_to_object_type_ids: p.applies_to_edges_to as
      | PredicateDefinition["applies_to_edges_to_object_type_ids"],
    subject_scope: p.subject_scope,
    applicable_when: p.applicable_when ?? null,
  };
}

function convertTarget(target: ThreatCaseResponse["target"]): ThreatTarget {
  if (!target) {
    return { kind: "node" };
  }

  if (target.kind === "node") {
    return {
      kind: "node",
      object_type_ids: target.object_type_ids as Node["object_type_id"][],
    };
  } else {
    return {
      kind: "edge",
      from_object_type_ids: target.from_object_type_ids as Node["object_type_id"][],
      to_object_type_ids: target.to_object_type_ids as Node["object_type_id"][],
    };
  }
}

function convertApplicability(applicability: ThreatCaseResponse["applicability"]): ApplicabilityCondition {
  if (!applicability) {
    return {};
  }

  const convertArray = (arr?: (string | Record<string, unknown>)[]): ScopedPredicateRef[] | undefined => {
    if (!arr) return undefined;
    return arr.map((item) => {
      if (typeof item === "string") {
        return item;
      }
      // Cast Record to the appropriate type
      return item as unknown as ScopedPredicateRef;
    });
  };

  return {
    all_of: convertArray(applicability.all_of),
    any_of: convertArray(applicability.any_of),
    none_of: convertArray(applicability.none_of),
  };
}

function threatResponseToThreat(t: ThreatResponse): Threat {
  const cases: ThreatCase[] = t.cases.map((c) => ({
    case_id: c.id,
    target: convertTarget(c.target),
    applicability: convertApplicability(c.applicability),
    resolved_applicability: c.resolved_applicability,
    required_controls: (c.required_controls || []).map(rc => ({
      control_id: typeof rc === "string" ? rc : rc.control_id,
      rationale: typeof rc === "string" ? "" : (rc.rationale || ""),
    })),
    title: c.title,
    description: c.description,
    notes: undefined,
  }));

  return {
    threat_id: t.id,
    title: t.title,
    description: t.description,
    examples: t.examples,
    consequences: t.consequences,
    cases,
    source_model: "api",
  };
}

function controlResponseToControl(c: ControlResponse): Control {
  return {
    control_id: c.id,
    title: c.title,
    description: c.description,
    control_type: c.control_type as Control["control_type"],
    requirement_level: c.requirement_level as Control["requirement_level"],
    control_prerequisites: c.control_prerequisites as
      | Control["control_prerequisites"],
    implementations: c.implementations,
    verification_artifacts: c.verification_artifacts,
    notes: c.notes,
    source_model: "api",
  };
}

export function productResponseToMetadata(p: ProductResponse): ProductMetadata {
  return {
    name: p.name,
    version: p.version,
    description: p.description ?? undefined,
    comment: p.comment ?? undefined,
    repository_url: p.repository_url ?? undefined,
    contact: p.contact ?? undefined,
    assessor: p.assessor,
    assessed_at: p.assessed_at ? p.assessed_at.split("T")[0] : undefined,
    created_at: p.created_at,
  };
}

export function productResponseToGraphState(p: ProductResponse): GraphState {
  const nodePredicateValues = p.nodes.flatMap((node) =>
    (node.predicate_values || [])
      .filter((pv) => pv.value !== null)
      .map((pv) => ({
        node_id: node.id,
        predicate_key: pv.predicate_key,
        predicate_value: pv.value as boolean | string,
        source: pv.source,
        updated_at: pv.updated_at,
      }))
  );

  return {
    nodes: p.nodes.map((n) => ({
      node_id: n.id,
      object_type_id: n.object_type_id as Node["object_type_id"],
      name: n.name,
      description: n.description,
      comment: n.comment ?? undefined,
    })),
    edges: p.edges.map((e) => ({
      edge_id: e.id,
      from_node_id: e.from_node_id,
      to_node_id: e.to_node_id,
      edge_type: e.edge_type,
      name: e.name,
      description: e.description,
      comment: e.comment ?? undefined,
      // Only include access_selector if it has required fields (backward compat)
      access_selector: e.access_selector && "selects_from" in e.access_selector
        ? e.access_selector as AccessSelector
        : undefined,
    })),
    node_predicate_values: nodePredicateValues,
    edge_predicate_values: p.edges.flatMap((edge) =>
      (edge.predicate_values || [])
        .filter((pv) => pv.value !== null)
        .map((pv) => ({
          edge_id: edge.id,
          predicate_key: pv.predicate_key,
          predicate_value: pv.value as boolean | string,
          source: pv.source,
          updated_at: pv.updated_at,
        }))
    ),
  };
}

// ============================================================================
// Threat Library API
// ============================================================================

export const threatLibraryApi = {
  /**
   * Get the full threat library (predicates, threats, controls, edge schemas)
   */
  async get(): Promise<{
    predicates: PredicateDefinition[];
    edgeSchemas: EdgeSchema[];
    threats: Threat[];
    controls: Control[];
    objectTypes: ObjectTypeBrief[];
  }> {
    const response = await api<ThreatLibraryResponse>("/threat-library");
    return {
      predicates: response.predicates.map(predicateResponseToDefinition),
      edgeSchemas: response.edge_schemas.map((es) => ({
        id: es.id,
        from_object_type: es.from_object_type as EdgeSchema["from_object_type"],
        to_object_type: es.to_object_type as EdgeSchema["to_object_type"],
        description: es.description,
        predicates: (es.predicates ?? []).map((p) => ({
          key: p.key,
          type: p.type,
          title: p.title,
          description: p.description,
          examples: p.examples,
          value_descriptions: p.value_descriptions,
          allowed_values: p.allowed_values,
        })),
      })),
      threats: response.threats.map(threatResponseToThreat),
      controls: response.controls.map(controlResponseToControl),
      // Defensive: backend may omit `object_types` on older builds. Treat as empty.
      objectTypes: (response.object_types ?? []).map((o) => ({
        id: o.id,
        description: o.description ?? undefined,
        display_name: o.display_name ?? undefined,
        icon: o.icon ?? undefined,
        color: o.color ?? undefined,
      })),
    };
  },

  // Threats CRUD
  async listThreats(): Promise<ThreatResponse[]> {
    return api<ThreatResponse[]>("/threat-library/threats");
  },

  async getThreat(id: string): Promise<ThreatResponse> {
    return api<ThreatResponse>(`/threat-library/threats/${id}`);
  },

  async createThreat(data: {
    id: string;
    title: string;
    description?: string;
    examples?: Record<string, unknown>[];
    consequences?: string;
  }): Promise<ThreatResponse> {
    return api<ThreatResponse>("/threat-library/threats", {
      method: "POST",
      body: JSON.stringify(data),
    });
  },

  async updateThreat(id: string, data: {
    title?: string;
    description?: string;
    examples?: Record<string, unknown>[];
    consequences?: string;
  }): Promise<ThreatResponse> {
    return api<ThreatResponse>(`/threat-library/threats/${id}`, {
      method: "PUT",
      body: JSON.stringify(data),
    });
  },

  async deleteThreat(id: string): Promise<void> {
    return api<void>(`/threat-library/threats/${id}`, {
      method: "DELETE",
    });
  },

  // Controls CRUD
  async listControls(): Promise<ControlResponse[]> {
    return api<ControlResponse[]>("/threat-library/controls");
  },

  async getControl(id: string): Promise<ControlResponse> {
    return api<ControlResponse>(`/threat-library/controls/${id}`);
  },

  async createControl(data: {
    id: string;
    title: string;
    description?: string;
    control_type: string;
    requirement_level: string;
    implementations?: { name: string; description: string }[];
    complexity?: string;
    complexity_rationale?: string;
  }): Promise<ControlResponse> {
    return api<ControlResponse>("/threat-library/controls", {
      method: "POST",
      body: JSON.stringify(data),
    });
  },

  async updateControl(id: string, data: {
    title?: string;
    description?: string;
    control_type?: string;
    requirement_level?: string;
    notes?: string;
    implementations?: { name: string; description: string }[];
    complexity?: string;
    complexity_rationale?: string;
  }): Promise<ControlResponse> {
    return api<ControlResponse>(`/threat-library/controls/${id}`, {
      method: "PUT",
      body: JSON.stringify(data),
    });
  },

  async deleteControl(id: string): Promise<void> {
    return api<void>(`/threat-library/controls/${id}`, {
      method: "DELETE",
    });
  },

  // Object Types CRUD
  async updateObjectType(
    id: string,
    data: { description?: string; display_name?: string; icon?: string; color?: string }
  ): Promise<ObjectTypeBriefResponse> {
    return api<ObjectTypeBriefResponse>(`/threat-library/object-types/${id}`, {
      method: "PUT",
      body: JSON.stringify(data),
    });
  },

  // Edge Schemas CRUD
  async updateEdgeSchema(id: string, data: { description?: string }): Promise<{ id: string; description: string }> {
    return api<{ id: string; description: string }>(`/threat-library/edge-schemas/${id}`, {
      method: "PUT",
      body: JSON.stringify(data),
    });
  },

  // Predicates CRUD
  async listPredicates(scope?: "node" | "edge"): Promise<PredicateResponse[]> {
    const params = scope ? `?scope=${scope}` : "";
    return api<PredicateResponse[]>(`/threat-library/predicates${params}`);
  },

  async getPredicate(key: string): Promise<PredicateResponse> {
    return api<PredicateResponse>(`/threat-library/predicates/${key}`);
  },

  async createPredicate(data: {
    key: string;
    type: "boolean" | "enum";
    description?: string;
    scope: "node" | "edge";
    allowed_values?: string[];
    applies_to_object_type_ids?: string[];
  }): Promise<PredicateResponse> {
    return api<PredicateResponse>("/threat-library/predicates", {
      method: "POST",
      body: JSON.stringify(data),
    });
  },

  async updatePredicate(key: string, data: {
    type?: "boolean" | "enum";
    description?: string;
    scope?: "node" | "edge";
    allowed_values?: string[];
    applies_to_object_type_ids?: string[];
  }): Promise<PredicateResponse> {
    return api<PredicateResponse>(`/threat-library/predicates/${key}`, {
      method: "PUT",
      body: JSON.stringify(data),
    });
  },

  async deletePredicate(key: string): Promise<void> {
    return api<void>(`/threat-library/predicates/${key}`, {
      method: "DELETE",
    });
  },

  // Export
  async exportMarkdown(options: {
    include_object_types?: boolean;
    include_edge_schemas?: boolean;
    threat_detail?: "none" | "summary" | "full";
    control_detail?: "none" | "summary" | "full";
    include_applicability?: boolean;
    include_examples?: boolean;
    include_control_matrix?: boolean;
  } = {}): Promise<string> {
    const params = new URLSearchParams();
    if (options.include_object_types !== undefined) {
      params.set("include_object_types", String(options.include_object_types));
    }
    if (options.include_edge_schemas !== undefined) {
      params.set("include_edge_schemas", String(options.include_edge_schemas));
    }
    if (options.threat_detail) {
      params.set("threat_detail", options.threat_detail);
    }
    if (options.control_detail) {
      params.set("control_detail", options.control_detail);
    }
    if (options.include_applicability !== undefined) {
      params.set("include_applicability", String(options.include_applicability));
    }
    if (options.include_examples !== undefined) {
      params.set("include_examples", String(options.include_examples));
    }
    if (options.include_control_matrix !== undefined) {
      params.set("include_control_matrix", String(options.include_control_matrix));
    }

    const response = await fetch(`${API_BASE_URL}/threat-library/export/markdown?${params.toString()}`);

    if (!response.ok) {
      throw new Error(`Export failed: ${response.statusText}`);
    }

    return response.text();
  },

  async exportYaml(): Promise<string> {
    const response = await fetch(`${API_BASE_URL}/threat-library/export/yaml`);

    if (!response.ok) {
      throw new Error(`Export failed: ${response.statusText}`);
    }

    return response.text();
  },
};

// ============================================================================
// Products API
// ============================================================================

export const productsApi = {
  async getTemplate(): Promise<string> {
    const response = await fetch(`${API_BASE_URL}/products/schema?format=yaml`);
    if (!response.ok) throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    return response.text();
  },

  /**
   * List all products (summary info)
   */
  async list(): Promise<ProductSummaryResponse[]> {
    return api<ProductSummaryResponse[]>("/products");
  },

  /**
   * Get a specific product with full details
   */
  async get(productId: string): Promise<{
    metadata: ProductMetadata;
    graphState: GraphState;
  }> {
    const response = await api<ProductResponse>(`/products/${productId}`);
    return {
      metadata: productResponseToMetadata(response),
      graphState: productResponseToGraphState(response),
    };
  },

  /**
   * Create a new product
   */
  async create(data: {
    name: string;
    version?: string;
    description?: string;
    comment?: string;
    repository_url?: string;
    contact?: string;
    assessor?: string;
    assessed_at?: string;
    nodes?: Array<{
      object_type_id: string;
      name: string;
      description?: string;
      comment?: string | null;
      predicate_values?: Array<{
        predicate_key: string;
        value: boolean | string | null;
        source?: string;
      }>;
    }>;
    edges?: Array<{
      from_node_id: string;
      to_node_id: string;
      edge_type?: string;
      name?: string;
      description?: string;
      comment?: string | null;
      access_selector?: {
        mode: "all" | "by_tags" | "by_list";
        allowed_tags?: string[];
        allowed_tools?: string[];
      };
    }>;
  }): Promise<ProductResponse> {
    return api<ProductResponse>("/products", {
      method: "POST",
      body: JSON.stringify(data),
    });
  },

  /**
   * Update a product
   */
  async update(productId: string, data: {
    name?: string;
    version?: string;
    description?: string;
    comment?: string;
    repository_url?: string;
    contact?: string;
    assessor?: string;
    assessed_at?: string;
    nodes?: Array<{
      id?: string;
      object_type_id: string;
      name: string;
      description?: string;
      comment?: string | null;
      predicate_values?: Array<{
        predicate_key: string;
        value: boolean | string | null;
        source?: string;
      }>;
    }>;
    edges?: Array<{
      id?: string;
      from_node_id: string;
      to_node_id: string;
      edge_type?: string;
      comment?: string | null;
    }>;
  }): Promise<ProductResponse> {
    return api<ProductResponse>(`/products/${productId}`, {
      method: "PUT",
      body: JSON.stringify(data),
    });
  },

  /**
   * Delete a product
   */
  async delete(productId: string): Promise<void> {
    return api<void>(`/products/${productId}`, {
      method: "DELETE",
    });
  },
};

// ============================================================================
// Analysis API
// ============================================================================

export const analysisApi = {
  /**
   * Run threat analysis for a product
   */
  async run(productId: string): Promise<AnalysisResponse> {
    return api<AnalysisResponse>("/analysis", {
      method: "POST",
      body: JSON.stringify({ product_id: productId } as AnalysisRequest),
    });
  },
};

// ============================================================================
// Export Types (for components that need them)
// ============================================================================

export type {
  ProductSummaryResponse,
  ProductResponse,
  AnalysisResponse,
  ThreatAssessmentResponse,
  ApplicableCaseResponse,
};

// ============================================================================
// Assessments API
// ============================================================================

interface AssessmentResponse {
  id: string;
  product_id: string;
  library_version: string;
  status: string;
  revision_number: number;
  created_at: string;
  updated_at: string;
  updated_by?: string;
}

interface ControlImplementationResponse {
  id: string;
  assessment_id: string;
  control_id: string;
  target_kind: string;
  target_id?: string;
  status: string;
  assessor_notes?: string;
  updated_at: string;
  control_title?: string;
  control_type?: string;
  requirement_level?: string;
}

export const assessmentsApi = {
  async create(productId: string, libraryVersion: string): Promise<AssessmentResponse> {
    return api<AssessmentResponse>("/assessments", {
      method: "POST",
      body: JSON.stringify({ product_id: productId, library_version: libraryVersion }),
    });
  },

  async listForProduct(productId: string): Promise<AssessmentResponse[]> {
    return api<AssessmentResponse[]>(`/products/${productId}/assessments`);
  },

  async get(assessmentId: string): Promise<AssessmentResponse> {
    return api<AssessmentResponse>(`/assessments/${assessmentId}`);
  },

  async update(assessmentId: string, data: { status?: string }): Promise<AssessmentResponse> {
    return api<AssessmentResponse>(`/assessments/${assessmentId}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    });
  },

  async delete(assessmentId: string): Promise<void> {
    return api<void>(`/assessments/${assessmentId}`, { method: "DELETE" });
  },
};

export const controlImplementationsApi = {
  async list(assessmentId: string, targetKind?: string): Promise<ControlImplementationResponse[]> {
    const params = targetKind ? `?target_kind=${targetKind}` : "";
    return api<ControlImplementationResponse[]>(
      `/assessments/${assessmentId}/control-implementations${params}`
    );
  },

  async create(
    assessmentId: string,
    data: {
      control_id: string;
      target_kind: string;
      target_id?: string;
      status?: string;
      assessor_notes?: string;
    }
  ): Promise<ControlImplementationResponse> {
    return api<ControlImplementationResponse>(
      `/assessments/${assessmentId}/control-implementations`,
      {
        method: "POST",
        body: JSON.stringify(data),
      }
    );
  },

  async update(
    assessmentId: string,
    implId: string,
    data: { status?: string; assessor_notes?: string }
  ): Promise<ControlImplementationResponse> {
    return api<ControlImplementationResponse>(
      `/assessments/${assessmentId}/control-implementations/${implId}`,
      {
        method: "PATCH",
        body: JSON.stringify(data),
      }
    );
  },

  async delete(assessmentId: string, implId: string): Promise<void> {
    return api<void>(`/assessments/${assessmentId}/control-implementations/${implId}`, {
      method: "DELETE",
    });
  },
};

export type {
  AssessmentResponse,
  ControlImplementationResponse,
};

// ============================================================================
// Enhanced Analysis Types (matching backend schemas from Task 6.1)
// ============================================================================

export interface ControlSummaryResponse {
  control_id: string;
  title: string;
  description?: string;
  control_type: string;
  requirement_level: string;
}

export interface MatchedCondition {
  predicate_key: string;
  description: string;
  node_id?: string;
  node_name?: string;
  value: string | boolean;
  scope?: "self" | "from" | "to" | "edge";
}

export interface ApplicableCaseEnhancedResponse {
  case_id: string;
  description?: string;
  target_kind: string;
  target_ids: string[];
  target_names: string[];
  required_controls: ControlSummaryResponse[];
  resolved_applicability?: ResolvedApplicability;
  implementation_status?: Record<string, string>;
  matched_conditions?: MatchedCondition[];
  target_id?: string; // Single target ID
  target_name?: string; // Single target name
}

export interface ThreatAssessmentEnhanced {
  threat_id: string;
  title: string;
  description?: string;
  examples?: Record<string, unknown>[];
  consequences?: string;
  applicable_cases: ApplicableCaseEnhancedResponse[];
  risk_level: "critical" | "high" | "medium" | "low" | string;
  coverage_percent: number;
}

export interface AnalysisSummaryResponse {
  total_threats: number;
  total_required_controls: number;
  total_implemented_controls: number;
  overall_coverage_percent: number;
  high_risk_count: number;
  medium_risk_count: number;
  low_risk_count: number;
}

export interface ControlImplementationSummaryResponse {
  id: string;
  control_id: string;
  control_title?: string;
  target_kind: string;
  target_id?: string;
  status: string;
  assessor_notes?: string;
}

export interface AnalysisResponseEnhanced {
  assessment_id: string;
  product_id: string;
  product_name: string;
  library_version: string;
  threats: ThreatAssessmentEnhanced[];
  control_implementations: ControlImplementationSummaryResponse[];
  summary: AnalysisSummaryResponse;
}
