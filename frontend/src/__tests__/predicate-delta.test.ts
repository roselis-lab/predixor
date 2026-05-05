// predixor/src/__tests__/predicate-delta.test.ts
import { describe, it, expect } from "vitest";
import { computeDeltas, computeDeltasAsync } from "../lib/predicate-delta";
import type { AlternativeImpact } from "../lib/predicate-delta";
import type { GraphState, Threat, PredicateDefinition } from "../lib/types";

const mockPredicates: PredicateDefinition[] = [
  {
    key: "test_enum",
    type: "enum",
    allowed_values: ["A", "B", "C"],
    scope: "node",
    applies_to_object_type_ids: ["agent"],
  },
  {
    key: "test_bool",
    type: "boolean",
    scope: "node",
    applies_to_object_type_ids: ["agent"],
  },
];

const mockThreats: Threat[] = [
  {
    threat_id: "t1",
    title: "T1",
    description: "",
    cases: [
      {
        case_id: "c1",
        target: { kind: "node", object_type_ids: ["agent"] },
        applicability: {
          all_of: [{ eq: { key: "test_enum", value: "A" } }],
        },
        required_controls: [],
      },
    ],
    source_model: "test",
  },
  {
    threat_id: "t2",
    title: "T2",
    description: "",
    cases: [
      {
        case_id: "c2",
        target: { kind: "node", object_type_ids: ["agent"] },
        applicability: {
          all_of: [{ eq: { key: "test_enum", value: "B" } }],
        },
        required_controls: [],
      },
    ],
    source_model: "test",
  },
];

describe("computeDeltas", () => {
  const baseState: GraphState = {
    nodes: [{ node_id: "n1", object_type_id: "agent", name: "Agent" }],
    edges: [],
    node_predicate_values: [],
    edge_predicate_values: [],
  };

  it("emits AlternativeImpact for each enum value with threats added/removed", () => {
    const impacts = computeDeltas({
      state: baseState,
      threats: mockThreats,
      predicates: mockPredicates,
      controls: [],
      targetId: "n1",
      targetType: "node",
      definitions: [mockPredicates[0]],
    });

    const aImpact = impacts.find((i) => i.predicateKey === "test_enum" && i.alternativeValue === "A");
    expect(aImpact?.threatsAdded.map((t) => t.id)).toEqual(["t1"]);
    expect(aImpact?.threatsRemoved).toEqual([]);
    expect(aImpact?.controlsAdded).toEqual([]);
    expect(aImpact?.controlsRemoved).toEqual([]);
  });

  it("emits removed threats when current value triggers a threat", () => {
    const stateWithA: GraphState = {
      ...baseState,
      node_predicate_values: [
        { node_id: "n1", predicate_key: "test_enum", predicate_value: "A", updated_at: "" },
      ],
    };

    const impacts = computeDeltas({
      state: stateWithA,
      threats: mockThreats,
      predicates: mockPredicates,
      controls: [],
      targetId: "n1",
      targetType: "node",
      definitions: [mockPredicates[0]],
    });

    const cImpact = impacts.find((i) => i.alternativeValue === "C");
    expect(cImpact?.threatsRemoved.map((t) => t.id)).toEqual(["t1"]);
    expect(cImpact?.threatsAdded).toEqual([]);
  });
});

describe("computeDeltasAsync", () => {
  const baseState: GraphState = {
    nodes: [{ node_id: "n1", object_type_id: "agent", name: "Agent" }],
    edges: [],
    node_predicate_values: [],
    edge_predicate_values: [],
  };

  it("produces same AlternativeImpact list as sync version", async () => {
    const controller = new AbortController();
    const impacts = await computeDeltasAsync(
      {
        state: baseState,
        threats: mockThreats,
        predicates: mockPredicates,
        controls: [],
        targetId: "n1",
        targetType: "node",
        definitions: mockPredicates,
      },
      { signal: controller.signal }
    );
    const aImpact = impacts.find((i: AlternativeImpact) => i.predicateKey === "test_enum" && i.alternativeValue === "A");
    expect(aImpact?.threatsAdded.map((t: { id: string }) => t.id)).toEqual(["t1"]);
  });

  it("calls onProgress with a progressively-growing list", async () => {
    const snapshots: AlternativeImpact[][] = [];
    const controller = new AbortController();

    await computeDeltasAsync(
      {
        state: baseState,
        threats: mockThreats,
        predicates: mockPredicates,
        controls: [],
        targetId: "n1",
        targetType: "node",
        definitions: mockPredicates,
      },
      {
        signal: controller.signal,
        onProgress: (partial: AlternativeImpact[]) => snapshots.push(partial),
      }
    );

    expect(snapshots).toHaveLength(5);
    expect(snapshots[0]).toHaveLength(1);
    expect(snapshots[4]).toHaveLength(5);
  });

  it("stops mid-flight when aborted", async () => {
    const controller = new AbortController();
    const snapshots: AlternativeImpact[][] = [];

    await computeDeltasAsync(
      {
        state: baseState,
        threats: mockThreats,
        predicates: mockPredicates,
        controls: [],
        targetId: "n1",
        targetType: "node",
        definitions: mockPredicates,
      },
      {
        signal: controller.signal,
        onProgress: (partial: AlternativeImpact[]) => {
          snapshots.push(partial);
          if (snapshots.length === 2) controller.abort();
        },
      }
    );

    expect(snapshots.length).toBeLessThanOrEqual(3);
  });
});
