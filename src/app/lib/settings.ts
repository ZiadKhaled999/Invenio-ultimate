import type { InterfaceLanguageOption } from '../components/AuthScreen.js';

const SETTINGS_KEY = 'invenio_platform_settings';

export interface PlatformSettings {
  interfaceLanguage: string;
  contentLanguages: string[];
  region: string;
}

const SUPPORTED_INTERFACE_LANGUAGES: InterfaceLanguageOption[] = [
  { code: 'ar', name: 'Arabic', nativeName: 'العربية', isRtl: true, region: 'Middle East & North Africa (RTL)', flag: '🇸🇦' },
  { code: 'ja', name: 'Japanese', nativeName: '日本語', region: 'Japan (Asia)', flag: '🇯🇵' },
  { code: 'de', name: 'German', nativeName: 'Deutsch', region: 'Germany, Austria & Switzerland', flag: '🇩🇪' },
  { code: 'es', name: 'Spanish', nativeName: 'Español', region: 'Spain & Latin America', flag: '🇪🇸' },
  { code: 'pt', name: 'Portuguese', nativeName: 'Português', region: 'Brazil & Portugal', flag: '🇧🇷' },
  { code: 'fr', name: 'French', nativeName: 'Français', region: 'France, Canada & Belgium', flag: '🇫🇷' },
  { code: 'en', name: 'English', nativeName: 'English', region: 'Global / Standard', flag: '🌐' },
];

const LANGUAGE_TO_ISO: Record<string, string> = {
  'English': 'en',
  'Arabic (العربية)': 'ar',
  'Japanese (日本語)': 'ja',
  'German (Deutsch)': 'de',
  'Spanish (Español)': 'es',
  'Portuguese (Português)': 'pt',
  'French (Français)': 'fr',
  'Korean (한국어)': 'ko',
  'Italian (Italiano)': 'it',
  'Hindi (हिन्दी)': 'hi',
  'Turkish (Türkçe)': 'tr',
  'Bahasa Indonesia': 'id',
  'Bahasa Melayu': 'ms',
  'British English': 'en-GB',
  'Čeština': 'cs',
  'Dansk': 'da',
  'Español (España)': 'es-ES',
  'Filipino': 'fil',
  'Hrvatski': 'hr',
  'Magyar': 'hu',
  'Nederlands': 'nl',
  'Suomi': 'fi',
  'Svenska': 'sv',
  'Tiếng Việt': 'vi',
  'Ελληνικά': 'el',
  'Русский': 'ru',
  'Українська': 'uk',
  'עברית': 'he',
  'العربية (مصر)': 'ar-EG',
  'தமிழ்': 'ta',
  'తెలుగు': 'te',
  'ไทย': 'th',
  'Arabic': 'ar',
  'Japanese': 'ja',
  'German': 'de',
  'Spanish': 'es',
  'Portuguese': 'pt',
  'French': 'fr',
};

function readJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJSON(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
  }
}

const listeners = new Set<() => void>();

export function subscribeToSettings(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function emit(): void {
  listeners.forEach((listener) => listener());
}

function getDefaultSettings(): PlatformSettings {
  const savedInterfaceLang = localStorage.getItem('invenio_interface_language');
  const onboarding = readJSON<Record<string, unknown> | null>('invenio_onboarding', null);
  const onboardingLanguages = onboarding?.languages as string[] | undefined;
  const onboardingInterfaceLang = onboarding?.interfaceLanguage as string | undefined;

  const interfaceLanguage = savedInterfaceLang || onboardingInterfaceLang || 'English';
  const contentLanguages = onboardingLanguages && onboardingLanguages.length > 0
    ? onboardingLanguages
    : ['English'];
  const region = SUPPORTED_INTERFACE_LANGUAGES.find(l => l.name === interfaceLanguage)?.region || 'Global / Standard';

  return { interfaceLanguage, contentLanguages, region };
}

export function getSettings(): PlatformSettings {
  const stored = readJSON<Partial<PlatformSettings> | null>(SETTINGS_KEY, null);
  const defaults = getDefaultSettings();
  return { ...defaults, ...(stored || {}) };
}

export function saveSettings(patch: Partial<PlatformSettings>): PlatformSettings {
  const current = getSettings();
  const next = { ...current, ...patch };
  writeJSON(SETTINGS_KEY, next);
  emit();

  if (patch.interfaceLanguage) {
    localStorage.setItem('invenio_interface_language', patch.interfaceLanguage);
    const lang = SUPPORTED_INTERFACE_LANGUAGES.find(l => l.name === patch.interfaceLanguage);
    if (lang?.isRtl) {
      document.documentElement.dir = 'rtl';
      document.documentElement.lang = 'ar';
    } else {
      document.documentElement.dir = 'ltr';
      document.documentElement.lang = lang?.code || 'en';
    }
  }
  return next;
}

export function getInterfaceLanguageOptions(): InterfaceLanguageOption[] {
  return SUPPORTED_INTERFACE_LANGUAGES;
}

export function getContentLanguageOptions(): { value: string; label: string }[] {
  const LANGUAGES = [
    'English', 'Arabic (العربية)', 'Japanese (日本語)', 'German (Deutsch)', 'Spanish (Español)',
    'Portuguese (Português)', 'French (Français)', 'Korean (한국어)', 'Italian (Italiano)',
    'Hindi (हिन्दी)', 'Turkish (Türkçe)', 'Bahasa Indonesia', 'Bahasa Melayu',
    'British English', 'Čeština', 'Dansk', 'Español (España)', 'Filipino',
    'Hrvatski', 'Magyar', 'Nederlands', 'Suomi', 'Svenska',
    'Tiếng Việt', 'Ελληνικά', 'Русский', 'Українська',
    'עברית', 'العربية (مصر)', 'தமிழ்', 'తెలుగు', 'ไทย',
  ];
  return LANGUAGES.map(l => ({ value: l, label: l }));
}

export function getRegionOptions(): { value: string; label: string }[] {
  return [
    { value: 'Global / Standard', label: 'Global / Standard' },
    { value: 'Middle East & North Africa (RTL)', label: 'Middle East & North Africa (RTL)' },
    { value: 'Japan (Asia)', label: 'Japan (Asia)' },
    { value: 'Germany, Austria & Switzerland', label: 'Germany, Austria & Switzerland' },
    { value: 'Spain & Latin America', label: 'Spain & Latin America' },
    { value: 'Brazil & Portugal', label: 'Brazil & Portugal' },
    { value: 'France, Canada & Belgium', label: 'France, Canada & Belgium' },
  ];
}

export function contentLanguagesToISO(languages: string[]): string[] {
  return languages.map(l => LANGUAGE_TO_ISO[l] || 'en').filter(Boolean);
}