// predixor/src/pages/ProductEditor.tsx
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import { useGraphStore } from "../lib/store";
import { GraphCanvas } from "./GraphCanvas";
import { ConfigurePage } from "./ConfigurePage";
import { OverviewPage } from "./OverviewPage";
import { useState, useEffect, useRef } from "react";
import { ThreatsView } from "../components/ThreatsView";
import { ControlsView } from "../components/ControlsView";
import { ExportPage } from "./ExportPage";
import { ChevronLeft, CheckCircle, Loader2, Settings, Share2 } from "lucide-react";
import { useTranslation } from "react-i18next";

type SaveStatus = "idle" | "saving" | "saved" | "error";

export function ProductEditor() {
  const { productId } = useParams<{ productId: string }>();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const {
    loadProduct,
    draftMetadata,
    currentProductId,
    isLoadingProduct,
    isDirty,
    isSaving,
    save,
    lastSavedAt,
    draft,
    analysis,
    recalculate,
    loadAssessments,
    coverageByRiskLevel,
  } = useGraphStore();

  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle");
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get("tab") || "data";
  const setActiveTab = (value: string) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value === "data") next.delete("tab");
        else next.set("tab", value);
        // Clear focus param when switching tabs manually so a stale focus
        // doesn't keep filtering ThreatsView after the user navigates away.
        next.delete("focus");
        return next;
      },
      { replace: true }
    );
  };
  const saveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Suspends auto-save after a failure so a persistent server error doesn't
  // turn into a 2-second retry loop. Cleared when isDirty toggles to false
  // (successful save) or when productId changes.
  const [autoSaveSuspended, setAutoSaveSuspended] = useState(false);

  // Re-arm auto-save once the backend has accepted the latest changes.
  useEffect(() => {
    if (!isDirty && autoSaveSuspended) {
      setAutoSaveSuspended(false);
    }
  }, [isDirty, autoSaveSuspended]);

  // Re-arm when switching to a different product.
  useEffect(() => {
    setAutoSaveSuspended(false);
  }, [currentProductId]);

  // Load product if productId is provided and not "new"
  useEffect(() => {
    if (productId && productId !== "new" && productId !== currentProductId) {
      loadProduct(productId);
    }
  }, [productId, currentProductId, loadProduct]);

  // Load assessments when product is loaded
  useEffect(() => {
    if (currentProductId) {
      loadAssessments(currentProductId);
    }
  }, [currentProductId, loadAssessments]);

  // Recalculate analysis when state changes. The recalculate function from the
  // store is recreated when draft changes (since it closes over draft), so we
  // route through a ref to keep the effect dep set down to just `draft` and
  // debounce so rapid edits (typing predicates, dragging) don't run analyzeGraphState
  // synchronously on every keystroke.
  const recalculateRef = useRef(recalculate);
  useEffect(() => {
    recalculateRef.current = recalculate;
  }, [recalculate]);
  useEffect(() => {
    const handle = setTimeout(() => recalculateRef.current(), 100);
    return () => clearTimeout(handle);
  }, [draft]);

  // Auto-save effect
  useEffect(() => {
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
      saveTimeoutRef.current = null;
    }

    if (!isDirty || isSaving || !currentProductId || autoSaveSuspended) return;

    const hasIncompleteNodes = draft.nodes.some((n) => !n.object_type_id);
    if (hasIncompleteNodes) return;

    const hasIncompleteEdges = draft.edges.some(
      (e) => !e.edge_id || !e.from_node_id || !e.to_node_id
    );
    if (hasIncompleteEdges) return;

    saveTimeoutRef.current = setTimeout(async () => {
      setSaveStatus("saving");
      try {
        await save();
        setSaveStatus("saved");
        setTimeout(() => setSaveStatus("idle"), 3000);
      } catch (error) {
        console.error("Auto-save failed:", error);
        setSaveStatus("error");
        // Suspend retries until the next successful save (e.g. user clicks
        // a manual save action or fixes the underlying state).
        setAutoSaveSuspended(true);
      }
    }, 2000);

    return () => {
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
      }
    };
  }, [isDirty, isSaving, currentProductId, draft.nodes, draft.node_predicate_values, draft.edge_predicate_values, save, autoSaveSuspended]);

  // Format last saved time
  const formatLastSaved = () => {
    if (!lastSavedAt) return t("productEditor.footer.notSaved");
    const now = new Date();
    const diffMs = now.getTime() - lastSavedAt.getTime();
    const diffMins = Math.floor(diffMs / 60000);

    if (diffMins < 1) return t("productEditor.footer.savedJustNow");
    if (diffMins < 60) return t("productEditor.footer.savedMinutesAgo", { count: diffMins });
    return t("productEditor.footer.savedAt", { time: lastSavedAt.toLocaleTimeString() });
  };

  // Get save status display
  const getSaveStatusDisplay = () => {
    switch (saveStatus) {
      case "saving":
        return (
          <div className="flex items-center gap-1.5">
            <Loader2 className="w-3 h-3 animate-spin text-navy-400" />
            <span className="text-navy-400">{t("productEditor.footer.saving")}</span>
          </div>
        );
      case "saved":
        return (
          <div className="flex items-center gap-1.5">
            <CheckCircle className="w-3 h-3 text-green-500" />
            <span className="text-green-600">{t("productEditor.footer.saved")}</span>
          </div>
        );
      case "error":
        return <span className="text-crimson-500">{t("productEditor.footer.saveFailed")}</span>;
      default:
        return <span className="text-navy-400">{formatLastSaved()}</span>;
    }
  };

  const tabs = [
    { value: "overview", label: t("productEditor.tabs.overview"), icon: Settings },
    { value: "data", label: t("productEditor.tabs.configure") },
    { value: "graph", label: t("productEditor.tabs.simulation") },
    { value: "threats", label: t("productEditor.tabs.threats") },
    { value: "controls", label: t("productEditor.tabs.controls") },
    { value: "export", label: t("productEditor.tabs.export"), icon: Share2 },
  ];

  if (isLoadingProduct) {
    return (
      <div className="h-screen flex items-center justify-center bg-navy-50">
        <div className="text-navy-500">{t("productEditor.loading")}</div>
      </div>
    );
  }

  return (
    <div className="h-screen flex flex-col bg-navy-50">
      {/* Header */}
      <header className="bg-navy-900 flex-shrink-0">
        {/* Top row: back, title, status */}
        <div className="px-6 py-3 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <button
              onClick={() => navigate("/", { viewTransition: true })}
              className="flex items-center gap-1 text-navy-400 hover:text-white transition-colors text-sm"
            >
              <ChevronLeft className="w-4 h-4" />
              {t("productEditor.header.dashboard")}
            </button>
            <div className="w-px h-4 bg-navy-700" />
            <h1 className="text-base font-semibold text-white truncate max-w-md">
              {draftMetadata.name || t("productEditor.header.newProduct")}
            </h1>
          </div>

          <div className="flex items-center gap-3">
            {analysis && analysis.applicable_threats.length > 0 && (
              <div className="flex items-center gap-2">
                {(["critical", "high", "medium", "low"] as const).map((level) => {
                  const data = coverageByRiskLevel[level];
                  if (!data || data.total === 0) return null;
                  const colors = {
                    critical: {
                      dot: "bg-purple-500",
                      bg: "bg-purple-500/15",
                      border: "border-purple-500/30",
                      text: "text-purple-300",
                    },
                    high: {
                      dot: "bg-red-500",
                      bg: "bg-red-500/15",
                      border: "border-red-500/30",
                      text: "text-red-300",
                    },
                    medium: {
                      dot: "bg-amber-500",
                      bg: "bg-amber-500/15",
                      border: "border-amber-500/30",
                      text: "text-amber-300",
                    },
                    low: {
                      dot: "bg-blue-500",
                      bg: "bg-blue-500/15",
                      border: "border-blue-500/30",
                      text: "text-blue-300",
                    },
                  }[level];
                  return (
                    <span
                      key={level}
                      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium ${colors.bg} ${colors.border} ${colors.text}`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${colors.dot}`} />
                      {level.charAt(0).toUpperCase() + level.slice(1)} {data.covered}/{data.total}
                    </span>
                  );
                })}
                <span className="text-xs text-navy-400">
                  {Object.values(coverageByRiskLevel).reduce((s, v) => s + v.covered, 0)}/
                  {Object.values(coverageByRiskLevel).reduce((s, v) => s + v.total, 0)} {t("productEditor.header.covered")}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Tabs */}
        <div className="px-6 flex gap-0">
          {tabs.map((tab) => (
            <button
              key={tab.value}
              onClick={() => setActiveTab(tab.value)}
              className={`px-4 py-2.5 text-sm font-medium transition-colors relative ${
                activeTab === tab.value
                  ? "text-white"
                  : "text-navy-400 hover:text-navy-200"
              }`}
            >
              {tab.label}
              {activeTab === tab.value && (
                <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-crimson-500" />
              )}
            </button>
          ))}
        </div>
      </header>

      {/* Main content */}
      <main className="flex-1 min-h-0 overflow-hidden relative">
        {activeTab === "overview" && <OverviewPage />}
        {activeTab === "data" && <ConfigurePage />}
        {activeTab === "graph" && (
          <div className="absolute inset-0">
            <GraphCanvas />
          </div>
        )}
        {activeTab === "threats" && <ThreatsView />}
        {activeTab === "controls" && <ControlsView />}
        {activeTab === "export" && <ExportPage />}
      </main>

      {/* Status bar */}
      <footer className="bg-white border-t border-navy-200 px-6 py-1.5 flex items-center justify-between text-xs">
        <div>{getSaveStatusDisplay()}</div>
        <span className="text-navy-400">
          {t("productEditor.footer.id")} <span className="font-mono">{currentProductId || "new"}</span>
        </span>
      </footer>
    </div>
  );
}
