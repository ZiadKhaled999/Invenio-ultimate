import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Globe, Languages } from 'lucide-react';
import { getSettings, getInterfaceLanguageOptions, getContentRegionOptions, saveSettings, subscribeToSettings } from '../lib/settings.js';
import type { InterfaceLanguageOption } from '../components/AuthScreen.js';
import { RegionGlobe, type CountryData } from './RegionGlobe.js';

interface PlatformSettingsScreenProps {
  onClose: () => void;
}

const SETTING_CARDS = [
  {
    id: 'interface-language',
    title: 'Interface Language',
    subtitle: 'Menus, controls, navigation',
    icon: Languages,
  },
  {
    id: 'content-region',
    title: 'Content Region',
    subtitle: 'Movies, series, catalog region',
    icon: Globe,
  },
] as const;

type SettingId = typeof SETTING_CARDS[number]['id'];

// Map region values to representative countries for the globe
const REGION_TO_COUNTRY: Record<string, CountryData> = {
  'Global / Standard': { name: 'United States', lat: 37.1, lng: -95.7 },
  'Middle East & North Africa (RTL)': { name: 'Saudi Arabia', lat: 23.9, lng: 45.1 },
  'Japan (Asia)': { name: 'Japan', lat: 36.2, lng: 138.3 },
  'Germany, Austria & Switzerland': { name: 'Germany', lat: 51.2, lng: 10.5 },
  'Spain & Latin America': { name: 'Spain', lat: 40.5, lng: -3.7 },
  'Brazil & Portugal': { name: 'Brazil', lat: -14.2, lng: -51.9 },
  'France, Canada & Belgium': { name: 'France', lat: 46.2, lng: 2.2 },
};

const COUNTRY_TO_REGION: Record<string, string> = {
  'United States': 'Global / Standard',
  'Saudi Arabia': 'Middle East & North Africa (RTL)',
  'Japan': 'Japan (Asia)',
  'Germany': 'Germany, Austria & Switzerland',
  'Spain': 'Spain & Latin America',
  'Brazil': 'Brazil & Portugal',
  'France': 'France, Canada & Belgium',
  // Additional countries that map to regions
  'United Kingdom': 'Global / Standard',
  'Canada': 'France, Canada & Belgium',
  'Mexico': 'Spain & Latin America',
  'Argentina': 'Spain & Latin America',
  'Colombia': 'Spain & Latin America',
  'Portugal': 'Brazil & Portugal',
  'Belgium': 'France, Canada & Belgium',
  'Austria': 'Germany, Austria & Switzerland',
  'Switzerland': 'Germany, Austria & Switzerland',
  'Egypt': 'Middle East & North Africa (RTL)',
  'United Arab Emirates': 'Middle East & North Africa (RTL)',
  'Morocco': 'Middle East & North Africa (RTL)',
  'Algeria': 'Middle East & North Africa (RTL)',
  'Tunisia': 'Middle East & North Africa (RTL)',
  'South Korea': 'Japan (Asia)',
  'China': 'Japan (Asia)',
  'Taiwan': 'Japan (Asia)',
  'Hong Kong': 'Japan (Asia)',
  'Singapore': 'Japan (Asia)',
  'India': 'Japan (Asia)',
  'Australia': 'Global / Standard',
  'New Zealand': 'Global / Standard',
  'South Africa': 'Global / Standard',
  'Nigeria': 'Global / Standard',
  'Kenya': 'Global / Standard',
};

export const PlatformSettingsScreen: React.FC<PlatformSettingsScreenProps> = ({ onClose }) => {
  const [settings, setSettings] = useState(getSettings());
  const [activeScreen, setActiveScreen] = useState<SettingId | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === 'invenio_platform_settings' || e.key === 'invenio_interface_language') {
        setSettings(getSettings());
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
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

  if (activeScreen === 'content-region') {
    return (
      <ContentRegionSettingsScreen
        currentRegion={settings.contentRegion}
        onBack={() => setActiveScreen(null)}
        onSave={(region) => setSettings(saveSettings({ contentRegion: region }))}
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
          Configure your platform interface and content preferences
        </p>

        <div className="mt-10 sm:mt-14 w-full max-w-4xl px-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6">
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
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                className="group relative flex flex-col items-start w-full min-h-[140px] p-6 sm:p-8 rounded-2xl bg-white/5 backdrop-blur-xl border border-white/10 hover:border-[#E50914]/50 hover:bg-white/10 hover:ring-2 hover:ring-[#E50914]/20 transition-all duration-300 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E50914]/50"
                aria-label={card.title}
              >
                <div className="flex items-center gap-4 mb-4">
                  <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-white/10 backdrop-blur-sm flex items-center justify-center group-hover:bg-white/20 group-hover:scale-105 transition-all duration-300">
                    <card.icon className="w-7 h-7 sm:w-8 sm:h-8 text-white/90" strokeWidth={2} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <h2 className="text-lg sm:text-xl font-bold text-white truncate group-hover:text-[#E50914] transition-colors">
                      {card.title}
                    </h2>
                    <p className="text-sm text-white/60 truncate mt-0.5">
                      {card.subtitle}
                    </p>
                  </div>
                </div>

                <div className="w-full pt-3 border-t border-white/10">
                  <p className="text-base font-medium text-white/90 truncate">
                    {card.id === 'interface-language' ? settings.interfaceLanguage : settings.contentRegion}
                  </p>
                  <p className="text-xs text-white/40 mt-1">Tap to change</p>
                </div>
              </motion.button>
            ))}
          </div>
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

