import { useEffect, useState, useCallback } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

// Module-level store so `beforeinstallprompt` captured before sign-in
// remains available to components mounted later (e.g. PlatformSettingsScreen).
let sharedDeferredPrompt: BeforeInstallPromptEvent | null = null;
let sharedInstalled = false;
const listeners = new Set<() => void>();

function checkStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const isStandaloneMedia = window.matchMedia?.('(display-mode: standalone)')?.matches ?? false;
  const isNavStandalone = (window.navigator as unknown as { standalone?: boolean }).standalone === true;
  const isDocReferrer = document.referrer?.includes('android-app://') ?? false;
  return isStandaloneMedia || isNavStandalone || isDocReferrer;
}

if (typeof window !== 'undefined') {
  sharedInstalled = checkStandalone();

  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    sharedDeferredPrompt = e as BeforeInstallPromptEvent;
    listeners.forEach((fn) => fn());
  });

  window.addEventListener('appinstalled', () => {
    sharedInstalled = true;
    sharedDeferredPrompt = null;
    listeners.forEach((fn) => fn());
  });
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(sharedDeferredPrompt);
  const [isInstalled, setIsInstalled] = useState<boolean>(() => sharedInstalled || checkStandalone());
  const [isIOS, setIsIOS] = useState(false);
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const sync = () => {
      setDeferredPrompt(sharedDeferredPrompt);
      setIsInstalled(sharedInstalled || checkStandalone());
    };
    listeners.add(sync);
    sync();

    const ua = (typeof window !== 'undefined' ? window.navigator.userAgent : '').toLowerCase();
    const isIOSDevice = /iphone|ipad|ipod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const computeMobile = () =>
      /android|iphone|ipad|ipod|iemobile|blackberry|mobile|silk/i.test(ua) ||
      window.innerWidth < 768 ||
      window.matchMedia('(max-width: 768px)').matches;

    setIsIOS(isIOSDevice);
    setIsMobile(computeMobile());

    const handleResize = () => setIsMobile(computeMobile());
    window.addEventListener('resize', handleResize);

    return () => {
      listeners.delete(sync);
      window.removeEventListener('resize', handleResize);
    };
  }, []);

  const install = useCallback(async (): Promise<'accepted' | 'dismissed' | 'ios' | 'unsupported'> => {
    const promptEvt = sharedDeferredPrompt || deferredPrompt;
    if (promptEvt) {
      try {
        await promptEvt.prompt();
        const { outcome } = await promptEvt.userChoice;
        if (outcome === 'accepted') {
          sharedInstalled = true;
          sharedDeferredPrompt = null;
          setIsInstalled(true);
          setDeferredPrompt(null);
          listeners.forEach((fn) => fn());
        }
        return outcome;
      } catch (err) {
        console.warn('[PWA] Prompt error:', err);
        return 'unsupported';
      }
    }

    if (isIOS) {
      return 'ios';
    }

    return 'unsupported';
  }, [deferredPrompt, isIOS]);

  return {
    isInstallable: !!deferredPrompt,
    isInstalled,
    isIOS,
    isMobile,
    install,
    deferredPrompt,
  };
}
