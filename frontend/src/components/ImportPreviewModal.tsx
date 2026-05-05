// predixor/src/components/ImportPreviewModal.tsx
import { X, AlertTriangle, Plus, Minus, ArrowRight } from "lucide-react";
import type { ImportDiff } from "../lib/types";

interface ImportPreviewModalProps {
  diff: ImportDiff;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ImportPreviewModal({
  diff,
  onConfirm,
  onCancel,
}: ImportPreviewModalProps) {
  const {
    summary,
    nodesAdded,
    nodesRemoved,
    edgesAdded,
    edgesRemoved,
    predicatesChanged,
  } = diff;

  const hasChanges =
    summary.nodesAdded > 0 ||
    summary.nodesRemoved > 0 ||
    summary.edgesAdded > 0 ||
    summary.edgesRemoved > 0 ||
    summary.predicatesChanged > 0;

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-white rounded-lg shadow-xl max-w-lg w-full max-h-[80vh] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
          <h2 className="text-lg font-semibold text-slate-900">Import Product</h2>
          <button
            onClick={onCancel}
            className="p-1 hover:bg-slate-100 rounded-lg"
          >
            <X className="w-5 h-5 text-slate-500" />
          </button>
        </div>

        {/* Content */}
        <div className="p-4 overflow-y-auto max-h-[60vh] space-y-4">
          {/* Warning */}
          <div className="flex gap-3 p-3 bg-amber-50 border border-amber-200 rounded-lg">
            <AlertTriangle className="w-5 h-5 text-amber-600 flex-shrink-0" />
            <div className="text-sm text-amber-800">
              <p className="font-medium">This will replace the current product state</p>
              <p className="text-amber-700">A backup will be saved to browser storage</p>
            </div>
          </div>

          {/* Summary */}
          <div className="bg-slate-50 rounded-lg p-3">
            <h3 className="text-xs font-medium text-slate-500 uppercase tracking-wide mb-2">
              Summary
            </h3>
            <div className="grid grid-cols-2 gap-2 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-600">Nodes:</span>
                <span className="font-medium">
                  {summary.nodesAdded > 0 && (
                    <span className="text-green-600">+{summary.nodesAdded}</span>
                  )}
                  {summary.nodesRemoved > 0 && (
                    <span className="text-red-600"> -{summary.nodesRemoved}</span>
                  )}
                  {summary.nodesAdded === 0 && summary.nodesRemoved === 0 && (
                    <span className="text-slate-500">0</span>
                  )}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Edges:</span>
                <span className="font-medium">
                  {summary.edgesAdded > 0 && (
                    <span className="text-green-600">+{summary.edgesAdded}</span>
                  )}
                  {summary.edgesRemoved > 0 && (
                    <span className="text-red-600"> -{summary.edgesRemoved}</span>
                  )}
                  {summary.edgesAdded === 0 && summary.edgesRemoved === 0 && (
                    <span className="text-slate-500">0</span>
                  )}
                </span>
              </div>
            </div>
          </div>

          {/* New Nodes */}
          {nodesAdded.length > 0 && (
            <div>
              <h3 className="text-xs font-medium text-slate-500 uppercase tracking-wide mb-2">
                New Nodes
              </h3>
              <ul className="space-y-1">
                {nodesAdded.map((node, i) => (
                  <li key={i} className="text-sm">
                    <div className="flex items-center gap-2">
                      <Plus className="w-4 h-4 text-green-600" />
                      <span className="font-medium">"{node.name}"</span>
                      <span className="text-slate-500">({node.type})</span>
                    </div>
                    {node.comment && (
                      <div className="pl-6 text-xs text-slate-500">
                        {node.comment}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Removed Nodes */}
          {nodesRemoved.length > 0 && (
            <div>
              <h3 className="text-xs font-medium text-slate-500 uppercase tracking-wide mb-2">
                Removed Nodes
              </h3>
              <ul className="space-y-1">
                {nodesRemoved.map((node, i) => (
                  <li key={i} className="text-sm">
                    <div className="flex items-center gap-2">
                      <Minus className="w-4 h-4 text-red-600" />
                      <span className="font-medium">"{node.name}"</span>
                      <span className="text-slate-500">({node.type})</span>
                    </div>
                    {node.comment && (
                      <div className="pl-6 text-xs text-slate-500">
                        {node.comment}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* New Edges */}
          {edgesAdded.length > 0 && (
            <div>
              <h3 className="text-xs font-medium text-slate-500 uppercase tracking-wide mb-2">
                New Edges
              </h3>
              <ul className="space-y-1">
                {edgesAdded.map((edge, i) => (
                  <li key={i} className="text-sm">
                    <div className="flex items-center gap-2">
                      <Plus className="w-4 h-4 text-green-600" />
                      <span className="font-medium">"{edge.fromName}"</span>
                      <ArrowRight className="w-4 h-4 text-slate-400" />
                      <span className="font-medium">"{edge.toName}"</span>
                    </div>
                    {edge.comment && (
                      <div className="pl-6 text-xs text-slate-500">
                        {edge.comment}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Removed Edges */}
          {edgesRemoved.length > 0 && (
            <div>
              <h3 className="text-xs font-medium text-slate-500 uppercase tracking-wide mb-2">
                Removed Edges
              </h3>
              <ul className="space-y-1">
                {edgesRemoved.map((edge, i) => (
                  <li key={i} className="text-sm">
                    <div className="flex items-center gap-2">
                      <Minus className="w-4 h-4 text-red-600" />
                      <span className="font-medium">"{edge.fromName}"</span>
                      <ArrowRight className="w-4 h-4 text-slate-400" />
                      <span className="font-medium">"{edge.toName}"</span>
                    </div>
                    {edge.comment && (
                      <div className="pl-6 text-xs text-slate-500">
                        {edge.comment}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Changed Predicates */}
          {predicatesChanged.length > 0 && (
            <div>
              <h3 className="text-xs font-medium text-slate-500 uppercase tracking-wide mb-2">
                Changed Predicates
              </h3>
              <ul className="space-y-2">
                {predicatesChanged.map((change, i) => (
                  <li key={i} className="text-sm bg-slate-50 rounded p-2">
                    <div className="font-medium text-slate-700 mb-1">
                      "{change.nodeName}"{" "}
                      <span className="text-slate-500">({change.nodeType})</span>:
                    </div>
                    <div className="pl-2 text-slate-600">
                      {change.predicateTitle}:{" "}
                      <span className="text-red-600">
                        {String(change.oldValue ?? "(not set)")}
                      </span>{" "}
                      →{" "}
                      <span className="text-green-600">
                        {String(change.newValue)}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* No Changes */}
          {!hasChanges && (
            <div className="text-center text-slate-500 py-4">
              No changes detected
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex justify-end gap-3 px-4 py-3 border-t border-slate-200 bg-slate-50">
          <button
            onClick={onCancel}
            className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            disabled={!hasChanges}
            className="px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Import & Backup
          </button>
        </div>
      </div>
    </div>
  );
}
