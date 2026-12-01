/**
 * Cloud sync engine — the single durable write path for everything that lives
 * in Neon.
 *
 * Why this exists:
 *  - Previously every remote write was fire-and-forget (`void fetch(...)`), so a
 *    failed request silently lost the change and the UI showed a different
 *    state on every device.
 *  - Writes are now appended to a per-account localStorage outbox and replayed
 *    in order (profiles first) with exponential backoff. Nothing is lost when
 *    the network drops, the tab closes, or Clerk's token is not ready yet.
 *  - The UI subscribes to `subscribeSyncStatus()` so sync state is visible
 *    instead of hidden in the console.
 *
 * This module must not import from `profiles.ts` (circular). It owns the Clerk
 * token provider and the outbox; `profiles.ts` re-exports the token helpers.
 */

const QUEUE_PREFIX = 'invenio_sync_queue_v2:';
const LAST_SYNC_KEY = 'invenio_last_cloud_sync';
const ANON_USER = 'anon';

export type SyncPriority = number;

export interface SyncRequest {
  /** API path, e.g. `/api/watchlist/toggle`. */
  path: string;
  body: Record<string, unknown>;
  /**
   * Stable dedupe key. Enqueuing the same key again replaces the previous
   * payload (latest state wins) instead of stacking duplicate requests.
   * Leave undefined for append-only events (e.g. feedback).
   */
  key?: string;
  /** Lower runs first. Profile saves must precede anything profile-scoped. */
  priority?: SyncPriority;
  /** Human readable label used by the status UI. */
  label?: string;
}

export interface SyncJob extends SyncRequest {
  id: string;
  attempts: number;
  createdAt: number;
  nextAttemptAt: number;
  failed: boolean;
  lastError?: string;
  lastStatus?: number;
}

export interface SyncStatusSnapshot {
  pending: number;
  failed: number;
  syncing: boolean;
  online: boolean;
  lastError: string | null;
  lastErrorStatus: number | null;
  lastSyncedAt: number | null;
  userId: string | null;
}

/* ------------------------------------------------------------------ *
 * Token provider
 * ------------------------------------------------------------------ */

let cloudTokenProvider: (() => Promise<string | null>) | null = null;

export function setCloudTokenProvider(provider: (() => Promise<string | null>) | null): void {
  cloudTokenProvider = provider;
}

