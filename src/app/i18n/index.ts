import { useState, useEffect } from 'react';
import en from './en.json';
import ar from './ar.json';
import { getSettings, subscribeToSettings } from '../lib/settings.js';

const translations: Record<string, Record<string, string>> = {
  en,
  ar,
};

export function getTranslation(lang: string, key: string, vars?: Record<string, string | number>): string {
  const normalized = lang.toLowerCase().includes('arab') || lang.toLowerCase().startsWith('ar') ? 'ar' : 'en';
  const dict = translations[normalized] || translations.en;
  let text = dict[key] || translations.en[key as keyof typeof en] || key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      text = text.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
    }
  }
  return text;
}

export function getCurrentLanguage(): string {
  if (typeof window === 'undefined') return 'English';
  try {
    return localStorage.getItem('invenio_interface_language') || getSettings().interfaceLanguage || 'English';
  } catch {
    return 'English';
  }
}

export function t(key: string, vars?: Record<string, string | number>): string {
  return getTranslation(getCurrentLanguage(), key, vars);
}

export function useTranslation() {
  const [lang, setLang] = useState<string>(() => getCurrentLanguage());

  useEffect(() => {
    const updateLang = () => {
      setLang(getCurrentLanguage());
    };

    updateLang();
    const unsubscribe = subscribeToSettings(updateLang);
    window.addEventListener('storage', updateLang);

    return () => {
      unsubscribe();
      window.removeEventListener('storage', updateLang);
    };
  }, []);

  const isRtl = lang.toLowerCase().includes('arab') || lang.toLowerCase().startsWith('ar');

  const translate = (key: string, vars?: Record<string, string | number>) =>
    getTranslation(lang, key, vars);

  return {
    t: translate,
    language: lang,
    isRtl,
  };
}

export { en, ar };
