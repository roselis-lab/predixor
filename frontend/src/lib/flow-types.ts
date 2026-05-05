// predixor/src/lib/flow-types.ts

import type { Node, Edge } from "@xyflow/react";
import type { NodeType, AccessSelector } from "./types";

// ============================================
// REACT FLOW NODE DATA
// ============================================

export type AccessStatus = "accessible" | "inaccessible" | "neutral";

export interface PredixorNodeData extends Record<string, unknown> {
  node_id: string;
  object_type_id: NodeType;
  name: string;
  description?: string;
  threatStatus?: ThreatStatus;
  threatCount?: number;
  accessStatus?: AccessStatus;
}

// React Flow Node type for our graph
export type PredixorNode = Node<PredixorNodeData, NodeType>;

// ============================================
// REACT FLOW EDGE DATA
// ============================================

export interface PredixorEdgeData extends Record<string, unknown> {
  edge_id: string;
  from_node_id: string;
  to_node_id: string;

  // Access selector - ONLY for agent→mcp edges
  access_selector?: AccessSelector;

  threatStatus?: ThreatStatus;
  threatCount?: number;
  toolName?: string;
}

// React Flow Edge type for our graph
export type PredixorEdge = Edge<PredixorEdgeData>;

// ============================================
// LAYOUT TYPES
// ============================================

export interface Position {
  x: number;
  y: number;
}

export interface SavedLayout {
  nodePositions: Record<string, Position>;
  viewport?: { x: number; y: number; zoom: number };
  savedAt: string;
}

// ============================================
// COMPUTED UI STATE (NOT stored, computed from engine)
// ============================================

export type ThreatStatus = "none" | "covered" | "gaps";

export interface ElementThreatStatus {
  id: string;
  status: ThreatStatus;
  threatCount: number;
  coveredCount: number;
  gapCount: number;
}

// ============================================
// EFFECTIVE TOOLS (computed from access_selector)
// ============================================

// Map of edge_id -> tool_ids that are accessible via that edge
export type EffectiveToolsMap = Map<string, string[]>;

// Serializable version for storing/transferring
export interface EffectiveToolsEntry {
  edgeId: string;
  toolIds: string[];
}

// ============================================
// SELECTION STATE
// ============================================

export interface SelectedElement {
  type: "node" | "edge";
  id: string;
}
