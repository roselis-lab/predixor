// predixor/src/components/threat-library/ObjectDetail.tsx
import { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import type { PredicateDefinition, EdgeSchema } from "../../lib/types";
import { useGraphStore } from "../../lib/store";
import { threatLibraryApi } from "../../lib/api-client";
import { getObjectTypeLabel, getObjectTypeDescription } from "../../lib/object-type-label";
import { getIcon, KNOWN_ICON_TOKENS } from "../../lib/icon-registry";
import { ArrowRight, ExternalLink, Edit2, Save, X, ChevronDown, ChevronRight, AlertTriangle, type LucideIcon } from "lucide-react";
import { renderInlineCode } from "../../lib/markdown";
import { EditableField } from "./EditableField";

interface ObjectDetailProps {
  objectId: string;
  predicates: PredicateDefinition[];
  edgeSchemas: EdgeSchema[];
  onNavigateToThreat: (id: string) => void;
}

function PredicateCard({
  predicate,
  t,
  getNodeTypeInfo,
}: {
  predicate: PredicateDefinition;
  t: (key: string) => string;
  getNodeTypeInfo: (nodeTypeId: string) => { name: string; description: string };
}) {
  const [showExamples, setShowExamples] = useState(false);

  const hasExamples = predicate.examples && predicate.examples.length > 0;
  const hasValueDescriptions = predicate.value_descriptions && Object.keys(predicate.value_descriptions).length > 0;

  return (
    <div className="border border-navy-200 rounded-lg p-4 bg-white hover:border-navy-400 hover:shadow-sm transition-all">
      <div>
        <div className="flex-1">
          <div className="flex items-center gap-2">
            {predicate.title ? (
              <>
                <span className="text-sm font-semibold text-navy-900">
                  {predicate.title}
                </span>
                <code className="text-[11px] font-mono text-navy-400">
                  {predicate.key}
                </code>
              </>
            ) : (
              <code className="text-sm font-mono text-navy-900">
                {predicate.key}
              </code>
            )}
            <span
              className={`text-[10px] px-2 py-0.5 rounded-sm font-semibold tracking-wide ${
                predicate.type === "boolean"
                  ? "bg-navy-900 text-white"
                  : "bg-crimson-600 text-white"
              }`}
            >
              {predicate.type}
            </span>
            {predicate.scope === "edge" && predicate.subject_scope && (
              <span className="text-[10px] px-2 py-0.5 rounded-sm font-semibold tracking-wide bg-navy-700 text-white">
                {predicate.subject_scope === "from" ? "source" :
                 predicate.subject_scope === "to" ? "target" :
                 predicate.subject_scope}
              </span>
            )}
          </div>
          {predicate.description && (
            <p
              className="text-xs text-navy-500 mt-1.5 leading-relaxed"
              dangerouslySetInnerHTML={{ __html: renderInlineCode(predicate.description) }}
            />
          )}

          {/* Value descriptions for enum predicates */}
          {hasValueDescriptions && (
            <div className="mt-2 space-y-1.5">
              {Object.entries(predicate.value_descriptions!).map(([value, desc]) => (
                <div key={value} className="text-xs flex items-start gap-2">
                  <code className="font-mono bg-navy-50 border border-navy-200 text-navy-700 px-1.5 py-0.5 rounded flex-shrink-0">
                    {value}
                  </code>
                  <span className="text-navy-500">
                    {desc.split('\n')[0]}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Allowed values (legacy, without descriptions) */}
          {!hasValueDescriptions && predicate.allowed_values && predicate.allowed_values.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mt-2">
              {predicate.allowed_values.map((v) => (
                <span
                  key={v}
                  className="text-[11px] font-mono bg-navy-50 border border-navy-200 text-navy-600 px-1.5 py-0.5 rounded"
                >
                  {v}
                </span>
              ))}
            </div>
          )}

          {predicate.applies_to_object_type_ids &&
            predicate.applies_to_object_type_ids.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2">
                <span className="text-[10px] text-navy-400 uppercase font-semibold">{t("threatLibrary.detail.appliesTo")}</span>
                {(predicate.applies_to_object_type_ids as string[]).map((nodeType) => {
                  const info = getNodeTypeInfo(nodeType);
                  return (
                    <span
                      key={nodeType}
                      className="text-[11px] bg-navy-100 text-navy-700 px-1.5 py-0.5 rounded font-medium"
                    >
                      {info.name}
                    </span>
                  );
                })}
              </div>
            )}

          {/* Collapsible examples */}
          {hasExamples && (
            <div className="mt-2">
              <button
                onClick={() => setShowExamples(!showExamples)}
                className="flex items-center gap-1 text-xs text-crimson-600 hover:text-crimson-700 font-medium"
              >
                {showExamples ? (
                  <ChevronDown className="w-3 h-3" />
                ) : (
                  <ChevronRight className="w-3 h-3" />
                )}
                {t("threatLibrary.detail.examples")} ({predicate.examples!.length})
              </button>
              {showExamples && (
                <div className="mt-2 space-y-2 pl-4 border-l-2 border-navy-200">
                  {predicate.examples!.map((example, idx) => (
                    <p
                      key={idx}
                      className="text-xs text-navy-600 leading-relaxed"
                      dangerouslySetInnerHTML={{ __html: renderInlineCode(example) }}
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function ObjectDetail({
  objectId,
  predicates,
  edgeSchemas,
  onNavigateToThreat,
}: ObjectDetailProps) {
  const { t, i18n } = useTranslation();
  const { threats, objectTypes, loadThreatLibrary } = useGraphStore();

  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [editDescription, setEditDescription] = useState("");
  // display_name + icon are editable for node types only — edges have neither.
  const [editDisplayName, setEditDisplayName] = useState("");
  const [editIcon, setEditIcon] = useState("");

  const getNodeTypeInfo = (nodeTypeId: string) => {
    const ot = objectTypes.find((o) => o.id === nodeTypeId);
    return {
      name: getObjectTypeLabel(nodeTypeId, ot, t),
      description: getObjectTypeDescription(nodeTypeId, ot, t),
    };
  };

  const formatEdgeSchemaName = (schema: EdgeSchema): string => {
    const fromInfo = getNodeTypeInfo(schema.from_object_type);
    const toInfo = getNodeTypeInfo(schema.to_object_type);
    return `${fromInfo.name} → ${toInfo.name}`;
  };

  const isNode = objectTypes.some((ot) => ot.id === objectId);
  const edgeSchema = edgeSchemas.find((s) => s.id === objectId);
  const isEdge = !!edgeSchema;

  let objectInfo: {
    name: string;
    description?: string;
    icon: LucideIcon;
    kind: "node" | "edge";
  } | null = null;

  if (isNode) {
    const info = getNodeTypeInfo(objectId);
    const ot = objectTypes.find((o) => o.id === objectId);
    objectInfo = {
      name: info.name,
      description: info.description,
      icon: getIcon(ot?.icon),
      kind: "node" as const,
    };
  } else if (isEdge && edgeSchema) {
    objectInfo = {
      name: formatEdgeSchemaName(edgeSchema),
      description: edgeSchema.description,
      icon: ArrowRight,
      kind: "edge" as const,
    };
  }

  useEffect(() => {
    const ot = objectTypes.find((o) => o.id === objectId);
    setEditDescription(objectInfo?.description || "");
    setEditDisplayName(ot?.display_name ?? "");
    setEditIcon(ot?.icon ?? "");
  }, [objectId, objectTypes]);

  const handleSave = async () => {
    setIsSaving(true);
    try {
      if (isNode) {
        await threatLibraryApi.updateObjectType(objectId, {
          description: editDescription,
          // Empty string explicitly clears the override — the backend stores
          // null and the frontend falls back to humanise/registry default.
          display_name: editDisplayName || "",
          icon: editIcon || "",
        });
      } else if (edgeSchema) {
        await threatLibraryApi.updateEdgeSchema(edgeSchema.id, {
          description: editDescription,
        });
      }
      await loadThreatLibrary();
      setIsEditing(false);
    } catch (error) {
      console.error("Failed to save:", error);
      alert("Failed to save. See console for details.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleCancel = () => {
    const ot = objectTypes.find((o) => o.id === objectId);
    setEditDescription(objectInfo?.description || "");
    setEditDisplayName(ot?.display_name ?? "");
    setEditIcon(ot?.icon ?? "");
    setIsEditing(false);
  };

  if (!objectInfo) {
    return (
      <div className="text-center text-navy-500 py-12">
        {t("threatLibrary.objectNotFound")}: {objectId}
      </div>
    );
  }

  const Icon = objectInfo.icon;

  const objectPredicates = predicates.filter((p) => {
    if (p.scope === "node" && objectInfo!.kind === "node") {
      return (
        !p.applies_to_object_type_ids ||
        p.applies_to_object_type_ids.length === 0 ||
        (p.applies_to_object_type_ids as string[]).includes(objectId)
      );
    }
    if (p.scope === "edge" && objectInfo!.kind === "edge") {
      return true;
    }
    return false;
  });

  const relatedThreats = threats.filter((t) =>
    t.cases.some((c) => {
      if (c.target.kind === objectInfo!.kind) {
        if (objectInfo!.kind === "node" && c.target.kind === "node") {
          const nodeTypes = c.target.object_type_ids;
          return !nodeTypes || nodeTypes.includes(objectId as never);
        }
        if (objectInfo!.kind === "edge" && c.target.kind === "edge") {
          const fromNodeTypes = c.target.from_object_type_ids;
          const toNodeTypes = c.target.to_object_type_ids;
          if (edgeSchema) {
            const fromMatch = !fromNodeTypes || fromNodeTypes.length === 0 || fromNodeTypes.includes(edgeSchema.from_object_type as never);
            const toMatch = !toNodeTypes || toNodeTypes.length === 0 || toNodeTypes.includes(edgeSchema.to_object_type as never);
            return fromMatch && toMatch;
          }
          return false;
        }
      }
      return false;
    })
  );

  return (
    <div className="max-w-4xl">
      {/* Header */}
      <div className="flex items-start gap-4 mb-8 pb-6 border-b border-navy-200">
        <div className="w-11 h-11 rounded-lg bg-navy-700 flex items-center justify-center text-white shadow-sm flex-shrink-0">
          <Icon className="w-5 h-5" />
        </div>
        <div className="flex-1">
          <h2 className="text-xl font-bold text-navy-900">{objectInfo.name}</h2>
          {isEditing && isNode && (
            <div className="mt-3 grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-widest text-navy-500 mb-1">
                  {t("threatLibrary.detail.displayName")}
                </label>
                <input
                  type="text"
                  value={editDisplayName}
                  onChange={(e) => setEditDisplayName(e.target.value)}
                  placeholder={objectId}
                  className="w-full border border-navy-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-crimson-500"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-widest text-navy-500 mb-1">
                  {t("threatLibrary.detail.icon")}
                </label>
                <select
                  value={editIcon}
                  onChange={(e) => setEditIcon(e.target.value)}
                  className="w-full border border-navy-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-crimson-500 bg-white"
                >
                  <option value="">{t("threatLibrary.detail.iconDefault")}</option>
                  {KNOWN_ICON_TOKENS.map((token) => (
                    <option key={token} value={token}>
                      {token}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}
          <div className="mt-3">
            <EditableField
              value={isEditing ? editDescription : (objectInfo.description || "")}
              onChange={setEditDescription}
              editing={isEditing}
              multiline
              label={t("threatLibrary.detail.description")}
            />
          </div>
          <span className="inline-block text-[10px] font-semibold tracking-wide uppercase bg-navy-900 text-white px-2 py-0.5 rounded-sm mt-2">
            {objectInfo.kind} {t("threatLibrary.type")}
          </span>
        </div>
        <div className="flex gap-2 flex-shrink-0">
          {isEditing ? (
            <>
              <button
                onClick={handleSave}
                disabled={isSaving}
                className="flex items-center gap-1 px-3 py-1.5 bg-crimson-600 text-white text-sm rounded-lg hover:bg-crimson-700 disabled:opacity-50 transition-all"
              >
                <Save className="w-4 h-4" />
                {isSaving ? t("common.saving") : t("common.save")}
              </button>
              <button
                onClick={handleCancel}
                disabled={isSaving}
                className="flex items-center gap-1 px-3 py-1.5 bg-navy-200 text-navy-700 text-sm rounded-lg hover:bg-navy-300"
              >
                <X className="w-4 h-4" />
                {t("common.cancel")}
              </button>
            </>
          ) : (
            <button
              onClick={() => setIsEditing(true)}
              className="flex items-center gap-1.5 px-2.5 py-1.5 bg-navy-100 text-navy-600 rounded-lg text-xs font-medium hover:bg-navy-200 transition-colors"
            >
              <Edit2 className="w-3.5 h-3.5" />
              {t("common.edit")}
            </button>
          )}
        </div>
      </div>

      {/* Predicates */}
      <section className="mb-8">
        <h3 className="text-[11px] font-bold text-navy-800 uppercase tracking-widest mb-3">
          {t("threatLibrary.detail.predicates")} ({objectPredicates.length})
        </h3>
        {objectPredicates.length === 0 ? (
          <p className="text-sm text-navy-500 bg-white p-4 rounded-lg border border-navy-200">
            {t("threatLibrary.detail.noPredicates")}
          </p>
        ) : (
          <div className="space-y-2">
            {objectPredicates.map((pred) => (
              <PredicateCard key={pred.key} predicate={pred} t={t} getNodeTypeInfo={getNodeTypeInfo} />
            ))}
          </div>
        )}
      </section>

      {/* Targeted by Threats */}
      {relatedThreats.length > 0 && (
        <section className="mb-6">
          <h3 className="text-[11px] font-bold text-navy-800 uppercase tracking-widest mb-3">
            {t("threatLibrary.detail.targetedByThreats")} ({relatedThreats.length})
          </h3>
          <div className="grid gap-2">
            {relatedThreats.map((threat) => (
              <button
                key={threat.threat_id}
                onClick={() => onNavigateToThreat(threat.threat_id)}
                className="flex items-center gap-3 p-3 bg-white border border-navy-200 rounded-lg hover:border-crimson-300 hover:shadow-sm text-left transition-all"
              >
                <AlertTriangle className="w-4 h-4 text-crimson-500 flex-shrink-0" />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-semibold text-navy-900 truncate">{threat.title}</div>
                  <div className="text-xs text-navy-400 font-mono">{threat.threat_id}</div>
                </div>
                <ExternalLink className="w-4 h-4 text-navy-300" />
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
