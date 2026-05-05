// predixor/src/components/threat-library/ExportModal.tsx
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { X, Download, Loader2 } from "lucide-react";
import { threatLibraryApi } from "../../lib/api-client";

interface ExportModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface ExportOptions {
  include_object_types: boolean;
  include_edge_schemas: boolean;
  threat_detail: "none" | "summary" | "full";
  control_detail: "none" | "summary" | "full";
  include_applicability: boolean;
  include_examples: boolean;
  include_control_matrix: boolean;
}

export function ExportModal({ isOpen, onClose }: ExportModalProps) {
  const { t } = useTranslation();
  const [options, setOptions] = useState<ExportOptions>({
    include_object_types: true,
    include_edge_schemas: true,
    threat_detail: "full",
    control_detail: "full",
    include_applicability: true,
    include_examples: true,
    include_control_matrix: true,
  });
  const [isExporting, setIsExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleExport = async () => {
    setIsExporting(true);
    setError(null);

    try {
      const markdown = await threatLibraryApi.exportMarkdown(options);

      // Download file
      const blob = new Blob([markdown], { type: "text/markdown" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "threat-library.md";
      a.click();
      URL.revokeObjectURL(url);

      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Export failed");
    } finally {
      setIsExporting(false);
    }
  };

  const updateOption = <K extends keyof ExportOptions>(key: K, value: ExportOptions[K]) => {
    setOptions((prev) => ({ ...prev, [key]: value }));
  };

  const isValid =
    options.include_object_types ||
    options.include_edge_schemas ||
    options.threat_detail !== "none" ||
    options.control_detail !== "none";

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-white rounded-lg shadow-xl max-w-md w-full">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-navy-200">
          <h2 className="text-lg font-semibold text-navy-900">{t("threatLibrary.exportModal.title")}</h2>
          <button
            onClick={onClose}
            className="p-1 hover:bg-navy-100 rounded-lg"
          >
            <X className="w-5 h-5 text-navy-500" />
          </button>
        </div>

        {/* Content */}
        <div className="p-4 space-y-4">
          {/* Schema options */}
          <div className="space-y-2">
            <h3 className="text-sm font-medium text-navy-700">{t("threatLibrary.exportModal.schema")}</h3>
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={options.include_object_types}
                onChange={(e) => updateOption("include_object_types", e.target.checked)}
                className="rounded border-navy-300"
              />
              {t("threatLibrary.exportModal.includeObjectTypes")}
            </label>
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={options.include_edge_schemas}
                onChange={(e) => updateOption("include_edge_schemas", e.target.checked)}
                className="rounded border-navy-300"
              />
              {t("threatLibrary.exportModal.includeEdgeSchemas")}
            </label>
          </div>

          {/* Threat detail */}
          <div className="space-y-2">
            <h3 className="text-sm font-medium text-navy-700">{t("threatLibrary.exportModal.threats")}</h3>
            <div className="flex gap-4">
              {(["none", "summary", "full"] as const).map((level) => (
                <label key={level} className="flex items-center gap-1 text-sm cursor-pointer">
                  <input
                    type="radio"
                    name="threat_detail"
                    checked={options.threat_detail === level}
                    onChange={() => updateOption("threat_detail", level)}
                    className="border-navy-300"
                  />
                  {t(`threatLibrary.exportModal.${level}`)}
                </label>
              ))}
            </div>
          </div>

          {/* Control detail */}
          <div className="space-y-2">
            <h3 className="text-sm font-medium text-navy-700">{t("threatLibrary.exportModal.controls")}</h3>
            <div className="flex gap-4">
              {(["none", "summary", "full"] as const).map((level) => (
                <label key={level} className="flex items-center gap-1 text-sm cursor-pointer">
                  <input
                    type="radio"
                    name="control_detail"
                    checked={options.control_detail === level}
                    onChange={() => updateOption("control_detail", level)}
                    className="border-navy-300"
                  />
                  {t(`threatLibrary.exportModal.${level}`)}
                </label>
              ))}
            </div>
          </div>

          {/* Additional options */}
          <div className="space-y-2">
            <h3 className="text-sm font-medium text-navy-700">{t("threatLibrary.exportModal.additionalOptions")}</h3>
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={options.include_applicability}
                onChange={(e) => updateOption("include_applicability", e.target.checked)}
                disabled={options.threat_detail !== "full"}
                className="rounded border-navy-300 disabled:opacity-50"
              />
              <span className={options.threat_detail !== "full" ? "text-navy-400" : ""}>
                {t("threatLibrary.exportModal.includeApplicability")}
              </span>
            </label>
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={options.include_examples}
                onChange={(e) => updateOption("include_examples", e.target.checked)}
                disabled={options.threat_detail !== "full"}
                className="rounded border-navy-300 disabled:opacity-50"
              />
              <span className={options.threat_detail !== "full" ? "text-navy-400" : ""}>
                {t("threatLibrary.exportModal.includeExamples")}
              </span>
            </label>
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={options.include_control_matrix}
                onChange={(e) => updateOption("include_control_matrix", e.target.checked)}
                disabled={options.threat_detail === "none" || options.control_detail === "none"}
                className="rounded border-navy-300 disabled:opacity-50"
              />
              <span className={options.threat_detail === "none" || options.control_detail === "none" ? "text-navy-400" : ""}>
                {t("threatLibrary.exportModal.includeControlMatrix")}
              </span>
            </label>
          </div>

          {/* Error */}
          {error && (
            <div className="text-sm text-crimson-600 bg-crimson-50 p-2 rounded">
              {error}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex justify-end gap-3 px-4 py-3 border-t border-navy-200 bg-navy-50 rounded-b-lg">
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-navy-700 hover:bg-navy-100 rounded-lg"
          >
            {t("common.cancel")}
          </button>
          <button
            onClick={handleExport}
            disabled={!isValid || isExporting}
            className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-crimson-600 hover:bg-crimson-700 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isExporting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                {t("threatLibrary.exporting")}
              </>
            ) : (
              <>
                <Download className="w-4 h-4" />
                {t("threatLibrary.exportModal.downloadMd")}
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
