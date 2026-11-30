import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Sliders, X, Check, User, Lock, Baby, ShieldCheck } from 'lucide-react';
import {
  AVATAR_STYLES,
  createConfig,
  loadStyleSchema,
  randomSeed,
  renderAvatar,
  sanitizeOptions,
  type AvatarConfig,
  type AvatarStyleId,
  type StyleSchema,
} from '../lib/dicebear.js';
import type { Profile } from '../lib/profiles.js';
import { useTranslation } from '../i18n/index.js';
import { hashPin } from '../lib/pin.js';

/**
 * Responsive dark studio avatar customizer.
 * - Desktop: Side-by-side studio (live preview canvas + style pills on left, tabbed controls on right)
 * - Mobile: Live interactive preview + style pills + glassmorphic customization bottom sheet
 *   and quick bottom-sheet triggers for Display Name, PIN Security, and Kids Account.
 */

interface ProfileCustomizationScreenProps {
  profile: Profile;
  onBack: () => void;
  onSave: (profile: Profile) => void;
}

/** Split sections across tabs so long palettes never turn into a wall of controls. */
type Tab = 'face' | 'extras' | 'colours';
type ProfileSheetMode = 'name' | 'pin' | 'kids' | 'all' | null;

export const ProfileCustomizationScreen: React.FC<ProfileCustomizationScreenProps> = ({
  profile,
  onBack,
  onSave,
}) => {
  const { t } = useTranslation();
  const [config, setConfig] = useState<AvatarConfig>(
    profile.avatarConfig ?? createConfig('adventurer', profile.id)
  );
  const [name, setName] = useState(profile.name);
  const [pin, setPin] = useState('');
  const [pinEnabled, setPinEnabled] = useState(!!(profile.pin || profile.pinHash));
  const [pinError, setPinError] = useState<string | null>(null);
  const [settingsTab, setSettingsTab] = useState<'identity' | 'security' | 'kids'>('identity');
  const [maturity, setMaturity] = useState<'PG' | 'MA' | 'ALL'>(profile.isKids ? 'PG' : 'MA');
  const [tab, setTab] = useState<Tab>('face');
  const [schema, setSchema] = useState<StyleSchema | null>(null);
  const [preview, setPreview] = useState<string>(profile.avatar);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState(false);
  const [activeProfileSheet, setActiveProfileSheet] = useState<ProfileSheetMode>(null);
  const [showCustomizerSheet, setShowCustomizerSheet] = useState(false);
  const [styleThumbnails, setStyleThumbnails] = useState<Record<string, string>>({});

  // Pre-render plain visual thumbnails for each avatar style
  useEffect(() => {
    let cancelled = false;
    Promise.all(
      AVATAR_STYLES.map(async (styleId) => {
        try {
          const uri = await renderAvatar({ style: styleId, seed: `${styleId}-plain`, options: {} }, 80);
          return [styleId, uri] as const;
        } catch {
          return [styleId, ''] as const;
        }
      })
    ).then((results) => {
      if (!cancelled) {
        setStyleThumbnails(Object.fromEntries(results));
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // The schema for the active style defines which options are legal.
  useEffect(() => {
    let cancelled = false;
    setSchema(null);
    loadStyleSchema(config.style)
      .then((loaded) => {
        if (!cancelled) setSchema(loaded);
      })
      .catch(() => {
        if (!cancelled) setError('This mascot style could not be loaded.');
      });
    return () => {
      cancelled = true;
    };
  }, [config.style]);

  // Re-render the preview whenever the configuration changes.
  useEffect(() => {
    let cancelled = false;
    renderAvatar(config)
      .then((uri) => {
        if (!cancelled && uri) setPreview(uri);
      })
      .catch(() => {
        if (!cancelled) setError('Could not render this mascot.');
      });
    return () => {
      cancelled = true;
    };
  }, [config]);

  // Never let an option the style rejects reach storage.
  const options = useMemo(
    () => (schema ? sanitizeOptions(schema, config.options) : {}),
    [schema, config.options]
  );

  const setOption = useCallback((key: string, value: string | number | undefined) => {
    setConfig((prev) => {
      const next = { ...prev.options };
      if (value === undefined) delete next[key];
      else next[key] = value;
      return { ...prev, options: next };
    });
  }, []);

  const switchStyle = useCallback((style: AvatarStyleId) => {
    setConfig((prev) => createConfig(style, prev.seed));
  }, []);

  const handleRandomise = useCallback(() => {
    setConfig((prev) => ({ ...prev, seed: randomSeed() }));
  }, []);

  const handleReset = useCallback(() => {
    setConfig((prev) => ({ ...prev, options: {} }));
  }, []);

  const handleSave = useCallback(async () => {
    const hasExistingPin = !!(profile.pinHash || profile.pin);
    if (pinEnabled && ((!hasExistingPin && pin.length !== 4) || (pin.length > 0 && pin.length !== 4))) {
      setPinError(t('customizer.pin_incomplete_hint'));
      setActiveProfileSheet('pin');
      return;
    }

    let pinHash: string | undefined;
    if (!pinEnabled) {
      pinHash = undefined;
    } else if (pin) {
      pinHash = await hashPin(pin);
    } else {
      pinHash = profile.pinHash ?? (profile.pin ? await hashPin(profile.pin) : undefined);
    }
    onSave({
      ...profile,
      name: name.trim() || profile.name,
      avatar: preview,
      avatarConfig: { ...config, options },
      pin: undefined,
      pinHash,
      isKids: maturity === 'PG',
    });
    setToast(true);
    window.setTimeout(() => setToast(false), 2500);
  }, [onSave, profile, name, preview, config, options, pin, pinEnabled, maturity, t]);

  const togglePin = useCallback((checked: boolean) => {
    setPinEnabled(checked);
    setPinError(null);
    if (!checked) setPin('');
  }, []);

  const openProfileSheet = useCallback((mode: Exclude<ProfileSheetMode, null>) => {
    setPinError(null);
    if (mode === 'all') {
      setSettingsTab('identity');
    }
    setActiveProfileSheet(mode);
  }, []);

  const handleConfirmProfileSheet = useCallback(() => {
    const hasExistingPin = !!(profile.pinHash || profile.pin);
    if (
      (activeProfileSheet === 'pin' || (activeProfileSheet === 'all' && settingsTab === 'security')) &&
      pinEnabled &&
      ((!hasExistingPin && pin.length !== 4) || (pin.length > 0 && pin.length !== 4))
    ) {
      setPinError(t('customizer.pin_incomplete_hint'));
      return;
    }
    setPinError(null);
    setActiveProfileSheet(null);
    setToast(true);
    window.setTimeout(() => setToast(false), 2200);
  }, [activeProfileSheet, settingsTab, pinEnabled, pin, profile.pinHash, profile.pin, t]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showCustomizerSheet) {
          setShowCustomizerSheet(false);
        } else if (activeProfileSheet) {
          setActiveProfileSheet(null);
        } else {
          onBack();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onBack, showCustomizerSheet, activeProfileSheet]);

  // Anything with fewer components than this still reads well on the "Face" tab.
  const faceComponents = schema?.components ?? [];
  const extraComponents = faceComponents.slice(4);
  const visibleComponents = tab === 'face' ? faceComponents.slice(0, 4) : extraComponents;

  // Customizer Controls Body (shared between Desktop studio panel and Mobile bottom sheet)
  const renderCustomizerBody = () => (
    <div className="space-y-6">
      {error && <p className="text-red-400 text-sm">{error}</p>}
      {!schema && !error && <p className="text-slate-500 text-sm">{t('customizer.loading')}</p>}

      {schema && tab !== 'colours' && (
        <div className="space-y-5">
          {visibleComponents.length === 0 ? (
            <p className="text-slate-500 text-sm">{t('customizer.nothing_here')}</p>
          ) : (
            visibleComponents.map((component) => (
              <ComponentControl
                key={component.name}
                component={component}
                value={options[`${component.name}Variant`]}
                onVariant={(next) => setOption(`${component.name}Variant`, next)}
              />
            ))
          )}
        </div>
      )}

      {schema && tab === 'colours' && (
        <div className="space-y-5">
          <ColorControl
            name="background"
            label={t('customizer.background_color')}
            icon="🎨"
            palette={['#121215', '#1E1B4B', '#831843', '#064E3B', '#1E293B', '#7C2D12', '#E50914', '#312E81', '#0F172A', '#2E1065']}
            value={options.backgroundColor}
            onChange={(next) => setOption('backgroundColor', next)}
          />
          {schema.colors.map((color) => (
            <ColorControl
              key={color.name}
              name={color.name}
              label={color.label}
              icon={colorIconFor(color.name)}
              palette={color.palette}
              value={options[`${color.name}Color`]}
              onChange={(next) => setOption(`${color.name}Color`, next)}
            />
          ))}
        </div>
      )}
    </div>
  );

  // Tab navigation element (reused in desktop panel and mobile bottom sheet)
  const renderTabNavigation = (isBottomSheet = false) => (
    <div className={`flex items-center border-b border-[#27272A] bg-black/40 ${isBottomSheet ? 'px-3 pt-2 gap-1' : 'px-4 pt-3 gap-2'} shrink-0`}>
      {([
        ['face', t('customizer.tab_face')],
        ['extras', t('customizer.tab_extras')],
        ['colours', t('customizer.tab_colours')],
      ] as [Tab, string][]).map(([id, label]) => (
        <button
          key={id}
          onClick={() => setTab(id)}
          aria-pressed={tab === id}
          className={`tab-btn flex-1 ${isBottomSheet ? 'py-2.5 text-xs' : 'pb-3 text-xs'} font-bold uppercase tracking-wider transition-all text-center cursor-pointer min-h-[44px] flex items-center justify-center ${
            tab === id
              ? 'text-[#E50914] border-b-2 border-[#E50914]'
              : 'text-slate-400 hover:text-slate-200 border-b-2 border-transparent'
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.22 }}
      className="fixed inset-0 z-[130] h-full bg-[#09090B] text-slate-100 flex flex-col overflow-hidden font-['Plus_Jakarta_Sans',sans-serif] antialiased selection:bg-[#E50914] selection:text-white"
      data-testid="profile-customization-screen"
    >
      <style>{`
        .custom-scrollbar::-webkit-scrollbar { width: 5px; }
        .custom-scrollbar::-webkit-scrollbar-track { background: #121215; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: #27272A; border-radius: 9999px; }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: #3F3F46; }
        .red-glow { box-shadow: 0 0 25px -5px rgba(229, 9, 20, 0.3); }
        .red-glow-sm { box-shadow: 0 0 12px -2px rgba(229, 9, 20, 0.25); }
      `}</style>

      {/* Navigation / Header - fully responsive */}
      <header className="w-full min-h-16 py-2.5 border-b border-[#27272A] bg-black/75 backdrop-blur-md sticky top-0 z-50 flex items-center justify-between px-3 sm:px-6 md:px-8 gap-2 sm:gap-3 shrink-0">
        <div className="flex items-center space-x-2 sm:space-x-3 min-w-0">
          <button
            onClick={onBack}
            aria-label={t('pin.back')}
            className="w-10 h-10 rounded-xl text-slate-400 hover:text-white hover:bg-[#18181B] transition-all flex items-center justify-center cursor-pointer shrink-0 active:scale-95"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" /></svg>
          </button>
          <div className="min-w-0">
            <h1 className="text-sm sm:text-base md:text-lg font-bold text-white leading-tight flex items-center gap-1.5 sm:gap-2 truncate">
              <span className="shrink-0">{t('customizer.edit')}</span>
              <span className="text-[#E50914] font-black truncate max-w-[85px] xs:max-w-[130px] sm:max-w-none">{name.trim() || profile.name}</span>
            </h1>
          </div>
        </div>

        {/* Header Actions: Combined Profile Settings Button & Save */}
        <div className="flex items-center gap-2 shrink-0">
          {/* Profile Name, Kids & PIN Settings Combined Button */}
          <button
            type="button"
            onClick={() => openProfileSheet('all')}
            className="flex items-center gap-1.5 sm:gap-2.5 px-2.5 sm:px-3.5 py-2 bg-[#18181B] hover:bg-[#27272A] border border-[#27272A] hover:border-slate-500 rounded-xl text-xs font-bold text-white transition-all shadow-sm active:scale-95 cursor-pointer min-h-[40px]"
            title={t('customizer.modal_title')}
          >
            <span className="hidden xs:inline truncate max-w-[75px] sm:max-w-[140px]">{name.trim() || profile.name}</span>
            {maturity === 'PG' && (
              <span className="flex items-center gap-1 text-[10px] text-sky-300 bg-sky-500/15 px-1.5 py-0.5 rounded-md border border-sky-400/25 font-bold uppercase">
                <Baby className="w-3 h-3" />
                <span className="hidden sm:inline">Kids</span>
              </span>
            )}
            {pinEnabled && (
              <span className="flex items-center gap-1 text-[10px] text-amber-400 bg-amber-400/10 px-1.5 py-0.5 rounded-md border border-amber-400/20 font-mono">
                <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" /></svg>
                <span className="hidden sm:inline">PIN</span>
              </span>
            )}
            <svg className="w-3.5 h-3.5 text-slate-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37.996.608 2.296.07 2.572-1.065z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
          </button>

          {/* Save Button */}
          <button
            onClick={handleSave}
            className="min-h-[40px] px-3.5 sm:px-5 py-2 bg-[#E50914] hover:bg-[#C11119] text-white text-xs font-bold uppercase tracking-wider rounded-xl shadow-lg red-glow-sm transition-all flex items-center gap-1.5 sm:gap-2 active:scale-95 cursor-pointer shrink-0"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" /></svg>
            <span>{t('customizer.save_button')}</span>
          </button>
        </div>
      </header>

      {/* Main Application Body */}
      <main className="flex-1 flex flex-col lg:flex-row overflow-hidden max-w-[1800px] w-full mx-auto min-h-0">
        {/* LEFT / PRIMARY STAGE: Live Interactive Canvas, Styles & Mobile Triggers */}
        <section className="w-full lg:w-7/12 p-4 sm:p-6 lg:p-8 flex flex-col items-center justify-between border-b lg:border-b-0 lg:border-r border-[#27272A] bg-gradient-to-b from-[#0D0D11] to-[#09090B] overflow-y-auto custom-scrollbar">
          {/* Center Canvas Stage - scales smoothly for mobile screens */}
          <div className="w-full flex-1 flex flex-col items-center justify-center my-2 sm:my-4 relative min-h-[160px] xs:min-h-[200px] sm:min-h-[280px] lg:min-h-[340px]">
            <div className="absolute w-44 h-44 xs:w-56 xs:h-56 sm:w-72 sm:h-72 lg:w-80 lg:h-80 bg-[#E50914]/10 rounded-full blur-3xl pointer-events-none" />
            <div className="relative z-10 w-44 h-44 xs:w-52 xs:h-52 sm:w-64 sm:h-64 lg:w-80 lg:h-80 flex items-center justify-center p-2 sm:p-4 transition-transform duration-300 hover:scale-105">
              {preview ? (
                <img
                  src={preview}
                  alt={t('customizer.mascot_preview').replace('{name}', profile.name)}
                  className="w-full h-full object-contain rounded-3xl shadow-2xl transition-all duration-300"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="w-full h-full rounded-3xl bg-[#121215] animate-pulse" />
              )}
            </div>
          </div>

          {/* Style Selector Pills & Actions Container */}
          <div className="w-full max-w-3xl space-y-3 sm:space-y-4 z-10 px-1 sm:px-2 pb-3 lg:pb-0">
            {/* Style Selector Pills - responsive wrap with touch targets */}
            <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2.5 w-full">
              {AVATAR_STYLES.map((style) => {
                const active = style === config.style;
                const thumb = styleThumbnails[style];
                return (
                  <button
                    key={style}
                    onClick={() => switchStyle(style)}
                    data-style={style}
                    aria-pressed={active}
                    className={`style-pill flex items-center gap-2 pl-1.5 pr-3 sm:pr-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all cursor-pointer min-h-[40px] sm:min-h-[44px] ${
                      active
                        ? 'border border-[#E50914] bg-[#E50914] text-white red-glow-sm scale-105 shadow-md'
                        : 'border border-[#27272A] bg-[#121215] hover:border-slate-500 text-slate-300 hover:text-white hover:bg-[#18181B]'
                    }`}
                  >
                    <div className="w-7 h-7 rounded-full bg-black/40 overflow-hidden flex items-center justify-center shrink-0 border border-white/10">
                      {thumb ? (
                        <img src={thumb} alt={style} className="w-full h-full object-contain" referrerPolicy="no-referrer" />
                      ) : (
                        <div className="w-full h-full bg-slate-800 animate-pulse" />
                      )}
                    </div>
                    <span className="capitalize">{style.replace('-', ' ')}</span>
                    <span className="sr-only">{style}</span>
                  </button>
                );
              })}
            </div>

            {/* MOBILE ONLY: Customization Bottom Sheet Trigger & Actions */}
            <div className="w-full flex flex-col gap-2.5 pt-1 lg:hidden">
              <button
                type="button"
                onClick={() => setShowCustomizerSheet(true)}
                className="w-full min-h-[48px] py-3 px-4 bg-gradient-to-r from-[#E50914] via-[#D10813] to-[#B81D24] hover:from-[#f40612] hover:to-[#E50914] text-white text-xs sm:text-sm font-bold uppercase tracking-wider rounded-2xl shadow-[0_4px_25px_rgba(229,9,20,0.4)] flex items-center justify-center gap-2.5 active:scale-[0.98] transition-all cursor-pointer border border-red-500/30"
              >
                <Sliders className="w-4 h-4" />
                <span>{t('customizer.title')}</span>
                <span className="text-[10px] bg-black/35 backdrop-blur-md px-2 py-0.5 rounded-full font-mono font-medium tracking-wide border border-white/15">
                  {tab.toUpperCase()}
                </span>
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleRandomise}
                  className="min-h-[44px] px-3 py-2 bg-[#18181B] hover:bg-[#27272A] border border-[#27272A] text-slate-200 text-xs font-bold uppercase tracking-wider rounded-xl transition-all flex items-center justify-center gap-2 active:scale-95 shadow-md cursor-pointer"
                >
                  <svg className="w-4 h-4 text-[#E50914]" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" /></svg>
                  <span>{t('customizer.randomise')}</span>
                </button>
                <button
                  type="button"
                  onClick={handleReset}
                  className="min-h-[44px] px-3 py-2 bg-[#18181B] hover:bg-[#27272A] border border-[#27272A] text-slate-400 hover:text-slate-200 text-xs font-bold uppercase tracking-wider rounded-xl transition-all flex items-center justify-center gap-2 active:scale-95 shadow-md cursor-pointer"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                  <span>{t('customizer.reset')}</span>
                </button>
              </div>
            </div>

            {/* DESKTOP ONLY: Quick Action Buttons */}
            <div className="hidden lg:flex items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={handleRandomise}
                className="px-5 py-2.5 bg-[#18181B] hover:bg-[#27272A] border border-[#27272A] text-slate-200 text-xs font-bold uppercase tracking-wider rounded-xl transition-all flex items-center gap-2 active:scale-95 shadow-md cursor-pointer min-h-[44px]"
              >
                <svg className="w-4 h-4 text-[#E50914]" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" /></svg>
                <span>{t('customizer.randomise')}</span>
              </button>
              <button
                type="button"
                onClick={handleReset}
                className="px-5 py-2.5 bg-[#18181B] hover:bg-[#27272A] border border-[#27272A] text-slate-400 hover:text-slate-200 text-xs font-bold uppercase tracking-wider rounded-xl transition-all flex items-center gap-2 active:scale-95 shadow-md cursor-pointer min-h-[44px]"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                <span>{t('customizer.reset')}</span>
              </button>
            </div>

            {/* PROFILE QUICK SETTINGS: Display Name + PIN Security + Kids Account (fills mobile bottom section & stays accessible on desktop) */}
            <div className="w-full pt-2 border-t border-white/[0.06] space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => openProfileSheet('name')}
                  className="min-h-[52px] px-3.5 py-2.5 bg-[#121216] hover:bg-[#1A1A21] border border-white/[0.08] hover:border-white/20 rounded-2xl transition-all flex items-center justify-between gap-2 active:scale-[0.98] cursor-pointer text-left"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-[#E50914]/15 border border-[#E50914]/25 text-[#E50914] flex items-center justify-center shrink-0">
                      <User className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 truncate">
                        {t('customizer.display_name')}
                      </span>
                      <span className="block text-xs font-bold text-white truncate">
                        {name.trim() || profile.name}
                      </span>
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => openProfileSheet('pin')}
                  className="min-h-[52px] px-3.5 py-2.5 bg-[#121216] hover:bg-[#1A1A21] border border-white/[0.08] hover:border-white/20 rounded-2xl transition-all flex items-center justify-between gap-2 active:scale-[0.98] cursor-pointer text-left"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 ${
                      pinEnabled
                        ? 'bg-amber-400/15 border-amber-400/30 text-amber-400'
                        : 'bg-white/5 border-white/10 text-slate-400'
                    }`}>
                      <Lock className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 truncate">
                        {t('customizer.tab_security')}
                      </span>
                      <span className={`block text-xs font-bold truncate ${pinEnabled ? 'text-amber-300' : 'text-slate-300'}`}>
                        {pinEnabled ? t('customizer.pin_on_badge') : t('customizer.pin_off_badge')}
                      </span>
                    </div>
                  </div>
                </button>
              </div>

              <button
                type="button"
                onClick={() => openProfileSheet('kids')}
                className={`w-full min-h-[50px] px-3.5 py-2.5 rounded-2xl border transition-all flex items-center justify-between gap-3 active:scale-[0.99] cursor-pointer text-left ${
                  maturity === 'PG'
                    ? 'bg-sky-500/10 hover:bg-sky-500/15 border-sky-400/30'
                    : 'bg-[#121216] hover:bg-[#1A1A21] border-white/[0.08] hover:border-white/20'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 ${
                    maturity === 'PG'
                      ? 'bg-sky-400/15 border-sky-400/30 text-sky-300'
                      : 'bg-white/5 border-white/10 text-slate-300'
                  }`}>
                    <Baby className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <span className="block text-xs font-bold text-white truncate">
                      {t('customizer.kids_account_title')}
                    </span>
                    <span className="block text-[11px] text-slate-400 truncate">
                      {maturity === 'PG' ? t('customizer.kids_option_title') : t('customizer.standard_option_title')}
                    </span>
                  </div>
                </div>
                <span className={`shrink-0 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider border ${
                  maturity === 'PG'
                    ? 'bg-sky-400/20 text-sky-200 border-sky-400/35'
                    : 'bg-white/5 text-slate-300 border-white/10'
                }`}>
                  {maturity === 'PG' ? t('customizer.kids_account_on') : t('customizer.kids_account_off')}
                </span>
              </button>
            </div>
          </div>
        </section>

        {/* RIGHT PANEL: Dedicated Configuration Studio (Visible on Desktop) */}
        <section className="hidden lg:flex w-5/12 bg-[#121215] flex-col h-full overflow-hidden min-h-0">
          {renderTabNavigation(false)}
          <div className="flex-1 overflow-y-auto custom-scrollbar p-6 space-y-8 min-h-0">
            {renderCustomizerBody()}
          </div>
        </section>
      </main>

      {/* MOBILE GLASSMORPHIC BOTTOM SHEET FOR PICKING CUSTOMIZATIONS */}
      <AnimatePresence>
        {showCustomizerSheet && (
          <div
            className="fixed inset-0 z-[145] bg-black/80 backdrop-blur-md flex items-end justify-center p-0 lg:hidden overflow-hidden"
            onClick={() => setShowCustomizerSheet(false)}
          >
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', damping: 28, stiffness: 320 }}
              onClick={(e) => e.stopPropagation()}
              className="relative w-full rounded-t-[32px] bg-[#0D1119]/95 backdrop-blur-2xl border-t border-white/10 shadow-[0_-25px_60px_rgba(0,0,0,0.9)] max-h-[85vh] flex flex-col overflow-hidden"
              role="dialog"
              aria-modal="true"
              aria-labelledby="customization-sheet-title"
            >
              {/* Mobile Drag / Touch Handle */}
              <div
                className="w-12 h-1.5 bg-white/25 rounded-full mx-auto mt-3 mb-1 shrink-0 cursor-pointer"
                onClick={() => setShowCustomizerSheet(false)}
              />

              {/* Bottom Sheet Header with Explicit Close Button */}
              <div className="px-5 py-3 flex items-center justify-between border-b border-white/10 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-[#E50914]/20 to-white/5 border border-white/10 p-1 shrink-0 overflow-hidden flex items-center justify-center">
                    {preview ? (
                      <img src={preview} alt="Avatar miniature" className="w-full h-full object-contain rounded-lg" referrerPolicy="no-referrer" />
                    ) : (
                      <div className="w-full h-full bg-zinc-800 animate-pulse rounded-lg" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <h2 id="customization-sheet-title" className="text-sm sm:text-base font-bold text-white tracking-tight truncate">
                      {t('customizer.title')}
                    </h2>
                    <p className="text-[11px] text-slate-400 truncate capitalize">
                      {config.style.replace('-', ' ')} • {tab}
                    </p>
                  </div>
                </div>

                {/* Explicit Close Button with min 44x44px touch target */}
                <button
                  type="button"
                  onClick={() => setShowCustomizerSheet(false)}
                  className="w-11 h-11 rounded-full bg-white/5 hover:bg-white/10 active:bg-white/20 flex items-center justify-center text-slate-400 hover:text-white transition-colors cursor-pointer shrink-0"
                  aria-label={t('common.close')}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Tab Navigation inside Bottom Sheet */}
              {renderTabNavigation(true)}

              {/* Scrollable Customization Content in Bottom Sheet */}
              <div className="flex-1 overflow-y-auto custom-scrollbar p-4 sm:p-5 space-y-6 min-h-0">
                {renderCustomizerBody()}
              </div>

              {/* Bottom Sheet Footer: Quick Done & Randomise */}
              <div className="p-3.5 bg-black/60 border-t border-white/10 flex items-center justify-between gap-3 shrink-0 pb-safe">
                <button
                  type="button"
                  onClick={handleRandomise}
                  className="px-4 py-2.5 bg-white/5 hover:bg-white/10 text-slate-300 text-xs font-semibold rounded-xl border border-white/10 flex items-center gap-2 cursor-pointer min-h-[44px] active:scale-95"
                >
                  <svg className="w-4 h-4 text-[#E50914]" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" /></svg>
                  <span>{t('customizer.randomise')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowCustomizerSheet(false)}
                  className="flex-1 py-2.5 bg-[#E50914] hover:bg-[#C11119] text-white text-xs font-bold uppercase tracking-wider rounded-xl shadow-[0_0_20px_rgba(229,9,20,0.4)] transition-all flex items-center justify-center gap-1.5 cursor-pointer min-h-[44px] active:scale-95"
                >
                  <Check className="w-4 h-4" />
                  <span>{t('profiles.done') || 'Done'}</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* FLOATING MINIMALIST GLASS BOTTOM SHEET FOR DISPLAY NAME, PIN SECURITY, AND KIDS ACCOUNT */}
      <AnimatePresence>
        {activeProfileSheet && (
          <div
            className="fixed inset-0 z-[150] bg-black/80 backdrop-blur-xl flex items-end sm:items-center justify-center p-0 sm:p-6 overflow-hidden selection:bg-[#E50914] selection:text-white"
            onClick={() => setActiveProfileSheet(null)}
          >
            <motion.div
              initial={{ y: '100%', opacity: 0.6 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: '100%', opacity: 0 }}
              transition={{ type: 'spring', damping: 28, stiffness: 320 }}
              className="relative z-10 w-full max-w-lg rounded-t-[32px] sm:rounded-3xl bg-[#0D1119]/95 sm:bg-[#0D1119]/85 backdrop-blur-2xl border-t sm:border border-white/10 shadow-[0_30px_60px_-12px_rgba(0,0,0,0.85)] overflow-hidden pb-6 sm:pb-0 max-h-[90vh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
            >
              {/* Mobile drag handle */}
              <div
                className="w-12 h-1.5 bg-white/25 rounded-full mx-auto mt-3 shrink-0 sm:hidden cursor-pointer"
                onClick={() => setActiveProfileSheet(null)}
              />

              {/* MODAL HEADER */}
              <div className="px-5 sm:px-6 pt-4 sm:pt-6 pb-4 flex items-center justify-between border-b border-white/5">
                <div className="flex items-center space-x-3">
                  <h2 className="text-base sm:text-lg font-bold text-white tracking-tight">
                    {activeProfileSheet === 'name'
                      ? t('customizer.display_name')
                      : activeProfileSheet === 'pin'
                        ? t('customizer.tab_security')
                        : activeProfileSheet === 'kids'
                          ? t('customizer.kids_account_title')
                          : t('customizer.modal_title')}
                  </h2>
                </div>

                <div className="flex items-center space-x-3">
                  <button
                    type="button"
                    onClick={() => setActiveProfileSheet(null)}
                    className="w-10 h-10 rounded-full bg-white/5 hover:bg-white/10 flex items-center justify-center text-slate-400 hover:text-white transition-colors cursor-pointer"
                    title={t('common.close')}
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* SEGMENTED NAV TABS (only when opened via full settings gear) */}
              {activeProfileSheet === 'all' && (
                <div className="px-5 sm:px-6 pt-4">
                  <div className="p-1 rounded-2xl bg-black/30 border border-white/5 flex gap-1">
                    <button
                      type="button"
                      onClick={() => setSettingsTab('identity')}
                      className={`flex-1 py-2.5 text-xs font-semibold rounded-xl transition-all duration-200 text-center cursor-pointer min-h-[44px] flex items-center justify-center ${
                        settingsTab === 'identity'
                          ? 'text-white bg-white/[0.08] border border-white/[0.12]'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {t('customizer.tab_identity')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSettingsTab('security')}
                      className={`flex-1 py-2.5 text-xs font-semibold rounded-xl transition-all duration-200 text-center cursor-pointer min-h-[44px] flex items-center justify-center ${
                        settingsTab === 'security'
                          ? 'text-white bg-white/[0.08] border border-white/[0.12]'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {t('customizer.tab_security')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSettingsTab('kids')}
                      className={`flex-1 py-2.5 text-xs font-semibold rounded-xl transition-all duration-200 text-center cursor-pointer min-h-[44px] flex items-center justify-center ${
                        settingsTab === 'kids'
                          ? 'text-white bg-white/[0.08] border border-white/[0.12]'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {t('customizer.kids_account_label')}
                    </button>
                  </div>
                </div>
              )}

              {/* SHEET CONTENT AREA */}
              <div className="p-5 sm:p-6">
                {/* IDENTITY / DISPLAY NAME SECTION */}
                {(activeProfileSheet === 'name' || (activeProfileSheet === 'all' && settingsTab === 'identity')) && (
                  <div className="space-y-6">
                    {/* Avatar Block */}
                    <div className="flex items-center space-x-4">
                      <div className="relative group cursor-pointer" onClick={() => setActiveProfileSheet(null)}>
                        <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-[#E50914] to-orange-500 p-0.5 shadow-[0_0_12px_-2px_rgba(229,9,20,0.25)] transition-transform duration-200 group-hover:scale-105">
                          <div className="w-full h-full bg-[#0D1119] rounded-[14px] flex items-center justify-center overflow-hidden">
                            {preview ? (
                              <img src={preview} alt="Avatar" className="w-full h-full object-contain" referrerPolicy="no-referrer" />
                            ) : (
                              <span className="text-lg font-bold text-white">{name.trim().charAt(0).toUpperCase() || 'P'}</span>
                            )}
                          </div>
                        </div>
                        <div className="absolute inset-0 bg-black/60 rounded-2xl opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white backdrop-blur-[2px]">
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"/></svg>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <h3 className="text-sm font-bold text-white">{name.trim() || profile.name}</h3>
                        <p className="text-xs text-slate-400">
                          {maturity === 'PG' ? t('customizer.kids_account_on') : t('customizer.primary_profile')}
                        </p>
                        <button
                          type="button"
                          onClick={() => setActiveProfileSheet(null)}
                          className="text-xs font-semibold text-[#FF1E27] hover:underline pt-0.5 block cursor-pointer"
                        >
                          {t('customizer.change_avatar')}
                        </button>
                      </div>
                    </div>

                    {/* Name Input */}
                    <div className="space-y-2">
                      <div className="flex justify-between items-center text-xs">
                        <label htmlFor="display-name" className="font-medium text-slate-300">{t('customizer.display_name')}</label>
                        <span className="font-mono text-[11px] text-slate-500">{name.length} / 24</span>
                      </div>
                      <div className="relative">
                        <input
                          type="text"
                          id="display-name"
                          value={name}
                          maxLength={24}
                          onChange={(e) => setName(e.target.value.slice(0, 24))}
                          placeholder={t('customizer.enter_name_placeholder')}
                          className="w-full px-4 py-3 bg-white/[0.03] border border-white/10 rounded-2xl text-sm font-medium text-white placeholder-slate-600 focus:outline-none focus:border-[#E50914] focus:bg-black/40 transition-all duration-200"
                          autoFocus
                        />
                        {name.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setName('')}
                            className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 p-1.5 cursor-pointer"
                            title="Clear name"
                          >
                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12"/></svg>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* SECURITY & PIN SECTION */}
                {(activeProfileSheet === 'pin' || (activeProfileSheet === 'all' && settingsTab === 'security')) && (
                  <div className="space-y-6">
                    <div className="bg-white/[0.025] border border-white/5 hover:bg-white/[0.04] hover:border-white/[0.09] p-4 sm:p-5 rounded-2xl space-y-4 sm:space-y-5 transition-all">
                      {/* Toggle Row */}
                      <div className="flex items-center justify-between">
                        <div className="space-y-0.5">
                          <h4 className="text-sm font-semibold text-white">{t('customizer.require_pin')}</h4>
                          <p className={`text-xs ${pinEnabled ? 'text-[#FF1E27]' : 'text-slate-400'}`}>
                            {pinEnabled ? t('customizer.pin_activated') : t('customizer.pin_disabled')}
                          </p>
                        </div>

                        {/* Sleek Switch */}
                        <label className="relative inline-flex items-center cursor-pointer min-h-[44px] min-w-[44px] justify-center">
                          <input
                            type="checkbox"
                            checked={pinEnabled}
                            onChange={(e) => togglePin(e.target.checked)}
                            className="sr-only peer"
                          />
                          <div className="w-10 h-6 bg-white/10 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[11px] after:left-[4px] after:bg-slate-300 after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#E50914] peer-checked:after:bg-white" />
                        </label>
                      </div>

                      {/* Interactive PIN Input Box (Expands when turned on) */}
                      {pinEnabled && (
                        <div className="space-y-3 pt-3 border-t border-white/5 animate-fadeIn">
                          <div className="flex justify-between items-center text-xs">
                            <span className="text-slate-300 font-medium">{t('customizer.enter_pin_prompt')}</span>
                            <button
                              type="button"
                              onClick={() => {
                                setPin('');
                                setPinError(null);
                              }}
                              className="text-[11px] text-slate-500 hover:text-[#FF1E27] transition-colors cursor-pointer py-1"
                            >
                              {t('customizer.reset_digits')}
                            </button>
                          </div>

                          {/* PIN Inputs - responsive touch targets */}
                          <div className="flex justify-center sm:justify-start gap-2.5 sm:gap-3 py-1">
                            {[0, 1, 2, 3].map((idx) => {
                              const digit = pin[idx] ?? '';
                              return (
                                <input
                                  key={idx}
                                  id={`p-${idx + 1}`}
                                  type="password"
                                  maxLength={1}
                                  inputMode="numeric"
                                  value={digit}
                                  onChange={(e) => {
                                    const val = e.target.value.replace(/\D/g, '');
                                    const nextPinArr = pin.padEnd(4, ' ').split('');
                                    nextPinArr[idx] = val || ' ';
                                    const nextPin = nextPinArr.join('').trimEnd();
                                    setPin(nextPin.replace(/\s+/g, ''));
                                    setPinError(null);
                                    if (val && idx < 3) {
                                      document.getElementById(`p-${idx + 2}`)?.focus();
                                    }
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Backspace') {
                                      if (!pin[idx] && idx > 0) {
                                        document.getElementById(`p-${idx}`)?.focus();
                                      }
                                    }
                                  }}
                                  className="w-12 h-12 text-center bg-black/40 border border-white/10 rounded-xl text-lg font-mono font-bold text-white focus:border-[#E50914] focus:outline-none transition-all"
                                />
                              );
                            })}
                          </div>
                          {pinError && (
                            <p className="text-xs font-medium text-amber-300">{pinError}</p>
                          )}
                        </div>
                      )}
                    </div>

                    <p className="text-xs text-slate-500 leading-relaxed px-1">
                      {t('customizer.pin_description').replace('{name}', name.trim() || profile.name)}
                    </p>
                  </div>
                )}

                {/* KIDS ACCOUNT SELECTION SECTION */}
                {(activeProfileSheet === 'kids' || (activeProfileSheet === 'all' && settingsTab === 'kids')) && (
                  <div className="space-y-3">
                    <button
                      type="button"
                      onClick={() => setMaturity('PG')}
                      className={`w-full p-4 rounded-2xl border text-left transition-all flex items-start gap-3.5 cursor-pointer ${
                        maturity === 'PG'
                          ? 'bg-sky-500/15 border-sky-400/50 shadow-[0_0_24px_-8px_rgba(56,189,248,0.4)]'
                          : 'bg-white/[0.025] border-white/10 hover:bg-white/[0.05] hover:border-white/20'
                      }`}
                    >
                      <div className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 ${
                        maturity === 'PG'
                          ? 'bg-sky-400/20 border-sky-400/40 text-sky-300'
                          : 'bg-white/5 border-white/10 text-slate-400'
                      }`}>
                        <Baby className="w-5 h-5" />
                      </div>
                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-bold text-white">{t('customizer.kids_option_title')}</span>
                          {maturity === 'PG' && (
                            <span className="w-5 h-5 rounded-full bg-sky-400 text-slate-950 flex items-center justify-center shrink-0">
                              <Check className="w-3.5 h-3.5 stroke-[3]" />
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-400 leading-relaxed">
                          {t('customizer.kids_option_desc')}
                        </p>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setMaturity('MA')}
                      className={`w-full p-4 rounded-2xl border text-left transition-all flex items-start gap-3.5 cursor-pointer ${
                        maturity !== 'PG'
                          ? 'bg-[#E50914]/15 border-[#E50914]/50 shadow-[0_0_24px_-8px_rgba(229,9,20,0.35)]'
                          : 'bg-white/[0.025] border-white/10 hover:bg-white/[0.05] hover:border-white/20'
                      }`}
                    >
                      <div className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 ${
                        maturity !== 'PG'
                          ? 'bg-[#E50914]/20 border-[#E50914]/40 text-[#FF4B55]'
                          : 'bg-white/5 border-white/10 text-slate-400'
                      }`}>
                        <ShieldCheck className="w-5 h-5" />
                      </div>
                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-bold text-white">{t('customizer.standard_option_title')}</span>
                          {maturity !== 'PG' && (
                            <span className="w-5 h-5 rounded-full bg-[#E50914] text-white flex items-center justify-center shrink-0">
                              <Check className="w-3.5 h-3.5 stroke-[3]" />
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-400 leading-relaxed">
                          {t('customizer.standard_option_desc')}
                        </p>
                      </div>
                    </button>
                  </div>
                )}
              </div>

              {/* MODAL FOOTER */}
              <div className="px-5 sm:px-6 py-4 bg-black/40 border-t border-white/5 flex items-center justify-end space-x-3">
                <button
                  type="button"
                  onClick={() => setActiveProfileSheet(null)}
                  className="flex-1 sm:flex-none min-h-[44px] px-5 py-2.5 rounded-xl text-xs font-semibold text-slate-400 hover:text-white transition-colors cursor-pointer text-center"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="button"
                  onClick={handleConfirmProfileSheet}
                  className="flex-1 sm:flex-none min-h-[44px] px-6 py-2.5 rounded-xl bg-[#E50914] hover:bg-[#FF1E27] text-white text-xs font-bold shadow-[0_0_30px_-5px_rgba(229,9,20,0.35)] transition-all duration-200 transform active:scale-95 cursor-pointer text-center"
                >
                  {t('customizer.save')}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Notification Toast Container */}
      <div className={`fixed bottom-6 left-1/2 -translate-x-1/2 bg-[#E50914] text-white text-xs font-bold px-6 py-3 rounded-full shadow-2xl transition-all duration-300 z-[160] flex items-center gap-2 ${toast ? 'opacity-100 translate-y-0' : 'opacity-0 pointer-events-none translate-y-4'}`}>
        <span>{t('customizer.saved_toast')}</span>
      </div>
    </motion.div>
  );
};

/* ------------------------------------------------------------------ *
 * Controls — redesigned non-overwhelming cards & color swatches
 * ------------------------------------------------------------------ */

function iconForComponent(name: string): string {
  const n = name.toLowerCase();
  if (n.includes('eye') && !n.includes('shadow')) return '👁️';
  if (n.includes('brow')) return '🤨';
  if (n.includes('mouth')) return '👄';
  if (n.includes('hair') && !n.includes('facial')) return '💇‍♂️';
  if (n.includes('glass')) return '👓';
  if (n.includes('cloth')) return '👕';
  if (n.includes('beard') || n.includes('facial')) return '🧔';
  if (n.includes('earring') || n.includes('accessor')) return '💎';
  if (n.includes('detail') || n.includes('freckle') || n.includes('blush') || n.includes('birthmark') || n.includes('mustache')) return '✨';
  return '✨';
}

function colorIconFor(name: string): string {
  const n = name.toLowerCase();
  if (n.includes('hair')) return '💈';
  if (n.includes('skin')) return '✋';
  if (n.includes('eye')) return '👀';
  if (n.includes('cloth')) return '👕';
  if (n.includes('accessor') || n.includes('earring')) return '💎';
  if (n.includes('glass')) return '👓';
  if (n.includes('hat') || n.includes('headwear')) return '🎩';
  if (n.includes('lip') || n.includes('mouth')) return '👄';
  return '🎨';
}

interface ComponentControlProps {
  component: { name: string; label: string; variants: string[] };
  value: unknown;
  onVariant: (value: string | undefined) => void;
}

const ComponentControl: React.FC<ComponentControlProps> = ({
  component,
  value,
  onVariant,
}) => {
  const { t } = useTranslation();
  const selected = typeof value === 'string' ? value : undefined;
  const [expanded, setExpanded] = useState(false);
  const LIMIT = 6;
  const hasMany = component.variants.length > LIMIT;
  const displayedVariants = (hasMany && !expanded) ? component.variants.slice(0, LIMIT) : component.variants;

  const humanVariant = (v: string) => {
    return v
      .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
      .replace(/^variant/i, t('customizer.style_prefix'))
      .replace(/^([a-z])/i, (m) => m.toUpperCase());
  };

  return (
    <div className="bg-[#18181B]/70 border border-[#27272A] hover:border-slate-700/80 rounded-2xl p-3.5 sm:p-4 transition-all duration-200 space-y-3 shadow-sm">
      {/* Component Header with current selection */}
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold uppercase tracking-wider text-slate-200 flex items-center gap-2">
          <span>{iconForComponent(component.name)}</span> {component.label}
        </span>
        <div className="flex items-center gap-2">
          {selected ? (
            <button
              type="button"
              onClick={() => onVariant(undefined)}
              className="text-[10px] font-bold text-slate-400 hover:text-red-400 uppercase tracking-wider transition-colors cursor-pointer min-h-[30px] px-1 flex items-center"
            >
              {t('customizer.reset_option')}
            </button>
          ) : (
            <span className="text-[10px] text-slate-500 font-semibold bg-white/5 px-2 py-0.5 rounded-md">{t('customizer.default')}</span>
          )}
        </div>
      </div>

      {/* Grid of clean, non-overwhelming variant options */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => onVariant(undefined)}
          aria-pressed={!selected}
          className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold transition-all text-center truncate cursor-pointer flex items-center justify-center ${
            !selected
              ? 'border border-[#E50914] bg-[#E50914] text-white shadow-md'
              : 'border border-white/5 bg-black/40 hover:bg-white/5 text-slate-400 hover:text-white'
          }`}
        >
          {t('customizer.any_default')}
        </button>
        {displayedVariants.map((variant) => {
          const active = selected === variant;
          return (
            <button
              key={variant}
              type="button"
              onClick={() => onVariant(active ? undefined : variant)}
              aria-pressed={active}
              title={humanVariant(variant)}
              className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold transition-all text-center truncate cursor-pointer flex items-center justify-center ${
                active
                  ? 'border border-[#E50914] bg-[#E50914] text-white shadow-md'
                  : 'border border-white/5 bg-black/40 hover:bg-white/5 text-slate-300 hover:text-white'
              }`}
            >
              {humanVariant(variant)}
            </button>
          );
        })}
      </div>

      {/* Show more/less toggle button if many variants */}
      {hasMany && (
        <button
          type="button"
          onClick={() => setExpanded(!expanded)}
          className="w-full min-h-[36px] pt-1 text-center text-[11px] font-bold text-slate-400 hover:text-slate-200 transition-colors flex items-center justify-center gap-1 cursor-pointer"
        >
          <span>{expanded ? t('customizer.show_less') : t('customizer.more_styles').replace('{count}', String(component.variants.length - LIMIT))}</span>
          <svg className={`w-3 h-3 transition-transform ${expanded ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" /></svg>
        </button>
      )}
    </div>
  );
};

interface ColorControlProps {
  name: string;
  label: string;
  icon: string;
  palette: string[];
  value: unknown;
  onChange: (value: string | undefined) => void;
}

const ColorControl: React.FC<ColorControlProps> = ({
  label,
  icon,
  palette,
  value,
  onChange,
}) => {
  const { t } = useTranslation();
  const raw = Array.isArray(value) ? value[0] : (typeof value === 'string' ? value : undefined);
  const selected = raw ? (raw.startsWith('#') ? raw.toLowerCase() : `#${raw.toLowerCase()}`) : undefined;

  return (
    <div className="bg-[#18181B]/70 border border-[#27272A] hover:border-slate-700/80 rounded-2xl p-3.5 sm:p-4 transition-all duration-200 space-y-3.5 shadow-sm">
      {/* Color Card Header */}
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold uppercase tracking-wider text-slate-200 flex items-center gap-2">
          <span>{icon}</span> {label}
        </span>
        <div className="flex items-center gap-2">
          {selected ? (
            <div className="flex items-center gap-2">
              <span className="flex items-center gap-1.5 text-[10px] text-slate-300 font-mono bg-white/5 px-2 py-0.5 rounded-md border border-white/10">
                <span className="w-2.5 h-2.5 rounded-full border border-white/20" style={{ backgroundColor: selected }} />
                {selected.toUpperCase()}
              </span>
              <button
                type="button"
                onClick={() => onChange(undefined)}
                className="text-[10px] font-bold text-slate-400 hover:text-red-400 uppercase tracking-wider transition-colors cursor-pointer min-h-[30px] px-1 flex items-center"
              >
                {t('customizer.reset_option')}
              </button>
            </div>
          ) : (
            <span className="text-[10px] text-slate-500 font-semibold bg-white/5 px-2 py-0.5 rounded-md">{t('customizer.default_natural')}</span>
          )}
        </div>
      </div>

      {/* Swatches Grid */}
      <div className="flex flex-wrap gap-2.5 p-3 bg-black/40 border border-white/5 rounded-xl items-center">
        {/* Default Color Option */}
        <button
          type="button"
          onClick={() => onChange(undefined)}
          aria-label={`${label} Default`}
          aria-pressed={!selected}
          title="Default Style Color"
          className={`min-h-[40px] px-3 py-1.5 rounded-xl text-[11px] font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
            !selected
              ? 'border border-[#E50914] bg-[#E50914] text-white shadow-md'
              : 'border border-white/5 bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white'
          }`}
        >
          <span className="w-2.5 h-2.5 rounded-full bg-gradient-to-tr from-slate-600 to-slate-400" />
          {t('customizer.default')}
        </button>

        {palette.map((color) => {
          const colorHex = color.startsWith('#') ? color.toLowerCase() : `#${color.toLowerCase()}`;
          const active = selected === colorHex;
          return (
            <button
              key={color}
              type="button"
              onClick={() => onChange(colorHex)}
              aria-label={`${label} ${color}`}
              aria-pressed={active}
              title={colorHex.toUpperCase()}
              style={{ backgroundColor: colorHex }}
              className={`w-8 h-8 sm:w-9 sm:h-9 rounded-full transition-all hover:scale-110 active:scale-95 cursor-pointer relative shadow-sm shrink-0 ${
                active
                  ? 'border-2 border-white ring-2 ring-[#E50914] scale-105 shadow-lg z-10'
                  : 'border border-white/15 hover:border-white/50 opacity-90 hover:opacity-100'
              }`}
            >
              {active && (
                <span className="absolute inset-0 flex items-center justify-center text-white drop-shadow-md text-[10px] font-bold">
                  ✓
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};

export default ProfileCustomizationScreen;
