/**
 * Thrown when a provider that requires Cloudflare solving is asked to run
 * in a runtime where the solver cannot work (Workers / Vercel Edge / Deno
 * Deploy). Scrapers should catch this and return an empty array rather than
 * crashing the search.
 */
export class CloudflareUnsupportedError extends Error {
  readonly url: string;
  constructor(url: string) {
    super(
      `Cloudflare solving is not supported in this runtime. ` +
        `Provider requiring Cloudflare cannot be reached for URL: ${url}`,
    );
    this.name = 'CloudflareUnsupportedError';
    this.url = url;
  }
}
