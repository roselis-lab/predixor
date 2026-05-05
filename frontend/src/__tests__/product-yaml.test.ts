import { describe, it, expect } from "vitest";
import {
  validateProductYaml,
  importToGraphState,
  exportToYaml,
  parseYaml,
} from "../lib/product-yaml";
import type {
  ProductYamlFile,
  PredicateDefinition,
  GraphState,
} from "../lib/types";

const booleanPred: PredicateDefinition = {
  key: "accepts_input",
  type: "boolean",
  scope: "node",
  applies_to_object_type_ids: ["agent"],
};
const enumPred: PredicateDefinition = {
  key: "deployment",
  type: "enum",
  allowed_values: ["CLOUD", "ON_PREM"],
  scope: "node",
  applies_to_object_type_ids: ["agent"],
};
const edgePred: PredicateDefinition = {
  key: "is_encrypted",
  type: "boolean",
  scope: "edge",
  applies_to_edges_from_object_type_ids: ["agent"],
  applies_to_edges_to_object_type_ids: ["agent"],
};

const baseFile: ProductYamlFile = {
  product: { name: "test" },
  nodes: [{ id: "n1", type: "agent", name: "Agent" }],
  edges: [],
};

describe("validateProductYaml with unknown value", () => {
  it("does not error when boolean predicate is set to 'unknown'", () => {
    const file: ProductYamlFile = {
      ...baseFile,
      nodes: [{ ...baseFile.nodes[0], predicates: { accepts_input: "unknown" } }],
    };
    const errors = validateProductYaml(file, [booleanPred], ["agent"]);
    expect(errors).toHaveLength(0);
  });

  it("does not error when enum predicate is set to 'unknown'", () => {
    const file: ProductYamlFile = {
      ...baseFile,
      nodes: [{ ...baseFile.nodes[0], predicates: { deployment: "unknown" } }],
    };
    const errors = validateProductYaml(file, [enumPred], ["agent"]);
    expect(errors).toHaveLength(0);
  });
});

describe("importToGraphState with unknown value", () => {
  it("skips predicates set to 'unknown'", () => {
    const file: ProductYamlFile = {
      ...baseFile,
      nodes: [{ ...baseFile.nodes[0], predicates: { accepts_input: "unknown", deployment: "CLOUD" } }],
    };
    const state = importToGraphState(file);
    const pvs = state.node_predicate_values.filter(pv => pv.node_id === "n1");
    expect(pvs).toHaveLength(1);
    expect(pvs[0].predicate_key).toBe("deployment");
    expect(pvs[0].predicate_value).toBe("CLOUD");
  });
});

describe("validateProductYaml edge predicate with unknown value", () => {
  it("does not error when an edge predicate is set to 'unknown'", () => {
    const file: ProductYamlFile = {
      product: { name: "test" },
      nodes: [
        { id: "n1", type: "agent", name: "Agent A" },
        { id: "n2", type: "agent", name: "Agent B" },
      ],
      edges: [{ from: "n1", to: "n2", predicates: { is_encrypted: "unknown" } }],
    };
    const errors = validateProductYaml(file, [edgePred], ["agent"]);
    expect(errors).toHaveLength(0);
  });
});

describe("importToGraphState edge predicate with unknown value", () => {
  it("skips edge predicates set to 'unknown' and keeps valid ones", () => {
    const file: ProductYamlFile = {
      product: { name: "test" },
      nodes: [
        { id: "n1", type: "agent", name: "Agent A" },
        { id: "n2", type: "agent", name: "Agent B" },
      ],
      edges: [{ from: "n1", to: "n2", predicates: { is_encrypted: "unknown", transport: "TLS" } }],
    };
    const state = importToGraphState(file);
    expect(state.edge_predicate_values).toHaveLength(1);
    expect(state.edge_predicate_values[0].predicate_key).toBe("transport");
    expect(state.edge_predicate_values[0].predicate_value).toBe("TLS");
  });
});

describe("Node and edge comment round-trip", () => {
  it("round-trips node and edge comment through exportToYaml + importToGraphState", () => {
    const state: GraphState = {
      nodes: [
        { node_id: "n1", object_type_id: "agent", name: "Agent A", comment: "n-c" },
        { node_id: "n2", object_type_id: "agent", name: "Agent B" },
      ],
      edges: [
        {
          edge_id: "e1",
          from_node_id: "n1",
          to_node_id: "n2",
          comment: "e-c",
        },
      ],
      node_predicate_values: [],
      edge_predicate_values: [],
    };
    const yaml = exportToYaml(state, { name: "test" });
    const parsed = parseYaml(yaml);
    expect(parsed.errors).toEqual([]);
    const imported = importToGraphState(parsed.data!);
    expect(imported.nodes[0].comment).toBe("n-c");
    expect(imported.nodes[1].comment).toBeUndefined();
    expect(imported.edges[0].comment).toBe("e-c");
  });

  it("omits comment from YAML when undefined and imports as undefined", () => {
    const state: GraphState = {
      nodes: [
        { node_id: "n1", object_type_id: "agent", name: "Agent A" },
        { node_id: "n2", object_type_id: "agent", name: "Agent B" },
      ],
      edges: [
        { edge_id: "e1", from_node_id: "n1", to_node_id: "n2" },
      ],
      node_predicate_values: [],
      edge_predicate_values: [],
    };
    const yaml = exportToYaml(state, { name: "test" });
    expect(yaml).not.toContain("comment:");
    const parsed = parseYaml(yaml);
    const imported = importToGraphState(parsed.data!);
    expect(imported.nodes[0].comment).toBeUndefined();
    expect(imported.edges[0].comment).toBeUndefined();
  });
});
