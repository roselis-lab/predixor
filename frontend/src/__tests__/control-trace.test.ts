import { describe, it, expect } from "vitest";
import { traceControl } from "../lib/control-trace";
import type { ApplicableThreat, Threat } from "../lib/types";

const threats: Threat[] = [
  {
    threat_id: "t1",
    title: "Sandbox Escape",
    description: "",
    cases: [
      {
        case_id: "c1",
        target: { kind: "node", object_type_ids: ["agent"] },
        applicability: { all_of: [{ eq: { key: "agent_runs_in_sandbox", value: "false" } }] },
        required_controls: [{ control_id: "ctrl-sandbox", rationale: "" }],
      },
    ],
    source_model: "test",
  },
];

describe("traceControl", () => {
  it("returns one entry per applicable threat that requires the control", () => {
    const applicable: ApplicableThreat[] = [
      {
        threat_id: "t1",
        case_id: "c1",
        target_kind: "node",
        target_id: "n1",
        matched: true,
        required_controls: ["ctrl-sandbox"],
        matched_conditions: [
          {
            predicate_key: "agent_runs_in_sandbox",
            description: "agent runs in sandbox",
            node_id: "n1",
            node_name: "Copilot Agent",
            value: false,
          },
        ],
        risk_level: "high",
      },
    ];

    const trace = traceControl({
      controlId: "ctrl-sandbox",
      applicableThreats: applicable,
      threats,
    });

    expect(trace).toHaveLength(1);
    expect(trace[0].nodeId).toBe("n1");
    expect(trace[0].nodeName).toBe("Copilot Agent");
    expect(trace[0].predicateKey).toBe("agent_runs_in_sandbox");
    expect(trace[0].currentValue).toBe(false);
    expect(trace[0].threatId).toBe("t1");
    expect(trace[0].threatTitle).toBe("Sandbox Escape");
  });

  it("returns empty array if no applicable threat requires the control", () => {
    const trace = traceControl({
      controlId: "ctrl-other",
      applicableThreats: [],
      threats,
    });
    expect(trace).toEqual([]);
  });

  it("emits one entry per (threat × predicate condition) pair", () => {
    const applicable: ApplicableThreat[] = [
      {
        threat_id: "t1",
        case_id: "c1",
        target_kind: "node",
        target_id: "n1",
        matched: true,
        required_controls: ["ctrl-sandbox"],
        matched_conditions: [
          { predicate_key: "p1", description: "", node_id: "n1", node_name: "N", value: true },
          { predicate_key: "p2", description: "", node_id: "n1", node_name: "N", value: "x" },
        ],
        risk_level: "high",
      },
    ];

    const trace = traceControl({ controlId: "ctrl-sandbox", applicableThreats: applicable, threats });
    expect(trace).toHaveLength(2);
    expect(trace.map((t) => t.predicateKey)).toEqual(["p1", "p2"]);
  });
});
