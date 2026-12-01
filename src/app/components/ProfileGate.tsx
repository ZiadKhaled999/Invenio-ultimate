import React, { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Plus, Trash2, X, Lock, AlertTriangle } from 'lucide-react';
import {
  MAX_PROFILES,
  MIN_PROFILES,
  getProfiles,
  nextProfileId,
  saveProfiles,
  subscribeToProfiles,
  saveProfileRemote,
  deleteProfileRemote,
  purgeProfileLocalData,
  type Profile,
} from '../lib/profiles.js';
import { ProfileCustomizationScreen } from './ProfileCustomizationScreen.js';
import { ProfilePinScreen } from './ProfilePinScreen.js';
import { useTranslation } from '../i18n/index.js';
import { hasPin, verifyPin } from '../lib/pin.js';

/**
 * Full-screen black profile gate.
 *
 * Opened from the navbar avatar and used as the first gate after sign-in.
 * Every card is a separate account surface: its own watchlist and
 * settings. Profiles match only what the user configured during onboarding
 * or added manually.
 */

const EditPenIcon: React.FC<{ className?: string }> = ({ className = 'w-6 h-6 sm:w-7 sm:h-7 text-white' }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    width="48px"
    height="48px"
    fill="currentColor"
    className={className}
  >
    <path
      d="M20,4c-1.3-1.3-3.5-1.3-4.8,0l-11,11c-0.3,0.3-0.5,0.7-0.6,1.1L3,19.7c-0.1,0.8,0.5,1.4,1.3,1.3l3.5-0.6 c0.4-0.1,0.8-0.3,1.1-0.6L20,8.8C21.3,7.4,21.3,5.3,20,4z"
      opacity=".35"
    />
    <polygon points="13.1,6.1 17.8,10.9 19.9,8.9 15,4.2" />
    <path d="M3.4,17.5L3,19.7c-0.1,0.8,0.5,1.4,1.3,1.3l2.2-0.4L3.4,17.5z" />
  </svg>
);

interface ProfileGateProps {
  activeProfile: Profile | null;
  onSelectProfile: (profile: Profile) => void;
  onClose?: () => void;
  /** When false the gate is the entry point and must not be dismissible. */
  dismissible?: boolean;
  footer?: React.ReactNode;
  /**
   * Set when the account snapshot could not be loaded. Profile creation is
   * blocked so a failed hydration can never overwrite the cloud household.
   */
  syncError?: string | null;
  onRetrySync?: () => void;
}

const AVATARS = ['/oti.png', '/oti2.png', '/oti3.png', '/oti4.png'];

