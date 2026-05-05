// predixor/src/components/edges/DefaultEdge.tsx
/**
 * Default edge component for Renders access selector badge when present on */

import { memo } from "react";
import {
  BaseEdge,
  EdgeLabelRenderer,
  getBezierPath,
  type EdgeProps,
} from "@xyflow/react";
import type { PredixorEdge, ThreatStatus } from "../../lib/flow-types";
import { getAccessBadgeText, getAccessBadgeTooltip } from "../../lib/access-selector";

type DefaultEdgeProps = EdgeProps<PredixorEdge>;

const statusColors: Record<ThreatStatus, string> = {
  none: "#94a3b8",
  covered: "#22c55e",
  gaps: "#ef4444",
};

export const DefaultEdge = memo(function DefaultEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  style = {},
  data,
  selected,
}: DefaultEdgeProps) {
  const threatStatus = data?.threatStatus ?? "none";
  const [edgePath, labelX, labelY] = getBezierPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
  });

  const edgeColor = statusColors[threatStatus];
  const hasSelector = !!data?.access_selector;
  const badgeText = getAccessBadgeText(data?.access_selector);
  const badgeTooltip = getAccessBadgeTooltip(data?.access_selector);
  const isUnrestricted = data?.access_selector?.mode === "all";

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        style={{
          ...style,
          stroke: edgeColor,
          strokeWidth: selected ? 3 : 2,
        }}
        markerEnd={`url(#arrow-${threatStatus})`}
      />
      <EdgeLabelRenderer>
        {hasSelector && (
          <div
            title={badgeTooltip}
            style={{
              position: "absolute",
              transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
              pointerEvents: "all",
            }}
            className={`
              px-2 py-1 rounded text-xs font-bold cursor-pointer
              ${selected ? "ring-1 ring-amber-400" : ""}
              border shadow-sm
              ${
                isUnrestricted
                  ? "border-amber-300 text-amber-700 bg-amber-50"
                  : "border-slate-200 text-slate-600 bg-white/90"
              }
            `}
          >
            {badgeText}
          </div>
        )}
      </EdgeLabelRenderer>
    </>
  );
});
