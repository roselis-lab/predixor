// Utility for checking applicable_when conditions on predicates

interface ApplicableWhen {
  field: string;
  equals?: string;
  not_equals?: string;
}

/**
 * Check if a predicate's applicable_when condition is met.
 * Returns true if:
 * - predicate has no applicable_when (always applicable)
 * - the condition is satisfied by current values
 */
export function isPredicateApplicable(
  predicate: { applicable_when?: ApplicableWhen | null },
  currentValues: Record<string, boolean | string | undefined>
): boolean {
  const condition = predicate.applicable_when;
  if (!condition) return true;

  const actual = currentValues[condition.field];

  if (condition.equals !== undefined) {
    return actual === condition.equals;
  }
  if (condition.not_equals !== undefined) {
    return actual !== condition.not_equals;
  }
  return true;
}
