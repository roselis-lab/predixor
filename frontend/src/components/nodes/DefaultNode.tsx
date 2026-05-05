// predixor/src/components/nodes/DefaultNode.tsx

import { memo, useMemo } from "react";
import type { NodeProps } from "@xyflow/react";
import { NodeWrapper } from "./NodeWrapper";
import type { PredixorNode } from "../../lib/flow-types";
import { useGraphStore } from "../../lib/store";
import { getIcon } from "../../lib/icon-registry";

type DefaultNodeProps = NodeProps<PredixorNode>;

export const DefaultNode = memo(function DefaultNode({
  type,
  data,
  selected,
}: DefaultNodeProps) {
  const { objectTypes } = useGraphStore();
  const Icon = useMemo(() => {
    const ot = objectTypes.find((o) => o.id === type);
    return getIcon(ot?.icon);
  }, [objectTypes, type]);

  const threatStatus = data.threatStatus ?? "none";
  const threatCount = data.threatCount ?? 0;
  const accessStatus = data.accessStatus ?? "neutral";

  return (
    <NodeWrapper
      id={data.node_id}
      Icon={Icon}
      threatStatus={threatStatus}
      threatCount={threatCount}
      accessStatus={accessStatus}
      selected={selected}
    >
      {data.name}
    </NodeWrapper>
  );
});
