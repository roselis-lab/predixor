interface EditableSelectProps {
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
  editing: boolean;
  badgeClassName?: string;
  placeholder?: string;
}

export function EditableSelect({
  value,
  options,
  onChange,
  editing,
  badgeClassName = "bg-navy-100 text-navy-600",
  placeholder = "Select...",
}: EditableSelectProps) {
  if (!editing) {
    const label = options.find((o) => o.value === value)?.label || value;
    return (
      <span className={`text-[10px] px-2 py-0.5 rounded-sm font-semibold tracking-wide ${badgeClassName}`}>
        {label}
      </span>
    );
  }

  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="text-sm border border-navy-200 rounded-lg px-2 py-1 focus:outline-none focus:ring-2 focus:ring-crimson-500 bg-white"
    >
      <option value="">{placeholder}</option>
      {options.map((opt) => (
        <option key={opt.value} value={opt.value}>
          {opt.label}
        </option>
      ))}
    </select>
  );
}
