import React, { Component, useEffect, useRef, useState, type ErrorInfo, type ReactNode, useCallback, useMemo } from 'react';
import { useClerk, useUser } from '@clerk/react';
import { PosterWall } from './PosterWall.js';
import AnimatedText from '../../components/ui/animated-text.js';
import { useSignIn, useSignUp } from '@clerk/react/legacy';
import { AUTH_NOT_CONFIGURED_MESSAGE, isClerkEnabled } from '../lib/clerk.js';
import { motion, AnimatePresence } from 'motion/react';
import { AlertCircle, Eye, EyeOff, Loader2, RefreshCw, X, ArrowRight, ChevronLeft, ChevronRight, Tv, Globe, Languages, Baby } from 'lucide-react';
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
  syncCloudNow,
  writeOnboarding,
} from '../lib/profiles.js';
import { saveSettings } from '../lib/settings.js';
import { markMigrated } from '../lib/migrateToCloud.js';
import { MobilePWAInstallCard } from './MobilePWAInstallCard.js';
import { LegalPage } from './LegalPage.js';
import { LEGAL_DOCUMENTS, type LegalDocId } from '../lib/legalContent.js';
import { DocsPage } from './DocsPage.js';
import { DOCS_DOCUMENTS, type DocsDocId } from '../lib/docsContent.js';
import { updateDocumentSeo, DEFAULT_TITLE, DEFAULT_DESCRIPTION } from '../lib/seo.js';
import { OfflineBanner } from './OfflineBanner.js';
import { HalftoneWordmarkFooter } from './HalftoneWordmarkFooter.js';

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
  const [activeLegalDoc, setActiveLegalDoc] = useState<LegalDocId | null>(null);
  const [activeDocsDoc, setActiveDocsDoc] = useState<DocsDocId | null>(null);

  useEffect(() => {
    if (activeLegalDoc) {
      const doc = LEGAL_DOCUMENTS[activeLegalDoc];
      updateDocumentSeo({
        title: `${doc?.title || 'Legal'} — INVENIO`,
        description: doc?.subtitle || DEFAULT_DESCRIPTION,
        canonicalPath: `/legal/${activeLegalDoc}`,
      });
    } else if (activeDocsDoc) {
      const doc = DOCS_DOCUMENTS[activeDocsDoc];
      updateDocumentSeo({
        title: `${doc?.title || 'Documentation'} — INVENIO`,
        description: doc?.subtitle || DEFAULT_DESCRIPTION,
        canonicalPath: `/docs/${activeDocsDoc}`,
      });
    } else {
      updateDocumentSeo({
        title: DEFAULT_TITLE,
        description: DEFAULT_DESCRIPTION,
        canonicalPath: '/',
      });
    }
  }, [activeLegalDoc, activeDocsDoc]);

  if (activeLegalDoc) {
    return (
      <div key={`auth-legal-screen-${activeLegalDoc}`} className="fixed inset-0 bg-[#000000] z-[99] overflow-y-auto antialiased">
        <OfflineBanner />
        <LegalPage
          activeDoc={activeLegalDoc}
          onSelectDoc={setActiveLegalDoc}
          onBack={() => setActiveLegalDoc(null)}
        />
      </div>
    );
  }

  if (activeDocsDoc) {
    return (
      <div key={`auth-docs-screen-${activeDocsDoc}`} className="fixed inset-0 bg-[#000000] z-[99] overflow-y-auto antialiased">
        <OfflineBanner />
        <DocsPage
          activeDoc={activeDocsDoc}
          onSelectDoc={setActiveDocsDoc}
          onBack={() => setActiveDocsDoc(null)}
        />
      </div>
    );
  }

  return (
    <div key="auth-main-shell" className="fixed inset-0 bg-black z-[99] overflow-y-auto select-none font-['Plus_Jakarta_Sans',sans-serif] text-slate-900 antialiased">
      <OfflineBanner />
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
              onOpenLegal={setActiveLegalDoc}
              onOpenDocs={setActiveDocsDoc}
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
              initialEmail={landingEmail}
              onBack={() => setView('landing')}
              onSwitchToSignup={() => setView('signup')}
              onOpenLegal={setActiveLegalDoc}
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
    <header className="w-full border-b border-slate-200 bg-white/95 backdrop-blur-md sticky top-0 z-50 text-slate-900">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        <div className="flex items-center space-x-2">
          <img src="/invenio-logo-CV1SI3oe.png" alt="Invenio" className="h-7 sm:h-8 object-contain" />
        </div>
        <div className="flex items-center space-x-4 sm:space-x-6">
          <button onClick={onRight} className="text-xs font-semibold text-slate-600 hover:text-slate-900 transition-colors cursor-pointer">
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
      className="fixed inset-0 z-[160] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6 animate-fadeIn select-none"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 8 }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        className="relative w-full max-w-md bg-black/25 backdrop-blur-sm border border-white/5 rounded-2xl p-5 sm:p-6 shadow-xl flex flex-col gap-4 text-left overflow-hidden select-text"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Title */}
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <span className="text-zinc-500 uppercase tracking-widest text-[9px] block">Alert</span>
            <h3 className="text-lg font-bold font-['Plus_Jakarta_Sans',sans-serif] text-zinc-100 tracking-tight">
              {heading}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-full bg-white/5 hover:bg-white/15 border border-white/10 hover:border-white/20 text-zinc-400 hover:text-white flex items-center justify-center transition-all cursor-pointer active:scale-95 shrink-0"
            aria-label="Close notification"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Message */}
        <p className="text-sm text-zinc-200 leading-relaxed font-normal">
          {error}
        </p>

        {/* Duplicate account recommendation */}
        {isDuplicate && (
          <div className="text-xs text-amber-200/90 leading-relaxed">
            <span className="font-semibold text-amber-300">Tip: </span>
            You already have an account with this email. Sign in to continue or use another email.
          </div>
        )}

        {/* Action Buttons */}
        <div className="w-full pt-1">
          {actionLabel && onAction ? (
            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={onAction}
                className="flex-1 py-2.5 px-4 bg-[#E50914] hover:bg-[#C11119] text-white font-bold text-xs uppercase tracking-wider rounded-xl shadow-[0_4px_20px_rgba(229,9,20,0.35)] transition-all active:scale-[0.98] cursor-pointer flex items-center justify-center gap-1.5"
              >
                <span>{actionLabel}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onClose}
                className="py-2.5 px-4 bg-white/5 hover:bg-white/10 border border-white/10 hover:border-white/20 text-zinc-200 font-semibold text-xs uppercase tracking-wider rounded-xl transition-all active:scale-[0.98] cursor-pointer"
              >
                Use another email
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="w-full py-2.5 px-4 bg-[#E50914] hover:bg-[#C11119] text-white font-bold text-xs uppercase tracking-wider rounded-xl shadow-[0_4px_20px_rgba(229,9,20,0.35)] transition-all active:scale-[0.98] cursor-pointer"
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

  // 7. Strategy mismatch (e.g. email code not enabled on account)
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
    return 'Email verification code sign-in is not currently enabled for this account. Please ensure email code authentication is active or create a new account.';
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
    return 'Incorrect verification code. Please check the 6-digit code and try again.';
  }

  // 11. Code expired
  if (codes.some((c) => c.includes('code_expired')) || rawBlob.includes('expired')) {
    return 'Verification code has expired. Please request a fresh code.';
  }

  // 12. Fallback
  if (parsed.firstMessage && !parsed.firstMessage.includes('form_') && !parsed.firstMessage.includes('_id')) {
    return parsed.firstMessage;
  }

  return 'Could not sign in with that email address. Please verify the address or sign up.';
}