/** Tries the in-app provider first, then the global Clerk script object. */
export async function getCloudToken(maxAttempts = 5, delayMs = 300): Promise<string | null> {
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    if (cloudTokenProvider) {
      try {
        const t = await cloudTokenProvider();
        if (t) return t;
      } catch { /* fall through */ }
    }
    try {
      const clerk = (window as any).Clerk;
      const t = await clerk?.session?.getToken?.();
      if (t) return t;
    } catch { /* fall through */ }
    if (attempt < maxAttempts - 1) {
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  return null;
}

/* ------------------------------------------------------------------ *
 * Account scoping (never send another account's queued writes)
 * ------------------------------------------------------------------ */

let currentUserId: string | null = null;
let jobs: SyncJob[] = [];
let loadedFor: string | null = null;
/** Jobs currently being sent by an immediate `cloudMutation` call. */
const immediateIds = new Set<string>();

function queueKey(userId: string | null): string {
  return `${QUEUE_PREFIX}${userId || ANON_USER}`;
}

function readStoredJobs(userId: string | null): SyncJob[] {
  try {
    const raw = localStorage.getItem(queueKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (j: any) =>
        j &&
        typeof j.id === 'string' &&
        typeof j.path === 'string' &&
        j.body &&
        typeof j.body === 'object',
    ) as SyncJob[];
  } catch {
    return [];
  }
}

function persistJobs(): void {
  try {
    if (jobs.length === 0) localStorage.removeItem(queueKey(currentUserId));
    else localStorage.setItem(queueKey(currentUserId), JSON.stringify(jobs));
  } catch { /* storage full/blocked — the in-memory queue still runs */ }
}

/** Switch the active account. Queued writes are kept per account. */
export function setSyncUserId(userId: string | null): void {
  const next = userId || null;
  if (loadedFor === next) return;
  loadedFor = next;
  currentUserId = next;
  jobs = readStoredJobs(next);
  emit();
  if (jobs.length > 0) scheduleSyncFlush(150);
}

export function getSyncUserId(): string | null {
  return currentUserId;
}

/* ------------------------------------------------------------------ *
 * Status + subscriptions
 * ------------------------------------------------------------------ */

const listeners = new Set<() => void>();
let syncing = false;
let lastError: string | null = null;
let lastErrorStatus: number | null = null;

function readLastSyncedAt(): number | null {
  try {
    const raw = localStorage.getItem(LAST_SYNC_KEY);
    const n = raw ? Number(raw) : 0;
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

function markSyncedNow(): void {
  try { localStorage.setItem(LAST_SYNC_KEY, String(Date.now())); } catch { /* ignore */ }
}

function isOnline(): boolean {
  try {
    return typeof navigator === 'undefined' ? true : navigator.onLine !== false;
  } catch {
    return true;
  }
}

export function getSyncStatus(): SyncStatusSnapshot {
  return {
    pending: jobs.filter((j) => !j.failed).length,
    failed: jobs.filter((j) => j.failed).length,
    syncing,
    online: isOnline(),
    lastError,
    lastErrorStatus,
    lastSyncedAt: readLastSyncedAt(),
    userId: currentUserId,
  };
}

export function subscribeSyncStatus(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function emit(): void {
  listeners.forEach((fn) => {
    try { fn(); } catch { /* ignore */ }
  });
}

/* ------------------------------------------------------------------ *
 * Queue operations
 * ------------------------------------------------------------------ */

function newJobId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch { /* ignore */ }
  return `job_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function defaultPriority(path: string): number {
  if (path.startsWith('/api/profiles/save')) return 0;
  if (path === '/api/account/sync') return 5;
  if (path.startsWith('/api/feedback')) return 20;
  return 10;
}

export function enqueueSync(request: SyncRequest): string {
  if (loadedFor !== currentUserId) {
    // Late call during sign-out/bootstrap — adopt current storage first.
    jobs = readStoredJobs(currentUserId);
  }
  const priority = request.priority ?? defaultPriority(request.path);
  const existing = request.key ? jobs.find((j) => j.key === request.key) : undefined;
  if (existing) {
    existing.path = request.path;
    existing.body = request.body;
    existing.label = request.label;
    existing.priority = priority;
    existing.attempts = 0;
    existing.nextAttemptAt = 0;
    existing.failed = false;
    existing.lastError = undefined;
    existing.lastStatus = undefined;
    persistJobs();
    emit();
    scheduleSyncFlush(200);
    return existing.id;
  }

  const job: SyncJob = {
    id: newJobId(),
    path: request.path,
    body: request.body,
    key: request.key,
    priority,
    label: request.label,
    attempts: 0,
    createdAt: Date.now(),
    nextAttemptAt: 0,
    failed: false,
  };
  jobs.push(job);
  persistJobs();
  emit();
  scheduleSyncFlush(200);
  return job.id;
}

export function listSyncJobs(): SyncJob[] {
  return [...jobs];
}

export function hasPendingSync(): boolean {
  return jobs.some((j) => !j.failed && j.nextAttemptAt <= Date.now() + 60_000);
}

export function pendingSyncCount(): number {
  return jobs.length;
}

/** Parse queued jobs that touch a profile (used by hydration to avoid clobbering). */
export function pendingJobsForProfile(profileId: string): SyncJob[] {
  return jobs.filter((j) => (j.body as any)?.profileId === profileId);
}

/** Drop every queued write for a profile that was explicitly deleted. */
export function dropJobsForProfile(profileId: string): void {
  const before = jobs.length;
  jobs = jobs.filter((j) => (j.body as any)?.profileId !== profileId);
  if (jobs.length !== before) {
    persistJobs();
    emit();
  }
}

function orderedJobs(): SyncJob[] {
  return [...jobs].sort((a, b) => {
    if (a.failed !== b.failed) return a.failed ? 1 : -1;
    const ap = a.priority ?? 10;
    const bp = b.priority ?? 10;
    if (ap !== bp) return ap - bp;
    return a.createdAt - b.createdAt;
  });
}

function removeJob(id: string): void {
  jobs = jobs.filter((j) => j.id !== id);
}

function friendlyStatusError(status: number, body: any): string {
  if (status === 401) return 'Your session expired — sign in again to resume syncing.';
  if (status === 403) return 'This device is not allowed to save that change yet.';
  if (status === 413) return 'This change is too large to upload.';
  if (status === 429) return 'Too many sync requests — retrying shortly.';
  if (status >= 500) return 'Cloud sync is temporarily unavailable. Retrying.';
  return typeof body?.error === 'string' ? body.error : `Sync failed (${status}).`;
}

function shouldDropWithoutRetry(status: number): boolean {
  // Deterministic validation failures will never succeed on retry.
  return status === 400 || status === 404 || status === 409 || status === 413 || status === 422;
}

async function parseResponseBody(res: Response): Promise<any> {
  try {
    const text = await res.text();
    if (!text) return {};
    try { return JSON.parse(text); } catch { return { raw: text }; }
  } catch {
    return {};
  }
}

let flushPromise: Promise<boolean> | null = null;
let scheduledTimer: ReturnType<typeof setTimeout> | null = null;
let retryInterval: ReturnType<typeof setInterval> | null = null;

export function scheduleSyncFlush(delayMs = 400): void {
  if (typeof window === 'undefined') return;
  if (scheduledTimer) return;
  scheduledTimer = setTimeout(() => {
    scheduledTimer = null;
    void flushSyncQueue();
  }, Math.max(50, delayMs));
}

/**
 * Replay every due queued write. Returns true when the queue is empty.
 * Safe to call concurrently — calls are coalesced.
 */
export function flushSyncQueue(options: { keepalive?: boolean } = {}): Promise<boolean> {
  if (flushPromise) return flushPromise;
  flushPromise = (async () => {
    if (jobs.length === 0) return true;
    if (!isOnline()) {
      emit();
      return false;
    }
    syncing = true;
    emit();
    let stop = false;
    try {
      for (const job of orderedJobs()) {
        if (stop) break;
        if (job.failed) continue;
        if (immediateIds.has(job.id)) continue;
        if (job.nextAttemptAt > Date.now()) {
          // Not due yet; keep processing later jobs that are due.
          continue;
        }
        const token = await getCloudToken(options.keepalive ? 2 : 4, 200);
        if (!token) {
          lastError = 'Waiting for your sign-in session…';
          lastErrorStatus = 401;
          job.attempts += 1;
          job.nextAttemptAt = Date.now() + 5_000;
          stop = true;
          break;
        }
        let res: Response;
        try {
          const bodyText = JSON.stringify(job.body ?? {});
          res = await fetch(job.path, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: bodyText,
            cache: 'no-store',
            ...(options.keepalive && bodyText.length <= 55_000 ? { keepalive: true } : {}),
          });
        } catch (err: any) {
          job.attempts += 1;
          job.lastError = 'Network error — will retry when you are back online.';
          job.nextAttemptAt = Date.now() + backoffMs(job.attempts);
          lastError = job.lastError;
          lastErrorStatus = 0;
          stop = true;
          break;
        }

        if (res.ok) {
          removeJob(job.id);
          lastError = null;
          lastErrorStatus = null;
          markSyncedNow();
          persistJobs();
          emit();
          continue;
        }

        const body = await parseResponseBody(res);
        job.lastStatus = res.status;
        job.lastError = friendlyStatusError(res.status, body);

        if (res.status === 401) {
          // Token not ready/expired. Keep the job and stop; the session effect
          // will refresh the token and retry.
          job.nextAttemptAt = Date.now() + 8_000;
          lastError = job.lastError;
          lastErrorStatus = 401;
          stop = true;
          break;
        }

        if (shouldDropWithoutRetry(res.status)) {
          // 404 on delete-style paths means the row is already gone.
          const idempotentDelete =
            job.path.includes('/delete') ||
            job.path.includes('/remove') ||
            job.path.includes('/continue-watching');
          if (res.status === 404 && idempotentDelete) {
            removeJob(job.id);
            persistJobs();
            emit();
            continue;
          }
          job.failed = true;
          job.lastError = job.lastError;
          lastError = job.lastError;
          lastErrorStatus = res.status;
          persistJobs();
          emit();
          continue;
        }

        job.attempts += 1;
        job.nextAttemptAt = Date.now() + backoffMs(job.attempts);
        if (job.attempts >= 10) {
          job.failed = true;
          lastError = job.lastError;
          lastErrorStatus = res.status;
        } else {
          // Server-side transient failure: stop this pass, retry later.
          lastError = job.lastError;
          lastErrorStatus = res.status;
          stop = true;
        }
        persistJobs();
        emit();
      }
      persistJobs();
      if (jobs.length === 0) markSyncedNow();
      return jobs.length === 0;
    } finally {
      syncing = false;
      emit();
      // Ensure a retry happens even if no window event fires.
      if (jobs.some((j) => !j.failed)) {
        scheduleSyncFlush(backoffMs(Math.min(6, Math.max(1, Math.max(...jobs.map((j) => j.attempts))))));
      }
    }
  })().finally(() => {
    flushPromise = null;
  });
  return flushPromise;
}

function backoffMs(attempts: number): number {
  const base = Math.min(60_000, 1_000 * Math.pow(2, Math.max(1, attempts)));
  return base + Math.floor(Math.random() * 750);
}

/** Retry any failed jobs immediately (exposed to the "Retry" UI). */
export function retryFailedSync(): void {
  jobs = jobs.map((j) => ({ ...j, failed: false, attempts: 0, nextAttemptAt: 0, lastError: undefined }));
  lastError = null;
  lastErrorStatus = null;
  persistJobs();
  emit();
  scheduleSyncFlush(100);
}

/**
 * Perform a mutation immediately when possible, otherwise queue it durably.
 * Used where the UI needs a response (list creation, feedback, profiles).
 *
 * The write is persisted to the outbox *before* the network call, so an
 * in-flight request that dies with the tab (or a pagehide) is replayed instead
 * of lost. In-flight ids are skipped by the background flusher to avoid
 * duplicate concurrent sends; the queue survives if the page dies because that
 * marker is memory-only.
 */
export async function cloudMutation(
  request: SyncRequest,
  options: { timeoutMs?: number } = {},
): Promise<{ ok: boolean; status: number; body: any; queued: boolean; error?: string }> {
  const timeoutMs = options.timeoutMs ?? 15_000;
  const jobId = enqueueSync(request);
  const priority = request.priority ?? defaultPriority(request.path);
  immediateIds.add(jobId);
  const finish = (remove: boolean) => {
    immediateIds.delete(jobId);
    if (remove) {
      removeJob(jobId);
      persistJobs();
    }
    emit();
  };

  // If a higher-priority write is still queued (e.g. the profile row has not
  // been created yet), let the ordered flusher run first. Sending now would hit
  // "Profile not owned by user" and be dropped as a permanent failure.
  if (jobs.some((j) => j.id !== jobId && !j.failed && (j.priority ?? 10) < priority)) {
    finish(false);
    return { ok: true, status: 0, body: {}, queued: true };
  }

  try {
    const token = await getCloudToken();
    if (!token) {
      finish(false);
      return { ok: true, status: 0, body: {}, queued: true };
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let res: Response;
    try {
      res = await fetch(request.path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(request.body),
        cache: 'no-store',
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
    const body = await parseResponseBody(res);
    if (res.ok) {
      finish(true);
      markSyncedNow();
      return { ok: true, status: res.status, body, queued: false };
    }
    if (res.status === 401 || res.status === 408 || res.status === 425 || res.status === 429 || res.status >= 500) {
      // Transient: keep the durable job and let the flusher retry.
      finish(false);
      const job = jobs.find((j) => j.id === jobId);
      if (job) {
        job.attempts += 1;
        job.nextAttemptAt = Date.now() + backoffMs(job.attempts);
        job.lastStatus = res.status;
        job.lastError = friendlyStatusError(res.status, body);
        persistJobs();
      } else {
        // The dedupe slot was replaced/removed by a concurrent write — requeue.
        enqueueSync(request);
      }
      lastError = friendlyStatusError(res.status, body);
      lastErrorStatus = res.status;
      emit();
      return { ok: true, status: res.status, body, queued: true, error: friendlyStatusError(res.status, body) };
    }
    // Deterministic rejection: the job would never succeed, so drop it.
    finish(true);
    return { ok: false, status: res.status, body, queued: false, error: friendlyStatusError(res.status, body) };
  } catch {
    finish(false);
    const job = jobs.find((j) => j.id === jobId);
    if (job) {
      job.attempts += 1;
      job.nextAttemptAt = Date.now() + backoffMs(job.attempts);
      job.lastError = 'Network error — will retry automatically.';
      persistJobs();
    } else {
      enqueueSync(request);
    }
    lastError = 'Network error — will retry automatically.';
    lastErrorStatus = 0;
    emit();
    return { ok: true, status: 0, body: {}, queued: true, error: 'Offline — saved and will sync automatically.' };
  }
}

/* ------------------------------------------------------------------ *
 * Automatic retry wiring
 * ------------------------------------------------------------------ */

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    emit();
    scheduleSyncFlush(150);
  });
  window.addEventListener('offline', emit);

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && jobs.length > 0) {
      scheduleSyncFlush(150);
    }
  });

  // Best-effort flush when the tab is being closed.
  window.addEventListener('pagehide', () => {
    if (jobs.some((j) => !j.failed)) void flushSyncQueue({ keepalive: true });
  });

  if (!retryInterval) {
    retryInterval = setInterval(() => {
      if (jobs.some((j) => !j.failed && j.nextAttemptAt <= Date.now())) {
        void flushSyncQueue();
      }
    }, 10_000);
  }
}
