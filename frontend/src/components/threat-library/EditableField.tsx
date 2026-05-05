import { useTranslation } from "react-i18next";
import { EmptyFieldWarning } from "./EmptyFieldWarning";

interface EditableFieldProps {
  value: string;
  onChange: (value: string) => void;
  editing: boolean;
  multiline?: boolean;
  placeholder?: string;
  label?: string;
  viewClassName?: string;
  editClassName?: string;
}

export function EditableField({
  value,
  onChange,
  editing,
  multiline = false,
  placeholder,
  label,
  viewClassName = "",
  editClassName = "",
}: EditableFieldProps) {
  const { t } = useTranslation();

  if (!editing) {
    if (value) {
      return <span className={viewClassName}>{value}</span>;
    }
    return label ? <EmptyFieldWarning label={label} /> : null;
  }

  const baseClasses = "w-full border border-navy-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-crimson-500";

  if (multiline) {
    return (
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        rows={3}
        className={`${baseClasses} resize-none ${editClassName}`}
      />
    );
  }

  return (
    <input
      type="text"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className={`${baseClasses} ${editClassName}`}
    />
  );
}
