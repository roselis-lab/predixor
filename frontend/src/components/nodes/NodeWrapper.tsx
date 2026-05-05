// predixor/src/components/nodes/NodeWrapper.tsx

import { memo, useState, useRef, useEffect, useCallback } from "react";
import { Handle, Position } from "@xyflow/react";
import type { LucideIcon } from "lucide-react";
import { useGraphStore } from "../../lib/store";
import type { ThreatStatus, AccessStatus } from "../../lib/flow-types";

interface NodeWrapperProps {
  id: string;
  selected?: boolean;
  Icon: LucideIcon;
  children?: React.ReactNode;
  threatStatus: ThreatStatus;
  threatCount: number;
  accessStatus?: AccessStatus;
}

const statusColors: Record<ThreatStatus, string> = {
  none: "border-slate-400",
  covered: "border-green-500",
  gaps: "border-red-500",
};

const statusBgColors: Record<ThreatStatus, string> = {
  none: "bg-slate-100",
  covered: "bg-green-50",
  gaps: "bg-red-50",
};

const badgeColors: Record<ThreatStatus, string> = {
  none: "bg-slate-500",
  covered: "bg-green-500",
  gaps: "bg-red-500",
};

// Inline editable name component
function EditableName({
  nodeId,
  name,
}: {
  nodeId: string;
  name: string;
}) {
  const { updateNode } = useGraphStore();
  const [isEditing, setIsEditing] = useState(false);
  const [editValue, setEditValue] = useState(name);
  const inputRef = useRef<HTMLInputElement>(null);

  // Sync edit value with prop changes
  useEffect(() => {
    if (!isEditing) {
      setEditValue(name);
    }
  }, [name, isEditing]);

  // Focus input when editing starts
  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [isEditing]);

  const handleStartEdit = useCallback(() => {
    setIsEditing(true);
    setEditValue(name);
  }, [name]);

  const handleSave = useCallback(() => {
    const trimmedValue = editValue.trim();
    if (trimmedValue && trimmedValue !== name) {
      updateNode(nodeId, { name: trimmedValue });
    }
    setIsEditing(false);
  }, [editValue, name, nodeId, updateNode]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      handleSave();
    } else if (e.key === "Escape") {
      setEditValue(name);
      setIsEditing(false);
    }
  }, [handleSave, name]);

  if (isEditing) {
    return (
      <input
        ref={inputRef}
        type="text"
        value={editValue}
        onChange={(e) => setEditValue(e.target.value)}
        onBlur={handleSave}
        onKeyDown={handleKeyDown}
        className="font-medium text-sm text-slate-800 bg-white border border-blue-400 rounded px-1 py-0.5 outline-none min-w-0 w-24"
        onClick={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
      />
    );
  }

  return (
    <span
      className="font-medium text-sm text-slate-800 truncate cursor-text hover:bg-slate-100 rounded px-1 -mx-1"
      onClick={(e) => {
        e.stopPropagation();
        handleStartEdit();
      }}
      title="Click to edit name"
    >
      {name}
    </span>
  );
}

const accessOpacity: Record<AccessStatus, string> = {
  neutral: "opacity-100",
  accessible: "opacity-100 ring-2 ring-green-400 ring-offset-1",
  inaccessible: "opacity-40 grayscale",
};

export const NodeWrapper = memo(function NodeWrapper({
  id,
  Icon,
  children,
  threatStatus,
  threatCount,
  accessStatus = "neutral",
  selected,
}: NodeWrapperProps) {
  // Get node name from children or use default
  const nodeName = typeof children === "string" ? children : "Unnamed";

  return (
    <div
      className={`
        relative min-w-[180px] rounded-lg border-2 bg-white shadow-md
        transition-opacity duration-200
        ${statusColors[threatStatus]}
        ${selected ? "ring-2 ring-amber-400 ring-offset-2" : ""}
        ${statusBgColors[threatStatus]}
        ${accessOpacity[accessStatus]}
      `}
    >
      <Handle type="target" position={Position.Left} className="!bg-slate-400" />

      <div className="p-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Icon className="w-5 h-5 flex-shrink-0 text-slate-700" />
            <EditableName nodeId={id} name={nodeName} />
          </div>

          {threatCount > 0 && (
            <span
              className={`
                px-2 py-0.5 rounded-full text-xs text-white font-medium flex-shrink-0
                ${badgeColors[threatStatus]}
              `}
            >
              {threatCount}
            </span>
          )}
        </div>
      </div>

      <Handle type="source" position={Position.Right} className="!bg-slate-400" />
    </div>
  );
});
