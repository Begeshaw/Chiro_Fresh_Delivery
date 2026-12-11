import { Globe } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useLanguage } from '../context/LanguageContext.jsx';

/**
 * Dropdown allowing users to switch between English, Afaan Oromo, and Amharic.
 */
export function LanguageSwitcher() {
  const { t } = useTranslation();
  const { language, changeLanguage, languages } = useLanguage();

  return (
    <label className="inline-flex items-center gap-1.5 rounded-lg border border-green-200 bg-white px-2.5 py-1.5 text-sm font-medium text-slate-800">
      <Globe className="h-4 w-4 text-green-700 shrink-0" aria-hidden="true" />
      <span className="sr-only">{t('nav.language')}</span>
      <select
        aria-label={t('nav.language')}
        value={language}
        onChange={(e) => changeLanguage(e.target.value)}
        className="bg-transparent text-sm font-medium text-slate-800 focus:outline-none"
      >
        {languages.map((lang) => (
          <option key={lang.code} value={lang.code}>
            {lang.label}
          </option>
        ))}
      </select>
    </label>
  );
}
