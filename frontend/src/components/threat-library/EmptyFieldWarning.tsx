// predixor/src/components/threat-library/EmptyFieldWarning.tsx
import { useTranslation } from "react-i18next";

interface EmptyFieldWarningProps {
  label: string;
}

export function EmptyFieldWarning({ label }: EmptyFieldWarningProps) {
  const { t } = useTranslation();

  return (
    <div className="bg-crimson-50 border border-crimson-100 rounded px-3 py-2 text-sm text-crimson-700">
      {t("threatLibrary.detail.emptyField", { field: label })}
    </div>
  );
}
