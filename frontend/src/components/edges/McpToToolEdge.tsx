// predixor/src/components/edges/McpToToolEdge.tsx

import { memo } from "react";
import {
  BaseEdge,
  EdgeLabelRenderer,
  getBezierPath,
  type EdgeProps,
} from "@xyflow/react";
import type { PredixorEdge } from "../../lib/flow-types";
import type { ThreatStatus } from "../../lib/flow-types";

type McpToToolEdgeProps = EdgeProps<PredixorEdge>;

const statusColors: Record<ThreatStatus, string> = {
  none: "#94a3b8",
  covered: "#22c55e",
  gaps: "#ef4444",
};

export const McpToToolEdge = memo(function McpToToolEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  style = {},
  selected,
  data,
}: McpToToolEdgeProps) {
  const threatStatus = data?.threatStatus ?? "none";
  const toolName = data?.toolName ?? "tool";
  const [edgePath, labelX, labelY] = getBezierPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
  });

  const edgeColor = statusColors[threatStatus];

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
      />
      <EdgeLabelRenderer>
        <div
          style={{
            position: "absolute",
            transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
            pointerEvents: "all",
          }}
          className={`
            px-2 py-0.5 rounded text-xs
            ${selected ? "bg-amber-100 ring-1 ring-amber-400" : "bg-white/80"}
            border border-slate-200
          `}
        >
          {toolName}
        </div>
      </EdgeLabelRenderer>
    </>
  );
});
