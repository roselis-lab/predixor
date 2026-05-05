// predixor/src/components/ThreatsDashboard.tsx
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useGraphStore } from "../lib/store";
import {
  AlertTriangle,
  Shield,
  AlertCircle,
  CheckCircle,
} from "lucide-react";

export function ThreatsDashboard() {
  const { t } = useTranslation();
  const { analysis, controlImplementations, draft, threats, controls } = useGraphStore();

  // Calculate coverage based on ALL required controls from analysis
  const { implementedCount, neglectedCount, pendingCount, coverage } = useMemo(() => {
    if (!analysis) {
      return { totalControlsNeeded: 0, implementedCount: 0, neglectedCount: 0, pendingCount: 0, coverage: 0 };
    }

    const requiredControls = new Set<string>();
    for (const at of analysis.applicable_threats) {
      for (const ctrlId of at.required_controls) {
        const key = `${ctrlId}:${at.target_kind}:${at.target_id || "system"}`;
        requiredControls.add(key);
      }
    }

    const total = requiredControls.size;

    const implLookup = new Map<string, string>();
    for (const ci of controlImplementations) {
      const key = `${ci.control_id}:${ci.target_kind}:${ci.target_id || "system"}`;
      implLookup.set(key, ci.status);
    }

    let implemented = 0;
    let neglected = 0;
    let pending = 0;

    for (const key of requiredControls) {
      const status = implLookup.get(key) || "not_implemented";
      if (status === "implemented") {
        implemented++;
      } else if (status === "neglected") {
        neglected++;
      } else {
        pending++;
      }
    }

    const cov = total > 0 ? Math.round((implemented / total) * 100) : 0;

    return { implementedCount: implemented, neglectedCount: neglected, pendingCount: pending, coverage: cov };
  }, [analysis, controlImplementations]);

  if (!analysis) return null;

  const applicableThreats = analysis.summary.applicable_threat_count;

  // Architecture stats
  const nodeCount = draft.nodes.length;
  const edgeCount = draft.edges.length;
  const predicateCount = draft.node_predicate_values.length + draft.edge_predicate_values.length;

  return (
    <div className="bg-white rounded-lg border border-navy-200 mb-4 overflow-hidden">
      {/* Stats Row */}
      <div className="grid grid-cols-5 divide-x divide-navy-100">
        <div className="p-4 text-center">
          <div className="flex items-center justify-center gap-2 mb-1">
            <AlertTriangle className="w-4 h-4 text-amber-500" />
            <span className="text-2xl font-bold text-navy-900">{applicableThreats}</span>
          </div>
          <div className="text-xs text-navy-600 font-medium">{t("productEditor.dashboard.threats")}</div>
          <div className="text-xs text-navy-400">{t("productEditor.dashboard.ofTotal", { count: threats.length })}</div>
        </div>

        <div className="p-4 text-center">
          <div className="flex items-center justify-center gap-2 mb-1">
            <Shield className={`w-4 h-4 ${
              coverage >= 80 ? "text-green-500" :
              coverage >= 50 ? "text-amber-500" :
              "text-crimson-500"
            }`} />
            <span className={`text-2xl font-bold ${
              coverage >= 80 ? "text-green-600" :
              coverage >= 50 ? "text-amber-600" :
              "text-crimson-600"
            }`}>
              {coverage}%
            </span>
          </div>
          <div className="text-xs text-navy-600 font-medium">{t("productEditor.dashboard.coverage")}</div>
          <div className="text-xs text-navy-400">{t("productEditor.dashboard.securityPosture")}</div>
        </div>

        <div className="p-4 text-center">
          <div className="flex items-center justify-center gap-2 mb-1">
            <CheckCircle className="w-4 h-4 text-green-500" />
            <span className="text-2xl font-bold text-green-600">{implementedCount}</span>
          </div>
          <div className="text-xs text-navy-600 font-medium">{t("productEditor.dashboard.implemented")}</div>
          <div className="text-xs text-navy-400">{t("productEditor.dashboard.controlsActive")}</div>
        </div>

        <div className="p-4 text-center">
          <div className="flex items-center justify-center gap-2 mb-1">
            <AlertCircle className="w-4 h-4 text-crimson-500" />
            <span className="text-2xl font-bold text-crimson-600">{neglectedCount + pendingCount}</span>
          </div>
          <div className="text-xs text-navy-600 font-medium">{t("productEditor.dashboard.gaps")}</div>
          <div className="text-xs text-navy-400">{t("productEditor.dashboard.neglectedPending", { neglected: neglectedCount, pending: pendingCount })}</div>
        </div>

        <div className="p-4 text-center">
          <div className="flex items-center justify-center gap-2 mb-1">
            <Shield className="w-4 h-4 text-navy-400" />
            <span className="text-2xl font-bold text-navy-700">{Math.max(0, 100 - coverage)}</span>
          </div>
          <div className="text-xs text-navy-600 font-medium">{t("productEditor.dashboard.risk")}</div>
          <div className="text-xs text-navy-400">{t("productEditor.dashboard.lowerBetter")}</div>
        </div>
      </div>

      {/* Context Row */}
      <div className="flex items-center justify-between px-4 py-2 bg-navy-50 border-t border-navy-100 text-xs">
        <div className="flex items-center gap-4 text-navy-500">
          <span>{t("productEditor.dashboard.nodes", { count: nodeCount })}</span>
          <span>{t("productEditor.dashboard.edges", { count: edgeCount })}</span>
          <span>{t("productEditor.dashboard.predicates", { count: predicateCount })}</span>
          <span>{t("productEditor.dashboard.controlsInLibrary", { count: controls.length })}</span>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1">
            <div className="w-2 h-2 rounded-full bg-green-500"></div>
            <span className="text-navy-500">{t("productEditor.dashboard.implemented")}</span>
          </div>
          <div className="flex items-center gap-1">
            <div className="w-2 h-2 rounded-full bg-crimson-500"></div>
            <span className="text-navy-500">{t("productEditor.dashboard.neglected")}</span>
          </div>
          <div className="flex items-center gap-1">
            <div className="w-2 h-2 rounded-full bg-navy-300"></div>
            <span className="text-navy-500">{t("productEditor.dashboard.pending")}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
