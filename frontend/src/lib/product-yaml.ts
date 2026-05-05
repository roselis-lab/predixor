// predixor/src/lib/product-yaml.ts
import YAML from "yaml";
import type {
  PredicateDefinition,
  PredicateValueEntry,
  NodeType,
  EdgeSchema,
  ProductYamlFile,
  ProductYamlNode,
  ProductYamlEdge,
  GraphState,
  ProductMetadata,
  ImportError,
  ImportDiff,
  BackupEntry,
  NodePredicateValue,
  EdgePredicateValue,
  Node,
  Edge,
} from "./types";

const BACKUP_PREFIX = "predixor_backup_";
const BACKUP_TTL_MS = 60 * 60 * 1000; // 1 hour;

function normalizePredicateEntry(entry: PredicateValueEntry): { value: boolean | string; source?: string } {
  if (entry !== null && typeof entry === "object" && "value" in entry) {
    return { value: entry.value, source: entry.source };
  }
  return { value: entry as boolean | string };
}

// ============================================
// DYNAMIC DERIVATION
// ============================================

/** Derive unique node types from predicates and edge schemas. */
export function deriveNodeTypes(
  predicates: PredicateDefinition[],
  edgeSchemas: EdgeSchema[]
): string[] {
  const types = new Set<string>();
  for (const p of predicates) {
    if (p.scope === "node" && p.applies_to_object_type_ids) {
      for (const id of p.applies_to_object_type_ids) types.add(id);
    }
  }
  for (const es of edgeSchemas) {
    types.add(es.from_object_type);
    types.add(es.to_object_type);
  }
  return [...types].sort();
}


/**
 * Export current product state to YAML format.
 */
export function exportToYaml(
  state: GraphState,
  metadata: ProductMetadata
): string {
  const yamlNodes: ProductYamlNode[] = state.nodes.map((node) => {
    const nodePredicates = state.node_predicate_values
      .filter((pv) => pv.node_id === node.node_id)
      .reduce<Record<string, PredicateValueEntry>>((acc, pv) => {
        acc[pv.predicate_key] = pv.source
          ? { value: pv.predicate_value, source: pv.source }
          : pv.predicate_value;
        return acc;
      }, {});

    return {
      id: node.node_id,
      type: node.object_type_id as NodeType,
      name: node.name,
      description: node.description,
      comment: node.comment,
      predicates:
        Object.keys(nodePredicates).length > 0 ? nodePredicates : undefined,
    };
  });

  const yamlEdges: ProductYamlEdge[] = state.edges.map((edge) => {
    const edgePredicates = state.edge_predicate_values
      .filter((pv) => pv.edge_id === edge.edge_id)
      .reduce<Record<string, PredicateValueEntry>>((acc, pv) => {
        acc[pv.predicate_key] = pv.source
          ? { value: pv.predicate_value, source: pv.source }
          : pv.predicate_value;
        return acc;
      }, {});

    return {
      from: edge.from_node_id,
      to: edge.to_node_id,
      name: edge.name,
      description: edge.description,
      comment: edge.comment,
      predicates:
        Object.keys(edgePredicates).length > 0 ? edgePredicates : undefined,
    };
  });

  const yamlFile: ProductYamlFile = {
    product: metadata,
    nodes: yamlNodes,
    edges: yamlEdges,
  };

  // Add header comment
  const header = `# THREAT MODEL PRODUCT\n# Exported: ${new Date().toISOString().split("T")[0]}\n\n`;
  return header + YAML.stringify(yamlFile);
}

// ============================================
// PARSING & VALIDATION
// ============================================

/**
 * Parse YAML content into ProductYamlFile.
 */
