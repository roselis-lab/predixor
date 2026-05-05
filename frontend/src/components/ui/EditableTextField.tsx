import { useEffect, useRef, useState } from "react";

interface EditableTextFieldProps {
  value: string | undefined;
  onCommit: (next: string | undefined) => void;
  placeholder: string;
  ariaLabel: string;
  rows?: number;
  variant?: "plain" | "bordered";
}

export function EditableTextField({
  value,
  onCommit,
  placeholder,
  ariaLabel,
  rows = 2,
  variant = "plain",
}: EditableTextFieldProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value ?? "");
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!editing) setDraft(value ?? "");
  }, [value, editing]);

  useEffect(() => {
    if (editing) textareaRef.current?.focus();
  }, [editing]);

  const displayClass =
    variant === "bordered"
      ? "block w-full text-left text-xs text-navy-700 mt-1 leading-relaxed border-l-2 border-navy-200 pl-2 whitespace-pre-wrap"
      : "block w-full text-left text-xs text-navy-700 mt-1 leading-relaxed whitespace-pre-wrap";

  const editClass =
    variant === "bordered"
      ? "w-full text-xs text-navy-700 mt-1 leading-relaxed border-l-2 border-crimson-300 pl-2 bg-transparent focus:outline-none resize-none"
      : "w-full text-xs text-navy-700 mt-1 leading-relaxed bg-transparent focus:outline-none resize-none";

  if (editing) {
    return (
      <textarea
        ref={textareaRef}
        aria-label={ariaLabel}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          const trimmed = draft.trim();
          onCommit(trimmed === "" ? undefined : trimmed);
          setEditing(false);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            setDraft(value ?? "");
            setEditing(false);
          }
        }}
        placeholder={placeholder}
        className={editClass}
        rows={rows}
      />
    );
  }

  if (value && value.length > 0) {
    return (
      <button
        type="button"
        aria-label={ariaLabel}
        onClick={() => setEditing(true)}
        className={displayClass}
      >
        {value}
      </button>
    );
  }

  return (
    <button
      type="button"
      aria-label={ariaLabel}
      onClick={() => setEditing(true)}
      className="text-xs text-navy-400 hover:text-crimson-600 mt-1 transition-colors"
    >
      + {placeholder}
    </button>
  );
}