export const ProfileGate: React.FC<ProfileGateProps> = ({
  activeProfile,
  onSelectProfile,
  onClose,
  dismissible = false,
  footer,
  syncError,
  onRetrySync,
}) => {
  const { t } = useTranslation();
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [isManageMode, setIsManageMode] = useState(false);
  const [customizingProfile, setCustomizingProfile] = useState<Profile | null>(null);
  const [pinProfile, setPinProfile] = useState<Profile | null>(null);
  const [pinPurpose, setPinPurpose] = useState<'select' | 'edit' | 'delete'>('select');
  const [pendingDeleteProfile, setPendingDeleteProfile] = useState<Profile | null>(null);
  const [pinAttempts, setPinAttempts] = useState<Record<string, number>>({});
  const [pinLockouts, setPinLockouts] = useState<Record<string, number>>({});
  const [pinError, setPinError] = useState<string | null>(null);

  useEffect(() => {
    setProfiles(getProfiles());
    return subscribeToProfiles(() => {
      setProfiles(getProfiles());
    });
  }, []);

  useEffect(() => {
    if (!dismissible || isManageMode || customizingProfile || pinProfile || pendingDeleteProfile) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dismissible, isManageMode, customizingProfile, pinProfile, pendingDeleteProfile, onClose]);

  useEffect(() => {
    if (!pendingDeleteProfile) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPendingDeleteProfile(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pendingDeleteProfile]);

  const commit = (next: Profile[]) => setProfiles(saveProfiles(next));

  const handleCardClick = (profile: Profile) => {
    if (isManageMode) {
      if (hasPin(profile)) {
        setPinPurpose('edit');
        setPinProfile(profile);
        return;
      }
      setCustomizingProfile(profile);
      return;
    }
    if (hasPin(profile)) {
      setPinPurpose('select');
      setPinProfile(profile);
      return;
    }
    onSelectProfile(profile);
    onClose?.();
  };

  const handleDeleteClick = (profile: Profile, e: React.MouseEvent) => {
    e.stopPropagation();
    if (profiles.length <= MIN_PROFILES) return;
    if (hasPin(profile)) {
      setPinPurpose('delete');
      setPinProfile(profile);
      return;
    }
    setPendingDeleteProfile(profile);
  };

  const handleConfirmDelete = () => {
    if (!pendingDeleteProfile) return;
    const id = pendingDeleteProfile.id;
    setPendingDeleteProfile(null);
    const current = getProfiles();
    const next = current.filter((p) => p.id !== id);
    commit(next);
    void deleteProfileRemote(id);
    purgeProfileLocalData(id);
    if (activeProfile?.id === id && next.length > 0) {
      onSelectProfile(next[0]);
    }
  };

  const handlePinVerify = async (pin: string) => {
    const profile = pinProfile;
    if (!profile) return;
    // Re-read from storage so a stale card can't bypass a changed PIN.
    const freshProfile = getProfiles().find((p) => p.id === profile.id) ?? profile;
    let freshPinHash = freshProfile.pinHash;
    let freshPin = freshProfile.pin;
    const lockedUntil = pinLockouts[profile.id] ?? 0;
    if (Date.now() < lockedUntil) {
      setPinError(`Locked. Try again in ${Math.ceil((lockedUntil - Date.now()) / 1000)}s.`);
      return;
    }
    const pinOk = freshPinHash
      ? await verifyPin(pin, { pinHash: freshPinHash })
      : freshPin === pin;
    if (pinOk) {
      setPinAttempts((prev) => ({ ...prev, [profile.id]: 0 }));
      setPinError(null);
      setPinProfile(null);
      if (pinPurpose === 'delete') {
        setPendingDeleteProfile(profile);
      } else if (pinPurpose === 'edit') {
        setCustomizingProfile(profile);
      } else {
        onSelectProfile(profile);
        onClose?.();
      }
    } else {
      const next = (pinAttempts[profile.id] ?? 0) + 1;
      setPinAttempts((prev) => ({ ...prev, [profile.id]: next }));
      if (next >= 5) {
        setPinLockouts((prev) => ({ ...prev, [profile.id]: Date.now() + 30_000 }));
        setPinError('Too many attempts. Locked for 30s.');
      } else {
        setPinError('Incorrect PIN.');
      }
    }
  };

  const handlePinBack = () => {
    setPinProfile(null);
    setPinError(null);
    setPinPurpose('select');
  };

  const handleAdd = () => {
    if (syncError) return;
    const current = getProfiles();
    if (current.length >= MAX_PROFILES) return;
    const profile: Profile = {
      id: nextProfileId(current),
      name: `User ${current.length + 1}`,
      avatar: AVATARS[current.length % AVATARS.length],
    };
    setProfiles(saveProfiles([...current, profile]));
    void saveProfileRemote(profile);
    setIsManageMode(true);
    // Drop straight into the editor so the new profile gets a mascot and PIN.
    setCustomizingProfile(profile);
  };

  const exitManage = () => {
    setIsManageMode(false);
  };

  const handleCustomizationSave = (updatedProfile: Profile) => {
    const current = getProfiles();
    const exists = current.some((p) => p.id === updatedProfile.id);
    commit(
      exists
        ? current.map((p) => (p.id === updatedProfile.id ? updatedProfile : p))
        : [...current, updatedProfile]
    );
    void saveProfileRemote(updatedProfile);
    setCustomizingProfile(null);
  };

  const slots = useMemo(() => profiles, [profiles]);

  if (customizingProfile) {
    return (
      <ProfileCustomizationScreen
        profile={customizingProfile}
        onBack={() => setCustomizingProfile(null)}
        onSave={handleCustomizationSave}
      />
    );
  }

  if (pinProfile) {
    return (
      <>
        <ProfilePinScreen
          profile={pinProfile}
          onVerify={handlePinVerify}
          onBack={handlePinBack}
        />
        {pinError && (
          <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[131] px-4 py-2 rounded-xl bg-red-600/90 text-white text-xs font-semibold shadow-lg">
            {pinError}
          </div>
        )}
      </>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.22 }}
      className="fixed inset-0 z-[120] bg-black overflow-y-auto font-['Plus_Jakarta_Sans',sans-serif] select-none"
      data-testid="profile-gate"
    >
      <div className="min-h-full w-full flex flex-col items-center justify-center px-4 sm:px-6 py-10 sm:py-16 relative">
        {/* Close control — only when the gate is an overlay */}
        {dismissible && onClose && (
          <button
            onClick={() => {
              exitManage();
              onClose();
            }}
            aria-label="Close profile switcher"
            className="absolute top-4 right-4 sm:top-7 sm:right-8 w-11 h-11 rounded-full flex items-center justify-center text-white/70 hover:text-white bg-white/10 sm:bg-transparent hover:bg-white/20 transition-all active:scale-90 cursor-pointer z-30"
          >
            <X className="w-5 h-5" />
          </button>
        )}

        <h1 className="text-white text-2xl xs:text-3xl sm:text-5xl font-black tracking-tight text-center">
          {isManageMode ? t('profiles.manage_profiles') : t('profiles.whos_watching')}
        </h1>

        {isManageMode && (
          <p className="mt-2 sm:mt-3 text-white/50 text-xs sm:text-sm text-center max-w-md px-4">
            {t('profiles.manage_subtitle')}
          </p>
        )}

        {syncError && (
          <div
            role="alert"
            className="mt-6 sm:mt-8 w-full max-w-md rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-center"
          >
            <p className="text-sm font-semibold text-red-100">{syncError}</p>
            <p className="mt-1 text-xs text-red-200/70">
              Your profiles are safe in the cloud. We stop here instead of creating a new
              profile that could overwrite them.
            </p>
            {onRetrySync && (
              <button
                onClick={onRetrySync}
                className="mt-3 min-h-[40px] px-5 py-2 text-xs font-bold uppercase tracking-wider rounded-full bg-white text-black hover:bg-white/90 active:scale-95 transition-all cursor-pointer"
              >
                Try again
              </button>
            )}
          </div>
        )}

        {/* Profile row */}
        <div className="mt-8 sm:mt-12 flex flex-wrap items-start justify-center gap-x-4 sm:gap-x-8 gap-y-6 sm:gap-y-8 max-w-5xl w-full px-2">
          {slots.map((profile, profileIndex) => {
            const isActive = !isManageMode && activeProfile?.id === profile.id;

            return (
              <motion.button
                key={profile.id}
                layout
                initial={{ opacity: 0, y: 18, scale: 0.92 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.15 } }}
                transition={{
                  duration: 0.35,
                  delay: profileIndex * 0.05,
                  ease: [0.16, 1, 0.3, 1],
                  layout: { type: 'spring', stiffness: 400, damping: 28 },
                }}
                onClick={() => handleCardClick(profile)}
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.94 }}
                className="group flex flex-col items-center w-[84px] xs:w-[96px] sm:w-[124px] md:w-[136px] cursor-pointer text-center bg-transparent border-0 p-0 focus-visible:outline-none"
                aria-label={isManageMode ? `Edit ${profile.name}` : `Watch as ${profile.name}`}
              >
                {/* Circular Avatar */}
                <div
                  className={`relative w-[76px] h-[76px] xs:w-[86px] xs:h-[86px] sm:w-[110px] sm:h-[110px] rounded-full overflow-hidden bg-[#1c1c1e] transition-all duration-200 shadow-md ${
                    isActive
                      ? 'ring-[3px] sm:ring-4 ring-[#E50914] ring-offset-2 ring-offset-black'
                      : isManageMode
                      ? 'ring-transparent'
                      : 'ring-transparent group-hover:ring-[3px] group-hover:ring-white group-hover:ring-offset-2 group-hover:ring-offset-black'
                  }`}
                >
                  <img
                    src={profile.avatar}
                    alt={profile.name}
                    draggable={false}
                    className="w-full h-full object-cover rounded-full"
                    referrerPolicy="no-referrer"
                  />

                  {/* Manage overlay with Edit and Delete SVGs side by side */}
                  {isManageMode && (
                    <div className="absolute inset-0 rounded-full bg-black/65 flex items-center justify-center gap-2 sm:gap-2.5 backdrop-blur-[2px]">
                      {/* Edit SVG */}
                      <span
                        className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-white/10 hover:bg-white/25 active:scale-90 flex items-center justify-center text-white transition-all cursor-pointer shadow-sm"
                        title={t('profiles.edit', { name: profile.name })}
                        aria-label={t('profiles.edit', { name: profile.name })}
                      >
                        <EditPenIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-white drop-shadow" />
                      </span>

                      {/* Delete SVG next to Edit SVG */}
                      {profiles.length > MIN_PROFILES && (
                        <span
                          onClick={(e) => handleDeleteClick(profile, e)}
                          role="button"
                          tabIndex={0}
                          aria-label={t('profiles.delete', { name: profile.name })}
                          title={t('profiles.delete', { name: profile.name })}
                          className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-white/10 hover:bg-[#E50914] active:scale-90 flex items-center justify-center text-white transition-all cursor-pointer shadow-sm"
                        >
                          <Trash2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-white drop-shadow" />
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* Kids indicator pill (positioned cleanly under circular avatar) */}
                {profile.isKids && (
                  <span className="-mt-2 z-10 inline-block px-2.5 py-0.5 rounded-full bg-[#E50914] text-white text-[8px] sm:text-[9px] font-black uppercase tracking-wider shadow-md border border-black/50">
                    {t('profiles.kids_badge')}
                  </span>
                )}

                {/* Name */}
                <span
                  className={`mt-2 sm:mt-3 block w-full truncate text-xs sm:text-base font-semibold transition-colors ${
                    isActive ? 'text-white' : 'text-white/70 group-hover:text-white'
                  }`}
                >
                  {profile.name}
                </span>

                {/* Locked profile SVG below them */}
                {hasPin(profile) && (
                  <div
                    className="mt-1 sm:mt-1.5 flex items-center justify-center text-white/50 group-hover:text-white/90 transition-colors"
                    title={t('profiles.pin_protected')}
                    aria-label={t('profiles.locked')}
                  >
                    <Lock className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[2.2]" />
                  </div>
                )}
              </motion.button>
            );
          })}

          {/* Add profile */}
          <AnimatePresence>
            {!isManageMode && !syncError && profiles.length < MAX_PROFILES && (
              <motion.button
                key="add"
                layout
                initial={{ opacity: 0, y: 18, scale: 0.92 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.15 } }}
                transition={{
                  duration: 0.35,
                  delay: slots.length * 0.05,
                  ease: [0.16, 1, 0.3, 1],
                  layout: { type: 'spring', stiffness: 400, damping: 28 },
                }}
                onClick={handleAdd}
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.94 }}
                className="group flex flex-col items-center w-[84px] xs:w-[96px] sm:w-[124px] md:w-[136px] cursor-pointer text-center bg-transparent border-0 p-0 focus-visible:outline-none"
                aria-label={t('profiles.add_profile')}
              >
                <div className="w-[76px] h-[76px] xs:w-[86px] xs:h-[86px] sm:w-[110px] sm:h-[110px] rounded-full bg-white/5 border-2 border-dashed border-white/20 flex items-center justify-center transition-all duration-200 group-hover:bg-white/15 group-hover:border-white/50">
                  <Plus className="w-7 h-7 sm:w-9 sm:h-9 text-white/70 group-hover:text-white transition-colors" strokeWidth={2.5} />
                </div>
                <span className="mt-2.5 sm:mt-3 text-xs sm:text-base font-semibold text-white/70 group-hover:text-white transition-colors">
                  {t('profiles.add_profile')}
                </span>
              </motion.button>
            )}
          </AnimatePresence>
        </div>

        {/* Footer actions */}
        <div className="mt-8 sm:mt-12 flex flex-wrap items-center justify-center gap-3 sm:gap-4 px-4">
          <button
            onClick={() => (isManageMode ? exitManage() : setIsManageMode(true))}
            className="min-h-[44px] px-5 sm:px-6 py-2.5 text-xs sm:text-sm font-semibold uppercase tracking-wider text-white/80 hover:text-white border border-white/30 hover:border-white rounded-full transition-all cursor-pointer bg-transparent active:scale-95"
          >
            {isManageMode ? t('profiles.done') : t('profiles.manage_profiles')}
          </button>
          {footer}
        </div>
      </div>

      {/* Delete Confirmation: PC Modal Popup / Mobile Bottom Sheet */}
      <AnimatePresence>
        {pendingDeleteProfile && (
          <div
            className="fixed inset-0 z-[150] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setPendingDeleteProfile(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-md bg-black/25 backdrop-blur-sm border border-white/5 rounded-2xl p-5 sm:p-6 shadow-xl flex flex-col gap-4 text-left overflow-hidden select-none max-h-[90vh] overflow-y-auto"
              role="dialog"
              aria-modal="true"
              aria-labelledby="delete-profile-title"
            >
              {/* Warning Header — matches the duplicate-account alert */}
              <div className="flex items-start gap-4">
                <div className="w-14 h-14 rounded-2xl bg-red-500/15 border border-red-500/30 flex items-center justify-center text-[#E50914] shadow-[0_0_20px_rgba(229,9,20,0.25)] shrink-0">
                  <AlertTriangle className="w-7 h-7" />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <span className="text-[10px] font-bold uppercase tracking-widest text-zinc-500 block">Alert</span>
                  <h2 id="delete-profile-title" className="text-lg font-bold font-['Plus_Jakarta_Sans',sans-serif] text-zinc-100 tracking-tight">
                    {t('profiles.delete_title')}
                  </h2>
                </div>
              </div>
              <p className="text-sm text-zinc-200 leading-relaxed">
                {t('profiles.delete_confirm', { name: pendingDeleteProfile.name })}
              </p>

              {/* Profile preview pill */}
              <div className="mt-5 p-3.5 rounded-2xl bg-white/[0.04] border border-white/10 backdrop-blur-md flex items-center gap-3.5 shadow-inner">
                <img
                  src={pendingDeleteProfile.avatar}
                  alt={pendingDeleteProfile.name}
                  className="w-10 h-10 rounded-full object-cover border border-white/20"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-white truncate">{pendingDeleteProfile.name}</p>
                  <p className="text-xs text-zinc-400">
                    {pendingDeleteProfile.isKids ? t('profiles.kids_profile') : t('profiles.standard_badge')}
                    {hasPin(pendingDeleteProfile) ? ` • ${t('profiles.pin_protected')}` : ''}
                  </p>
                </div>
              </div>

              {/* Action buttons: Stacked full-width on mobile, side-by-side on desktop */}
              <div className="mt-6 flex flex-col-reverse sm:flex-row items-stretch sm:items-center sm:justify-end gap-2.5 sm:gap-3">
                <button
                  type="button"
                  onClick={() => setPendingDeleteProfile(null)}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-zinc-200 hover:text-white bg-white/5 hover:bg-white/10 border border-white/10 backdrop-blur-md transition-all cursor-pointer active:scale-95 text-center"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDelete}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold uppercase tracking-wider text-white bg-[#E50914] hover:bg-[#C11119] border border-[#E50914] transition-all shadow-[0_4px_20px_rgba(229,9,20,0.35)] cursor-pointer active:scale-95 flex items-center justify-center gap-2 text-center"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>{t('profiles.delete_cta')}</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </motion.div>
  );
};

export default ProfileGate;