export function parseYaml(content: string): {
  data: ProductYamlFile | null;
  errors: ImportError[];
} {
  try {
    const parsed = YAML.parse(content);

    if (!parsed || typeof parsed !== "object") {
      return { data: null, errors: [{ message: "Invalid YAML structure" }] };
    }

    if (!parsed.product || typeof parsed.product !== "object") {
      return { data: null, errors: [{ message: "Missing 'product' section" }] };
    }

    if (!Array.isArray(parsed.nodes)) {
      return { data: null, errors: [{ message: "'nodes' must be an array" }] };
    }

    if (!Array.isArray(parsed.edges)) {
      return { data: null, errors: [{ message: "'edges' must be an array" }] };
    }

    return { data: parsed as ProductYamlFile, errors: [] };
  } catch (e) {
    const yamlError = e as { linePos?: [number, number]; message?: string };
    return {
      data: null,
      errors: [
        {
          line: yamlError.linePos?.[0],
          message: `YAML syntax error: ${yamlError.message || "Unknown error"}`,
        },
      ],
    };
  }
}

/**
 * Validate parsed YAML data against predicate definitions.
 */
export function validateProductYaml(
  data: ProductYamlFile,
  predicates: PredicateDefinition[],
  validNodeTypes: string[]
): ImportError[] {
  const errors: ImportError[] = [];
  const predicateMap = new Map(predicates.map((p) => [p.key, p]));
  const nodeIds = new Set(data.nodes.map((n) => n.id));

  // Validate nodes
  for (const node of data.nodes) {
    if (!validNodeTypes.includes(node.type)) {
      errors.push({
        message: `Unknown node type "${node.type}"`,
        suggestion: `Expected: ${validNodeTypes.join(", ")}`,
      });
    }

    // Check predicates
    if (node.predicates) {
      for (const [key, entry] of Object.entries(node.predicates)) {
        const { value } = normalizePredicateEntry(entry);
        if (value === "unknown") continue;
        const pred = predicateMap.get(key);
        if (!pred) {
          errors.push({
            message: `Unknown predicate key "${key}"`,
            suggestion: `Check predicate reference in template`,
          });
        } else if (pred.scope !== "node") {
          errors.push({
            message: `Predicate "${key}" is not a node predicate`,
          });
        } else if (pred.type === "boolean" && typeof value !== "boolean") {
          errors.push({
            message: `Predicate "${key}" expects boolean, got "${typeof value}"`,
          });
        } else if (pred.type === "enum" && pred.allowed_values) {
          if (!pred.allowed_values.includes(String(value))) {
            errors.push({
              message: `Invalid value "${value}" for "${key}"`,
              suggestion: `Allowed: ${pred.allowed_values.join(", ")}`,
            });
          }
        }
      }
    }
  }

  // Validate edges
  for (const edge of data.edges) {
    // Check node references
    if (!nodeIds.has(edge.from)) {
      errors.push({
        message: `Edge references unknown node "${edge.from}" in 'from' field`,
      });
    }

    if (!nodeIds.has(edge.to)) {
      errors.push({
        message: `Edge references unknown node "${edge.to}" in 'to' field`,
      });
    }

    // Check predicates
    if (edge.predicates) {
      for (const [key, entry] of Object.entries(edge.predicates)) {
        const { value } = normalizePredicateEntry(entry);
        if (value === "unknown") continue;
        const pred = predicateMap.get(key);
        if (!pred) {
          errors.push({
            message: `Unknown predicate key "${key}"`,
          });
        } else if (pred.scope !== "edge") {
          errors.push({
            message: `Predicate "${key}" is not an edge predicate`,
          });
        } else if (pred.type === "boolean" && typeof value !== "boolean") {
          errors.push({
            message: `Predicate "${key}" expects boolean, got "${typeof value}"`,
          });
        } else if (pred.type === "enum" && pred.allowed_values) {
          if (!pred.allowed_values.includes(String(value))) {
            errors.push({
              message: `Invalid value "${value}" for "${key}"`,
              suggestion: `Allowed: ${pred.allowed_values.join(", ")}`,
            });
          }
        }
      }
    }
  }

  return errors;
}

// ============================================
// DIFF COMPUTATION
// ============================================

/**
 * Compute diff between current state and imported data.
 */
