// predixor/src/pages/ThreatLibraryPage.tsx
import { useState, useMemo } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useGraphStore } from "../lib/store";
import { ThreatList } from "../components/threat-library/ThreatList";
import { ControlList } from "../components/threat-library/ControlList";
import { ObjectsList } from "../components/threat-library/ObjectsList";
import { ThreatDetail } from "../components/threat-library/ThreatDetail";
import { ControlDetail } from "../components/threat-library/ControlDetail";
import { ObjectDetail } from "../components/threat-library/ObjectDetail";
import { ExportModal } from "../components/threat-library/ExportModal";
import { StyleGuideView } from "../components/threat-library/StyleGuideView";
import {
  Download,
  Search,
  ChevronLeft,
  FileText,
  Shield,
  BookOpen,
  AlertTriangle,
  ShieldCheck,
  Boxes,
} from "lucide-react";
import { threatLibraryApi } from "../lib/api-client";

type TabType = "threats" | "controls" | "objects" | "style-guide";

export function ThreatLibraryPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { threats, controls, predicates, edgeSchemas } = useGraphStore();

  // Get tab from URL or default to "threats"
  const tab: TabType = (searchParams.get("tab") as TabType) || "threats";
  const selectedId = searchParams.get("id") || null;

  const [searchQuery, setSearchQuery] = useState("");
  const [isExporting, setIsExporting] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);

  // Set tab and optional id
  const setTab = (newTab: TabType) => {
    setSearchParams({ tab: newTab });
  };

  const setSelectedId = (id: string | null) => {
    if (id) {
      setSearchParams({ tab, id });
    } else {
      setSearchParams({ tab });
    }
  };

  // Filter by search query
  const filteredThreats = useMemo(() => {
    if (!searchQuery) return threats;
    const q = searchQuery.toLowerCase();
    return threats.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.description?.toLowerCase().includes(q) ||
        t.threat_id.toLowerCase().includes(q)
    );
  }, [threats, searchQuery]);

  const filteredControls = useMemo(() => {
    if (!searchQuery) return controls;
    const q = searchQuery.toLowerCase();
    return controls.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.description?.toLowerCase().includes(q) ||
        c.control_id.toLowerCase().includes(q)
    );
  }, [controls, searchQuery]);

  const handleExport = async (format: "yaml" | "json" | "markdown") => {
    setIsExporting(true);
    try {
      let content = "";
      let filename = "threat-library.txt";
      let mimeType = "text/plain";

      if (format === "yaml") {
        content = await threatLibraryApi.exportYaml();
        filename = "threat-library.yaml";
        mimeType = "text/yaml";
      } else if (format === "json") {
        const data = await threatLibraryApi.get();
        content = JSON.stringify(data, null, 2);
        filename = "threat-library.json";
        mimeType = "application/json";
      } else if (format === "markdown") {
        content = await threatLibraryApi.exportMarkdown();
        filename = "threat-library.md";
        mimeType = "text/markdown";
      }

      // Download file
      const blob = new Blob([content], { type: mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      console.error("Export failed:", error);
    } finally {
      setIsExporting(false);
    }
  };

  // Cross-navigation handlers
  const handleNavigateToControl = (id: string) => {
    setSearchParams({ tab: "controls", id });
  };

  const handleNavigateToThreat = (id: string) => {
    setSearchParams({ tab: "threats", id });
  };

  const handleNavigateToObject = (id: string) => {
    setSearchParams({ tab: "objects", id });
  };

  return (
    <div className="h-screen flex flex-col bg-navy-50">
      {/* Header */}
      <header className="bg-navy-900 flex-shrink-0">
        {/* Top row: back, title, actions */}
        <div className="px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <button
              onClick={() => navigate("/", { viewTransition: true })}
              className="flex items-center gap-1 text-navy-400 hover:text-white transition-colors text-sm"
            >
              <ChevronLeft className="w-4 h-4" />
              {t("threatLibrary.back")}
            </button>
            <h1 className="text-lg font-semibold text-white">{t("threatLibrary.title")}</h1>
          </div>

          <div className="flex items-center gap-3">
            {/* Export dropdown */}
            <div className="relative group">
              <button
                disabled={isExporting}
                className="flex items-center gap-2 px-3 py-1.5 bg-navy-800 text-navy-200 text-sm font-medium rounded-md hover:bg-navy-700 hover:text-white transition-colors disabled:opacity-50"
              >
                <Download className="w-4 h-4" />
                {isExporting ? t("threatLibrary.exporting") : t("threatLibrary.export")}
              </button>
              <div className="absolute right-0 mt-1 w-48 bg-navy-800 border border-navy-700 rounded-md shadow-lg opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all z-10">
                <button
                  onClick={() => setShowExportModal(true)}
                  className="w-full text-left px-4 py-2 text-sm text-navy-200 hover:bg-navy-700 hover:text-white flex items-center gap-2"
                >
                  <FileText className="w-4 h-4" />
                  {t("threatLibrary.exportAsMarkdown")}
                </button>
                <button
                  onClick={() => handleExport("yaml")}
                  className="w-full text-left px-4 py-2 text-sm text-navy-200 hover:bg-navy-700 hover:text-white"
                >
                  {t("threatLibrary.exportAsYaml")}
                </button>
                <button
                  onClick={() => handleExport("json")}
                  className="w-full text-left px-4 py-2 text-sm text-navy-200 hover:bg-navy-700 hover:text-white"
                >
                  {t("threatLibrary.exportAsJson")}
                </button>
              </div>
            </div>

            {/* Search */}
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" />
              <input
                type="text"
                placeholder={t("threatLibrary.search")}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 pr-4 py-1.5 w-64 bg-navy-800 border border-navy-700 rounded-md text-sm text-white placeholder-navy-400 focus:outline-none focus:ring-1 focus:ring-crimson-500 focus:border-crimson-500"
              />
            </div>
          </div>
        </div>

        {/* Tabs */}
        <div className="px-6 flex gap-0">
          <button
            onClick={() => setTab("threats")}
            className={`px-4 py-2.5 text-sm font-medium transition-colors relative flex items-center gap-1.5 ${
              tab === "threats"
                ? "text-white"
                : "text-navy-400 hover:text-navy-200"
            }`}
          >
            <AlertTriangle className="w-4 h-4" />
            {t("threatLibrary.threats")} ({threats.length})
            {tab === "threats" && (
              <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-crimson-500" />
            )}
          </button>
          <button
            onClick={() => setTab("controls")}
            className={`px-4 py-2.5 text-sm font-medium transition-colors relative flex items-center gap-1.5 ${
              tab === "controls"
                ? "text-white"
                : "text-navy-400 hover:text-navy-200"
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            {t("threatLibrary.controls")} ({controls.length})
            {tab === "controls" && (
              <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-crimson-500" />
            )}
          </button>
          <button
            onClick={() => setTab("objects")}
            className={`px-4 py-2.5 text-sm font-medium transition-colors relative flex items-center gap-1.5 ${
              tab === "objects"
                ? "text-white"
                : "text-navy-400 hover:text-navy-200"
            }`}
          >
            <Boxes className="w-4 h-4" />
            {t("threatLibrary.objects")}
            {tab === "objects" && (
              <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-crimson-500" />
            )}
          </button>
          <button
            onClick={() => setTab("style-guide")}
            className={`px-4 py-2.5 text-sm font-medium transition-colors relative flex items-center gap-1.5 ${
              tab === "style-guide"
                ? "text-white"
                : "text-navy-400 hover:text-navy-200"
            }`}
          >
            <BookOpen className="w-4 h-4" />
            {t("threatLibrary.styleGuide")}
            {tab === "style-guide" && (
              <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-crimson-500" />
            )}
          </button>
        </div>
      </header>

      {/* Main content */}
      {tab === "style-guide" ? (
        <div className="flex-1 overflow-hidden min-h-0">
          <StyleGuideView />
        </div>
      ) : (
      <div className="flex-1 flex overflow-hidden min-h-0">
        {/* List panel */}
        <div className="w-80 border-r border-navy-200 bg-white overflow-y-auto flex-shrink-0">
          {tab === "threats" && (
            <ThreatList
              threats={filteredThreats}
              selectedId={selectedId}
              onSelect={(id) => setSelectedId(id)}
            />
          )}
          {tab === "controls" && (
            <ControlList
              controls={filteredControls}
              selectedId={selectedId}
              onSelect={(id) => setSelectedId(id)}
            />
          )}
          {tab === "objects" && (
            <ObjectsList
              predicates={predicates}
              edgeSchemas={edgeSchemas}
              selectedId={selectedId}
              onSelect={(id) => setSelectedId(id)}
            />
          )}
        </div>

        {/* Detail panel */}
        <div className="flex-1 overflow-y-auto bg-white p-6 border-l border-navy-200">
          {tab === "threats" && selectedId && (
            <div className="animate-slide-up" key={selectedId}>
              <ThreatDetail
                threatId={selectedId}
                onNavigateToControl={handleNavigateToControl}
                onNavigateToObject={handleNavigateToObject}
              />
            </div>
          )}
          {tab === "controls" && selectedId && (
            <div className="animate-slide-up" key={selectedId}>
              <ControlDetail
                controlId={selectedId}
                onNavigateToThreat={handleNavigateToThreat}
              />
            </div>
          )}
          {tab === "objects" && selectedId && (
            <div className="animate-slide-up" key={selectedId}>
              <ObjectDetail
                objectId={selectedId}
                predicates={predicates}
                edgeSchemas={edgeSchemas}
                onNavigateToThreat={handleNavigateToThreat}
              />
            </div>
          )}
          {!selectedId && (
            <div className="h-full flex items-center justify-center text-navy-400">
              <div className="text-center">
                <Shield className="w-12 h-12 mx-auto mb-4 text-navy-200" />
                <p className="text-lg font-semibold text-navy-600 mb-1">{t("threatLibrary.selectToView")}</p>
                <p className="text-sm text-navy-400">{t("threatLibrary.toViewDetails")}</p>
              </div>
            </div>
          )}
        </div>
      </div>
      )}

      {/* Export Modal */}
      <ExportModal
        isOpen={showExportModal}
        onClose={() => setShowExportModal(false)}
      />
    </div>
  );
}
