import { useState } from "react";
import { useTranslation } from "react-i18next";

interface CollapsibleSectionProps {
  title: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
  isEmpty?: boolean;
}

export function CollapsibleSection({
  title,
  defaultOpen = false,
  children,
  isEmpty = false,
}: CollapsibleSectionProps) {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const { t } = useTranslation();

  return (
    <div className="mb-4">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-2 text-sm font-semibold text-navy-800 hover:text-navy-900 w-full text-left"
      >
        <span className="text-navy-400 text-xs">{isOpen ? "▼" : "▶"}</span>
        {title}
        {isEmpty && (
          <span className="text-xs font-normal text-crimson-600 ml-2">
            ({t("threatLibrary.detail.emptyField", { field: "" }).replace(": ", "")})
          </span>
        )}
      </button>
      {isOpen && <div className="mt-2">{children}</div>}
    </div>
  );
}
