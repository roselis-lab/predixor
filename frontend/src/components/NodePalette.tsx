// predixor/src/components/NodePalette.tsx
import { useState, DragEvent, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useGraphStore } from "../lib/store";
import { getIcon } from "../lib/icon-registry";
import { getObjectTypeLabel } from "../lib/object-type-label";

export function NodePalette() {
  const { t } = useTranslation();
  const { objectTypes } = useGraphStore();
  const [isOpen, setIsOpen] = useState(false);

  const items = useMemo(
    () =>
      objectTypes.map((ot) => ({
        id: ot.id,
        Icon: getIcon(ot.icon),
        label: getObjectTypeLabel(ot.id, ot, t),
      })),
    [objectTypes, t]
  );

  const onDragStart = (event: DragEvent<HTMLDivElement>, typeId: string) => {
    event.dataTransfer.setData("application/reactflow", typeId);
    event.dataTransfer.effectAllowed = "move";
  };

  return (
    <div className="absolute top-4 left-4 z-10">
      <div className="flex flex-col gap-1">
        <button
          onClick={() => setIsOpen(!isOpen)}
          className="w-9 h-9 flex items-center justify-center bg-white border border-navy-200 rounded shadow-sm hover:bg-navy-50 transition-colors"
          title={t("nodePalette.addNode")}
          disabled={items.length === 0}
        >
          <span className="text-lg text-navy-700">+</span>
        </button>

        {isOpen && items.length > 0 && (
          <div className="absolute top-full left-0 mt-2 bg-white border border-navy-200 rounded-lg shadow-lg overflow-hidden w-40">
            <div className="px-3 py-2 border-b border-navy-100 bg-navy-50">
              <p className="text-xs text-navy-500 font-medium">{t("nodePalette.dragToCanvas")}</p>
            </div>
            <div className="p-1">
              {items.map(({ id, Icon, label }) => (
                <div
                  key={id}
                  className="flex items-center gap-2 px-2 py-1.5 rounded cursor-grab hover:bg-navy-50 transition-colors"
                  draggable
                  onDragStart={(e) => onDragStart(e, id)}
                  title={id}
                >
                  <Icon className="w-4 h-4 text-navy-700" />
                  <span className="text-sm text-navy-700">{label}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
