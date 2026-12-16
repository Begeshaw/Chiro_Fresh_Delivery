import en from '../locales/en.js';
import om from '../locales/om.js';
import am from '../locales/am.js';

const DICTS = { en, om, am };
const STORAGE_KEY = 'chiro_lang';

export const LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'om', label: 'Afaan Oromoo' },
  { code: 'am', label: 'አማርኛ' },
];

export function getLanguage() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY) || 'en';
    return DICTS[saved] ? saved : 'en';
  } catch {
    return 'en';
  }
}

export function setLanguage(code) {
  const safe = DICTS[code] ? code : 'en';
  try {
    localStorage.setItem(STORAGE_KEY, safe);
  } catch {
    // Ignore storage privacy restrictions
  }
  document.documentElement.lang = safe;
  applyTranslations();
  window.dispatchEvent(new CustomEvent('chiro:lang-changed', { detail: safe }));
}

export function t(path, fallback = '') {
  const lang = getLanguage();
  const resolve = (obj) => path.split('.').reduce((acc, part) => (acc ? acc[part] : undefined), obj);
  return resolve(DICTS[lang]) ?? resolve(DICTS.en) ?? fallback ?? path;
}

export function applyTranslations(root = document) {
  root.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    const val = t(key, el.textContent);
    if (val) el.textContent = val;
  });
  root.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
    const key = el.getAttribute('data-i18n-placeholder');
    const val = t(key, el.getAttribute('placeholder') || '');
    if (val) el.setAttribute('placeholder', val);
  });
}