export function computeDiff(
  currentState: GraphState,
  importedData: ProductYamlFile,
  predicates: PredicateDefinition[]
): ImportDiff {
  const predicateMap = new Map(predicates.map((p) => [p.key, p]));
  const currentNodeIds = new Set(currentState.nodes.map((n) => n.node_id));
  const importedNodeIds = new Set(importedData.nodes.map((n) => n.id));

  // Build node lookup maps
  const currentNodeMap = new Map(currentState.nodes.map((n) => [n.node_id, n]));
  const importedNodeMap = new Map(
    importedData.nodes.map((n) => [
      n.id,
      { node_id: n.id, object_type_id: n.type, name: n.name, description: n.description } as Node,
    ])
  );

  // New nodes
  const nodesAdded: ImportDiff["nodesAdded"] = [];
  for (const node of importedData.nodes) {
    if (!currentNodeIds.has(node.id)) {
      nodesAdded.push({
        id: node.id,
        name: node.name,
        type: node.type,
        comment: node.comment,
      });
    }
  }

  // Removed nodes
  const nodesRemoved: ImportDiff["nodesRemoved"] = [];
  for (const node of currentState.nodes) {
    if (!importedNodeIds.has(node.node_id)) {
      nodesRemoved.push({
        id: node.node_id,
        name: node.name,
        type: node.object_type_id as NodeType,
        comment: node.comment,
      });
    }
  }

  // Build edge lookup maps
  const currentEdgeSet = new Set(
    currentState.edges.map((e) => `${e.from_node_id}->${e.to_node_id}`)
  );
  const importedEdgeSet = new Set(
    importedData.edges.map((e) => `${e.from}->${e.to}`)
  );

  // New edges
  const edgesAdded: ImportDiff["edgesAdded"] = [];
  for (const edge of importedData.edges) {
    if (!currentEdgeSet.has(`${edge.from}->${edge.to}`)) {
      const fromNode = importedNodeMap.get(edge.from) || currentNodeMap.get(edge.from);
      const toNode = importedNodeMap.get(edge.to) || currentNodeMap.get(edge.to);
      if (fromNode && toNode) {
        edgesAdded.push({
          fromId: edge.from,
          fromName: fromNode.name,
          toId: edge.to,
          toName: toNode.name,
          comment: edge.comment,
        });
      }
    }
  }

  // Removed edges
  const edgesRemoved: ImportDiff["edgesRemoved"] = [];
  for (const edge of currentState.edges) {
    if (!importedEdgeSet.has(`${edge.from_node_id}->${edge.to_node_id}`)) {
      const fromNode = currentNodeMap.get(edge.from_node_id);
      const toNode = currentNodeMap.get(edge.to_node_id);
      if (fromNode && toNode) {
        edgesRemoved.push({
          fromId: edge.from_node_id,
          fromName: fromNode.name,
          toId: edge.to_node_id,
          toName: toNode.name,
          comment: edge.comment,
        });
      }
    }
  }

  // Changed predicates (only for nodes that exist in both)
  const predicatesChanged: ImportDiff["predicatesChanged"] = [];
  for (const importedNode of importedData.nodes) {
    if (!currentNodeIds.has(importedNode.id)) continue; // Skip new nodes

    const currentNode = currentNodeMap.get(importedNode.id)!;
    if (!importedNode.predicates) continue;

    // Build current predicate values for this node
    const currentPVMap = new Map(
      currentState.node_predicate_values
        .filter((pv) => pv.node_id === importedNode.id)
        .map((pv) => [pv.predicate_key, pv.predicate_value])
    );

    for (const [key, entry] of Object.entries(importedNode.predicates)) {
      const { value: newValue } = normalizePredicateEntry(entry);
      const currentValue = currentPVMap.get(key);
      if (currentValue !== newValue) {
        const pred = predicateMap.get(key);
        predicatesChanged.push({
          nodeId: importedNode.id,
          nodeName: currentNode.name,
          nodeType: currentNode.object_type_id as NodeType,
          predicateKey: key,
          predicateTitle: pred?.description || key,
          oldValue: currentValue ?? null,
          newValue,
        });
      }
    }
  }

  return {
    summary: {
      nodesAdded: nodesAdded.length,
      nodesRemoved: nodesRemoved.length,
      edgesAdded: edgesAdded.length,
      edgesRemoved: edgesRemoved.length,
      predicatesChanged: predicatesChanged.length,
    },
    nodesAdded,
    nodesRemoved,
    edgesAdded,
    edgesRemoved,
    predicatesChanged,
  };
}

