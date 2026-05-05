// predixor/src/components/nodes/index.ts

import type { ComponentType } from "react";
import type { NodeProps } from "@xyflow/react";
import { DefaultNode } from "./DefaultNode";
import { NodeWrapper } from "./NodeWrapper";

export { DefaultNode, NodeWrapper };

// React Flow looks up the renderer for a node by `nodeTypes[node.type]`.
// Every object type renders through the same component, so instead of
// listing the canonical ids here we expose a Proxy that resolves any
// requested type to DefaultNode. Object types added at runtime (via the
// threat-library API) work without code changes.
export const nodeTypes: Record<string, ComponentType<NodeProps>> = new Proxy(
  {},
  {
    get: () => DefaultNode,
    has: () => true,
  }
);
