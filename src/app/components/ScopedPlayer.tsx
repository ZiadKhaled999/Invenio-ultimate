import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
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
  }, [embedUrl]);

  // BingeAPI exposes a postMessage API: commands in, playback events out.
  // This is the only way to get an exact position out of a cross-origin embed.
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const data = event.data;
      if (!data || data.source !== 'bingeapi_player') return;
      try {
        const host = new URL(event.origin).hostname.toLowerCase();
        if (host !== 'bingeapi.st' && !host.endsWith('.bingeapi.st')) return;
      } catch {
        return;
      }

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
        allow="autoplay; fullscreen"
        allowFullScreen
        onLoad={() => {
          if (!managedFullscreen) {
            void requestAutoFullscreen();
          }
          onLoad?.();
        }}
        data-testid="player-iframe"
      />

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
