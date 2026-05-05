// frontend/src/pages/ExportPage.tsx
import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Copy, Check, Download } from "lucide-react";
import { useGraphStore } from "../lib/store";
import {
  buildReportModel,
  renderMarkdown,
  renderConfluence,
  renderHtml,
  loadSettings,
  saveSettings,
  clearSettings,
  DEFAULT_EXPORT_SETTINGS,
  type ExportFormat,
  type ExportSettings,
  type ReportLabels,
} from "../lib/product-report";
import { ExportSettingsSidebar } from "../components/export/ExportSettingsSidebar";
import { ExportPreview } from "../components/export/ExportPreview";
import { FormatSwitcher } from "../components/export/FormatSwitcher";
import { DiagramRenderer } from "../components/export/DiagramRenderer";

const sanitizeFilename = (name: string): string => {
  const sanitized = name.trim().replace(/\s+/g, "-").toLowerCase();
  return sanitized || "untitled";
};

const EXTENSIONS: Record<ExportFormat, string> = {
  markdown: "md",
  confluence: "xml",
  html: "html",
};

export function ExportPage() {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const formatParam = (searchParams.get("format") as ExportFormat) || "markdown";
  const [format, setFormatState] = useState<ExportFormat>(formatParam);

  const setFormat = (f: ExportFormat) => {
    setFormatState(f);
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (f === "markdown") next.delete("format");
        else next.set("format", f);
        return next;
      },
      { replace: true },
    );
  };

  const {
    draft,
    draftMetadata,
    predicates,
    threats,
    controls,
    analysis,
    coverageByRiskLevel,
    currentProductId,
    controlImplementations,
    objectTypes,
  } = useGraphStore();

  const labels: ReportLabels = useMemo(() => ({
    metadata: t("exportPage.report.metadata"),
    architecture: t("exportPage.report.architecture"),
    diagram: t("exportPage.report.diagram"),
    threats: t("exportPage.report.threats"),
    controls: t("exportPage.report.controls"),
    coverage: t("exportPage.report.coverage"),
    matrix: t("exportPage.report.matrix"),
    product: t("exportPage.report.product"),
    version: t("exportPage.report.version"),
    assessor: t("exportPage.report.assessor"),
    assessedAt: t("exportPage.report.assessedAt"),
    createdAt: t("exportPage.report.createdAt"),
    generatedAt: t("exportPage.report.generatedAt"),
    productId: t("exportPage.report.productId"),
    description: t("exportPage.report.description"),
    repositoryUrl: t("exportPage.report.repositoryUrl"),
    contact: t("exportPage.report.contact"),
    comment: t("exportPage.report.comment"),
    field: t("exportPage.report.field"),
    value: t("exportPage.report.value"),
    source: t("exportPage.report.source"),
    outgoingEdges: t("exportPage.report.outgoingEdges"),
    toGroupHeader: t("exportPage.report.toGroupHeader"),
    target: t("exportPage.report.target"),
    examples: t("exportPage.report.examples"),
    consequences: t("exportPage.report.consequences"),
    applicableCases: t("exportPage.report.applicableCases"),
    case: t("exportPage.report.case"),
    conditions: t("exportPage.report.conditions"),
    title: t("exportPage.report.title"),
    status: t("exportPage.report.status"),
    usageCount: t("exportPage.report.usageCount"),
    controlType: t("exportPage.report.controlType"),
    statusLegend: t("exportPage.report.statusLegend"),
    statusImplemented: t("exportPage.report.statusImplemented"),
    statusGap: t("exportPage.report.statusGap"),
    statusNeglected: t("exportPage.report.statusNeglected"),
    statusNotApplicable: t("exportPage.report.statusNotApplicable"),
    riskLevel: t("exportPage.report.riskLevel"),
    covered: t("exportPage.report.covered"),
    total: t("exportPage.report.total"),
    threat: t("exportPage.report.threat"),
    applicable: t("exportPage.report.applicable"),
    yes: t("exportPage.report.yes"),
    no: t("exportPage.report.no"),
    // Translator-supplied plural labels first (kept for canonical seed types,
    // e.g. "Agents" / "MCP servers"), then `display_name` from the catalogue
    // for any custom type the i18n layer doesn't know about.
    objectTypeNames: {
      ...Object.fromEntries(
        objectTypes
          .filter((ot) => !!ot.display_name)
          .map((ot) => [ot.id, ot.display_name as string])
      ),
      ...(t("exportPage.report.objectType", { returnObjects: true }) as Record<string, string>),
    },
    requirementLevelNames: t("exportPage.report.requirementLevel", { returnObjects: true }) as Record<string, string>,
    controlTypeNames: t("exportPage.report.controlTypeNames", { returnObjects: true }) as Record<string, string>,
    riskLevelNames: t("exportPage.report.riskLevelNames", { returnObjects: true }) as ReportLabels["riskLevelNames"],
  }), [t, objectTypes]);

  const [settings, setSettings] = useState<ExportSettings>(DEFAULT_EXPORT_SETTINGS);
  const [diagramPng, setDiagramPng] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const hydratedFor = useRef<string | null>(null);

  useEffect(() => {
    if (!currentProductId) return;
    setSettings(loadSettings(currentProductId));
    hydratedFor.current = currentProductId;
  }, [currentProductId]);

  useEffect(() => {
    if (currentProductId && hydratedFor.current === currentProductId) {
      saveSettings(currentProductId, settings);
    }
  }, [currentProductId, settings]);

  const onPngReady = useCallback((dataUrl: string | null) => setDiagramPng(dataUrl), []);

  const model = useMemo(
    () =>
      buildReportModel(
        {
          draft,
          draftMetadata,
          predicates,
          threats,
          controls,
          analysis,
          coverageByRiskLevel,
          currentProductId,
          controlImplementations,
          diagramPngDataUrl: diagramPng,
          objectTypes,
          labels,
        },
        settings,
      ),
    [draft, draftMetadata, predicates, threats, controls, analysis, coverageByRiskLevel, currentProductId, controlImplementations, diagramPng, objectTypes, labels, settings],
  );

  const content = useMemo(() => {
    if (format === "markdown") return renderMarkdown(model);
    if (format === "confluence") return renderConfluence(model);
    return renderHtml(model);
  }, [format, model]);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownload = () => {
    const blob = new Blob([content], {
      type:
        format === "markdown"
          ? "text/markdown"
          : format === "confluence"
            ? "application/xml"
            : "text/html",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${sanitizeFilename(draftMetadata.name)}-report.${EXTENSIONS[format]}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadPng = () => {
    if (!diagramPng) return;
    const a = document.createElement("a");
    a.href = diagramPng;
    a.download = `${sanitizeFilename(draftMetadata.name)}-diagram.png`;
    a.click();
  };

  const handleReset = () => {
    setSettings(DEFAULT_EXPORT_SETTINGS);
    if (currentProductId) clearSettings(currentProductId);
  };

  return (
    <div className="h-full flex">
      <ExportSettingsSidebar
        settings={settings}
        onChange={setSettings}
        onReset={handleReset}
        onDownloadPng={handleDownloadPng}
        diagramAvailable={!!diagramPng}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <div className="flex items-center justify-between px-4 py-2 border-b border-navy-200 bg-white">
          <FormatSwitcher value={format} onChange={setFormat} />
          <div className="flex gap-2">
            <button
              onClick={handleCopy}
              className="flex items-center gap-1.5 px-3 py-1.5 border border-navy-200 rounded-md text-xs font-medium text-navy-700 hover:bg-navy-50"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-green-500" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? t("exportPage.actions.copied") : t("exportPage.actions.copy")}
            </button>
            <button
              onClick={handleDownload}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-crimson-600 hover:bg-crimson-700 text-white text-xs font-medium rounded-md"
            >
              <Download className="w-3.5 h-3.5" />
              {t("exportPage.actions.download")}
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 bg-navy-50">
          <ExportPreview format={format} content={content} />
        </div>
      </div>

      <DiagramRenderer enabled={settings.diagram} onPngReady={onPngReady} />
    </div>
  );
}
