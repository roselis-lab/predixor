import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronRight, Download, Upload, RefreshCw, Save } from "lucide-react";
import {
  styleGuideApi,
  type CoverageReport,
  type StyleGuideField,
  type StyleGuideFull,
} from "../../lib/style-guide-api";

const ENTITY_ORDER = ["predicate", "threat", "threat_case", "control"] as const;

const ENTITY_LABELS: Record<string, string> = {
  predicate: "Predicates",
  threat: "Threats",
  threat_case: "Threat cases",
  control: "Controls",
};

function completenessColor(pct: number): string {
  if (pct >= 67) return "bg-green-500";
  if (pct >= 34) return "bg-yellow-500";
  return "bg-red-500";
}

function completenessFor(coverage: CoverageReport, entity: string, field: string): number {
  const ent = coverage.entities.find((e) => e.entity_type === entity);
  return ent?.fields.find((f) => f.field_name === field)?.completeness ?? 0;
}

export function StyleGuideView() {
  const [guide, setGuide] = useState<StyleGuideFull | null>(null);
  const [coverage, setCoverage] = useState<CoverageReport | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set(["predicate"]));
  const [selected, setSelected] = useState<{ entity: string; field: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const importInput = useRef<HTMLInputElement>(null);

  async function reload() {
    const [g, c] = await Promise.all([styleGuideApi.getFull(), styleGuideApi.coverage()]);
    setGuide(g);
    setCoverage(c);
  }

  useEffect(() => {
    reload().catch((e) => setError(String(e)));
  }, []);

  function toggleEntity(et: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      next.has(et) ? next.delete(et) : next.add(et);
      return next;
    });
  }

  const selectedField: StyleGuideField | null = useMemo(() => {
    if (!guide || !selected) return null;
    return guide.entities[selected.entity]?.fields[selected.field] ?? null;
  }, [guide, selected]);

  async function handleSync() {
    setBusy(true);
    setError(null);
    try {
      await styleGuideApi.sync();
      await reload();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  async function handleExport() {
    setBusy(true);
    setError(null);
    try {
      const text = await styleGuideApi.exportYaml();
      const blob = new Blob([text], { type: "application/x-yaml" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "style-guide.yaml";
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  async function handleImport(file: File) {
    setBusy(true);
    setError(null);
    try {
      const text = await file.text();
      await styleGuideApi.importYaml(text, "merge");
      await reload();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex h-full">
      {/* Left rail: entity list */}
      <div className="w-80 border-r border-navy-200 bg-navy-50 flex flex-col flex-shrink-0">
        <div className="px-4 py-3 border-b border-navy-200 flex items-center gap-2">
          <button
            onClick={() => importInput.current?.click()}
            disabled={busy}
            className="flex items-center gap-1 px-2 py-1 bg-navy-800 text-white text-xs rounded hover:bg-navy-700 disabled:opacity-50"
            title="Import YAML"
          >
            <Upload className="w-3.5 h-3.5" />
            Import
          </button>
          <input
            ref={importInput}
            type="file"
            accept=".yaml,.yml"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleImport(f);
              e.target.value = "";
            }}
          />
          <button
            onClick={handleExport}
            disabled={busy}
            className="flex items-center gap-1 px-2 py-1 bg-navy-200 text-navy-800 text-xs rounded hover:bg-navy-300 disabled:opacity-50"
            title="Export YAML"
          >
            <Download className="w-3.5 h-3.5" />
            Export
          </button>
          <button
            onClick={handleSync}
            disabled={busy}
            className="flex items-center gap-1 px-2 py-1 bg-navy-200 text-navy-800 text-xs rounded hover:bg-navy-300 disabled:opacity-50"
            title="Sync skeletons from models"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busy ? "animate-spin" : ""}`} />
            Sync
          </button>
        </div>

        <div className="flex-1 overflow-y-auto py-2">
          {ENTITY_ORDER.map((et) => {
            const ent = guide?.entities[et];
            const fields = ent ? Object.keys(ent.fields).sort() : [];
            const isExpanded = expanded.has(et);
            const entCov = coverage?.entities.find((e) => e.entity_type === et);
            return (
              <div key={et} className="px-2">
                <button
                  onClick={() => toggleEntity(et)}
                  className="w-full flex items-center gap-2 px-2 py-1.5 hover:bg-navy-100 rounded text-left"
                >
                  {isExpanded ? <ChevronDown className="w-4 h-4 text-navy-500" /> : <ChevronRight className="w-4 h-4 text-navy-500" />}
                  <span className="font-medium text-sm text-navy-800 flex-1">{ENTITY_LABELS[et]}</span>
                  {entCov && (
                    <span className="text-xs text-navy-500 tabular-nums">{entCov.overall}%</span>
                  )}
                </button>
                {isExpanded && (
                  <ul className="ml-6 space-y-0.5 mt-0.5 mb-1">
                    {fields.map((fn) => {
                      const pct = coverage ? completenessFor(coverage, et, fn) : 0;
                      const isSelected = selected?.entity === et && selected?.field === fn;
                      return (
                        <li key={fn}>
                          <button
                            onClick={() => setSelected({ entity: et, field: fn })}
                            className={`w-full flex items-center gap-2 px-2 py-1 rounded text-left text-sm ${
                              isSelected ? "bg-crimson-100 text-crimson-900" : "text-navy-700 hover:bg-navy-100"
                            }`}
                          >
                            <span className={`w-2 h-2 rounded-full flex-shrink-0 ${completenessColor(pct)}`} />
                            <span className="flex-1 truncate">{fn}</span>
                            <span className="text-xs text-navy-400 tabular-nums">{pct}%</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            );
          })}
        </div>

        {coverage && (
          <div className="px-4 py-2 border-t border-navy-200 text-xs text-navy-600 flex items-center justify-between">
            <span>Overall</span>
            <span className="font-mono tabular-nums font-semibold">{coverage.overall}%</span>
          </div>
        )}
      </div>

      {/* Right pane: field editor */}
      <div className="flex-1 overflow-y-auto bg-white p-6">
        {error && (
          <div className="mb-4 px-3 py-2 bg-red-50 border border-red-200 text-red-700 rounded text-sm">
            {error}
          </div>
        )}
        {!selected ? (
          <div className="h-full flex items-center justify-center text-navy-400">
            <div className="text-center">
              <p className="text-lg font-semibold text-navy-600 mb-1">No field selected</p>
              <p className="text-sm">Pick an entity field from the left rail to view or edit methodology.</p>
            </div>
          </div>
        ) : selectedField ? (
          <FieldEditor
            entity={selected.entity}
            fieldName={selected.field}
            field={selectedField}
            onSaved={async () => {
              await reload();
            }}
          />
        ) : (
          <div className="text-navy-400">Field not found.</div>
        )}
      </div>
    </div>
  );
}

interface FieldEditorProps {
  entity: string;
  fieldName: string;
  field: StyleGuideField;
  onSaved: () => void | Promise<void>;
}

type Slot = "purpose" | "content_requirements" | "instructions" | "avoid" | "examples";

function FieldEditor({ entity, fieldName, field, onSaved }: FieldEditorProps) {
  const [purpose, setPurpose] = useState(field.purpose ?? "");
  const [requirements, setRequirements] = useState<string[]>(field.content_requirements ?? []);
  const [instructions, setInstructions] = useState<string[]>(field.instructions ?? []);
  const [avoid, setAvoid] = useState<string[]>(field.avoid ?? []);
  const [examples, setExamples] = useState<string[]>(field.examples ?? []);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Reset state when selected field changes
  useEffect(() => {
    setPurpose(field.purpose ?? "");
    setRequirements(field.content_requirements ?? []);
    setInstructions(field.instructions ?? []);
    setAvoid(field.avoid ?? []);
    setExamples(field.examples ?? []);
    setSaveError(null);
  }, [entity, fieldName, field]);

  async function handleSave() {
    setSaving(true);
    setSaveError(null);
    try {
      await styleGuideApi.updateField(entity, fieldName, {
        purpose: purpose || null,
        content_requirements: requirements.length ? requirements : null,
        instructions: instructions.length ? instructions : null,
        avoid: avoid.length ? avoid : null,
        examples: examples.length ? examples : null,
      });
      await onSaved();
    } catch (e) {
      setSaveError(String(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-3xl">
      <div className="mb-6">
        <div className="text-xs uppercase tracking-wider text-navy-400 mb-1">{ENTITY_LABELS[entity]}</div>
        <h2 className="text-xl font-semibold text-navy-900 font-mono">{fieldName}</h2>
        {field.is_orphan && (
          <div className="mt-2 inline-block px-2 py-0.5 bg-yellow-100 text-yellow-800 text-xs rounded">
            ORPHAN — field no longer present in model
          </div>
        )}
        {field.updated_by && (
          <div className="mt-1 text-xs text-navy-400">
            Last edit: <span className="font-mono">{field.updated_by}</span>
          </div>
        )}
      </div>

      {saveError && (
        <div className="mb-4 px-3 py-2 bg-red-50 border border-red-200 text-red-700 rounded text-sm">{saveError}</div>
      )}

      <div className="space-y-5">
        <div>
          <label className="block text-sm font-medium text-navy-800 mb-1">Purpose</label>
          <textarea
            value={purpose}
            onChange={(e) => setPurpose(e.target.value)}
            rows={3}
            placeholder="What is this field for? Why does it matter?"
            className="w-full border border-navy-200 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-crimson-500"
          />
        </div>

        <SlotEditor label="Content requirements" items={requirements} onChange={setRequirements} placeholder="What MUST be present" />
        <SlotEditor label="Instructions" items={instructions} onChange={setInstructions} placeholder="How to fill this field" />
        <SlotEditor label="Avoid" items={avoid} onChange={setAvoid} placeholder="What NOT to write" />
        <SlotEditor label="Examples" items={examples} onChange={setExamples} placeholder="Concrete example" multiline />
      </div>

      <div className="mt-6 flex items-center gap-2">
        <button
          onClick={handleSave}
          disabled={saving}
          className="flex items-center gap-1.5 px-4 py-2 bg-crimson-600 text-white text-sm font-medium rounded-md hover:bg-crimson-700 disabled:opacity-50"
        >
          <Save className="w-4 h-4" />
          {saving ? "Saving…" : "Save"}
        </button>
      </div>
    </div>
  );
}

interface SlotEditorProps {
  label: string;
  items: string[];
  onChange: (items: string[]) => void;
  placeholder?: string;
  multiline?: boolean;
}

function SlotEditor({ label, items, onChange, placeholder, multiline }: SlotEditorProps) {
  return (
    <div>
      <label className="block text-sm font-medium text-navy-800 mb-1">{label}</label>
      <div className="space-y-1">
        {items.map((it, i) => (
          <div key={i} className="flex items-start gap-2">
            {multiline ? (
              <textarea
                value={it}
                onChange={(e) => onChange(items.map((x, idx) => (idx === i ? e.target.value : x)))}
                rows={2}
                placeholder={placeholder}
                className="flex-1 border border-navy-200 rounded-md px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-crimson-500"
              />
            ) : (
              <input
                type="text"
                value={it}
                onChange={(e) => onChange(items.map((x, idx) => (idx === i ? e.target.value : x)))}
                placeholder={placeholder}
                className="flex-1 border border-navy-200 rounded-md px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-crimson-500"
              />
            )}
            <button
              onClick={() => onChange(items.filter((_, idx) => idx !== i))}
              className="px-2 py-1 text-navy-400 hover:text-crimson-600 text-xs"
            >
              ✕
            </button>
          </div>
        ))}
        <button
          onClick={() => onChange([...items, ""])}
          className="text-xs text-crimson-600 hover:text-crimson-700 font-medium"
        >
          + Add
        </button>
      </div>
    </div>
  );
}
