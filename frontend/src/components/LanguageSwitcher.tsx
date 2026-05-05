import { useTranslation } from 'react-i18next';

export function LanguageSwitcher() {
  const { i18n } = useTranslation();

  const handleChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    i18n.changeLanguage(e.target.value);
  };

  return (
    <select
      value={i18n.language}
      onChange={handleChange}
      className="px-2 py-1 text-sm bg-white border border-slate-200 rounded hover:bg-slate-50 cursor-pointer"
    >
      <option value="en">EN</option>
      <option value="ru">RU</option>
    </select>
  );
}
