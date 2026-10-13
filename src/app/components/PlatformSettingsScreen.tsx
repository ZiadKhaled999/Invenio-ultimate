import React, { useState, useMemo, useEffect } from 'react';
import { motion } from 'motion/react';
import { X, Globe, Languages, Check, LogOut } from 'lucide-react';
import { useClerk } from '@clerk/react';
import {
  getSettings,
  getInterfaceLanguageOptions,
  saveSettings,
  subscribeToSettings,
} from '../lib/settings.js';
import { ContentRegionPicker } from './ContentRegionPicker.js';
import { regionOfCountry } from '../lib/countries.js';
import { useTranslation } from '../i18n/index.js';

/**
 * Platform settings, styled to match the profile switcher: full-screen black,
 * heavily rounded surfaces, spring motion and minimal copy. Every sub-screen
 * uses the same system so the whole overlay reads as one surface.
 */

interface PlatformSettingsScreenProps {
  onClose: () => void;
}

const SETTING_CARDS = [
  {
    id: 'interface-language',
    title: 'Interface Language',
    icon: Languages,
  },
  {
    id: 'content-region',
    title: 'Content Region',
    icon: Globe,
  },
] as const;

type SettingId = (typeof SETTING_CARDS)[number]['id'];

export const PlatformSettingsScreen: React.FC<PlatformSettingsScreenProps> = ({ onClose }) => {
  const { t } = useTranslation();
  const { signOut } = useClerk();
  const [settings, setSettings] = useState(getSettings());
  const [activeScreen, setActiveScreen] = useState<SettingId | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => subscribeToSettings(() => setSettings(getSettings())), []);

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
      <ContentRegionPicker
        currentRegion={settings.contentRegion}
        theme="dark"
        onSelect={(country) => {
          const region = regionOfCountry(country.name);
          setSettings(saveSettings({ contentRegion: region, contentCountry: country.name, countryIso: country.iso }));
        }}
        onConfirm={(region) => {
          setSettings(saveSettings({ contentRegion: region }));
        }}
        onClose={() => setActiveScreen(null)}
      />
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.22 }}
      className="fixed inset-0 z-[120] bg-white text-slate-900 overflow-y-auto font-['Plus_Jakarta_Sans',sans-serif] select-none"
      data-testid="platform-settings-screen"
    >
      <div className="min-h-full w-full flex flex-col items-center justify-center px-4 sm:px-6 py-10 sm:py-16 relative">
        <button
          onClick={onClose}
          aria-label={t('settings.close')}
          className="absolute top-4 right-4 sm:top-7 sm:right-8 w-11 h-11 rounded-full flex items-center justify-center text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 transition-all active:scale-90 cursor-pointer z-30"
        >
          <X className="w-5 h-5" />
        </button>

        <motion.h1
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
          className="text-slate-900 text-2xl xs:text-3xl sm:text-4xl font-black tracking-tight text-center"
        >
          {t('settings.title')}
        </motion.h1>

        <div className="mt-8 sm:mt-12 w-full max-w-xl px-2 grid grid-cols-1 gap-4">
          {cards.map((card, index) => {
            const cardTitle = card.id === 'interface-language' ? t('settings.interface_language') : t('settings.content_region');
            return (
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
                whileHover={{ scale: 1.01 }}
                whileTap={{ scale: 0.99 }}
                className="group relative flex items-center justify-between w-full rounded-2xl bg-slate-50 border border-slate-200 p-5 text-left cursor-pointer transition-all duration-200 hover:border-slate-300 hover:bg-slate-100/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E50914]/50 shadow-sm"
                aria-label={cardTitle}
              >
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 rounded-xl bg-white border border-slate-200 flex items-center justify-center shadow-sm">
                    <card.icon className="w-6 h-6 text-[#E50914]" strokeWidth={2} />
                  </div>
                  <div>
                    <h2 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">{cardTitle}</h2>
                    <p className="mt-0.5 text-xs sm:text-sm text-slate-500">
                      {card.id === 'interface-language' ? settings.interfaceLanguage : settings.contentRegion}
                    </p>
                  </div>
                </div>
                <div className="text-slate-400 group-hover:text-slate-600 transition-colors">
                  <span className="text-xs font-semibold">Change</span>
                </div>
              </motion.button>
            );
          })}
        </div>

        <div className="mt-8 sm:mt-10 flex justify-center px-4">
          <button
            onClick={() => {
              try {
                signOut({ redirectUrl: '/' });
              } catch {
                window.location.reload();
              }
            }}
            className="min-h-[40px] flex items-center gap-2 px-6 py-2 text-xs sm:text-sm font-semibold uppercase tracking-wider text-red-600 hover:text-red-700 border border-red-200 hover:border-red-300 rounded-full transition-all cursor-pointer bg-red-50/50 active:scale-95"
          >
            <LogOut className="w-4 h-4" />
            <span>{t('settings.sign_out')}</span>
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
  const { t } = useTranslation();
  const options = getInterfaceLanguageOptions();
  const [selected, setSelected] = useState(currentLanguage);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.22 }}
      className="fixed inset-0 z-[120] bg-black overflow-y-auto font-['Plus_Jakarta_Sans',sans-serif] select-none"
      data-testid="interface-language-settings"
    >
      <div className="min-h-full w-full flex flex-col items-center justify-center px-4 sm:px-6 py-10 sm:py-16 relative">
        <button
          onClick={onBack}
          aria-label={t('common.back')}
          className="absolute top-4 left-4 sm:top-7 sm:left-8 w-11 h-11 rounded-full flex items-center justify-center text-white/70 hover:text-white bg-white/10 sm:bg-transparent hover:bg-white/20 transition-all active:scale-90 cursor-pointer z-30"
        >
          <X className="w-5 h-5" />
        </button>

        <motion.h1
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
          className="text-white text-2xl xs:text-3xl sm:text-4xl font-black tracking-tight text-center"
        >
          {t('settings.interface_language')}
        </motion.h1>
        <p className="mt-2 text-white/45 text-xs sm:text-sm text-center">
          {t('settings.language_subtitle')}
        </p>

        <div className="mt-8 sm:mt-10 w-full max-w-md space-y-2.5">
          {options.map((opt, index) => {
            const isSelected = opt.name === selected;
            return (
              <motion.button
                key={opt.code}
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: 0.05 + index * 0.04, ease: [0.16, 1, 0.3, 1] }}
                whileTap={{ scale: 0.97 }}
                onClick={() => {
                  setSelected(opt.name);
                  onSave(opt.name);
                }}
                aria-pressed={isSelected}
                className={`w-full flex items-center gap-4 p-4 rounded-3xl border transition-colors duration-150 cursor-pointer text-left ${
                  isSelected
                    ? 'border-[#E50914] bg-[#E50914]/10'
                    : 'border-white/10 bg-white/[0.04] hover:bg-white/[0.08] hover:border-white/20'
                }`}
              >
                <span className="text-2xl shrink-0 select-none" aria-hidden="true">{opt.flag}</span>
                <span className="flex-1 min-w-0">
                  <span className="block text-base font-bold text-white tracking-tight truncate">{opt.nativeName}</span>
                  <span className="block text-xs text-white/45 truncate">{opt.name}</span>
                </span>
                {opt.isRtl && (
                  <span className="px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wide bg-amber-500/15 text-amber-300 border border-amber-500/30 shrink-0">
                    RTL
                  </span>
                )}
                <span
                  className={`w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${
                    isSelected ? 'border-[#E50914] bg-[#E50914] text-white' : 'border-white/25'
                  }`}
                >
                  {isSelected && <Check className="w-3.5 h-3.5" strokeWidth={3} />}
                </span>
              </motion.button>
            );
          })}
        </div>
      </div>
    </motion.div>
  );
};

export default PlatformSettingsScreen;
