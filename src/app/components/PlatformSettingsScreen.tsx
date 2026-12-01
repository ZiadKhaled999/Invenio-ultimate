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
import { PWAInstallButton } from './PWAInstallButton.js';
import { cancelPendingCloudSync, flushCloudSyncNow } from '../lib/profiles.js';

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
  const [signingOut, setSigningOut] = useState(false);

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
      className="fixed inset-0 z-[120] bg-black text-white overflow-y-auto font-['Plus_Jakarta_Sans',sans-serif] select-none"
      data-testid="platform-settings-screen"
    >
      <div className="min-h-full w-full flex flex-col items-center justify-center px-4 sm:px-6 py-10 sm:py-16 relative">
        {/* Subtle ambient lighting */}
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full max-w-4xl h-72 bg-gradient-to-b from-red-600/10 via-transparent to-transparent pointer-events-none blur-3xl" />

        <button
          onClick={onClose}
          aria-label={t('settings.close')}
          className="absolute top-4 right-4 sm:top-7 sm:right-8 w-11 h-11 rounded-full flex items-center justify-center text-white/70 hover:text-white bg-white/10 hover:bg-white/20 transition-all active:scale-90 cursor-pointer z-30 border border-white/10"
        >
          <X className="w-5 h-5" />
        </button>

        <motion.h1
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
          className="text-white text-2xl xs:text-3xl sm:text-4xl font-black tracking-tight text-center"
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
                className="group relative flex items-center justify-between w-full rounded-2xl border border-white/10 bg-white/[0.04] p-5 text-left cursor-pointer backdrop-blur-xl transition-colors duration-200 hover:border-white/20 hover:bg-white/[0.07] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/25"
                aria-label={cardTitle}
              >
                <div className="flex items-center gap-4">
                  <div className="w-11 h-11 rounded-xl border border-white/10 bg-white/[0.04] flex items-center justify-center group-hover:border-white/20 transition-colors">
                    <card.icon className="w-5 h-5 text-[#E50914]" strokeWidth={1.8} />
                  </div>
                  <div>
                    <h2 className="text-base sm:text-lg font-bold text-white tracking-tight">{cardTitle}</h2>
                    <p className="mt-0.5 text-xs sm:text-sm text-zinc-400">
                      {card.id === 'interface-language' ? settings.interfaceLanguage : settings.contentRegion}
                    </p>
                  </div>
                </div>
                <div className="text-zinc-500 group-hover:text-zinc-300 transition-colors">
                  <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full border border-white/10 text-white/50 group-hover:text-white/80 transition-colors">Change</span>
                </div>
              </motion.button>
            );
          })}

          <PWAInstallButton variant="card" />
        </div>

        <div className="mt-8 sm:mt-10 flex justify-center px-4">
          <button
            disabled={signingOut}
            onClick={async () => {
              if (signingOut) return;
              setSigningOut(true);
              try {
                // Flush any pending/debounced profile, watchlist, or settings sync to Neon
                // BEFORE wiping localStorage and invalidating the Clerk session.
                await flushCloudSyncNow();
              } catch {
                // Best-effort flush
              } finally {
                cancelPendingCloudSync();
              }
              // Drop all per-account profile/data state so the next sign-in
              // (possibly a different account) never inherits this account's
              // profiles, watchlists or settings.
              try {
                const keysToRemove: string[] = [];
                for (let i = 0; i < localStorage.length; i++) {
                  const k = localStorage.key(i);
                  if (k && k.startsWith('invenio_') && !k.startsWith('invenio_sync_queue_v2:')) keysToRemove.push(k);
                }
                keysToRemove.forEach((k) => localStorage.removeItem(k));
              } catch {
                // Storage may be unavailable — ignore.
              }
              try {
                await signOut({ redirectUrl: '/' });
              } catch {
                window.location.reload();
              }
            }}
            className="min-h-[40px] flex items-center gap-2 px-6 py-2.5 text-xs sm:text-sm font-semibold uppercase tracking-wider text-red-400 hover:text-white border border-red-500/30 hover:border-red-500/60 rounded-full transition-all cursor-pointer bg-red-500/10 hover:bg-red-600/30 active:scale-95 shadow-[0_2px_12px_rgba(229,9,20,0.15)] disabled:opacity-60 disabled:cursor-wait"
          >
            <LogOut className="w-4 h-4" />
            <span>{signingOut ? 'Syncing...' : t('settings.sign_out')}</span>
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
                className={`w-full flex items-center gap-4 p-4 rounded-2xl border backdrop-blur-xl transition-colors duration-150 cursor-pointer text-left ${
                  isSelected
                    ? 'border-[#E50914]/50 bg-white/[0.06]'
                    : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.06] hover:border-white/20'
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
