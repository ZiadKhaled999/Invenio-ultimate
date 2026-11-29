import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { X, Lock } from 'lucide-react';
import { getProfiles, type Profile } from '../lib/profiles.js';
import { useTranslation } from '../i18n/index.js';
import { hashPin } from '../lib/pin.js';

const MAX_PIN_ATTEMPTS = 5;
const PIN_LOCKOUT_MS = 30_000;

interface ProfilePinScreenProps {
  profile: Profile;
  onVerify: (pin: string) => void;
  onBack: () => void;
}

export const ProfilePinScreen: React.FC<ProfilePinScreenProps> = ({
  profile,
  onVerify,
  onBack,
}) => {
  const { t } = useTranslation();
  const [pin, setPin] = useState('');
  const [error, setError] = useState(false);
  const [errorText, setErrorText] = useState(() => t('pin.incorrect'));
  const [inputs, setInputs] = useState<string[]>(['', '', '', '']);
  const [attempts, setAttempts] = useState(0);
  const [lockoutUntil, setLockoutUntil] = useState<number | null>(null);
  const [, forceTick] = useState(0);
  const inputRefs = useRef<Array<HTMLInputElement | null>>([null, null, null, null]);

  useEffect(() => {
    inputRefs.current[0]?.focus();
  }, []);

  const isLocked = lockoutUntil !== null && Date.now() < lockoutUntil;
  const lockoutSecs = lockoutUntil ? Math.max(0, Math.ceil((lockoutUntil - Date.now()) / 1000)) : 0;

  // Re-render once per second while locked so the countdown stays fresh.
  useEffect(() => {
    if (lockoutUntil === null) return;
    if (Date.now() >= lockoutUntil) {
      setLockoutUntil(null);
      setAttempts(0);
      return;
    }
    const t = setTimeout(() => forceTick((v) => v + 1), 1000);
    return () => clearTimeout(t);
  }, [lockoutUntil, lockoutSecs]);

  /** Re-read the profile from storage so a changed PIN can't be bypassed with stale props. */
  const getFreshProfile = () => {
    try {
      return getProfiles().find((p) => p.id === profile.id) ?? profile;
    } catch {
      return profile;
    }
  };

  const failAttempt = () => {
    const next = attempts + 1;
    setAttempts(next);
    if (next >= MAX_PIN_ATTEMPTS) {
      setLockoutUntil(Date.now() + PIN_LOCKOUT_MS);
      setErrorText(t('pin.too_many_attempts'));
    } else {
      setErrorText(
        next >= 3
          ? `${t('pin.incorrect')} (${t('pin.attempts_left_plural', { count: MAX_PIN_ATTEMPTS - next })})`
          : t('pin.incorrect')
      );
    }
    setError(true);
    setTimeout(() => {
      setError(false);
      setInputs(['', '', '', '']);
      setPin('');
      inputRefs.current[0]?.focus();
    }, 700);
  };

  const verifyPin = async (candidate: string) => {
    if (lockoutUntil !== null && Date.now() < lockoutUntil) return;
    setPin(candidate);
    const fresh = getFreshProfile();
    let ok = false;
    if (fresh.pinHash) {
      ok = (await hashPin(candidate)) === fresh.pinHash;
    } else {
      ok = fresh.pin === candidate;
    }
    if (ok) {
      setAttempts(0);
      onVerify(candidate);
    } else {
      failAttempt();
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent) => {
    if (e.key === 'Backspace' && !inputs[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowLeft' && index > 0) {
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < 3) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleChange = (index: number, value: string) => {
    if (isLocked) return;
    if (!/^\d*$/.test(value) || value.length > 1) return;
    const newInputs = [...inputs];
    newInputs[index] = value;
    setInputs(newInputs);
    if (value && index < 3) {
      inputRefs.current[index + 1]?.focus();
    }
    if (newInputs.every((v) => v)) {
      verifyPin(newInputs.join(''));
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    e.preventDefault();
    if (isLocked) return;
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 4);
    if (pasted.length === 4) {
      setInputs(pasted.split(''));
      verifyPin(pasted);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.22 }}
      className="fixed inset-0 z-[130] bg-black flex flex-col items-center justify-center overflow-y-auto px-5 py-10 sm:py-16 font-['Plus_Jakarta_Sans',sans-serif] select-none"
      data-testid="profile-pin-screen"
    >
      <button
        onClick={onBack}
        aria-label={t('pin.back')}
        className="absolute top-4 right-4 sm:top-7 sm:right-8 w-11 h-11 rounded-full flex items-center justify-center text-white/60 hover:text-white hover:bg-white/10 transition-all active:scale-90 cursor-pointer"
      >
        <X className="w-5 h-5" />
      </button>

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1, duration: 0.3 }}
        className="text-center max-w-sm w-full"
      >
        <div className="w-20 h-20 mx-auto mb-6 rounded-2xl bg-[#1c1c1e] flex items-center justify-center shadow-lg">
          <img
            src={profile.avatar}
            alt={profile.name}
            className="w-16 h-16 rounded-xl object-cover"
            referrerPolicy="no-referrer"
          />
        </div>

        <Lock className="w-10 h-10 sm:w-12 sm:h-12 mx-auto text-[#E50914] mb-3 sm:mb-4" strokeWidth={2} />

        <h1 className="text-white text-xl sm:text-3xl font-black tracking-tight px-2">
          {t('pin.enter_for', { name: profile.name })}
        </h1>

        <p className="mt-2 text-white/50 text-xs sm:text-sm px-4">
          {t('pin.subtitle')}
        </p>

        {/* PIN Input */}
        <div
          className={`mt-6 sm:mt-8 flex items-center justify-center gap-2 xs:gap-3 ${error ? 'animate-shake' : ''}`}
          role="group"
          aria-label="PIN entry"
        >
          {inputs.map((value, index) => (
            <input
              key={index}
              ref={(el) => { inputRefs.current[index] = el; }}
              type="password"
              value={value}
              onChange={(e) => handleChange(index, e.target.value)}
              onKeyDown={(e) => handleKeyDown(index, e)}
              onPaste={handlePaste}
              maxLength={1}
              inputMode="numeric"
              pattern="[0-9]*"
              autoComplete="one-time-code"
              className={`w-12 h-12 xs:w-14 xs:h-14 sm:w-16 sm:h-16 rounded-xl bg-white/10 border-2 text-center text-xl sm:text-3xl font-bold text-white transition-all ${
                error
                  ? 'border-red-500 bg-red-500/20 animate-shake'
                  : value
                  ? 'border-[#E50914] bg-[#E50914]/20'
                  : 'border-white/20 hover:border-white/40 focus:border-[#E50914]'
              }`}
              aria-label={`PIN digit ${index + 1}`}
              disabled={isLocked}
            />
          ))}
        </div>

        {isLocked ? (
          <p className="mt-4 text-red-400 text-sm">{t('pin.locked_msg', { seconds: lockoutSecs })}</p>
        ) : error ? (
          <p className="mt-4 text-red-400 text-sm animate-pulse">{errorText}</p>
        ) : attempts > 0 ? (
          <p className="mt-4 text-white/40 text-xs">
            {MAX_PIN_ATTEMPTS - attempts === 1
              ? t('pin.attempts_left', { count: 1 })
              : t('pin.attempts_left_plural', { count: MAX_PIN_ATTEMPTS - attempts })}
          </p>
        ) : null}

        <p className="mt-6 text-white/40 text-xs">
          {t('pin.forgot_pin')}
        </p>
      </motion.div>

      <style>{`
        @keyframes shake {
          0%, 100% { transform: translateX(0); }
          25% { transform: translateX(-8px); }
          75% { transform: translateX(8px); }
        }
        .animate-shake { animation: shake 0.4s ease-in-out; }
      `}</style>
    </motion.div>
  );
};

export default ProfilePinScreen;