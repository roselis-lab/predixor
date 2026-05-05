// predixor/src/components/ControlImplementationEditor.tsx
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { CheckCircle, XCircle, AlertCircle, Edit2, X, Save } from "lucide-react";
import type { ControlImplementation } from "../lib/types";

interface ControlImplementationEditorProps {
  implementation: ControlImplementation;
  onSave: (status: string, notes: string) => Promise<void>;
}

const STATUS_OPTIONS = [
  { value: "not_implemented", labelKey: "productEditor.controlEditor.notImplemented", icon: XCircle, color: "text-navy-400" },
  { value: "implemented", labelKey: "productEditor.controlEditor.implemented", icon: CheckCircle, color: "text-green-600" },
  { value: "neglected", labelKey: "productEditor.controlEditor.neglected", icon: AlertCircle, color: "text-crimson-600" },
];

export function ControlImplementationEditor({
  implementation,
  onSave,
}: ControlImplementationEditorProps) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [status, setStatus] = useState(implementation.status);
  const [notes, setNotes] = useState(implementation.assessor_notes || "");
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave(status, notes);
      setEditing(false);
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    setStatus(implementation.status);
    setNotes(implementation.assessor_notes || "");
    setEditing(false);
  };

  const currentStatus = STATUS_OPTIONS.find(s => s.value === implementation.status);
  const StatusIcon = currentStatus?.icon || XCircle;

  if (!editing) {
    return (
      <div className="flex items-center justify-between p-2 bg-navy-50 rounded border border-navy-100">
        <div className="flex items-center gap-2">
          <StatusIcon className={`w-4 h-4 ${currentStatus?.color}`} />
          <span className="text-sm text-navy-700">
            {currentStatus ? t(currentStatus.labelKey) : implementation.status}
          </span>
          {implementation.assessor_notes && (
            <span className="text-xs text-navy-400 truncate max-w-xs">
              ({implementation.assessor_notes})
            </span>
          )}
        </div>
        <button
          onClick={() => setEditing(true)}
          className="p-1 text-navy-400 hover:text-navy-700 hover:bg-white rounded transition-colors"
        >
          <Edit2 className="w-4 h-4" />
        </button>
      </div>
    );
  }

  return (
    <div className="p-3 bg-navy-50 rounded border border-navy-200">
      {/* Status Selection */}
      <div className="flex gap-2 mb-3">
        {STATUS_OPTIONS.map((opt) => {
          const Icon = opt.icon;
          return (
            <button
              key={opt.value}
              onClick={() => setStatus(opt.value as typeof status)}
              className={`flex items-center gap-1.5 px-3 py-2 rounded text-sm font-medium transition-colors ${
                status === opt.value
                  ? `${opt.color} bg-white border border-current`
                  : "text-navy-400 bg-white hover:bg-navy-50 border border-navy-200"
              }`}
            >
              <Icon className="w-4 h-4" />
              {t(opt.labelKey)}
            </button>
          );
        })}
      </div>

      {/* Notes */}
      <textarea
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        placeholder={t("productEditor.controlEditor.notesPlaceholder")}
        className="w-full p-2 bg-white text-navy-700 border border-navy-200 rounded text-sm resize-none focus:outline-none focus:ring-2 focus:ring-crimson-500 focus:border-crimson-500"
        rows={2}
      />

      {/* Actions */}
      <div className="flex justify-end gap-2 mt-2">
        <button
          onClick={handleCancel}
          className="flex items-center gap-1 px-3 py-1.5 text-sm text-navy-500 hover:text-navy-700 transition-colors"
        >
          <X className="w-4 h-4" />
          {t("productEditor.controlEditor.cancel")}
        </button>
        <button
          onClick={handleSave}
          disabled={saving}
          className="flex items-center gap-1 px-3 py-1.5 text-sm bg-crimson-600 text-white rounded hover:bg-crimson-700 disabled:opacity-50 transition-colors"
        >
          <Save className="w-4 h-4" />
          {saving ? t("productEditor.controlEditor.saving") : t("productEditor.controlEditor.save")}
        </button>
      </div>
    </div>
  );
}
