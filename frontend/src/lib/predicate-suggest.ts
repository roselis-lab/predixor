import {
  buildPredicateValuesForTarget,
  evaluateApplicabilityCondition,
} from "./analysis";
import type { GraphState, Threat, PredicateDefinition } from "./types";

export interface SuggestParams {
  state: GraphState;
  threats: Threat[];
  predicates: PredicateDefinition[];
  threatId: string;
  caseId: string;
  targetKind: "node" | "edge";
  targetId: string;
  /** Predicate key as stored in the trace (no scope prefix). */
  predicateKey: string;
}

function* candidates(predicate: PredicateDefinition): Iterable<boolean | string> {
  if (predicate.type === "boolean") {
    yield true;
    yield false;
  } else if (predicate.type === "enum" && predicate.allowed_values) {
    yield* predicate.allowed_values;
  }
}

/**
 * Suggest a value for `predicateKey` that, if applied to the target, would
 * make the (threatId, caseId) pair stop matching this target. Returns the
 * first candidate that drops the match, or null if none works.
 *
 * Uses an O(applicability-conditions) targeted check: builds the
 * predicate-values map for the target once, overrides the bare-key slot
 * (evaluatePredicateRef strips scope prefixes before reading, so the override
 * goes where evaluation actually looks), re-evaluates only this case's
 * applicability. ~1000× faster than running a full analyzeGraphState per
 * candidate, and correct for both node- and edge-target cases.
 */
export function suggestValueToDropThreat(params: SuggestParams): boolean | string | null {
  const { state, threats, predicates, threatId, caseId, targetKind, targetId, predicateKey } = params;

  const threat = threats.find((t) => t.threat_id === threatId);
  const tcase = threat?.cases.find((c) => c.case_id === caseId);
  if (!tcase) return null;

  const predicate = predicates.find((p) => p.key === predicateKey);
  if (!predicate) return null;

  const predicateValues = buildPredicateValuesForTarget(state, targetKind, targetId);

  // Sanity check: should be currently matching given the trace pipeline only
  // emits entries for actually-applicable cases, but cheap insurance.
  const [currentlyMatches] = evaluateApplicabilityCondition(tcase.applicability, predicateValues);
  if (!currentlyMatches) return null;

  const original = predicateValues[predicateKey];
  for (const candidate of candidates(predicate)) {
    predicateValues[predicateKey] = candidate;
    const [stillMatches] = evaluateApplicabilityCondition(tcase.applicability, predicateValues);
    if (!stillMatches) {
      predicateValues[predicateKey] = original;
      return candidate;
    }
  }
  predicateValues[predicateKey] = original;
  return null;
}
