// predixor/src/components/threat-library/ThreatDetail.tsx
import { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useGraphStore } from "../../lib/store";
import { threatLibraryApi } from "../../lib/api-client";
import { Edit2, Save, X, ExternalLink, AlertTriangle, ChevronDown, ChevronRight } from "lucide-react";
import { EmptyFieldWarning } from "./EmptyFieldWarning";
import { EditableField } from "./EditableField";
import { EditableList } from "./EditableList";
import type { Control, ResolvedPredicate } from "../../lib/types";

// Helper to render resolved predicates
function ResolvedPredicates({ items }: { items?: ResolvedPredicate[] }) {
  if (!items || items.length === 0) return null;

  return (
    <div className="space-y-1">
      {items.map((item, i) => {
        // Grouped values (any_of with same title) — vertical list
        if (item.values && item.values.length > 0) {
          return (
            <div key={i} className="text-xs">
              <span className="font-medium text-navy-700">{item.title} <span className="text-navy-400 font-normal">(любое)</span>:</span>
              <ul className="ml-0 mt-1 space-y-0.5">
                {item.values.map((val, vi) => (
                  <li key={vi} className="text-navy-600">{val}</li>
                ))}
              </ul>
            </div>
          );
        }
        // Boolean value — show with checkmark/cross (handle negation)
        if (item.boolean_value !== undefined) {
          const isTrue = item.negated ? !item.boolean_value : item.boolean_value;
          return (
            <div key={i} className="text-xs">
              <span className="font-medium text-navy-700">{item.title}:</span>{" "}
              <span className={isTrue ? "text-green-600" : "text-red-500"}>
                {isTrue ? "✓" : "✗"}
              </span>
            </div>
          );
        }
        // Single enum value (handle negation)
        if (item.value) {
          return (
            <div key={i} className="text-xs">
              <span className="font-medium text-navy-700">{item.title}:</span>{" "}
              {item.negated && <span className="text-navy-400">не </span>}
              <span className="text-navy-600">{item.value}</span>
            </div>
          );
        }
        // Boolean true (legacy format: title only, no value) — show checkmark
        if (item.title && !item.value && !item.combinator && !item.raw && item.boolean_value === undefined) {
          return (
            <div key={i} className="text-xs">
              <span className="font-medium text-navy-700">{item.title}:</span>{" "}
              <span className="text-green-600">✓</span>
            </div>
          );
        }
        // Nested combinator
        if (item.combinator && item.items) {
          return (
            <div key={i} className="pl-2 border-l-2 border-navy-200">
              <ResolvedPredicates items={item.items} />
            </div>
          );
        }
        // Raw fallback
        if (item.raw) {
          return (
            <code key={i} className="text-[11px] font-mono text-navy-600 bg-white border border-navy-200 px-1.5 py-0.5 rounded">
              {item.raw}
            </code>
          );
        }
        return null;
      })}
    </div>
  );
}

interface ControlCardProps {
  controlId: string;
  rationale?: string;
  controls: Control[];
  onNavigate: (id: string) => void;
}