const InterfaceLanguageSettingsScreen: React.FC<{
  currentLanguage: string;
  onBack: () => void;
  onSave: (lang: string) => void;
}> = ({ currentLanguage, onBack, onSave }) => {
  const options = getInterfaceLanguageOptions();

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

        <div className="w-full max-w-3xl">
          <h1 className="text-white text-2xl xs:text-3xl sm:text-4xl font-black tracking-tight text-center mb-2">
            Interface Language
          </h1>
          <p className="text-white/50 text-sm text-center max-w-md mx-auto mb-10">
            Select your preferred language for menus, controls, settings, and navigation
          </p>

          <div className="space-y-3">
            {options.map((opt) => {
              const isSelected = opt.name === currentLanguage;
              return (
                <button
                  key={opt.code}
                  onClick={() => {
                    onSave(opt.name);
                    onBack();
                  }}
                  className={`w-full flex items-center justify-between p-5 sm:p-6 rounded-2xl border-2 transition-all duration-200 cursor-pointer ${
                    isSelected
                      ? 'border-[#E50914] bg-red-500/10 ring-2 ring-[#E50914]/20 shadow-[0_0_30px_rgba(229,9,20,0.15)]'
                      : 'border-white/10 bg-white/5 hover:border-white/20 hover:bg-white/10'
                  }`}
                >
                  <div className="flex items-center gap-4 min-w-0 flex-1">
                    <span className="text-3xl shrink-0 select-none" aria-hidden="true">{opt.flag}</span>
                    <div className="flex flex-col min-w-0">
                      <div className="flex items-center gap-3 flex-wrap">
                        <span className="text-lg sm:text-xl font-bold text-white tracking-tight">{opt.nativeName}</span>
                        <span className="text-sm text-white/50 font-medium">({opt.name})</span>
                      </div>
                      <span className="text-sm text-white/40 truncate max-w-[200px]">{opt.region}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    {opt.isRtl && (
                      <span className="px-3 py-1 rounded-full text-[11px] font-bold tracking-wide uppercase bg-amber-900/50 text-amber-300 border border-amber-800">
                        RTL
                      </span>
                    )}
                    <div className={`w-6 h-6 rounded-full border-2 flex items-center justify-center transition-all ${
                      isSelected ? 'border-[#E50914] bg-[#E50914] text-white' : 'border-white/30 bg-transparent'
                    }`}>
                      {isSelected && <span className="text-[12px] font-bold leading-none">✓</span>}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </motion.div>
  );
};

const ContentRegionSettingsScreen: React.FC<{
  currentRegion: string;
  onBack: () => void;
  onSave: (region: string) => void;
}> = ({ currentRegion, onBack, onSave }) => {
  const initialCountry = useMemo(() => REGION_TO_COUNTRY[currentRegion] || REGION_TO_COUNTRY['Global / Standard'], [currentRegion]);

  const handleCountrySelect = useCallback((country: CountryData) => {
    const region = COUNTRY_TO_REGION[country.name];
    if (region) {
      onSave(region);
      onBack();
    }
  }, [onSave, onBack]);

  return (
    <motion.div
      initial={{ opacity: 0, x: 20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -20 }}
      transition={{ duration: 0.22 }}
      className="fixed inset-0 z-[120] bg-black font-['Plus_Jakarta_Sans',sans-serif] select-none"
    >
      <div className="min-h-full w-full flex flex-col relative">
        <button
          onClick={onBack}
          aria-label="Back"
          className="absolute top-4 left-4 sm:top-7 sm:left-8 w-11 h-11 rounded-full flex items-center justify-center text-white/70 hover:text-white bg-white/10 sm:bg-transparent hover:bg-white/20 transition-all active:scale-90 cursor-pointer z-30"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="w-full max-w-7xl mx-auto flex-1 flex flex-col">
          <div className="px-4 sm:px-6 py-10 sm:py-16 flex-1 flex flex-col items-center justify-center">
            <h1 className="text-white text-2xl xs:text-3xl sm:text-4xl font-black tracking-tight text-center mb-2">
              Content Region
            </h1>
            <p className="text-white/50 text-sm text-center max-w-md mx-auto mb-10">
              Choose your region by selecting a country on the globe. This determines the primary language of content you'll see.
            </p>

            <div className="w-full max-w-5xl h-[70vh] sm:h-[80vh]">
              <RegionGlobe
                initialCountry={initialCountry}
                onChange={handleCountrySelect}
              />
            </div>
          </div>
        </div>
      </div>
    </motion.div>
  );
};

export default PlatformSettingsScreen;