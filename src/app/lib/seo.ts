export const CANONICAL_ORIGIN = 'https://invenio-ultimate.pages.dev';
export const DEFAULT_TITLE = 'INVENIO — Free Movies, TV Series & Media Discovery';
export const DEFAULT_DESCRIPTION =
  'Stream trending movies, watch TV series, anime, and world cinema on INVENIO—a free, ad-free PWA media discovery hub with multi-provider HLS playback.';
export const DEFAULT_OG_IMAGE = `${CANONICAL_ORIGIN}/og-cover.jpg`;

export interface ClientSeoConfig {
  title?: string;
  description?: string;
  canonicalPath?: string;
  robots?: string;
  ogType?: string;
  ogImage?: string;
  jsonLd?: Record<string, unknown> | null;
}

function setMetaTag(attr: 'name' | 'property', key: string, content: string): void {
  if (typeof document === 'undefined') return;
  let el = document.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function setCanonicalLink(href: string): void {
  if (typeof document === 'undefined') return;
  let el = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', 'canonical');
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

function setJsonLd(data: Record<string, unknown> | null | undefined): void {
  if (typeof document === 'undefined') return;
  const id = 'invenio-seo-jsonld';
  let script = document.getElementById(id) as HTMLScriptElement | null;
  if (!data) {
    return;
  }
  if (!script) {
    script = document.createElement('script');
    script.id = id;
    script.type = 'application/ld+json';
    document.head.appendChild(script);
  }
  script.textContent = JSON.stringify(data);
}

export function truncateDescription(text: string | undefined, maxLen = 158): string {
  const cleaned = (text || '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return DEFAULT_DESCRIPTION;
  if (cleaned.length <= maxLen) return cleaned;
  const slice = cleaned.slice(0, maxLen - 1);
  const lastSpace = slice.lastIndexOf(' ');
  return `${(lastSpace > 90 ? slice.slice(0, lastSpace) : slice).trimEnd()}…`;
}

export function resolveRuntimeOrigin(): string {
  if (typeof window !== 'undefined') {
    const host = window.location.hostname.toLowerCase();
    if (host === 'invenio-ultimate.pages.dev' || (!host.includes('localhost') && !host.includes('127.0.0.1') && !host.endsWith('.run.app'))) {
      return window.location.origin;
    }
  }
  return CANONICAL_ORIGIN;
}

export function updateDocumentSeo(config: ClientSeoConfig): void {
  if (typeof document === 'undefined') return;

  const origin = resolveRuntimeOrigin();
  const title = config.title || DEFAULT_TITLE;
  const description = truncateDescription(config.description || DEFAULT_DESCRIPTION);
  const rawPath = config.canonicalPath ?? (typeof window !== 'undefined' ? window.location.pathname : '/');
  const normPath = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;
  const canonicalUrl = `${origin}${normPath}`;
  const robots = config.robots || 'index, follow, max-image-preview:large';
  const ogType = config.ogType || 'website';
  const ogImage = config.ogImage || `${origin}/og-cover.jpg`;

  document.title = title;
  setCanonicalLink(canonicalUrl);
  setMetaTag('name', 'description', description);
  setMetaTag('name', 'robots', robots);

  setMetaTag('property', 'og:type', ogType);
  setMetaTag('property', 'og:url', canonicalUrl);
  setMetaTag('property', 'og:title', title);
  setMetaTag('property', 'og:description', description);
  setMetaTag('property', 'og:image', ogImage);

  setMetaTag('name', 'twitter:url', canonicalUrl);
  setMetaTag('name', 'twitter:title', title);
  setMetaTag('name', 'twitter:description', description);
  setMetaTag('name', 'twitter:image', ogImage);

  if (config.jsonLd) {
    setJsonLd(config.jsonLd);
  }
}
