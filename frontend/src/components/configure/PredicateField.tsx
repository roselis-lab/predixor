// frontend/src/components/configure/PredicateField.tsx
import { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import type { PredicateDefinition } from "../../lib/types";
import type { AlternativeImpact } from "../../lib/predicate-delta";
import { EditableTextField } from "../ui/EditableTextField";
import { ImpactTable } from "./ImpactTable";

interface PredicateFieldProps {
  predicate: PredicateDefinition;
  value: boolean | string | undefined;
  onChange: (value: boolean | string | undefined) => void;
  impacts?: AlternativeImpact[] | null;
  source?: string;
  onSourceChange?: (source: string | undefined) => void;
  highlightValue?: boolean | string;
}

function ImpactDisclosure({
  predicate,
  value,
  impacts,
  onChange,
  highlightValue,
}: {
  predicate: PredicateDefinition;
  value: boolean | string | undefined;
  impacts: AlternativeImpact[] | null | undefined;
  onChange: (v: boolean | string | undefined) => void;
  highlightValue?: boolean | string;
}) {
  const [showImpact, setShowImpact] = useState(false);

  useEffect(() => {
    if (highlightValue !== undefined) setShowImpact(true);
  }, [highlightValue]);

  const predicateImpacts = impacts?.filter((i) => i.predicateKey === predicate.key) ?? null;

  return (
    <div className="mt-2">
      <button
        type="button"
        onClick={() => setShowImpact((v) => !v)}
        className="text-[11px] text-navy-500 hover:text-crimson-600 font-medium flex items-center gap-1"
        aria-expanded={showImpact}
      >
        <span>{showImpact ? "▼" : "▶"}</span>
        <span>Влияние</span>
      </button>
      {showImpact && (
        <div className="mt-1 ml-3 pl-2 border-l border-navy-100">
          <ImpactTable
            predicate={predicate}
            currentValue={value}
            impacts={predicateImpacts}
            onPickValue={(v) => onChange(v)}
            highlightValue={highlightValue}
          />
        </div>
      )}
    </div>
  );
}

export function PredicateField({
  predicate,
  value,
  onChange,
  impacts,
  source,
  onSourceChange,
  highlightValue,
}: PredicateFieldProps) {
  const { t } = useTranslation();
  const label = predicate.title || predicate.key;
  const hasDescription =
    predicate.description && predicate.description.trim() !== "";

  const hasValue = value !== undefined;
  const sourceField = onSourceChange && hasValue ? (
    <EditableTextField
      variant="bordered"
      value={source}
      onCommit={onSourceChange}
      placeholder={t("productEditor.configure.sourcePlaceholder")}
      ariaLabel={`${t("productEditor.configure.sourceLabel")}: ${label}`}
    />
  ) : (
    source ? (
      <div className="text-xs text-navy-500 mt-1 leading-relaxed border-l-2 border-navy-200 pl-2">
        {source}
      </div>
    ) : null
  );

  if (predicate.type === "boolean") {
    const isOn = value === true;
    const isOff = value === false;
    const isUnset = value === undefined;

    function cycleBoolean() {
      if (isUnset) onChange(true);
      else if (isOn) onChange(false);
      else onChange(undefined);
    }

    const bgClass = isOn
      ? "bg-crimson-600"
      : isOff
      ? "bg-navy-400"
      : "border-2 border-dashed border-navy-300 bg-white";
    const dotLeft = isOn ? "left-[18px]" : isOff ? "left-[2px]" : "left-[9px]";
    const dotClass = isUnset ? "bg-navy-300" : "bg-white";

    return (
      <div className="py-3 px-4">
        <div className="flex justify-between items-start gap-3">
          <div className="flex-1 min-w-0">
            <span className="text-[13px] font-semibold text-navy-800">
              {label}
            </span>
            {hasDescription && (
              <p className="text-xs text-navy-400 mt-1 leading-relaxed">
                {predicate.description}
              </p>
            )}
            {sourceField}
          </div>
          <button
            type="button"
            onClick={cycleBoolean}
            title={isUnset ? "Not set — click to set true" : isOn ? "True — click to set false" : "False — click to clear"}
            className="pt-0.5 shrink-0"
          >
            <div className={`w-[36px] h-[20px] rounded-full relative transition-colors duration-150 ${bgClass}`}>
              <div className={`absolute top-[2px] w-[16px] h-[16px] rounded-full shadow-sm transition-all duration-150 ${dotLeft} ${dotClass}`} />
            </div>
          </button>
        </div>
        <ImpactDisclosure
          predicate={predicate}
          value={value}
          impacts={impacts}
          onChange={onChange}
          highlightValue={highlightValue}
        />
      </div>
    );
  }

  if (predicate.type === "enum" && predicate.allowed_values) {
    return (
      <div className="py-3 px-4">
        <div className="mb-2">
          <span className="text-[13px] font-semibold text-navy-800">
            {label}
          </span>
          {hasDescription && (
            <p className="text-xs text-navy-400 mt-1 leading-relaxed">
              {predicate.description}
            </p>
          )}
          {sourceField}
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => onChange("")}
            className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-all duration-150 ${
              !value
                ? "bg-crimson-50 border-crimson-300 text-crimson-700"
                : "bg-white border-navy-200 text-navy-600 hover:border-navy-300 hover:text-navy-800"
            }`}
          >
            Not set
          </button>
          {predicate.allowed_values.map((val) => {
            const displayText = predicate.value_descriptions?.[val] || val;
            const isSelected = (value as string) === val;
            const isHighlighted = highlightValue === val;
            return (
              <button
                key={val}
                type="button"
                onClick={() => onChange(val)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-all duration-150 ${
                  isSelected
                    ? "bg-crimson-50 border-crimson-300 text-crimson-700"
                    : "bg-white border-navy-200 text-navy-600 hover:border-navy-300 hover:text-navy-800"
                }${isHighlighted ? " ring-2 ring-crimson-500" : ""}`}
              >
                {displayText}
              </button>
            );
          })}
        </div>
        <ImpactDisclosure
          predicate={predicate}
          value={value}
          impacts={impacts}
          onChange={onChange}
          highlightValue={highlightValue}
        />
      </div>
    );
  }

  return null;
}
