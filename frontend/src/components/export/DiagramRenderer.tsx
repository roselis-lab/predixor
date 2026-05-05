import { useEffect, useRef } from "react";
import { ReactFlow, ReactFlowProvider, Background, type Node, type Edge } from "@xyflow/react";
import { toPng } from "html-to-image";
import { useGraphStore } from "../../lib/store";

interface Props {
  enabled: boolean;
  onPngReady: (dataUrl: string | null) => void;
}

export function DiagramRenderer({ enabled, onPngReady }: Props) {
  const { draft } = useGraphStore();
  const containerRef = useRef<HTMLDivElement>(null);

  const rfNodes: Node[] = draft.nodes.map((n, i) => ({
    id: n.node_id,
    position: { x: (i % 4) * 200, y: Math.floor(i / 4) * 120 },
    data: { label: n.name || n.node_id },
  }));
  const rfEdges: Edge[] = draft.edges.map((e) => ({
    id: e.edge_id,
    source: e.from_node_id,
    target: e.to_node_id,
  }));

  useEffect(() => {
    if (!enabled) {
      onPngReady(null);
      return;
    }
    const handle = requestAnimationFrame(async () => {
      const el = containerRef.current?.querySelector(".react-flow") as HTMLElement | null;
      if (!el) return;
      try {
        const dataUrl = await toPng(el, { pixelRatio: 2, backgroundColor: "#ffffff", skipFonts: true });
        onPngReady(dataUrl);
      } catch (err) {
        console.error("Diagram capture failed:", err);
        onPngReady(null);
      }
    });
    return () => cancelAnimationFrame(handle);
  }, [enabled, draft.nodes, draft.edges, onPngReady]);

  if (!enabled) return null;

  return (
    <div
      ref={containerRef}
      style={{ position: "absolute", left: -9999, top: -9999, width: 800, height: 600 }}
      aria-hidden
    >
      <ReactFlowProvider>
        <ReactFlow nodes={rfNodes} edges={rfEdges} fitView>
          <Background />
        </ReactFlow>
      </ReactFlowProvider>
    </div>
  );
}
