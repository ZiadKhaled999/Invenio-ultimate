import React, { Component, useEffect, useRef, useState, type ErrorInfo, type ReactNode, useCallback, useMemo } from 'react';
import { useClerk, useUser } from '@clerk/react';
import { PosterWall } from './PosterWall.js';
import { useSignIn, useSignUp } from '@clerk/react/legacy';
import { AUTH_NOT_CONFIGURED_MESSAGE, isClerkEnabled } from '../lib/clerk.js';
import { motion, AnimatePresence } from 'motion/react';
import { AlertCircle, Eye, EyeOff, Loader2, RefreshCw, X, ArrowRight, Info, ChevronLeft, ChevronRight, Tv, Globe, Languages, Baby } from 'lucide-react';
import { TastePicker } from './TastePicker.js';
import { ContentRegionPicker } from './ContentRegionPicker.js';
import { regionOfCountry } from '../lib/countries.js';
import { fetchSearch } from '../lib/api.js';
import type { MediaItem } from '../types.js';
import {
  MAX_PROFILES,
  buildHousehold,
  getAudience,
  saveProfiles,
  setActiveProfile,
  writeOnboarding,
} from '../lib/profiles.js';
import { MobilePWAInstallCard } from './MobilePWAInstallCard.js';

/* Error Boundary to prevent any blank screen crash */
class AuthErrorBoundary extends Component<{ children: ReactNode; onReset: () => void }, { hasError: boolean; errorText: string }> {
  constructor(props: { children: ReactNode; onReset: () => void }) {
    super(props);
    this.state = { hasError: false, errorText: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, errorText: error.message || 'An unexpected error occurred.' };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('AuthScreen ErrorBoundary caught:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-full flex flex-col items-center justify-center p-6 bg-white text-center">
          <div className="w-14 h-14 rounded-2xl bg-red-100 text-[#E50914] flex items-center justify-center mb-4">
            <AlertCircle className="w-8 h-8" />
          </div>
          <h2 className="text-xl font-bold text-slate-900 mb-2">Something went wrong</h2>
          <p className="text-sm text-slate-600 max-w-md mb-6">{this.state.errorText}</p>
          <button
            type="button"
            onClick={() => {
              this.setState({ hasError: false, errorText: '' });
              this.props.onReset();
            }}
            className="px-6 py-2.5 bg-[#E50914] hover:bg-[#C11119] text-white text-xs font-bold uppercase tracking-wider rounded-xl shadow transition-all flex items-center gap-2 cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Return to Landing Screen</span>
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

/* Exact design port of Auth-Onboaring-Flow.html.
   White Plus-Jakarta theme, sticky INVENIO header, thin progress bar,
   step cards, custom dropdowns, language grid, poster picker, footer. */

type View = 'landing' | 'signup' | 'signin';

interface AuthScreenProps {
  onSuccess?: () => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ onSuccess }) => {
  const [view, setView] = useState<View>('landing');
  const [landingEmail, setLandingEmail] = useState('');

  return (
    <div className="fixed inset-0 bg-white z-[99] overflow-y-auto select-none font-['Plus_Jakarta_Sans',sans-serif] text-slate-900 antialiased">
      <style>{`
        .region-scroll::-webkit-scrollbar { width: 6px; }
        .region-scroll::-webkit-scrollbar-track { background: #F1F5F9; border-radius: 8px; }
        .region-scroll::-webkit-scrollbar-thumb { background: #CBD5E1; border-radius: 8px; }
        .region-scroll::-webkit-scrollbar-thumb:hover { background: #94A3B8; }
      `}</style>
      <AuthErrorBoundary onReset={() => setView('landing')}>
        <AnimatePresence mode="wait">
          {view === 'landing' && (
            <LandingView
              key="landing"
              initialEmail={landingEmail}
              onEmailChange={setLandingEmail}
              onGetStarted={(email) => {
                setLandingEmail(email);
                setView('signup');
              }}
              onSignIn={() => setView('signin')}
            />
          )}
          {view === 'signup' && (
            <SignupFlowView
              key="signup"
              initialEmail={landingEmail}
              onBackToLanding={() => setView('landing')}
              onSwitchToSignIn={() => setView('signin')}
              onSuccess={onSuccess}
            />
          )}
          {view === 'signin' && (
            <SignInView
              key="signin"
              onBack={() => setView('landing')}
              onSwitchToSignup={() => setView('signup')}
              onSuccess={onSuccess}
            />
          )}
        </AnimatePresence>
      </AuthErrorBoundary>
    </div>
  );
};

/* ---------------- Shared chrome (exact mock header / footer) ---------------- */

function MockHeader({ rightLabel, onRight }: { rightLabel: string; onRight: () => void }) {
  return (
    <header className="w-full border-b border-slate-200 bg-white/80 backdrop-blur-md sticky top-0 z-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        <div className="flex items-center space-x-2">
          <img src="/invenio-logo-CV1SI3oe.png" alt="Invenio" className="h-7 sm:h-8 object-contain" />
        </div>
        <div className="flex items-center space-x-4 sm:space-x-6">
          <button onClick={onRight} className="text-xs font-semibold text-slate-500 hover:text-slate-900 transition-colors cursor-pointer">
            {rightLabel}
          </button>
        </div>
      </div>
    </header>
  );
}

function GlassmorphismErrorModal({
  error,
  onClose,
  title,
  actionLabel,
  onAction,
}: {
  error: string | null;
  onClose: () => void;
  title?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  useEffect(() => {
    if (!error) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [error, onClose]);

  if (!error) return null;

  // Duplicate-account errors get a dedicated title + a direct path to Sign In.
  const heading = title ?? 'Verification Alert';
  const isDuplicate = /already|associated|exists/i.test(`${heading} ${error}`);

  return (
    <div
      className="fixed inset-0 z-[160] bg-black/70 backdrop-blur-xl flex items-center justify-center p-4 sm:p-6 animate-fadeIn select-none"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.94, y: 12 }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        className="relative w-full max-w-md bg-slate-950/80 backdrop-blur-2xl border border-white/15 rounded-3xl p-6 sm:p-7 shadow-[0_24px_70px_rgba(0,0,0,0.85),inset_0_1px_0_0_rgba(255,255,255,0.18)] flex flex-col gap-5 text-center items-center overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Ambient atmospheric glows */}
        <div className="absolute -top-24 -left-20 w-56 h-56 bg-red-600/20 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -right-20 w-56 h-56 bg-slate-500/10 rounded-full blur-3xl pointer-events-none" />

        {/* Close button */}
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 sm:top-5 sm:right-5 w-8 h-8 rounded-full bg-white/5 hover:bg-white/15 border border-white/10 hover:border-white/25 text-slate-400 hover:text-white flex items-center justify-center transition-all cursor-pointer active:scale-95 z-20"
          aria-label="Close notification"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Title */}
        <div className="space-y-1 relative z-10 text-center w-full pt-1">
          <h3 className="text-xl font-bold font-['Plus_Jakarta_Sans',sans-serif] text-white tracking-tight">
            {heading}
          </h3>
          <p className="text-xs text-slate-400 font-medium">
            Review details below to continue
          </p>
        </div>

        {/* Structured Message Panel */}
        <div className="w-full bg-white/[0.04] border border-white/[0.08] backdrop-blur-md rounded-2xl p-4 text-left space-y-1.5 relative z-10 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.06)]">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider uppercase text-slate-400">
            <Info className="w-3.5 h-3.5 text-red-400" />
            <span>Message</span>
          </div>
          <p className="text-sm text-slate-200 leading-relaxed font-normal">
            {error}
          </p>
        </div>

        {/* Duplicate account recommendation banner */}
        {isDuplicate && (
          <div className="w-full bg-amber-500/[0.08] border border-amber-500/20 rounded-xl p-3 flex items-start gap-2.5 text-left text-xs text-amber-200/90 leading-relaxed relative z-10">
            <span className="font-semibold text-amber-300 shrink-0">Tip:</span>
            <span>You already have an account with this email. Sign in to continue or use another email.</span>
          </div>
        )}

        {/* Action Buttons */}
        <div className="w-full relative z-10">
          {actionLabel && onAction ? (
            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={onAction}
                className="flex-1 py-3 px-4 bg-gradient-to-r from-[#E50914] to-[#C11119] hover:from-[#f40d1a] hover:to-[#d0131c] text-white font-bold text-xs uppercase tracking-wider rounded-xl shadow-[0_4px_20px_rgba(229,9,20,0.4)] transition-all active:scale-[0.98] cursor-pointer flex items-center justify-center gap-1.5"
              >
                <span>{actionLabel}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onClose}
                className="py-3 px-4 bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 hover:border-white/20 text-slate-200 font-semibold text-xs uppercase tracking-wider rounded-xl transition-all active:scale-[0.98] cursor-pointer"
              >
                Use another email
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="w-full py-3 px-4 bg-[#E50914] hover:bg-[#C11119] text-white font-bold text-xs uppercase tracking-wider rounded-xl shadow-[0_4px_20px_rgba(229,9,20,0.35)] transition-all active:scale-[0.98] cursor-pointer"
            >
              Try Again
            </button>
          )}
        </div>
      </motion.div>
    </div>
  );
}

/* ---------------- Clerk error handling ---------------- */

interface ParsedAuthError {
  codes: string[];
  messages: string[];
  firstMessage: string;
}

function parseClerkError(err: unknown): ParsedAuthError {
  const e = err as {
    errors?: { code?: string; message?: string; longMessage?: string }[];
    message?: string;
  } | null;
  const errors = Array.isArray(e?.errors) ? e.errors : [];
  const codes = errors.map((x) => String(x?.code ?? '').toLowerCase()).filter(Boolean);
  const messages = errors
    .map((x) => String(x?.longMessage ?? x?.message ?? ''))
    .filter(Boolean);
  if (typeof e?.message === 'string' && e.message && messages.length === 0) {
    messages.push(e.message);
  }
  return { codes, messages, firstMessage: messages[0] ?? '' };
}

function isDuplicateIdentifierError(parsed: ParsedAuthError): boolean {
  const codeHit = parsed.codes.some(
    (c) =>
      c.includes('identifier_exists') ||
      c.includes('already_exists') ||
      c.includes('unique') ||
      c.includes('taken') ||
      c.includes('duplicate')
  );
  if (codeHit) return true;
  const blob = `${parsed.codes.join(' ')} ${parsed.messages.join(' ')}`.toLowerCase();
  return (
    blob.includes('already exists') ||
    blob.includes('already been taken') ||
    blob.includes('already associated') ||
    blob.includes('already registered') ||
    blob.includes('already in use') ||
    blob.includes('is taken') ||
    blob.includes('in use') ||
    blob.includes('duplicate')
  );
}

function friendlySignupError(err: unknown): { message: string; isDuplicate: boolean } {
  const parsed = parseClerkError(err);
  if (isDuplicateIdentifierError(parsed)) {
    return {
      isDuplicate: true,
      message:
        'This email is already associated with an account. Try signing in instead, or sign up with a different email.',
    };
  }
  const blob = `${parsed.codes.join(' ')} ${parsed.firstMessage}`.toLowerCase();
  if (blob.includes('pwned') || blob.includes('breach') || blob.includes('compromised')) {
    return {
      isDuplicate: false,
      message:
        'This password has appeared in a data breach. Please choose a stronger, unique password.',
    };
  }
  if (blob.includes('contains_personal_info') || blob.includes('personal info') || blob.includes('user_data')) {
    return {
      isDuplicate: false,
      message: 'Password cannot contain parts of your name or email address.',
    };
  }
  if (blob.includes('size_in_bytes') || blob.includes('too long') || blob.includes('72')) {
    return {
      isDuplicate: false,
      message: 'Password cannot exceed 72 characters.',
    };
  }
  if (blob.includes('satisfies_none') || blob.includes('complexity') || blob.includes('requirements')) {
    return {
      isDuplicate: false,
      message: 'Password does not meet complexity requirements. Please include letters, numbers, or symbols.',
    };
  }
  if (blob.includes('password') && (blob.includes('weak') || blob.includes('short') || blob.includes('8'))) {
    return {
      isDuplicate: false,
      message: parsed.firstMessage || 'Password must be at least 8 characters. Please choose a stronger password.',
    };
  }
  if (blob.includes('email') && (blob.includes('invalid') || blob.includes('format'))) {
    return {
      isDuplicate: false,
      message: 'Please enter a valid email address.',
    };
  }
  if (blob.includes('rate') || blob.includes('too many') || blob.includes('throttle') || blob.includes('429')) {
    return {
      isDuplicate: false,
      message: 'Too many attempts. Please wait a moment and try again.',
    };
  }
  if (blob.includes('network') || blob.includes('fetch') || blob.includes('failed to fetch')) {
    return {
      isDuplicate: false,
      message: 'Network error. Check your connection and try again.',
    };
  }
  if (parsed.firstMessage) return { isDuplicate: false, message: parsed.firstMessage };
  return { isDuplicate: false, message: 'Something went wrong while creating your account. Please try again.' };
}

function friendlyVerificationError(err: unknown): string {
  const parsed = parseClerkError(err);
  const blob = `${parsed.codes.join(' ')} ${parsed.firstMessage}`.toLowerCase();
  if (blob.includes('expire')) {
    return 'This code has expired. Tap “Resend code” to get a fresh one.';
  }
  if (blob.includes('too many') || blob.includes('rate') || blob.includes('attempt')) {
    return 'Too many incorrect attempts. Wait a moment, then tap “Resend code” and try again.';
  }
  if (
    blob.includes('incorrect') ||
    blob.includes('invalid') ||
    blob.includes('mismatch') ||
    blob.includes('wrong') ||
    blob.includes('not match') ||
    parsed.codes.some((c) => c.includes('code_incorrect') || c.includes('verification_failed'))
  ) {
    return 'Incorrect verification code. Please check the 6-digit code and try again.';
  }
  if (parsed.firstMessage && !parsed.firstMessage.includes('form_') && !parsed.firstMessage.includes('_id')) {
    return parsed.firstMessage;
  }
  return 'Verification failed. Check the code and try again.';
}

function friendlySignInError(err: unknown): string {
  const parsed = parseClerkError(err);
  const codes = parsed.codes;
  const rawBlob = `${codes.join(' ')} ${parsed.messages.join(' ')} ${parsed.firstMessage}`.toLowerCase();

  // 1. Incorrect password
  if (
    codes.some(
      (c) =>
        c.includes('password_incorrect') ||
        c.includes('incorrect_password') ||
        c.includes('invalid_password')
    ) ||
    rawBlob.includes('password is incorrect') ||
    rawBlob.includes('incorrect password') ||
    rawBlob.includes('wrong password') ||
    rawBlob.includes('invalid password') ||
    rawBlob.includes('password attempt failed')
  ) {
    return 'Incorrect password. Please double-check your password and try again.';
  }

  // 2. Account / email not found
  if (
    codes.some(
      (c) =>
        c.includes('identifier_not_found') ||
        c.includes('user_not_found') ||
        c.includes('account_not_found')
    ) ||
    rawBlob.includes("couldn't find an account") ||
    rawBlob.includes('could not find user') ||
    rawBlob.includes('no account found') ||
    rawBlob.includes('user not found') ||
    rawBlob.includes('identifier not found') ||
    rawBlob.includes('does not exist')
  ) {
    return 'No account found with this email. Please check your spelling or sign up.';
  }

  // 3. Invalid email format
  if (
    codes.some(
      (c) =>
        c.includes('identifier_format_invalid') ||
        c.includes('invalid_email') ||
        c.includes('email_address_invalid') ||
        c.includes('form_identifier_invalid')
    ) ||
    rawBlob.includes('valid email') ||
    rawBlob.includes('invalid email') ||
    rawBlob.includes('email format')
  ) {
    return 'Please enter a valid email address.';
  }

  // 4. Rate limiting / Too many attempts / Throttled
  if (
    codes.some(
      (c) =>
        c.includes('too_many_attempts') ||
        c.includes('rate_limit') ||
        c.includes('throttle') ||
        c.includes('429')
    ) ||
    rawBlob.includes('too many') ||
    rawBlob.includes('rate limit') ||
    rawBlob.includes('throttled') ||
    rawBlob.includes('wait a moment')
  ) {
    return 'Too many sign-in attempts. Please wait a few minutes before trying again.';
  }

  // 5. Account locked or suspended
  if (
    codes.some(
      (c) =>
        c.includes('user_locked') ||
        c.includes('account_locked') ||
        c.includes('banned') ||
        c.includes('suspended')
    ) ||
    rawBlob.includes('locked') ||
    rawBlob.includes('suspended')
  ) {
    return 'This account is temporarily locked for security. Please try again later.';
  }

  // 6. Password pwned / compromised
  if (
    codes.some((c) => c.includes('pwned') || c.includes('compromised')) ||
    rawBlob.includes('pwned') ||
    rawBlob.includes('breach') ||
    rawBlob.includes('compromised')
  ) {
    return 'This password has appeared in a known data breach. Please choose a different password.';
  }

  // 7. Strategy mismatch (e.g. social login or password-less account)
  if (
    codes.some(
      (c) =>
        c.includes('strategy_for_user_invalid') ||
        c.includes('strategy_invalid')
    ) ||
    rawBlob.includes('strategy') ||
    rawBlob.includes('social login') ||
    rawBlob.includes('another method')
  ) {
    return 'This account uses a different sign-in method. Try signing in with a verification code or reset password.';
  }

  // 8. Session exists
  if (codes.some((c) => c.includes('session_exists')) || rawBlob.includes('session already exists')) {
    return 'You are already signed in. Please refresh the page.';
  }

  // 9. Network or connectivity issue
  if (
    codes.some((c) => c.includes('network') || c.includes('fetch')) ||
    rawBlob.includes('network') ||
    rawBlob.includes('failed to fetch') ||
    rawBlob.includes('offline')
  ) {
    return 'Network connection issue. Please check your internet connection and try again.';
  }

  // 10. Code incorrect
  if (
    codes.some((c) => c.includes('code_incorrect') || c.includes('verification_failed')) ||
    rawBlob.includes('code is incorrect') ||
    rawBlob.includes('incorrect code')
  ) {
    return 'Incorrect verification code. Please check the code and try again.';
  }

  // 11. Code expired
  if (codes.some((c) => c.includes('code_expired')) || rawBlob.includes('expired')) {
    return 'Verification code has expired. Please request a new code.';
  }

  // 12. Fallback
  if (parsed.firstMessage && !parsed.firstMessage.includes('form_') && !parsed.firstMessage.includes('_id')) {
    return parsed.firstMessage;
  }

  return 'Incorrect email or password. Please try again.';
}

/* ---------------- Landing — Redesigned Netflix-style ---------------- */

function LandingView({
  initialEmail,
  onEmailChange,
  onGetStarted,
  onSignIn,
}: {
  initialEmail: string;
  onEmailChange: (v: string) => void;
  onGetStarted: (email: string) => void;
  onSignIn: () => void;
}) {
  const [email, setEmail] = useState(initialEmail);
  const [emailError, setEmailError] = useState<string | null>(null);

  useEffect(() => {
    const handleScroll = () => {
      const header = document.querySelector('header');
      if (header) {
        if (window.scrollY > 50) {
          header.classList.add('header-scrolled');
        } else {
          header.classList.remove('header-scrolled');
        }
      }
    };
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);
  const [trendingItems, setTrendingItems] = useState<MediaItem[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    async function loadTrending() {
      try {
        const res = await fetchSearch('', 'all', 1, 'top10', 'mature');
        if (res && res.items && res.items.length > 0) {
          setTrendingItems(res.items.slice(0, 10));
        } else {
          const res2 = await fetchSearch('', 'all', 1, 'all', 'mature');
          if (res2 && res2.items) {
            setTrendingItems(res2.items.slice(0, 10));
          }
        }
      } catch (e) {
        console.warn('Failed to load trending items on landing:', e);
      }
    }
    loadTrending();
  }, []);

  const scroll = (direction: 'left' | 'right') => {
    if (scrollRef.current) {
      const { clientWidth } = scrollRef.current;
      const offset = direction === 'left' ? -clientWidth / 2 : clientWidth / 2;
      scrollRef.current.scrollBy({ left: offset, behavior: 'smooth' });
    }
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setEmailError('Please enter a valid email.');
      return;
    }
    setEmailError(null);
    onEmailChange(email);
    onGetStarted(email);
  };

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }} className="min-h-full flex flex-col bg-[#000000] text-white relative pb-28 sm:pb-8 overflow-x-hidden" style={{ position: 'relative', overflow: 'hidden', isolation: 'isolate' }}>
      


      {/* Cinematic ambient background glow & collage */}
      {/* Old background removed, now handled by PosterWall */}

      {/* Header */}
      <header className="w-full sticky top-0 z-50 transition-all duration-300">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 sm:h-20 flex items-center justify-between transition-all duration-300">
          <div className="flex items-center space-x-2">
            <img src="/invenio-logo-CV1SI3oe.png" alt="Invenio" className="h-7 sm:h-8 object-contain transition-transform duration-300" />
          </div>
          <div className="flex items-center space-x-4">
            <button onClick={onSignIn} className="px-5 py-2 bg-[#E50914] hover:bg-[#C11119] text-white text-xs font-bold rounded-lg transition-colors cursor-pointer shadow-[0_2px_12px_rgba(229,9,20,0.4)]">
              Sign In
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section with Poster Wall & Full Hero Scrim Coverage */}
      <main className="flex-1 w-full min-h-[580px] sm:min-h-[660px] md:min-h-[700px] -mt-16 sm:-mt-20 pt-16 sm:pt-20 flex flex-col justify-center items-center relative z-10 text-center overflow-hidden" style={{ position: 'relative' }}>
        <PosterWall trending={trendingItems.map(t => ({ id: t.id, path: t.poster || '', key: t.title || t.id }))} />
        <div className="max-w-5xl w-full mx-auto px-4 py-16 sm:py-28 relative z-20">
          <section className="flex flex-col space-y-6 max-w-2xl mx-auto w-full">
            <div className="space-y-4">
              <h1 className="text-4xl sm:text-5xl md:text-6xl font-black text-white tracking-tight leading-tight">
                Entertainment for every moment
              </h1>
              <p className="text-base sm:text-lg text-slate-300 max-w-lg mx-auto font-medium">
                Ready to watch? Enter your email to create or restart your membership.
              </p>
            </div>

            <form onSubmit={submit} className="flex flex-col sm:flex-row gap-3 pt-2 max-w-xl mx-auto w-full">
              <div className="flex-1 space-y-1 text-left">
                <input
                  type="email"
                  value={email}
                  onChange={(e) => { setEmail(e.target.value); setEmailError(null); }}
                  placeholder="Email address"
                  className="w-full px-4 py-4 bg-black/70 border border-white/25 rounded-xl text-sm text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#E50914]/50 focus:border-[#E50914] transition-all shadow-inner backdrop-blur-md"
                />
                {emailError && <p className="text-xs text-red-400 text-left">{emailError}</p>}
              </div>
              <button type="submit" className="px-8 py-4 bg-[#E50914] hover:bg-[#C11119] text-white font-bold text-sm uppercase tracking-wider rounded-xl shadow-[0_4px_25px_rgba(229,9,20,0.5)] transition-all duration-200 cursor-pointer flex items-center justify-center gap-2 shrink-0 group">
                <span>Get Started</span>
                <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
              </button>
            </form>
          </section>
        </div>
      </main>

      {/* Cool Arc Divider at the top of Trending Now */}
      <div className="relative w-full z-20 pointer-events-none select-none -mt-8 sm:-mt-12 md:-mt-16 overflow-hidden">
        <svg
          viewBox="0 0 1440 90"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="w-full h-12 sm:h-16 md:h-20 block"
          preserveAspectRatio="none"
        >
          <defs>
            <linearGradient id="netflix-arc-stroke" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#E50914" stopOpacity="0" />
              <stop offset="20%" stopColor="#E50914" stopOpacity="0.4" />
              <stop offset="35%" stopColor="#E50914" stopOpacity="0.85" />
              <stop offset="50%" stopColor="#FF334B" stopOpacity="1" />
              <stop offset="65%" stopColor="#E50914" stopOpacity="0.85" />
              <stop offset="80%" stopColor="#E50914" stopOpacity="0.4" />
              <stop offset="100%" stopColor="#E50914" stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* Pure black base masking everything behind the curve */}
          <path
            d="M0,90 L0,55 Q720,-5 1440,55 L1440,90 Z"
            fill="#000000"
          />

          {/* The glowing red arc line itself */}
          <path
            d="M0,55 Q720,-5 1440,55"
            stroke="url(#netflix-arc-stroke)"
            strokeWidth="4"
            strokeLinecap="round"
          />
        </svg>
      </div>

      {/* Trending Now Section (Exactly 10 items with desktop scroll buttons & outline numbers) */}
      <section className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-10 sm:py-14 relative z-10">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-xl sm:text-2xl font-black text-white tracking-tight">Trending Now</h2>
          {/* Desktop scroll buttons */}
          <div className="hidden sm:flex items-center gap-2">
            <button
              onClick={() => scroll('left')}
              className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white flex items-center justify-center transition-all cursor-pointer active:scale-95"
              aria-label="Scroll left"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              onClick={() => scroll('right')}
              className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white flex items-center justify-center transition-all cursor-pointer active:scale-95"
              aria-label="Scroll right"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div
          ref={scrollRef}
          className="flex gap-6 overflow-x-auto pb-6 pt-2 scrollbar-none snap-x snap-mandatory"
          style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
        >
          {trendingItems.map((item, index) => (
            <div
              key={item.id || index}
              className="flex-shrink-0 w-[160px] sm:w-[200px] snap-start relative group cursor-pointer"
              onClick={() => onGetStarted(email || '')}
            >
              <div className="relative aspect-[2/3] rounded-xl overflow-hidden bg-slate-900 border border-white/10 shadow-lg group-hover:border-[#E50914]/60 transition-all duration-300">
                {item.poster ? (
                  <img
                    src={item.poster}
                    alt={item.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    loading="lazy"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center p-4 text-center text-xs text-slate-400 bg-slate-950">
                    {item.title}
                  </div>
                )}
                {/* Large outline number overlay matching screenshot */}
                <span className="absolute -bottom-3 -left-2 sm:-bottom-4 sm:-left-3 text-[90px] sm:text-[110px] font-black text-black leading-none select-none pointer-events-none" style={{ WebkitTextStroke: '3px rgba(255,255,255,0.8)' }}>
                  {index + 1}
                </span>
              </div>
              <div className="mt-3">
                <h3 className="text-sm font-bold text-white truncate px-1">{item.title}</h3>
                <div className="flex items-center gap-2 px-1 text-[11px] text-slate-400">
                  <span>{item.year || '2026'}</span>
                  {item.rating && <span className="px-1.5 py-0.5 rounded bg-white/10 text-[10px] text-white font-semibold">{item.rating}</span>}
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* More Reasons to Join Section */}
      <section className="max-w-7xl mx-auto w-full px-[32px] py-[40px] bg-black text-white font-['Plus_Jakarta_Sans',Inter,system-ui,sans-serif] relative z-10">
        <h2 className="text-[24px] font-bold tracking-[-0.02em] mb-[28px] text-white m-0">More Reasons to Join</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-[16px]">
          <article className="relative overflow-hidden p-[28px] rounded-[26px] border border-[rgba(255,255,255,0.08)] bg-[#030303] md:col-span-2" style={{ backgroundImage: 'radial-gradient(80% 120% at 0% 0%,rgba(20,45,100,.35),transparent 60%), radial-gradient(60% 100% at 100% 50%,rgba(90,10,15,.28),transparent 65%)' }}>
            <div className="mb-[20px] text-white">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72" className="w-[38px] h-[38px] text-white fill-current" aria-hidden="true">
                <path d="M47 59H25c-1.381 0-2.5-1.119-2.5-2.5S23.619 54 25 54h22c1.381 0 2.5 1.119 2.5 2.5S48.381 59 47 59zM56 15c3.309 0 6 2.691 6 6v24c0 3.309-2.691 6-6 6H16c-3.309 0-6-2.691-6-6V21c0-3.309 2.691-6 6-6H56z" fill="currentColor" />
              </svg>
            </div>
            <h3 className="text-[20px] font-semibold mb-[10px] text-white m-0">Stream on any screen</h3>
            <p className="text-[15px] font-normal leading-relaxed text-zinc-300 max-w-[28rem] m-0 tracking-[-0.01em]">
              Watch seamlessly across your phone, tablet, laptop, and smart TV browsers with multi-source stream failover, sandboxed cinema player, and fast HD video mirrors.
            </p>
          </article>

          <article className="relative overflow-hidden p-[28px] rounded-[26px] border border-[rgba(255,255,255,0.08)] bg-[#030303] md:col-span-1" style={{ backgroundImage: 'radial-gradient(90% 90% at 0% 0%,rgba(20,45,100,.35),transparent 60%), radial-gradient(70% 70% at 100% 100%,rgba(20,45,100,.3),transparent 60%), radial-gradient(50% 50% at 100% 0%,rgba(90,10,15,.18),transparent 70%)' }}>
            <div className="text-[36px] leading-[1] mb-[20px]">🗣️</div>
            <h3 className="text-[20px] font-semibold mb-[10px] text-white m-0">Regional discovery & languages</h3>
            <p className="text-[15px] font-normal leading-relaxed text-zinc-300 max-w-[28rem] m-0 tracking-[-0.01em]">
              Discover world cinema with curated country filters, multi-language subtitle tracks, and full bilingual support in English and Arabic with native RTL mode.
            </p>
          </article>

          <article className="relative overflow-hidden p-[28px] rounded-[26px] border border-[rgba(255,255,255,0.08)] bg-[#030303] md:col-span-1" style={{ backgroundImage: 'radial-gradient(90% 90% at 0% 0%,rgba(20,45,100,.35),transparent 60%), radial-gradient(70% 80% at 0% 100%,rgba(90,10,15,.2),transparent 65%), radial-gradient(70% 70% at 100% 100%,rgba(20,45,100,.3),transparent 60%)' }}>
            <div className="text-[36px] leading-[1] mb-[20px]">🌐</div>
            <h3 className="text-[20px] font-semibold mb-[10px] text-white m-0">Install as a Web App</h3>
            <p className="text-[15px] font-normal leading-relaxed text-zinc-300 max-w-[28rem] m-0 tracking-[-0.01em]">
              Install Invenio directly as an offline-ready Progressive Web App (PWA) on iOS, Android, or desktop with instant launch and custom folder collections.
            </p>
          </article>

          <article className="relative overflow-hidden p-[28px] rounded-[26px] border border-[rgba(255,255,255,0.08)] bg-[#030303] md:col-span-2" style={{ backgroundImage: 'radial-gradient(80% 120% at 0% 0%,rgba(20,45,100,.35),transparent 60%), radial-gradient(60% 100% at 100% 50%,rgba(90,10,15,.28),transparent 65%)' }}>
            <div className="text-[36px] leading-[1] mb-[20px]">👶</div>
            <h3 className="text-[20px] font-semibold mb-[10px] text-white m-0">Create profiles for kids</h3>
            <p className="text-[15px] font-normal leading-relaxed text-zinc-300 max-w-[28rem] m-0 tracking-[-0.01em]">
              Send children on adventures with dedicated kids profiles, PIN protection, maturity rating limits, and age-appropriate curated feeds.
            </p>
          </article>
        </div>
      </section>

      {/* Sticky Mobile PWA Install Card — Only visible on mobile devices */}
      <MobilePWAInstallCard />
    </motion.div>
  );
}

/* ---------------- Signup flow (exact mock steps) ---------------- */

const LANGUAGES = [
  'Arabic (العربية)', 'Japanese (日本語)', 'German (Deutsch)', 'Spanish (Español)',
  'Portuguese (Português)', 'French (Français)', 'Korean (한국어)', 'Italian (Italiano)',
  'Hindi (हिन्दी)', 'Turkish (Türkçe)', 'Bahasa Indonesia', 'Bahasa Melayu',
  'British English', 'Čeština', 'Dansk', 'Español (España)', 'Filipino',
  'Hrvatski', 'Magyar', 'Nederlands', 'Suomi', 'Svenska',
  'Tiếng Việt', 'Ελληνικά', 'Русский', 'Українська',
  'עברית', 'العربية (مصر)', 'தமிழ்', 'తెలుగు', 'ไทย',
];

export interface InterfaceLanguageOption {
  code: string;
  name: string;
  nativeName: string;
  isRtl?: boolean;
  region: string;
  flag: string;
}

export const SUPPORTED_INTERFACE_LANGUAGES: InterfaceLanguageOption[] = [
  { code: 'ar', name: 'Arabic', nativeName: 'العربية', isRtl: true, region: 'Middle East & North Africa (RTL)', flag: '🇸🇦' },
  { code: 'ja', name: 'Japanese', nativeName: '日本語', region: 'Japan (Asia)', flag: '🇯🇵' },
  { code: 'de', name: 'German', nativeName: 'Deutsch', region: 'Germany, Austria & Switzerland', flag: '🇩🇪' },
  { code: 'es', name: 'Spanish', nativeName: 'Español', region: 'Spain & Latin America', flag: '🇪🇸' },
  { code: 'pt', name: 'Portuguese', nativeName: 'Português', region: 'Brazil & Portugal', flag: '🇧🇷' },
  { code: 'fr', name: 'French', nativeName: 'Français', region: 'France, Canada & Belgium', flag: '🇫🇷' },
  { code: 'en', name: 'English', nativeName: 'English', region: 'Global / Standard', flag: '🌐' },
];

// Map countries to language names for onboarding
const COUNTRY_TO_ONBOARDING_LANGUAGE: Record<string, string> = {
  'United States': 'English',
  'United Kingdom': 'English',
  'Canada': 'English',
  'Australia': 'English',
  'New Zealand': 'English',
  'India': 'English',
  'South Africa': 'English',
  'Nigeria': 'English',
  'Kenya': 'English',
  'Saudi Arabia': 'Arabic',
  'Egypt': 'Arabic',
  'United Arab Emirates': 'Arabic',
  'Morocco': 'Arabic',
  'Algeria': 'Arabic',
  'Tunisia': 'Arabic',
  'Japan': 'Japanese',
  'China': 'Japanese',
  'Taiwan': 'Japanese',
  'Hong Kong': 'Japanese',
  'Singapore': 'Japanese',
  'Germany': 'German',
  'Austria': 'German',
  'Switzerland': 'German',
  'Spain': 'Spanish',
  'Mexico': 'Spanish',
  'Argentina': 'Spanish',
  'Colombia': 'Spanish',
  'Peru': 'Spanish',
  'Chile': 'Spanish',
  'Brazil': 'Portuguese',
  'Portugal': 'Portuguese',
  'France': 'French',
  'Belgium': 'French',
  'Italy': 'Italian',
  'South Korea': 'Korean',
  'Turkey': 'Turkish',
  'Indonesia': 'Bahasa Indonesia',
  'Malaysia': 'Bahasa Melayu',
  'Vietnam': 'Tiếng Việt',
  'Thailand': 'ไทย',
  'Philippines': 'Filipino',
  'Russia': 'Русский',
  'Ukraine': 'Українська',
  'Poland': 'Polish',
  'Netherlands': 'Nederlands',
  'Sweden': 'Svenska',
  'Norway': 'Norsk',
  'Denmark': 'Dansk',
  'Finland': 'Suomi',
  'Czech Republic': 'Čeština',
  'Greece': 'Ελληνικά',
  'Israel': 'עברית',
  'Iran': 'فارسی',
  'Hebrew': 'עברית',
  'Arabic (Egypt)': 'العربية (مصر)',
  'Tamil': 'தமிழ்',
  'Telugu': 'తెలుగు',
  'Hindi': 'हिन्दी',
};

/** A household is always six members, so onboarding offers five extra rows. */
const EXTRA_PROFILE_SLOTS = MAX_PROFILES - 1;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/* ---------------- Password strength evaluation (Clerk specifications) ---------------- */

interface PasswordStrength {
  score: number; // 0 to 4
  label: 'Too weak' | 'Weak' | 'Fair' | 'Good' | 'Strong';
  color: string;
  barColor: string;
  hasLength: boolean;
  hasLetter: boolean;
  hasNumber: boolean;
  hasSpecial: boolean;
  hasNoPersonalInfo: boolean;
  feedback?: string;
}

function evaluatePasswordStrength(
  password: string,
  email = '',
  firstName = '',
  lastName = ''
): PasswordStrength {
  const cleanPass = password.trim();
  const hasLength = cleanPass.length >= 8 && cleanPass.length <= 72;
  const hasUpper = /[A-Z]/.test(cleanPass);
  const hasLower = /[a-z]/.test(cleanPass);
  const hasLetter = hasUpper || hasLower;
  const hasMixedCase = hasUpper && hasLower;
  const hasNumber = /[0-9]/.test(cleanPass);
  const hasSpecial = /[^A-Za-z0-9]/.test(cleanPass);

  // Prohibit personal information (NIST / Clerk guidelines)
  let hasNoPersonalInfo = true;
  let personalMatch = '';
  const emailPrefix = email.split('@')[0]?.trim().toLowerCase();
  const fName = firstName.trim().toLowerCase();
  const lName = lastName.trim().toLowerCase();
  const lowerPass = cleanPass.toLowerCase();

  if (emailPrefix && emailPrefix.length >= 3 && lowerPass.includes(emailPrefix)) {
    hasNoPersonalInfo = false;
    personalMatch = 'email address';
  } else if (fName && fName.length >= 3 && lowerPass.includes(fName)) {
    hasNoPersonalInfo = false;
    personalMatch = 'first name';
  } else if (lName && lName.length >= 3 && lowerPass.includes(lName)) {
    hasNoPersonalInfo = false;
    personalMatch = 'last name';
  }

  let points = 0;
  if (cleanPass.length >= 8) points += 1;
  if (cleanPass.length >= 12) points += 1;
  if (hasMixedCase) points += 1;
  if (hasNumber) points += 1;
  if (hasSpecial) points += 1;
  if (!hasNoPersonalInfo) points = Math.max(0, points - 2);

  let score = 0;
  let label: PasswordStrength['label'] = 'Too weak';
  let color = 'text-slate-400';
  let barColor = 'bg-slate-300';

  if (!cleanPass) {
    score = 0;
    label = 'Too weak';
    color = 'text-slate-400';
    barColor = 'bg-slate-200';
  } else if (cleanPass.length < 8 || points <= 1) {
    score = 1;
    label = 'Weak';
    color = 'text-rose-600';
    barColor = 'bg-rose-500';
  } else if (points === 2) {
    score = 2;
    label = 'Fair';
    color = 'text-amber-600';
    barColor = 'bg-amber-500';
  } else if (points === 3 || points === 4) {
    score = 3;
    label = 'Good';
    color = 'text-emerald-600';
    barColor = 'bg-emerald-500';
  } else {
    score = 4;
    label = 'Strong';
    color = 'text-emerald-700';
    barColor = 'bg-emerald-600';
  }

  let feedback: string | undefined;
  if (cleanPass.length > 0 && cleanPass.length < 8) {
    feedback = 'Minimum 8 characters required';
  } else if (cleanPass.length > 72) {
    feedback = 'Maximum 72 characters allowed';
  } else if (!hasNoPersonalInfo) {
    feedback = `Cannot contain your ${personalMatch}`;
  } else if (!hasNumber && !hasSpecial) {
    feedback = 'Add a number or symbol for stronger security';
  }

  return {
    score,
    label,
    color,
    barColor,
    hasLength,
    hasLetter,
    hasNumber,
    hasSpecial,
    hasNoPersonalInfo,
    feedback,
  };
}

function PasswordStrengthMeter({ strength }: { strength: PasswordStrength }) {
  if (strength.score === 0) return null;
  return (
    <div className="space-y-1.5 pt-1.5 animate-fadeIn">
      {/* 4-segment strength bar */}
      <div className="flex items-center gap-1.5">
        {[1, 2, 3, 4].map((step) => {
          const active = strength.score >= step;
          return (
            <div
              key={step}
              className={`h-1 flex-1 rounded-full transition-all duration-300 ${
                active ? strength.barColor : 'bg-slate-200'
              }`}
            />
          );
        })}
      </div>

      <div className="flex items-center justify-between text-[11px] leading-tight">
        <span className={`font-semibold ${strength.color}`}>
          Strength: {strength.label}
        </span>
        {strength.feedback && (
          <span className="text-slate-500">
            {strength.feedback}
          </span>
        )}
      </div>

      {/* Requirement guidance indicators */}
      <div className="flex flex-wrap gap-2 pt-0.5 text-[11px]">
        <span className={`inline-flex items-center gap-1 ${strength.hasLength ? 'text-emerald-600' : 'text-slate-400'}`}>
          <span className="text-xs">{strength.hasLength ? '✓' : '○'}</span> 8+ chars
        </span>
        <span className={`inline-flex items-center gap-1 ${strength.hasLetter && strength.hasNumber ? 'text-emerald-600' : 'text-slate-400'}`}>
          <span className="text-xs">{strength.hasLetter && strength.hasNumber ? '✓' : '○'}</span> Letters & numbers
        </span>
        <span className={`inline-flex items-center gap-1 ${strength.hasSpecial ? 'text-emerald-600' : 'text-slate-400'}`}>
          <span className="text-xs">{strength.hasSpecial ? '✓' : '○'}</span> Symbol
        </span>
        {!strength.hasNoPersonalInfo && (
          <span className="inline-flex items-center gap-1 text-rose-600 font-medium">
            <span>✕</span> Contains personal info
          </span>
        )}
      </div>
    </div>
  );
}

function SignupFlowView({
  initialEmail,
  onBackToLanding,
  onSwitchToSignIn,
  onSuccess,
}: {
  initialEmail: string;
  onBackToLanding: () => void;
  onSwitchToSignIn: () => void;
  onSuccess?: () => void;
}) {
  const { signUp: legacySignUp, isLoaded: isSignUpLoaded, setActive: legacySignUpActive } = useSignUp();
  const clerk = useClerk();
  const signUp = legacySignUp || clerk.client?.signUp;
  const setActive = legacySignUpActive || clerk.setActive;
  const { isSignedIn } = useUser();

  const [step, setStep] = useState(0);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [code, setCode] = useState<string[]>(['', '', '', '', '', '']);
  const [codeSent, setCodeSent] = useState(false);
  const [pendingSessionId, setPendingSessionId] = useState<string | null>(null);

  // Sync initialEmail if changed from landing
  useEffect(() => {
    if (initialEmail) setEmail(initialEmail);
  }, [initialEmail]);

  const [primaryName, setPrimaryName] = useState('');
  const [extraNames, setExtraNames] = useState<string[]>(Array(EXTRA_PROFILE_SLOTS).fill(''));
  const [kidsFlags, setKidsFlags] = useState<boolean[]>(Array(EXTRA_PROFILE_SLOTS).fill(false));
  const [dobDay, setDobDay] = useState('4');
  const [dobMonth, setDobMonth] = useState('May');
  const [dobYear, setDobYear] = useState('2000');
  const [gender, setGender] = useState('Male');
  const [languages, setLanguages] = useState<string[]>(['English']);
  const [interfaceLanguage, setInterfaceLanguage] = useState<string>('English');
  const [contentRegion, setContentRegion] = useState<string>('Global / Standard');
  const [selectedCountryName, setSelectedCountryName] = useState<string>('United States');
  const [selectedCountryIso, setSelectedCountryIso] = useState<string>('US');
  const [favorites, setFavorites] = useState<string[]>([]);
  const [openDropdown, setOpenDropdown] = useState<string | null>(null);

  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [errorTitle, setErrorTitle] = useState<string | undefined>(undefined);
  const [isDuplicateAccount, setIsDuplicateAccount] = useState(false);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [isComplete, setIsComplete] = useState(false);

  const codeString = code.join('');
  const displayName = (primaryName || firstName || 'John').trim() || 'John';

  const progressFor = (): number => {
    if (step === 0) return codeSent ? 22 : 14;
    if (step === 1) return 32;
    if (step === 2) return 48;
    if (step === 3) return 62;
    if (step === 4) return 75;
    if (step === 5) return 88;
    return 100;
  };

  const goNext = () => {
    setErrorMessage(null);
    setErrorTitle(undefined);
    setIsDuplicateAccount(false);
    setInfoMessage(null);
    setOpenDropdown(null);
    setStep((s) => Math.min(s + 1, 6));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const goBack = () => {
    setErrorMessage(null);
    setErrorTitle(undefined);
    setIsDuplicateAccount(false);
    setInfoMessage(null);
    setOpenDropdown(null);
    if (step === 0 && !codeSent) onBackToLanding();
    else if (step === 0 && codeSent) setCodeSent(false);
    else setStep((s) => s - 1);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const passwordStrength = evaluatePasswordStrength(password, email, firstName, lastName);

  const validCredentials =
    firstName.trim().length >= 1 &&
    lastName.trim().length >= 1 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) &&
    password.length >= 8 &&
    password.length <= 72 &&
    passwordStrength.hasNoPersonalInfo;

  const validProfiles = primaryName.trim().length >= 1 || firstName.trim().length >= 1;
  const validDetails = dobDay !== '' && dobMonth !== '' && dobYear !== '' && gender !== '';
  const validTaste = favorites.length >= 3;

  const handleCreateAccount = async () => {
    if (!validCredentials) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
        setErrorTitle('Invalid email');
        setIsDuplicateAccount(false);
        setErrorMessage('Please enter a valid email address.');
      } else if (password.length < 8) {
        setErrorTitle('Password too short');
        setIsDuplicateAccount(false);
        setErrorMessage('Password must be at least 8 characters long.');
      } else if (password.length > 72) {
        setErrorTitle('Password too long');
        setIsDuplicateAccount(false);
        setErrorMessage('Password cannot exceed 72 characters.');
      } else if (!passwordStrength.hasNoPersonalInfo) {
        setErrorTitle('Insecure password');
        setIsDuplicateAccount(false);
        setErrorMessage(passwordStrength.feedback || 'Password cannot contain your name or email.');
      }
      return;
    }
    setIsLoading(true);
    setErrorMessage(null);
    setErrorTitle(undefined);
    setIsDuplicateAccount(false);
    setInfoMessage(null);

    if (!primaryName) setPrimaryName(firstName.trim());

    // Fail closed: without Clerk there is no email sender and no verifier.
    // Never pretend a code was sent — surface the outage instead.
    if (!isClerkEnabled() || !signUp) {
      setErrorTitle('Sign-up unavailable');
      setIsDuplicateAccount(false);
      setErrorMessage(AUTH_NOT_CONFIGURED_MESSAGE);
      setIsLoading(false);
      return;
    }

    try {
      await signUp.create({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        emailAddress: email.trim(),
        password,
      });

      // Prepare email code verification across Clerk versions
      const su = signUp as unknown as {
        prepareEmailAddressVerification?: (opts: { strategy: string }) => Promise<unknown>;
        verifications?: { sendEmailCode?: () => Promise<unknown> };
      };

      if (typeof su.prepareEmailAddressVerification === 'function') {
        await su.prepareEmailAddressVerification({ strategy: 'email_code' });
      } else if (su.verifications?.sendEmailCode) {
        await su.verifications.sendEmailCode();
      }

      setCodeSent(true);
      setInfoMessage(`We sent a 6-digit confirmation code to ${email.trim()}.`);
    } catch (err: unknown) {
      console.warn('Clerk create account failed:', err);
      // Never advance on a real Clerk validation error — surface it instead.
      const friendly = friendlySignupError(err);
      setErrorTitle(friendly.isDuplicate ? 'Account already exists' : 'Could not create account');
      setIsDuplicateAccount(friendly.isDuplicate);
      setErrorMessage(friendly.message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleVerify = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (codeString.length !== 6) {
      setErrorTitle('Incomplete code');
      setIsDuplicateAccount(false);
      setErrorMessage('Please enter the complete 6-digit verification code.');
      return;
    }
    setIsLoading(true);
    setErrorMessage(null);
    setErrorTitle(undefined);
    setIsDuplicateAccount(false);

    // Fail closed: without Clerk no code can be checked. Any input —
    // including 000000 — must be rejected, never advanced.
    if (!isClerkEnabled() || !signUp) {
      setErrorTitle('Verification unavailable');
      setIsDuplicateAccount(false);
      setErrorMessage(AUTH_NOT_CONFIGURED_MESSAGE);
      setIsLoading(false);
      return;
    }

    try {
      const su = signUp as unknown as {
        attemptEmailAddressVerification?: (opts: { code: string }) => Promise<{ status?: string; createdSessionId?: string }>;
        verifications?: { verifyEmailCode?: (opts: { code: string }) => Promise<{ status?: string; createdSessionId?: string }> };
        status?: string;
        createdSessionId?: string;
      };

      let result: { status?: string; createdSessionId?: string } | null = null;
      if (typeof su.attemptEmailAddressVerification === 'function') {
        result = await su.attemptEmailAddressVerification({ code: codeString });
      } else if (su.verifications?.verifyEmailCode) {
        result = await su.verifications.verifyEmailCode({ code: codeString });
      } else {
        // No known verification API on this Clerk version: advancing here
        // would let any code through, so refuse instead.
        setErrorTitle('Verification unavailable');
        setIsDuplicateAccount(false);
        setErrorMessage('This app version cannot verify email codes. Please update and try again.');
        return;
      }

      const sessionId =
        signUp?.createdSessionId ||
        result?.createdSessionId ||
        (clerk.client?.signUp as unknown as { createdSessionId?: string })?.createdSessionId ||
        clerk.session?.id;
      const status =
        signUp?.status ||
        result?.status ||
        (clerk.client?.signUp as unknown as { status?: string })?.status;
      const verified =
        (status === 'complete' || result?.status === 'complete' || Boolean(sessionId)) &&
        Boolean(sessionId);

      // Never advance on an incomplete verification (expired code, missing
      // requirements, no session) — Clerk does not always throw for these.
      if (!verified) {
        setErrorTitle('Verification incomplete');
        setIsDuplicateAccount(false);
        setErrorMessage(
          'Your email is not verified yet. Enter the 6-digit code we sent, or tap “Resend code” for a fresh one.'
        );
        return;
      }

      setPendingSessionId(sessionId as string);
      goNext();
    } catch (err: unknown) {
      console.warn('Clerk verification failed:', err);
      // Stay on the verification step so the user can retry or resend.
      setErrorTitle('Verification failed');
      setIsDuplicateAccount(false);
      setErrorMessage(friendlyVerificationError(err));
    } finally {
      setIsLoading(false);
    }
  };

  const handleFinish = async () => {
    if (!validTaste) {
      setErrorMessage('Pick at least 3 titles.');
      return;
    }
    // Fail closed: finishing onboarding must never mint access without a
    // verified Clerk session (the localStorage flag this used to set was
    // accepted as full authentication — anyone could set it by hand).
    if (isClerkEnabled() && !pendingSessionId && !isSignedIn) {
      setErrorTitle('Verification required');
      setIsDuplicateAccount(false);
      setErrorMessage('Please verify your email address before finishing setup. Go back to the verification step.');
      return;
    }
    setIsLoading(true);
    try {
      if (pendingSessionId && setActive) {
        try {
          await setActive({ session: pendingSessionId });
        } catch (e) {
          console.warn('Clerk session activation:', e);
        }
      }

      const profiles = buildHousehold({
        primaryName: displayName,
        extraNames,
        kidsFlags,
      });
      const saved = saveProfiles(profiles);
      setActiveProfile(saved[0]);

      saved.forEach((profile, index) => {
        if (index === 0) return;
        try {
          localStorage.setItem(
            `invenio_profile_taste:${profile.id}`,
            JSON.stringify(favorites.slice(0, index === 2 ? 5 : 3))
          );
        } catch {
          // Taste seeding is best-effort.
        }
      });

      writeOnboarding({
        dob: `${dobYear}-${dobMonth}-${dobDay}`,
        gender,
        languages,
        interfaceLanguage,
        contentRegion,
        favorites,
        completedAt: new Date().toISOString(),
      });

      try {
        localStorage.setItem('invenio_interface_language', interfaceLanguage);
      } catch {
        // Storage is best-effort.
      }

      // Access comes from the Clerk session activated above — never from a
      // client-side flag. onSuccess lets App reload the household profiles.
      setIsComplete(true);
      setTimeout(() => {
        onSuccess?.();
      }, 800);
    } catch (err: unknown) {
      console.error('Failed to finish setup:', err);
      setErrorTitle('Could not finish setup');
      setIsDuplicateAccount(false);
      setErrorMessage(
        err instanceof Error && err.message
          ? err.message
          : 'Something went wrong while finishing setup. Please try again.'
      );
      return;
    } finally {
      setIsLoading(false);
    }
  };

  const namedProfiles = extraNames
    .map((n, i) => ({ name: n.trim(), index: i }))
    .filter((p) => p.name);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      className="min-h-full bg-white text-slate-900 flex flex-col"
      onClick={() => setOpenDropdown(null)}
    >
      <MockHeader
        rightLabel={step === 0 ? 'Sign In' : 'Help'}
        onRight={onSwitchToSignIn}
      />

      <div className="w-full bg-slate-100 h-1">
        <div className="bg-[#E50914] h-1 transition-all duration-300 ease-out" style={{ width: `${progressFor()}%` }} />
      </div>

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 py-8 sm:py-12 flex flex-col justify-between">
        <AnimatePresence mode="wait">
          {isComplete ? (
            <motion.div key="done" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-center py-16 max-w-xl mx-auto w-full">
              <h3 className="text-2xl font-extrabold">Welcome, {displayName}!</h3>
              <p className="mt-2 text-sm text-slate-500 flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" /> Entering Invenio…
              </p>
            </motion.div>
          ) : step === 0 && !codeSent ? (
            /* STEP 1: CREATE ACCOUNT & PASSWORD — exact mock */
            <motion.section key="s0a" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex flex-col space-y-6 max-w-xl mx-auto w-full" onClick={(e) => e.stopPropagation()}>
              <div className="space-y-2 text-center sm:text-left">
                <span className="text-xs font-bold uppercase tracking-wider text-[#E50914]">Step 1 of 7 • Account</span>
                <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">Create a password to start your membership</h1>
                <p className="text-sm text-slate-500">Just a few more steps and you&apos;re done! We hate paperwork, too.</p>
              </div>

              <form onSubmit={(e) => { e.preventDefault(); handleCreateAccount(); }} className="space-y-4 pt-2">
                {isDuplicateAccount && (
                  <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl flex flex-col gap-2 text-left">
                    <p className="text-xs font-semibold text-red-800 leading-relaxed">{errorMessage ?? 'This email is already associated with an account. Try signing in instead, or sign up with a different email.'}</p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={onSwitchToSignIn}
                        className="px-4 py-2 bg-[#E50914] hover:bg-[#C11119] text-white text-xs font-bold rounded-lg transition-all cursor-pointer"
                      >
                        Sign In instead
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setErrorMessage(null);
                          setErrorTitle(undefined);
                          setIsDuplicateAccount(false);
                        }}
                        className="px-4 py-2 border border-red-200 hover:bg-red-100 text-red-800 text-xs font-bold rounded-lg transition-all cursor-pointer"
                      >
                        Use a different email
                      </button>
                    </div>
                  </div>
                )}
                {infoMessage && !isDuplicateAccount && (
                  <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl">
                    <p className="text-xs font-medium text-emerald-800">{infoMessage}</p>
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-700">First name</label>
                    <input type="text" value={firstName} onChange={(e) => setFirstName(e.target.value)} placeholder="John" required className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#E50914]/20 focus:border-[#E50914] transition-all" />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-700">Last name</label>
                    <input type="text" value={lastName} onChange={(e) => setLastName(e.target.value)} placeholder="Doe" required className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#E50914]/20 focus:border-[#E50914] transition-all" />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700">Email address</label>
                  <input type="email" value={email} onChange={(e) => { setEmail(e.target.value); setIsDuplicateAccount(false); }} placeholder="you@example.com" required className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#E50914]/20 focus:border-[#E50914] transition-all" />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700">Add a password</label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimum 8 characters"
                      required
                      maxLength={72}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#E50914]/20 focus:border-[#E50914] transition-all"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-500 hover:text-slate-800 cursor-pointer flex items-center gap-1"
                    >
                      {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />} {showPassword ? 'Hide' : 'Show'}
                    </button>
                  </div>
                  {/* Clerk-standard live password strength indicator */}
                  <PasswordStrengthMeter strength={passwordStrength} />
                </div>

                <button type="submit" disabled={!validCredentials || isLoading} className="w-full mt-4 py-3 bg-[#E50914] hover:bg-[#C11119] disabled:bg-slate-200 disabled:text-slate-400 text-white font-semibold text-sm rounded-lg shadow-sm hover:shadow transition-all duration-200 flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed">
                  {isLoading && <Loader2 className="w-4 h-4 animate-spin" />} {isLoading ? 'Working…' : 'Next'}
                </button>
              </form>

              <div className="pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                <span>Already have an account?</span>
                <button onClick={onSwitchToSignIn} className="font-semibold text-[#E50914] hover:underline cursor-pointer">Sign In</button>
              </div>
            </motion.section>
          ) : step === 0 && codeSent ? (
            /* STEP 1.5: VERIFY EMAIL CODE — exact mock */
            <motion.section key="s0b" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex flex-col space-y-6 max-w-xl mx-auto w-full" onClick={(e) => e.stopPropagation()}>
              <div className="space-y-2 text-center sm:text-left">
                <span className="text-xs font-bold uppercase tracking-wider text-[#E50914]">Step 1.5 of 7 • Verification</span>
                <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">Verify your email address</h1>
                <p className="text-sm text-slate-500">We sent a 6-digit confirmation code to <span className="font-semibold text-slate-800">{email.trim()}</span>.</p>
              </div>

              <form onSubmit={handleVerify} className="space-y-6 pt-2">
                {infoMessage && (
                  <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl">
                    <p className="text-xs font-medium text-emerald-800">{infoMessage}</p>
                  </div>
                )}
                <OtpBoxes code={code} setCode={setCode} disabled={isLoading} />
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Didn&apos;t receive code?</span>
                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={async () => {
                      if (isLoading) return;
                      if (!isClerkEnabled() || !signUp) {
                        setErrorTitle('Could not resend code');
                        setErrorMessage(AUTH_NOT_CONFIGURED_MESSAGE);
                        return;
                      }
                      setIsLoading(true);
                      setErrorMessage(null);
                      setErrorTitle(undefined);
                      try {
                        const su = signUp as unknown as {
                          prepareEmailAddressVerification?: (opts: { strategy: string }) => Promise<unknown>;
                          verifications?: { sendEmailCode?: () => Promise<unknown> };
                        };
                        if (typeof su.prepareEmailAddressVerification === 'function') {
                          await su.prepareEmailAddressVerification({ strategy: 'email_code' });
                        } else if (su.verifications?.sendEmailCode) {
                          await su.verifications.sendEmailCode();
                        }
                        setInfoMessage('A fresh verification code has been sent.');
                      } catch (err: unknown) {
                        const parsed = parseClerkError(err);
                        setErrorTitle('Could not resend code');
                        setErrorMessage(parsed.firstMessage || 'Could not resend code. Please try again.');
                      } finally {
                        setIsLoading(false);
                      }
                    }}
                    className="text-[#E50914] font-semibold hover:underline cursor-pointer"
                  >
                    Resend code
                  </button>
                </div>
                <div className="flex items-center gap-3 pt-2">
                  <button type="button" onClick={goBack} className="w-1/3 py-3 border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold text-sm rounded-lg transition-all cursor-pointer">
                    Back
                  </button>
                  <button type="submit" disabled={codeString.length !== 6 || isLoading} className="w-2/3 py-3 bg-[#E50914] hover:bg-[#C11119] disabled:bg-slate-200 disabled:text-slate-400 text-white font-semibold text-sm rounded-lg shadow-sm hover:shadow transition-all flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed">
                    {isLoading && <Loader2 className="w-4 h-4 animate-spin" />} Verify & Continue
                  </button>
                </div>
              </form>
            </motion.section>
          ) : step === 1 ? (
            /* STEP 2: PROFILES — exact mock */
            <motion.section key="s1" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex flex-col space-y-6 max-w-2xl mx-auto w-full" onClick={(e) => e.stopPropagation()}>
              <div className="space-y-2 text-center sm:text-left">
                <span className="text-xs font-bold uppercase tracking-wider text-[#E50914]">Step 2 of 7 • Profiles</span>
                <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">Who will be watching?</h1>
                <p className="text-sm text-slate-500">People living in your household can enjoy personalized recommendations. You can add up to 5 secondary profiles (5 normal + 1 kids in total).</p>
              </div>

              <div className="space-y-4 pt-2">
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between">
                  <div className="flex items-center space-x-3">
                    <div className="w-10 h-10 rounded-full bg-[#E50914] text-white flex items-center justify-center font-bold text-sm">
                      {(primaryName || firstName || 'J').trim().charAt(0).toUpperCase()}
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide">Primary Account</p>
                      <p className="text-sm font-bold text-slate-900">{primaryName || firstName || 'John'}</p>
                    </div>
                  </div>
                  <span className="text-xs px-2.5 py-1 bg-emerald-100 text-emerald-800 font-semibold rounded-full">Default</span>
                </div>

                <div className="space-y-3">
                  <div className="flex justify-between items-center">
                    <label className="text-xs font-semibold text-slate-700">Add profiles? ({namedProfiles.length + 1}/{MAX_PROFILES})</label>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-700">Your profile name</label>
                    <input type="text" value={primaryName} onChange={(e) => setPrimaryName(e.target.value)} placeholder={firstName || 'John'} className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#E50914]/20 focus:border-[#E50914]" />
                  </div>
                  <div className="space-y-2.5">
                    {extraNames.map((n, i) => (
                      <div key={i} className="flex items-center gap-2">
                        <span className="text-slate-400 pl-1">+</span>
                        <input
                          type="text"
                          value={n}
                          onChange={(e) => setExtraNames((prev) => prev.map((x, j) => (j === i ? e.target.value : x)))}
                          placeholder="Profile name"
                          className="flex-1 px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#E50914]/20 focus:border-[#E50914]"
                        />
                        <button type="button" onClick={() => setExtraNames((prev) => prev.map((x, j) => (j === i ? '' : x)))} className="p-2.5 text-slate-400 hover:text-red-500 transition-colors cursor-pointer">✕</button>
                      </div>
                    ))}
                  </div>
                  <p className="text-xs text-slate-500 bg-slate-50 px-3 py-2 text-center rounded-lg">Only people who live with you may use your account.</p>
                </div>
              </div>

              <div className="flex items-center gap-3 pt-4 border-t border-slate-100">
                <button type="button" onClick={goBack} className="w-1/3 py-3 border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold text-sm rounded-lg transition-all cursor-pointer">
                  Back
                </button>
                <button type="button" onClick={goNext} disabled={!validProfiles} className="w-2/3 py-3 bg-[#E50914] hover:bg-[#C11119] disabled:bg-slate-200 disabled:text-slate-400 text-white font-semibold text-sm rounded-lg shadow-sm hover:shadow transition-all cursor-pointer disabled:cursor-not-allowed">
                  Next
                </button>
              </div>
            </motion.section>
          ) : step === 2 ? (
            /* STEP 3: KIDS & PARENTAL CONTROLS — exact mock, single kids only (5 normal + 1 kids) */
            <motion.section key="s2" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex flex-col space-y-6 max-w-2xl mx-auto w-full" onClick={(e) => e.stopPropagation()}>
              <div className="space-y-2 text-center sm:text-left">
                <span className="text-xs font-bold uppercase tracking-wider text-[#E50914]">Step 3 of 7 • Kids Settings</span>
                <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">Will there be any kids watching?</h1>
                <p className="text-sm text-slate-500">Choose the one kids profile to enable kid-friendly content filters and safety controls. Only one kids profile is allowed (5 normal + 1 kids).</p>
              </div>

              <div className="space-y-3 pt-2">
                {namedProfiles.length === 0 ? (
                  <div className="p-3.5 border border-slate-200 rounded-xl bg-white">
                    <p className="text-sm text-slate-500">No extra profiles yet — go back to add household members, or continue and we&apos;ll keep one kids profile for you.</p>
                  </div>
                ) : namedProfiles.map(({ name, index }) => (
                  <div key={index} className="p-3.5 border border-slate-200 rounded-xl flex items-center justify-between bg-white hover:border-slate-300 transition-colors">
                    <div className="flex items-center space-x-3">
                      <div className="w-9 h-9 rounded-full bg-slate-100 font-bold text-slate-700 flex items-center justify-center text-xs">{name.charAt(0).toUpperCase()}</div>
                      <span className="text-sm font-semibold text-slate-800">{name}</span>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input
                        type="checkbox"
                        className="sr-only peer"
                        checked={kidsFlags[index]}
                        onChange={() =>
                          setKidsFlags((prev) => {
                            // Single-select: only one kids profile (5 normal + 1 kids).
                            const isActive = prev[index];
                            if (isActive) return prev.map(() => false);
                            return prev.map((_, j) => j === index);
                          })
                        }
                      />
                      <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#E50914]" />
                      <span className="ml-3 text-xs font-medium text-slate-600">Kids Profile</span>
                    </label>
                  </div>
                ))}
                {namedProfiles.length > 0 && (
                  <p className="text-xs text-slate-500">
                    {kidsFlags.some(Boolean)
                      ? '1 kids profile selected — selecting another moves it.'
                      : 'No kids profile selected yet — we&apos;ll keep one for you.'}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-3 pt-4 border-t border-slate-100">
                <button type="button" onClick={goBack} className="w-1/3 py-3 border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold text-sm rounded-lg transition-all cursor-pointer">
                  Back
                </button>
                <button type="button" onClick={goNext} className="w-2/3 py-3 bg-[#E50914] hover:bg-[#C11119] text-white font-semibold text-sm rounded-lg shadow-sm hover:shadow transition-all cursor-pointer">
                  Continue
                </button>
              </div>
            </motion.section>
          ) : step === 3 ? (
            /* STEP 4: PERSONAL DETAILS — exact custom dropdowns */
            <motion.section key="s3" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex flex-col space-y-6 max-w-xl mx-auto w-full" onClick={(e) => e.stopPropagation()}>
              <div className="space-y-2 text-center sm:text-left">
                <span className="text-xs font-bold uppercase tracking-wider text-[#E50914]">Step 4 of 7 • Account Details</span>
                <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">{displayName}, let&apos;s add details to your profile</h1>
                <p className="text-sm text-slate-500">Used for age verification, recommendations, and maturity settings.</p>
              </div>

              <div className="space-y-5 pt-2">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700">Date of Birth</label>
                  <div className="grid grid-cols-3 gap-3">
                    <CustomDropdown
                      id="day"
                      value={dobDay}
                      open={openDropdown === 'day'}
                      onToggle={(e) => { e.stopPropagation(); setOpenDropdown(openDropdown === 'day' ? null : 'day'); }}
                      onSelect={(v) => { setDobDay(v); setOpenDropdown(null); }}
                      options={Array.from({ length: 31 }, (_, i) => `${i + 1}`)}
                      theme="light"
                    />
                    <CustomDropdown
                      id="month"
                      value={dobMonth}
                      open={openDropdown === 'month'}
                      onToggle={(e) => { e.stopPropagation(); setOpenDropdown(openDropdown === 'month' ? null : 'month'); }}
                      onSelect={(v) => { setDobMonth(v); setOpenDropdown(null); }}
                      options={MONTHS}
                      theme="light"
                    />
                    <CustomDropdown
                      id="year"
                      value={dobYear}
                      open={openDropdown === 'year'}
                      onToggle={(e) => { e.stopPropagation(); setOpenDropdown(openDropdown === 'year' ? null : 'year'); }}
                      onSelect={(v) => { setDobYear(v); setOpenDropdown(null); }}
                      options={Array.from({ length: 97 }, (_, i) => `${2026 - i}`)}
                      theme="light"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700">Gender</label>
                  <CustomDropdown
                    id="gender"
                    value={gender}
                    open={openDropdown === 'gender'}
                    onToggle={(e) => { e.stopPropagation(); setOpenDropdown(openDropdown === 'gender' ? null : 'gender'); }}
                    onSelect={(v) => { setGender(v); setOpenDropdown(null); }}
                    options={['Male', 'Female', 'Non-binary', 'Prefer not to say']}
                    theme="light"
                  />
                </div>

                <div className="flex items-center gap-3 pt-4">
                  <button type="button" onClick={goBack} className="w-1/3 py-3 border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold text-sm rounded-lg transition-all cursor-pointer">
                    Back
                  </button>
                  <button type="button" onClick={goNext} disabled={!validDetails} className="w-2/3 py-3 bg-[#E50914] hover:bg-[#C11119] disabled:bg-slate-200 disabled:text-slate-400 text-white font-semibold text-sm rounded-lg shadow-sm hover:shadow transition-all cursor-pointer disabled:cursor-not-allowed">
                    Continue
                  </button>
                </div>
              </div>
            </motion.section>
          ) : step === 4 ? (
            /* STEP 5: CONTENT REGION — searchable country list */
            <motion.section key="s4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex flex-col space-y-6 max-w-3xl mx-auto w-full" onClick={(e) => e.stopPropagation()}>
              <div className="space-y-2 text-center sm:text-left">
                <span className="text-xs font-bold uppercase tracking-wider text-[#E50914]">Step 5 of 7 • Content Region</span>
                <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">Where do you want to watch content from?</h1>
                <p className="text-sm text-slate-500">Search your country — it sets your content region.</p>
              </div>

              <ContentRegionPicker
                embedded
                theme="light"
                currentRegion={contentRegion}
                onSelect={(country) => {
                  const lang = COUNTRY_TO_ONBOARDING_LANGUAGE[country.name] || 'English';
                  setLanguages([lang]);
                  setContentRegion(regionOfCountry(country.name));
                  setSelectedCountryName(country.name);
                  setSelectedCountryIso(country.iso);
                }}
              />

              <div className="flex items-center gap-3 pt-4 border-t border-slate-100">
                <button type="button" onClick={goBack} className="w-1/3 py-3 border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold text-sm rounded-lg transition-all cursor-pointer">
                  Back
                </button>
                <button type="button" onClick={goNext} className="w-2/3 py-3 bg-[#E50914] hover:bg-[#C11119] text-white font-semibold text-sm rounded-lg shadow-sm hover:shadow transition-all cursor-pointer">
                  Next
                </button>
              </div>
            </motion.section>
          ) : step === 5 ? (
            /* STEP 6: PLATFORM INTERFACE LANGUAGE */
            <motion.section key="s5-interface" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex flex-col space-y-6 max-w-3xl mx-auto w-full" onClick={(e) => e.stopPropagation()}>
              <div className="space-y-2 text-center sm:text-left">
                <span className="text-xs font-bold uppercase tracking-wider text-[#E50914]">Step 6 of 7 • Platform Interface Language</span>
                <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">What language do you prefer for the platform interface?</h1>
                <p className="text-sm text-slate-500">
                  Select your preferred language for menus, controls, settings, and navigation.
                </p>
              </div>

              {/* Platform interface languages — light selection panel */}
              <div className="rounded-3xl bg-slate-50 border border-slate-200 p-5 sm:p-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[46vh] overflow-y-auto region-scroll pr-1">
                  {SUPPORTED_INTERFACE_LANGUAGES.map((opt, index) => {
                    const isSelected = interfaceLanguage === opt.name || (opt.code === 'ar' && interfaceLanguage === 'Arabic');
                    const applyLanguage = () => {
                      setInterfaceLanguage(opt.name);
                      if (opt.isRtl) {
                        document.documentElement.dir = 'rtl';
                        document.documentElement.lang = 'ar';
                      } else {
                        document.documentElement.dir = 'ltr';
                        document.documentElement.lang = opt.code;
                      }
                    };
                    return (
                      <motion.button
                        key={opt.code}
                        type="button"
                        initial={{ opacity: 0, y: 14 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.3, delay: index * 0.04, ease: [0.16, 1, 0.3, 1] }}
                        whileTap={{ scale: 0.97 }}
                        onClick={applyLanguage}
                        aria-pressed={isSelected}
                        className={`flex items-center gap-3.5 p-4 rounded-2xl border text-left transition-colors duration-150 cursor-pointer ${
                          isSelected
                            ? 'border-[#E50914] bg-red-500/10 ring-2 ring-[#E50914]/20'
                            : 'border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300'
                        }`}
                      >
                        <span className="text-2xl shrink-0 select-none" aria-hidden="true">{opt.flag}</span>
                        <span className="flex-1 min-w-0">
                          <span className="block text-sm font-bold text-slate-900 tracking-tight truncate">{opt.nativeName}</span>
                          <span className="block text-xs text-slate-500 truncate">{opt.name}</span>
                        </span>
                        {opt.isRtl && (
                          <span className="px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wide bg-amber-100 text-amber-800 border border-amber-200 shrink-0">
                            RTL
                          </span>
                        )}
                        <span
                          className={`w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${
                            isSelected ? 'border-[#E50914] bg-[#E50914] text-white' : 'border-slate-300 bg-white'
                          }`}
                        >
                          {isSelected && <span className="text-[10px] font-bold leading-none">✓</span>}
                        </span>
                      </motion.button>
                    );
                  })}
                </div>
              </div>

              {/* Dynamic RTL information note when Arabic is selected */}
              {(interfaceLanguage === 'Arabic' || interfaceLanguage === 'Arabic (RTL)') && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-800 flex items-center gap-2">
                  <span className="font-bold shrink-0">⇄ RTL Active:</span>
                  <span>The platform interface will adapt to right-to-left layout for Arabic reading and navigation.</span>
                </div>
              )}

              <div className="flex items-center gap-3 pt-4 border-t border-slate-100">
                <button type="button" onClick={goBack} className="w-1/3 py-3 border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold text-sm rounded-lg transition-all cursor-pointer">
                  Back
                </button>
                <button type="button" onClick={goNext} className="w-2/3 py-3 bg-[#E50914] hover:bg-[#C11119] text-white font-semibold text-sm rounded-lg shadow-sm hover:shadow transition-all cursor-pointer">
                  Continue
                </button>
              </div>
            </motion.section>
          ) : (
            /* STEP 7: TASTE — exact mock header + TastePicker grid tuned to languages */
            <motion.section key="s6-taste" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex flex-col space-y-6 max-w-4xl mx-auto w-full" onClick={(e) => e.stopPropagation()}>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-[#E50914]">Step 7 of 7 • Personalized Taste</span>
                  <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">What are you in the mood for?</h1>
                  <p className="text-sm text-slate-500">Pick 3 titles to personalize your home feed recommendations.</p>
                </div>
                <div className="text-right">
                  <span className="text-xs font-bold bg-slate-100 px-3 py-1.5 rounded-full text-slate-700">{favorites.length} / 3 selected</span>
                </div>
              </div>

              <TastePicker
                audience={getAudience(null)}
                favorites={favorites}
                onChange={setFavorites}
                seed={email.trim() || displayName}
                languages={languages}
                countryIso={selectedCountryIso}
                countryName={selectedCountryName}
              />

              <div className="flex items-center justify-between pt-4 border-t border-slate-100">
                <button type="button" onClick={goBack} className="py-3 px-6 border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold text-sm rounded-lg transition-all cursor-pointer">
                  Back
                </button>
                <button
                  type="button"
                  disabled={!validTaste || isLoading}
                  onClick={handleFinish}
                  className={validTaste ? 'py-3 px-8 bg-[#E50914] hover:bg-[#C11119] text-white font-semibold text-sm rounded-lg shadow-sm hover:shadow transition-all cursor-pointer flex items-center gap-2' : 'py-3 px-8 bg-slate-300 text-slate-500 font-semibold text-sm rounded-lg cursor-not-allowed transition-all flex items-center gap-2'}
                >
                  {isLoading && <Loader2 className="w-4 h-4 animate-spin" />} Finish
                </button>
              </div>
            </motion.section>
          )}
        </AnimatePresence>
      </main>

      {/* Glassmorphism Error Pop-up Modal */}
      <GlassmorphismErrorModal
        error={errorMessage}
        title={errorTitle}
        onClose={() => {
          setErrorMessage(null);
          setErrorTitle(undefined);
          // Keep the inline duplicate banner visible so the Sign In shortcut
          // survives closing the modal; it clears on email change or nav.
          if (!isDuplicateAccount) setIsDuplicateAccount(false);
        }}
        actionLabel={isDuplicateAccount ? 'Sign In instead' : undefined}
        onAction={isDuplicateAccount ? onSwitchToSignIn : undefined}
      />
    </motion.div>
  );
}

/* ---------------- Exact mock primitives ---------------- */

function CustomDropdown({ value, open, onToggle, onSelect, options, theme = 'dark' }: {
  value: string; open: boolean; onToggle: (e: React.MouseEvent) => void; onSelect: (v: string) => void; options: string[]; id: string; theme?: 'light' | 'dark';
}) {
  const isLight = theme === 'light';
  return (
    <div className="relative">
      <button
        type="button"
        onClick={onToggle}
        className={`w-full px-3.5 py-2.5 border font-semibold text-sm flex items-center justify-between focus:outline-none focus:ring-2 focus:ring-[#E50914]/20 focus:border-[#E50914] cursor-pointer transition-all duration-150 rounded-xl ${
          isLight
            ? 'bg-white border-slate-300 hover:bg-slate-50 text-slate-900'
            : 'bg-black/60 backdrop-blur-xl border-slate-300/60 hover:bg-black/80 text-white'
        }`}
      >
        <span className={`font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>{value || 'Select'}</span>
        <svg className={`w-4 h-4 transition-transform duration-200 ${open ? 'rotate-180' : ''} ${isLight ? 'text-slate-500' : 'text-white'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
        </svg>
      </button>
      {open && (
        <div className={`absolute left-0 right-0 top-full mt-2 rounded-2xl shadow-[0_16px_50px_rgba(0,0,0,0.95)] z-[9999] max-h-48 overflow-y-auto scrollbar-none p-1.5 animate-fadeIn ${
          isLight
            ? 'bg-white border border-slate-200'
            : 'bg-[#0c0e14]/90 backdrop-blur-2xl border border-white/15'
        }`} onClick={(e) => e.stopPropagation()}>
          <div className="flex flex-col gap-0.5">
            {options.map((o) => {
              const isSelected = o === value;
              return (
                <div
                  key={o}
                  onClick={() => onSelect(o)}
                  className={`px-3 py-2 rounded-xl cursor-pointer text-xs font-semibold transition-all ${
                    isSelected
                      ? 'bg-[#E50914] text-white font-black shadow-md'
                      : isLight
                        ? 'text-slate-700 hover:text-slate-900 hover:bg-slate-100'
                        : 'text-zinc-300 hover:text-white hover:bg-white/10'
                  }`}
                >
                  {o}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function OtpBoxes({ code, setCode, disabled }: { code: string[]; setCode: (c: string[]) => void; disabled?: boolean }) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pastedData = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!pastedData) return;
    const next = [...code];
    for (let i = 0; i < 6; i++) {
      next[i] = pastedData[i] || '';
    }
    setCode(next);
    const nextIdx = Math.min(pastedData.length, 5);
    refs.current[nextIdx]?.focus();
  };

  return (
    <div className="flex items-center justify-between gap-2 sm:gap-3">
      {code.map((digit, i) => (
        <input
          key={i}
          ref={(el) => { refs.current[i] = el; }}
          value={digit}
          onPaste={handlePaste}
          onChange={(e) => {
            const val = e.target.value.replace(/\D/g, '');
            if (val.length > 1) {
              const next = [...code];
              for (let j = 0; j < val.length && i + j < 6; j++) {
                next[i + j] = val[j];
              }
              setCode(next);
              const nextIdx = Math.min(i + val.length, 5);
              refs.current[nextIdx]?.focus();
              return;
            }
            const d = val.slice(-1);
            const next = [...code];
            next[i] = d;
            setCode(next);
            if (d && i < 5) refs.current[i + 1]?.focus();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Backspace' && !code[i] && i > 0) {
              refs.current[i - 1]?.focus();
            }
          }}
          disabled={disabled}
          inputMode="numeric"
          maxLength={6}
          className="w-12 h-12 text-center text-lg font-bold bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#E50914]/30 focus:border-[#E50914] shadow-sm transition-all"
        />
      ))}
    </div>
  );
}

/* ---------------- Sign in — exact light card ---------------- */

function SignInView({
  onBack,
  onSwitchToSignup,
  onSuccess,
}: {
  onBack: () => void;
  onSwitchToSignup: () => void;
  onSuccess?: () => void;
}) {
  const { isLoaded: isSignInLoaded, signIn: legacySignIn, setActive: legacySignInActive } = useSignIn();
  const clerk = useClerk();
  const signIn = legacySignIn || clerk.client?.signIn;
  const setActive = legacySignInActive || clerk.setActive;
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // States for unverified accounts hitting needs_first_factor
  const [needsVerification, setNeedsVerification] = useState(false);
  const [verifyingCode, setVerifyingCode] = useState(false);
  const [code, setCode] = useState<string[]>(['', '', '', '', '', '']);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const codeString = code.join('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim();
    if (!cleanEmail && !password) {
      setError('Please enter your email address and password.');
      return;
    }
    if (!cleanEmail) {
      setError('Please enter your email address.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (!password) {
      setError('Please enter your password.');
      return;
    }
    setLoading(true);
    setError(null);
    setNeedsVerification(false);
    setInfoMessage(null);

    // Fail closed: without Clerk there is no credential checker.
    if (!isClerkEnabled() || !signIn) {
      setError(AUTH_NOT_CONFIGURED_MESSAGE);
      setLoading(false);
      return;
    }

    try {
      const res = (await signIn.create({ identifier: cleanEmail, password })) as unknown as {
        status?: string;
        createdSessionId?: string;
        supportedFirstFactors?: Array<{
          strategy: string;
          emailAddressId?: string;
          phoneNumberId?: string;
          safeIdentifier?: string;
        }>;
      };

      const resolvedStatus =
        res?.status ||
        (signIn as unknown as { status?: string })?.status ||
        (clerk.client?.signIn as unknown as { status?: string })?.status;

      const resolvedSessionId =
        res?.createdSessionId ||
        (signIn as unknown as { createdSessionId?: string })?.createdSessionId ||
        (clerk.client?.signIn as unknown as { createdSessionId?: string })?.createdSessionId ||
        clerk.session?.id;

      if (
        (resolvedStatus === 'complete' || Boolean(resolvedSessionId)) &&
        resolvedSessionId &&
        setActive
      ) {
        await setActive({ session: resolvedSessionId });
        onSuccess?.();
      } else if (resolvedStatus === 'needs_first_factor') {
        // In Clerk, if an account was created but email was never verified with OTP,
        // sign-in pauses at needs_first_factor.
        setNeedsVerification(true);
        setError('This account requires email verification before completing sign-in.');
      } else if (
        resolvedStatus === 'needs_second_factor' ||
        resolvedStatus === 'needs_factor_two'
      ) {
        setError('Two-factor authentication is required for this account.');
      } else {
        setError('Could not complete sign-in. Please check your credentials.');
      }
    } catch (err: unknown) {
      console.warn('Clerk sign-in failed:', err);
      setError(friendlySignInError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleStartVerification = async () => {
    if (!signIn) return;
    setLoading(true);
    setError(null);
    try {
      const supported = signIn as unknown as {
        supportedFirstFactors?: Array<{ strategy: string; emailAddressId?: string }>;
        prepareFirstFactor?: (opts: { strategy: string; emailAddressId: string }) => Promise<unknown>;
      };
      const emailFactor = supported.supportedFirstFactors?.find((f) => f.strategy === 'email_code');
      if (emailFactor && typeof supported.prepareFirstFactor === 'function') {
        await supported.prepareFirstFactor({
          strategy: 'email_code',
          emailAddressId: emailFactor.emailAddressId!,
        });
        setInfoMessage(`We sent a 6-digit confirmation code to ${email.trim()}.`);
      } else {
        setInfoMessage('Enter the 6-digit confirmation code sent to your email.');
      }
      setVerifyingCode(true);
    } catch (err: unknown) {
      console.warn('Clerk prepare first factor failed:', err);
      setVerifyingCode(true);
      setInfoMessage('Enter the 6-digit confirmation code sent to your email.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyFirstFactor = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (codeString.length !== 6) {
      setError('Please enter the complete 6-digit verification code.');
      return;
    }
    if (!signIn) return;
    setLoading(true);
    setError(null);
    try {
      const si = signIn as unknown as {
        attemptFirstFactor: (opts: { strategy: string; code: string }) => Promise<{
          status?: string;
          createdSessionId?: string;
        }>;
      };
      const res = await si.attemptFirstFactor({
        strategy: 'email_code',
        code: codeString,
      });
      const resolvedStatus =
        res?.status ||
        (signIn as unknown as { status?: string })?.status ||
        (clerk.client?.signIn as unknown as { status?: string })?.status;

      const resolvedSessionId =
        res?.createdSessionId ||
        (signIn as unknown as { createdSessionId?: string })?.createdSessionId ||
        (clerk.client?.signIn as unknown as { createdSessionId?: string })?.createdSessionId ||
        clerk.session?.id;

      if (
        (resolvedStatus === 'complete' || Boolean(resolvedSessionId)) &&
        resolvedSessionId &&
        setActive
      ) {
        await setActive({ session: resolvedSessionId });
        onSuccess?.();
      } else {
        setError('Verification could not be completed. Check the code and try again.');
      }
    } catch (err: unknown) {
      console.warn('Clerk attempt first factor failed:', err);
      setError(friendlyVerificationError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleResendFirstFactor = async () => {
    if (!signIn || loading) return;
    setLoading(true);
    setError(null);
    try {
      const supported = signIn as unknown as {
        supportedFirstFactors?: Array<{ strategy: string; emailAddressId?: string }>;
        prepareFirstFactor?: (opts: { strategy: string; emailAddressId: string }) => Promise<unknown>;
      };
      const emailFactor = supported.supportedFirstFactors?.find((f) => f.strategy === 'email_code');
      if (emailFactor && typeof supported.prepareFirstFactor === 'function') {
        await supported.prepareFirstFactor({
          strategy: 'email_code',
          emailAddressId: emailFactor.emailAddressId!,
        });
        setInfoMessage('A fresh verification code has been sent.');
      }
    } catch (err: unknown) {
      console.warn('Resend first factor failed:', err);
      setError('Could not resend code. Please try again in a moment.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="min-h-full bg-white flex flex-col">
      <MockHeader rightLabel="Sign Up" onRight={onSwitchToSignup} />
      <main className="flex-1 max-w-4xl w-full mx-auto px-4 py-8 sm:py-12 flex flex-col justify-center">
        <section className="flex flex-col space-y-6 max-w-xl mx-auto w-full">
          {verifyingCode ? (
            /* First-factor email verification for unverified account */
            <div className="space-y-6">
              <div className="space-y-2 text-center sm:text-left">
                <span className="text-xs font-bold uppercase tracking-wider text-[#E50914]">Verification Required</span>
                <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">Verify your email address</h1>
                <p className="text-sm text-slate-500">
                  Enter the 6-digit verification code to complete signing in with <span className="font-semibold text-slate-800">{email.trim()}</span>.
                </p>
              </div>

              <form onSubmit={handleVerifyFirstFactor} className="space-y-6 pt-2">
                {infoMessage && (
                  <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl">
                    <p className="text-xs font-medium text-emerald-800">{infoMessage}</p>
                  </div>
                )}
                <OtpBoxes code={code} setCode={setCode} disabled={loading} />
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Didn&apos;t receive code?</span>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={handleResendFirstFactor}
                    className="text-[#E50914] font-semibold hover:underline cursor-pointer"
                  >
                    Resend code
                  </button>
                </div>

                <div className="flex items-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setVerifyingCode(false);
                      setError(null);
                    }}
                    className="w-1/3 py-3 border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold text-sm rounded-lg transition-all cursor-pointer"
                  >
                    Back
                  </button>
                  <button
                    type="submit"
                    disabled={codeString.length !== 6 || loading}
                    className="w-2/3 py-3 bg-[#E50914] hover:bg-[#C11119] disabled:bg-slate-200 disabled:text-slate-400 text-white font-semibold text-sm rounded-lg shadow-sm hover:shadow transition-all flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
                  >
                    {loading && <Loader2 className="w-4 h-4 animate-spin" />} Verify & Sign In
                  </button>
                </div>

                {error && (
                  <div className="text-center pt-1">
                    <p role="alert" className="text-xs font-medium text-[#E50914] leading-relaxed animate-fadeIn">
                      {error}
                    </p>
                  </div>
                )}
              </form>
            </div>
          ) : (
            /* Strict Email & Password Sign-in */
            <>
              <div className="space-y-2 text-center sm:text-left">
                <span className="text-xs font-bold uppercase tracking-wider text-[#E50914]">Welcome back • Sign In</span>
                <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">Sign in to your membership</h1>
                <p className="text-sm text-slate-500">Pick up right where you left off.</p>
              </div>
              <form onSubmit={submit} className="space-y-4 pt-2">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700">Email address</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (error) setError(null);
                      if (needsVerification) setNeedsVerification(false);
                    }}
                    placeholder="you@example.com"
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#E50914]/20 focus:border-[#E50914] transition-all"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700">Password</label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (error) setError(null);
                        if (needsVerification) setNeedsVerification(false);
                      }}
                      placeholder="Your password"
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#E50914]/20 focus:border-[#E50914] transition-all"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
                    >
                      {showPassword ? 'Hide' : 'Show'}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full mt-4 py-3 bg-[#E50914] hover:bg-[#C11119] disabled:opacity-60 disabled:cursor-not-allowed text-white font-semibold text-sm rounded-lg shadow-sm hover:shadow transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                  {loading ? 'Signing in…' : 'Sign In'}
                </button>

                {/* Minimalist red colored text below the sign in button and on top of the hr */}
                {error && (
                  <div className="text-center pt-2 space-y-2.5">
                    <p
                      role="alert"
                      className="text-xs font-medium text-[#E50914] leading-relaxed animate-fadeIn"
                    >
                      {error}
                    </p>
                    {needsVerification && (
                      <div className="flex flex-col sm:flex-row items-center justify-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={handleStartVerification}
                          className="w-full sm:w-auto px-4 py-2 bg-[#E50914] hover:bg-[#C11119] text-white text-xs font-semibold rounded-lg transition-all cursor-pointer shadow-sm"
                        >
                          Verify email with code
                        </button>
                        <button
                          type="button"
                          onClick={onSwitchToSignup}
                          className="w-full sm:w-auto px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold rounded-lg transition-all cursor-pointer"
                        >
                          Go to Sign Up
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </form>
            </>
          )}

          <div className="pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <button onClick={onBack} className="font-semibold hover:text-slate-900 cursor-pointer">← Back</button>
            <span>New here? <button onClick={onSwitchToSignup} className="font-semibold text-[#E50914] hover:underline cursor-pointer">Sign up now</button></span>
          </div>
        </section>
      </main>
    </motion.div>
  );
}
