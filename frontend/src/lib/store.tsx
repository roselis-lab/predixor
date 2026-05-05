// predixor/src/lib/store.tsx

import { createContext, useContext, useState, useCallback, useMemo, type ReactNode } from "react";
import type {
  GraphState,
  Node,
  Edge,
  NodePredicateValue,
  EdgePredicateValue,
  Threat,
  Control,
  ImpactAnalysis,
  ProductMetadata,
  PredicateDefinition,
  Assessment,
  ControlImplementation,
  ProductYamlFile,
  BackupEntry,
  EdgeSchema,
  RiskLevel,
  ObjectTypeBrief,
} from "./types";
import { threatLibraryApi, productsApi, assessmentsApi, controlImplementationsApi, type ProductSummaryResponse, productResponseToMetadata, productResponseToGraphState } from "./api-client";
import type { Position, SelectedElement } from "./flow-types";
import { buildIdMapping, applyIdMapping } from "./id-mapping";
import { analyzeGraphState, toImpactAnalysis } from "./analysis";
import { importToGraphState } from "./product-yaml";

interface GraphStore {
  // === DRAFT STATE (user edits) ===
  draft: GraphState;
  draftMetadata: ProductMetadata;

  // === SAVED STATE (server snapshot) ===
  savedState: GraphState;
  savedMetadata: ProductMetadata;

  // === SYNC STATE ===
  isDirty: boolean;
  isSaving: boolean;
  lastSavedAt: Date | null;

  // Existing fields
  predicates: PredicateDefinition[];
  edgeSchemas: EdgeSchema[];
  threats: Threat[];
  controls: Control[];
  // Available node types from the threat library — used by NodePalette to
  // render only the types the backend recognizes.
  objectTypes: ObjectTypeBrief[];
  analysis: ImpactAnalysis | null;
  coverageByRiskLevel: Record<string, { covered: number; total: number }>;

  // Graph operations (existing - modify draft only)
  setNodes: (nodes: Node[]) => void;
  setEdges: (edges: Edge[]) => void;
  addNode: (node: Node) => void;
  addEdge: (edge: Edge) => void;
  updateNode: (nodeId: string, updates: Partial<Node>) => void;
  updateEdge: (edgeId: string, updates: Partial<Edge>) => void;
  deleteNode: (nodeId: string) => void;
  deleteEdge: (edgeId: string) => void;

  // Predicate operations (existing - modify draft only)
  setNodePredicate: (nodeId: string, key: string, value: boolean | string | undefined) => void;
  setEdgePredicate: (edgeId: string, key: string, value: boolean | string | undefined) => void;
  setNodePredicateSource: (nodeId: string, key: string, source: string | undefined) => void;
  setEdgePredicateSource: (edgeId: string, key: string, source: string | undefined) => void;

  // Model operations
  setPredicates: (predicates: PredicateDefinition[]) => void;
  setThreats: (threats: Threat[]) => void;
  setControls: (controls: Control[]) => void;
  loadThreatLibrary: () => Promise<void>;

  // Analysis (existing)
  recalculate: () => void;

  // Reset (existing)
  reset: () => void;

  // React Flow specific state
  nodePositions: Record<string, Position>;
  selectedElement: SelectedElement | null;
  highlightedNodes: Set<string>;

  // Last ID mapping from server save (temp -> UUID). Consumers (GraphCanvas)
  // observe and rename their internal flow state, then call clearLastIdMapping.
  lastIdMapping: Record<string, string> | null;

  // React Flow actions
  setNodePosition: (id: string, pos: Position) => void;
  setNodePositions: (positions: Record<string, Position>) => void;
  remapNodePositions: (mapping: Record<string, string>) => void;
  selectElement: (element: SelectedElement | null) => void;
  setHighlightedNodes: (nodeIds: string[]) => void;
  clearLastIdMapping: () => void;

  // Product context
  currentProductId: string | null;
  products: ProductSummaryResponse[];

