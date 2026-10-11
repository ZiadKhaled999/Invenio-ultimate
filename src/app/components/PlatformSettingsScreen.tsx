import React, { useState, useMemo, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Settings, Globe, Languages, SlidersHorizontal } from 'lucide-react';
import { getSettings, getInterfaceLanguageOptions, getRegionOptions, subscribeToSettings } from '../lib/settings.js';
import type { InterfaceLanguageOption } from '../components/AuthScreen.js';

interface PlatformSettingsScreenProps {
  onClose: () => void;
}

const SETTING_CARDS = [
  {
    id: 'interface-language',
    title: 'Platform Interface',
    subtitle: 'Interface Language',
    icon: Languages,
    description: 'Language for menus, controls, settings, and navigation',
  },
  {
    id: 'localization',
    title: 'Localization',
    subtitle: 'Content Region',
    icon: Globe,
    description: 'Region for movies, series, and content catalog',
  },
  {
    id: 'other-settings',
    title: 'Other Settings',
    subtitle: 'Additional Options',
    icon: SlidersHorizontal,
    description: 'Additional platform preferences and options',
  },
] as const;

type SettingId = typeof SETTING_CARDS[number]['id'];

export const PlatformSettingsScreen: React.FC<PlatformSettingsScreenProps> = ({ onClose }) => {
  const [settings, setSettings] = useState(getSettings());
  const [activeScreen, setActiveScreen] = useState<SettingId | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    const unsubscribe = subscribeToSettings(() => {
      setSettings(getSettings());
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!mounted) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (activeScreen) {
          setActiveScreen(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mounted, activeScreen, onClose]);

  const cards = useMemo(() => SETTING_CARDS, []);

  if (!mounted) {
    return (
      <div className="fixed inset-0 z-[120] bg-black font-['Plus_Jakarta_Sans',sans-serif] select-none" />
    );
  }

  if (activeScreen === 'interface-language') {
    return (
      <InterfaceLanguageSettingsScreen
        currentLanguage={settings.interfaceLanguage}
        onBack={() => setActiveScreen(null)}
        onSave={(lang) => setSettings(saveSettings({ interfaceLanguage: lang }))}
      />
    );
  }

  if (activeScreen === 'localization') {
    return (
      <LocalizationSettingsScreen
        currentRegion={settings.region}
        onBack={() => setActiveScreen(null)}
        onSave={(region) => setSettings(saveSettings({ region }))}
      />
    );
  }

  if (activeScreen === 'other-settings') {
    return (
      <OtherSettingsScreen
        onBack={() => setActiveScreen(null)}
      />
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.22 }}
      className="fixed inset-0 z-[120] bg-black overflow-y-auto font-['Plus_Jakarta_Sans',sans-serif] select-none"
      data-testid="platform-settings-screen"
    >
      <div className="min-h-full w-full flex flex-col items-center justify-center px-4 sm:px-6 py-10 sm:py-16 relative">
        <button
          onClick={onClose}
          aria-label="Close settings"
          className="absolute top-4 right-4 sm:top-7 sm:right-8 w-11 h-11 rounded-full flex items-center justify-center text-white/70 hover:text-white bg-white/10 sm:bg-transparent hover:bg-white/20 transition-all active:scale-90 cursor-pointer z-30"
        >
          <X className="w-5 h-5" />
        </button>

        <h1 className="text-white text-2xl xs:text-3xl sm:text-5xl font-black tracking-tight text-center">
          Platform Settings
        </h1>

        <p className="mt-2 sm:mt-3 text-white/50 text-xs sm:text-sm text-center max-w-md px-4">
          Configure your platform interface, content region, and preferences
        </p>

        <div className="mt-8 sm:mt-12 flex flex-wrap items-start justify-center gap-x-4 sm:gap-x-8 gap-y-6 sm:gap-y-8 max-w-5xl w-full px-2">
          {cards.map((card, index) => (
            <motion.button
              key={card.id}
              layout
              initial={{ opacity: 0, y: 18, scale: 0.92 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.15 } }}
              transition={{
                duration: 0.35,
                delay: index * 0.05,
                ease: [0.16, 1, 0.3, 1],
                layout: { type: 'spring', stiffness: 400, damping: 28 },
              }}
              onClick={() => setActiveScreen(card.id)}
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.94 }}
              className="group flex flex-col items-center w-[84px] xs:w-[96px] sm:w-[124px] md:w-[136px] cursor-pointer text-center bg-transparent border-0 p-0 focus-visible:outline-none"
              aria-label={card.title}
            >
              <div className="relative w-[76px] h-[76px] xs:w-[86px] xs:h-[86px] sm:w-[110px] sm:h-[110px] rounded-full overflow-hidden bg-[#1c1c1e] transition-all duration-200 shadow-md ring-transparent group-hover:ring-[3px] group-hover:ring-white group-hover:ring-offset-2 group-hover:ring-offset-black">
                <div className="w-full h-full flex items-center justify-center">
                  <card.icon className="w-12 h-12 sm:w-14 sm:h-14 text-white/90" strokeWidth={2} />
                </div>
              </div>

              <span className="mt-2 sm:mt-3 block w-full truncate text-xs sm:text-base font-semibold transition-colors text-white/70 group-hover:text-white">
                {card.subtitle}
              </span>

              <span className="mt-1 block w-full truncate text-[10px] sm:text-xs text-white/40 group-hover:text-white/60 transition-colors">
                {card.description}
              </span>
            </motion.button>
          ))}
        </div>

        <div className="mt-8 sm:mt-12 flex flex-wrap items-center justify-center gap-3 sm:gap-4 px-4">
          <button
            onClick={onClose}
            className="min-h-[44px] px-5 sm:px-6 py-2.5 text-xs sm:text-sm font-semibold uppercase tracking-wider text-white/80 hover:text-white border border-white/30 hover:border-white rounded-full transition-all cursor-pointer bg-transparent active:scale-95"
          >
            Done
          </button>
        </div>
      </div>
    </motion.div>
  );
};

