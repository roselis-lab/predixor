import { useTranslation } from "react-i18next";
import type { PredicateDefinition, EdgeSchema } from "../../lib/types";
import { useGraphStore } from "../../lib/store";
import { getObjectTypeLabel } from "../../lib/object-type-label";
import { getIcon } from "../../lib/icon-registry";
import { ArrowRight } from "lucide-react";

interface ObjectsListProps {
  predicates: PredicateDefinition[];
  edgeSchemas: EdgeSchema[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

export function ObjectsList({ predicates, edgeSchemas, selectedId, onSelect }: ObjectsListProps) {
  const { t } = useTranslation();
  const { objectTypes } = useGraphStore();

  const nodePredicates = predicates.filter((p) => p.scope === "node");

  const getPredicateCount = (nodeType: string) => {
    return nodePredicates.filter(
      (p) =>
        !p.applies_to_object_type_ids ||
        p.applies_to_object_type_ids.length === 0 ||
        p.applies_to_object_type_ids.includes(nodeType as never)
    ).length;
  };

  const getNodeTypeName = (nodeTypeId: string): string => {
    const ot = objectTypes.find((o) => o.id === nodeTypeId);
    return getObjectTypeLabel(nodeTypeId, ot, t);
  };

  const formatEdgeSchemaName = (schema: EdgeSchema) => {
    const from = getNodeTypeName(schema.from_object_type);
    const to = getNodeTypeName(schema.to_object_type);
    return `${from} → ${to}`;
  };

  return (
    <div>
      {/* Node Types section */}
      <div className="px-4 py-2 bg-navy-50 text-[10px] font-semibold text-navy-400 uppercase tracking-widest sticky top-0 border-b border-navy-200/60">
        {t("threatLibrary.nodeTypes")}
      </div>
      {objectTypes.map((ot, index) => {
        const nodeTypeId = ot.id;
        const predCount = getPredicateCount(nodeTypeId);
        const Icon = getIcon(ot.icon);

        return (
          <button
            key={nodeTypeId}
            onClick={() => onSelect(nodeTypeId)}
            className={`animate-fade-in-up w-full text-left p-4 border-b border-navy-200/60 transition-colors ${
              selectedId === nodeTypeId
                ? "bg-crimson-50 border-l-[3px] border-l-crimson-500"
                : "hover:bg-navy-50 border-l-[3px] border-l-transparent"
            }`}
            style={{ animationDelay: `${index * 50}ms` }}
          >
            <div className="flex items-start gap-3">
              <Icon className="w-4 h-4 text-navy-700 mt-0.5 flex-shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="font-semibold text-navy-900 text-sm">{getNodeTypeName(nodeTypeId)}</div>
                <div className="text-xs text-navy-400 mt-1">
                  {predCount} {t("threatLibrary.predicates")}
                </div>
              </div>
            </div>
          </button>
        );
      })}

      {/* Edge Schemas section */}
      <div className="px-4 py-2 bg-navy-50 text-[10px] font-semibold text-navy-400 uppercase tracking-widest sticky top-0 border-b border-navy-200/60">
        {t("threatLibrary.edgeSchemas")}
      </div>
      {edgeSchemas.map((schema, index) => {
        return (
          <button
            key={schema.id}
            onClick={() => onSelect(schema.id)}
            className={`animate-fade-in-up w-full text-left p-4 border-b border-navy-200/60 transition-colors ${
              selectedId === schema.id
                ? "bg-crimson-50 border-l-[3px] border-l-crimson-500"
                : "hover:bg-navy-50 border-l-[3px] border-l-transparent"
            }`}
            style={{ animationDelay: `${(objectTypes.length + index) * 50}ms` }}
          >
            <div className="flex items-start gap-3">
              <ArrowRight className="w-4 h-4 text-navy-600 mt-0.5 flex-shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="font-semibold text-navy-900 text-sm">{formatEdgeSchemaName(schema)}</div>
                <div className="text-xs text-navy-400 mt-1">
                  {schema.predicates.length} {t("threatLibrary.predicates")}
                </div>
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
}