  // Product actions
  setProductMetadata: (metadata: ProductMetadata) => void;
  loadProduct: (productId: string) => Promise<void>;
  resetProduct: () => void;
  loadProductsList: () => Promise<void>;
  createProduct: (name: string) => Promise<string>;
  save: () => Promise<void>;

  // Loading states
  isLoadingLibrary: boolean;
  isLoadingProduct: boolean;
  isAnalyzing: boolean;
  error: string | null;

  // Assessment state
  currentAssessmentId: string | null;
  assessments: Assessment[];
  controlImplementations: ControlImplementation[];

  // Assessment actions
  loadAssessments: (productId: string) => Promise<void>;
  createAssessment: (productId: string, libraryVersion: string) => Promise<Assessment>;
  setCurrentAssessment: (assessmentId: string | null) => void;
  loadControlImplementations: () => Promise<void>;
  setControlImplementationStatus: (
    controlId: string,
    targetKind: string,
    targetId: string | null,
    status: string,
    notes?: string
  ) => Promise<void>;

  // Import/Export actions
  importProduct: (data: ProductYamlFile) => void;
  restoreFromBackup: (backup: BackupEntry) => void;
}

const initialGraphState: GraphState = {
  nodes: [],
  edges: [],
  node_predicate_values: [],
  edge_predicate_values: [],
};

const initialProductMetadata: ProductMetadata = {
  name: "Untitled Product",
  version: "",
  assessor: "",
  assessed_at: new Date().toISOString().split("T")[0],
};

const GraphContext = createContext<GraphStore | null>(null);

