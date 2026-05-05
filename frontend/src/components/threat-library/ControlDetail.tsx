// predixor/src/components/threat-library/ControlDetail.tsx
import { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useGraphStore } from "../../lib/store";
import { threatLibraryApi } from "../../lib/api-client";
import { Edit2, Save, X, ExternalLink, Shield, AlertTriangle } from "lucide-react";
import { EditableField } from "./EditableField";
import { EditableList } from "./EditableList";
import { EditableSelect } from "./EditableSelect";

interface ControlDetailProps {
  controlId: string;
  onNavigateToThreat: (id: string) => void;
}

const CONTROL_TYPE_COLORS: Record<string, string> = {
  PREVENTIVE_HARD: "bg-navy-900 text-white",
  PREVENTIVE_SOFT: "bg-navy-800 text-white",
  DETECTIVE: "bg-navy-700 text-white",
  CORRECTIVE: "bg-crimson-600 text-white",
};

const REQUIREMENT_LEVEL_COLORS: Record<string, string> = {
  MANDATORY: "bg-crimson-600 text-white",
  RECOMMENDED: "bg-navy-600 text-white",
};

export function ControlDetail({
  controlId,
  onNavigateToThreat,
}: ControlDetailProps) {
  const { controls, threats, loadThreatLibrary } = useGraphStore();
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const control = controls.find((c) => c.control_id === controlId);
  const { t } = useTranslation();

  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editControlType, setEditControlType] = useState("");
  const [editRequirementLevel, setEditRequirementLevel] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [editImplementations, setEditImplementations] = useState<{ name: string; description: string }[]>([]);

  useEffect(() => {
    if (control) {
      setEditTitle(control.title);
      setEditDescription(control.description || "");
      setEditControlType(control.control_type || "");
      setEditRequirementLevel(control.requirement_level || "");
      setEditNotes(control.notes || "");
      setEditImplementations(control.implementations ? [...control.implementations] : []);
    }
  }, [control]);

  if (!control) {
    return (
      <div className="text-center text-navy-500 py-12">
        {t("threatLibrary.objectNotFound")}: {controlId}
      </div>
    );
  }

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await threatLibraryApi.updateControl(controlId, {
        title: editTitle,
        description: editDescription,
        control_type: editControlType,
        requirement_level: editRequirementLevel || undefined,
        notes: editNotes || undefined,
        implementations: editImplementations.length > 0 ? editImplementations : undefined,
      });
      await loadThreatLibrary();
      setIsEditing(false);
    } catch (error) {
      console.error("Failed to save control:", error);
      alert("Failed to save control. See console for details.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleCancel = () => {
    setEditTitle(control.title);
    setEditDescription(control.description || "");
    setEditControlType(control.control_type || "");
    setEditRequirementLevel(control.requirement_level || "");
    setEditNotes(control.notes || "");
    setEditImplementations(control.implementations ? [...control.implementations] : []);
    setIsEditing(false);
  };

  const relatedThreats = threats.filter((t) =>
    t.cases.some((c) => c.required_controls.some(rc => rc.control_id === controlId))
  );

  return (
    <div className="max-w-4xl">
      {/* Header */}
      <div className="flex items-start gap-4 mb-8 pb-6 border-b border-navy-200">
        <div className="flex items-center gap-3 flex-1">
          <div className="w-11 h-11 rounded-lg bg-navy-900 flex items-center justify-center text-white shadow-sm flex-shrink-0">
            <Shield className="w-5 h-5" />
          </div>
          <div className="flex-1 min-w-0">
            {isEditing ? (
              <input
                type="text"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="text-xl font-bold text-navy-900 border border-navy-200 rounded-lg px-2 py-1 w-full focus:outline-none focus:ring-2 focus:ring-crimson-500"
              />
            ) : (
              <div>
                <h2 className="text-xl font-bold text-navy-900">{control.title}</h2>
                <p className="text-xs text-navy-400 font-mono mt-1">{control.control_id}</p>
              </div>
            )}
            <div className="flex items-center gap-2 mt-2 flex-wrap">
              <EditableSelect
                value={isEditing ? editControlType : control.control_type}
                onChange={setEditControlType}
                editing={isEditing}
                badgeClassName={CONTROL_TYPE_COLORS[control.control_type] || "bg-navy-100 text-navy-600"}
                placeholder="Select type..."
                options={[
                  { value: "PREVENTIVE_HARD", label: "Preventive Hard" },
                  { value: "PREVENTIVE_SOFT", label: "Preventive Soft" },
                  { value: "DETECTIVE", label: "Detective" },
                  { value: "CORRECTIVE", label: "Corrective" },
                ]}
              />
              <EditableSelect
                value={isEditing ? editRequirementLevel : (control.requirement_level || "")}
                onChange={setEditRequirementLevel}
                editing={isEditing}
                badgeClassName={REQUIREMENT_LEVEL_COLORS[control.requirement_level || ""] || "bg-navy-100 text-navy-600"}
                placeholder="Select level..."
                options={[
                  { value: "MANDATORY", label: "Mandatory" },
                  { value: "RECOMMENDED", label: "Recommended" },
                ]}
              />
            </div>
          </div>
        </div>
        <div className="flex gap-2 flex-shrink-0">
          {isEditing ? (
            <>
              <button
                onClick={handleSave}
                disabled={isSaving}
                className="flex items-center gap-1 px-3 py-1.5 bg-crimson-600 text-white text-sm rounded-lg hover:bg-crimson-700 disabled:opacity-50"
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
        <h3 className="text-[11px] font-bold text-navy-800 uppercase tracking-widest mb-3">
          {t("threatLibrary.detail.description")}
        </h3>
        <EditableField
          value={isEditing ? editDescription : (control.description || "")}
          onChange={setEditDescription}
          editing={isEditing}
          multiline
          label={t("threatLibrary.detail.description")}
        />
      </section>

      {/* Implementations */}
      {(isEditing || (control.implementations && control.implementations.length > 0)) && (
        <section className="mb-8">
          <h3 className="text-[11px] font-bold text-navy-800 uppercase tracking-widest mb-3">
            {t("threatLibrary.detail.implementations")}
          </h3>
          <EditableList
            items={isEditing ? editImplementations : (control.implementations || [])}
            onChange={setEditImplementations}
            editing={isEditing}
            renderItem={(impl) => (
              <div className="bg-white border border-navy-200 rounded-lg px-4 py-3">
                <div className="text-sm font-semibold text-navy-800">{impl.name}</div>
                {impl.description && (
                  <div className="text-xs text-navy-500 mt-1 leading-relaxed">{impl.description}</div>
                )}
              </div>
            )}
            renderEditItem={(impl, idx, onChange) => (
              <div className="space-y-1.5">
                <input
                  type="text"
                  value={impl.name}
                  onChange={(e) => {
                    const updated = [...editImplementations];
                    updated[idx] = { ...updated[idx], name: e.target.value };
                    onChange(updated);
                  }}
                  className="w-full border border-navy-200 rounded-lg px-3 py-1.5 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-crimson-500"
                  placeholder="Implementation name"
                />
                <textarea
                  value={impl.description}
                  onChange={(e) => {
                    const updated = [...editImplementations];
                    updated[idx] = { ...updated[idx], description: e.target.value };
                    onChange(updated);
                  }}
                  className="w-full border border-navy-200 rounded-lg px-3 py-1.5 text-xs resize-none focus:outline-none focus:ring-2 focus:ring-crimson-500"
                  placeholder="Description"
                  rows={2}
                />
              </div>
            )}
            addLabel={t("threatLibrary.detail.addImplementation")}
            createEmptyItem={() => ({ name: "", description: "" })}
          />
        </section>
      )}

      {/* Prerequisites */}
      {control.control_prerequisites &&
        control.control_prerequisites.length > 0 && (
          <section className="mb-8">
            <h3 className="text-[11px] font-bold text-navy-800 uppercase tracking-widest mb-3">
              {t("threatLibrary.detail.prerequisites")}
            </h3>
            <div className="flex flex-wrap gap-1.5">
              {control.control_prerequisites.map((prereq, i) => (
                <code
                  key={i}
                  className="text-[11px] font-mono text-navy-700 bg-navy-50 border border-navy-200 px-2 py-1 rounded"
                >
                  {typeof prereq === "string" ? prereq : JSON.stringify(prereq)}
                </code>
              ))}
            </div>
          </section>
        )}

      {/* Notes */}
      {(isEditing || control.notes) && (
        <section className="mb-8">
          <h3 className="text-[11px] font-bold text-navy-800 uppercase tracking-widest mb-3">
            {t("threatLibrary.detail.notes")}
          </h3>
          <div className={!isEditing ? "text-sm text-navy-700 bg-navy-50 border-l-2 border-l-navy-300 rounded-r-md px-4 py-3 leading-relaxed" : ""}>
            <EditableField
              value={isEditing ? editNotes : (control.notes || "")}
              onChange={setEditNotes}
              editing={isEditing}
              multiline
              label={t("threatLibrary.detail.notes")}
            />
          </div>
        </section>
      )}

      {/* Mitigates Threats */}
      {relatedThreats.length > 0 && (
        <section className="mb-6">
          <h3 className="text-[11px] font-bold text-navy-800 uppercase tracking-widest mb-3">
            {t("threatLibrary.detail.mitigatesThreats")} ({relatedThreats.length})
          </h3>
          <div className="grid gap-2">
            {relatedThreats.map((threat) => (
              <button
                key={threat.threat_id}
                onClick={() => onNavigateToThreat(threat.threat_id)}
                className="flex items-center gap-3 p-3 bg-white border border-navy-200 rounded-lg hover:border-crimson-300 hover:shadow-sm text-left transition-all"
              >
                <AlertTriangle className="w-4 h-4 text-crimson-500 flex-shrink-0" />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-semibold text-navy-900 truncate">
                    {threat.title}
                  </div>
                  <div className="text-xs text-navy-400 font-mono">{threat.threat_id}</div>
                </div>
                <ExternalLink className="w-4 h-4 text-navy-300" />
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
