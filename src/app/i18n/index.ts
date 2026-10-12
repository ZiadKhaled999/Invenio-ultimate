import en from './en.json';
import ar from './ar.json';

const translations: Record<string, Record<string, string>> = {
  en,
  ar,
};

export function getTranslation(lang: string, key: string, vars?: Record<string, string | number>): string {
  const normalized = lang.toLowerCase().includes('arab') || lang.toLowerCase().startsWith('ar') ? 'ar' : 'en';
  const dict = translations[normalized] || translations.en;
  let text = dict[key] || translations.en[key] || key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      text = text.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
    }
  }
  return text;
}
