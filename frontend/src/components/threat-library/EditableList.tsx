import { Plus, X } from "lucide-react";

interface EditableListProps<T> {
  items: T[];
  onChange: (items: T[]) => void;
  editing: boolean;
  renderItem: (item: T, index: number) => React.ReactNode;
  renderEditItem: (item: T, index: number, onChange: (items: T[]) => void) => React.ReactNode;
  addLabel?: string;
  createEmptyItem: () => T;
  emptyMessage?: string;
}

export function EditableList<T>({
  items,
  onChange,
  editing,
  renderItem,
  renderEditItem,
  addLabel = "Add",
  createEmptyItem,
  emptyMessage,
}: EditableListProps<T>) {
  if (!editing) {
    if (!items || items.length === 0) {
      return emptyMessage ? (
        <p className="text-sm text-navy-500">{emptyMessage}</p>
      ) : null;
    }
    return (
      <ul className="space-y-2">
        {items.map((item, i) => (
          <li key={i}>{renderItem(item, i)}</li>
        ))}
      </ul>
    );
  }

  return (
    <div className="space-y-2">
      {items.map((item, i) => (
        <div key={i} className="flex items-start gap-2">
          <div className="flex-1">
            {renderEditItem(item, i, onChange)}
          </div>
          <button
            onClick={() => onChange(items.filter((_, idx) => idx !== i))}
            className="p-1 text-navy-400 hover:text-crimson-600 transition-colors flex-shrink-0 mt-1"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ))}
      <button
        onClick={() => onChange([...items, createEmptyItem()])}
        className="flex items-center gap-1 text-xs text-crimson-600 hover:text-crimson-700 font-medium"
      >
        <Plus className="w-3 h-3" />
        {addLabel}
      </button>
    </div>
  );
}