/* ---------------- Landing — Redesigned Netflix-style ---------------- */

function LandingView({
  initialEmail,
  onEmailChange,
  onGetStarted,
  onSignIn,
  onOpenLegal,
  onOpenDocs,
}: {
  initialEmail: string;
  onEmailChange: (v: string) => void;
  onGetStarted: (email: string) => void;
  onSignIn: () => void;
  onOpenLegal: (doc: LegalDocId) => void;
  onOpenDocs: (doc: DocsDocId) => void;
}) {
  const [email, setEmail] = useState(initialEmail);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(null);

  const [isCompact, setIsCompact] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  const lastScrollYRef = useRef(0);

  useEffect(() => {
    const scrollContainer = headerRef.current?.closest('.overflow-y-auto') as HTMLElement | null;

    const getScrollTop = () => {
      const elTop = scrollContainer ? scrollContainer.scrollTop : 0;
      const winTop = window.scrollY || document.documentElement.scrollTop || 0;
      return Math.max(elTop, winTop);
    };

    const handleScroll = () => {
      const currentY = getScrollTop();
      const lastY = lastScrollYRef.current;

      if (currentY <= 40) {
        setIsCompact(false);
        lastScrollYRef.current = currentY;
        return;
      }

      const delta = currentY - lastY;
      if (delta > 6) {
        setIsCompact(true);
        lastScrollYRef.current = currentY;
      } else if (delta < -6) {
        setIsCompact(false);
        lastScrollYRef.current = currentY;
      }
    };

    scrollContainer?.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('scroll', handleScroll, { capture: true, passive: true });
    return () => {
      scrollContainer?.removeEventListener('scroll', handleScroll);
      window.removeEventListener('scroll', handleScroll, { capture: true });
    };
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
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }} className="min-h-full flex flex-col bg-[#000000] text-white relative pb-28 sm:pb-8 overflow-x-clip" style={{ position: 'relative', overflowX: 'clip', isolation: 'isolate' }}>
      


      {/* Cinematic ambient background glow & collage */}
      {/* Old background removed, now handled by PosterWall */}

      {/* Header */}
      <header ref={headerRef} className="fixed top-4 left-0 right-0 z-50 flex items-center justify-center bg-transparent pointer-events-none">
        <div
          className={`pointer-events-auto relative flex items-center overflow-hidden rounded-[25px] backdrop-blur-2xl backdrop-saturate-200 transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            isCompact
              ? 'w-[152px] sm:w-[172px] h-11 sm:h-12 px-4 sm:px-5 bg-white/[0.06] border border-white/25 shadow-[0_12px_36px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.3)]'
              : 'w-[90%] h-14 sm:h-[62px] px-5 sm:px-8 bg-white/[0.08] border border-white/20 shadow-[0_14px_44px_rgba(0,0,0,0.3),inset_0_1px_0_rgba(255,255,255,0.25)]'
          }`}
        >
          {/* Left spacer: grows to center logo when compact */}
          <div
            aria-hidden="true"
            className={`basis-0 transition-[flex-grow] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              isCompact ? 'grow' : 'grow-0'
            }`}
          />

          <a
            href="/"
            aria-label="INVENIO Home"
            onClick={(e) => {
              e.preventDefault();
              const scrollContainer = headerRef.current?.closest('.overflow-y-auto') as HTMLElement | null;
              scrollContainer?.scrollTo({ top: 0, behavior: 'smooth' });
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="flex items-center shrink-0 transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] hover:scale-105"
          >
            <img
              src="/invenio-logo-CV1SI3oe.png"
              alt="INVENIO"
              width="128"
              height="32"
              className={`w-auto object-contain transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                isCompact ? 'h-5 sm:h-6' : 'h-7 sm:h-8'
              }`}
            />
          </a>

          {/* Right spacer: balances left spacer when compact, pushes controls right when expanded */}
          <div
            aria-hidden="true"
            className="grow basis-0 transition-[flex-grow] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
          />

          <div
            aria-hidden={isCompact}
            className={`flex items-center overflow-hidden transition-all ease-[cubic-bezier(0.22,1,0.36,1)] ${
              isCompact
                ? 'max-w-0 opacity-0 scale-90 blur-[4px] pointer-events-none duration-300'
                : 'max-w-[460px] opacity-100 scale-100 blur-0 pointer-events-auto duration-500 delay-75'
            }`}
          >
            <div className="flex items-center gap-4 sm:gap-6 shrink-0 whitespace-nowrap pl-2">
              <nav aria-label="Primary Navigation" className="hidden sm:flex items-center gap-5 text-xs sm:text-sm font-semibold text-zinc-200/90">
                <a href="/movies" tabIndex={isCompact ? -1 : undefined} onClick={(e) => { e.preventDefault(); onGetStarted(email || ''); }} className="hover:text-white transition-colors">
                  Movies
                </a>
                <a href="/tv" tabIndex={isCompact ? -1 : undefined} onClick={(e) => { e.preventDefault(); onGetStarted(email || ''); }} className="hover:text-white transition-colors">
                  TV Series
                </a>
                <a href="/search" tabIndex={isCompact ? -1 : undefined} onClick={(e) => { e.preventDefault(); onGetStarted(email || ''); }} className="hover:text-white transition-colors">
                  Search
                </a>
              </nav>
              <button
                type="button"
                tabIndex={isCompact ? -1 : undefined}
                onClick={onSignIn}
                className="px-5 py-2 bg-[#E50914] hover:bg-[#C11119] text-white text-xs font-bold rounded-full transition-colors cursor-pointer shadow-[0_2px_14px_rgba(229,9,20,0.45)]"
              >
                Sign In
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full">
      {/* Hero Section with Poster Wall & Full Hero Scrim Coverage */}
      <section aria-label="Hero" className="w-full min-h-[620px] sm:min-h-[720px] md:min-h-[840px] pt-20 sm:pt-24 flex flex-col justify-center items-center relative z-10 text-center overflow-hidden" style={{ position: 'relative' }}>
        <PosterWall seed={trendingItems} />
        <div className="relative z-20 flex w-full max-w-5xl flex-1 flex-col items-center justify-center px-4 py-14 sm:py-20">
          <div className="flex w-full max-w-2xl flex-col items-center gap-5 sm:gap-6">
            <h1 className="max-w-2xl">
              <AnimatedText
                as="span"
                text="Entertainment for every moment"
                className="block text-4xl sm:text-5xl md:text-6xl font-black text-white tracking-tight leading-tight"
                animationType="letters"
                staggerDelay={0.025}
                duration={0.6}
              />
            </h1>

            <AnimatedText
              as="p"
              text="No membership or payment required. Enter your email to start streaming."
              className="block max-w-xl text-base sm:text-lg text-zinc-300 font-normal leading-relaxed"
              animationType="words"
              delay={0.35}
              staggerDelay={0.035}
              duration={0.5}
            />

            <form onSubmit={submit} className="flex flex-col sm:flex-row gap-3 pt-1 max-w-xl mx-auto w-full">
              <div className="flex-1 space-y-1 text-left">
                <input
                  type="email"
                  value={email}
                  onChange={(e) => { setEmail(e.target.value); setEmailError(null); }}
                  placeholder="Email address"
                  aria-label="Email address"
                  autoComplete="email"
                  className="w-full px-4 py-4 bg-black/70 border border-white/25 rounded-xl text-sm text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#E50914]/50 focus:border-[#E50914] transition-all shadow-inner backdrop-blur-md"
                />
              </div>
              <button type="submit" className="px-8 py-4 bg-[#E50914] hover:bg-[#C11119] text-white font-bold text-sm uppercase tracking-wider rounded-xl shadow-[0_4px_25px_rgba(229,9,20,0.5)] transition-all duration-200 cursor-pointer flex items-center justify-center gap-2 shrink-0 group">
                <span>Get Started</span>
                <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
              </button>
            </form>
          </div>
        </div>
      </section>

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
          <h2 className="text-xl sm:text-2xl font-black text-white tracking-tight">Trending Movies &amp; TV Series Now</h2>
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
                    alt={`${item.title} poster`}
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

      {/* What makes INVENIO different — staggered path layout */}
      <section className="relative w-full py-12 sm:py-16 bg-black text-white font-['Plus_Jakarta_Sans',Inter,system-ui,sans-serif] overflow-hidden z-10">
        {/* Horizontal ruled lines backdrop + edge fade scrims */}
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none opacity-[0.08]"
          style={{
            backgroundImage: 'linear-gradient(#ffffff 1px, transparent 1px)',
            backgroundSize: '100% 32px',
            marginTop: '4px',
          }}
        />
        <div aria-hidden="true" className="from-black pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r" />
        <div aria-hidden="true" className="from-black pointer-events-none absolute inset-y-0 right-0 w-1/3 bg-gradient-to-l" />

        <div className="max-w-7xl mx-auto w-full px-6 sm:px-8 relative z-10">
          <h2 className="text-[24px] font-bold tracking-[-0.02em] mb-10 sm:mb-14 text-white m-0">
            What makes INVENIO different from traditional streaming apps?
          </h2>

          <div className="relative w-full max-w-[1000px] mx-auto flex flex-col space-y-6 md:space-y-0 md:block h-auto md:h-[940px]">
            {/* Animated dashed path linking the 4 step cards on desktop */}
            <svg
              className="absolute top-0 left-0 w-full h-full pointer-events-none hidden md:block z-0"
              viewBox="0 0 1000 940"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <motion.path
                d="M 290 150 C 500 150, 550 270, 710 270 C 850 270, 500 350, 290 450 C 290 600, 550 720, 750 720"
                stroke="currentColor"
                className="text-neutral-700"
                strokeWidth="2"
                strokeDasharray="8 6"
                fill="none"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
                initial={{ strokeDashoffset: 0 }}
                animate={{ strokeDashoffset: -140 }}
                transition={{ duration: 3, repeat: Infinity, ease: 'linear' }}
              />
            </svg>

            {/* Card 01 — Stream on any screen */}
            <article className="relative w-full md:w-[300px] md:absolute md:top-0 md:left-[12%] md:rotate-[6deg] hover:md:rotate-0 transition-transform duration-300 hover:z-30 hover:scale-[1.03]">
              <div className="bg-neutral-900/95 p-2 rounded-[25px] border border-neutral-800 shadow-[0_18px_45px_rgba(0,0,0,0.65)]">
                <div className="mb-4 mt-1 flex items-center justify-center">
                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72" className="w-[38px] h-[38px] drop-shadow-[0_2px_10px_rgba(229,9,20,0.4)]" aria-hidden="true">
                    {/* TV Body & Stand — Primary Red (#E50914) */}
                    <path fill="#E50914" d="M47 59H25c-1.381 0-2.5-1.119-2.5-2.5S23.619 54 25 54h22c1.381 0 2.5 1.119 2.5 2.5S48.381 59 47 59z M56 15c3.309 0 6 2.691 6 6v24c0 3.309-2.691 6-6 6H16c-3.309 0-6-2.691-6-6V21c0-3.309 2.691-6 6-6H56z" />
                    {/* Inner Screen Line Accent — Secondary White (#FFFFFF) */}
                    <rect x="14" y="19" width="44" height="28" rx="2.5" fill="none" stroke="#FFFFFF" strokeWidth="1.2" strokeOpacity="0.35" />
                    {/* Cinema Play Icon — Secondary White (#FFFFFF) */}
                    <polygon points="32,26.5 42.5,33 32,39.5" fill="#FFFFFF" />
                  </svg>
                </div>
                <div className="bg-[#E50914]/10 border border-[#E50914]/20 rounded-[17px] p-4 flex flex-col relative overflow-hidden">
                  <span className="text-[#E50914] text-3xl font-semibold tabular-nums mb-3">01</span>
                  <h3 className="text-[20px] font-semibold mb-[10px] text-neutral-100 leading-snug m-0">Stream on any screen</h3>
                  <p className="text-neutral-300 text-sm leading-relaxed m-0 tracking-[-0.01em]">
                    Watch seamlessly across your phone, tablet, laptop, and smart TV browsers with multi-source stream failover, sandboxed cinema player, and fast HD video mirrors.
                  </p>
                </div>
              </div>
            </article>

            {/* Card 02 — Regional discovery & languages */}
            <article className="relative w-full md:w-[300px] md:absolute md:top-[120px] md:right-[12%] md:-rotate-[6deg] hover:md:rotate-0 transition-transform duration-300 hover:z-30 hover:scale-[1.03]">
              <div className="bg-neutral-900/95 p-2 rounded-[25px] border border-neutral-800 shadow-[0_18px_45px_rgba(0,0,0,0.65)]">
                <div className="mb-4 mt-1 flex items-center justify-center">
                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 50 50" className="w-[38px] h-[38px] drop-shadow-[0_2px_10px_rgba(229,9,20,0.4)]" aria-hidden="true">
                    {/* Globe Continents — Primary Red (#E50914) */}
                    <path fill="#E50914" d="M 25 1 C 19.82 1 15.550781 4.95 15.050781 10 C 12.970781 10 11 9.9657031 11 13.095703 C 11 13.245703 11.029609 13.404922 11.099609 13.544922 C 11.729609 14.794922 11.860547 15.804922 11.810547 16.294922 C 9.6405469 15.634922 6.9196875 16.800703 6.1796875 17.720703 C 5.8996875 18.060703 5.8291406 18.399453 5.8691406 18.689453 C 5.5991406 19.189453 4.7396094 20.360234 4.0996094 21.240234 C 1.3596094 24.950234 0.6028125 26.323281 1.3828125 27.363281 C 1.4928125 27.503281 1.6327344 27.613594 1.8027344 27.683594 C 5.9327344 29.393594 5.9190625 31.399844 6.0390625 33.339844 C 6.1190625 34.849844 6.2299219 36.729766 8.6699219 37.509766 C 9.3499219 37.849766 9.5104688 40.059375 9.2304688 41.859375 C 9.1804687 42.169375 9.2702344 42.479219 9.4902344 42.699219 C 13.460234 46.949219 14.379453 46.800391 14.939453 46.400391 C 15.579453 46.370391 17.796719 46.798437 19.136719 47.148438 C 22.516719 48.028438 23.647266 48.329609 24.197266 47.349609 C 24.247266 47.259609 24.31625 47.119219 24.40625 46.949219 C 24.76625 46.249219 25.819531 44.359453 26.769531 43.689453 C 27.869531 43.899453 31.800938 46.000391 33.960938 47.150391 C 36.320937 48.410391 37.190859 48.860938 37.630859 48.960938 C 37.750859 48.990937 37.87 49 38 49 C 39.11 49 40.4 48.026953 43.25 45.626953 C 43.37 45.526953 43.46 45.447969 43.5 45.417969 C 43.72 45.247969 43.880156 44.967266 43.910156 44.697266 C 43.980156 44.137266 43.629766 43.69625 43.009766 42.90625 C 42.729766 42.55625 42.520625 41.800469 42.390625 41.480469 C 42.540625 40.650469 44.194922 37.554063 45.294922 35.664062 C 47.874922 31.194063 48.345781 30.334922 47.675781 29.544922 C 47.585781 29.434922 47.465937 29.343203 47.335938 29.283203 C 44.765937 28.103203 44.420859 23.660156 44.380859 22.160156 C 44.770859 21.970156 45.231875 21.824531 45.671875 21.644531 C 47.251875 20.994531 47.782891 20.760391 47.962891 20.150391 C 48.932891 16.830391 49.572266 13.526953 46.822266 12.376953 C 45.892266 11.996953 44.579688 12.135703 42.179688 12.595703 C 41.309688 12.755703 40.42 13.170469 39.75 13.230469 L 37.880859 10.439453 C 37.690859 10.169453 37.380781 10 37.050781 10 L 34.949219 10 C 34.449219 4.95 30.18 1 25 1 z M 17.5 27 C 18.88 27 20 28.12 20 29.5 C 20 30.88 18.88 32 17.5 32 C 16.12 32 15 30.88 15 29.5 C 15 28.12 16.12 27 17.5 27 z" />
                    {/* Location Marker Pin — Secondary White (#FFFFFF) */}
                    <path fill="#FFFFFF" fillRule="evenodd" d="M 25 3 C 29.41 3 33 6.59 33 11 C 33 15.67 27.15 23.630625 25 26.390625 C 22.21 22.770625 17 15.15 17 11 C 17 6.59 20.59 3 25 3 z M 25 7 C 22.802706 7 21 8.8027056 21 11 C 21 13.197294 22.802706 15 25 15 C 27.197294 15 29 13.197294 29 11 C 29 8.8027056 27.197294 7 25 7 z M 25 9 C 26.116414 9 27 9.8835859 27 11 C 27 12.116414 26.116414 13 25 13 C 23.883586 13 23 12.116414 23 11 C 23 9.8835859 23.883586 9 25 9 z" />
                  </svg>
                </div>
                <div className="bg-blue-500/10 border border-blue-500/20 rounded-[17px] p-4 flex flex-col relative overflow-hidden">
                  <span className="text-blue-400 text-3xl font-semibold tabular-nums mb-3">02</span>
                  <h3 className="text-[20px] font-semibold mb-[10px] text-neutral-100 leading-snug m-0">Regional discovery & languages</h3>
                  <p className="text-neutral-300 text-sm leading-relaxed m-0 tracking-[-0.01em]">
                    Discover world cinema with curated country filters, multi-language subtitle tracks, and full bilingual support in English and Arabic with native RTL mode.
                  </p>
                </div>
              </div>
            </article>

            {/* Card 03 — Install as a Web App */}
            <article className="relative w-full md:w-[300px] md:absolute md:top-[455px] md:left-[12%] md:rotate-[6deg] hover:md:rotate-0 transition-transform duration-300 hover:z-30 hover:scale-[1.03]">
              <div className="bg-neutral-900/95 p-2 rounded-[25px] border border-neutral-800 shadow-[0_18px_45px_rgba(0,0,0,0.65)]">
                <div className="mb-4 mt-1 flex items-center justify-center">
                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" className="w-[38px] h-[38px] drop-shadow-[0_2px_10px_rgba(229,9,20,0.4)]" aria-hidden="true">
                    {/* Browser Window Body & Header Frame — Primary Red (#E50914) */}
                    <path fill="#E50914" d="M9,15h35v-3c0-2.76-2.24-5-5-5H9c-2.76,0-5,2.24-5,5v24c0,2.76,2.24,5,5,5h30c2.76,0,5-2.24,5-5V17H9c-0.55,0-1-0.45-1-1S8.45,15,9,15z" />
                    {/* Browser URL Search Bar & Window Control Buttons — Secondary White (#FFFFFF) */}
                    <path fill="#FFFFFF" d="M23,10h15c0.553,0,1,0.447,1,1s-0.447,1-1,1H23c-0.553,0-1-0.447-1-1S22.447,10,23,10z M16.5,9.5c0.828,0,1.5,0.672,1.5,1.5s-0.672,1.5-1.5,1.5S15,11.828,15,11S15.672,9.5,16.5,9.5z M10.5,9.5c0.828,0,1.5,0.672,1.5,1.5s-0.672,1.5-1.5,1.5S9,11.828,9,11S9.672,9.5,10.5,9.5z" />
                  </svg>
                </div>
                <div className="bg-purple-500/10 border border-purple-500/20 rounded-[17px] p-4 flex flex-col relative overflow-hidden">
                  <span className="text-purple-400 text-3xl font-semibold tabular-nums mb-3">03</span>
                  <h3 className="text-[20px] font-semibold mb-[10px] text-neutral-100 leading-snug m-0">Install as a Web App</h3>
                  <p className="text-neutral-300 text-sm leading-relaxed m-0 tracking-[-0.01em]">
                    Install Invenio directly as an offline-ready Progressive Web App (PWA) on iOS, Android, or desktop with instant launch and custom folder collections.
                  </p>
                </div>
              </div>
            </article>

            {/* Card 04 — Create profiles for kids */}
            <article className="relative w-full md:w-[300px] md:absolute md:top-[575px] md:right-[10%] md:-rotate-[6deg] hover:md:rotate-0 transition-transform duration-300 hover:z-30 hover:scale-[1.03]">
              <div className="bg-neutral-900/95 p-2 rounded-[25px] border border-neutral-800 shadow-[0_18px_45px_rgba(0,0,0,0.65)]">
                <div className="mb-4 mt-1 flex items-center justify-center">
                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 72" className="w-[38px] h-[38px] drop-shadow-[0_2px_10px_rgba(229,9,20,0.4)]" aria-hidden="true">
                    {/* Kids Profiles Silhouettes — Primary Red (#E50914) */}
                    <path fill="#E50914" d="M 26.865234 15.035156 C 26.605766 15.050453 26.345656 15.115781 26.097656 15.238281 C 25.105058 15.728823 23.592449 17.088502 22.939453 19.40625 C 21.736298 17.422995 19.277502 16.95853 17.917969 17.033203 C 16.822969 17.091203 15.991109 18.018281 16.037109 19.113281 C 16.083109 20.208281 17.025422 21.075344 18.107422 21.027344 C 18.139634 21.025618 18.584896 21.020523 18.984375 21.15625 C 12.917416 22.74071 8.1228619 27.802112 7.0507812 34.119141 C 5.3607813 34.999141 4.2402344 36.76 4.2402344 38.75 C 4.2402344 41.28 6.0492187 43.399141 8.4492188 43.869141 C 11.139219 49.459141 16.72 53 23 53 C 27.11 53 30.910547 51.489375 33.810547 48.859375 C 33.390547 48.319375 33.019922 47.750156 32.669922 47.160156 C 31.009922 46.410156 29.629922 45.179922 28.669922 43.669922 C 28.635922 43.702922 28.601406 43.736531 28.566406 43.769531 C 27.025406 45.243531 25.152 46 23 46 C 20.66 46 18.649297 45.109375 17.029297 43.359375 C 16.279297 42.539375 16.330625 41.279297 17.140625 40.529297 C 17.960625 39.779297 19.220703 39.830625 19.970703 40.640625 C 20.830703 41.580625 21.77 42 23 42 C 24.23 42 25.169297 41.580625 26.029297 40.640625 C 26.379297 40.260625 26.850078 40.049766 27.330078 40.009766 C 27.270078 39.599766 27.240234 39.18 27.240234 38.75 C 27.240234 38.45 27.249063 38.149375 27.289062 37.859375 C 27.257062 37.847375 27.225359 37.834313 27.193359 37.820312 C 26.493359 37.516313 26 36.813 26 36 C 26 34.9 26.9 34 28 34 C 28.18 34 28.349766 34.020313 28.509766 34.070312 C 29.019766 33.190313 29.690469 32.400469 30.480469 31.730469 C 31.150469 29.200469 32.300078 26.869844 33.830078 24.839844 C 31.827786 23.025266 29.360991 21.714141 26.662109 21.074219 C 26.876499 19.450204 27.796021 18.869262 27.871094 18.824219 C 28.861094 18.333219 29.266344 17.134531 28.777344 16.144531 C 28.409844 15.402781 27.643641 14.989266 26.865234 15.035156 z M 53.865234 15.035156 C 53.605719 15.050453 53.345906 15.115781 53.097656 15.238281 C 52.105058 15.728823 50.592449 17.088502 49.939453 19.40625 C 48.735353 17.422995 46.275067 16.95853 44.917969 17.033203 C 43.822969 17.091203 42.991109 18.018281 43.037109 19.113281 C 43.082109 20.208281 43.988422 21.075344 45.107422 21.027344 C 45.140097 21.025624 45.582224 21.020042 45.980469 21.154297 C 39.912574 22.738825 35.120806 27.799942 34.048828 34.117188 C 32.356828 34.995188 31.234375 36.759047 31.234375 38.748047 C 31.234375 41.281047 33.048313 43.399047 35.445312 43.873047 C 38.140312 49.458047 43.719 53 50 53 C 56.281 53 61.859687 49.458047 64.554688 43.873047 C 66.952688 43.399047 68.765625 41.281047 68.765625 38.748047 C 68.765625 36.759047 67.644172 34.995188 65.951172 34.117188 C 64.85919 27.677101 59.8977 22.548518 53.662109 21.072266 C 53.876943 19.449626 54.796049 18.869246 54.871094 18.824219 C 55.861094 18.333219 56.266344 17.134531 55.777344 16.144531 C 55.409844 15.402781 54.643781 14.989266 53.865234 15.035156 z" />
                    {/* Facial Features (Eyes & Smiles) — Secondary White (#FFFFFF) */}
                    <path fill="#FFFFFF" d="M 18 34 C 19.1 34 20 34.9 20 36 C 20 37.1 19.1 38 18 38 C 16.9 38 16 37.1 16 36 C 16 34.9 16.9 34 18 34 z" />
                    <circle cx="28" cy="36" r="2" fill="#FFFFFF" />
                    <path fill="#FFFFFF" d="M 28.566406 43.769531 C 27.025406 45.243531 25.152 46 23 46 C 20.66 46 18.649297 45.109375 17.029297 43.359375 C 16.279297 42.539375 16.330625 41.279297 17.140625 40.529297 C 17.960625 39.779297 19.220703 39.830625 19.970703 40.640625 C 20.830703 41.580625 21.77 42 23 42 C 24.23 42 25.169297 41.580625 26.029297 40.640625 C 26.379297 40.260625 26.850078 40.049766 27.330078 40.009766 Z" />
                    <path fill="#FFFFFF" d="M 45 34 C 46.105 34 47 34.895 47 36 C 47 37.105 46.105 38 45 38 C 43.895 38 43 37.105 43 36 C 43 34.895 43.895 34 45 34 z" />
                    <path fill="#FFFFFF" d="M 55 34 C 56.105 34 57 34.895 57 36 C 57 37.105 56.105 38 55 38 C 53.895 38 53 37.105 53 36 C 53 34.895 53.895 34 55 34 z" />
                    <path fill="#FFFFFF" d="M 45.582031 40.001953 C 46.093281 40.022953 46.596203 40.238531 46.970703 40.644531 C 47.833703 41.581531 48.769 42 50 42 C 51.231 42 52.165297 41.582531 53.029297 40.644531 C 53.777297 39.833531 55.041469 39.779297 55.855469 40.529297 C 56.667469 41.277297 56.719703 42.543469 55.970703 43.355469 C 54.353703 45.110469 52.345 46 50 46 C 47.655 46 45.645297 45.109469 44.029297 43.355469 C 43.280297 42.543469 43.332531 41.277297 44.144531 40.529297 C 44.551031 40.154297 45.070781 39.980953 45.582031 40.001953 z" />
                  </svg>
                </div>
                <div className="bg-orange-500/10 border border-orange-500/20 rounded-[17px] p-4 flex flex-col relative overflow-hidden">
                  <span className="text-orange-400 text-3xl font-semibold tabular-nums mb-3">04</span>
                  <h3 className="text-[20px] font-semibold mb-[10px] text-neutral-100 leading-snug m-0">Create profiles for kids</h3>
                  <p className="text-neutral-300 text-sm leading-relaxed m-0 tracking-[-0.01em]">
                    Send children on adventures with dedicated kids profiles, PIN protection, maturity rating limits, and age-appropriate curated feeds.
                  </p>
                </div>
              </div>
            </article>
          </div>
        </div>
      </section>

      {/* Frequently Asked Questions Section — Minimalist single-open animated accordion */}
      <section aria-labelledby="faq-heading" className="w-full px-6 sm:px-8 lg:px-12 py-12 relative z-10">
        <div className="w-full">
          <h2 id="faq-heading" className="text-[24px] font-bold tracking-[-0.02em] mb-8 text-white">
            Frequently Asked Questions
          </h2>

          <div className="border-t border-white/[0.1]">
            {[
              {
                q: 'What is INVENIO?',
                a: 'INVENIO is a next-generation media discovery and streaming hub that aggregates movies, TV series, cast filmographies, and multi-provider HLS playback mirrors in a fast, ad-free Progressive Web App.',
              },
              {
                q: 'Is INVENIO free to use without a subscription?',
                a: 'Yes. INVENIO requires no membership fees or payment details. Simply verify your email address to sync household profiles, custom watchlists, and playback history across devices.',
              },
              {
                q: 'Can I create safe Kids profiles with PIN protection?',
                a: 'Yes. INVENIO supports multiple household profiles including dedicated Kids Mode feeds restricted to family-friendly ratings and protected by an optional profile PIN.',
              },
              {
                q: 'Can I install INVENIO as an app on my phone or desktop?',
                a: 'Yes. INVENIO is an installable Progressive Web App (PWA) compatible with iOS Safari, Android Chrome, and desktop browsers for a full-screen cinema experience.',
              },
            ].map((faq, idx) => {
              const isOpen = openFaqIndex === idx;
              const panelId = `faq-panel-${idx}`;
              const triggerId = `faq-trigger-${idx}`;
              return (
                <div key={faq.q} className="border-b border-white/[0.1]">
                  <button
                    id={triggerId}
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    onClick={() => setOpenFaqIndex((prev) => (prev === idx ? null : idx))}
                    className="group w-full py-5 sm:py-6 flex items-center justify-between gap-6 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/40 rounded-sm"
                  >
                    <div className="flex items-baseline gap-4 sm:gap-5 min-w-0">
                      <span
                        className={`text-xs font-mono tabular-nums transition-colors duration-200 shrink-0 ${
                          isOpen ? 'text-[#E50914]' : 'text-zinc-600 group-hover:text-zinc-400'
                        }`}
                      >
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span
                        className={`text-[16px] sm:text-[18px] font-medium tracking-[-0.01em] transition-colors duration-200 ${
                          isOpen ? 'text-white' : 'text-zinc-300 group-hover:text-white'
                        }`}
                      >
                        {faq.q}
                      </span>
                    </div>

                    <motion.span
                      aria-hidden="true"
                      animate={{ rotate: isOpen ? 45 : 0 }}
                      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                      className={`shrink-0 w-7 h-7 rounded-full flex items-center justify-center transition-colors duration-200 ${
                        isOpen ? 'text-white bg-white/[0.08]' : 'text-zinc-500 group-hover:text-white'
                      }`}
                    >
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.75"
                        strokeLinecap="round"
                        className="w-4 h-4"
                      >
                        <line x1="12" y1="5" x2="12" y2="19" />
                        <line x1="5" y1="12" x2="19" y2="12" />
                      </svg>
                    </motion.span>
                  </button>

                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div
                        id={panelId}
                        role="region"
                        aria-labelledby={triggerId}
                        key="answer"
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{
                          height: { duration: 0.36, ease: [0.22, 1, 0.36, 1] },
                          opacity: { duration: 0.24, ease: [0.22, 1, 0.36, 1] },
                        }}
                        className="overflow-hidden"
                      >
                        <motion.p
                          initial={{ y: -6 }}
                          animate={{ y: 0 }}
                          exit={{ y: -6 }}
                          transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                          className="ps-9 sm:ps-10 pe-8 pb-6 text-sm sm:text-[15px] text-zinc-400 leading-relaxed w-full"
                        >
                          {faq.a}
                        </motion.p>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        </div>
      </section>
      </main>

      {/* Interactive Halftone Wordmark Footer */}
      <HalftoneWordmarkFooter
        wordmark="INVENIO"
        label="INVENIO"
        meta="© 2026 INVENIO"
        disclosure="Invenio is an automated search index and metadata aggregator. No media files are hosted or stored."
        className="mt-6 relative z-10"
        columns={[
          {
            title: 'Account',
            links: [
              { label: 'Sign In', onClick: onSignIn },
              { label: 'Get Started', onClick: () => onGetStarted(email.trim()) },
            ],
          },
          {
            title: 'Legal',
            links: [
              { label: 'Privacy Policy', onClick: () => onOpenLegal('privacy') },
              { label: 'Terms of Service', onClick: () => onOpenLegal('terms-of-service') },
              { label: 'Terms and Conditions', onClick: () => onOpenLegal('terms-and-conditions') },
              { label: 'DMCA', onClick: () => onOpenLegal('dmca') },
            ],
          },
          {
            title: 'Guides',
            links: [
              {
                label: 'Public Lists Guide',
                href: '/docs/public-lists',
                onClick: () => onOpenDocs('public-lists'),
              },
              {
                label: 'Remixing & Privacy',
                href: '/docs/remixing-and-privacy',
                onClick: () => onOpenDocs('remixing-and-privacy'),
              },
            ],
          },
        ]}
      />

      {/* Sticky Mobile PWA Install Card — Only visible on mobile devices */}
      <MobilePWAInstallCard />

      {/* Shared glassmorphism alert — same design as the duplicate-account error */}
      <GlassmorphismErrorModal
        error={emailError}
        title="Invalid email"
        onClose={() => setEmailError(null)}
      />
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
      const profiles = buildHousehold({
        primaryName: displayName,
        extraNames,
        kidsFlags,
      });

      const tastePerProfile = new Map<string, string[]>();
      profiles.forEach((profile, index) => {
        const picks = index === 0 ? favorites : favorites.slice(0, index === 2 ? 5 : 3);
        tastePerProfile.set(profile.id, picks);
        try {
          localStorage.setItem(`invenio_profile_taste:${profile.id}`, JSON.stringify(picks));
        } catch {
          // Taste seeding is best-effort.
        }
      });

      const enrichedProfiles = profiles.map((p) => ({
        ...p,
        tasteFavorites: tastePerProfile.get(p.id) ?? favorites,
      }));
      const saved = saveProfiles(enrichedProfiles);
      setActiveProfile(saved[0]);

      writeOnboarding({
        dob: `${dobYear}-${dobMonth}-${dobDay}`,
        gender,
        languages,
        interfaceLanguage,
        contentRegion,
        contentCountry: selectedCountryName,
        countryIso: selectedCountryIso,
        favorites,
        completedAt: new Date().toISOString(),
      });

      saveSettings({
        interfaceLanguage,
        contentRegion,
        contentCountry: selectedCountryName,
        countryIso: selectedCountryIso,
      });

      if (pendingSessionId && setActive) {
        try {
          await setActive({ session: pendingSessionId });
        } catch (e) {
          console.warn('Clerk session activation:', e);
        }
      }

      // Push onboarding, household profiles, and settings right after activation
      // and wait for it to settle so switching devices immediately finds all profiles.
      // (Snapshot sync is upsert-only; it can never remove another device's profiles.)
      const synced = await syncCloudNow();
      if (synced) {
        markMigrated();
      }

      // Access comes from the Clerk session activated above — never from a
      // client-side flag. onSuccess lets App reload the household profiles.
      setIsComplete(true);
      setTimeout(() => {
        onSuccess?.();
      }, 600);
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
                <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">Create a password for your free account</h1>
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
                <p className="text-sm text-slate-500">People living in your household can enjoy personalized recommendations. You can add up to 5 secondary profiles.</p>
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
            /* STEP 3: KIDS & PARENTAL CONTROLS — strictly optional, user-driven */
            <motion.section key="s2" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex flex-col space-y-6 max-w-2xl mx-auto w-full" onClick={(e) => e.stopPropagation()}>
              <div className="space-y-2 text-center sm:text-left">
                <span className="text-xs font-bold uppercase tracking-wider text-[#E50914]">Step 3 of 7 • Kids Settings</span>
                <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">Will there be any kids watching?</h1>
                <p className="text-sm text-slate-500">Enable Kids Profile for any household member who needs kid-friendly content filters and safety controls, or skip if no kids will be watching.</p>
              </div>

              <div className="space-y-3 pt-2">
                {namedProfiles.length === 0 ? (
                  <div className="p-3.5 border border-slate-200 rounded-xl bg-white">
                    <p className="text-sm text-slate-500">No extra profiles added — go back if you want to add household members, or continue without a kids profile.</p>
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
                          setKidsFlags((prev) => prev.map((flag, j) => (j === index ? !flag : flag)))
                        }
                      />
                      <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#E50914]" />
                      <span className="ml-3 text-xs font-medium text-slate-600">Kids Profile</span>
                    </label>
                  </div>
                ))}
                {namedProfiles.length > 0 && (() => {
                  const selectedKidsCount = namedProfiles.filter(({ index }) => kidsFlags[index]).length;
                  return (
                    <p className="text-xs text-slate-500">
                      {selectedKidsCount > 0
                        ? `${selectedKidsCount} kids ${selectedKidsCount === 1 ? 'profile' : 'profiles'} selected with kid-friendly filters.`
                        : 'No kids profiles selected — you can continue without one.'}
                    </p>
                  );
                })()}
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

/* ---------------- Sign in — passwordless email OTP ---------------- */

function SignInView({
  initialEmail = '',
  onBack,
  onSwitchToSignup,
  onOpenLegal,
  onSuccess,
}: {
  initialEmail?: string;
  onBack: () => void;
  onSwitchToSignup: () => void;
  onOpenLegal: (doc: LegalDocId) => void;
  onSuccess?: () => void;
}) {
  const { signIn: legacySignIn, setActive: legacySignInActive } = useSignIn();
  const clerk = useClerk();
  const signIn = legacySignIn || clerk.client?.signIn;
  const setActive = legacySignInActive || clerk.setActive;

  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [passwordFallback, setPasswordFallback] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Passwordless Email OTP verification state
  const [verifyingCode, setVerifyingCode] = useState(false);
  const [code, setCode] = useState<string[]>(['', '', '', '', '', '']);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);

  const codeString = code.join('');

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setError('Please enter your email address.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Please enter a valid email address.');
      return;
    }

    setLoading(true);
    setError(null);
    setInfoMessage(null);

    // Fail closed: without Clerk there is no credential/OTP issuer.
    if (!isClerkEnabled() || !signIn) {
      setError(AUTH_NOT_CONFIGURED_MESSAGE);
      setLoading(false);
      return;
    }

    try {
      const si = (clerk.client?.signIn || signIn) as unknown as {
        create: (opts: { identifier: string }) => Promise<{
          status?: string;
          createdSessionId?: string;
          supportedFirstFactors?: Array<{
            strategy: string;
            emailAddressId?: string;
            safeIdentifier?: string;
          }>;
          prepareFirstFactor?: (opts: { strategy: string; emailAddressId: string }) => Promise<unknown>;
          attemptFirstFactor?: (opts: { strategy: string; password?: string; code?: string }) => Promise<{
            status?: string;
            createdSessionId?: string;
          }>;
        }>;
        supportedFirstFactors?: Array<{
          strategy: string;
          emailAddressId?: string;
          safeIdentifier?: string;
        }>;
        status?: string;
        createdSessionId?: string;
        prepareFirstFactor?: (opts: { strategy: string; emailAddressId: string }) => Promise<unknown>;
        attemptFirstFactor?: (opts: { strategy: string; password?: string; code?: string }) => Promise<{
          status?: string;
          createdSessionId?: string;
        }>;
      };

      // If Clerk Dashboard only allows password and user already entered it in fallback mode
      if (passwordFallback) {
        if (!password) {
          setError('Please enter your password.');
          return;
        }
        await si.create({ identifier: cleanEmail });
        const attemptTarget = (clerk.client?.signIn || si) as typeof si;
        const pwRes = await attemptTarget.attemptFirstFactor?.({
          strategy: 'password',
          password,
        });
        const pwStatus =
          pwRes?.status ||
          (clerk.client?.signIn as unknown as { status?: string })?.status;
        const pwSessionId =
          pwRes?.createdSessionId ||
          (clerk.client?.signIn as unknown as { createdSessionId?: string })?.createdSessionId;

        if (pwStatus === 'complete' && pwSessionId && setActive) {
          await setActive({ session: pwSessionId });
          onSuccess?.();
          return;
        }
        setError('Sign-in could not be completed. Please check your password and try again.');
        return;
      }

      const res = await si.create({ identifier: cleanEmail });
      const liveSignIn = (clerk.client?.signIn || res || si) as typeof si;

      const resolvedStatus =
        res?.status ||
        liveSignIn?.status ||
        (signIn as unknown as { status?: string })?.status;

      const resolvedSessionId =
        res?.createdSessionId ||
        (liveSignIn as unknown as { createdSessionId?: string })?.createdSessionId ||
        (signIn as unknown as { createdSessionId?: string })?.createdSessionId;

      if (resolvedStatus === 'complete' && resolvedSessionId && setActive) {
        await setActive({ session: resolvedSessionId });
        onSuccess?.();
        return;
      }

      const factors =
        res?.supportedFirstFactors ||
        (liveSignIn as unknown as { supportedFirstFactors?: Array<{ strategy: string; emailAddressId?: string }> })?.supportedFirstFactors ||
        si.supportedFirstFactors;

      const emailFactor = factors?.find((f) => f.strategy === 'email_code' && Boolean(f.emailAddressId));

      if (!emailFactor?.emailAddressId) {
        const supportsPassword = Boolean(factors?.some((f) => f.strategy === 'password'));
        if (supportsPassword) {
          setPasswordFallback(true);
          setInfoMessage(
            'Email OTP sign-in is currently disabled in your Clerk Dashboard (only password sign-in is active). Enter your password below, or enable "Sign-in with email verification code" in Clerk.'
          );
          return;
        }
        setError('Email verification code sign-in is not enabled on this Clerk instance. Enable "Sign-in with email verification code" in Clerk Dashboard or sign up.');
        return;
      }

      const prepareOwner =
        typeof res?.prepareFirstFactor === 'function'
          ? res
          : typeof liveSignIn?.prepareFirstFactor === 'function'
            ? liveSignIn
            : si;

      if (typeof prepareOwner.prepareFirstFactor !== 'function') {
        setError('Email verification code sign-in is not available for this account. Please ensure email code authentication is enabled or sign up.');
        return;
      }

      await prepareOwner.prepareFirstFactor({
        strategy: 'email_code',
        emailAddressId: emailFactor.emailAddressId,
      });

      setCode(['', '', '', '', '', '']);
      setVerifyingCode(true);
      setResendCooldown(30);
      setInfoMessage(`We sent a 6-digit one-time code to ${cleanEmail}.`);
    } catch (err: unknown) {
      console.warn('Clerk passwordless sign-in failed:', err);
      setError(friendlySignInError(err));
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
    if (!isClerkEnabled() || !signIn) {
      setError(AUTH_NOT_CONFIGURED_MESSAGE);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const si = (clerk.client?.signIn || signIn) as unknown as {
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
        (clerk.client?.signIn as unknown as { status?: string })?.status ||
        (signIn as unknown as { status?: string })?.status;

      const resolvedSessionId =
        res?.createdSessionId ||
        (clerk.client?.signIn as unknown as { createdSessionId?: string })?.createdSessionId ||
        (signIn as unknown as { createdSessionId?: string })?.createdSessionId ||
        clerk.session?.id;

      // Fail closed: require complete status + real session ID
      if (resolvedStatus === 'complete' && resolvedSessionId && setActive) {
        await setActive({ session: resolvedSessionId });
        onSuccess?.();
      } else if (
        resolvedStatus === 'needs_second_factor' ||
        resolvedStatus === 'needs_factor_two'
      ) {
        setError('Additional two-factor verification is required for this account.');
      } else {
        setError('Verification could not be completed. Check the 6-digit code and try again.');
      }
    } catch (err: unknown) {
      console.warn('Clerk OTP verification failed:', err);
      setError(friendlyVerificationError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleResendFirstFactor = async () => {
    if (!signIn || loading || resendCooldown > 0) return;
    setLoading(true);
    setError(null);
    try {
      const supported = (clerk.client?.signIn || signIn) as unknown as {
        supportedFirstFactors?: Array<{ strategy: string; emailAddressId?: string }>;
        prepareFirstFactor?: (opts: { strategy: string; emailAddressId: string }) => Promise<unknown>;
      };
      const factors =
        supported.supportedFirstFactors ||
        (signIn as unknown as { supportedFirstFactors?: Array<{ strategy: string; emailAddressId?: string }> })?.supportedFirstFactors;
      const emailFactor = factors?.find((f) => f.strategy === 'email_code' && Boolean(f.emailAddressId));

      if (emailFactor?.emailAddressId && typeof supported.prepareFirstFactor === 'function') {
        await supported.prepareFirstFactor({
          strategy: 'email_code',
          emailAddressId: emailFactor.emailAddressId,
        });
        setResendCooldown(30);
        setCode(['', '', '', '', '', '']);
        setInfoMessage(`A fresh 6-digit code was sent to ${email.trim()}.`);
      } else {
        setError('Session expired. Go back and re-enter your email to receive a fresh code.');
      }
    } catch (err: unknown) {
      console.warn('Resend OTP failed:', err);
      setError('Could not resend verification code. Please try again in a moment.');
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
            /* Step 2: 6-Digit Email OTP Verification */
            <div className="space-y-6">
              <div className="space-y-2 text-center sm:text-left">
                <span className="text-xs font-bold uppercase tracking-wider text-[#E50914]">One-Time Passcode</span>
                <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">Enter your verification code</h1>
                <p className="text-sm text-slate-500">
                  Enter the 6-digit code sent to <span className="font-semibold text-slate-800">{email.trim()}</span> to sign in without a password.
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
                  <span>Didn&apos;t receive the code?</span>
                  <button
                    type="button"
                    disabled={loading || resendCooldown > 0}
                    onClick={handleResendFirstFactor}
                    className={`font-semibold transition-colors ${
                      resendCooldown > 0
                        ? 'text-slate-400 cursor-not-allowed'
                        : 'text-[#E50914] hover:underline cursor-pointer'
                    }`}
                  >
                    {resendCooldown > 0 ? `Resend code (${resendCooldown}s)` : 'Resend code'}
                  </button>
                </div>

                <div className="flex items-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setVerifyingCode(false);
                      setCode(['', '', '', '', '', '']);
                      setError(null);
                      setInfoMessage(null);
                    }}
                    className="w-1/3 py-3 border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold text-sm rounded-lg transition-all cursor-pointer"
                  >
                    Change email
                  </button>
                  <button
                    type="submit"
                    disabled={codeString.length !== 6 || loading}
                    className="w-2/3 py-3 bg-[#E50914] hover:bg-[#C11119] disabled:bg-slate-200 disabled:text-slate-400 text-white font-semibold text-sm rounded-lg shadow-sm hover:shadow transition-all flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
                  >
                    {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                    {loading ? 'Verifying…' : 'Verify & Sign In'}
                  </button>
                </div>
              </form>
            </div>
          ) : (
            /* Step 1: Passwordless Email Address Entry (with automatic password fallback if Clerk OTP isn't enabled) */
            <>
              <div className="space-y-2 text-center sm:text-left">
                <span className="text-xs font-bold uppercase tracking-wider text-[#E50914]">
                  {passwordFallback ? 'Account Sign In' : 'Passwordless Sign In'}
                </span>
                <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">Sign in with your email</h1>
                <p className="text-sm text-slate-500">
                  {passwordFallback
                    ? 'Enter your account password below to continue.'
                    : 'No password needed. Enter your email address and we\u2019ll send a 6-digit one-time verification code to your inbox.'}
                </p>
              </div>
              <form onSubmit={submit} className="space-y-4 pt-2">
                {infoMessage && (
                  <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl">
                    <p className="text-xs font-medium text-amber-900 leading-relaxed">{infoMessage}</p>
                  </div>
                )}

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700">Email address</label>
                  <input
                    type="email"
                    autoComplete="email"
                    autoFocus
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (passwordFallback) {
                        setPasswordFallback(false);
                        setPassword('');
                        setInfoMessage(null);
                      }
                      if (error) setError(null);
                    }}
                    placeholder="you@example.com"
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#E50914]/20 focus:border-[#E50914] transition-all"
                  />
                </div>

                {passwordFallback && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-semibold text-slate-700">Password</label>
                      <button
                        type="button"
                        onClick={() => {
                          setPasswordFallback(false);
                          setPassword('');
                          setInfoMessage(null);
                          setError(null);
                        }}
                        className="text-xs font-semibold text-[#E50914] hover:underline cursor-pointer"
                      >
                        Try OTP instead
                      </button>
                    </div>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        autoFocus
                        value={password}
                        onChange={(e) => {
                          setPassword(e.target.value);
                          if (error) setError(null);
                        }}
                        placeholder="Enter your password"
                        className="w-full px-3.5 py-2.5 pr-10 bg-slate-50 border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#E50914]/20 focus:border-[#E50914] transition-all"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full mt-2 py-3 bg-[#E50914] hover:bg-[#C11119] disabled:opacity-60 disabled:cursor-not-allowed text-white font-semibold text-sm rounded-lg shadow-sm hover:shadow transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                  {loading
                    ? passwordFallback
                      ? 'Signing in…'
                      : 'Sending code…'
                    : passwordFallback
                      ? 'Sign In'
                      : 'Send verification code'}
                </button>
              </form>
            </>
          )}

          <div className="pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <button onClick={onBack} className="font-semibold hover:text-slate-900 cursor-pointer">← Back</button>
            <span>New here? <button onClick={onSwitchToSignup} className="font-semibold text-[#E50914] hover:underline cursor-pointer">Sign up now</button></span>
          </div>

          <div className="pt-2 flex flex-wrap items-center justify-center sm:justify-start gap-x-4 gap-y-1.5 text-[11px] text-slate-400">
            <button type="button" onClick={() => onOpenLegal('privacy')} className="hover:text-slate-700 underline underline-offset-2 cursor-pointer">
              Privacy Policy
            </button>
            <button type="button" onClick={() => onOpenLegal('terms-of-service')} className="hover:text-slate-700 underline underline-offset-2 cursor-pointer">
              Terms of Service
            </button>
            <button type="button" onClick={() => onOpenLegal('terms-and-conditions')} className="hover:text-slate-700 underline underline-offset-2 cursor-pointer">
              Terms &amp; Conditions
            </button>
            <button type="button" onClick={() => onOpenLegal('dmca')} className="hover:text-slate-700 underline underline-offset-2 cursor-pointer">
              DMCA
            </button>
          </div>
        </section>
      </main>

      {/* Shared glassmorphism alert — same design as the duplicate-account error */}
      <GlassmorphismErrorModal
        error={error}
        title="Sign In Alert"
        onClose={() => setError(null)}
      />
    </motion.div>
  );
}
