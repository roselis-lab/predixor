import type { Control } from "../../lib/types";
import { Shield } from "lucide-react";

interface ControlListProps {
  controls: Control[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

const CONTROL_TYPE_COLORS: Record<string, string> = {
  PREVENTIVE_HARD: "bg-navy-900 text-white",
  PREVENTIVE_SOFT: "bg-navy-800 text-white",
  DETECTIVE: "bg-navy-700 text-white",
  CORRECTIVE: "bg-crimson-600 text-white",
};

export function ControlList({ controls, selectedId, onSelect }: ControlListProps) {
  if (controls.length === 0) {
    return (
      <div className="p-4 text-center text-navy-400">
        No controls found
      </div>
    );
  }

  return (
    <div>
      {controls.map((control, index) => (
        <button
          key={control.control_id}
          onClick={() => onSelect(control.control_id)}
          className={`animate-fade-in-up w-full text-left p-4 border-b border-navy-200/60 transition-colors ${
            selectedId === control.control_id
              ? "bg-crimson-50 border-l-[3px] border-l-crimson-500"
              : "hover:bg-navy-50 border-l-[3px] border-l-transparent"
          }`}
          style={{ animationDelay: `${index * 50}ms` }}
        >
          <div className="flex items-start gap-3">
            <Shield className="w-4 h-4 text-navy-400 mt-0.5 flex-shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="font-semibold text-navy-900 truncate text-sm">
                {control.title}
              </div>
              <div className="flex items-center gap-2 mt-1">
                <span className="text-xs text-navy-400 font-mono">
                  {control.control_id}
                </span>
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${
                    CONTROL_TYPE_COLORS[control.control_type] ||
                    "bg-navy-100 text-navy-600"
                  }`}
                >
                  {control.control_type}
                </span>
              </div>
            </div>
          </div>
        </button>
      ))}
    </div>
  );
}
