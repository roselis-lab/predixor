import type { ApplicableThreat, Threat } from "./types";

export interface TraceEntry {
  nodeId: string;
  nodeName: string;
  predicateKey: string;
  currentValue: boolean | string;
  threatId: string;
  caseId: string;
  threatTitle: string;
  controlId: string;
  targetKind: "node" | "edge";
}

export interface TraceControlParams {
  controlId: string;
  applicableThreats: ApplicableThreat[];
  threats: Threat[];
}

export function traceControl(params: TraceControlParams): TraceEntry[] {
  const { controlId, applicableThreats, threats } = params;
  const threatById = new Map(threats.map((t) => [t.threat_id, t]));
  const out: TraceEntry[] = [];

  for (const at of applicableThreats) {
    if (!at.required_controls.includes(controlId)) continue;
    const threat = threatById.get(at.threat_id);
    const conditions = at.matched_conditions ?? [];
    for (const cond of conditions) {
      if (!cond.node_id) continue;
      out.push({
        nodeId: cond.node_id,
        nodeName: cond.node_name ?? cond.node_id,
        predicateKey: cond.predicate_key,
        currentValue: cond.value,
        threatId: at.threat_id,
        caseId: at.case_id,
        threatTitle: threat?.title ?? at.threat_id,
        controlId,
        targetKind: at.target_kind,
      });
    }
  }

  return out;
}