export function GraphProvider({ children }: { children: ReactNode }) {
  // === DIRTY STATE TRACKING ===
  // Draft state (what user edits)
  const [draft, setDraftState] = useState<GraphState>(initialGraphState);
  const [draftMetadata, setDraftMetadataState] = useState<ProductMetadata>(initialProductMetadata);

  // Saved state (server snapshot)
  const [saved, setSavedState] = useState<GraphState>(initialGraphState);
  const [savedMetadata, setSavedMetadataState] = useState<ProductMetadata>(initialProductMetadata);

  // Sync state
  const [isDirty, setIsDirty] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null);

  // Other state
  const [predicates, setPredicatesState] = useState<PredicateDefinition[]>([]);
  const [edgeSchemas, setEdgeSchemasState] = useState<EdgeSchema[]>([]);
  const [threats, setThreatsState] = useState<Threat[]>([]);
  const [controls, setControlsState] = useState<Control[]>([]);
  const [objectTypes, setObjectTypesState] = useState<ObjectTypeBrief[]>([]);
  const [analysis, setAnalysis] = useState<ImpactAnalysis | null>(null);
  const [currentProductId, setCurrentProductId] = useState<string | null>(null);
  const [products, setProducts] = useState<ProductSummaryResponse[]>([]);

  // React Flow specific state
  const [nodePositions, setNodePositionsState] = useState<Record<string, Position>>({});
  const [selectedElement, setSelectedElement] = useState<SelectedElement | null>(null);
  const [highlightedNodes, setHighlightedNodesState] = useState<Set<string>>(new Set());
  const [lastIdMapping, setLastIdMapping] = useState<Record<string, string> | null>(null);

  // Loading states
  // Start with isLoadingLibrary=true to prevent child components from loading before library is ready
  const [isLoadingLibrary, setIsLoadingLibrary] = useState(true);
  const [isLoadingProduct, setIsLoadingProduct] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Assessment state
  const [currentAssessmentId, setCurrentAssessmentId] = useState<string | null>(null);
  const [assessments, setAssessments] = useState<Assessment[]>([]);
  const [controlImplementations, setControlImplementations] = useState<ControlImplementation[]>([]);

  const coverageByRiskLevel = useMemo(() => {
    if (!analysis) return { critical: { covered: 0, total: 0 }, high: { covered: 0, total: 0 }, medium: { covered: 0, total: 0 }, low: { covered: 0, total: 0 } };

    // Build lookup from controlImplementations: key = "control_id:target_kind:target_id"
    const implMap = new Map<string, string>();
    for (const ci of controlImplementations) {
      const key = `${ci.control_id}:${ci.target_kind}:${ci.target_id || "system"}`;
      implMap.set(key, ci.status);
    }

    const result: Record<RiskLevel, { covered: number; total: number }> = {
      critical: { covered: 0, total: 0 },
      high: { covered: 0, total: 0 },
      medium: { covered: 0, total: 0 },
      low: { covered: 0, total: 0 },
    };

    for (const threat of analysis.applicable_threats) {
      const level = threat.risk_level;
      if (level in result) {
        result[level].total++;
        // Check if all required controls are implemented for this threat+target
        const allCovered = threat.required_controls.length > 0 && threat.required_controls.every((ctrlId) => {
          const key = `${ctrlId}:${threat.target_kind}:${threat.target_id}`;
          return implMap.get(key) === "implemented";
        });
        if (allCovered) {
          result[level].covered++;
        }
      }
    }

    return result;
  }, [analysis, controlImplementations]);

  const setNodes = useCallback((nodes: Node[]) => {
    setDraftState((prev) => {
      setIsDirty(true);
      return { ...prev, nodes };
    });
  }, []);

  const setEdges = useCallback((edges: Edge[]) => {
    setDraftState((prev) => {
      setIsDirty(true);
      return { ...prev, edges };
    });
  }, []);

  const addNode = useCallback((node: Node) => {
    setDraftState((prev) => {
      setIsDirty(true);
      return {
        ...prev,
        nodes: [...prev.nodes, node],
      };
    });
  }, []);

  const addEdge = useCallback((edge: Edge) => {
    // Validate required fields
    if (!edge.edge_id || !edge.from_node_id || !edge.to_node_id) {
      console.warn("addEdge called with incomplete edge:", edge);
      return;
    }

    setDraftState((prev) => {
      setIsDirty(true);
      return {
        ...prev,
        edges: [...prev.edges, edge],
      };
    });
  }, []);

  const updateNode = useCallback((nodeId: string, updates: Partial<Node>) => {
    setDraftState((prev) => {
      setIsDirty(true);
      return {
        ...prev,
        nodes: prev.nodes.map((n) =>
          n.node_id === nodeId ? { ...n, ...updates } : n
        ),
      };
    });
  }, []);

  const updateEdge = useCallback((edgeId: string, updates: Partial<Edge>) => {
    setDraftState((prev) => {
      setIsDirty(true);
      return {
        ...prev,
        edges: prev.edges.map((e) =>
          e.edge_id === edgeId ? { ...e, ...updates } : e
        ),
      };
    });
  }, []);

  const deleteNode = useCallback((nodeId: string) => {
    setDraftState((prev) => {
      setIsDirty(true);
      return {
        ...prev,
        nodes: prev.nodes.filter((n) => n.node_id !== nodeId),
        edges: prev.edges.filter(
          (e) => e.from_node_id !== nodeId && e.to_node_id !== nodeId
        ),
        node_predicate_values: prev.node_predicate_values.filter(
          (pv) => pv.node_id !== nodeId
        ),
      };
    });
    // Also remove from highlighted nodes
    setHighlightedNodesState((prev) => {
      const next = new Set(prev);
      next.delete(nodeId);
      return next;
    });
  }, []);

  const deleteEdge = useCallback((edgeId: string) => {
    setDraftState((prev) => {
      setIsDirty(true);
      return {
        ...prev,
        edges: prev.edges.filter((e) => e.edge_id !== edgeId),
        edge_predicate_values: prev.edge_predicate_values.filter(
          (pv) => pv.edge_id !== edgeId
        ),
      };
    });
  }, []);

  const setNodePredicate = useCallback(
    (nodeId: string, key: string, value: boolean | string | undefined) => {
      setDraftState((prev) => {
        if (value === undefined) {
          setIsDirty(true);
          return {
            ...prev,
            node_predicate_values: prev.node_predicate_values.filter(
              (pv) => !(pv.node_id === nodeId && pv.predicate_key === key)
            ),
          };
        }
        const existing = prev.node_predicate_values.findIndex(
          (pv) => pv.node_id === nodeId && pv.predicate_key === key
        );
        const newValue: NodePredicateValue = {
          node_id: nodeId,
          predicate_key: key,
          predicate_value: value,
          updated_at: new Date().toISOString(),
        };
        let newDraft: GraphState;
        if (existing >= 0) {
          const updated = [...prev.node_predicate_values];
          updated[existing] = newValue;
          newDraft = { ...prev, node_predicate_values: updated };
        } else {
          newDraft = {
            ...prev,
            node_predicate_values: [...prev.node_predicate_values, newValue],
          };
        }
        setIsDirty(true);
        return newDraft;
      });
    },
    []
  );

  const setEdgePredicate = useCallback(
    (edgeId: string, key: string, value: boolean | string | undefined) => {
      setDraftState((prev) => {
        if (value === undefined) {
          setIsDirty(true);
          return {
            ...prev,
            edge_predicate_values: prev.edge_predicate_values.filter(
              (pv) => !(pv.edge_id === edgeId && pv.predicate_key === key)
            ),
          };
        }
        const existing = prev.edge_predicate_values.findIndex(
          (pv) => pv.edge_id === edgeId && pv.predicate_key === key
        );
        const newValue: EdgePredicateValue = {
          edge_id: edgeId,
          predicate_key: key,
          predicate_value: value,
          updated_at: new Date().toISOString(),
        };
        let newDraft: GraphState;
        if (existing >= 0) {
          const updated = [...prev.edge_predicate_values];
          updated[existing] = newValue;
          newDraft = { ...prev, edge_predicate_values: updated };
        } else {
          newDraft = {
            ...prev,
            edge_predicate_values: [...prev.edge_predicate_values, newValue],
          };
        }
        setIsDirty(true);
        return newDraft;
      });
    },
    []
  );

  const setNodePredicateSource = useCallback(
    (nodeId: string, key: string, source: string | undefined) => {
      setDraftState((prev) => {
        const idx = prev.node_predicate_values.findIndex(
          (pv) => pv.node_id === nodeId && pv.predicate_key === key
        );
        if (idx < 0) return prev;
        const updated = [...prev.node_predicate_values];
        updated[idx] = {
          ...updated[idx],
          source,
          updated_at: new Date().toISOString(),
        };
        setIsDirty(true);
        return { ...prev, node_predicate_values: updated };
      });
    },
    []
  );

  const setEdgePredicateSource = useCallback(
    (edgeId: string, key: string, source: string | undefined) => {
      setDraftState((prev) => {
        const idx = prev.edge_predicate_values.findIndex(
          (pv) => pv.edge_id === edgeId && pv.predicate_key === key
        );
        if (idx < 0) return prev;
        const updated = [...prev.edge_predicate_values];
        updated[idx] = {
          ...updated[idx],
          source,
          updated_at: new Date().toISOString(),
        };
        setIsDirty(true);
        return { ...prev, edge_predicate_values: updated };
      });
    },
    []
  );

  const setThreats = useCallback((newThreats: Threat[]) => {
    setThreatsState(newThreats);
  }, []);

  const setControls = useCallback((newControls: Control[]) => {
    setControlsState(newControls);
  }, []);

  const setPredicates = useCallback((newPredicates: PredicateDefinition[]) => {
    setPredicatesState(newPredicates);
  }, []);

  // Load threat library from API
  const loadThreatLibrary = useCallback(async () => {
    setIsLoadingLibrary(true);
    setError(null);
    try {
      const library = await threatLibraryApi.get();
      setPredicatesState(library.predicates);
      setEdgeSchemasState(library.edgeSchemas);
      setThreatsState(library.threats);
      setControlsState(library.controls);
      setObjectTypesState(library.objectTypes);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to load threat library";
      setError(message);
      console.error("Failed to load threat library:", err);
    } finally {
      setIsLoadingLibrary(false);
    }
  }, []);

  // Run analysis client-side (works on draft state)
  const recalculate = useCallback(() => {
    // Need threats library loaded
    if (threats.length === 0) {
      return;
    }

    // Need at least one node to analyze
    if (draft.nodes.length === 0) {
      setAnalysis(null);
      return;
    }

    try {
      const result = analyzeGraphState(draft, threats, predicates);
      const impactAnalysis = toImpactAnalysis(result);
      setAnalysis(impactAnalysis);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to run analysis";
      console.error("Failed to run analysis:", err);
      setError(message);
    }
  }, [draft, threats, predicates]);

  const reset = useCallback(() => {
    setDraftState(initialGraphState);
    setDraftMetadataState(initialProductMetadata);
    setSavedState(initialGraphState);
    setSavedMetadataState(initialProductMetadata);
    setIsDirty(false);
    setThreatsState([]);
    setControlsState([]);
    setAnalysis(null);
    setCurrentProductId(null);
    setError(null);
    // Reset assessment state
    setCurrentAssessmentId(null);
    setAssessments([]);
    setControlImplementations([]);
  }, []);

  // React Flow actions
  const setNodePosition = useCallback((id: string, pos: Position) => {
    setNodePositionsState((prev) => ({ ...prev, [id]: pos }));
  }, []);

  const setNodePositions = useCallback((positions: Record<string, Position>) => {
    setNodePositionsState(positions);
  }, []);

  // Remap node positions when IDs change (e.g., temp IDs -> server UUIDs after save)
  const remapNodePositions = useCallback((mapping: Record<string, string>) => {
    setNodePositionsState((prev) => {
      // Start with copy of all existing positions
      const newPositions: Record<string, Position> = { ...prev };

      // Remap: move position from oldId to newId
      for (const [oldId, newId] of Object.entries(mapping)) {
        if (prev[oldId]) {
          newPositions[newId] = prev[oldId];
          // Remove old ID if different from new
          if (oldId !== newId) {
            delete newPositions[oldId];
          }
        }
      }

      // Persist to localStorage
      try {
        const STORAGE_KEY = "predixor_graph_layout";
        const existingRaw = localStorage.getItem(STORAGE_KEY);
        const existing = existingRaw ? JSON.parse(existingRaw) : null;
        const data = {
          nodePositions: newPositions,
          viewport: existing?.viewport,
          savedAt: new Date().toISOString(),
        };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      } catch (e) {
        console.warn("Failed to persist remapped positions to localStorage:", e);
      }

      return newPositions;
    });
  }, []);

  const selectElement = useCallback((element: SelectedElement | null) => {
    setSelectedElement(element);
  }, []);

  const setHighlightedNodes = useCallback((nodeIds: string[]) => {
    setHighlightedNodesState(new Set(nodeIds));
  }, []);

  const clearLastIdMapping = useCallback(() => {
    setLastIdMapping(null);
  }, []);

  // Product actions
  const setProductMetadata = useCallback((metadata: ProductMetadata) => {
    setDraftMetadataState(metadata);
    setIsDirty(true);
  }, []);

  // Load product from API
  const loadProduct = useCallback(async (productId: string) => {
    setIsLoadingProduct(true);
    setError(null);
    try {
      const result = await productsApi.get(productId);

      // Set both draft and saved to server data
      setDraftState(result.graphState);
      setDraftMetadataState(result.metadata);
      setSavedState(result.graphState);
      setSavedMetadataState(result.metadata);

      // Reset dirty flag since we just loaded
      setIsDirty(false);

      setCurrentProductId(productId);
      setAnalysis(null);
      setSelectedElement(null);

      // Run analysis immediately with loaded data
      // This ensures analysis is available even if GraphCanvas isn't mounted
      console.log("[loadProduct] Checking analysis conditions:", {
        threatsLength: threats.length,
        nodesLength: result.graphState.nodes.length,
        predicatesLength: predicates.length,
      });
      if (threats.length > 0 && result.graphState.nodes.length > 0) {
        try {
          console.log("[loadProduct] Running analysis...");
          const analysisResult = analyzeGraphState(result.graphState, threats, predicates);
          const impactAnalysis = toImpactAnalysis(analysisResult);
          console.log("[loadProduct] Analysis result:", {
            applicableThreats: impactAnalysis.applicable_threats.length,
            summary: impactAnalysis.summary,
          });
          setAnalysis(impactAnalysis);
        } catch (err) {
          console.error("Failed to run analysis on load:", err);
        }
      } else {
        console.log("[loadProduct] Skipping analysis - no threats or nodes");
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to load product";
      setError(message);
      console.error("Failed to load product:", err);
    } finally {
      setIsLoadingProduct(false);
    }
  }, [threats, predicates]);

  const resetProduct = useCallback(() => {
    // Reset both draft and saved
    setDraftState(initialGraphState);
    setDraftMetadataState(initialProductMetadata);
    setSavedState(initialGraphState);
    setSavedMetadataState(initialProductMetadata);

    setIsDirty(false);
    setAnalysis(null);
    setSelectedElement(null);
    setCurrentProductId(null);
    setError(null);
  }, []);

  // Load products list from API
  const loadProductsList = useCallback(async () => {
    setError(null);
    try {
      const result = await productsApi.list();
      setProducts(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to load products list";
      setError(message);
      console.error("Failed to load products list:", err);
    }
  }, []);

  // Create new product via API
  const createProduct = useCallback(async (name: string): Promise<string> => {
    setError(null);
    try {
      const result = await productsApi.create({
        name,
        nodes: [],
        edges: [],
      });
      // Refresh the products list
      await loadProductsList();
      return result.id;
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to create product";
      setError(message);
      console.error("Failed to create product:", err);
      throw err;
    }
  }, [loadProductsList]);

  // Save current product to API
  // Save current product to API
  const save = useCallback(async () => {
    if (!currentProductId) {
      console.warn("Cannot save: no product loaded");
      return;
    }

    setIsSaving(true);
    setError(null);
    try {
      const payload = {
        name: draftMetadata.name,
        version: draftMetadata.version,
        description: draftMetadata.description,
        comment: draftMetadata.comment,
        repository_url: draftMetadata.repository_url,
        contact: draftMetadata.contact,
        assessor: draftMetadata.assessor,
        assessed_at: draftMetadata.assessed_at,
        nodes: draft.nodes.map((n) => ({
          id: n.node_id,
          object_type_id: n.object_type_id,
          name: n.name,
          description: n.description || undefined,
          comment: n.comment || undefined,
          predicate_values: draft.node_predicate_values
            .filter((pv) => pv.node_id === n.node_id)
            .map((pv) => ({
              predicate_key: pv.predicate_key,
              value: pv.predicate_value,
              source: pv.source || undefined,
            })),
        })),
        edges: draft.edges.map((e) => ({
          id: e.edge_id,
          from_node_id: e.from_node_id,
          to_node_id: e.to_node_id,
          edge_type: e.edge_type || undefined,
          access_selector: e.access_selector || undefined,
          comment: e.comment || undefined,
          predicate_values: draft.edge_predicate_values
            .filter((pv) => pv.edge_id === e.edge_id)
            .map((pv) => ({
              predicate_key: pv.predicate_key,
              value: pv.predicate_value,
              source: pv.source || undefined,
            })),
        })),
      };

      const response = await productsApi.update(currentProductId, payload);

      // Convert response to our internal format
      const responseGraphState = productResponseToGraphState(response);
      const responseMetadata = productResponseToMetadata(response);

      // Build ID mapping from temp IDs to server UUIDs
      const mapping = buildIdMapping(draft, responseGraphState);

      // Update draft with real UUIDs
      const updatedDraft = applyIdMapping(draft, mapping);
      setDraftState(updatedDraft);
      setDraftMetadataState(responseMetadata);

      // Update saved state
      setSavedState(responseGraphState);
      setSavedMetadataState(responseMetadata);

      // Remap node positions in localStorage with new UUIDs
      remapNodePositions(mapping);

      // Publish mapping so GraphCanvas can rename its React Flow internal state
      // while preserving in-memory positions (avoids nodes jumping to (0,0)).
      if (Object.keys(mapping).length > 0) {
        setLastIdMapping(mapping);
      }

      // Clear dirty flag
      setIsDirty(false);
      setLastSavedAt(new Date());
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to save product";
      setError(message);
      console.error("Failed to save product:", err);
      throw err;
    } finally {
      setIsSaving(false);
    }
  }, [currentProductId, draft, draftMetadata, nodePositions, remapNodePositions]);

  // Assessment actions
  const loadAssessments = useCallback(async (productId: string) => {
    try {
      const result = await assessmentsApi.listForProduct(productId);
      const mappedAssessments = result.map(r => ({
        id: r.id,
        product_id: r.product_id,
        library_version: r.library_version,
        status: r.status as "draft" | "final",
        revision_number: r.revision_number,
        created_at: r.created_at,
        updated_at: r.updated_at,
        updated_by: r.updated_by,
      }));
      setAssessments(mappedAssessments);

      // Auto-select the most recent assessment if none selected
      if (mappedAssessments.length > 0 && !currentAssessmentId) {
        // Sort by updated_at descending and pick the most recent
        const sorted = [...mappedAssessments].sort((a, b) =>
          new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
        );
        setCurrentAssessmentId(sorted[0].id);
      }
    } catch (err) {
      console.error("Failed to load assessments:", err);
    }
  }, [currentAssessmentId]);

  const createAssessment = useCallback(async (productId: string, libraryVersion: string) => {
    const result = await assessmentsApi.create(productId, libraryVersion);
    const assessment: Assessment = {
      id: result.id,
      product_id: result.product_id,
      library_version: result.library_version,
      status: result.status as "draft" | "final",
      revision_number: result.revision_number,
      created_at: result.created_at,
      updated_at: result.updated_at,
      updated_by: result.updated_by,
    };
    setAssessments(prev => [...prev, assessment]);
    setCurrentAssessmentId(result.id);
    return assessment;
  }, []);

  const setCurrentAssessment = useCallback((assessmentId: string | null) => {
    setCurrentAssessmentId(assessmentId);
  }, []);

  const loadControlImplementations = useCallback(async () => {
    if (!currentAssessmentId) return;
    try {
      const result = await controlImplementationsApi.list(currentAssessmentId);
      setControlImplementations(result.map(r => ({
        id: r.id,
        assessment_id: r.assessment_id,
        control_id: r.control_id,
        target_kind: r.target_kind as "node" | "edge" | "system",
        target_id: r.target_id,
        status: r.status as "not_implemented" | "implemented" | "neglected",
        assessor_notes: r.assessor_notes,
        updated_at: r.updated_at,
        control_title: r.control_title,
        control_type: r.control_type,
        requirement_level: r.requirement_level,
      })));
    } catch (err) {
      console.error("Failed to load control implementations:", err);
    }
  }, [currentAssessmentId]);

  const setControlImplementationStatus = useCallback(async (
    controlId: string,
    targetKind: string,
    targetId: string | null,
    status: string,
    notes?: string
  ) => {
    if (!currentAssessmentId) return;

    // Find existing implementation
    const existing = controlImplementations.find(
      ci => ci.control_id === controlId &&
             ci.target_kind === targetKind &&
             ci.target_id === targetId
    );

    if (existing) {
      // Update existing
      const result = await controlImplementationsApi.update(
        currentAssessmentId,
        existing.id,
        { status, assessor_notes: notes }
      );
      setControlImplementations(prev =>
        prev.map(ci => ci.id === result.id ? {
          ...ci,
          status: result.status as "not_implemented" | "implemented" | "neglected",
          assessor_notes: result.assessor_notes,
          updated_at: result.updated_at,
        } : ci)
      );
    } else {
      // Create new
      const result = await controlImplementationsApi.create(currentAssessmentId, {
        control_id: controlId,
        target_kind: targetKind,
        target_id: targetId ?? undefined,
        status,
        assessor_notes: notes,
      });
      setControlImplementations(prev => [...prev, {
        id: result.id,
        assessment_id: result.assessment_id,
        control_id: result.control_id,
        target_kind: result.target_kind as "node" | "edge" | "system",
        target_id: result.target_id,
        status: result.status as "not_implemented" | "implemented" | "neglected",
        assessor_notes: result.assessor_notes,
        updated_at: result.updated_at,
        control_title: result.control_title,
        control_type: result.control_type,
        requirement_level: result.requirement_level,
      }]);
    }
  }, [currentAssessmentId, controlImplementations]);

  // Import/Export actions
  const importProduct = useCallback((data: ProductYamlFile) => {
    const newState = importToGraphState(data);
    setDraftState(newState);
    setDraftMetadataState(data.product);
    setIsDirty(true);
    setAnalysis(null);
    setSelectedElement(null);
  }, []);

  const restoreFromBackup = useCallback((backup: BackupEntry) => {
    setDraftState(backup.state);
    setDraftMetadataState(backup.metadata);
    setIsDirty(true);
    setAnalysis(null);
    setSelectedElement(null);
  }, []);

  const store: GraphStore = {
    // Draft state
    draft,
    draftMetadata,

    // Saved state
    savedState: saved,
    savedMetadata: savedMetadata,

    // Sync state
    isDirty,
    isSaving,
    lastSavedAt,

    // Existing
    predicates,
    edgeSchemas,
    threats,
    controls,
    objectTypes,
    analysis,
    coverageByRiskLevel,
    setNodes,
    setEdges,
    addNode,
    addEdge,
    updateNode,
    updateEdge,
    deleteNode,
    deleteEdge,
    setNodePredicate,
    setEdgePredicate,
    setNodePredicateSource,
    setEdgePredicateSource,
    setPredicates,
    setThreats,
    setControls,
    loadThreatLibrary,
    recalculate,
    reset,

    // React Flow specific
    nodePositions,
    selectedElement,
    highlightedNodes,
    lastIdMapping,
    setNodePosition,
    setNodePositions,
    remapNodePositions,
    selectElement,
    setHighlightedNodes,
    clearLastIdMapping,

    // Product context
    currentProductId,
    products,
    setProductMetadata,
    loadProduct,
    resetProduct,
    loadProductsList,
    createProduct,
    save,

    // Loading states
    isLoadingLibrary,
    isLoadingProduct,
    isAnalyzing,
    error,

    // Assessment state
    currentAssessmentId,
    assessments,
    controlImplementations,
    loadAssessments,
    createAssessment,
    setCurrentAssessment,
    loadControlImplementations,
    setControlImplementationStatus,

    // Import/Export
    importProduct,
    restoreFromBackup,
  };

  return <GraphContext.Provider value={store}>{children}</GraphContext.Provider>;
}

export function useGraphStore(): GraphStore {
  const store = useContext(GraphContext);
  if (!store) {
    throw new Error("useGraphStore must be used within GraphProvider");
  }
  return store;
}
