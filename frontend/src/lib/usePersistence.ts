// predixor/src/lib/usePersistence.ts

import { useCallback } from "react";
import type { Position, SavedLayout } from "./flow-types";

const STORAGE_KEY = "predixor_graph_layout";

export function usePersistence() {
  const saveLayout = useCallback(
    (nodePositions: Record<string, Position>, viewport?: { x: number; y: number; zoom: number }) => {
      const data: SavedLayout = {
        nodePositions,
        viewport,
        savedAt: new Date().toISOString(),
      };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      } catch (e) {
        console.warn("Failed to save layout to localStorage:", e);
      }
    },
    []
  );

  const loadLayout = useCallback((): SavedLayout | null => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      return JSON.parse(raw) as SavedLayout;
    } catch (e) {
      console.warn("Failed to load layout from localStorage:", e);
      return null;
    }
  }, []);

  const clearLayout = useCallback(() => {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (e) {
      console.warn("Failed to clear layout from localStorage:", e);
    }
  }, []);

  const saveNodePosition = useCallback((nodeId: string, position: Position) => {
    const existing = loadLayout();
    const nodePositions = existing?.nodePositions || {};
    nodePositions[nodeId] = position;
    saveLayout(nodePositions, existing?.viewport);
  }, [loadLayout, saveLayout]);

  /**
   * Remap node positions when IDs change (e.g., after save when temp IDs become server UUIDs)
   */
  const remapNodePositions = useCallback(
    (mapping: Record<string, string>) => {
      const existing = loadLayout();
      const oldPositions = existing?.nodePositions || {};
      const updatedPositions: Record<string, Position> = {};

      // Copy all existing positions first (preserve positions that don't change)
      for (const [id, pos] of Object.entries(oldPositions)) {
        updatedPositions[id] = pos;
      }

      // Then remap: for each oldId -> newId, move the position
      for (const [oldId, newId] of Object.entries(mapping)) {
        if (oldPositions[oldId]) {
          updatedPositions[newId] = oldPositions[oldId];
          // Remove old ID entry if it's different from new
          if (oldId !== newId) {
            delete updatedPositions[oldId];
          }
        }
      }

      saveLayout(updatedPositions, existing?.viewport);
    },
    [loadLayout, saveLayout]
  );

  return {
    saveLayout,
    loadLayout,
    clearLayout,
    saveNodePosition,
    remapNodePositions,
  };
}
