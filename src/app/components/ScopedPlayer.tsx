import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { isAllowedEmbedUrl } from '../../shared/embed-hosts.js';

interface ScopedPlayerProps {
  embedUrl: string;
  onClose?: () => void;
  onLoad?: () => void;
}

// Allowlist lives in src/shared/embed-hosts.ts (single source of truth shared
// with the provider stream builders). Do NOT fork a second list here: every
// host a provider emits that is missing there is blocked at playback.

export const BlockedEmbed: React.FC<{ url: string; onClose?: () => void }> = ({ url, onClose }) => (
  <div className="w-full h-full min-h-[320px] flex flex-col items-center justify-center gap-3 bg-black text-center p-8" data-testid="player-blocked">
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

export const ScopedPlayer: React.FC<ScopedPlayerProps> = ({ embedUrl, onClose, onLoad }) => {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const allowed = isAllowedEmbedUrl(embedUrl);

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

  if (!allowed) {
    return (
      <div
        className="relative w-full h-full min-h-[320px] bg-black rounded-2xl overflow-hidden flex items-center justify-center border border-white/[0.08]"
        data-testid="player-playing"
      >
        <BlockedEmbed url={embedUrl} onClose={onClose} />
      </div>
    );
  }

  return (
    <div
      className="relative w-full h-full min-h-[320px] bg-black rounded-2xl overflow-hidden flex items-center justify-center border border-white/[0.08]"
      data-testid="player-playing"
    >
      {/* Tightly-scoped sandboxed iframe with stable key derived from embedUrl */}
      <iframe
        ref={iframeRef}
        key={embedUrl}
        src={embedUrl}
        className="w-full h-full border-0 bg-black"
        referrerPolicy="no-referrer"
        allow="autoplay; fullscreen; encrypted-media; picture-in-picture; clipboard-write"
        allowFullScreen
        sandbox="allow-scripts allow-same-origin allow-presentation"
        onLoad={onLoad}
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
