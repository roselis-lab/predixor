// predixor/src/components/DataPanel.tsx

import { useState, useEffect } from "react";
import YAML from "yaml";
import { useGraphStore } from "../lib/store";
import type { ProductMetadata, ProductFile, GraphState } from "../lib/types";

// Helper function to sanitize product names for filenames
const sanitizeFilename = (name: string): string => {
  const sanitized = name.trim().replace(/\s+/g, "-").toLowerCase();
  return sanitized || "untitled";
};

/**
 * Download file helper
 */
function downloadFile(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Export GraphState to ProductFile YAML format
 */
function exportProductYaml(state: GraphState, metadata: ProductMetadata): string {
  const productFile: ProductFile = {
    product: metadata,
    nodes: state.nodes,
    edges: state.edges,
    predicate_values: {
      nodes: state.node_predicate_values.map((pv) => ({
        node_id: pv.node_id,
        predicate_key: pv.predicate_key,
        value: pv.predicate_value,
      })),
      edges: state.edge_predicate_values.map((pv) => ({
        edge_id: pv.edge_id,
        predicate_key: pv.predicate_key,
        value: pv.predicate_value,
      })),
    },
  };
  return YAML.stringify(productFile);
}

/**
 * Export GraphState to ProductFile JSON format
 */
function exportProductJson(state: GraphState, metadata: ProductMetadata): string {
  const productFile: ProductFile = {
    product: metadata,
    nodes: state.nodes,
    edges: state.edges,
    predicate_values: {
      nodes: state.node_predicate_values.map((pv) => ({
        node_id: pv.node_id,
        predicate_key: pv.predicate_key,
        value: pv.predicate_value,
      })),
      edges: state.edge_predicate_values.map((pv) => ({
        edge_id: pv.edge_id,
        predicate_key: pv.predicate_key,
        value: pv.predicate_value,
      })),
    },
  };
  return JSON.stringify(productFile, null, 2);
}

/**
 * Export analysis report as Markdown
 */
function exportReportMarkdown(
  analysis: NonNullable<ReturnType<typeof useGraphStore>["analysis"]>,
  state: GraphState,
  metadata: ProductMetadata
): string {
  const lines: string[] = [
    `# Threat Analysis Report: ${metadata.name}`,
    "",
    `**Version:** ${metadata.version || "N/A"}`,
    `**Assessor:** ${metadata.assessor || "N/A"}`,
    `**Date:** ${metadata.assessed_at || new Date().toISOString().split("T")[0]}`,
    "",
    "## Summary",
    "",
    `- **Applicable Threats:** ${analysis.summary.applicable_threat_count}`,
    `- **Deployable Controls:** ${analysis.summary.deployable_controls}`,
    `- **Gaps:** ${analysis.summary.gaps}`,
    "",
    "## Applicable Threats",
    "",
  ];

  // Group threats by threat_id
  const threatGroups = new Map<string, typeof analysis.applicable_threats>();
  for (const t of analysis.applicable_threats) {
    const existing = threatGroups.get(t.threat_id) || [];
    existing.push(t);
    threatGroups.set(t.threat_id, existing);
  }

  for (const [threatId, cases] of threatGroups) {
    lines.push(`### ${threatId}`);
    lines.push("");
    lines.push(`**Affected targets:** ${cases.length}`);
    lines.push("");

    for (const c of cases) {
      const target = state.nodes.find((n) => n.node_id === c.target_id);
      lines.push(`- ${target?.name || c.target_id} (${c.case_id})`);
      if (c.required_controls.length > 0) {
        lines.push(`  - Required controls: ${c.required_controls.join(", ")}`);
      }
    }
    lines.push("");
  }

  return lines.join("\n");
}

export function DataPanel() {
  const {
    draft,
    draftMetadata,
    predicates,
    threats,
    controls,
    analysis,
    setProductMetadata,
    resetProduct,
    currentProductId,
    // Assessment state
    currentAssessmentId,
    assessments,
    loadAssessments,
    createAssessment,
    setCurrentAssessment,
  } = useGraphStore();

  const [exportFormat, setExportFormat] = useState<"yaml" | "json">("yaml");
  const [isCreatingAssessment, setIsCreatingAssessment] = useState(false);

  // Load assessments when product changes
  useEffect(() => {
    if (currentProductId) {
      loadAssessments(currentProductId);
    }
  }, [currentProductId, loadAssessments]);

  // Handler for creating a new assessment
  const handleCreateAssessment = async () => {
    if (!currentProductId) return;
    setIsCreatingAssessment(true);
    try {
      // Use current date as library version
      const libraryVersion = new Date().toISOString().split("T")[0];
      await createAssessment(currentProductId, libraryVersion);
    } catch (err) {
      console.error("Failed to create assessment:", err);
    } finally {
      setIsCreatingAssessment(false);
    }
  };

  // Export handlers
  const handleExportProduct = () => {
    const filename = `${sanitizeFilename(draftMetadata.name)}-product.${exportFormat}`;
    const content =
      exportFormat === "yaml"
        ? exportProductYaml(draft, draftMetadata)
        : exportProductJson(draft, draftMetadata);

    downloadFile(
      content,
      filename,
      exportFormat === "yaml" ? "text/yaml" : "application/json"
    );
  };

  const handleExportReport = () => {
    if (!analysis) {
      return;
    }

    const content = exportReportMarkdown(analysis, draft, draftMetadata);
    const filename = `${sanitizeFilename(draftMetadata.name)}-report.md`;
    downloadFile(content, filename, "text/markdown");
  };

  // Metadata handlers
  const handleMetadataChange = (field: keyof ProductMetadata, value: string) => {
    setProductMetadata({
      ...draftMetadata,
      [field]: value,
    });
  };

  return (
    <div className="p-4 space-y-4">
      <h3 className="font-semibold text-sm">Data Management</h3>

      {/* Product Metadata */}
      <div className="space-y-2">
        <h4 className="text-xs font-medium text-muted-foreground uppercase">Product Info</h4>
        <input
          type="text"
          placeholder="Product Name"
          value={draftMetadata.name}
          onChange={(e) => handleMetadataChange("name", e.target.value)}
          className="w-full px-2 py-1 text-sm border rounded"
        />
        <input
          type="text"
          placeholder="Version"
          value={draftMetadata.version || ""}
          onChange={(e) => handleMetadataChange("version", e.target.value)}
          className="w-full px-2 py-1 text-sm border rounded"
        />
        <input
          type="text"
          placeholder="Assessor"
          value={draftMetadata.assessor || ""}
          onChange={(e) => handleMetadataChange("assessor", e.target.value)}
          className="w-full px-2 py-1 text-sm border rounded"
        />
        {currentProductId && (
          <p className="text-xs text-muted-foreground">
            Product ID: {currentProductId}
          </p>
        )}
      </div>

      {/* Reset */}
      <div className="space-y-2">
        <button
          onClick={resetProduct}
          className="w-full px-3 py-2 text-sm border rounded hover:bg-muted"
        >
          Reset / New Product
        </button>
      </div>

      {/* Assessment Management */}
      {currentProductId && (
        <div className="space-y-2">
          <h4 className="text-xs font-medium text-muted-foreground uppercase">Assessment</h4>

          {assessments.length > 0 ? (
            <select
              value={currentAssessmentId || ""}
              onChange={(e) => setCurrentAssessment(e.target.value || null)}
              className="w-full px-2 py-1.5 text-sm border rounded"
            >
              <option value="">Select assessment...</option>
              {assessments.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.status === "draft" ? "📝 " : "✅ "}
                  Assessment v{a.revision_number} ({a.status})
                </option>
              ))}
            </select>
          ) : (
            <p className="text-xs text-muted-foreground">No assessments yet</p>
          )}

          <button
            onClick={handleCreateAssessment}
            disabled={isCreatingAssessment || !currentProductId}
            className="w-full px-3 py-2 text-sm border rounded hover:bg-muted disabled:opacity-50"
          >
            {isCreatingAssessment ? "Creating..." : "Create Assessment"}
          </button>

          {currentAssessmentId && (
            <p className="text-xs text-green-600">
              ✓ Assessment active - ThreatsView enabled
            </p>
          )}
        </div>
      )}

      {/* Export */}
      <div className="space-y-2">
        <h4 className="text-xs font-medium text-muted-foreground uppercase">Export</h4>

        {/* Format selector for product export */}
        <div className="flex gap-2 text-xs">
          <label className="flex items-center gap-1">
            <input
              type="radio"
              name="exportFormat"
              checked={exportFormat === "yaml"}
              onChange={() => setExportFormat("yaml")}
            />
            YAML
          </label>
          <label className="flex items-center gap-1">
            <input
              type="radio"
              name="exportFormat"
              checked={exportFormat === "json"}
              onChange={() => setExportFormat("json")}
            />
            JSON
          </label>
        </div>

        <button
          onClick={handleExportProduct}
          className="w-full px-3 py-2 text-sm border rounded hover:bg-muted"
        >
          Export Product File
        </button>
        <button
          onClick={handleExportReport}
          className="w-full px-3 py-2 text-sm border rounded hover:bg-muted"
          disabled={!analysis}
        >
          Export Report (Markdown)
        </button>
      </div>

      {/* Stats */}
      <div className="text-xs text-muted-foreground">
        <p>Nodes: {draft.nodes.length}</p>
        <p>Edges: {draft.edges.length}</p>
        <p>Predicate Values: {draft.node_predicate_values.length + draft.edge_predicate_values.length}</p>
      </div>

      {/* Threat Library Stats */}
      <div className="border-t pt-4">
        <h4 className="text-xs font-medium text-muted-foreground uppercase mb-2">Threat Library</h4>
        <p className="text-xs text-muted-foreground">
          Predicates: {predicates.length} | Threats: {threats.length} | Controls: {controls.length}
        </p>
      </div>
    </div>
  );
}
