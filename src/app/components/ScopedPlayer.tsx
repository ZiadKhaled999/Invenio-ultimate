import React, { useEffect, useRef, useState } from 'react';
import { X, ExternalLink } from 'lucide-react';
import { isAllowedEmbedUrl } from '../../shared/embed-hosts.js';
import {
  getFullscreenElement,
  isFullscreenSupported,
  lockLandscapeOrientation,
  requestElementFullscreen,
  unlockOrientation,
} from '../lib/fullscreenOrientation.js';

interface ScopedPlayerProps {
  embedUrl: string;
  onClose?: () => void;
  onLoad?: () => void;
  /** Saved position in seconds; sent to the player once it reports ready. */
  initialPosition?: number;
  onTime?: (seconds: number) => void;
  onDuration?: (seconds: number) => void;
  onEnded?: () => void;
  /** When true, the parent VideoPlayer owns fullscreen & landscape state. */
  managedFullscreen?: boolean;
  /** True while the parent player container is in native or landscape fullscreen. */
  isFullscreen?: boolean;
}

// Allowlist lives in src/shared/embed-hosts.ts (single source of truth shared
// with the provider stream builders). Do NOT fork a second list here: every
// host a provider emits that is missing there is blocked at playback.

export const BlockedEmbed: React.FC<{ url: string; onClose?: () => void }> = ({ url, onClose }) => (
  <div className="w-full h-full min-h-[240px] sm:min-h-[320px] flex flex-col items-center justify-center gap-3 bg-black text-center p-8" data-testid="player-blocked">
    <p className="text-sm font-bold text-slate-200">This embed host is not allowed.</p>
    <p className="text-xs text-slate-500 break-all max-w-md">{url}</p>
    {onClose && (
      <button
        onClick={onClose}
        className="px-4 py-2 bg-white/10 hover:bg-white/15 text-white text-xs font-bold rounded-xl transition-all"
      >
        Close Player
      </button>
    )}
  </div>
);

