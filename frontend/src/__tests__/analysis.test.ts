// predixor/src/__tests__/analysis.test.ts
/**
 * Tests for client-side threat analysis engine.
 */
import { describe, it, expect } from "vitest";
import { analyzeGraphState, toImpactAnalysis } from "../lib/analysis";
import type { GraphState, Threat, PredicateDefinition } from "../lib/types";

describe("analyzeGraphState", () => {
  const mockPredicates: PredicateDefinition[] = [
    {
      key: "user_input_channels",
      type: "enum",
      allowed_values: ["NONE", "DIRECT", "INDIRECT", "BOTH"],
      scope: "node",
      applies_to_object_type_ids: ["agent"],
    },
    {
      key: "has_access_control",
      type: "boolean",
      scope: "node",
      applies_to_object_type_ids: ["agent"],
    },
  ];

  const mockThreats: Threat[] = [
    {
      threat_id: "unauthorized-access",
      title: "Unauthorized Access",
      description: "Agent accepts user input without access control",
      cases: [
        {
          case_id: "case-1",
          target: { kind: "node", object_type_ids: ["agent"] },
          applicability: {
            all_of: [{ eq: { key: "user_input_channels", value: "DIRECT" } }],
            none_of: ["has_access_control"],
          },
          required_controls: [{ control_id: "auth-check", rationale: "" }],
        },
      ],
      source_model: "test",
    },
    {
      threat_id: "data-exfiltration",
      title: "Data Exfiltration",
      description: "Agent can exfiltrate data",
      cases: [
        {
          case_id: "case-2",
          target: { kind: "node", object_type_ids: ["agent"] },
          applicability: {
            all_of: [{ eq: { key: "user_input_channels", value: "DIRECT" } }, "has_network_access"],
          },
          required_controls: [{ control_id: "network-monitoring", rationale: "" }],
        },
      ],
      source_model: "test",
    },
  ];

  it("should return empty results for empty graph", () => {
    const state: GraphState = {
      nodes: [],
      edges: [],
      node_predicate_values: [],
      edge_predicate_values: [],
    };

    const result = analyzeGraphState(state, mockThreats, mockPredicates);

    expect(result.applicable_threats).toHaveLength(0);
    expect(result.summary.applicable_threat_count).toBe(0);
  });

  it("should match threat when applicability conditions are met", () => {
    const state: GraphState = {
      nodes: [
        {
          node_id: "agent-1",
          object_type_id: "agent",
          name: "Test Agent",
        },
      ],
      edges: [],
      node_predicate_values: [
        {
          node_id: "agent-1",
          predicate_key: "user_input_channels",
          predicate_value: "DIRECT",
          updated_at: "2026-02-25T00:00:00Z",
        },
        // Note: has_access_control is NOT set, so none_of condition is satisfied
      ],
      edge_predicate_values: [],
    };

    const result = analyzeGraphState(state, mockThreats, mockPredicates);

    // Should match unauthorized-access threat
    expect(result.applicable_threats).toHaveLength(1);
    expect(result.applicable_threats[0].threat_id).toBe("unauthorized-access");
    expect(result.applicable_threats[0].target_id).toBe("agent-1");
    expect(result.summary.applicable_threat_count).toBe(1);
  });

  it("should NOT match threat when none_of condition is violated", () => {
    const state: GraphState = {
      nodes: [
        {
          node_id: "agent-1",
          object_type_id: "agent",
          name: "Test Agent",
        },
      ],
      edges: [],
      node_predicate_values: [
        {
          node_id: "agent-1",
          predicate_key: "user_input_channels",
          predicate_value: "DIRECT",
          updated_at: "2026-02-25T00:00:00Z",
        },
        {
          node_id: "agent-1",
          predicate_key: "has_access_control",
          predicate_value: true, // This violates none_of condition
          updated_at: "2026-02-25T00:00:00Z",
        },
      ],
      edge_predicate_values: [],
    };

    const result = analyzeGraphState(state, mockThreats, mockPredicates);

    // Should NOT match unauthorized-access threat (has_access_control is true)
    expect(result.applicable_threats).toHaveLength(0);
  });

  it("should NOT match threat when all_of condition is not fully met", () => {
    const state: GraphState = {
      nodes: [
        {
          node_id: "agent-1",
          object_type_id: "agent",
          name: "Test Agent",
        },
      ],
      edges: [],
      node_predicate_values: [
        // user_input_channels is NOT set
        {
          node_id: "agent-1",
          predicate_key: "has_access_control",
          predicate_value: false,
          updated_at: "2026-02-25T00:00:00Z",
        },
      ],
      edge_predicate_values: [],
    };

    const result = analyzeGraphState(state, mockThreats, mockPredicates);

    // Should NOT match (all_of requires user_input_channels == DIRECT)
    expect(result.applicable_threats).toHaveLength(0);
  });

  it("should match multiple threats when conditions are met", () => {
    const state: GraphState = {
      nodes: [
        {
          node_id: "agent-1",
          object_type_id: "agent",
          name: "Test Agent",
        },
      ],
      edges: [],
      node_predicate_values: [
        {
          node_id: "agent-1",
          predicate_key: "user_input_channels",
          predicate_value: "DIRECT",
          updated_at: "2026-02-25T00:00:00Z",
        },
        {
          node_id: "agent-1",
          predicate_key: "has_network_access",
          predicate_value: true,
          updated_at: "2026-02-25T00:00:00Z",
        },
        // has_access_control is NOT set
      ],
      edge_predicate_values: [],
    };

    const result = analyzeGraphState(state, mockThreats, mockPredicates);

    // Should match both threats
    expect(result.applicable_threats).toHaveLength(2);
    const threatIds = result.applicable_threats.map((t) => t.threat_id);
    expect(threatIds).toContain("unauthorized-access");
    expect(threatIds).toContain("data-exfiltration");
    expect(result.summary.applicable_threat_count).toBe(2);
  });

  it("should only match nodes of correct type", () => {
    const state: GraphState = {
      nodes: [
        {
          node_id: "mcp-1",
          object_type_id: "mcp_server", // Not an agent
          name: "Test MCP",
        },
      ],
      edges: [],
      node_predicate_values: [
        {
          node_id: "mcp-1",
          predicate_key: "user_input_channels",
          predicate_value: "DIRECT",
          updated_at: "2026-02-25T00:00:00Z",
        },
      ],
      edge_predicate_values: [],
    };

    const result = analyzeGraphState(state, mockThreats, mockPredicates);

    // Should NOT match (threat targets agents only)
    expect(result.applicable_threats).toHaveLength(0);
  });

  it("should include required controls in result", () => {
    const state: GraphState = {
      nodes: [
        {
          node_id: "agent-1",
          object_type_id: "agent",
          name: "Test Agent",
        },
      ],
      edges: [],
      node_predicate_values: [
        {
          node_id: "agent-1",
          predicate_key: "user_input_channels",
          predicate_value: "DIRECT",
          updated_at: "2026-02-25T00:00:00Z",
        },
      ],
      edge_predicate_values: [],
    };

    const result = analyzeGraphState(state, mockThreats, mockPredicates);

    expect(result.applicable_threats[0].required_controls).toContain("auth-check");
  });
});

describe("toImpactAnalysis", () => {
  it("should convert AnalysisResult to ImpactAnalysis format", () => {
    const result = analyzeGraphState(
      {
        nodes: [],
        edges: [],
        node_predicate_values: [],
        edge_predicate_values: [],
      },
      [],
      []
    );

    const impact = toImpactAnalysis(result);

    expect(impact).toHaveProperty("timestamp");
    expect(impact).toHaveProperty("applicable_threats");
    expect(impact).toHaveProperty("controls_status");
    expect(impact).toHaveProperty("summary");
    expect(typeof impact.timestamp).toBe("string");
  });
});
