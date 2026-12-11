import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import enCommon from './locales/en/common.json';
import omCommon from './locales/om/common.json';
import amCommon from './locales/am/common.json';

const savedLanguage =
  typeof window !== 'undefined' ? localStorage.getItem('chiro_lang') || 'en' : 'en';

i18n.use(initReactI18next).init({
  resources: {
    en: { common: enCommon },
    om: { common: omCommon },
    am: { common: amCommon },
  },
  lng: savedLanguage,
  fallbackLng: 'en',
  defaultNS: 'common',
  interpolation: {
    escapeValue: false,
  },
});

export default i18n;