// ============================================
// BACKUP MANAGEMENT
// ============================================

/**
 * Create a backup of current state.
 */
export function createBackup(
  state: GraphState,
  metadata: ProductMetadata,
  productId: string | null
): string {
  const timestamp = Date.now();
  const backup: BackupEntry = {
    timestamp: new Date().toISOString(),
    state,
    metadata,
  };

  const key = `${BACKUP_PREFIX}${timestamp}`;
  try {
    localStorage.setItem(key, JSON.stringify(backup));
  } catch (e) {
    console.warn("Failed to create backup:", e);
  }

  // Clean old backups
  cleanOldBackups();

  return key;
}

/**
 * Restore from a backup.
 */
export function restoreBackup(key: string): BackupEntry | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as BackupEntry;
  } catch (e) {
    console.warn("Failed to restore backup:", e);
    return null;
  }
}

/**
 * Get all available backups.
 */
export function listBackups(): BackupEntry[] {
  const backups: BackupEntry[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith(BACKUP_PREFIX)) {
        const raw = localStorage.getItem(key);
        if (raw) {
          try {
            backups.push(JSON.parse(raw) as BackupEntry);
          } catch {
            // Skip invalid backup
          }
        }
      }
    }
  } catch (e) {
    console.warn("Failed to list backups:", e);
  }
  return backups.sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
  );
}

/**
 * Clean backups older than TTL.
 */
export function cleanOldBackups(): void {
  const now = Date.now();
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith(BACKUP_PREFIX)) {
        const raw = localStorage.getItem(key);
        if (raw) {
          try {
            const backup = JSON.parse(raw) as BackupEntry;
            const backupTime = new Date(backup.timestamp).getTime();
            if (now - backupTime > BACKUP_TTL_MS) {
              keysToRemove.push(key);
            }
          } catch {
            keysToRemove.push(key);
          }
        }
      }
    }
    for (const key of keysToRemove) {
      localStorage.removeItem(key);
    }
  } catch (e) {
    console.warn("Failed to clean backups:", e);
  }
}

/**
 * Convert ProductYamlFile to GraphState.
 */
export function importToGraphState(data: ProductYamlFile): GraphState {
  const nodes: Node[] = data.nodes.map((n) => ({
    node_id: n.id,
    object_type_id: n.type,
    name: n.name,
    description: n.description,
    comment: n.comment,
  }));

  const edges: Edge[] = data.edges.map((e, i) => ({
    edge_id: `edge-${i}-${e.from}-${e.to}`,
    from_node_id: e.from,
    to_node_id: e.to,
    name: e.name,
    description: e.description,
    comment: e.comment,
  }));

  const node_predicate_values: NodePredicateValue[] = data.nodes.flatMap((n) => {
    if (!n.predicates) return [];
    return Object.entries(n.predicates).flatMap(([key, entry]) => {
      const { value, source } = normalizePredicateEntry(entry);
      if (value === "unknown") return [];
      return [{
        node_id: n.id,
        predicate_key: key,
        predicate_value: value,
        source,
        updated_at: new Date().toISOString(),
      }];
    });
  });

  const edge_predicate_values: EdgePredicateValue[] = data.edges.flatMap(
    (e, i) => {
      if (!e.predicates) return [];
      return Object.entries(e.predicates).flatMap(([key, entry]) => {
        const { value, source } = normalizePredicateEntry(entry);
        if (value === "unknown") return [];
        return [{
          edge_id: `edge-${i}-${e.from}-${e.to}`,
          predicate_key: key,
          predicate_value: value,
          source,
          updated_at: new Date().toISOString(),
        }];
      });
    }
  );

  return {
    nodes,
    edges,
    node_predicate_values,
    edge_predicate_values,
  };
}
