import type { InterfaceLanguageOption } from '../components/AuthScreen.js';
import { getCloudToken } from './profiles.js';

const SETTINGS_KEY = 'invenio_platform_settings';

export interface PlatformSettings {
  interfaceLanguage: string;
  contentRegion: string;
  contentCountry?: string;
  countryIso?: string;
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

const REGION_TO_LANGUAGE_CODE: Record<string, string> = {
  'Global / Standard': 'en',
  'Middle East & North Africa (RTL)': 'ar',
  'Japan (Asia)': 'ja',
  'Germany, Austria & Switzerland': 'de',
  'Spain & Latin America': 'es',
  'Brazil & Portugal': 'pt',
  'France, Canada & Belgium': 'fr',
};

const REGION_TO_DEFAULT_COUNTRY_ISO: Record<string, string> = {
  'Global / Standard': 'US',
  'Middle East & North Africa (RTL)': 'EG',
  'Japan (Asia)': 'JP',
  'Germany, Austria & Switzerland': 'DE',
  'Spain & Latin America': 'ES',
  'Brazil & Portugal': 'BR',
  'France, Canada & Belgium': 'FR',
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

export function notifySettingsSubscribers(): void {
  emit();
}

function getDefaultSettings(): PlatformSettings {
  const savedInterfaceLang = localStorage.getItem('invenio_interface_language');
  const onboarding = readJSON<Record<string, unknown> | null>('invenio_onboarding', null);
  const onboardingInterfaceLang = onboarding?.interfaceLanguage as string | undefined;
  const onboardingRegion = onboarding?.contentRegion as string | undefined;
  const onboardingCountry = (onboarding?.contentCountry || onboarding?.country) as string | undefined;
  const onboardingIso = onboarding?.countryIso as string | undefined;

  const interfaceLanguage = savedInterfaceLang || onboardingInterfaceLang || 'English';
  const contentRegion = onboardingRegion || SUPPORTED_INTERFACE_LANGUAGES.find(l => l.name === interfaceLanguage)?.region || 'Global / Standard';
  const contentCountry = onboardingCountry;
  const countryIso = onboardingIso || REGION_TO_DEFAULT_COUNTRY_ISO[contentRegion] || '';

  return { interfaceLanguage, contentRegion, contentCountry, countryIso };
}

export function getSettings(): PlatformSettings {
  const stored = readJSON<Partial<PlatformSettings> | null>(SETTINGS_KEY, null);
  const defaults = getDefaultSettings();
  const merged = { ...defaults, ...(stored || {}) };
  if (!merged.countryIso && merged.contentRegion) {
    merged.countryIso = REGION_TO_DEFAULT_COUNTRY_ISO[merged.contentRegion] || '';
  }
  return merged;
}

export function saveSettings(patch: Partial<PlatformSettings>): PlatformSettings {
  const current = getSettings();
  const next = { ...current, ...patch };
  if (patch.contentRegion && !patch.countryIso && patch.contentRegion !== current.contentRegion) {
    next.countryIso = REGION_TO_DEFAULT_COUNTRY_ISO[patch.contentRegion] || '';
  }
  writeJSON(SETTINGS_KEY, next);

  // Best-effort sync to Neon via shared token helper.
  void getCloudToken().then(async (token) => {
    if (!token) return;
    const res = await fetch('/api/settings/platform', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(next),
    });
    if (!res.ok) {
      console.warn(`Platform settings sync failed (${res.status})`);
    }
  }).catch((err) => {
    console.warn('Platform settings sync error:', err);
  });

  if (patch.interfaceLanguage) {
    try { localStorage.setItem('invenio_interface_language', patch.interfaceLanguage); } catch { /* ignore */ }
    const lang = SUPPORTED_INTERFACE_LANGUAGES.find(l => l.name === patch.interfaceLanguage);
    if (lang?.isRtl) {
      document.documentElement.dir = 'rtl';
      document.documentElement.lang = 'ar';
    } else {
      document.documentElement.dir = 'ltr';
      document.documentElement.lang = lang?.code || 'en';
    }
  }

  emit();
  return next;
}

export function getInterfaceLanguageOptions(): InterfaceLanguageOption[] {
  return SUPPORTED_INTERFACE_LANGUAGES;
}

export function getContentRegionOptions(): { value: string; label: string }[] {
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

export function contentRegionToLanguageCode(region: string): string {
  return REGION_TO_LANGUAGE_CODE[region] || 'en';
}

export function getContentLanguageISO(settings: PlatformSettings): string {
  return contentRegionToLanguageCode(settings.contentRegion);
}

export function getContentCountryISO(settings: PlatformSettings): string {
  return settings.countryIso || REGION_TO_DEFAULT_COUNTRY_ISO[settings.contentRegion] || '';
}