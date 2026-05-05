import { useState, useRef, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Search, SlidersHorizontal, Check, ChevronDown } from "lucide-react";

const RISK_LEVELS = ["critical", "high", "medium", "low"] as const;
type RiskLevel = (typeof RISK_LEVELS)[number];

// Each level has its own active style + a subtle inactive "ghost" color hint
// so even in the off state you can tell which chip is which severity.
const LEVEL_STYLES: Record<RiskLevel, { active: string; idleDot: string }> = {
  critical: {
    active: "bg-red-600 text-white border-red-600 shadow-sm shadow-red-600/30",
    idleDot: "bg-red-600",
  },
  high: {
    active: "bg-orange-500 text-white border-orange-500 shadow-sm shadow-orange-500/30",
    idleDot: "bg-orange-500",
  },
  medium: {
    active: "bg-amber-400 text-amber-950 border-amber-400 shadow-sm shadow-amber-400/30",
    idleDot: "bg-amber-400",
  },
  low: {
    active: "bg-emerald-500 text-white border-emerald-500 shadow-sm shadow-emerald-500/30",
    idleDot: "bg-emerald-500",
  },
};

const SECTION_KEYS = [
  "description",
  "examples",
  "consequences",
  "cases",
] as const;

interface ThreatsToolbarProps {
  activeLevels: Set<string>;
  onLevelChange: (levels: Set<string>) => void;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  hiddenSections: Set<string>;
  onSectionToggle: (section: string) => void;
}

export function ThreatsToolbar({
  activeLevels,
  onLevelChange,
  searchQuery,
  onSearchChange,
  hiddenSections,
  onSectionToggle,
}: ThreatsToolbarProps) {
  const { t } = useTranslation();
  const [showSettings, setShowSettings] = useState(false);
  const settingsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showSettings) return;
    const handler = (e: MouseEvent) => {
      if (settingsRef.current && !settingsRef.current.contains(e.target as Node)) {
        setShowSettings(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [showSettings]);

  const allActive = activeLevels.size === RISK_LEVELS.length;

  const handleAllClick = () => {
    if (allActive) return;
    onLevelChange(new Set(RISK_LEVELS));
  };

  const handleLevelClick = (level: string) => {
    const next = new Set(activeLevels);
    if (next.has(level)) {
      next.delete(level);
      if (next.size === 0) return;
    } else {
      next.add(level);
    }
    onLevelChange(next);
  };

  const hiddenCount = hiddenSections.size;

  return (
    <div className="flex items-center gap-3 bg-white rounded-lg border border-navy-200 px-3 py-2 mb-4">
      {/* Risk level chips — colour-coded so severity is unambiguous */}
      <div className="flex items-center gap-1.5">
        <button
          onClick={handleAllClick}
          className={`text-xs px-2.5 py-1 rounded-md font-semibold border transition-all ${
            allActive
              ? "bg-navy-900 text-white border-navy-900"
              : "bg-white border-navy-200 text-navy-600 hover:bg-navy-50 hover:border-navy-300"
          }`}
        >
          {t("productEditor.threatsToolbar.all")}
        </button>
        {RISK_LEVELS.map((level) => {
          const styles = LEVEL_STYLES[level];
          const active = activeLevels.has(level);
          return (
            <button
              key={level}
              onClick={() => handleLevelClick(level)}
              aria-pressed={active}
              className={`group flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-md font-semibold capitalize border transition-all ${
                active
                  ? styles.active
                  : "bg-white border-navy-200 text-navy-600 hover:bg-navy-50 hover:border-navy-300"
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  active ? "bg-white/90" : styles.idleDot
                }`}
              />
              {t(`productEditor.threatCard.${level}`)}
            </button>
          );
        })}
      </div>

      {/* Search */}
      <div className="flex-1 relative">
        <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-navy-400" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder={t("productEditor.threatsToolbar.search")}
          className="w-full pl-8 pr-3 py-1.5 text-sm border border-navy-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-navy-300 bg-navy-50 placeholder:text-navy-400"
        />
      </div>

      {/* Display settings — explicit button, not a mystery icon */}
      <div className="relative" ref={settingsRef}>
        <button
          onClick={() => setShowSettings(!showSettings)}
          aria-expanded={showSettings}
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold border transition-all ${
            showSettings
              ? "bg-navy-900 text-white border-navy-900"
              : "bg-white border-navy-200 text-navy-700 hover:bg-navy-50 hover:border-navy-300"
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span>{t("productEditor.threatsToolbar.display")}</span>
          {hiddenCount > 0 && (
            <span className={`inline-flex items-center justify-center min-w-[16px] h-4 px-1 rounded-full text-[9px] font-bold tabular-nums ${
              showSettings ? "bg-white/20 text-white" : "bg-amber-100 text-amber-800"
            }`}>
              {hiddenCount}
            </span>
          )}
          <ChevronDown className={`w-3 h-3 transition-transform ${showSettings ? "rotate-180" : ""}`} />
        </button>

        {showSettings && (
          <div className="absolute right-0 top-full mt-1.5 bg-white border border-navy-200 rounded-lg shadow-lg py-1.5 w-60 z-50 animate-fade-in-up">
            <div className="px-3 pt-1.5 pb-2 text-[10px] font-bold text-navy-500 uppercase tracking-widest">
              {t("productEditor.threatsToolbar.sectionVisibility")}
            </div>
            {SECTION_KEYS.map((section) => {
              const visible = !hiddenSections.has(section);
              return (
                <button
                  key={section}
                  onClick={() => onSectionToggle(section)}
                  className="w-full flex items-center gap-2.5 px-3 py-1.5 text-sm text-navy-700 hover:bg-navy-50 transition-colors"
                >
                  <span
                    className={`w-4 h-4 rounded border flex items-center justify-center flex-shrink-0 transition-colors ${
                      visible
                        ? "bg-navy-800 border-navy-800"
                        : "border-navy-300 bg-white"
                    }`}
                  >
                    {visible && <Check className="w-3 h-3 text-white" strokeWidth={3} />}
                  </span>
                  <span className={visible ? "" : "text-navy-400"}>
                    {t(`productEditor.threatsToolbar.${section}`)}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
