import { ArrowRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { TraceEntry } from "../../lib/control-trace";
import type { PredicateDefinition } from "../../lib/types";

interface ControlTraceProps {
  entries: TraceEntry[];
  /** Map keyed by `${nodeId}::${predicateKey}::${threatId}` → suggested value */
  suggestedValueByEntry: Record<string, boolean | string>;
  predicates: PredicateDefinition[];
  onPickValue: (entry: TraceEntry, suggested: boolean | string) => void;
}

function entryKey(e: TraceEntry): string {
  return `${e.nodeId}::${e.predicateKey}::${e.threatId}`;
}

function formatValue(
  v: boolean | string,
  predicate: PredicateDefinition | undefined,
  yesLabel: string,
  noLabel: string,
): string {
  if (typeof v === "boolean") return v ? yesLabel : noLabel;
  return predicate?.value_descriptions?.[v] ?? v;
}

export function ControlTrace({ entries, suggestedValueByEntry, predicates, onPickValue }: ControlTraceProps) {
  const { t } = useTranslation();
  const yesLabel = t("exportPage.report.yes");
  const noLabel = t("exportPage.report.no");
  const predicateMap = new Map(predicates.map((p) => [p.key, p]));

  if (entries.length === 0) {
    return (
      <div className="text-xs text-navy-400 italic">
        {t("productEditor.controls.trace.noApplicable")}
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      <div className="text-[10px] uppercase tracking-wider text-navy-400 font-semibold">
        {t("productEditor.controls.trace.requiredBecause")}
      </div>
      <ul className="space-y-2">
        {entries.map((e) => {
          const suggested = suggestedValueByEntry[entryKey(e)];
          const predicate = predicateMap.get(e.predicateKey);
          const predicateLabel = predicate?.title ?? e.predicateKey;
          const currentDisplay = formatValue(e.currentValue, predicate, yesLabel, noLabel);
          const suggestedDisplay =
            suggested !== undefined ? formatValue(suggested, predicate, yesLabel, noLabel) : null;

          return (
            <li
              key={entryKey(e)}
              className="text-xs text-navy-700 leading-relaxed border-l-2 border-navy-100 pl-3 py-0.5"
            >
              <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                <span className="font-semibold text-navy-800">{e.nodeName}</span>
                <span className="text-navy-300">·</span>
                <span className="text-navy-600">{predicateLabel}</span>
                <span className="text-navy-400">=</span>
                <span className="font-medium text-crimson-700 bg-crimson-50 px-1.5 py-0.5 rounded">
                  {currentDisplay}
                </span>
              </div>
              <div className="mt-0.5 text-navy-500 text-[11px]">
                {t("productEditor.controls.trace.triggers")}{" "}
                <span className="text-navy-700">{e.threatTitle}</span>
              </div>
              {suggestedDisplay !== null && (
                <button
                  type="button"
                  onClick={() => onPickValue(e, suggested!)}
                  className="mt-1 inline-flex items-center gap-1 text-[11px] text-emerald-700 hover:text-emerald-800 font-semibold"
                  title={typeof suggested === "string" ? suggested : undefined}
                >
                  {t("productEditor.controls.trace.changeTo")}{" "}
                  <span className="bg-emerald-50 px-1.5 py-0.5 rounded">{suggestedDisplay}</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
