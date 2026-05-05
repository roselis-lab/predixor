import { describe, it, expect } from "vitest";
import { suggestValueToDropThreat } from "../lib/predicate-suggest";
import type { GraphState, Threat, PredicateDefinition } from "../lib/types";

const predicates: PredicateDefinition[] = [
  {
    key: "agent_runs_in_sandbox",
    type: "boolean",
    scope: "node",
    applies_to_object_type_ids: ["agent"],
  },
];

const threats: Threat[] = [
  {
    threat_id: "t1",
    title: "Sandbox Escape",
    description: "",
    cases: [
      {
        case_id: "c1",
        target: { kind: "node", object_type_ids: ["agent"] },
        // "must NOT be in sandbox" → matches when agent_runs_in_sandbox is not true
        applicability: { none_of: ["agent_runs_in_sandbox"] },
        required_controls: [],
      },
    ],
    source_model: "test",
  },
];

describe("suggestValueToDropThreat", () => {
  it("returns the alternative value that makes a node-target threat no longer applicable", () => {
    const state: GraphState = {
      nodes: [{ node_id: "n1", object_type_id: "agent", name: "Agent" }],
      edges: [],
      node_predicate_values: [
        { node_id: "n1", predicate_key: "agent_runs_in_sandbox", predicate_value: false, updated_at: "" },
      ],
      edge_predicate_values: [],
    };

    const suggested = suggestValueToDropThreat({
      state,
      threats,
      predicates,
      threatId: "t1",
      caseId: "c1",
      targetKind: "node",
      targetId: "n1",
      predicateKey: "agent_runs_in_sandbox",
    });

    expect(suggested).toBe(true);
  });

  it("returns null when no alternative drops the threat (always-on applicability)", () => {
    const indiscriminateThreat: Threat[] = [
      {
        threat_id: "t1",
        title: "Always",
        description: "",
        cases: [
          {
            case_id: "c1",
            target: { kind: "node", object_type_ids: ["agent"] },
            applicability: { all_of: [] },
            required_controls: [],
          },
        ],
        source_model: "test",
      },
    ];

    const state: GraphState = {
      nodes: [{ node_id: "n1", object_type_id: "agent", name: "Agent" }],
      edges: [],
      node_predicate_values: [],
      edge_predicate_values: [],
    };

    const suggested = suggestValueToDropThreat({
      state,
      threats: indiscriminateThreat,
      predicates,
      threatId: "t1",
      caseId: "c1",
      targetKind: "node",
      targetId: "n1",
      predicateKey: "agent_runs_in_sandbox",
    });

    expect(suggested).toBeNull();
  });

  it("handles edge-target case where the predicate lives in edge_predicate_values", () => {
    const edgePredicates: PredicateDefinition[] = [
      {
        key: "toolcall_args_derived_from_model",
        type: "boolean",
        scope: "edge",
      },
    ];
    const edgeThreats: Threat[] = [
      {
        threat_id: "t1",
        title: "Arg Manipulation",
        description: "",
        cases: [
          {
            case_id: "c1",
            target: { kind: "edge", from_object_type_ids: ["agent"], to_object_type_ids: ["tool"] },
            applicability: { all_of: ["toolcall_args_derived_from_model"] },
            required_controls: [],
          },
        ],
        source_model: "test",
      },
    ];
    const state: GraphState = {
      nodes: [
        { node_id: "a1", object_type_id: "agent", name: "Agent" },
        { node_id: "t1", object_type_id: "tool", name: "Tool" },
      ],
      edges: [{ edge_id: "e1", from_node_id: "a1", to_node_id: "t1" }],
      node_predicate_values: [],
      edge_predicate_values: [
        { edge_id: "e1", predicate_key: "toolcall_args_derived_from_model", predicate_value: true, updated_at: "" },
      ],
    };

    const suggested = suggestValueToDropThreat({
      state,
      threats: edgeThreats,
      predicates: edgePredicates,
      threatId: "t1",
      caseId: "c1",
      targetKind: "edge",
      targetId: "e1",
      predicateKey: "toolcall_args_derived_from_model",
    });

    expect(suggested).toBe(false);
  });
});
