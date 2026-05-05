import { useState, useEffect, useRef, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useGraphStore } from "../lib/store";
import type { ImportDiff, ProductYamlFile } from "../lib/types";
import {
  exportToYaml,
  parseYaml,
  validateProductYaml,
  computeDiff,
  createBackup,
  restoreBackup,
  deriveNodeTypes,
} from "../lib/product-yaml";
import { ImportPreviewModal } from "../components/ImportPreviewModal";
import { productsApi } from "../lib/api-client";
import {
  Download,
  Layers,
  GitBranch,
  Settings,
  AlertCircle,
  CheckCircle,
  Plus,
  RefreshCw,
  Upload,
  FileDown,
  Copy,
  Check,
  X,
  ClipboardPaste,
  Shield,
} from "lucide-react";

const sanitizeFilename = (name: string): string => {
  const sanitized = name.trim().replace(/\s+/g, "-").toLowerCase();
  return sanitized || "untitled";
};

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

export function OverviewPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const {
    draft,
    draftMetadata,
    predicates,
    edgeSchemas,
    threats,
    controls,
    currentProductId,
    currentAssessmentId,
    assessments,
    loadAssessments,
    createAssessment,
    setCurrentAssessment,
    importProduct,
    restoreFromBackup,
    setProductMetadata,
  } = useGraphStore();

  const validNodeTypes = deriveNodeTypes(predicates, edgeSchemas);

  const [isCreatingAssessment, setIsCreatingAssessment] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const [editingField, setEditingField] = useState<"name" | "version" | null>(null);
  const [editValue, setEditValue] = useState("");

  const [importDiff, setImportDiff] = useState<ImportDiff | null>(null);
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const [parsedImportData, setParsedImportData] = useState<ProductYamlFile | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [lastBackupKey, setLastBackupKey] = useState<string | null>(null);

  useEffect(() => {
    if (currentProductId) {
      loadAssessments(currentProductId);
    }
  }, [currentProductId, loadAssessments]);

  const nodeCount = draft.nodes.length;
  const edgeCount = draft.edges.length;
  const predicateCount = draft.node_predicate_values.length + draft.edge_predicate_values.length;

  const connectionTexts = useMemo(() => {
    return draft.edges.map((edge) => {
      const from = draft.nodes.find((n) => n.node_id === edge.from_node_id);
      const to = draft.nodes.find((n) => n.node_id === edge.to_node_id);
      return `${from?.name || edge.from_node_id} → ${to?.name || edge.to_node_id}`;
    });
  }, [draft.edges, draft.nodes]);

  const startEditing = (field: "name" | "version") => {
    setEditingField(field);
    setEditValue(field === "name" ? draftMetadata.name : (draftMetadata.version || ""));
  };

  const commitEdit = () => {
    if (!editingField) return;
    const trimmed = editValue.trim();
    if (editingField === "name" && trimmed) {
      setProductMetadata({ ...draftMetadata, name: trimmed });
    } else if (editingField === "version") {
      setProductMetadata({ ...draftMetadata, version: trimmed });
    }
    setEditingField(null);
  };

  const cancelEdit = () => {
    setEditingField(null);
  };

  const handleCreateAssessment = async () => {
    if (!currentProductId) return;
    setIsCreatingAssessment(true);
    try {
      const libraryVersion = new Date().toISOString().split("T")[0];
      await createAssessment(currentProductId, libraryVersion);
    } catch (err) {
      console.error("Failed to create assessment:", err);
    } finally {
      setIsCreatingAssessment(false);
    }
  };

  const handleDeleteProduct = async () => {
    if (!currentProductId) return;
    setIsDeleting(true);
    try {
      await productsApi.delete(currentProductId);
      navigate("/", { viewTransition: true });
    } catch (err) {
      console.error("Failed to delete product:", err);
    } finally {
      setIsDeleting(false);
      setShowDeleteConfirm(false);
    }
  };

  const [copiedTemplate, setCopiedTemplate] = useState(false);

  const handleDownloadTemplate = async () => {
    const content = await productsApi.getTemplate();
    downloadFile(content, "product-template.yaml", "text/yaml");
  };

  const handleCopyTemplate = async () => {
    const content = await productsApi.getTemplate();
    await navigator.clipboard.writeText(content);
    setCopiedTemplate(true);
    setTimeout(() => setCopiedTemplate(false), 2000);
  };

  const handleExportProductYaml = () => {
    const content = exportToYaml(draft, draftMetadata);
    const filename = `${sanitizeFilename(draftMetadata.name)}-product.yaml`;
    downloadFile(content, filename, "text/yaml");
  };

  const processYamlContent = (content: string) => {
    setImportErrors([]);
    setImportDiff(null);
    setParsedImportData(null);
    try {
      const { data, errors: parseErrors } = parseYaml(content);
      if (parseErrors.length > 0 || !data) {
        setImportErrors(parseErrors.map((e) => (e.line ? `Line ${e.line}: ${e.message}` : e.message)));
        return;
      }
      const validationErrors = validateProductYaml(data, predicates, validNodeTypes);
      if (validationErrors.length > 0) {
        setImportErrors(validationErrors.map((e) => e.message + (e.suggestion ? ` - ${e.suggestion}` : "")));
        return;
      }
      const diff = computeDiff(draft, data, predicates);
      setParsedImportData(data);
      setImportDiff(diff);
    } catch (e) {
      setImportErrors([`Failed to parse YAML: ${(e as Error).message}`]);
    }
  };

  const handleFileSelect = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const content = await file.text();
    processYamlContent(content);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleClipboardImport = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        setImportErrors([t("overview.toast.clipboardEmpty")]);
        return;
      }
      processYamlContent(text);
    } catch {
      setImportErrors([t("overview.toast.clipboardFailed")]);
    }
  };

  const handleImportConfirm = () => {
    if (!parsedImportData) return;
    const backupKey = createBackup(draft, draftMetadata, currentProductId);
    setLastBackupKey(backupKey);
    importProduct(parsedImportData);
    setImportDiff(null);
    setParsedImportData(null);
    setToastMessage(t("overview.toast.backupCreated"));
    setTimeout(() => setToastMessage(null), 5000);
  };

  const handleUndo = () => {
    if (!lastBackupKey) return;
    const backup = restoreBackup(lastBackupKey);
    if (backup) {
      restoreFromBackup(backup);
      setToastMessage(null);
      setLastBackupKey(null);
    }
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="max-w-3xl mx-auto p-6 space-y-5">

        {/* Product header */}
        <div>
          <div className="flex items-center gap-2">
            {editingField === "name" ? (
              <input
                autoFocus
                value={editValue}
                onChange={(e) => setEditValue(e.target.value)}
                onBlur={commitEdit}
                onKeyDown={(e) => { if (e.key === "Enter") commitEdit(); if (e.key === "Escape") cancelEdit(); }}
                className="text-lg font-semibold text-navy-900 bg-white border border-crimson-300 rounded px-2 py-0.5 focus:outline-none focus:ring-2 focus:ring-crimson-500"
              />
            ) : (
              <h1
                onClick={() => startEditing("name")}
                className="text-lg font-semibold text-navy-900 cursor-pointer hover:text-crimson-600 transition-colors"
              >
                {draftMetadata.name}
              </h1>
            )}
            {editingField === "version" ? (
              <input
                autoFocus
                value={editValue}
                onChange={(e) => setEditValue(e.target.value)}
                onBlur={commitEdit}
                onKeyDown={(e) => { if (e.key === "Enter") commitEdit(); if (e.key === "Escape") cancelEdit(); }}
                placeholder="v1.0"
                className="bg-white border border-crimson-300 rounded px-2 py-0.5 text-xs font-mono text-navy-600 w-20 focus:outline-none focus:ring-2 focus:ring-crimson-500"
              />
            ) : (
              <span
                onClick={() => startEditing("version")}
                className="bg-navy-50 border border-navy-200 rounded px-2 py-0.5 text-xs font-mono text-navy-600 cursor-pointer hover:border-navy-300 transition-colors"
              >
                {draftMetadata.version || "v…"}
              </span>
            )}
          </div>
          {currentProductId && (
            <p className="text-xs text-navy-400 font-mono mt-0.5">{currentProductId}</p>
          )}
        </div>

        {/* Metadata card */}
        <div className="bg-white rounded-lg border border-navy-200 overflow-hidden">
          <div className="px-4 py-2.5 border-b border-navy-100 bg-navy-50">
            <h2 className="font-medium text-sm text-navy-900">{t("overview.metadata.title")}</h2>
          </div>
          <div className="p-4 space-y-2 text-xs">
            <MetadataRow
              label={t("overview.metadata.description")}
              value={draftMetadata.description}
              placeholder={t("overview.metadata.descriptionPlaceholder")}
              onChange={(v) => setProductMetadata({ ...draftMetadata, description: v || undefined })}
              multiline
            />
            <MetadataRow
              label={t("overview.metadata.comment")}
              value={draftMetadata.comment}
              placeholder={t("overview.metadata.commentPlaceholder")}
              onChange={(v) => setProductMetadata({ ...draftMetadata, comment: v || undefined })}
              multiline
            />
            <MetadataRow
              label={t("overview.metadata.repositoryUrl")}
              value={draftMetadata.repository_url}
              placeholder={t("overview.metadata.repositoryUrlPlaceholder")}
              onChange={(v) => setProductMetadata({ ...draftMetadata, repository_url: v || undefined })}
            />
            <MetadataRow
              label={t("overview.metadata.contact")}
              value={draftMetadata.contact}
              placeholder={t("overview.metadata.contactPlaceholder")}
              onChange={(v) => setProductMetadata({ ...draftMetadata, contact: v || undefined })}
            />
            <MetadataRow
              label={t("overview.metadata.assessor")}
              value={draftMetadata.assessor}
              placeholder={t("overview.metadata.assessorPlaceholder")}
              onChange={(v) => setProductMetadata({ ...draftMetadata, assessor: v || undefined })}
            />
            <MetadataDateRow
              label={t("overview.metadata.assessedAt")}
              value={draftMetadata.assessed_at}
              onChange={(v) => setProductMetadata({ ...draftMetadata, assessed_at: v || undefined })}
            />
            <MetadataReadOnlyRow
              label={t("overview.metadata.createdAt")}
              value={
                draftMetadata.created_at
                  ? new Date(draftMetadata.created_at).toLocaleDateString()
                  : t("overview.metadata.notSet")
              }
            />
          </div>
        </div>

        {/* Stats pills */}
        <div className="flex flex-wrap gap-1.5">
          {([
            { icon: Layers, count: nodeCount, label: t("overview.stats.nodes") },
            { icon: GitBranch, count: edgeCount, label: t("overview.stats.edges") },
            { icon: Settings, count: predicateCount, label: t("overview.stats.predicates") },
            { icon: AlertCircle, count: threats.length, label: t("overview.stats.threats") },
            { icon: Shield, count: controls.length, label: t("overview.stats.controls") },
          ] as const).map(({ icon: Icon, count, label }) => (
            <span
              key={label}
              className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-navy-200 rounded-full text-xs text-navy-600"
            >
              <Icon className="w-3 h-3 text-navy-400" />
              <span className="font-medium text-navy-900">{count}</span> {label}
            </span>
          ))}
        </div>

        {/* Connections line */}
        {connectionTexts.length > 0 && (
          <div className="flex items-center gap-1.5 text-xs text-navy-500">
            <GitBranch className="w-3.5 h-3.5 text-navy-400" />
            {connectionTexts.map((text, i) => (
              <span key={i} className="flex items-center gap-1.5">
                {i > 0 && <span className="text-navy-300">·</span>}
                <span>{text}</span>
              </span>
            ))}
          </div>
        )}

        {/* Data card */}
        <div className="bg-white rounded-lg border border-navy-200 overflow-hidden">
          <div className="px-4 py-2.5 border-b border-navy-100 bg-navy-50">
            <h2 className="font-medium text-sm text-navy-900">{t("overview.data.title")}</h2>
          </div>
          <div className="p-4 space-y-3">
            <div>
              <div className="text-[10px] uppercase tracking-wide text-navy-400 font-medium mb-1.5">
                {t("overview.data.exportLabel")}
              </div>
              <div className="flex gap-2">
                <div className="flex-1 flex">
                  <button
                    onClick={handleDownloadTemplate}
                    className="flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 border border-navy-200 rounded-l-md text-xs font-medium text-navy-700 hover:bg-navy-50 transition-colors"
                  >
                    <FileDown className="w-3.5 h-3.5 text-navy-400" />
                    {t("overview.data.template")}
                  </button>
                  <button
                    onClick={handleCopyTemplate}
                    title={copiedTemplate ? t("common.copied") : t("overview.data.copyTemplate")}
                    className="flex items-center justify-center px-2 py-1.5 border border-navy-200 border-l-0 rounded-r-md text-navy-700 hover:bg-navy-50 transition-colors"
                  >
                    {copiedTemplate
                      ? <Check className="w-3.5 h-3.5 text-green-500" />
                      : <Copy className="w-3.5 h-3.5 text-navy-400" />
                    }
                  </button>
                </div>
                <button
                  onClick={handleExportProductYaml}
                  className="flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 border border-navy-200 rounded-md text-xs font-medium text-navy-700 hover:bg-navy-50 transition-colors"
                >
                  <Download className="w-3.5 h-3.5 text-navy-400" />
                  {t("overview.data.productYaml")}
                </button>
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wide text-navy-400 font-medium mb-1.5">
                {t("overview.data.importLabel")}
              </div>
              <div className="flex gap-2">
                <input ref={fileInputRef} type="file" accept=".yaml,.yml" onChange={handleFileSelect} className="hidden" />
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 border border-navy-200 rounded-md text-xs font-medium text-navy-700 hover:bg-navy-50 transition-colors"
                >
                  <Upload className="w-3.5 h-3.5 text-navy-400" />
                  {t("overview.data.fromFile")}
                </button>
                <button
                  onClick={handleClipboardImport}
                  className="flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 border border-navy-200 rounded-md text-xs font-medium text-navy-700 hover:bg-navy-50 transition-colors"
                >
                  <ClipboardPaste className="w-3.5 h-3.5 text-navy-400" />
                  {t("overview.data.fromClipboard")}
                </button>
              </div>
            </div>
            {importErrors.length > 0 && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg">
                <div className="flex items-center gap-2 text-red-700 font-medium text-xs mb-1.5">
                  <AlertCircle className="w-3.5 h-3.5" />
                  {t("overview.data.validationFailed")}
                </div>
                <ul className="text-xs text-red-600 space-y-0.5">
                  {importErrors.map((error, i) => <li key={i}>{error}</li>)}
                </ul>
              </div>
            )}
          </div>
        </div>

        {/* Assessment card */}
        <div className="bg-white rounded-lg border border-navy-200 overflow-hidden">
          <div className="px-4 py-2.5 border-b border-navy-100 bg-navy-50">
            <h2 className="font-medium text-sm text-navy-900">{t("overview.assessment.title")}</h2>
          </div>
          <div className="p-4 space-y-3">
            <div className="flex gap-2 items-center">
              {assessments.length > 0 ? (
                <select
                  value={currentAssessmentId || ""}
                  onChange={(e) => setCurrentAssessment(e.target.value || null)}
                  className="flex-1 px-3 py-1.5 text-xs border border-navy-200 rounded-md focus:outline-none focus:ring-2 focus:ring-crimson-500 focus:border-crimson-500 bg-white"
                >
                  <option value="">{t("overview.assessment.selectPlaceholder")}</option>
                  {assessments.map((a) => (
                    <option key={a.id} value={a.id}>
                      v{a.revision_number} ({a.status}) — {new Date(a.created_at).toLocaleDateString()}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="text-xs text-navy-400">{t("overview.assessment.noAssessments")}</span>
              )}
              <button
                onClick={handleCreateAssessment}
                disabled={isCreatingAssessment || !currentProductId}
                className="flex items-center gap-1 px-3 py-1.5 bg-crimson-600 text-white text-xs font-medium rounded-md hover:bg-crimson-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
              >
                {isCreatingAssessment ? (
                  <><RefreshCw className="w-3 h-3 animate-spin" />{t("overview.assessment.creating")}</>
                ) : (
                  <><Plus className="w-3 h-3" />{t("overview.assessment.newButton")}</>
                )}
              </button>
            </div>
            {currentAssessmentId && (
              <div className="flex items-center gap-1.5 text-xs text-green-600 bg-green-50 rounded-md px-2.5 py-1.5">
                <CheckCircle className="w-3.5 h-3.5" />
                {t("overview.assessment.active")}
              </div>
            )}
          </div>
        </div>

        {/* Delete */}
        <div className="flex justify-end pt-1">
          {showDeleteConfirm ? (
            <div className="flex items-center gap-2">
              <span className="text-xs text-red-600">{t("overview.delete.confirmMessage")}</span>
              <button
                onClick={handleDeleteProduct}
                disabled={isDeleting}
                className="text-xs font-medium text-red-600 hover:text-red-700 underline"
              >
                {isDeleting ? t("overview.delete.deleting") : t("overview.delete.confirm")}
              </button>
              <button
                onClick={() => setShowDeleteConfirm(false)}
                className="text-xs text-navy-400 hover:text-navy-600"
              >
                {t("overview.delete.cancel")}
              </button>
            </div>
          ) : (
            <button
              onClick={() => setShowDeleteConfirm(true)}
              className="text-xs text-navy-400 hover:text-red-600 underline underline-offset-2 transition-colors"
            >
              {t("overview.delete.text")}
            </button>
          )}
        </div>

      </div>

      {importDiff && (
        <ImportPreviewModal
          diff={importDiff}
          onConfirm={handleImportConfirm}
          onCancel={() => { setImportDiff(null); setParsedImportData(null); }}
        />
      )}

      {toastMessage && lastBackupKey && (
        <div className="fixed bottom-4 right-4 bg-navy-800 text-white px-4 py-3 rounded-lg shadow-lg flex items-center gap-3 z-50">
          <span className="text-sm">{toastMessage}</span>
          <button onClick={handleUndo} className="text-sm font-medium text-crimson-300 hover:text-crimson-200">
            {t("overview.toast.undo")}
          </button>
          <button onClick={() => setToastMessage(null)} className="text-navy-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}

function MetadataRow({
  label,
  value,
  placeholder,
  onChange,
  multiline = false,
}: {
  label: string;
  value: string | undefined;
  placeholder: string;
  onChange: (v: string) => void;
  multiline?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value || "");

  useEffect(() => {
    setDraft(value || "");
  }, [value]);

  if (editing) {
    const commit = () => {
      onChange(draft.trim());
      setEditing(false);
    };
    const cancel = () => {
      setDraft(value || "");
      setEditing(false);
    };
    return (
      <div className="grid grid-cols-[140px_1fr] gap-3 items-start">
        <span className="text-navy-500 font-medium pt-1">{label}</span>
        {multiline ? (
          <textarea
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === "Escape") cancel();
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) commit();
            }}
            rows={3}
            placeholder={placeholder}
            className="w-full bg-white border border-crimson-300 rounded px-2 py-1 focus:outline-none focus:ring-2 focus:ring-crimson-500 resize-y text-xs"
          />
        ) : (
          <input
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === "Enter") commit();
              if (e.key === "Escape") cancel();
            }}
            placeholder={placeholder}
            className="w-full bg-white border border-crimson-300 rounded px-2 py-1 focus:outline-none focus:ring-2 focus:ring-crimson-500"
          />
        )}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-[140px_1fr] gap-3 items-start">
      <span className="text-navy-500 font-medium pt-1">{label}</span>
      <button
        type="button"
        onClick={() => setEditing(true)}
        className={`text-left rounded px-2 py-1 hover:bg-navy-50 transition-colors ${
          value ? "text-navy-900" : "text-navy-300 italic"
        } ${multiline ? "whitespace-pre-wrap" : ""}`}
      >
        {value || placeholder}
      </button>
    </div>
  );
}

function MetadataDateRow({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string | undefined;
  onChange: (v: string) => void;
}) {
  return (
    <div className="grid grid-cols-[140px_1fr] gap-3 items-center">
      <span className="text-navy-500 font-medium">{label}</span>
      <input
        type="date"
        value={value ? value.split("T")[0] : ""}
        onChange={(e) => onChange(e.target.value)}
        className="bg-white border border-navy-200 rounded px-2 py-1 focus:outline-none focus:ring-2 focus:ring-crimson-500 w-fit"
      />
    </div>
  );
}

function MetadataReadOnlyRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid grid-cols-[140px_1fr] gap-3 items-center">
      <span className="text-navy-500 font-medium">{label}</span>
      <span className="text-navy-600">{value}</span>
    </div>
  );
}
