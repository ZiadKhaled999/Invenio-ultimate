import React, { useEffect, useState } from 'react';
import { CloudOff, CloudUpload, RotateCw, Check } from 'lucide-react';
import {
  flushSyncQueue,
  getSyncStatus,
  retryFailedSync,
  subscribeSyncStatus,
  type SyncStatusSnapshot,
} from '../lib/syncEngine.js';

/**
 * Small, non-blocking cloud-sync indicator.
 *
 * Before this existed every write was fire-and-forget, so a failed sync was
 * invisible and users assumed their data had saved when it had not. It only
 * appears when there is something to say: pending writes, a failure, or a
 * brief confirmation that everything landed.
 */
export const SyncStatusBanner: React.FC = () => {
  const [status, setStatus] = useState<SyncStatusSnapshot>(() => getSyncStatus());
  const [justSynced, setJustSynced] = useState(false);

  useEffect(() => {
    let syncedTimer: ReturnType<typeof setTimeout> | null = null;
    const unsubscribe = subscribeSyncStatus(() => {
      const next = getSyncStatus();
      setStatus(next);
      if (next.pending === 0 && next.failed === 0 && !next.lastError) {
        setJustSynced(true);
        if (syncedTimer) clearTimeout(syncedTimer);
        syncedTimer = setTimeout(() => setJustSynced(false), 2200);
      }
    });
    return () => {
      unsubscribe();
      if (syncedTimer) clearTimeout(syncedTimer);
    };
  }, []);

  const pending = status.pending;
  const failed = status.failed;

  if (pending === 0 && failed === 0) {
    if (!justSynced) return null;
    return (
      <div
        role="status"
        aria-live="polite"
        className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[150] flex items-center gap-2 px-3.5 py-2 rounded-full bg-zinc-900/95 border border-emerald-500/25 text-emerald-300 text-[11px] sm:text-xs font-semibold shadow-xl backdrop-blur-md pointer-events-none"
      >
        <Check className="w-3.5 h-3.5 shrink-0" />
        <span>All changes saved</span>
      </div>
    );
  }

  const isFailure = failed > 0;
  const message = isFailure
    ? 'Some changes could not be saved.'
    : status.syncing
      ? 'Syncing your changes…'
      : `${pending} change${pending === 1 ? '' : 's'} waiting to sync…`;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed bottom-4 left-1/2 -translate-x-1/2 z-[150] flex items-center gap-2 px-3.5 py-2 rounded-full backdrop-blur-md shadow-xl border text-[11px] sm:text-xs font-semibold ${
        isFailure
          ? 'bg-zinc-900/95 border-red-500/30 text-red-200'
          : 'bg-zinc-900/95 border-white/15 text-white/80'
      }`}
    >
      {isFailure ? (
        <CloudOff className="w-3.5 h-3.5 shrink-0 text-red-400" />
      ) : (
        <CloudUpload className={`w-3.5 h-3.5 shrink-0 ${status.syncing ? 'animate-pulse' : ''}`} />
      )}
      <span>{message}</span>
      {isFailure && (
        <button
          type="button"
          onClick={() => retryFailedSync()}
          className="ml-1 inline-flex items-center gap-1 rounded-full bg-white/10 hover:bg-white/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer"
        >
          <RotateCw className="w-2.5 h-2.5" /> Retry
        </button>
      )}
      {!isFailure && pending > 0 && (
        <button
          type="button"
          onClick={() => { void flushSyncQueue(); }}
          className="ml-1 text-[10px] font-bold uppercase tracking-wider text-white/50 hover:text-white transition-colors cursor-pointer"
        >
          Sync now
        </button>
      )}
    </div>
  );
};

export default SyncStatusBanner;