function ControlCard({ controlId, rationale, controls, onNavigate }: ControlCardProps) {
  const { t } = useTranslation();
  const [showImpl, setShowImpl] = useState(false);
  const ctrl = controls.find((x) => x.control_id === controlId);

  if (!ctrl) return null;

  return (
    <div className="group relative border border-navy-200 rounded-lg overflow-hidden hover:border-navy-300 transition-all duration-200">
      <div className="relative p-3">
        {/* Header line: title + badges */}
        <div className="flex items-center gap-2 mb-1.5">
          <button
            onClick={() => onNavigate(controlId)}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-navy-900 hover:text-crimson-600 transition-colors"
          >
            {ctrl.title}
            <ExternalLink className="w-3 h-3 flex-shrink-0 text-navy-300" />
          </button>

          {/* Badges */}
          <div className="flex items-center gap-1.5 flex-shrink-0 ml-auto">
            {ctrl.control_type && (
              <span className="text-[10px] px-1.5 py-0.5 rounded font-medium bg-navy-200 text-navy-600">
                {ctrl.control_type.replace(/_/g, " ")}
              </span>
            )}
            {ctrl.requirement_level && (
              <span className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${
                ctrl.requirement_level === "MANDATORY"
                  ? "bg-crimson-600 text-white"
                  : "bg-navy-600 text-white"
              }`}>
                {ctrl.requirement_level}
              </span>
            )}
          </div>
        </div>

        {/* Description + Rationale */}
        {(ctrl.description || rationale) && (
          <p className="text-xs text-navy-600 leading-relaxed">
            {ctrl.description && <span>{ctrl.description}</span>}
            {ctrl.description && rationale && <span className="text-navy-400"> · </span>}
            {rationale && <span className="text-navy-500 italic">{rationale}</span>}
          </p>
        )}

        {/* Implementations */}
        {ctrl.implementations && ctrl.implementations.length > 0 && (
          <div className="mt-3 border-t border-navy-100 pt-3">
            <button
              onClick={() => setShowImpl(!showImpl)}
              className="flex items-center gap-1.5 w-full text-xs font-medium text-navy-600 hover:text-crimson-600 transition-colors"
            >
              {showImpl ? (
                <ChevronDown className="w-3 h-3 flex-shrink-0" />
              ) : (
                <ChevronRight className="w-3 h-3 flex-shrink-0" />
              )}
              <span>{t("threatLibrary.detail.implementations")} ({ctrl.implementations.length})</span>
            </button>

            {showImpl && (
              <div className="mt-2 space-y-1.5">
                {ctrl.implementations.map((impl, i) => (
                  <div
                    key={i}
                    className="border-l-2 border-navy-300 pl-2.5 py-1"
                  >
                    <p className="text-xs font-semibold text-navy-800">
                      {impl.name}
                    </p>
                    {impl.description && (
                      <p className="text-xs text-navy-500 mt-0.5 leading-relaxed">
                        {impl.description}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

interface ThreatDetailProps {
  threatId: string;
  onNavigateToControl: (id: string) => void;
  onNavigateToObject: (id: string) => void;
}

export function ThreatDetail({
  threatId,
  onNavigateToControl,
  onNavigateToObject,
}: ThreatDetailProps) {
  const { t } = useTranslation();
  const { threats, controls, loadThreatLibrary } = useGraphStore();
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const threat = threats.find((t) => t.threat_id === threatId);

  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editExamples, setEditExamples] = useState<string[]>([]);
  const [editConsequences, setEditConsequences] = useState("");

  useEffect(() => {
    if (threat) {
      setEditTitle(threat.title);
      setEditDescription(threat.description || "");
      setEditExamples(
        (threat.examples || []).map((e: Record<string, unknown>) =>
          typeof e === "string" ? e : JSON.stringify(e)
        )
      );
      setEditConsequences(threat.consequences || "");
    }
  }, [threat]);

  if (!threat) {
    return (
      <div className="flex items-center justify-center h-64 text-navy-400">
        {t("threatLibrary.objectNotFound")}: {threatId}
      </div>
    );
  }

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await threatLibraryApi.updateThreat(threatId, {
        title: editTitle,
        description: editDescription,
        examples: editExamples as unknown as Record<string, unknown>[],
        consequences: editConsequences || undefined,
      });
      await loadThreatLibrary();
      setIsEditing(false);
    } catch (error) {
      console.error("Failed to save threat:", error);
      alert("Failed to save threat. See console for details.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleCancel = () => {
    setEditTitle(threat.title);
    setEditDescription(threat.description || "");
    setEditExamples(
      (threat.examples || []).map((e: Record<string, unknown>) =>
        typeof e === "string" ? e : JSON.stringify(e)
      )
    );
    setEditConsequences(threat.consequences || "");
    setIsEditing(false);
  };

  return (
    <div className="max-w-4xl">
      {/* Header */}
      <div className="flex items-start gap-4 mb-8 pb-6 border-b border-navy-200">
        <div className="flex items-center gap-3 flex-1">
          <div className="w-11 h-11 rounded-lg bg-crimson-600 flex items-center justify-center text-white shadow-sm flex-shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div className="flex-1 min-w-0">
            {isEditing ? (
              <input
                type="text"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="text-xl font-bold text-navy-900 bg-white px-2 py-1 rounded-lg border border-navy-200 focus:outline-none focus:ring-2 focus:ring-crimson-500 w-full"
              />
            ) : (
              <div>
                <h1 className="text-xl font-bold text-navy-900">{threat.title}</h1>
                <p className="text-xs text-navy-400 font-mono mt-1">
                  {threat.threat_id} · {threat.cases.length} cases
                </p>
              </div>
            )}
          </div>
        </div>

        <div className="flex gap-2 flex-shrink-0">
          {isEditing ? (
            <>
              <button
                onClick={handleSave}
                disabled={isSaving}
                className="flex items-center gap-1 px-3 py-1.5 bg-crimson-600 text-white text-sm rounded-lg hover:bg-crimson-700 disabled:opacity-50 transition-all"
              >
                <Save className="w-4 h-4" />
                {isSaving ? t("common.saving") : t("common.save")}
              </button>
              <button
                onClick={handleCancel}
                disabled={isSaving}
                className="flex items-center gap-1 px-3 py-1.5 bg-navy-200 text-navy-700 text-sm rounded-lg hover:bg-navy-300"
              >
                <X className="w-4 h-4" />
                {t("common.cancel")}
              </button>
            </>
          ) : (
            <button
              onClick={() => setIsEditing(true)}
              className="flex items-center gap-1.5 px-2.5 py-1.5 bg-navy-100 text-navy-600 rounded-lg text-xs font-medium hover:bg-navy-200 transition-colors"
            >
              <Edit2 className="w-3.5 h-3.5" />
              {t("common.edit")}
            </button>
          )}
        </div>
      </div>

      {/* Description */}
      <section className="mb-8">
        <h2 className="text-[11px] font-bold text-navy-800 uppercase tracking-widest mb-3">
          {t("threatLibrary.detail.description")}
        </h2>
        {isEditing ? (
          <textarea
            value={editDescription}
            onChange={(e) => setEditDescription(e.target.value)}
            rows={3}
            className="w-full border border-navy-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-crimson-500 resize-none"
          />
        ) : threat.description ? (
          <p className="text-sm text-navy-700 leading-relaxed">
            {threat.description}
          </p>
        ) : (
          <EmptyFieldWarning label={t("threatLibrary.detail.description")} />
        )}
      </section>

      {/* Examples */}
      {(isEditing || (threat.examples && threat.examples.length > 0)) && (
        <section className="mb-8">
          <h2 className="text-[11px] font-bold text-navy-800 uppercase tracking-widest mb-3">
            {t("threatLibrary.detail.examples")}
          </h2>
          <EditableList
            items={isEditing ? editExamples : (threat.examples || []).map((e: Record<string, unknown>) => typeof e === "string" ? e : JSON.stringify(e))}
            onChange={setEditExamples}
            editing={isEditing}
            renderItem={(item) => (
              <div className="text-sm text-navy-700 border-l-2 border-amber-400 pl-3 py-1">
                {String(item)}
              </div>
            )}
            renderEditItem={(item, idx, onChange) => (
              <input
                type="text"
                value={String(item)}
                onChange={(e) => {
                  const updated = [...editExamples];
                  updated[idx] = e.target.value;
                  onChange(updated);
                }}
                className="w-full border border-navy-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-crimson-500"
                placeholder={t("threatLibrary.detail.addExample")}
              />
            )}
            addLabel={t("threatLibrary.detail.addExample")}
            createEmptyItem={() => ""}
          />
        </section>
      )}

      {/* Consequences */}
      {(isEditing || threat.consequences) && (
        <section className="mb-8">
          <h2 className="text-[11px] font-bold text-navy-800 uppercase tracking-widest mb-3">
            {t("threatLibrary.detail.consequences")}
          </h2>
          <div className={!isEditing ? "text-sm text-crimson-800 bg-crimson-50 border border-crimson-200 rounded-lg px-4 py-3 leading-relaxed" : ""}>
            <EditableField
              value={isEditing ? editConsequences : (threat.consequences || "")}
              onChange={setEditConsequences}
              editing={isEditing}
              multiline
              label={t("threatLibrary.detail.consequences")}
            />
          </div>
        </section>
      )}

      {/* Cases */}
      <section className="mb-6">
        <h2 className="text-[11px] font-bold text-navy-800 uppercase tracking-widest mb-3">
          {t("threatLibrary.detail.cases")} ({threat.cases.length})
        </h2>

        <div className="space-y-4">
          {threat.cases.map((c) => {
            // Use resolved_applicability if available, otherwise show raw predicates as fallback
            const resolved = c.resolved_applicability;
            const raw = c.applicability;

            return (
              <article
                key={c.case_id}
                className="border border-navy-200 rounded-lg overflow-hidden bg-white"
              >
                {/* Case header — lightest */}
                <div className="px-4 py-3 border-b border-navy-200">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      <h3 className="text-sm font-bold text-navy-900">
                        {c.title || c.case_id}
                      </h3>
                      {c.description && (
                        <p className="text-xs text-navy-600 mt-1 leading-relaxed">
                          {c.description}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-navy-800 text-white">
                        {c.target.kind}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Target + Applicability zone — subtle tint, now safe on white panel */}
                <div className="px-4 py-3 bg-navy-50 border-b border-navy-100">
                  {/* Target types — compact inline */}
                  {c.target.kind === "node" && "object_type_ids" in c.target && c.target.object_type_ids && (
                    <div className="flex items-center gap-1.5 mb-2 text-[10px] text-navy-500">
                      <span>На:</span>
                      {c.target.object_type_ids.map((t, i) => (
                        <span key={i} className="px-1.5 py-0.5 bg-white border border-navy-200 rounded font-mono text-navy-700">
                          {t}
                        </span>
                      ))}
                    </div>
                  )}
                  {c.target.kind === "edge" && "from_object_type_ids" in c.target && (
                    <div className="flex items-center gap-1 text-[10px] text-navy-500 mb-2 flex-wrap">
                      <span>На flow:</span>
                      {c.target.from_object_type_ids?.map((t, i) => (
                        <span key={i} className="px-1.5 py-0.5 bg-white border border-navy-200 rounded font-mono text-navy-700">
                          {t}
                        </span>
                      ))}
                      <span className="text-navy-400">→</span>
                      {c.target.to_object_type_ids?.map((t, i) => (
                        <span key={i} className="px-1.5 py-0.5 bg-white border border-navy-200 rounded font-mono text-navy-700">
                          {t}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Applicability */}
                  {resolved && (resolved.all_of || resolved.any_of) && (
                    <div className="text-[11px] font-semibold text-navy-500 uppercase tracking-wide mb-1.5">
                      Применимо, если:
                    </div>
                  )}
                  {resolved && (
                    <>
                      <ResolvedPredicates items={resolved.all_of} />
                      <ResolvedPredicates items={resolved.any_of} />
                    </>
                  )}
                  {!resolved && raw && (
                    <div className="flex flex-wrap gap-1">
                      {raw.all_of?.map((ref, i) => (
                        <code
                          key={i}
                          className="text-[11px] font-mono text-navy-600 bg-white border border-navy-200 px-1.5 py-0.5 rounded"
                        >
                          {typeof ref === "string" ? ref : JSON.stringify(ref)}
                        </code>
                      ))}
                      {raw.any_of?.map((ref, i) => (
                        <code
                          key={i}
                          className="text-[11px] font-mono text-navy-600 bg-white border border-navy-200 px-1.5 py-0.5 rounded"
                        >
                          {typeof ref === "string" ? ref : JSON.stringify(ref)}
                        </code>
                      ))}
                    </div>
                  )}
                </div>

                {/* Notes */}
                {c.notes && (
                  <div className="px-4 py-2 text-xs text-navy-500 italic border-b border-navy-100">
                    {c.notes}
                  </div>
                )}

                {/* Controls */}
                {c.required_controls.length > 0 && (
                  <div className="p-4">
                    <h4 className="text-xs font-semibold text-navy-700 mb-2">
                      {t("threatLibrary.detail.requiredControls")} ({c.required_controls.length})
                    </h4>
                    <div className="space-y-2">
                      {c.required_controls.map((rc) => (
                        <ControlCard
                          key={rc.control_id}
                          controlId={rc.control_id}
                          rationale={rc.rationale}
                          controls={controls}
                          onNavigate={onNavigateToControl}
                        />
                      ))}
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
