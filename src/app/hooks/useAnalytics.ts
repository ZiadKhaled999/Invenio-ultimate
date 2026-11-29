import { useEffect, useRef } from 'react';
import { useAuth } from '@clerk/react';
import { UAParser } from 'ua-parser-js';

export const ANALYTICS_CONSENT_KEY = 'invenio_analytics_consent';
export function hasAnalyticsConsent(): boolean {
  try { return localStorage.getItem(ANALYTICS_CONSENT_KEY) === '1'; } catch { return false; }
}
export function setAnalyticsConsent(value: boolean): void {
  try { localStorage.setItem(ANALYTICS_CONSENT_KEY, value ? '1' : '0'); } catch { /* ignore */ }
}

export function useAnalytics(profileId: string | null, screenName: string) {
  const { userId, getToken } = useAuth();
  const sessionIdRef = useRef<string | null>(sessionStorage.getItem('inv_session_id'));
  const screenStartRef = useRef<number>(Date.now());
  const currentScreenRef = useRef<string>(screenName);

  // Start session once
  useEffect(() => {
    if (!hasAnalyticsConsent()) return;
    if (sessionIdRef.current) return;
    const parser = new UAParser();
    const r = parser.getResult();
    const payload = {
      profileId,
      userAgent: navigator.userAgent,
      browser: r.browser.name,
      browserVersion: r.browser.version,
      os: r.os.name,
      osVersion: r.os.version,
      deviceType: r.device.type || 'desktop',
      deviceVendor: r.device.vendor,
      deviceModel: r.device.model,
      screenWidth: screen.width,
      screenHeight: screen.height,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      language: navigator.language,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      referrer: document.referrer,
      utmSource: new URLSearchParams(window.location.search).get('utm_source') ?? undefined,
      utmMedium: new URLSearchParams(window.location.search).get('utm_medium') ?? undefined,
      utmCampaign: new URLSearchParams(window.location.search).get('utm_campaign') ?? undefined,
    };
    (async () => {
      try {
        const token = await getToken();
        const res = await fetch('/api/analytics/session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (data?.sessionId) {
          sessionIdRef.current = data.sessionId;
          sessionStorage.setItem('inv_session_id', data.sessionId);
        }
      } catch {}
    })();
  }, []);

  // Track screen changes
  useEffect(() => {
    if (!hasAnalyticsConsent()) return;
    const now = Date.now();
    const prev = currentScreenRef.current;
    if (prev && prev !== screenName && sessionIdRef.current) {
      const duration = now - screenStartRef.current;
      (async () => {
        try {
          const token = await getToken();
          await fetch('/api/analytics/batch', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({
              sessionId: sessionIdRef.current,
              userId,
              profileId,
              screenEvents: [{ screen: prev, enteredAt: screenStartRef.current, exitedAt: now, durationMs: duration }],
            }),
            keepalive: true,
          });
        } catch {}
      })();
    }
    currentScreenRef.current = screenName;
    screenStartRef.current = now;
  }, [screenName]);

  // End session on unload
  useEffect(() => {
    if (!hasAnalyticsConsent()) return;
    const end = () => {
      if (!sessionIdRef.current) return;
      const body = JSON.stringify({ sessionId: sessionIdRef.current, endedAt: Date.now(), durationMs: Date.now() - screenStartRef.current });
      try {
        navigator.sendBeacon('/api/analytics/session/end', new Blob([body], { type: 'application/json' }));
      } catch {}
    };
    window.addEventListener('pagehide', end);
    return () => window.removeEventListener('pagehide', end);
  }, []);
}