import type { Threat } from "../../lib/types";
import { AlertTriangle } from "lucide-react";

interface ThreatListProps {
  threats: Threat[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

export function ThreatList({ threats, selectedId, onSelect }: ThreatListProps) {
  if (threats.length === 0) {
    return (
      <div className="p-4 text-center text-navy-400">
        No threats found
      </div>
    );
  }

  return (
    <div>
      {threats.map((threat, index) => (
        <button
          key={threat.threat_id}
          onClick={() => onSelect(threat.threat_id)}
          className={`animate-fade-in-up w-full text-left p-4 border-b border-navy-200/60 transition-colors ${
            selectedId === threat.threat_id
              ? "bg-crimson-50 border-l-[3px] border-l-crimson-500"
              : "hover:bg-navy-50 border-l-[3px] border-l-transparent"
          }`}
          style={{ animationDelay: `${index * 50}ms` }}
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-4 h-4 text-crimson-500 mt-0.5 flex-shrink-0" />
            <div className="min-w-0">
              <div className="font-semibold text-navy-900 truncate text-sm">
                {threat.title}
              </div>
              <div className="text-xs text-navy-400 mt-1 font-mono">
                {threat.threat_id} · {threat.cases.length} cases
              </div>
            </div>
          </div>
        </button>
      ))}
    </div>
  );
}
