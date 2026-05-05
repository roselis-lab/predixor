// predixor/src/pages/GraphCanvas.tsx
//
// Architecture:
// - React Flow's useNodesState owns node positions (drag-driven; persisted on drag end).
// - draft.edges is the single source of truth for edges; flow edges are derived per render.
// - When the server save reassigns IDs, store publishes lastIdMapping, and this component
//   renames React Flow internal nodes in-place to preserve their on-screen positions.

import { useCallback, useEffect, useMemo, useRef, DragEvent } from "react";
import { useTranslation } from "react-i18next";
import {
  ReactFlow,
  ReactFlowProvider,
  Controls,
  Background,
  BackgroundVariant,
  useNodesState,
  useReactFlow,
  type NodeChange,
  type EdgeChange,
  Connection,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";

import { nodeTypes } from "../components/nodes";
import { DefaultEdge, McpToToolEdge } from "../components/edges";
import { useGraphStore } from "../lib/store";
import { useLayout } from "../lib/useLayout";
import { usePersistence } from "../lib/usePersistence";
import type {
  PredixorNode,
  PredixorEdge,
  PredixorNodeData,
  PredixorEdgeData,
  ThreatStatus,
  AccessStatus,
} from "../lib/flow-types";
import type { Node as GraphNode, Edge as GraphEdge, NodeType } from "../lib/types";
import { NodeDetailPanel } from "../components/NodeDetailPanel";
import { NodePalette } from "../components/NodePalette";
import { getAccessibleDownstreamNodes, getAccessScopeStatus } from "../lib/access-selector";

const edgeTypes = {
  default: DefaultEdge,
  mcp_to_tool: McpToToolEdge,
};

function computeThreatStatus(
  targetId: string,
  analysis: ReturnType<typeof useGraphStore>["analysis"]
): { status: ThreatStatus; count: number } {
  if (!analysis) return { status: "none", count: 0 };

  const applicableThreats = analysis.applicable_threats.filter(
    (t) => t.target_id === targetId && t.matched
  );

  if (applicableThreats.length === 0) return { status: "none", count: 0 };

  const coveredCount = applicableThreats.filter((t) =>
    analysis.controls_status.some(
      (c) => c.prerequisite_met && c.covers_threats.includes(`${t.threat_id}:${t.case_id}`)
    )
  ).length;

  if (coveredCount === applicableThreats.length) {
    return { status: "covered", count: applicableThreats.length };
  }

  return { status: "gaps", count: applicableThreats.length };
}

function GraphCanvasInner() {
  const { t } = useTranslation();
  const {
    draft,
    analysis,
    edgeSchemas,
    setNodePositions,
    selectElement,
    selectedElement,
    addNode,
    addEdge,
    deleteNode,
    deleteEdge,
    lastIdMapping,
    clearLastIdMapping,
  } = useGraphStore();
  const { fitView, screenToFlowPosition } = useReactFlow();
  const { layoutGraph } = useLayout();
  const { loadLayout, saveNodePosition } = usePersistence();

  // React Flow state — owns node positions only.
  const [nodes, setNodes, onNodesChange] = useNodesState<PredixorNode>([]);

  const initializedRef = useRef(false);
  const layoutScheduledRef = useRef(false);
  const isDraggingRef = useRef(false);

  const generateId = useCallback(() => {
    return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  }, []);

  // ============================================================
  // ID MAPPING: When the server reassigns IDs after save, rename
  // nodes in flow state in-place so positions are preserved.
  // Declared before SYNC effect so it runs first within a render pass.
  // Defers application while a drag is in progress to avoid disrupting
  // React Flow's internal "currently dragged node id" tracking.
  // ============================================================
  useEffect(() => {
    if (!lastIdMapping || Object.keys(lastIdMapping).length === 0) return;
    if (isDraggingRef.current) return;

    setNodes((prev) =>
      prev.map((n) => {
        const newId = lastIdMapping[n.id];
        if (!newId) return n;
        return {
          ...n,
          id: newId,
          data: { ...n.data, node_id: newId },
        };
      })
    );

    clearLastIdMapping();
  }, [lastIdMapping, setNodes, clearLastIdMapping]);

  // ============================================================
  // INITIALIZATION: Load nodes from store once when data arrives.
  // ============================================================
  useEffect(() => {
    if (draft.nodes.length === 0) {
      if (nodes.length > 0) {
        setNodes([]);
        initializedRef.current = false;
        layoutScheduledRef.current = false;
      }
      return;
    }

    if (initializedRef.current) return;

    const savedLayout = loadLayout();

    const flowNodes: PredixorNode[] = draft.nodes.map((n) => {
      const savedPos = savedLayout?.nodePositions[n.node_id];
      return {
        id: n.node_id,
        type: n.object_type_id,
        position: savedPos || { x: 0, y: 0 },
        data: {
          node_id: n.node_id,
          object_type_id: n.object_type_id,
          name: n.name,
          description: n.description,
        } as PredixorNodeData,
      } as PredixorNode;
    });

    setNodes(flowNodes);
    initializedRef.current = true;

    const needsLayout = flowNodes.some((n) => !savedLayout?.nodePositions[n.id]);

    if (needsLayout && !layoutScheduledRef.current) {
      layoutScheduledRef.current = true;
      const flowEdgesForLayout: PredixorEdge[] = draft.edges.map((e) => ({
        id: e.edge_id,
        source: e.from_node_id,
        target: e.to_node_id,
      } as PredixorEdge));

      layoutGraph(flowNodes, flowEdgesForLayout).then((positions) => {
        setNodes((prev) =>
          prev.map((n) => ({
            ...n,
            position: positions[n.id] || n.position,
          }))
        );
        setNodePositions(positions);
        // rAF gives React a frame to commit setNodes before fitView measures.
        requestAnimationFrame(() => fitView({ padding: 0.2 }));
      });
    }
    // If saved layout existed, the <ReactFlow fitView /> prop handles initial fit.
  }, [draft.nodes, draft.edges, fitView, layoutGraph, loadLayout, nodes.length, setNodePositions, setNodes]);

  // ============================================================
  // SYNC: Reflect store-side node mutations (add/remove/data update)
  // into React Flow state without touching positions.
  // ============================================================
  useEffect(() => {
    if (!initializedRef.current || nodes.length === 0) return;

    setNodes((prevNodes) => {
      const nodeMap = new Map(prevNodes.map((n) => [n.id, n]));
      const storeIds = new Set(draft.nodes.map((n) => n.node_id));
      let hasChanges = false;

      const updated = draft.nodes.map((storeNode) => {
        const flowNode = nodeMap.get(storeNode.node_id);
        if (!flowNode) {
          // New node from store (not added via DnD). Use saved position if present.
          hasChanges = true;
          const savedLayout = loadLayout();
          return {
            id: storeNode.node_id,
            type: storeNode.object_type_id,
            position: savedLayout?.nodePositions[storeNode.node_id] ?? { x: 0, y: 0 },
            data: {
              node_id: storeNode.node_id,
              object_type_id: storeNode.object_type_id,
              name: storeNode.name,
              description: storeNode.description,
            },
          } as PredixorNode;
        }

        if (
          flowNode.data.node_id !== storeNode.node_id ||
          flowNode.data.object_type_id !== storeNode.object_type_id ||
          flowNode.data.name !== storeNode.name ||
          flowNode.data.description !== storeNode.description
        ) {
          hasChanges = true;
          return {
            ...flowNode,
            data: {
              ...flowNode.data,
              node_id: storeNode.node_id,
              object_type_id: storeNode.object_type_id,
              name: storeNode.name,
              description: storeNode.description,
            },
          } as PredixorNode;
        }
        return flowNode;
      });

      const currentIds = new Set(prevNodes.map((n) => n.id));
      const hasDeleted = [...currentIds].some((id) => !storeIds.has(id));

      if (hasDeleted) {
        hasChanges = true;
        return updated.filter((n) => storeIds.has(n.id));
      }

      return hasChanges ? updated : prevNodes;
    });
  }, [draft.nodes, loadLayout, nodes.length, setNodes]);

  // ============================================================
  // DRAG & DROP: Add new node from palette
  // ============================================================
  const onDragOver = useCallback((event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
  }, []);

  const onDrop = useCallback(
    (event: DragEvent<HTMLDivElement>) => {
      event.preventDefault();

      const type = event.dataTransfer.getData("application/reactflow") as NodeType;
      if (!type) return;

      const position = screenToFlowPosition({
        x: event.clientX,
        y: event.clientY,
      });

      const nodeId = generateId();
      const newNode: GraphNode = {
        node_id: nodeId,
        object_type_id: type,
        name: t("productEditor.graphCanvas.newNode", { type }),
        description: "",
      };

      saveNodePosition(nodeId, position);

      const flowNode: PredixorNode = {
        id: nodeId,
        type,
        position,
        data: {
          node_id: nodeId,
          object_type_id: type,
          name: newNode.name,
          description: newNode.description,
        } as PredixorNodeData,
      } as PredixorNode;

      setNodes((nds) => [...nds, flowNode]);
      addNode(newNode);
      selectElement({ type: "node", id: nodeId });
    },
    [screenToFlowPosition, generateId, saveNodePosition, setNodes, addNode, selectElement, t]
  );

  // ============================================================
  // EDGE CREATION — write only to store; flow edges are derived.
  // ============================================================
  const onConnect = useCallback(
    (connection: Connection) => {
      if (!connection.source || !connection.target) return;
      if (connection.source === connection.target) return;

      const edgeId = generateId();
      const newEdge: GraphEdge = {
        edge_id: edgeId,
        from_node_id: connection.source,
        to_node_id: connection.target,
      };

      addEdge(newEdge);
      selectElement({ type: "edge", id: edgeId });
    },
    [generateId, addEdge, selectElement]
  );

  // ============================================================
  // CHANGE HANDLERS
  // ============================================================
  const handleNodesChange = useCallback(
    (changes: NodeChange<PredixorNode>[]) => {
      onNodesChange(changes);

      let dragJustEnded = false;
      for (const change of changes) {
        if (change.type === "position") {
          if (change.dragging === true) {
            isDraggingRef.current = true;
          } else if (change.dragging === false) {
            if (isDraggingRef.current) dragJustEnded = true;
            isDraggingRef.current = false;
            if (change.position) {
              saveNodePosition(change.id, change.position);
            }
          }
        }
        if (change.type === "remove") {
          deleteNode(change.id);
        }
      }

      // Apply any ID mapping that was deferred during the drag (rare race
      // where auto-save resolves while the user is dragging).
      if (dragJustEnded && lastIdMapping && Object.keys(lastIdMapping).length > 0) {
        setNodes((prev) =>
          prev.map((n) => {
            const newId = lastIdMapping[n.id];
            if (!newId) return n;
            return { ...n, id: newId, data: { ...n.data, node_id: newId } };
          })
        );
        clearLastIdMapping();
      }
    },
    [onNodesChange, saveNodePosition, deleteNode, lastIdMapping, setNodes, clearLastIdMapping]
  );

  const handleEdgesChange = useCallback(
    (changes: EdgeChange<PredixorEdge>[]) => {
      for (const change of changes) {
        if (change.type === "remove") {
          deleteEdge(change.id);
        }
      }
    },
    [deleteEdge]
  );

  // ============================================================
  // KEYBOARD: Delete selected element
  // ============================================================
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Delete" && event.key !== "Backspace") return;
      if (!selectedElement) return;
      if (["INPUT", "TEXTAREA"].includes(document.activeElement?.tagName || "")) return;

      if (selectedElement.type === "node") {
        deleteNode(selectedElement.id);
        setNodes((nds) => nds.filter((n) => n.id !== selectedElement.id));
      } else if (selectedElement.type === "edge") {
        deleteEdge(selectedElement.id);
      }
      selectElement(null);
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedElement, deleteNode, deleteEdge, selectElement, setNodes]);

  // ============================================================
  // SELECTION
  // ============================================================
  const handleNodeClick = useCallback(
    (_event: React.MouseEvent, node: PredixorNode) => {
      selectElement({ type: "node", id: node.id });
    },
    [selectElement]
  );

  const handleEdgeClick = useCallback(
    (_event: React.MouseEvent, edge: PredixorEdge) => {
      selectElement({ type: "edge", id: edge.id });
    },
    [selectElement]
  );

  const handlePaneClick = useCallback(() => {
    selectElement(null);
  }, [selectElement]);

  // ============================================================
  // DERIVED STATE
  // ============================================================
  const selectedNode = useMemo(() => {
    if (selectedElement?.type !== "node") return null;
    return draft.nodes.find((n) => n.node_id === selectedElement.id) || null;
  }, [selectedElement, draft.nodes]);

  const selectedEdge = useMemo(() => {
    if (selectedElement?.type !== "edge") return null;
    return draft.edges.find((e) => e.edge_id === selectedElement.id) || null;
  }, [selectedElement, draft.edges]);

  // Threat / access status for nodes — preserves object identity when nothing changed
  // so React Flow's diffing and React.memo on custom nodes stay effective during drag.
  const nodesWithStatus = useMemo(() => {
    let accessibleNodeIds: Set<string> | null = null;
    let candidateNodeIds: Set<string> | null = null;

    if (selectedEdge?.access_selector) {
      const status = getAccessScopeStatus(selectedEdge, draft);
      if (status === "unrestricted" || status === "scoped") {
        const accessible = getAccessibleDownstreamNodes(selectedEdge, draft) || [];
        accessibleNodeIds = new Set(accessible.map((n) => n.node_id));

        const selector = selectedEdge.access_selector;
        const candidates = draft.edges
          .filter((e) => e.from_node_id === selectedEdge.to_node_id)
          .map((e) => draft.nodes.find((n) => n.node_id === e.to_node_id))
          .filter((n): n is GraphNode => n?.object_type_id === selector.selects_from);
        candidateNodeIds = new Set(candidates.map((n) => n.node_id));
      }
    }

    return nodes.map((node) => {
      const threat = computeThreatStatus(node.id, analysis);

      let accessStatus: AccessStatus = "neutral";
      if (candidateNodeIds && accessibleNodeIds) {
        if (candidateNodeIds.has(node.id)) {
          accessStatus = accessibleNodeIds.has(node.id) ? "accessible" : "inaccessible";
        }
      }

      if (
        node.data.threatStatus === threat.status &&
        node.data.threatCount === threat.count &&
        node.data.accessStatus === accessStatus
      ) {
        return node;
      }
      return {
        ...node,
        data: {
          ...node.data,
          threatStatus: threat.status,
          threatCount: threat.count,
          accessStatus,
        },
      };
    });
  }, [nodes, analysis, selectedEdge, draft]);

  // Object types that are leaves in the edge-schema graph (appear as a target
  // but never as a source). Edges TO these types render with the labeled
  // "endpoint" style (McpToToolEdge) — they're access-selector destinations,
  // not transit hops. Derived from schemas so new types added at runtime work
  // without code changes.
  const leafObjectTypes = useMemo(() => {
    const sources = new Set(edgeSchemas.map((s) => s.from_object_type));
    const leaves = new Set<string>();
    for (const s of edgeSchemas) {
      if (!sources.has(s.to_object_type)) leaves.add(s.to_object_type);
    }
    return leaves;
  }, [edgeSchemas]);

  // Derive flow edges from store. Single source of truth — survives ID remapping.
  const flowEdges = useMemo<PredixorEdge[]>(() => {
    const nodeById = new Map(draft.nodes.map((n) => [n.node_id, n]));
    return draft.edges.map((e) => {
      const toNode = nodeById.get(e.to_node_id);
      const isLeafTarget = !!toNode && leafObjectTypes.has(toNode.object_type_id);
      const edgeType = isLeafTarget ? "mcp_to_tool" : "default";
      const threat = computeThreatStatus(e.edge_id, analysis);
      const isSelected =
        selectedElement?.type === "edge" && selectedElement.id === e.edge_id;

      const data: PredixorEdgeData = {
        edge_id: e.edge_id,
        from_node_id: e.from_node_id,
        to_node_id: e.to_node_id,
        access_selector: e.access_selector,
        threatStatus: threat.status,
        threatCount: threat.count,
        toolName: toNode?.name,
      };

      return {
        id: e.edge_id,
        source: e.from_node_id,
        target: e.to_node_id,
        type: edgeType,
        selected: isSelected,
        data,
      } as PredixorEdge;
    });
  }, [draft.edges, draft.nodes, analysis, selectedElement, leafObjectTypes]);

  const reactFlowWrapper = useRef<HTMLDivElement>(null);

  return (
    <div className="relative h-full w-full" ref={reactFlowWrapper}>
      <ReactFlow
        nodes={nodesWithStatus}
        edges={flowEdges}
        onNodesChange={handleNodesChange}
        onEdgesChange={handleEdgesChange}
        onConnect={onConnect}
        onDragOver={onDragOver}
        onDrop={onDrop}
        onNodeClick={handleNodeClick}
        onEdgeClick={handleEdgeClick}
        onPaneClick={handlePaneClick}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        fitView
        fitViewOptions={{ padding: 0.2 }}
        minZoom={0.1}
        maxZoom={2}
      >
        <Background variant={BackgroundVariant.Dots} gap={20} size={1} />
        <Controls showInteractive={false} />
      </ReactFlow>

      <NodePalette />

      {(selectedNode || selectedEdge) && (
        <div className="absolute top-0 right-0 bottom-0 w-[360px] z-10">
          <NodeDetailPanel node={selectedNode} edge={selectedEdge} onClose={handlePaneClick} />
        </div>
      )}
    </div>
  );
}

export function GraphCanvas() {
  const { currentProductId } = useGraphStore();
  // key remounts the inner canvas on product switch, ensuring clean init.
  return (
    <ReactFlowProvider>
      <GraphCanvasInner key={currentProductId ?? "new"} />
    </ReactFlowProvider>
  );
}
