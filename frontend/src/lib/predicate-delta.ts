// predixor/src/lib/predicate-delta.ts
import { useState, useEffect, useRef } from "react";
import { useGraphStore } from "./store";
import { analyzeGraphState } from "./analysis";
import type { AnalysisResult } from "./analysis";
import type {
  GraphState,
  Threat,
  PredicateDefinition,
  Control,
  RiskLevel,
} from "./types";

export interface ComputeDeltasParams {
  state: GraphState;
  threats: Threat[];
  predicates: PredicateDefinition[];
  controls: Control[];
  targetId: string;
  targetType: "node" | "edge";
  definitions: PredicateDefinition[];
}

export interface ThreatRef {
  id: string;
  title: string;
  risk: RiskLevel;
}

export interface ControlRef {
  id: string;
  title: string;
}

export interface AlternativeImpact {
  predicateKey: string;
  alternativeValue: boolean | string;
  threatsAdded: ThreatRef[];
  threatsRemoved: ThreatRef[];
  controlsAdded: ControlRef[];
  controlsRemoved: ControlRef[];
}

interface DeltaPlan {
  key: string;
  predicateKey: string;
  value: boolean | string;
}

function cloneStateWithPredicate(
  state: GraphState,
  targetId: string,
  targetType: "node" | "edge",
  key: string,
  value: boolean | string
): GraphState {
  if (targetType === "node") {
    const filtered = state.node_predicate_values.filter(
      (v) => !(v.node_id === targetId && v.predicate_key === key)
    );
    return {
      ...state,
      node_predicate_values: [
        ...filtered,
        { node_id: targetId, predicate_key: key, predicate_value: value, updated_at: "" },
      ],
    };
  } else {
    const filtered = state.edge_predicate_values.filter(
      (v) => !(v.edge_id === targetId && v.predicate_key === key)
    );
    return {
      ...state,
      edge_predicate_values: [
        ...filtered,
        { edge_id: targetId, predicate_key: key, predicate_value: value, updated_at: "" },
      ],
    };
  }
}

function* enumeratePlans(definitions: PredicateDefinition[]): Iterable<DeltaPlan> {
  for (const def of definitions) {
    if (def.type === "boolean") {
      for (const boolVal of [true, false] as const) {
        yield { key: `${def.key}:${boolVal}`, predicateKey: def.key, value: boolVal };
      }
    } else if (def.type === "enum" && def.allowed_values) {
      for (const val of def.allowed_values) {
        yield { key: `${def.key}:${val}`, predicateKey: def.key, value: val };
      }
    }
  }
}

function indexThreatsByKey(threats: Threat[]): Map<string, Threat> {
  const m = new Map<string, Threat>();
  for (const t of threats) m.set(t.threat_id, t);
  return m;
}

function projectAnalysisToRefs(
  result: AnalysisResult,
  threatIndex: Map<string, Threat>,
  controlIndex: Map<string, Control>
): { threats: Map<string, ThreatRef>; controls: Map<string, ControlRef> } {
  const threats = new Map<string, ThreatRef>();
  const controls = new Map<string, ControlRef>();
  for (const at of result.applicable_threats) {
    const t = threatIndex.get(at.threat_id);
    if (t) {
      threats.set(at.threat_id, {
        id: at.threat_id,
        title: t.title,
        risk: at.risk_level,
      });
    }
    for (const cid of at.required_controls) {
      if (controls.has(cid)) continue;
      const c = controlIndex.get(cid);
      controls.set(cid, { id: cid, title: c?.title ?? cid });
    }
  }
  return { threats, controls };
}

function diffRefs<T extends { id: string }>(
  current: Map<string, T>,
  alternative: Map<string, T>
): { added: T[]; removed: T[] } {
  const added: T[] = [];
  const removed: T[] = [];
  for (const [id, ref] of alternative) {
    if (!current.has(id)) added.push(ref);
  }
  for (const [id, ref] of current) {
    if (!alternative.has(id)) removed.push(ref);
  }
  return { added, removed };
}

