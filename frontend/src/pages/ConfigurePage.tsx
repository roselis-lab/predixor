import { useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { NodeListPanel, NodeDetailPanel } from "../components/configure";

function parseSuggestValue(raw: string | null): boolean | string | undefined {
  if (raw === null) return undefined;
  if (raw === "true") return true;
  if (raw === "false") return false;
  return raw;
}

export function ConfigurePage() {
  const [searchParams] = useSearchParams();
  const focusNode = searchParams.get("focusNode");
  const focusPredicate = searchParams.get("focusPredicate");
  const suggestValueRaw = searchParams.get("suggestValue");

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(focusNode);

  useEffect(() => {
    if (focusNode) setSelectedNodeId(focusNode);
  }, [focusNode]);

  return (
    <div className="h-full flex">
      <NodeListPanel selectedNodeId={selectedNodeId} onSelectNode={setSelectedNodeId} />
      <div className="flex-1 flex flex-col min-w-0">
        <div className="flex-1 overflow-y-auto">
          <NodeDetailPanel
            nodeId={selectedNodeId}
            focusPredicate={focusPredicate ?? undefined}
            highlightValue={parseSuggestValue(suggestValueRaw)}
          />
        </div>
      </div>
    </div>
  );
}
