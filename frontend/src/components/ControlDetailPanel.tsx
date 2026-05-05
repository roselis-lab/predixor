// predixor/src/components/ControlDetailPanel.tsx
import { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { X, Save, Loader2 } from "lucide-react";

interface ControlDetailPanelProps {
  controlId: string;
  controlTitle: string;
  controlDescription?: string;
  controlType: string;
  requirementLevel: string;
  targetKind: "node" | "edge" | "system";
  targetId: string | null;
  targetName?: string;
  currentStatus: string;
  currentNotes?: string;
  onClose: () => void;
  onSave: (status: string, notes: string) => Promise<void>;
}

const statusOptions = [
  { value: "not_implemented", labelKey: "productEditor.controlDetail.notImplemented", activeClass: "bg-navy-50 border-navy-300", iconClass: "text-navy-400" },
  { value: "implemented", labelKey: "productEditor.controlDetail.implemented", activeClass: "bg-green-50 border-green-300", iconClass: "text-green-600" },
  { value: "neglected", labelKey: "productEditor.controlDetail.neglected", activeClass: "bg-crimson-50 border-crimson-200", iconClass: "text-crimson-600" },
];

export function ControlDetailPanel({
  controlId,
  controlTitle,
  controlDescription,
  controlType,
  requirementLevel,
  targetKind,
  targetId,
  targetName,
  currentStatus,
  currentNotes,
  onClose,
  onSave,
}: ControlDetailPanelProps) {
  const { t } = useTranslation();
  const [status, setStatus] = useState(currentStatus);
  const [notes, setNotes] = useState(currentNotes || "");
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    setStatus(currentStatus);
    setNotes(currentNotes || "");
    setDirty(false);
  }, [currentStatus, currentNotes]);

  const handleStatusChange = (newStatus: string) => {
    setStatus(newStatus);
    setDirty(true);
  };

  const handleNotesChange = (newNotes: string) => {
    setNotes(newNotes);
    setDirty(true);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave(status, notes);
      setDirty(false);
      onClose();
    } catch (error) {
      console.error("Failed to save:", error);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-y-0 right-0 w-96 bg-white shadow-xl border-l border-navy-200 flex flex-col z-50">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-navy-200 bg-navy-50">
        <div className="min-w-0 flex-1">
          <div className="font-mono text-xs text-navy-400">{controlId}</div>
          <h2 className="font-semibold text-navy-900 truncate">{controlTitle}</h2>
        </div>
        <button
          onClick={onClose}
          className="p-1 hover:bg-navy-100 rounded text-navy-400 hover:text-navy-700 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-auto p-4 space-y-4">
        {/* Control Info */}
        <div className="flex gap-2 text-xs">
          <span className="bg-navy-50 text-navy-700 px-2 py-1 rounded border border-navy-200">
            {controlType}
          </span>
          <span className="bg-navy-50 text-navy-700 px-2 py-1 rounded border border-navy-200">
            {requirementLevel}
          </span>
        </div>

        {/* Description */}
        {controlDescription && (
          <div className="text-sm text-navy-600 bg-navy-50 p-3 rounded-lg border border-navy-100">
            {controlDescription}
          </div>
        )}

        {/* Target Info */}
        <div className="text-sm text-navy-600">
          <span className="text-navy-400">{t("productEditor.controlDetail.appliedTo")}</span>{" "}
          {targetKind === "system"
            ? t("productEditor.controlDetail.systemLevel")
            : `${targetKind}: ${targetName || targetId}`}
        </div>

        {/* Status */}
        <div>
          <label className="block text-sm font-medium text-navy-700 mb-2">
            {t("productEditor.controlDetail.status")}
          </label>
          <div className="space-y-2">
            {statusOptions.map((opt) => (
              <label
                key={opt.value}
                className={`flex items-center gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                  status === opt.value
                    ? opt.activeClass
                    : "bg-white border-navy-200 hover:bg-navy-50"
                }`}
              >
                <input
                  type="radio"
                  name="status"
                  value={opt.value}
                  checked={status === opt.value}
                  onChange={() => handleStatusChange(opt.value)}
                  className="text-crimson-600 focus:ring-crimson-500"
                />
                <span className="text-sm font-medium text-navy-800">{t(opt.labelKey)}</span>
              </label>
            ))}
          </div>
        </div>

        {/* Notes */}
        <div>
          <label className="block text-sm font-medium text-navy-700 mb-2">
            {t("productEditor.controlDetail.notes")}
          </label>
          <textarea
            value={notes}
            onChange={(e) => handleNotesChange(e.target.value)}
            rows={4}
            className="w-full px-3 py-2 border border-navy-200 rounded-lg text-sm focus:ring-2 focus:ring-crimson-500 focus:border-crimson-500"
            placeholder={t("productEditor.controlDetail.notesPlaceholder")}
          />
        </div>
      </div>

      {/* Footer */}
      <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-navy-200 bg-navy-50">
        <button
          onClick={onClose}
          className="px-4 py-2 text-sm text-navy-500 hover:text-navy-700 transition-colors"
        >
          {t("productEditor.controlDetail.cancel")}
        </button>
        <button
          onClick={handleSave}
          disabled={!dirty || saving}
          className={`flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium transition-colors ${
            dirty && !saving
              ? "bg-crimson-600 text-white hover:bg-crimson-700"
              : "bg-navy-100 text-navy-400 cursor-not-allowed"
          }`}
        >
          {saving ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Save className="w-4 h-4" />
          )}
          {t("productEditor.controlDetail.save")}
        </button>
      </div>
    </div>
  );
}
