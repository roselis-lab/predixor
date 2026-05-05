// predixor/src/components/ControlsPanel.tsx

import { useMemo } from "react";
import { useGraphStore } from "../lib/store";
import { Badge } from "./ui/badge";

interface ControlsPanelProps {
  onClose: () => void;
}

export function ControlsPanel({ onClose }: ControlsPanelProps) {
  const { controls, analysis, threats } = useGraphStore();

  // Build reverse mapping: control -> threats it covers
  const controlThreatsMap = useMemo(() => {
    const map = new Map<string, {
      control: typeof controls[0];
      coveredThreats: Array<{ threat_id: string; case_id: string; title: string }>;
      prerequisiteMet: boolean;
    }>();

    for (const control of controls) {
      const status = analysis?.controls_status.find(c => c.control_id === control.control_id);
      const coveredThreats = (status?.covers_threats || []).map(key => {
        const [threat_id, case_id] = key.split(":");
        const threat = threats.find(t => t.threat_id === threat_id);
        return { threat_id, case_id, title: threat?.title || threat_id };
      });

      map.set(control.control_id, {
        control,
        coveredThreats,
        prerequisiteMet: status?.prerequisite_met ?? false,
      });
    }

    return map;
  }, [controls, analysis, threats]);

  // Get requirement level color
  const getRequirementLevelColor = (requirementLevel?: string) => {
    switch (requirementLevel) {
      case "MANDATORY": return "bg-red-100 text-red-700";
      case "RECOMMENDED": return "bg-blue-100 text-blue-700";
      default: return "bg-gray-100 text-gray-700";
    }
  };

  return (
    <div className="w-72 flex-shrink-0 border-l border-border bg-card flex flex-col">
      <div className="p-4 border-b border-border flex items-center justify-between">
        <h3 className="font-semibold text-sm">Controls</h3>
        <button
          type="button"
          onClick={onClose}
          className="text-muted-foreground hover:text-foreground"
        >
          x
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {controls.length === 0 ? (
          <div className="text-xs text-muted-foreground">No controls loaded</div>
        ) : (
          Array.from(controlThreatsMap.values()).map(({ control, coveredThreats, prerequisiteMet }) => (
            <div
              key={control.control_id}
              className="p-3 rounded-lg border border-border bg-muted/20"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="font-medium text-xs">{control.title || control.control_id}</div>
                <Badge
                  variant="outline"
                  className={`text-xs ${getRequirementLevelColor(control.requirement_level)}`}
                >
                  {control.requirement_level}
                </Badge>
              </div>

              <div className="text-xs text-muted-foreground mt-1 line-clamp-2">
                {control.control_id}
              </div>

              <div className="flex items-center gap-2 mt-2">
                <div className={`w-2 h-2 rounded-full ${prerequisiteMet ? "bg-green-500" : "bg-red-500"}`} />
                <span className="text-xs text-muted-foreground">
                  {prerequisiteMet ? "Prerequisites met" : "Prerequisites not met"}
                </span>
              </div>

              {coveredThreats.length > 0 && (
                <div className="mt-2 pt-2 border-t border-border">
                  <div className="text-xs text-muted-foreground mb-1">
                    Covers {coveredThreats.length} threat(s):
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {coveredThreats.slice(0, 5).map(({ threat_id, case_id }) => (
                      <Badge key={`${threat_id}:${case_id}`} variant="secondary" className="text-xs">
                        {threat_id}
                      </Badge>
                    ))}
                    {coveredThreats.length > 5 && (
                      <span className="text-xs text-muted-foreground">
                        +{coveredThreats.length - 5} more
                      </span>
                    )}
                  </div>
                </div>
              )}

              <div className="mt-2 flex gap-1">
                <Badge variant="outline" className="text-xs">
                  {control.control_type}
                </Badge>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
