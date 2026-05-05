import { useTranslation } from "react-i18next";
import type { ExportFormat } from "../../lib/product-report";

interface Props {
  value: ExportFormat;
  onChange: (next: ExportFormat) => void;
}

const formats: ExportFormat[] = ["markdown", "confluence", "html"];

export function FormatSwitcher({ value, onChange }: Props) {
  const { t } = useTranslation();
  return (
    <div className="inline-flex rounded-md border border-navy-200 bg-white overflow-hidden">
      {formats.map((f) => (
        <button
          key={f}
          onClick={() => onChange(f)}
          className={`px-3 py-1.5 text-xs font-medium transition-colors ${
            value === f ? "bg-crimson-600 text-white" : "text-navy-700 hover:bg-navy-50"
          }`}
        >
          {t(`exportPage.format.${f}`)}
        </button>
      ))}
    </div>
  );
}