export const ScopedPlayer: React.FC<ScopedPlayerProps> = ({
  embedUrl,
  onClose,
  onLoad,
  initialPosition = 0,
  onTime,
  onDuration,
  onEnded,
  managedFullscreen = false,
  isFullscreen = false,
}) => {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const autoFullscreenAttemptedRef = useRef(false);
  const seekSentRef = useRef(false);
  const initialPositionRef = useRef(initialPosition);
  initialPositionRef.current = initialPosition;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const onTimeRef = useRef(onTime);
  onTimeRef.current = onTime;
  const onDurationRef = useRef(onDuration);
  onDurationRef.current = onDuration;
  const onEndedRef = useRef(onEnded);
  onEndedRef.current = onEnded;

  const allowed = isAllowedEmbedUrl(embedUrl);

  const isAnimeEmbed = (() => {
    try {
      const h = new URL(embedUrl).hostname.toLowerCase();
      return h === 'animeembed.com' || h.endsWith('.animeembed.com');
    } catch {
      return false;
    }
  })();

  const [sandboxBlockedMsg, setSandboxBlockedMsg] = useState<string | null>(() => {
    if (!isAnimeEmbed || typeof window === 'undefined') return null;
    try {
      if (window.origin === 'null') {
        return 'Disable sandbox to use this player.';
      }
      if (window.self !== window.top) {
        try {
          if (window.frameElement && (window.frameElement as HTMLIFrameElement).hasAttribute('sandbox')) {
            return 'Disable sandbox to use this player.';
          }
        } catch {
          // Cross-origin parent frame; verify inherited sandbox flag below.
        }
        try {
          document.domain = document.domain;
        } catch (err) {
          if (err && (err as DOMException).name === 'SecurityError') {
            return 'Disable sandbox to use this player.';
          }
        }
      }
    } catch {
      return 'Disable sandbox to use this player.';
    }
    return null;
  });

  const requestAutoFullscreen = React.useCallback(async () => {
    if (managedFullscreen) return;
    if (autoFullscreenAttemptedRef.current) return;
    const el = containerRef.current;
    if (!el || !isFullscreenSupported() || getFullscreenElement()) return;
    autoFullscreenAttemptedRef.current = true;
    const entered = await requestElementFullscreen(el);
    if (entered) {
      await lockLandscapeOrientation();
    } else {
      // A transient user-gesture restriction can reject the first attempt;
      // allow the iframe onLoad handler to retry once.
      autoFullscreenAttemptedRef.current = false;
    }
  }, [managedFullscreen]);

  // Enter native fullscreen as soon as an allowed embed mounts (i.e. when the
  // player screen opens). Exiting fullscreen simply returns to the inline player.
  useEffect(() => {
    if (allowed && !managedFullscreen) {
      void requestAutoFullscreen();
    }
  }, [allowed, managedFullscreen, requestAutoFullscreen]);

  // Unlock orientation when exiting standalone fullscreen or unmounting
  useEffect(() => {
    if (managedFullscreen) return;
    const onFullscreenChange = () => {
      if (getFullscreenElement()) {
        void lockLandscapeOrientation();
      } else {
        unlockOrientation();
      }
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    document.addEventListener('webkitfullscreenchange', onFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', onFullscreenChange);
      unlockOrientation();
    };
  }, [managedFullscreen]);

  // Keyboard listener for Escape key to close player (stale-closure safe via ref)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseRef.current?.();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  // On unmount, neutralize iframe navigation without touching innerHTML
  useEffect(() => {
    return () => {
      try {
        if (iframeRef.current) {
          iframeRef.current.src = 'about:blank';
        }
      } catch {
        /* noop */
      }
    };
  }, []);

  // A new embed URL (e.g. next episode) gets its own resume seek.
  useEffect(() => {
    seekSentRef.current = false;
    setSandboxBlockedMsg((prev) => {
      if (!isAnimeEmbed) return null;
      return prev;
    });
  }, [embedUrl, isAnimeEmbed]);

  // BingeAPI and AnimeEmbed expose postMessage APIs for exact resume seek & progress sync.
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const data = event.data;
      if (!data || typeof data !== 'object') return;
      let host = '';
      try {
        host = new URL(event.origin).hostname.toLowerCase();
      } catch {
        return;
      }

      // AnimeEmbed SDK protocol (channel === 'animeembed', version === 1)
      if (data.channel === 'animeembed' && data.version === 1) {
        if (host !== 'animeembed.com' && !host.endsWith('.animeembed.com')) return;
        const evName = typeof data.event === 'string' ? data.event : '';
        const payload = data.data && typeof data.data === 'object' ? data.data : {};

        if (evName === 'ready') {
          setSandboxBlockedMsg(null);
          if (!seekSentRef.current) {
            seekSentRef.current = true;
            const seconds = initialPositionRef.current;
            if (seconds > 0) {
              try {
                iframeRef.current?.contentWindow?.postMessage(
                  {
                    channel: 'animeembed',
                    version: 1,
                    requestId: 'ae-seek',
                    command: 'seek',
                    data: { time: seconds },
                  },
                  event.origin
                );
              } catch {
                /* noop */
              }
            }
          }
        } else if (evName === 'progress') {
          setSandboxBlockedMsg(null);
          const curTime =
            typeof payload.currentTime === 'number'
              ? payload.currentTime
              : typeof payload.time === 'number'
                ? payload.time
                : null;
          const dur = typeof payload.duration === 'number' ? payload.duration : null;
          if (dur !== null && dur > 0) onDurationRef.current?.(dur);
          if (curTime !== null && curTime >= 0) onTimeRef.current?.(curTime);
        } else if (evName === 'ended') {
          onEndedRef.current?.();
        } else if (evName === 'error') {
          const msg = typeof payload.message === 'string' ? payload.message : '';
          if (msg.toLowerCase().includes('sandbox')) {
            setSandboxBlockedMsg(msg);
          }
        }
        return;
      }

      if (data.source !== 'bingeapi_player') return;
      if (host !== 'bingeapi.st' && !host.endsWith('.bingeapi.st')) return;

      const info = typeof data.info === 'number' ? data.info : null;

      // Commands sent before the player loads are dropped — wait for the
      // first duration/time event, then seek once for this embed.
      if (!seekSentRef.current && (data.event === 'duration' || data.event === 'time')) {
        seekSentRef.current = true;
        const seconds = initialPositionRef.current;
        if (seconds > 0) {
          try {
            iframeRef.current?.contentWindow?.postMessage(
              { source: 'bingeapi_player_command', command: 'seek', value: seconds },
              '*'
            );
          } catch {
            /* noop */
          }
        }
      }

      if (data.event === 'time' && info !== null) onTimeRef.current?.(info);
      else if (data.event === 'duration' && info !== null) onDurationRef.current?.(info);
      else if (data.event === 'ended') onEndedRef.current?.();
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  const containerSizeClass = isFullscreen
    ? 'relative w-full h-full min-h-0 bg-black flex items-center justify-center'
    : 'relative w-full h-[56.25vw] min-h-[240px] sm:h-[75vh] sm:min-h-[500px] bg-black flex items-center justify-center';

  if (!allowed) {
    return (
      <div
        className={containerSizeClass}
        data-testid="player-playing"
      >
        <BlockedEmbed url={embedUrl} onClose={onClose} />
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={containerSizeClass}
      data-testid="player-playing"
    >
      <iframe
        ref={iframeRef}
        key={embedUrl}
        src={embedUrl}
        className="w-full h-full border-0 bg-black"
        referrerPolicy="strict-origin-when-cross-origin"
        allow="autoplay; fullscreen; picture-in-picture"
        allowFullScreen
        onLoad={() => {
          if (!managedFullscreen) {
            void requestAutoFullscreen();
          }
          onLoad?.();
        }}
        data-testid="player-iframe"
      />

      {sandboxBlockedMsg && isAnimeEmbed && typeof window !== 'undefined' && (
        <div
          className="absolute inset-0 z-20 flex flex-wrap items-center justify-center gap-3 bg-black/85 backdrop-blur-md p-6 animate-fadeIn"
          data-testid="player-sandbox-notice"
        >
          <a
            href={window.location.href}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#E50914] hover:bg-[#ff1b26] text-white text-xs sm:text-sm font-bold shadow-[0_6px_24px_rgba(229,9,20,0.45)] transition-all active:scale-95"
          >
            <ExternalLink className="w-4 h-4" />
            <span>Open in New Tab</span>
          </a>
          <button
            type="button"
            onClick={() => setSandboxBlockedMsg(null)}
            className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-slate-200 text-xs sm:text-sm font-semibold transition-all cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Touch-optimized Close Button (minimum 44px target) */}
      <button
        onClick={() => onCloseRef.current?.()}
        className="absolute top-4 right-4 z-30 p-3 h-11 w-11 flex items-center justify-center rounded-full bg-black/60 hover:bg-black/80 text-white hover:text-[#E50914] border border-white/10 active:scale-95 transition-all cursor-pointer shadow-lg"
        title="Close Player"
        aria-label="Close Player"
        data-testid="player-close"
      >
        <X className="w-5 h-5" />
      </button>
    </div>
  );
};

export default ScopedPlayer;
