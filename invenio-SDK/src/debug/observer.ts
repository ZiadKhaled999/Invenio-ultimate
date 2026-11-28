/**
 * Observer interface for router/resolver diagnostics.
 *
 * Opt-in only: `ProviderRouter.searchAll()` keeps its default silent-drop
 * (`allSettled`) behavior. When an observer is attached it receives one
 * callback per provider attempt plus search start/end summaries.
 */

export interface ProviderAttempt {
  providerId: string;
  providerName: string;
  phase: 'search' | 'load' | 'loadLinks';
  startedAtMs: number;
  durationMs: number;
  status: 'ok' | 'empty' | 'timeout' | 'error' | 'skipped-cf' | 'skipped-unsupported';
  resultCount?: number;
  error?: string;
  httpStatus?: number;
}

export interface RouterObserver {
  onProviderAttempt(attempt: ProviderAttempt): void;
  onSearchStart(query: string, providerCount: number): void;
  onSearchEnd(query: string, totalResults: number, durationMs: number): void;
}

export class DebugObserver implements RouterObserver {
  private attempts: ProviderAttempt[] = [];

  onSearchStart(query: string, providerCount: number): void {
    this.attempts = [];
    console.log(`[invenio] search("${query}") across ${providerCount} providers...`);
  }

  onProviderAttempt(attempt: ProviderAttempt): void {
    this.attempts.push(attempt);
    const icon =
      attempt.status === 'ok'
        ? '✅'
        : attempt.status === 'empty'
          ? '⚪'
          : attempt.status === 'timeout'
            ? '⏱️'
            : attempt.status === 'skipped-cf'
              ? '☁️'
              : attempt.status === 'skipped-unsupported'
                ? '🚫'
                : '❌';
    const detail =
      attempt.status === 'ok'
        ? `${attempt.resultCount ?? 0} results`
        : attempt.status === 'empty'
          ? '0 results'
          : attempt.status === 'timeout'
            ? `timeout after ${attempt.durationMs}ms`
            : attempt.status === 'skipped-cf'
              ? 'CF provider skipped'
              : attempt.status === 'skipped-unsupported'
                ? 'runtime unsupported'
                : (attempt.error ?? 'unknown error');
    console.log(`  ${icon} ${attempt.providerId} (${attempt.durationMs}ms) — ${detail}`);
  }

  onSearchEnd(query: string, totalResults: number, durationMs: number): void {
    const ok = this.attempts.filter((a) => a.status === 'ok').length;
    const empty = this.attempts.filter((a) => a.status === 'empty').length;
    const failed = this.attempts.filter((a) => a.status === 'error' || a.status === 'timeout').length;
    const skipped = this.attempts.filter((a) => a.status.startsWith('skipped')).length;
    console.log(
      `[invenio] search("${query}") done in ${durationMs}ms — ` +
        `${totalResults} results | ${ok} ok, ${empty} empty, ${failed} failed, ${skipped} skipped`
    );
  }

  getAttempts(): ProviderAttempt[] {
    return [...this.attempts];
  }
}
