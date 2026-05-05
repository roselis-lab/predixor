import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ChevronDown,
  ChevronRight,
  AlertTriangle,
  CheckCircle,
  XCircle,
  Circle,
  Target,
} from "lucide-react";
import type { ThreatAssessmentEnhanced } from "../lib/api-client";
import type { ResolvedPredicate } from "../lib/types";

interface ControlClickInfo {
  control_id: string;
  title: string;
  description?: string;
  control_type: string;
  requirement_level: string;
  target_kind: string;
  target_id: string | null;
  target_name?: string;
}

interface ThreatCardProps {
  threat: ThreatAssessmentEnhanced;
  controlImplementations: Record<string, string>;
  onControlClick?: (control: ControlClickInfo) => void;
  hiddenSections?: Set<string>;
  defaultExpanded?: boolean;
}

const riskConfig = {
  critical: {
    dot: "bg-red-600",
    labelKey: "productEditor.threatCard.critical",
    icon: "bg-red-600 text-white ring-1 ring-red-700/50 shadow-[0_0_0_3px_rgba(220,38,38,0.12)]",
    stripe: "bg-red-600",
    chip: "bg-red-50 text-red-700 border-red-200",
  },
  high: {
    dot: "bg-orange-500",
    labelKey: "productEditor.threatCard.high",
    icon: "bg-orange-500 text-white ring-1 ring-orange-600/40 shadow-[0_0_0_3px_rgba(249,115,22,0.12)]",
    stripe: "bg-orange-500",
    chip: "bg-orange-50 text-orange-700 border-orange-200",
  },
  medium: {
    dot: "bg-amber-400",
    labelKey: "productEditor.threatCard.medium",
    icon: "bg-amber-400 text-amber-950 ring-1 ring-amber-500/40",
    stripe: "bg-amber-400",
    chip: "bg-amber-50 text-amber-800 border-amber-200",
  },
  low: {
    dot: "bg-emerald-500",
    labelKey: "productEditor.threatCard.low",
    icon: "bg-emerald-500 text-white ring-1 ring-emerald-600/40",
    stripe: "bg-emerald-500",
    chip: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
};

export function ThreatCard({
  threat,
  controlImplementations,
  onControlClick,
  hiddenSections = new Set(),
  defaultExpanded = false,
}: ThreatCardProps) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(defaultExpanded);

  const risk = riskConfig[threat.risk_level as keyof typeof riskConfig] || riskConfig.medium;

  const allControls = threat.applicable_cases.flatMap((c) => c.required_controls || []);
  const uniqueControls = [...new Map(allControls.map((c) => [c.control_id, c])).values()];
  const implementedCount = uniqueControls.filter(
    (c) => controlImplementations[c.control_id] === "implemented"
  ).length;
  const coveragePercent = uniqueControls.length > 0
    ? Math.round((implementedCount / uniqueControls.length) * 100)
    : 0;

  const show = (section: string) => !hiddenSections.has(section);

  return (
    <div className="relative bg-white rounded-lg border border-navy-200 overflow-hidden hover:border-navy-300 transition-colors">
      {/* Severity stripe — left accent, makes the card itself classified */}
      <div className={`absolute left-0 top-0 bottom-0 w-1 ${risk.stripe}`} aria-hidden />

      {/* Header — compact, scannable */}
      <div
        className="flex items-center gap-3 pl-4 pr-3 py-2.5 cursor-pointer hover:bg-navy-50/40 transition-colors"
        onClick={() => setExpanded(!expanded)}
      >
        <div className={`w-9 h-9 rounded-md flex items-center justify-center flex-shrink-0 ${risk.icon}`}>
          <AlertTriangle className="w-[18px] h-[18px]" strokeWidth={2.25} />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-semibold text-navy-900 truncate">{threat.title}</span>
            <span className={`inline-flex items-center gap-1 px-1.5 py-px rounded border text-[9px] font-bold uppercase tracking-wider flex-shrink-0 ${risk.chip}`}>
              <span className={`w-1 h-1 rounded-full ${risk.dot}`} />
              {t(risk.labelKey)}
            </span>
            <span className={`text-[10px] font-mono tabular-nums flex-shrink-0 ${
              coveragePercent >= 80 ? "text-emerald-600" :
              coveragePercent >= 50 ? "text-amber-600" :
              "text-red-600"
            }`}>
              {coveragePercent}%
            </span>
          </div>
          <span className="text-[11px] text-navy-400 font-mono">{threat.threat_id} · {threat.applicable_cases.length} cases</span>
        </div>
        <div className="flex-shrink-0 text-navy-400">
          {expanded ? (
            <ChevronDown className="w-4 h-4" />
          ) : (
            <ChevronRight className="w-4 h-4" />
          )}
        </div>
      </div>

      {/* Expanded content */}
      {expanded && (
        <div className="border-t border-navy-100 px-3 py-3">
          {/* Description */}
          {show("description") && threat.description && (
            <section className="mb-4">
              <h2 className="text-[10px] font-bold text-navy-500 uppercase tracking-widest mb-1.5">
                {t("productEditor.threatCard.description")}
              </h2>
              <p className="text-xs text-navy-700 leading-relaxed">{threat.description}</p>
            </section>
          )}

          {/* Examples */}
          {show("examples") && threat.examples && threat.examples.length > 0 && (
            <section className="mb-4">
              <h2 className="text-[10px] font-bold text-navy-500 uppercase tracking-widest mb-1.5">
                {t("productEditor.threatCard.examplesLabel")}
              </h2>
              <div className="space-y-1">
                {threat.examples.map((ex, i) => {
                  const text = typeof ex === "string"
                    ? ex
                    : (ex as { scenario?: string }).scenario || JSON.stringify(ex);
                  return (
                    <div key={i} className="text-xs text-navy-700 border-l-2 border-amber-300 pl-2.5 py-0.5">
                      {text}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Consequences */}
          {show("consequences") && threat.consequences && (
            <section className="mb-4">
              <h2 className="text-[10px] font-bold text-navy-500 uppercase tracking-widest mb-1.5">
                {t("productEditor.threatCard.consequences")}
              </h2>
              <div className="text-xs text-navy-800 bg-amber-50/60 border border-amber-200/60 rounded-md px-3 py-2 leading-relaxed">
                {typeof threat.consequences === "string"
                  ? threat.consequences
                  : JSON.stringify(threat.consequences)}
              </div>
            </section>
          )}

          {/* Cases */}
          {show("cases") && (
            <section>
              <h2 className="text-[10px] font-bold text-navy-500 uppercase tracking-widest mb-2">
                {t("productEditor.threatCard.casesLabel")} ({threat.applicable_cases.length})
              </h2>
              <div className="space-y-2">
                {threat.applicable_cases.map((caseInfo) => {
                  const caseControls = caseInfo.required_controls || [];
                  const implemented = caseControls.filter(
                    (c) => controlImplementations[c.control_id] === "implemented"
                  ).length;

                  return (
                    <article
                      key={caseInfo.case_id}
                      className="border border-navy-200 rounded-md overflow-hidden"
                    >
                      {/* Case header */}
                      <div className="px-3 py-2 border-b border-navy-100">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <h3 className="text-xs font-bold text-navy-900 font-mono">
                              {caseInfo.case_id}
                            </h3>
                            {caseInfo.description && (
                              <span className="text-[11px] text-navy-500 truncate">
                                {caseInfo.description}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 flex-shrink-0">
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-mono font-semibold bg-navy-800 text-white">
                              {caseInfo.target_kind}
                            </span>
                            <span className="text-[10px] text-navy-400 font-mono">
                              {implemented}/{caseControls.length}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Target zone */}
                      <div className="px-3 py-2 bg-navy-50/50 border-b border-navy-100">
                        <div className="flex items-center gap-1 text-[10px] text-navy-500">
                          <Target className="w-3 h-3" />
                          {caseInfo.target_names.map((name, i) => (
                            <span key={i} className="px-1 py-px bg-white border border-navy-200 rounded font-mono text-navy-700">
                              {name}
                            </span>
                          ))}
                        </div>

                        {caseInfo.resolved_applicability && (
                          <div className="mt-1">
                            <ResolvedPredicates items={caseInfo.resolved_applicability.all_of} />
                            <ResolvedPredicates items={caseInfo.resolved_applicability.any_of} />
                          </div>
                        )}

                        {/* Matched conditions */}
                        {!hiddenSections.has("matchedConditions") && caseInfo.matched_conditions && caseInfo.matched_conditions.length > 0 && (
                          <div className="mt-1.5">
                            <ul className="space-y-0.5">
                              {caseInfo.matched_conditions.map((mc, idx) => {
                                const scopeBadge = mc.scope && mc.scope !== "self" ? (
                                  <span className="inline-block px-1 py-0 rounded bg-navy-100 text-navy-700 font-mono text-[9px] uppercase mr-1 align-middle">
                                    {mc.scope}
                                  </span>
                                ) : null;
                                return (
                                  <li key={idx} className="text-[10px] text-navy-600 flex items-start gap-1">
                                    <span className="text-emerald-500 mt-px">&#10003;</span>
                                    <span>
                                      {scopeBadge}
                                      {mc.description}
                                      <span className="text-navy-400 ml-1">
                                        ({mc.node_name || mc.node_id}: {String(mc.value)})
                                      </span>
                                    </span>
                                  </li>
                                );
                              })}
                            </ul>
                          </div>
                        )}
                      </div>

                      {/* Controls */}
                      {!hiddenSections.has("controls") && caseControls.length > 0 && (
                        <div className="px-3 py-2">
                          <h4 className="text-[10px] font-semibold text-navy-500 mb-1.5">
                            {t("productEditor.threatCard.controlsLabel")} ({caseControls.length})
                          </h4>
                          <div className="space-y-1">
                            {caseControls.map((ctrl) => {
                              const status = controlImplementations[ctrl.control_id] || "not_implemented";
                              let StatusIcon;
                              let statusClass;

                              if (status === "implemented") {
                                StatusIcon = CheckCircle;
                                statusClass = "text-emerald-600";
                              } else if (status === "neglected") {
                                StatusIcon = XCircle;
                                statusClass = "text-red-500";
                              } else {
                                StatusIcon = Circle;
                                statusClass = "text-slate-400";
                              }

                              return (
                                <button
                                  key={ctrl.control_id}
                                  onClick={() => onControlClick?.({
                                    control_id: ctrl.control_id,
                                    title: ctrl.title,
                                    description: ctrl.description,
                                    control_type: ctrl.control_type,
                                    requirement_level: ctrl.requirement_level,
                                    target_kind: caseInfo.target_kind,
                                    target_id: caseInfo.target_ids[0] || null,
                                    target_name: caseInfo.target_names[0],
                                  })}
                                  className="w-full group flex items-center gap-2 px-2 py-1.5 rounded-md border border-navy-200 hover:border-navy-300 hover:bg-navy-50/50 transition-all text-left"
                                >
                                  <StatusIcon className={`w-3.5 h-3.5 flex-shrink-0 ${statusClass}`} />
                                  <span className="text-xs font-medium text-navy-800 group-hover:text-navy-900 truncate">
                                    {ctrl.title}
                                  </span>
                                  <div className="flex items-center gap-1 flex-shrink-0 ml-auto">
                                    {ctrl.control_type && (
                                      <span className="text-[9px] px-1 py-px rounded bg-navy-100 text-navy-500">
                                        {ctrl.control_type.replace(/_/g, " ")}
                                      </span>
                                    )}
                                    {ctrl.requirement_level && (
                                      <span className={`text-[9px] px-1 py-px rounded font-semibold ${
                                        ctrl.requirement_level === "MANDATORY"
                                          ? "bg-slate-700 text-white"
                                          : "bg-navy-200 text-navy-600"
                                      }`}>
                                        {ctrl.requirement_level}
                                      </span>
                                    )}
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

function ResolvedPredicates({ items }: { items?: ResolvedPredicate[] }) {
  if (!items || items.length === 0) return null;

  return (
    <div className="space-y-0.5">
      {items.map((item, i) => {
        if (item.values && item.values.length > 0) {
          return (
            <div key={i} className="text-[10px]">
              <span className="font-semibold text-navy-700">{item.title} <span className="text-navy-400 font-normal">(любое)</span>:</span>
              <ul className="mt-0.5 space-y-0.5">
                {item.values.map((val, vi) => (
                  <li key={vi} className="text-navy-600">{val}</li>
                ))}
              </ul>
            </div>
          );
        }
        if (item.boolean_value !== undefined) {
          const isTrue = item.negated ? !item.boolean_value : item.boolean_value;
          return (
            <div key={i} className="text-[10px]">
              <span className="font-medium text-navy-700">{item.title}:</span>{" "}
              <span className={isTrue ? "text-green-600" : "text-red-500"}>
                {isTrue ? "✓" : "✗"}
              </span>
            </div>
          );
        }
        if (item.value) {
          return (
            <div key={i} className="text-[10px]">
              <span className="font-medium text-navy-700">{item.title}:</span>{" "}
              {item.negated && <span className="text-navy-400">не </span>}
              <span className="text-navy-600">{item.value}</span>
            </div>
          );
        }
        if (item.title && !item.value && !item.combinator && !item.raw && item.boolean_value === undefined) {
          return (
            <div key={i} className="text-[10px]">
              <span className="font-medium text-navy-700">{item.title}:</span>{" "}
              <span className="text-green-600">✓</span>
            </div>
          );
        }
        if (item.combinator && item.items) {
          return (
            <div key={i} className="pl-1.5 border-l border-navy-200">
              <ResolvedPredicates items={item.items} />
            </div>
          );
        }
        if (item.raw) {
          return (
            <code key={i} className="text-[10px] font-mono text-navy-600 bg-white border border-navy-200 px-1 py-0.5 rounded">
              {item.raw}
            </code>
          );
        }
        return null;
      })}
    </div>
  );
}