function saveSettings(patch: Partial<ReturnType<typeof getSettings>>): ReturnType<typeof getSettings> {
  const current = getSettings();
  const next = { ...current, ...patch };
  try {
    localStorage.setItem('invenio_platform_settings', JSON.stringify(next));
  } catch {}
  return next;
}

const InterfaceLanguageSettingsScreen: React.FC<{
  currentLanguage: string;
  onBack: () => void;
  onSave: (lang: string) => void;
}> = ({ currentLanguage, onBack, onSave }) => {
  const options = getInterfaceLanguageOptions();
  const selected = options.find(o => o.name === currentLanguage) || options[0];

  return (
    <motion.div
      initial={{ opacity: 0, x: 20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -20 }}
      transition={{ duration: 0.22 }}
      className="fixed inset-0 z-[120] bg-black overflow-y-auto font-['Plus_Jakarta_Sans',sans-serif] select-none"
    >
      <div className="min-h-full w-full flex flex-col items-center justify-start px-4 sm:px-6 py-10 sm:py-16 relative">
        <button
          onClick={onBack}
          aria-label="Back"
          className="absolute top-4 left-4 sm:top-7 sm:left-8 w-11 h-11 rounded-full flex items-center justify-center text-white/70 hover:text-white bg-white/10 sm:bg-transparent hover:bg-white/20 transition-all active:scale-90 cursor-pointer z-30"
        >
          <X className="w-5 h-5" />
        </button>

        <h1 className="text-white text-2xl xs:text-3xl sm:text-5xl font-black tracking-tight text-center mb-2">
          Platform Interface
        </h1>
        <p className="text-white/50 text-xs sm:text-sm text-center max-w-md px-4 mb-8">
          Select your preferred language for menus, controls, settings, and navigation
        </p>

        <div className="w-full max-w-xl space-y-3">
          {options.map((opt) => {
            const isSelected = opt.name === currentLanguage;
            return (
              <button
                key={opt.code}
                onClick={() => {
                  onSave(opt.name);
                  onBack();
                }}
                className={`w-full flex items-center justify-between p-4 rounded-xl border-2 transition-all duration-200 cursor-pointer ${
                  isSelected
                    ? 'border-[#E50914] bg-red-50/40 shadow-sm ring-2 ring-[#E50914]/15'
                    : 'border-slate-800 bg-white/5 hover:border-slate-700 hover:bg-white/10'
                }`}
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <span className="text-2xl shrink-0 select-none" aria-hidden="true">{opt.flag}</span>
                  <div className="flex flex-col min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-white tracking-tight">{opt.nativeName}</span>
                      <span className="text-xs text-white/50 font-medium">({opt.name})</span>
                    </div>
                    <span className="text-[11px] text-white/40 truncate">{opt.region}</span>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {opt.isRtl && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wide uppercase bg-amber-900/50 text-amber-300 border border-amber-800">
                      RTL
                    </span>
                  )}
                  <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center transition-all ${
                    isSelected ? 'border-[#E50914] bg-[#E50914] text-white' : 'border-white/30 bg-transparent'
                  }`}>
                    {isSelected && <span className="text-[10px] font-bold leading-none">✓</span>}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </motion.div>
  );
};

const LocalizationSettingsScreen: React.FC<{
  currentRegion: string;
  onBack: () => void;
  onSave: (region: string) => void;
}> = ({ currentRegion, onBack, onSave }) => {
  const options = getRegionOptions();

  return (
    <motion.div
      initial={{ opacity: 0, x: 20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -20 }}
      transition={{ duration: 0.22 }}
      className="fixed inset-0 z-[120] bg-black overflow-y-auto font-['Plus_Jakarta_Sans',sans-serif] select-none"
    >
      <div className="min-h-full w-full flex flex-col items-center justify-start px-4 sm:px-6 py-10 sm:py-16 relative">
        <button
          onClick={onBack}
          aria-label="Back"
          className="absolute top-4 left-4 sm:top-7 sm:left-8 w-11 h-11 rounded-full flex items-center justify-center text-white/70 hover:text-white bg-white/10 sm:bg-transparent hover:bg-white/20 transition-all active:scale-90 cursor-pointer z-30"
        >
          <X className="w-5 h-5" />
        </button>

        <h1 className="text-white text-2xl xs:text-3xl sm:text-5xl font-black tracking-tight text-center mb-2">
          Localization
        </h1>
        <p className="text-white/50 text-xs sm:text-sm text-center max-w-md px-4 mb-8">
          Choose the region for movies, series, and content catalog. Would you like to watch content from your selected region or change it?
        </p>

        <div className="w-full max-w-xl space-y-3">
          {options.map((opt) => {
            const isSelected = opt.value === currentRegion;
            return (
              <button
                key={opt.value}
                onClick={() => {
                  onSave(opt.value);
                  onBack();
                }}
                className={`w-full flex items-center justify-between p-4 rounded-xl border-2 transition-all duration-200 cursor-pointer ${
                  isSelected
                    ? 'border-[#E50914] bg-red-50/40 shadow-sm ring-2 ring-[#E50914]/15'
                    : 'border-slate-800 bg-white/5 hover:border-slate-700 hover:bg-white/10'
                }`}
              >
                <div className="flex items-center gap-3.5 min-w-0 flex-1">
                  <span className="text-2xl shrink-0 select-none">🌍</span>
                  <div className="flex flex-col min-w-0">
                    <span className="text-sm font-bold text-white tracking-tight">{opt.label}</span>
                  </div>
                </div>
                <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center transition-all ${
                  isSelected ? 'border-[#E50914] bg-[#E50914] text-white' : 'border-white/30 bg-transparent'
                }`}>
                  {isSelected && <span className="text-[10px] font-bold leading-none">✓</span>}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </motion.div>
  );
};

const OtherSettingsScreen: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const settings = getSettings();
  const contentLangOptions = [
    { value: 'en', label: 'English' },
    { value: 'ar', label: 'Arabic (العربية)' },
    { value: 'ja', label: 'Japanese (日本語)' },
    { value: 'de', label: 'German (Deutsch)' },
    { value: 'es', label: 'Spanish (Español)' },
    { value: 'pt', label: 'Portuguese (Português)' },
    { value: 'fr', label: 'French (Français)' },
    { value: 'ko', label: 'Korean (한국어)' },
    { value: 'it', label: 'Italian (Italiano)' },
    { value: 'hi', label: 'Hindi (हिन्दी)' },
    { value: 'tr', label: 'Turkish (Türkçe)' },
    { value: 'id', label: 'Bahasa Indonesia' },
    { value: 'ms', label: 'Bahasa Melayu' },
    { value: 'zh', label: 'Chinese (中文)' },
    { value: 'ru', label: 'Russian (Русский)' },
  ];

  return (
    <motion.div
      initial={{ opacity: 0, x: 20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -20 }}
      transition={{ duration: 0.22 }}
      className="fixed inset-0 z-[120] bg-black overflow-y-auto font-['Plus_Jakarta_Sans',sans-serif] select-none"
    >
      <div className="min-h-full w-full flex flex-col items-center justify-start px-4 sm:px-6 py-10 sm:py-16 relative">
        <button
          onClick={onBack}
          aria-label="Back"
          className="absolute top-4 left-4 sm:top-7 sm:left-8 w-11 h-11 rounded-full flex items-center justify-center text-white/70 hover:text-white bg-white/10 sm:bg-transparent hover:bg-white/20 transition-all active:scale-90 cursor-pointer z-30"
        >
          <X className="w-5 h-5" />
        </button>

        <h1 className="text-white text-2xl xs:text-3xl sm:text-5xl font-black tracking-tight text-center mb-2">
          Other Settings
        </h1>
        <p className="text-white/50 text-xs sm:text-sm text-center max-w-md px-4 mb-8">
          Additional platform preferences
        </p>

        <div className="w-full max-w-xl space-y-6">
          <div>
            <h3 className="text-white/70 text-xs font-bold uppercase tracking-wider mb-3">Content Languages</h3>
            <p className="text-white/40 text-xs mb-4">Preferred languages for audio and subtitles when streaming</p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-60 overflow-y-auto custom-scrollbar p-2 border border-slate-800 rounded-xl bg-white/5">
              {contentLangOptions.map((lang) => {
                const isSelected = settings.contentLanguages.some(l => 
                  l.toLowerCase().includes(lang.label.toLowerCase().split(' ')[0].toLowerCase()) ||
                  lang.label.toLowerCase().includes(l.toLowerCase().split(' ')[0].toLowerCase())
                );
                return (
                  <label key={lang.value} className="flex items-center p-2 hover:bg-white/10 rounded-lg cursor-pointer transition-colors">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => {}}
                      className="w-4 h-4 rounded border-white/30 accent-[#E50914] focus:ring-[#E50914]"
                    />
                    <span className="ml-3 text-xs font-medium text-white/90">{lang.label}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="pt-4 border-t border-white/10">
            <h3 className="text-white/70 text-xs font-bold uppercase tracking-wider mb-3">Interface</h3>
            <div className="space-y-3">
              <label className="flex items-center justify-between p-3 rounded-xl border border-slate-800 bg-white/5 cursor-pointer hover:bg-white/10 transition-colors">
                <div>
                  <span className="text-sm font-medium text-white">Auto-play next episode</span>
                  <p className="text-xs text-white/40">Automatically play the next episode in a series</p>
                </div>
                <input type="checkbox" defaultChecked className="w-5 h-5 rounded border-white/30 accent-[#E50914]" />
              </label>
              <label className="flex items-center justify-between p-3 rounded-xl border border-slate-800 bg-white/5 cursor-pointer hover:bg-white/10 transition-colors">
                <div>
                  <span className="text-sm font-medium text-white">Show mature content</span>
                  <p className="text-xs text-white/40">Display mature-rated titles (adult profiles only)</p>
                </div>
                <input type="checkbox" defaultChecked className="w-5 h-5 rounded border-white/30 accent-[#E50914]" />
              </label>
            </div>
          </div>
        </div>
      </div>
    </motion.div>
  );
};

export default PlatformSettingsScreen;