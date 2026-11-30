import { useEffect, useRef, useCallback } from 'react';
import { useAuth } from '@clerk/react';
import { UAParser } from 'ua-parser-js';

export const ANALYTICS_CONSENT_KEY = 'invenio_analytics_consent';
const SESSION_ID_KEY = 'inv_session_id';
const SESSION_END_TOKEN_KEY = 'inv_session_end_token';

/** Analytics is on by default; only an explicit opt-out ("0") disables it. */
export function hasAnalyticsConsent(): boolean {
  try { return localStorage.getItem(ANALYTICS_CONSENT_KEY) !== '0'; } catch { return true; }
}
export function setAnalyticsConsent(value: boolean): void {
  try { localStorage.setItem(ANALYTICS_CONSENT_KEY, value ? '1' : '0'); } catch { /* ignore */ }
}

export function useAnalytics(profileId: string | null, screenName: string) {
  const { userId, getToken } = useAuth();
  const sessionIdRef = useRef<string | null>(
    (() => {
      try { return sessionStorage.getItem(SESSION_ID_KEY); } catch { return null; }
    })()
  );
  const sessionEndTokenRef = useRef<string | null>(
    (() => {
      try { return sessionStorage.getItem(SESSION_END_TOKEN_KEY); } catch { return null; }
    })()
  );
  const screenStartRef = useRef<number>(Date.now());
  const currentScreenRef = useRef<string>(screenName);
  const startingSessionRef = useRef<boolean>(false);

  const authHeaders = useCallback(async (): Promise<Record<string, string> | null> => {
    try {
      const token = await getToken();
      if (!token) return null;
      return {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      };
    } catch {
      return null;
    }
  }, [getToken]);

  const buildSessionPayload = useCallback(() => {
    const parser = new UAParser();
    const r = parser.getResult();
    return {
      ...(sessionIdRef.current ? { sessionId: sessionIdRef.current } : {}),
      profileId,
      userAgent: navigator.userAgent,
      browser: r.browser.name,
      browserVersion: r.browser.version,
      os: r.os.name,
      osVersion: r.os.version,
      deviceType: r.device.type || 'desktop',
      deviceVendor: r.device.vendor,
      deviceModel: r.device.model,
      screenWidth: Math.round(screen.width),
      screenHeight: Math.round(screen.height),
      viewportWidth: Math.round(window.innerWidth),
      viewportHeight: Math.round(window.innerHeight),
      language: navigator.language,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      referrer: document.referrer,
      utmSource: new URLSearchParams(window.location.search).get('utm_source') ?? undefined,
      utmMedium: new URLSearchParams(window.location.search).get('utm_medium') ?? undefined,
      utmCampaign: new URLSearchParams(window.location.search).get('utm_campaign') ?? undefined,
    };
  }, [profileId]);

  const postBatch = useCallback(async (body: Record<string, unknown>) => {
    if (!sessionIdRef.current || !userId) return;
    try {
      const headers = await authHeaders();
      if (!headers) return;
      const serialized = JSON.stringify({ sessionId: sessionIdRef.current, profileId, ...body });
      const res = await fetch('/api/analytics/batch', {
        method: 'POST',
        headers,
        body: serialized,
        ...(serialized.length <= 60_000 ? { keepalive: true } : {}),
      });
      if (res.status === 400 || res.status === 404) {
        sessionIdRef.current = null;
        sessionEndTokenRef.current = null;
        try {
          sessionStorage.removeItem(SESSION_ID_KEY);
          sessionStorage.removeItem(SESSION_END_TOKEN_KEY);
        } catch { /* ignore */ }
      }
    } catch { /* analytics is best-effort */ }
  }, [authHeaders, profileId, userId]);

  // Start authenticated session on mount and attach profileId when it changes
  useEffect(() => {
    if (!hasAnalyticsConsent() || !userId) return;
    if (startingSessionRef.current) return;
    startingSessionRef.current = true;
    const isNew = !sessionIdRef.current;

    (async () => {
      try {
        const headers = await authHeaders();
        if (!headers) return;
        const res = await fetch('/api/analytics/session', {
          method: 'POST',
          headers,
          body: JSON.stringify(buildSessionPayload()),
        });
        if (!res.ok) return;
        const data = await res.json();
        if (data?.sessionId) {
          sessionIdRef.current = data.sessionId;
          try { sessionStorage.setItem(SESSION_ID_KEY, data.sessionId); } catch { /* ignore */ }
          if (typeof data.sessionEndToken === 'string' && data.sessionEndToken) {
            sessionEndTokenRef.current = data.sessionEndToken;
            try { sessionStorage.setItem(SESSION_END_TOKEN_KEY, data.sessionEndToken); } catch { /* ignore */ }
          }
          if (isNew) {
            screenStartRef.current = Date.now();
            await postBatch({
              screenEvents: [{ screen: currentScreenRef.current, enteredAt: screenStartRef.current }],
              activityEvents: [{ type: 'session_start', payload: { screen: currentScreenRef.current } }],
            });
          }
        }
      } catch { /* analytics is best-effort */ } finally {
        startingSessionRef.current = false;
      }
    })();
  }, [userId, profileId, authHeaders, buildSessionPayload, postBatch]);

  // Track screen changes
  useEffect(() => {
    if (!hasAnalyticsConsent() || !userId) return;
    const now = Date.now();
    const prev = currentScreenRef.current;
    if (prev && prev !== screenName && sessionIdRef.current) {
      const duration = Math.max(0, Math.round(now - screenStartRef.current));
      void postBatch({
        screenEvents: [{ screen: prev, enteredAt: screenStartRef.current, exitedAt: now, durationMs: duration }],
        activityEvents: [{ type: 'screen_view', payload: { screen: screenName, previousScreen: prev } }],
      });
    }
    currentScreenRef.current = screenName;
    screenStartRef.current = now;
  }, [screenName, postBatch, userId]);

  // End session on unload using HMAC-signed sessionEndToken so sendBeacon stays authenticated
  useEffect(() => {
    if (!hasAnalyticsConsent()) return;
    const end = () => {
      if (!sessionIdRef.current || !sessionEndTokenRef.current) return;
      const body = JSON.stringify({
        sessionId: sessionIdRef.current,
        sessionEndToken: sessionEndTokenRef.current,
        endedAt: Date.now(),
        durationMs: Math.max(0, Math.round(Date.now() - screenStartRef.current)),
      });
      try {
        navigator.sendBeacon('/api/analytics/session/end', new Blob([body], { type: 'application/json' }));
      } catch { /* analytics is best-effort */ }
    };
    window.addEventListener('pagehide', end);
    return () => window.removeEventListener('pagehide', end);
  }, []);
}
