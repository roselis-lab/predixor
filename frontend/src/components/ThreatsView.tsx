// predixor/src/components/ThreatsView.tsx
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import { useGraphStore } from "../lib/store";
import { ThreatsDashboard } from "./ThreatsDashboard";
import { ThreatCard } from "./ThreatCard";
import { ThreatsToolbar } from "./ThreatsToolbar";
import { ControlDetailPanel } from "./ControlDetailPanel";
import { Loader2, Shield, AlertTriangle, FileWarning } from "lucide-react";
import type { ThreatAssessmentEnhanced, ApplicableCaseEnhancedResponse } from "../lib/api-client";

export function ThreatsView() {
  const { t } = useTranslation();
  const {
    draft,
    threats,
    controls,
    currentAssessmentId,
    analysis,
    isAnalyzing,
    controlImplementations,
    loadControlImplementations,
    setControlImplementationStatus,
  } = useGraphStore();

  // Selected control for side panel
  const [selectedControl, setSelectedControl] = useState<{
    control_id: string;
    title: string;
    description?: string;
    control_type: string;
    requirement_level: string;
    target_kind: string;
    target_id: string | null;
    target_name?: string;
  } | null>(null);

  const [searchParams] = useSearchParams();
  const focusThreatId = searchParams.get("focus");

  // Filter state
  const [activeLevels, setActiveLevels] = useState<Set<string>>(
    () => new Set(["critical", "high", "medium", "low"])
  );
  const [searchQuery, setSearchQuery] = useState(focusThreatId ?? "");
  const [hiddenSections, setHiddenSections] = useState<Set<string>>(new Set());

  // When `?focus=ID` arrives (e.g. user clicked a threat card on the canvas),
  // push that into the search box. Don't fight the user's manual edits afterwards.
  const lastAppliedFocusRef = useRef<string | null>(null);
  useEffect(() => {
    if (focusThreatId && lastAppliedFocusRef.current !== focusThreatId) {
      setSearchQuery(focusThreatId);
      lastAppliedFocusRef.current = focusThreatId;
    }
  }, [focusThreatId]);

  const handleSectionToggle = (section: string) => {
    setHiddenSections((prev) => {
      const next = new Set(prev);
      if (next.has(section)) {
        next.delete(section);
      } else {
        next.add(section);
      }
      return next;
    });
  };

  // Load control implementations when assessment changes
  useEffect(() => {
    if (currentAssessmentId) {
      loadControlImplementations();
    }
  }, [currentAssessmentId, loadControlImplementations]);

  // Build control status and notes lookup
  const controlStatusMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const ci of controlImplementations) {
      map[ci.control_id] = ci.status;
    }
    return map;
  }, [controlImplementations]);

  const controlNotesMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const ci of controlImplementations) {
      if (ci.assessor_notes) {
        map[ci.control_id] = ci.assessor_notes;
      }
    }
    return map;
  }, [controlImplementations]);

  // Handler for saving control status
  const handleControlSave = async (status: string, notes: string) => {
    if (!selectedControl || !currentAssessmentId) return;

    await setControlImplementationStatus(
      selectedControl.control_id,
      selectedControl.target_kind,
      selectedControl.target_id,
      status,
      notes
    );

    loadControlImplementations();
  };

  // Convert analysis to enhanced threats with full library data
  const enhancedThreats = useMemo((): ThreatAssessmentEnhanced[] => {
    if (!analysis || !threats.length) return [];

    const threatLookup = new Map(threats.map((t) => [t.threat_id, t]));
    const controlLookup = new Map(controls.map((c) => [c.control_id, c]));
    const nodeLookup = new Map(draft.nodes.map((n) => [n.node_id, n]));
    const edgeLookup = new Map(draft.edges.map((e) => [e.edge_id, e]));

    const resolveTargetName = (kind: string, id: string): string => {
      if (kind === "edge") {
        const edge = edgeLookup.get(id);
        if (!edge) return id;
        if (edge.name) return edge.name;
        const fromName = nodeLookup.get(edge.from_node_id)?.name || edge.from_node_id;
        const toName = nodeLookup.get(edge.to_node_id)?.name || edge.to_node_id;
        return `${fromName} → ${toName}`;
      }
      return nodeLookup.get(id)?.name || id;
    };

    const threatMap = new Map<string, ThreatAssessmentEnhanced>();

    for (const at of analysis.applicable_threats) {
      const threatInfo = threatLookup.get(at.threat_id);

      if (!threatMap.has(at.threat_id)) {
        const consequencesObj = threatInfo?.consequences
          ? (typeof threatInfo.consequences === "string"
              ? threatInfo.consequences
              : threatInfo.consequences)
          : undefined;

        threatMap.set(at.threat_id, {
          threat_id: at.threat_id,
          title: threatInfo?.title || at.threat_id,
          description: threatInfo?.description,
          examples: threatInfo?.examples,
          consequences: consequencesObj,
          applicable_cases: [],
          risk_level: calculateRiskLevel(threatInfo, at.required_controls),
          coverage_percent: 0,
        });
      }

      const threat = threatMap.get(at.threat_id)!;

      const targetName = resolveTargetName(at.target_kind, at.target_id);

      const enrichedControls = at.required_controls.map((cid) => {
        const ctrl = controlLookup.get(cid);
        return {
          control_id: cid,
          title: ctrl?.title || cid,
          description: ctrl?.description,
          control_type: ctrl?.control_type || "unknown",
          requirement_level: ctrl?.requirement_level || "MANDATORY",
        };
      });

      const caseInfo = threatInfo?.cases.find((c) => c.case_id === at.case_id);

      const applicableCase: ApplicableCaseEnhancedResponse = {
        case_id: at.case_id,
        description: caseInfo?.description,
        target_kind: at.target_kind,
        target_ids: [at.target_id],
        target_names: [targetName],
        required_controls: enrichedControls,
        resolved_applicability: caseInfo?.resolved_applicability,
        matched_conditions: at.matched_conditions || [],
      };

      threat.applicable_cases.push(applicableCase);
    }

    return Array.from(threatMap.values());
  }, [analysis, threats, controls, draft.nodes, t]);

  // Sort threats by risk level
  const sortedThreats = useMemo(() => {
    const riskOrder = { critical: 0, high: 1, medium: 2, low: 3 };
    return [...enhancedThreats].sort(
      (a, b) =>
        (riskOrder[a.risk_level as keyof typeof riskOrder] || 2) -
        (riskOrder[b.risk_level as keyof typeof riskOrder] || 2)
    );
  }, [enhancedThreats]);

  // Filter threats by level and search
  const filteredThreats = useMemo(() => {
    return sortedThreats.filter((t) => {
      if (!activeLevels.has(t.risk_level)) return false;
      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        if (
          !t.title.toLowerCase().includes(q) &&
          !t.threat_id.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [sortedThreats, activeLevels, searchQuery]);

  // No assessment state
  if (!currentAssessmentId) {
    return (
      <div className="h-full flex items-center justify-center bg-navy-50">
        <div className="text-center max-w-md p-8">
          <div className="w-12 h-12 mx-auto mb-4 rounded-full bg-white border border-navy-200 flex items-center justify-center">
            <FileWarning className="w-6 h-6 text-navy-400" />
          </div>
          <h3 className="text-lg font-semibold text-navy-900 mb-2">{t("productEditor.threats.noAssessment")}</h3>
          <p className="text-sm text-navy-500 mb-4">
            {t("productEditor.threats.noAssessmentDesc")}
          </p>
          <div className="text-xs text-navy-500 bg-white border border-navy-200 rounded p-3">
            <p>{t("productEditor.threats.noAssessmentCreate")}</p>
          </div>
        </div>
      </div>
    );
  }

  // Loading state
  if (isAnalyzing) {
    return (
      <div className="h-full flex items-center justify-center bg-navy-50">
        <div className="text-center">
          <Loader2 className="w-8 h-8 animate-spin text-crimson-500 mx-auto mb-3" />
          <p className="text-sm text-navy-500">{t("productEditor.threats.analyzing")}</p>
        </div>
      </div>
    );
  }

  // No threats state
  if (!analysis || sortedThreats.length === 0) {
    return (
      <div className="h-full flex items-center justify-center bg-navy-50">
        <div className="text-center max-w-md p-8">
          <div className="w-12 h-12 mx-auto mb-4 rounded-full bg-green-50 border border-green-200 flex items-center justify-center">
            <Shield className="w-6 h-6 text-green-500" />
          </div>
          <h3 className="text-lg font-semibold text-navy-900 mb-2">{t("productEditor.threats.noThreats")}</h3>
          <p className="text-sm text-navy-500 mb-4">
            {t("productEditor.threats.noThreatsDesc")}
          </p>
          <div className="text-xs text-navy-500 bg-white border border-navy-200 rounded p-3">
            <p>{t("productEditor.threats.noThreatsHint")}</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full overflow-auto bg-navy-50 p-5">
      {/* Header */}
      <div className="mb-5">
        <div className="flex items-center gap-2 mb-1">
          <AlertTriangle className="w-5 h-5 text-amber-500" />
          <h1 className="text-lg font-semibold text-navy-900">{t("productEditor.threats.title")}</h1>
        </div>
        <p className="text-sm text-navy-500 ml-7">
          {t("productEditor.threats.threatsApplicable", { count: sortedThreats.length })}
        </p>
      </div>

      {/* Toolbar */}
      <ThreatsToolbar
        activeLevels={activeLevels}
        onLevelChange={setActiveLevels}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        hiddenSections={hiddenSections}
        onSectionToggle={handleSectionToggle}
      />

      {/* Dashboard */}
      <ThreatsDashboard />

      {/* Threat List */}
      <div className="space-y-4">
        {filteredThreats.map((threat) => (
          <div
            key={threat.threat_id}
            ref={(el) => {
              if (el && focusThreatId && threat.threat_id === focusThreatId) {
                // Scroll once when the URL focus first matches a rendered card.
                el.scrollIntoView({ behavior: "smooth", block: "start" });
              }
            }}
          >
            <ThreatCard
              threat={threat}
              controlImplementations={controlStatusMap}
              onControlClick={setSelectedControl}
              hiddenSections={hiddenSections}
              defaultExpanded={threat.threat_id === focusThreatId}
            />
          </div>
        ))}
      </div>

      {/* Control Detail Panel */}
      {selectedControl && (
        <ControlDetailPanel
          controlId={selectedControl.control_id}
          controlTitle={selectedControl.title}
          controlDescription={selectedControl.description}
          controlType={selectedControl.control_type}
          requirementLevel={selectedControl.requirement_level}
          targetKind={selectedControl.target_kind as "node" | "edge" | "system"}
          targetId={selectedControl.target_id}
          targetName={selectedControl.target_name}
          currentStatus={controlStatusMap[selectedControl.control_id] || "not_implemented"}
          currentNotes={controlNotesMap[selectedControl.control_id] || ""}
          onClose={() => setSelectedControl(null)}
          onSave={handleControlSave}
        />
      )}
    </div>
  );
}

// Helper: Calculate risk level
function calculateRiskLevel(
  threat: { consequences?: unknown } | undefined,
  requiredControls: string[]
): "critical" | "high" | "medium" | "low" {
  if (!threat) return "medium";

  const consequenceStr = typeof threat.consequences === "string"
    ? threat.consequences.toLowerCase()
    : "";

  if (
    consequenceStr.includes("rce") ||
    consequenceStr.includes("remote code") ||
    consequenceStr.includes("complete compromise") ||
    requiredControls.length >= 5
  ) {
    return "critical";
  }

  if (
    consequenceStr.includes("injection") ||
    consequenceStr.includes("unauthorized access") ||
    consequenceStr.includes("credential") ||
    requiredControls.length >= 3
  ) {
    return "high";
  }

  if (requiredControls.length <= 1) {
    return "low";
  }

  return "medium";
}
