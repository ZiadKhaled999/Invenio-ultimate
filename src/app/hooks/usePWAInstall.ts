import { useEffect, useState, useCallback } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    // 1. Detect standalone mode (already installed as PWA)
    const checkInstalled = () => {
      const isStandaloneMedia = window.matchMedia('(display-mode: standalone)').matches;
      const isNavStandalone = (window.navigator as unknown as { standalone?: boolean }).standalone === true;
      const isDocReferrer = document.referrer.includes('android-app://');
      return isStandaloneMedia || isNavStandalone || isDocReferrer;
    };

    setIsInstalled(checkInstalled());

    // 2. Detect mobile & iOS
    const ua = (typeof window !== 'undefined' ? window.navigator.userAgent : '').toLowerCase();
    const isIOSDevice = /iphone|ipad|ipod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const isMobileDevice =
      /android|iphone|ipad|ipod|iemobile|blackberry|mobile|silk/i.test(ua) ||
      (typeof window !== 'undefined' && (window.innerWidth < 768 || window.matchMedia('(max-width: 768px)').matches));

    setIsIOS(isIOSDevice);
    setIsMobile(isMobileDevice);

    const handleResize = () => {
      setIsMobile(
        /android|iphone|ipad|ipod|iemobile|blackberry|mobile|silk/i.test(ua) ||
        window.innerWidth < 768 ||
        window.matchMedia('(max-width: 768px)').matches
      );
    };
    window.addEventListener('resize', handleResize);

    // 3. Listen for BeforeInstallPromptEvent
    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const install = useCallback(async (): Promise<'accepted' | 'dismissed' | 'ios' | 'unsupported'> => {
    if (deferredPrompt) {
      try {
        await deferredPrompt.prompt();
        const { outcome } = await deferredPrompt.userChoice;
        if (outcome === 'accepted') {
          setIsInstalled(true);
          setDeferredPrompt(null);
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
