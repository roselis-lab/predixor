// predixor/src/components/ImpactSummary.tsx

import { useGraphStore } from "../lib/store";

export function ImpactSummary() {
  const { analysis } = useGraphStore();

  if (!analysis) {
    return (
      <div className="bg-muted/30 rounded-lg p-3 text-sm text-muted-foreground">
        No analysis available. Configure predicates to see impact.
      </div>
    );
  }

  const { summary } = analysis;

  return (
    <div className="bg-card border border-border rounded-lg p-3">
      <div className="flex items-center gap-6 text-sm">
        <SummaryItem
          label="Applicable Threats"
          value={summary.applicable_threat_count}
          variant={summary.applicable_threat_count > 0 ? "warning" : "success"}
        />
        <SummaryItem
          label="Deployable Controls"
          value={summary.deployable_controls}
          variant="info"
        />
        <SummaryItem
          label="Gaps"
          value={summary.gaps}
          variant={summary.gaps > 0 ? "danger" : "success"}
        />
      </div>
    </div>
  );
}

interface SummaryItemProps {
  label: string;
  value: number;
  variant: "success" | "warning" | "danger" | "info";
}

function SummaryItem({ label, value, variant }: SummaryItemProps) {
  const colorClasses = {
    success: "text-green-600 bg-green-100",
    warning: "text-yellow-600 bg-yellow-100",
    danger: "text-red-600 bg-red-100",
    info: "text-blue-600 bg-blue-100",
  };

  return (
    <div className="flex items-center gap-2">
      <span className="text-muted-foreground">{label}:</span>
      <span
        className={`px-2 py-0.5 rounded font-medium ${colorClasses[variant]}`}
      >
        {value}
      </span>
    </div>
  );
}
