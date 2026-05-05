// predixor/src/lib/useLayout.ts

import { useCallback } from "react";
import ELK from "elkjs/lib/elk.bundled.js";
import type { PredixorNode, PredixorEdge, Position } from "./flow-types";

const elk = new ELK();

const ELK_LAYOUT_OPTIONS = {
  "elk.algorithm": "layered",
  "elk.direction": "RIGHT", // Horizontal layout for better tool visibility
  "elk.spacing.nodeNode": "80",
  "elk.spacing.edgeNode": "50",
  "elk.layered.spacing.nodeNodeBetweenLayers": "100",
  "elk.layered.crossingMinimization.strategy": "LAYER_SWEEP",
};

interface ElkNode {
  id: string;
  width: number;
  height: number;
  x?: number;
  y?: number;
}

interface ElkEdge {
  id: string;
  sources: string[];
  targets: string[];
}

interface ElkGraph {
  id: string;
  layoutOptions: typeof ELK_LAYOUT_OPTIONS;
  children: ElkNode[];
  edges: ElkEdge[];
}

const NODE_WIDTH = 180;
const NODE_HEIGHT = 80;

export function useLayout() {
  const layoutGraph = useCallback(
    async (nodes: PredixorNode[], edges: PredixorEdge[]): Promise<Record<string, Position>> => {
      if (nodes.length === 0) return {};

      const elkGraph: ElkGraph = {
        id: "root",
        layoutOptions: ELK_LAYOUT_OPTIONS,
        children: nodes.map((node) => ({
          id: node.id,
          width: NODE_WIDTH,
          height: NODE_HEIGHT,
        })),
        edges: edges.map((edge) => ({
          id: edge.id,
          sources: [edge.source],
          targets: [edge.target],
        })),
      };

      try {
        const layouted = await elk.layout(elkGraph);

        const positions: Record<string, Position> = {};
        for (const elkNode of layouted.children || []) {
          positions[elkNode.id] = {
            x: elkNode.x ?? 0,
            y: elkNode.y ?? 0,
          };
        }

        return positions;
      } catch (error) {
        console.error("ELK layout failed:", error);
        // Fallback: grid layout
        const positions: Record<string, Position> = {};
        nodes.forEach((node, index) => {
          positions[node.id] = {
            x: (index % 5) * 250,
            y: Math.floor(index / 5) * 150,
          };
        });
        return positions;
      }
    },
    []
  );

  return { layoutGraph };
}
