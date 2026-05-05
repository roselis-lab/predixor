import { useTranslation } from "react-i18next";
import { Download, RotateCcw } from "lucide-react";
import type { ExportSettings, ThreatDetail } from "../../lib/product-report";

interface Props {
  settings: ExportSettings;
  onChange: (next: ExportSettings) => void;
  onReset: () => void;
  onDownloadPng: () => void;
  diagramAvailable: boolean;
}

export function ExportSettingsSidebar({ settings, onChange, onReset, onDownloadPng, diagramAvailable }: Props) {
  const { t } = useTranslation();
  const set = <K extends keyof ExportSettings>(k: K, v: ExportSettings[K]) => onChange({ ...settings, [k]: v });

  return (
    <aside className="w-80 flex-shrink-0 border-r border-navy-200 bg-white overflow-y-auto">
      <div className="p-4 space-y-5 text-sm">
        <Section title={t("exportPage.sidebar.metadata")}>
          <Check label={t("exportPage.sidebar.includeSection")} checked={settings.metadata} onChange={(v) => set("metadata", v)} />
        </Section>

        <Section title={t("exportPage.sidebar.architecture")}>
          <Check label={t("exportPage.sidebar.includeSection")} checked={settings.architecture} onChange={(v) => set("architecture", v)} />
          <Check label={t("exportPage.sidebar.architecturePredicates")} checked={settings.architecturePredicates} onChange={(v) => set("architecturePredicates", v)} disabled={!settings.architecture} />
          <Check label={t("exportPage.sidebar.architectureSources")} checked={settings.architectureSources} onChange={(v) => set("architectureSources", v)} disabled={!settings.architecture} />
        </Section>

        <Section title={t("exportPage.sidebar.diagram")}>
          <Check label={t("exportPage.sidebar.includeSection")} checked={settings.diagram} onChange={(v) => set("diagram", v)} />
        </Section>

        <Section title={t("exportPage.sidebar.threats")}>
          <Check label={t("exportPage.sidebar.includeSection")} checked={settings.threats} onChange={(v) => set("threats", v)} />
          <Radio<ThreatDetail>
            label={t("exportPage.sidebar.detail")}
            value={settings.threatDetail}
            options={[
              { value: "full", label: t("exportPage.sidebar.detailLevel.full") },
              { value: "summary", label: t("exportPage.sidebar.detailLevel.summary") },
            ]}
            onChange={(v) => set("threatDetail", v)}
            disabled={!settings.threats}
          />
          <Check label={t("exportPage.sidebar.threatApplicability")} checked={settings.threatApplicability} onChange={(v) => set("threatApplicability", v)} disabled={!settings.threats || settings.threatDetail !== "full"} />
          <Check label={t("exportPage.sidebar.threatExamples")} checked={settings.threatExamples} onChange={(v) => set("threatExamples", v)} disabled={!settings.threats || settings.threatDetail !== "full"} />
          <Check label={t("exportPage.sidebar.threatsIncludeNotApplicable")} checked={settings.threatsIncludeNotApplicable} onChange={(v) => set("threatsIncludeNotApplicable", v)} disabled={!settings.threats} />
        </Section>

        <Section title={t("exportPage.sidebar.controls")}>
          <Check label={t("exportPage.sidebar.includeSection")} checked={settings.controls} onChange={(v) => set("controls", v)} />
          <Check label={t("exportPage.sidebar.controlsIncludeNotApplicable")} checked={settings.controlsIncludeNotApplicable} onChange={(v) => set("controlsIncludeNotApplicable", v)} disabled={!settings.controls} />
        </Section>

        <Section title={t("exportPage.sidebar.coverage")}>
          <Check label={t("exportPage.sidebar.includeSection")} checked={settings.coverage} onChange={(v) => set("coverage", v)} />
        </Section>

        <Section title={t("exportPage.sidebar.matrix")}>
          <Check label={t("exportPage.sidebar.includeSection")} checked={settings.matrix} onChange={(v) => set("matrix", v)} disabled={!settings.threats || !settings.controls} />
        </Section>

        <hr className="border-navy-200" />

        <button
          onClick={onDownloadPng}
          disabled={!diagramAvailable}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 border border-navy-200 rounded-md text-xs font-medium text-navy-700 hover:bg-navy-50 disabled:opacity-50"
        >
          <Download className="w-3.5 h-3.5" />
          {t("exportPage.actions.downloadPng")}
        </button>

        <button
          onClick={onReset}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-navy-500 hover:text-navy-700"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          {t("exportPage.actions.reset")}
        </button>
      </div>
    </aside>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <h3 className="text-[10px] uppercase tracking-wide text-navy-400 font-semibold">{title}</h3>
      {children}
    </div>
  );
}

function Check({ label, checked, onChange, disabled }: { label: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className={`flex items-center gap-2 cursor-pointer ${disabled ? "opacity-50 cursor-not-allowed" : ""}`}>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="rounded border-navy-300"
      />
      <span>{label}</span>
    </label>
  );
}

function Radio<T extends string>({ label, value, options, onChange, disabled }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; disabled?: boolean }) {
  return (
    <div className={`flex items-center gap-3 ${disabled ? "opacity-50" : ""}`}>
      <span className="text-xs text-navy-600">{label}:</span>
      {options.map((o) => (
        <label key={o.value} className="flex items-center gap-1 cursor-pointer">
          <input
            type="radio"
            checked={value === o.value}
            disabled={disabled}
            onChange={() => onChange(o.value)}
            className="border-navy-300"
          />
          <span className="text-xs">{o.label}</span>
        </label>
      ))}
    </div>
  );
}
