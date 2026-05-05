// predixor/src/__tests__/access-selector.test.ts
import { describe, it, expect } from "vitest";
import {
  validateSelector,
  getAccessibleDownstreamNodes,
  getAccessScopeStatus,
  getAccessBadgeText,
  normalizeTag,
} from "../lib/access-selector";
import type { GraphState, Edge, AccessSelector } from "../lib/types";

describe("access-selector", () => {
  const mockGraph: GraphState = {
    nodes: [
      { node_id: "agent-1", object_type_id: "agent", name: "Agent" },
      { node_id: "mcp-1", object_type_id: "mcp_server", name: "MCP" },
      { node_id: "tool-1", object_type_id: "tool", name: "Read", tags: ["read-only"] },
      { node_id: "tool-2", object_type_id: "tool", name: "Write", tags: ["write"] },
      { node_id: "tool-3", object_type_id: "tool", name: "Admin", tags: ["admin", "dangerous"] },
    ],
    edges: [
      { edge_id: "e1", from_node_id: "agent-1", to_node_id: "mcp-1" },
      { edge_id: "e2", from_node_id: "mcp-1", to_node_id: "tool-1" },
      { edge_id: "e3", from_node_id: "mcp-1", to_node_id: "tool-2" },
      { edge_id: "e4", from_node_id: "mcp-1", to_node_id: "tool-3" },
    ],
    node_predicate_values: [],
    edge_predicate_values: [],
  };

  describe("normalizeTag", () => {
    it("converts to lowercase", () => {
      expect(normalizeTag("READ-ONLY")).toBe("read-only");
    });

    it("replaces spaces with hyphens", () => {
      expect(normalizeTag("read only")).toBe("read-only");
    });

    it("handles multiple spaces", () => {
      expect(normalizeTag("read   only  now")).toBe("read-only-now");
    });
  });

  describe("validateSelector", () => {
    it("accepts valid 'all' mode selector", () => {
      const selector: AccessSelector = {
        selects_from: "tool",
        mode: "all",
      };
      const result = validateSelector(selector, mockGraph);
      expect(result.valid).toBe(true);
    });

    it("accepts valid 'by_tags' mode selector", () => {
      const selector: AccessSelector = {
        selects_from: "tool",
        mode: "by_tags",
        allowed_tags: ["read-only"],
      };
      const result = validateSelector(selector, mockGraph);
      expect(result.valid).toBe(true);
    });

    it("rejects by_tags without allowed_tags", () => {
      const selector: AccessSelector = {
        selects_from: "tool",
        mode: "by_tags",
      };
      const result = validateSelector(selector, mockGraph);
      expect(result.valid).toBe(false);
      if (!result.valid) {
        expect(result.errors).toContain("by_tags requires non-empty allowed_tags");
      }
    });

    it("rejects by_tags with empty allowed_tags", () => {
      const selector: AccessSelector = {
        selects_from: "tool",
        mode: "by_tags",
        allowed_tags: [],
      };
      const result = validateSelector(selector, mockGraph);
      expect(result.valid).toBe(false);
    });

    it("accepts valid 'by_list' mode selector", () => {
      const selector: AccessSelector = {
        selects_from: "tool",
        mode: "by_list",
        allowed_ids: ["tool-1", "tool-2"],
      };
      const result = validateSelector(selector, mockGraph);
      expect(result.valid).toBe(true);
    });

    it("rejects by_list without allowed_ids", () => {
      const selector: AccessSelector = {
        selects_from: "tool",
        mode: "by_list",
      };
      const result = validateSelector(selector, mockGraph);
      expect(result.valid).toBe(false);
      if (!result.valid) {
        expect(result.errors).toContain("by_list requires non-empty allowed_ids");
      }
    });

    it("rejects by_list with non-existent IDs", () => {
      const selector: AccessSelector = {
        selects_from: "tool",
        mode: "by_list",
        allowed_ids: ["tool-1", "non-existent"],
      };
      const result = validateSelector(selector, mockGraph);
      expect(result.valid).toBe(false);
      if (!result.valid) {
        expect(result.errors[0]).toContain("non-existent");
      }
    });

    it("rejects invalid selects_from", () => {
      const selector: AccessSelector = {
        selects_from: "invalid_type",
        mode: "all",
      };
      const result = validateSelector(selector, mockGraph);
      expect(result.valid).toBe(false);
      if (!result.valid) {
        expect(result.errors[0]).toContain("invalid_type");
      }
    });
  });

  describe("getAccessibleDownstreamNodes", () => {
    const edge: Edge = {
      edge_id: "e1",
      from_node_id: "agent-1",
      to_node_id: "mcp-1",
    };

    it("returns null for edge without selector", () => {
      const result = getAccessibleDownstreamNodes(edge, mockGraph);
      expect(result).toBeNull();
    });

    it("returns all downstream nodes for 'all' mode", () => {
      const edgeWithSelector: Edge = {
        ...edge,
        access_selector: { selects_from: "tool", mode: "all" },
      };
      const result = getAccessibleDownstreamNodes(edgeWithSelector, mockGraph);
      expect(result).toHaveLength(3);
    });

    it("filters by tags with OR semantics", () => {
      const edgeWithSelector: Edge = {
        ...edge,
        access_selector: {
          selects_from: "tool",
          mode: "by_tags",
          allowed_tags: ["read-only", "admin"],
        },
      };
      const result = getAccessibleDownstreamNodes(edgeWithSelector, mockGraph);
      // Should include tool-1 (read-only) and tool-3 (admin)
      expect(result).toHaveLength(2);
      expect(result?.map((n) => n.node_id)).toContain("tool-1");
      expect(result?.map((n) => n.node_id)).toContain("tool-3");
    });

    it("filters by single tag", () => {
      const edgeWithSelector: Edge = {
        ...edge,
        access_selector: {
          selects_from: "tool",
          mode: "by_tags",
          allowed_tags: ["write"],
        },
      };
      const result = getAccessibleDownstreamNodes(edgeWithSelector, mockGraph);
      expect(result).toHaveLength(1);
      expect(result?.[0].node_id).toBe("tool-2");
    });

    it("filters by explicit IDs", () => {
      const edgeWithSelector: Edge = {
        ...edge,
        access_selector: {
          selects_from: "tool",
          mode: "by_list",
          allowed_ids: ["tool-1"],
        },
      };
      const result = getAccessibleDownstreamNodes(edgeWithSelector, mockGraph);
      expect(result).toHaveLength(1);
      expect(result?.[0].node_id).toBe("tool-1");
    });

    it("filters by multiple IDs", () => {
      const edgeWithSelector: Edge = {
        ...edge,
        access_selector: {
          selects_from: "tool",
          mode: "by_list",
          allowed_ids: ["tool-1", "tool-3"],
        },
      };
      const result = getAccessibleDownstreamNodes(edgeWithSelector, mockGraph);
      expect(result).toHaveLength(2);
      expect(result?.map((n) => n.node_id).sort()).toEqual(["tool-1", "tool-3"].sort());
    });

    it("returns null for invalid selector", () => {
      const edgeWithSelector: Edge = {
        ...edge,
        access_selector: { selects_from: "tool", mode: "by_tags" }, // missing allowed_tags
      };
      const result = getAccessibleDownstreamNodes(edgeWithSelector, mockGraph);
      expect(result).toBeNull();
    });
  });

  describe("getAccessScopeStatus", () => {
    const edge: Edge = {
      edge_id: "e1",
      from_node_id: "agent-1",
      to_node_id: "mcp-1",
    };

    it("returns 'not_applicable' for edge without selector", () => {
      expect(getAccessScopeStatus(edge, mockGraph)).toBe("not_applicable");
    });

    it("returns 'unrestricted' for 'all' mode", () => {
      const edgeWithSelector: Edge = {
        ...edge,
        access_selector: { selects_from: "tool", mode: "all" },
      };
      expect(getAccessScopeStatus(edgeWithSelector, mockGraph)).toBe("unrestricted");
    });

    it("returns 'scoped' for 'by_tags' mode", () => {
      const edgeWithSelector: Edge = {
        ...edge,
        access_selector: {
          selects_from: "tool",
          mode: "by_tags",
          allowed_tags: ["read-only"],
        },
      };
      expect(getAccessScopeStatus(edgeWithSelector, mockGraph)).toBe("scoped");
    });

    it("returns 'scoped' for 'by_list' mode", () => {
      const edgeWithSelector: Edge = {
        ...edge,
        access_selector: {
          selects_from: "tool",
          mode: "by_list",
          allowed_ids: ["tool-1"],
        },
      };
      expect(getAccessScopeStatus(edgeWithSelector, mockGraph)).toBe("scoped");
    });

    it("returns 'invalid' for invalid selector", () => {
      const edgeWithSelector: Edge = {
        ...edge,
        access_selector: { selects_from: "tool", mode: "by_tags" }, // missing allowed_tags
      };
      expect(getAccessScopeStatus(edgeWithSelector, mockGraph)).toBe("invalid");
    });

    it("returns 'unknown' for unrecognized mode", () => {
      const edgeWithSelector: Edge = {
        ...edge,
        access_selector: { selects_from: "tool", mode: "unknown_mode" } as unknown as AccessSelector,
      };
      expect(getAccessScopeStatus(edgeWithSelector, mockGraph)).toBe("unknown");
    });
  });

  describe("getAccessBadgeText", () => {
    it("returns empty string for undefined selector", () => {
      expect(getAccessBadgeText(undefined)).toBe("");
    });

    it("returns 'ALL' for all mode", () => {
      expect(getAccessBadgeText({ selects_from: "tool", mode: "all" })).toBe("ALL");
    });

    it("returns 'TAGS(n)' for by_tags mode", () => {
      expect(
        getAccessBadgeText({
          selects_from: "tool",
          mode: "by_tags",
          allowed_tags: ["a", "b"],
        })
      ).toBe("TAGS(2)");
    });

    it("returns 'TAGS(0)' for by_tags with no tags", () => {
      expect(
        getAccessBadgeText({
          selects_from: "tool",
          mode: "by_tags",
          allowed_tags: [],
        })
      ).toBe("TAGS(0)");
    });

    it("returns 'LIST(n)' for by_list mode", () => {
      expect(
        getAccessBadgeText({
          selects_from: "tool",
          mode: "by_list",
          allowed_ids: ["id1", "id2", "id3"],
        })
      ).toBe("LIST(3)");
    });

    it("returns '?' for unknown mode", () => {
      expect(
        getAccessBadgeText({
          selects_from: "tool",
          mode: "unknown" as "all" | "by_tags" | "by_list",
        })
      ).toBe("?");
    });
  });
});
