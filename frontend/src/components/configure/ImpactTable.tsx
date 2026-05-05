import { Plus, Minus } from "lucide-react";
import type { PredicateDefinition } from "../../lib/types";
import type { AlternativeImpact, ThreatRef, ControlRef } from "../../lib/predicate-delta";

interface ImpactTableProps {
  predicate: PredicateDefinition;
  currentValue: boolean | string | undefined;
  impacts: AlternativeImpact[] | null;
  onPickValue: (value: boolean | string) => void;
  highlightValue?: boolean | string;
}

const RISK_COLOR: Record<string, string> = {
  critical: "text-purple-600",
  high: "text-red-600",
  medium: "text-amber-600",
  low: "text-blue-600",
};

function ThreatLine({ threat, prefix }: { threat: ThreatRef; prefix: "+" | "−" }) {
  const Icon = prefix === "+" ? Plus : Minus;
  return (
    <div className="flex items-center gap-1 text-xs">
      <Icon className={`w-3 h-3 shrink-0 ${prefix === "+" ? "text-red-500" : "text-emerald-500"}`} />
      <span className={`font-medium ${RISK_COLOR[threat.risk] ?? "text-navy-700"}`}>
        {threat.title}
      </span>
    </div>
  );
}

function ControlLine({ control, prefix }: { control: ControlRef; prefix: "+" | "−" }) {
  const Icon = prefix === "+" ? Plus : Minus;
  return (
    <div className="flex items-center gap-1 text-xs text-navy-700">
      <Icon className={`w-3 h-3 shrink-0 ${prefix === "+" ? "text-red-500" : "text-emerald-500"}`} />
      <span className="font-medium">{control.title}</span>
    </div>
  );
}

function isEmpty(impact: AlternativeImpact): boolean {
  return (
    impact.threatsAdded.length === 0 &&
    impact.threatsRemoved.length === 0 &&
    impact.controlsAdded.length === 0 &&
    impact.controlsRemoved.length === 0
  );
}

function formatValue(value: boolean | string, predicate: PredicateDefinition): string {
  if (typeof value === "boolean") return value ? "true" : "false";
  return predicate.value_descriptions?.[value] ?? value;
}

export function ImpactTable({
  predicate,
  currentValue,
  impacts,
  onPickValue,
  highlightValue,
}: ImpactTableProps) {
  if (impacts === null) return null;

  const rows = impacts.filter((i) => i.alternativeValue !== currentValue);
  if (rows.length === 0 || rows.every(isEmpty)) {
    return <div className="text-xs text-navy-400 italic px-2 py-2">Влияния нет</div>;
  }

  return (
    <table className="w-full text-xs border-collapse">
      <thead>
        <tr className="text-[10px] uppercase tracking-wider text-navy-400">
          <th className="text-left py-1 pr-2 font-semibold">Вариант</th>
          <th className="text-left py-1 pr-2 font-semibold">Угрозы</th>
          <th className="text-left py-1 font-semibold">Контроли</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((impact) => {
          if (isEmpty(impact)) return null;
          const isHighlighted = highlightValue !== undefined && impact.alternativeValue === highlightValue;
          return (
            <tr
              key={String(impact.alternativeValue)}
              className="border-t border-navy-100 align-top"
            >
              <td className="py-2 pr-2">
                <button
                  type="button"
                  onClick={() => onPickValue(impact.alternativeValue)}
                  className={`text-crimson-600 hover:underline font-medium${isHighlighted ? " ring-2 ring-crimson-500 rounded px-1" : ""}`}
                >
                  {formatValue(impact.alternativeValue, predicate)}
                </button>
              </td>
              <td className="py-2 pr-2 space-y-0.5">
                {impact.threatsAdded.map((r) => (
                  <ThreatLine key={`+${r.id}`} threat={r} prefix="+" />
                ))}
                {impact.threatsRemoved.map((r) => (
                  <ThreatLine key={`-${r.id}`} threat={r} prefix="−" />
                ))}
              </td>
              <td className="py-2 space-y-0.5">
                {impact.controlsAdded.map((r) => (
                  <ControlLine key={`+${r.id}`} control={r} prefix="+" />
                ))}
                {impact.controlsRemoved.map((r) => (
                  <ControlLine key={`-${r.id}`} control={r} prefix="−" />
                ))}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