export function computeDeltas(params: ComputeDeltasParams): AlternativeImpact[] {
  const { state, threats, predicates, controls, targetId, targetType, definitions } = params;

  const threatIndex = indexThreatsByKey(threats);
  const controlIndex = new Map(controls.map((c) => [c.control_id, c]));

  const currentResult = analyzeGraphState(state, threats, predicates);
  const currentRefs = projectAnalysisToRefs(currentResult, threatIndex, controlIndex);

  const out: AlternativeImpact[] = [];
  for (const plan of enumeratePlans(definitions)) {
    const cloned = cloneStateWithPredicate(state, targetId, targetType, plan.predicateKey, plan.value);
    const altResult = analyzeGraphState(cloned, threats, predicates);
    const altRefs = projectAnalysisToRefs(altResult, threatIndex, controlIndex);

    const threatDiff = diffRefs(currentRefs.threats, altRefs.threats);
    const controlDiff = diffRefs(currentRefs.controls, altRefs.controls);

    out.push({
      predicateKey: plan.predicateKey,
      alternativeValue: plan.value,
      threatsAdded: threatDiff.added,
      threatsRemoved: threatDiff.removed,
      controlsAdded: controlDiff.added,
      controlsRemoved: controlDiff.removed,
    });
  }
  return out;
}

// setTimeout(0) yields back to the event loop with ~4ms slack so the browser
// can paint and dispatch input events between iterations. requestIdleCallback
// would starve under continuous user activity; setTimeout(0) keeps progress
// steady while staying responsive.
function yieldToMain(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

export interface ComputeDeltasAsyncOptions {
  signal: AbortSignal;
  onProgress?: (impacts: AlternativeImpact[]) => void;
}

export async function computeDeltasAsync(
  params: ComputeDeltasParams,
  options: ComputeDeltasAsyncOptions
): Promise<AlternativeImpact[]> {
  const { state, threats, predicates, controls, targetId, targetType, definitions } = params;
  const { signal, onProgress } = options;
  const out: AlternativeImpact[] = [];

  const threatIndex = indexThreatsByKey(threats);
  const controlIndex = new Map(controls.map((c) => [c.control_id, c]));

  if (signal.aborted) return out;
  await yieldToMain();
  if (signal.aborted) return out;

  const currentResult = analyzeGraphState(state, threats, predicates);
  const currentRefs = projectAnalysisToRefs(currentResult, threatIndex, controlIndex);

  for (const plan of enumeratePlans(definitions)) {
    if (signal.aborted) return out;
    await yieldToMain();
    if (signal.aborted) return out;

    const cloned = cloneStateWithPredicate(state, targetId, targetType, plan.predicateKey, plan.value);
    const altResult = analyzeGraphState(cloned, threats, predicates);
    const altRefs = projectAnalysisToRefs(altResult, threatIndex, controlIndex);

    const threatDiff = diffRefs(currentRefs.threats, altRefs.threats);
    const controlDiff = diffRefs(currentRefs.controls, altRefs.controls);

    out.push({
      predicateKey: plan.predicateKey,
      alternativeValue: plan.value,
      threatsAdded: threatDiff.added,
      threatsRemoved: threatDiff.removed,
      controlsAdded: controlDiff.added,
      controlsRemoved: controlDiff.removed,
    });
    onProgress?.([...out]);
  }

  return out;
}

export function usePredicateDeltas(
  targetId: string,
  targetType: "node" | "edge",
  definitions: PredicateDefinition[]
): AlternativeImpact[] | null {
  const { draft, threats, predicates, controls } = useGraphStore();
  const [impacts, setImpacts] = useState<AlternativeImpact[] | null>(null);
  const targetKey = `${targetType}::${targetId}`;
  const lastTargetKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (lastTargetKeyRef.current !== targetKey) {
      // Selection changed: stale data belongs to a different target — drop it.
      setImpacts(null);
      lastTargetKeyRef.current = targetKey;
    }

    if (threats.length === 0 || draft.nodes.length === 0 || definitions.length === 0) {
      setImpacts(null);
      return;
    }

    const controller = new AbortController();

    computeDeltasAsync(
      { state: draft, threats, predicates, controls, targetId, targetType, definitions },
      { signal: controller.signal }
    )
      .then((final) => {
        if (!controller.signal.aborted) setImpacts(final);
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          console.error("computeDeltasAsync failed:", err);
        }
      });

    return () => controller.abort();
  }, [draft, threats, predicates, controls, targetId, targetType, targetKey, definitions]);

  return impacts;
}
