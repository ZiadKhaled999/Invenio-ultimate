import { ClerkProvider } from '@clerk/react';
import { Component, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.js';
import './index.css';
import {
  AUTH_NOT_CONFIGURED_MESSAGE,
  getClerkPublishableKey,
  isClerkEnabled,
} from './app/lib/clerk.js';

// Suppress ResizeObserver loop completed with undelivered notifications warnings
if (typeof window !== 'undefined') {
  window.addEventListener('error', (e) => {
    if (e.message && e.message.includes('ResizeObserver')) {
      e.stopImmediatePropagation();
    }
  });
}

// Auto-register PWA service worker
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  registerSW({
    immediate: true,
    onRegisteredSW(_swUrl, r) {
      if (r) {
        setInterval(() => {
          r.update();
        }, 60 * 60 * 1000);
      }
    },
    onRegisterError(error) {
      console.warn('[PWA] Service Worker registration failed:', error);
    },
  });
}


/**
 * Fail-closed crash guard: if Clerk (or anything above App) throws during
 * boot — e.g. auth misconfigured — show why instead of a blank page.
 * This never grants access; it only explains the outage.
 */
class BootErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error('[boot] App failed to mount:', error);
  }

  render() {
    if (this.state.failed) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#080b12] text-slate-200 p-6 relative overflow-hidden font-['Plus_Jakarta_Sans',system-ui,sans-serif]">
          <div className="absolute -top-32 -left-32 w-80 h-80 bg-red-600/15 rounded-full blur-3xl pointer-events-none" />
          <div className="absolute -bottom-32 -right-32 w-80 h-80 bg-slate-500/10 rounded-full blur-3xl pointer-events-none" />
          <div className="relative w-full max-w-md bg-slate-950/80 backdrop-blur-2xl border border-white/15 rounded-3xl p-7 shadow-[0_24px_70px_rgba(0,0,0,0.85),inset_0_1px_0_0_rgba(255,255,255,0.15)] flex flex-col items-center text-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-red-500/15 border border-red-500/30 flex items-center justify-center text-[#E50914] shadow-[0_0_24px_rgba(229,9,20,0.25)]">
              <svg className="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
            </div>
            <div className="space-y-1">
              <h1 className="text-xl font-bold text-white tracking-tight">Invenio failed to start</h1>
              <p className="text-xs text-slate-400">System initialization interrupted</p>
            </div>
            <div className="w-full bg-white/[0.04] border border-white/[0.08] backdrop-blur-md rounded-2xl p-4 text-xs text-slate-300 leading-relaxed text-left">
              {AUTH_NOT_CONFIGURED_MESSAGE}
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function AuthNotConfigured() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[#080b12] text-slate-200 p-6 relative overflow-hidden font-['Plus_Jakarta_Sans',system-ui,sans-serif]">
      <div className="absolute -top-32 -left-32 w-80 h-80 bg-red-600/15 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-32 -right-32 w-80 h-80 bg-slate-500/10 rounded-full blur-3xl pointer-events-none" />
      <div className="relative w-full max-w-md bg-slate-950/80 backdrop-blur-2xl border border-white/15 rounded-3xl p-7 shadow-[0_24px_70px_rgba(0,0,0,0.85),inset_0_1px_0_0_rgba(255,255,255,0.15)] flex flex-col items-center text-center gap-4">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/[0.06] border border-white/10 text-[11px] font-semibold text-slate-300 tracking-wider uppercase">
          <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
          <span>Configuration Required</span>
        </div>
        <div className="w-14 h-14 rounded-2xl bg-red-500/15 border border-red-500/30 flex items-center justify-center text-[#E50914] shadow-[0_0_24px_rgba(229,9,20,0.25)]">
          <svg className="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
          </svg>
        </div>
        <div className="space-y-1">
          <h1 className="text-xl font-bold text-white tracking-tight">Authentication is not configured</h1>
          <p className="text-xs text-slate-400">Environment keys missing or incomplete</p>
        </div>
        <div className="w-full bg-white/[0.04] border border-white/[0.08] backdrop-blur-md rounded-2xl p-4 text-xs text-slate-300 leading-relaxed text-left">
          {AUTH_NOT_CONFIGURED_MESSAGE}
        </div>
      </div>
    </div>
  );
}

const root = createRoot(document.getElementById('root')!);

function markBooted(): void {
  // Tells the inline boot watchdog in index.html that the app mounted, and
  // re-arms its one-shot recovery for a future stale-cache incident.
  (window as unknown as { __invenioBooted?: boolean }).__invenioBooted = true;
  try {
    sessionStorage.removeItem('invenio_boot_recovery');
  } catch {
    // Storage can be unavailable (private mode / sandboxed iframe) — ignore.
  }
}

if (isClerkEnabled()) {
  root.render(
    <BootErrorBoundary>
      <ClerkProvider
        publishableKey={getClerkPublishableKey() as string}
        afterSignOutUrl="/"
      >
        <App />
      </ClerkProvider>
    </BootErrorBoundary>
  );
  markBooted();
} else {
  if (import.meta.env.DEV) {
    console.warn(
      '[auth] Missing/invalid VITE_CLERK_PUBLISHABLE_KEY — rendering fail-closed notice instead of the app.'
    );
  }
  // Fail closed: no key means no provider, and without a provider there is
  // no real session — so the app must not render at all (previously it
  // rendered without auth and the signup flow faked verification).
  root.render(<AuthNotConfigured />);
  markBooted();
}
