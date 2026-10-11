import React, { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Plus, Trash2, X, LogOut, Lock, AlertTriangle } from 'lucide-react';
import { useClerk } from '@clerk/react';
import {
  MAX_PROFILES,
  MIN_PROFILES,
  getProfiles,
  nextProfileId,
  saveProfiles,
  type Profile,
} from '../lib/profiles.js';
import { ProfileCustomizationScreen } from './ProfileCustomizationScreen.js';
import { ProfilePinScreen } from './ProfilePinScreen.js';

/**
 * Full-screen black profile gate.
 *
 * Opened from the navbar avatar and used as the first gate after sign-in.
 * Every card is a separate account surface: its own watchlist, likes and
 * settings. The household always keeps exactly one kids profile
 * (5 normal + 1 kids).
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
}

const AVATARS = ['/oti.png', '/oti2.png', '/oti3.png', '/oti4.png'];

export const ProfileGate: React.FC<ProfileGateProps> = ({
  activeProfile,
  onSelectProfile,
  onClose,
  dismissible = false,
  footer,
}) => {
  const { signOut } = useClerk();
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
      if (profile.pin) {
        setPinPurpose('edit');
        setPinProfile(profile);
        return;
      }
      setCustomizingProfile(profile);
      return;
    }
    if (profile.pin) {
      setPinPurpose('select');
      setPinProfile(profile);
      return;
    }
    onSelectProfile(profile);
    onClose?.();
  };

  const handleDeleteClick = (profile: Profile, e: React.MouseEvent) => {
    e.stopPropagation();
    if (profiles.length <= MIN_PROFILES || profile.isKids) return;
    if (profile.pin) {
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
    const next = profiles.filter((p) => p.id !== id);
    commit(next);
    if (activeProfile?.id === id && next.length > 0) {
      onSelectProfile(next[0]);
    }
  };

  const handlePinVerify = (pin: string) => {
    const profile = pinProfile;
    if (!profile) return;
    // Re-read from storage so a stale card can't bypass a changed PIN.
    let freshPin: string | undefined;
    try {
      freshPin = getProfiles().find((p) => p.id === profile.id)?.pin ?? profile.pin;
    } catch {
      freshPin = profile.pin;
    }
    const lockedUntil = pinLockouts[profile.id] ?? 0;
    if (Date.now() < lockedUntil) {
      setPinError(`Locked. Try again in ${Math.ceil((lockedUntil - Date.now()) / 1000)}s.`);
      return;
    }
    if (freshPin !== undefined && freshPin === pin) {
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
    if (profiles.length >= MAX_PROFILES) return;
    const profile: Profile = {
      id: nextProfileId(profiles),
      name: `User ${profiles.length + 1}`,
      avatar: AVATARS[profiles.length % AVATARS.length],
    };
    setProfiles(saveProfiles([...profiles, profile]));
    setIsManageMode(true);
    // Drop straight into the editor so the new profile gets a mascot and PIN.
    setCustomizingProfile(profile);
  };

  const exitManage = () => {
    setIsManageMode(false);
  };

  const handleCustomizationSave = (updatedProfile: Profile) => {
    commit(profiles.map((p) => (p.id === updatedProfile.id ? updatedProfile : p)));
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
          {isManageMode ? 'Manage Profiles' : "Who's watching?"}
        </h1>

        {isManageMode && (
          <p className="mt-2 sm:mt-3 text-white/50 text-xs sm:text-sm text-center max-w-md px-4">
            Each profile keeps its own watchlist, likes and settings. Exactly one kids profile — 5 normal + 1 kids.
          </p>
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
                        title={`Edit ${profile.name}`}
                        aria-label={`Edit ${profile.name}`}
                      >
                        <EditPenIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-white drop-shadow" />
                      </span>

                      {/* Delete SVG next to Edit SVG */}
                      {profiles.length > MIN_PROFILES && !profile.isKids && (
                        <span
                          onClick={(e) => handleDeleteClick(profile, e)}
                          role="button"
                          tabIndex={0}
                          aria-label={`Delete ${profile.name}`}
                          title={`Delete ${profile.name}`}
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
                    Kids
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
                {profile.pin && (
                  <div
                    className="mt-1 sm:mt-1.5 flex items-center justify-center text-white/50 group-hover:text-white/90 transition-colors"
                    title="PIN protected"
                    aria-label="Locked Profile"
                  >
                    <Lock className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[2.2]" />
                  </div>
                )}
              </motion.button>
            );
          })}

          {/* Add profile */}
          <AnimatePresence>
            {!isManageMode && profiles.length < MAX_PROFILES && (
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
                aria-label="Add profile"
              >
                <div className="w-[76px] h-[76px] xs:w-[86px] xs:h-[86px] sm:w-[110px] sm:h-[110px] rounded-full bg-white/5 border-2 border-dashed border-white/20 flex items-center justify-center transition-all duration-200 group-hover:bg-white/15 group-hover:border-white/50">
                  <Plus className="w-7 h-7 sm:w-9 sm:h-9 text-white/70 group-hover:text-white transition-colors" strokeWidth={2.5} />
                </div>
                <span className="mt-2.5 sm:mt-3 text-xs sm:text-base font-semibold text-white/70 group-hover:text-white transition-colors">
                  Add Profile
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
            {isManageMode ? 'Done' : 'Manage Profiles'}
          </button>
          <button
            onClick={() => {
              try {
                signOut({ redirectUrl: '/' });
              } catch {
                window.location.reload();
              }
            }}
            className="min-h-[44px] flex items-center gap-2 px-5 sm:px-6 py-2.5 text-xs sm:text-sm font-semibold uppercase tracking-wider text-red-400 hover:text-red-300 border border-red-500/40 hover:border-red-500 rounded-full transition-all cursor-pointer bg-transparent active:scale-95"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
          {footer}
        </div>
      </div>

      {/* Delete Confirmation: PC Modal Popup / Mobile Bottom Sheet */}
      <AnimatePresence>
        {pendingDeleteProfile && (
          <div
            className="fixed inset-0 z-[150] bg-black/80 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => setPendingDeleteProfile(null)}
          >
            <motion.div
              initial={{ opacity: 0, y: 32, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 32, scale: 0.95 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-md rounded-t-[32px] sm:rounded-3xl bg-[#161618]/80 sm:bg-[#161618]/75 backdrop-blur-2xl border-t sm:border border-white/15 p-6 pb-9 sm:p-7 shadow-[0_25px_60px_rgba(0,0,0,0.95),inset_0_1px_0_0_rgba(255,255,255,0.12)] relative select-none max-h-[90vh] overflow-y-auto"
              role="dialog"
              aria-modal="true"
              aria-labelledby="delete-profile-title"
            >
              {/* Mobile drag handle */}
              <div className="w-12 h-1.5 bg-white/25 rounded-full mx-auto mb-5 sm:hidden backdrop-blur-md" />

              {/* Warning Header */}
              <div className="flex items-start gap-4">
                <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-red-500/15 border border-red-500/30 flex items-center justify-center text-red-500 shrink-0 backdrop-blur-sm shadow-inner">
                  <AlertTriangle className="w-5 h-5 sm:w-6 sm:h-6" />
                </div>
                <div className="min-w-0 flex-1">
                  <h2 id="delete-profile-title" className="text-lg sm:text-xl font-bold text-white tracking-tight">
                    Delete Profile?
                  </h2>
                  <p className="mt-1.5 text-xs sm:text-sm text-zinc-400 leading-relaxed">
                    This will permanently delete{' '}
                    <span className="font-semibold text-white">{pendingDeleteProfile.name}</span> and all associated data,
                    including watchlist, viewing history, and ratings. This action cannot be undone.
                  </p>
                </div>
              </div>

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
                    {pendingDeleteProfile.isKids ? 'Kids Profile' : 'Standard Profile'}
                    {pendingDeleteProfile.pin ? ' • PIN Protected' : ''}
                  </p>
                </div>
              </div>

              {/* Action buttons: Stacked full-width on mobile, side-by-side on desktop */}
              <div className="mt-6 flex flex-col-reverse sm:flex-row items-stretch sm:items-center sm:justify-end gap-2.5 sm:gap-3">
                <button
                  type="button"
                  onClick={() => setPendingDeleteProfile(null)}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-zinc-300 hover:text-white bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 backdrop-blur-md transition-all cursor-pointer active:scale-95 text-center"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDelete}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold text-white bg-red-600/90 hover:bg-red-600 border border-red-500/30 backdrop-blur-md transition-all shadow-[0_4px_20px_rgba(220,38,38,0.4)] cursor-pointer active:scale-95 flex items-center justify-center gap-2 text-center"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Delete Profile</span>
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