/**
 * Namespaced debug logger.
 *
 * Lightweight `debug`-package-compatible implementation (no new dependency):
 * namespaces are enabled via `INVENIO_DEBUG=1` (all `invenio:*`) or a
 * `DEBUG` env var containing `invenio` / a specific namespace.
 */

function enabled(namespace: string): boolean {
  if (process.env['INVENIO_DEBUG'] === '1') return true;
  const dbg = process.env['DEBUG'] ?? '';
  return dbg.includes('invenio') || (namespace !== '' && dbg.includes(namespace));
}

export type DebugFn = ((...args: unknown[]) => void) & { namespace: string };

function createDebug(namespace: string): DebugFn {
  const fn = (...args: unknown[]): void => {
    if (enabled(namespace)) {
      console.error(`[${namespace}]`, ...args);
    }
  };
  (fn as DebugFn).namespace = namespace;
  return fn as DebugFn;
}

export const log = {
  router: createDebug('invenio:router'),
  provider: (id: string) => createDebug(`invenio:provider:${id}`),
  extractor: (name: string) => createDebug(`invenio:extractor:${name}`),
  cloudflare: createDebug('invenio:cloudflare'),
  cli: createDebug('invenio:cli'),
};

export function isDebugEnabled(): boolean {
  return process.env['INVENIO_DEBUG'] === '1' || (process.env['DEBUG'] ?? '').includes('invenio');
}
