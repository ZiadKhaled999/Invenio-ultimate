import { TMDBProvider } from '../providers/tmdb.js';
import { withPublicDb } from '../../db/client.js';
import { mediaLists, mediaListItems } from '../../db/schema.js';
import { eq, and, asc } from 'drizzle-orm';
import type { MediaDetails, MediaItem, PersonDetails } from '../../shared/types.js';

export const CANONICAL_ORIGIN = 'https://invenio-ultimate.pages.dev';
export const SITE_NAME = 'INVENIO';
export const DEFAULT_TITLE = 'INVENIO — Free Movies, TV Series & Media Discovery';
export const DEFAULT_DESCRIPTION =
  'Stream trending movies, watch TV series, anime, and world cinema on INVENIO—a free, ad-free PWA media discovery hub with multi-provider HLS playback.';
export const DEFAULT_OG_IMAGE = `${CANONICAL_ORIGIN}/og-cover.jpg`;

export const PRODUCTION_CSP = [
  "default-src 'self'",
  "script-src 'self' https://*.clerk.accounts.dev https://*.clerk.com https://challenges.cloudflare.com https://www.clarity.ms https://scripts.clarity.ms",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "img-src 'self' data: blob: https://image.tmdb.org https://api.dicebear.com https://img.clerk.com https://*.clerk.com https://i.ytimg.com https:",
  "font-src 'self' data: https://fonts.gstatic.com",
  "connect-src 'self' https: wss:",
  "media-src 'self' blob: https:",
  "frame-src 'self' https:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
  'upgrade-insecure-requests',
].join('; ');

export interface ResolvedSeoMeta {
  title: string;
  description: string;
  canonicalUrl: string;
  robots: string;
  ogType: string;
  ogImage: string;
  ogImageAlt: string;
  isNotFound?: boolean;
  bodyHtml?: string;
  jsonLd?: Record<string, unknown>;
}

const tmdb = new TMDBProvider();

export function resolveCanonicalOrigin(rawAppUrl?: string): string {
  const candidate = (rawAppUrl || '').trim().replace(/\/+$/, '');
  if (
    candidate &&
    /^https?:\/\//i.test(candidate) &&
    !/localhost|127\.0\.0\.1|\.run\.app/i.test(candidate)
  ) {
    return candidate;
  }
  return CANONICAL_ORIGIN;
}

export function isPreviewHost(host?: string): boolean {
  if (!host) return false;
  const h = host.toLowerCase();
  return h.includes('localhost') || h.includes('127.0.0.1') || h.includes('.run.app');
}

export function buildSecurityHeadersMap(host?: string): Record<string, string> {
  const preview = isPreviewHost(host);
  const headers: Record<string, string> = {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
  };

  if (!preview) {
    headers['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains; preload';
    headers['X-Frame-Options'] = 'SAMEORIGIN';
    headers['Content-Security-Policy'] = PRODUCTION_CSP;
  }

  return headers;
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeHtmlText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function truncateSeoDescription(text: string, maxLen = 158): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return DEFAULT_DESCRIPTION;
  if (cleaned.length <= maxLen) return cleaned;
  const slice = cleaned.slice(0, maxLen - 1);
  const lastSpace = slice.lastIndexOf(' ');
  return `${(lastSpace > 90 ? slice.slice(0, lastSpace) : slice).trimEnd()}…`;
}

async function withTimeout<T>(promise: Promise<T>, ms = 1800): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), ms);
      }),
    ]);
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

const LEGAL_SEO: Record<string, { title: string; description: string; summary: string }> = {
  privacy: {
    title: 'Privacy Policy — INVENIO Media Discovery',
    description:
      'Learn how INVENIO minimizes personal data, protects household profiles, and maintains strict boundaries with third-party streaming origins.',
    summary:
      'INVENIO operates strictly as a non-hosting metadata index built on data minimization. Account identifiers are used exclusively for passwordless verification and cross-device profile synchronization.',
  },
  'terms-of-service': {
    title: 'Terms of Service — INVENIO Media Discovery',
    description:
      'Read the INVENIO Terms of Service covering automated metadata indexing, account responsibilities, and acceptable platform usage.',
    summary:
      'These Terms of Service explain acceptable use of INVENIO’s automated media indexing, watchlists, household profiles, and external third-party stream discovery features.',
  },
  'terms-and-conditions': {
    title: 'Terms and Conditions — INVENIO Media Discovery',
    description:
      'Review INVENIO Terms and Conditions, regional eligibility, Kids Mode safety rules, and intellectual property policies.',
    summary:
      'Review general eligibility requirements, Kids Mode content filtering boundaries, PWA usage terms, and platform disclaimers for INVENIO.',
  },
  dmca: {
    title: 'DMCA & Copyright Policy — INVENIO',
    description:
      'INVENIO DMCA notice and takedown procedures. INVENIO operates strictly as a non-hosting metadata search index without storing video files.',
    summary:
      'INVENIO does not host, cache, upload, or store audiovisual files on proprietary servers. Review copyright inquiry and external index removal procedures here.',
  },
};

const DOCS_SEO: Record<string, { title: string; description: string; summary: string }> = {
  'public-lists': {
    title: 'Public Lists Guide — INVENIO Dynamic Custom Lists',
    description:
      'Learn how private Watchlists work alongside Dynamic Custom Lists, how live /l/ links update automatically, and how visitors preview collections.',
    summary:
      'Your main Watchlist stays private forever, while Custom Lists can be published to permanent /l/ links that update live when you add, remove, or reorder titles.',
  },
  'remixing-and-privacy': {
    title: 'Remixing & Privacy Rules — INVENIO Dynamic Custom Lists',
    description:
      'Understand how list remixing works across household profiles, why real edits are required before republishing, and how Kids safety & frozen snapshots work.',
    summary:
      'Remix any public list into a household profile, customize titles or viewing order to unlock publishing cleanly under your name, and keep Kids profiles protected automatically.',
  },
};

function buildPreRenderedShell(opts: {
  h1: string;
  lead: string;
  sections?: Array<{ heading: string; body: string }>;
}): string {
  const sectionsHtml = (opts.sections || [])
    .map(
      (s) =>
        `<section class="space-y-2 border-t border-white/10 pt-6"><h2 class="text-xl font-bold text-white">${escapeHtmlText(s.heading)}</h2><p class="text-sm text-slate-300 leading-relaxed">${escapeHtmlText(s.body)}</p></section>`
    )
    .join('\n');

  return `<div class="min-h-screen bg-[#000000] text-slate-100 flex flex-col">
  <header class="border-b border-white/10 px-6 py-4 flex items-center justify-between max-w-6xl w-full mx-auto">
    <a href="/" class="flex items-center gap-2 font-black tracking-tight text-white">
      <img src="/invenio-logo-CV1SI3oe.png" alt="INVENIO Logo" width="128" height="32" class="h-7 w-auto object-contain" />
    </a>
    <nav aria-label="Primary Navigation" class="flex items-center gap-5 text-sm font-semibold text-slate-300">
      <a href="/">Home</a>
      <a href="/movies">Movies</a>
      <a href="/tv">TV Series</a>
      <a href="/search">Search</a>
    </nav>
  </header>
  <main class="flex-1 max-w-4xl w-full mx-auto px-6 py-12 space-y-8">
    <section class="space-y-4">
      <h1 class="text-3xl sm:text-5xl font-black text-white tracking-tight">${escapeHtmlText(opts.h1)}</h1>
      <p class="text-base sm:text-lg text-slate-300 leading-relaxed">${escapeHtmlText(opts.lead)}</p>
      <p id="boot-status" class="text-xs text-slate-400">Interactive app initializing…</p>
    </section>
    ${sectionsHtml}
  </main>
  <footer class="border-t border-white/10 px-6 py-8 max-w-6xl w-full mx-auto text-xs text-slate-400 flex flex-wrap items-center justify-between gap-4">
    <p>© 2026 INVENIO — Automated Media Discovery &amp; Multi-Provider Streaming Index.</p>
    <nav aria-label="Legal & Guides" class="flex flex-wrap gap-4">
      <a href="/legal/privacy">Privacy Policy</a>
      <a href="/legal/terms-of-service">Terms of Service</a>
      <a href="/legal/terms-and-conditions">Terms and Conditions</a>
      <a href="/legal/dmca">DMCA</a>
      <a href="/docs/public-lists">Public Lists Guide</a>
      <a href="/docs/remixing-and-privacy">Remixing &amp; Privacy</a>
    </nav>
  </footer>
</div>`;
}

export function buildHomeJsonLd(origin: string): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': `${origin}/#website`,
        url: `${origin}/`,
        name: SITE_NAME,
        description: DEFAULT_DESCRIPTION,
        inLanguage: ['en', 'ar'],
        potentialAction: {
          '@type': 'SearchAction',
          target: {
            '@type': 'EntryPoint',
            urlTemplate: `${origin}/search?q={search_term_string}`,
          },
          'query-input': 'required name=search_term_string',
        },
      },
      {
        '@type': 'Organization',
        '@id': `${origin}/#organization`,
        name: SITE_NAME,
        url: `${origin}/`,
        logo: {
          '@type': 'ImageObject',
          url: `${origin}/pwa-512x512.png`,
          width: 512,
          height: 512,
        },
        sameAs: [
          `${origin}/`,
          `${origin}/movies`,
          `${origin}/tv`,
          `${origin}/llms.txt`,
        ],
      },
      {
        '@type': 'WebApplication',
        '@id': `${origin}/#webapp`,
        name: 'INVENIO — Free Movies, TV Series & Media Discovery',
        url: `${origin}/`,
        applicationCategory: 'EntertainmentApplication',
        operatingSystem: 'Web, iOS, Android, Windows, macOS',
        browserRequirements: 'Requires JavaScript and HTML5 HLS playback support',
        description: DEFAULT_DESCRIPTION,
        screenshot: `${origin}/og-cover.jpg`,
        featureList: [
          'Multi-provider HLS video discovery and automatic failover',
          'Dedicated Kids profiles with PIN lock and maturity filtering',
          'Custom watchlists, folders, ratings, and cross-device cloud sync',
          'Bilingual English and Arabic (RTL) interface with world cinema filters',
          'Offline-ready Progressive Web App (PWA) installation',
        ],
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'USD',
        },
      },
      {
        '@type': 'FAQPage',
        '@id': `${origin}/#faq`,
        mainEntity: [
          {
            '@type': 'Question',
            name: 'What is INVENIO?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'INVENIO is a free, ad-free media discovery hub and Progressive Web App (PWA) that indexes trending movies, TV series, anime, documentaries, cast filmographies, and multi-provider HLS video streams without hosting media files.',
            },
          },
          {
            '@type': 'Question',
            name: 'Is INVENIO free to use without a subscription?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'Yes. INVENIO requires no membership fees or payment details. Verify your email address to sync household profiles, custom watchlists, and playback history across devices.',
            },
          },
          {
            '@type': 'Question',
            name: 'Can I create safe Kids profiles with PIN protection?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'Yes. INVENIO supports multiple household profiles including dedicated Kids Mode feeds restricted to family-friendly ratings and protected by an optional profile PIN.',
            },
          },
          {
            '@type': 'Question',
            name: 'Can I install INVENIO as an app on my phone or desktop?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'Yes. INVENIO is an installable Progressive Web App (PWA) compatible with iOS Safari, Android Chrome, and desktop browsers for a full-screen cinema experience.',
            },
          },
        ],
      },
    ],
  };
}

export async function resolveSeoForPath(
  pathname: string,
  search = '',
  originOverride?: string
): Promise<ResolvedSeoMeta> {
  const origin = resolveCanonicalOrigin(originOverride);
  const ogImage = `${origin}/og-cover.jpg`;
  const cleanPath = pathname === '/' ? '/' : pathname.replace(/\/+$/, '');
  const segments = cleanPath.split('/').filter(Boolean).map((s) => {
    try {
      return decodeURIComponent(s);
    } catch {
      return s;
    }
  });

  if (segments.length === 0) {
    return {
      title: DEFAULT_TITLE,
      description: DEFAULT_DESCRIPTION,
      canonicalUrl: `${origin}/`,
      robots: 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1',
      ogType: 'website',
      ogImage,
      ogImageAlt: DEFAULT_TITLE,
      jsonLd: buildHomeJsonLd(origin),
    };
  }

  const first = (segments[0] || '').toLowerCase();

  // Private or utility pages: keep out of search index
  if (first === 'settings' || first === 'profiles' || first === 'watchlist') {
    const label = first.charAt(0).toUpperCase() + first.slice(1);
    return {
      title: `${label} — INVENIO`,
      description: DEFAULT_DESCRIPTION,
      canonicalUrl: `${origin}/${first}`,
      robots: 'noindex, nofollow',
      ogType: 'website',
      ogImage,
      ogImageAlt: DEFAULT_TITLE,
      bodyHtml: buildPreRenderedShell({
        h1: `${label} — INVENIO`,
        lead: 'Sign in with your INVENIO account to manage profiles, saved watchlists, and playback preferences.',
      }),
    };
  }

  // Search pages: noindex, follow per SEO best practice
  if (first === 'search') {
    const params = new URLSearchParams(search || '');
    const q = (params.get('q') || '').trim();
    return {
      title: q ? `Search "${q}" — Movies & TV Series | INVENIO` : 'Search Movies, TV Series & Cast | INVENIO',
      description: q
        ? `Search results for "${q}" across movies, TV series, and cast members on INVENIO.`
        : 'Search thousands of trending movies, TV series, anime, collections, and actors on INVENIO.',
      canonicalUrl: `${origin}/search`,
      robots: 'noindex, follow',
      ogType: 'website',
      ogImage,
      ogImageAlt: DEFAULT_TITLE,
      bodyHtml: buildPreRenderedShell({
        h1: q ? `Search Results for "${q}"` : 'Search Movies, TV Series & Cast on INVENIO',
        lead: 'Search thousands of movies, television series, box-office collections, and actor filmographies across regional cinema catalogs and streaming mirrors.',
      }),
    };
  }

  if (first === 'movies' && segments.length === 1) {
    const title = 'Movies — Watch Trending & Popular Films | INVENIO';
    const description =
      'Explore trending movies, top-rated cinema, action blockbusters, anime films, and world cinema collections on INVENIO with multi-provider HLS playback.';
    return {
      title,
      description,
      canonicalUrl: `${origin}/movies`,
      robots: 'index, follow, max-image-preview:large',
      ogType: 'website',
      ogImage,
      ogImageAlt: 'Movies on INVENIO',
      bodyHtml: buildPreRenderedShell({
        h1: 'Watch Trending & Top-Rated Movies on INVENIO',
        lead: 'INVENIO indexes thousands of feature films across action, thriller, sci-fi, comedy, animation, documentary, and international world cinema with instant multi-provider HLS stream failover.',
        sections: [
          {
            heading: 'What movie catalogs can you browse on INVENIO?',
            body: 'Explore trending 2026 theatrical releases, timeless IMDb top-rated classics, regional movie collections filtered by country and language, and curated franchise marathons with custom watchlist folders.',
          },
          {
            heading: 'How does movie playback and subtitle discovery work?',
            body: 'Select any title to read full cast credits, watch official trailers, review IMDb and TMDB scores, and launch the sandboxed HTML5 HLS player with multi-language subtitles.',
          },
        ],
      }),
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: 'Movies on INVENIO',
        url: `${origin}/movies`,
        description,
        isPartOf: { '@id': `${origin}/#website` },
      },
    };
  }

  if ((first === 'tv' || first === 'series') && segments.length === 1) {
    const title = 'TV Series — Stream Trending Shows & Seasons | INVENIO';
    const description =
      'Browse trending TV series, binge-worthy dramas, anime episodes, and complete season guides on INVENIO across multiple streaming providers.';
    return {
      title,
      description,
      canonicalUrl: `${origin}/tv`,
      robots: 'index, follow, max-image-preview:large',
      ogType: 'website',
      ogImage,
      ogImageAlt: 'TV Series on INVENIO',
      bodyHtml: buildPreRenderedShell({
        h1: 'Stream Trending TV Series & Full Seasons on INVENIO',
        lead: 'Discover top television shows, ongoing dramas, sci-fi series, anime, and documentaries with complete season-by-season episode lists and cross-device continue watching progress.',
        sections: [
          {
            heading: 'How does INVENIO organize TV seasons and episodes?',
            body: 'Every TV series page lists all seasons, episode thumbnails, runtimes, air dates, watched progress badges, and direct HLS playback links synchronized across your mobile and desktop devices.',
          },
        ],
      }),
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: 'TV Series on INVENIO',
        url: `${origin}/tv`,
        description,
        isPartOf: { '@id': `${origin}/#website` },
      },
    };
  }

  if (first === 'live') {
    const title = 'Live TV — Free Channels, News, Sports & 24/7 Streams | INVENIO';
    const description =
      'Watch free live TV channels, 24/7 marathon streams, breaking news, live sports scoreboards, kids channels, and local broadcasts on INVENIO.';
    return {
      title,
      description,
      canonicalUrl: `${origin}/live`,
      robots: segments.length > 1 ? 'noindex, follow' : 'index, follow, max-image-preview:large',
      ogType: 'website',
      ogImage,
      ogImageAlt: 'Live TV on INVENIO',
      bodyHtml: buildPreRenderedShell({
        h1: 'Live TV — Free Channels, Sports & 24/7 Streams on INVENIO',
        lead: 'Stream hundreds of free live FAST channels across News, Sports, Entertainment, Kids, 24/7 marathons, and Locals with real-time EPG guides.',
      }),
    };
  }

  if (first === 'browse' && segments[1]) {
    const cat = segments[1];
    const label = cat.charAt(0).toUpperCase() + cat.slice(1);
    return {
      title: `${label} — Stream & Discover | INVENIO`,
      description: `Discover trending ${label.toLowerCase()} movies and TV shows curated on INVENIO with custom watchlists and HLS streaming.`,
      canonicalUrl: `${origin}/browse/${encodeURIComponent(cat)}`,
      robots: 'index, follow, max-image-preview:large',
      ogType: 'website',
      ogImage,
      ogImageAlt: `${label} on INVENIO`,
      bodyHtml: buildPreRenderedShell({
        h1: `${label} Movies & TV Series on INVENIO`,
        lead: `Browse curated ${label.toLowerCase()} titles, trailers, cast credits, and multi-provider HLS streams on INVENIO.`,
      }),
    };
  }

  if (first === 'legal' && segments[1] && LEGAL_SEO[segments[1]]) {
    const doc = LEGAL_SEO[segments[1]];
    return {
      title: doc.title,
      description: doc.description,
      canonicalUrl: `${origin}/legal/${segments[1]}`,
      robots: 'index, follow',
      ogType: 'website',
      ogImage,
      ogImageAlt: doc.title,
      bodyHtml: buildPreRenderedShell({
        h1: doc.title,
        lead: doc.description,
        sections: [{ heading: 'Policy Overview', body: doc.summary }],
      }),
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'WebPage',
        name: doc.title,
        description: doc.description,
        url: `${origin}/legal/${segments[1]}`,
        isPartOf: { '@id': `${origin}/#website` },
      },
    };
  }

  if (first === 'docs' && segments[1] && DOCS_SEO[segments[1]]) {
    const doc = DOCS_SEO[segments[1]];
    return {
      title: doc.title,
      description: doc.description,
      canonicalUrl: `${origin}/docs/${segments[1]}`,
      robots: 'index, follow',
      ogType: 'article',
      ogImage,
      ogImageAlt: doc.title,
      bodyHtml: buildPreRenderedShell({
        h1: doc.title,
        lead: doc.description,
        sections: [{ heading: 'Documentation Overview', body: doc.summary }],
      }),
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'TechArticle',
        name: doc.title,
        description: doc.description,
        url: `${origin}/docs/${segments[1]}`,
        isPartOf: { '@id': `${origin}/#website` },
      },
    };
  }

  // Details & Watch routes: /movie/:id/details | /tv/:id/details | /movie/:id/watch | /tv/:id/watch
  if (first === 'movie' || first === 'tv' || first === 'series') {
    const mediaSeg = first === 'movie' ? 'movie' : 'tv';
    const tail = segments[segments.length - 1]?.toLowerCase();
    const isWatch = tail === 'watch';
    const isDetails = tail === 'details';

    let id = '';
    if (isWatch || isDetails) {
      id = segments.length === 3 ? segments[1] : segments[2] || '';
    } else if (segments.length === 2 || segments.length >= 3) {
      id = segments.length === 2 ? segments[1] : segments[2] || '';
    }

    if (id) {
      const canonicalUrl = `${origin}/${mediaSeg}/${encodeURIComponent(id)}/details`;
      const details: MediaDetails | null = await withTimeout(tmdb.details(id));

      if (details && details.title) {
        const yearStr = details.year ? ` (${details.year})` : '';
        const actionPrefix = isWatch ? 'Watch ' : '';
        const title = `${actionPrefix}${details.title}${yearStr} — Stream & Details | INVENIO`;
        const fullOverview =
          details.overview ||
          details.description ||
          `Stream ${details.title}${yearStr}, explore cast credits, official trailers, and user ratings on INVENIO.`;
        const description = truncateSeoDescription(fullOverview);
        const image = details.backdrop || details.banner || details.poster || ogImage;
        const schemaType = mediaSeg === 'tv' ? 'TVSeries' : 'Movie';
        const genreLine = Array.isArray(details.genres) && details.genres.length > 0 ? details.genres.join(', ') : '';
        const castLine =
          Array.isArray(details.castMembers) && details.castMembers.length > 0
            ? details.castMembers
                .slice(0, 8)
                .map((c) => c.name)
                .join(', ')
            : '';

        return {
          title,
          description,
          canonicalUrl,
          robots: isWatch ? 'noindex, follow' : 'index, follow, max-image-preview:large',
          ogType: mediaSeg === 'tv' ? 'video.tv_show' : 'video.movie',
          ogImage: image,
          ogImageAlt: `${details.title} on INVENIO`,
          bodyHtml: buildPreRenderedShell({
            h1: `${details.title}${yearStr}`,
            lead: fullOverview,
            sections: [
              ...(genreLine ? [{ heading: 'Genres & Format', body: `${mediaSeg === 'tv' ? 'TV Series' : 'Feature Film'} · ${genreLine}` }] : []),
              ...(castLine ? [{ heading: 'Featured Cast', body: castLine }] : []),
            ],
          }),
          jsonLd: {
            '@context': 'https://schema.org',
            '@type': schemaType,
            name: details.title,
            description,
            url: canonicalUrl,
            image,
            ...(details.releaseDate || details.firstAired
              ? { datePublished: details.releaseDate || details.firstAired }
              : {}),
            ...(Array.isArray(details.genres) && details.genres.length > 0
              ? { genre: details.genres }
              : {}),
            ...(typeof details.rating === 'number' && details.rating > 0
              ? {
                  aggregateRating: {
                    '@type': 'AggregateRating',
                    ratingValue: Number(details.rating.toFixed(1)),
                    bestRating: 10,
                    ratingCount: 100,
                  },
                }
              : {}),
            ...(details.director
              ? { director: { '@type': 'Person', name: details.director } }
              : {}),
            ...(Array.isArray(details.castMembers) && details.castMembers.length > 0
              ? {
                  actor: details.castMembers.slice(0, 6).map((c) => ({
                    '@type': 'Person',
                    name: c.name,
                  })),
                }
              : {}),
          },
        };
      }
    }
  }

  // Person route: /person/:personId
  if (first === 'person' && segments[1]) {
    const personId = segments[1];
    const canonicalUrl = `${origin}/person/${encodeURIComponent(personId)}`;
    const person: PersonDetails | null = await withTimeout(tmdb.person(personId));

    if (person && person.name) {
      const role = person.knownForDepartment ? `${person.knownForDepartment} — ` : '';
      const title = `${person.name} — ${role}Filmography & Bio | INVENIO`;
      const bio = person.biography || `Explore movies, TV series, and credits featuring ${person.name} on INVENIO.`;
      const description = truncateSeoDescription(bio);
      const image = person.profileUrl || ogImage;
      return {
        title,
        description,
        canonicalUrl,
        robots: 'index, follow, max-image-preview:large',
        ogType: 'profile',
        ogImage: image,
        ogImageAlt: person.name,
        bodyHtml: buildPreRenderedShell({
          h1: person.name,
          lead: bio,
          sections: person.knownForDepartment
            ? [{ heading: 'Department', body: `Known for ${person.knownForDepartment}` }]
            : [],
        }),
        jsonLd: {
          '@context': 'https://schema.org',
          '@type': 'Person',
          name: person.name,
          description,
          url: canonicalUrl,
          image,
          ...(person.birthday ? { birthDate: person.birthday } : {}),
          ...(person.knownForDepartment ? { jobTitle: person.knownForDepartment } : {}),
        },
      };
    }
  }

  // Shared Dynamic Custom List route: /l/:slug
  if (first === 'l' && segments[1]) {
    const slug = segments[1];
    const canonicalUrl = `${origin}/l/${encodeURIComponent(slug)}`;
    const listLookup = await withTimeout(
      withPublicDb(async (db) => {
        const listRow = await db
          .select()
          .from(mediaLists)
          .where(and(eq(mediaLists.shareSlug, slug), eq(mediaLists.isPublic, true)))
          .then((r) => r[0]);
        if (!listRow) return null;
        const firstItems = await db
          .select()
          .from(mediaListItems)
          .where(eq(mediaListItems.listId, listRow.id))
          .orderBy(asc(mediaListItems.position));
        return { listRow, firstItems };
      }),
      1800,
    );

    if (listLookup?.listRow) {
      const { listRow, firstItems } = listLookup;
      const author = listRow.authorName || 'Curator';
      const firstMedia = (firstItems[0]?.media as MediaItem | undefined) ?? undefined;
      const image = firstMedia?.backdrop || firstMedia?.banner || firstMedia?.poster || ogImage;
      const countLabel = `${firstItems.length} ${firstItems.length === 1 ? 'title' : 'titles'}`;
      const title = `${listRow.name} — Curated List by ${author} | INVENIO`;
      const description = `Browse "${listRow.name}" (${countLabel}) curated by ${author} on INVENIO. Watch official trailers and details instantly or remix into your watchlist.`;
      return {
        title,
        description,
        canonicalUrl,
        robots: 'index, follow, max-image-preview:large',
        ogType: 'website',
        ogImage: image,
        ogImageAlt: `${listRow.name} — Curated List on INVENIO`,
        bodyHtml: buildPreRenderedShell({
          h1: listRow.name,
          lead: `${countLabel} curated by ${author} on INVENIO.`,
        }),
      };
    }

    return {
      title: 'Shared Custom List — INVENIO',
      description: 'Open this curated Dynamic Custom List on INVENIO to preview titles, trailers, and details.',
      canonicalUrl,
      robots: 'noindex, nofollow',
      ogType: 'website',
      ogImage,
      ogImageAlt: DEFAULT_TITLE,
      bodyHtml: buildPreRenderedShell({
        h1: 'Shared Custom List — INVENIO',
        lead: 'Loading curated collection on INVENIO.',
      }),
    };
  }

  // Unknown path -> true HTTP 404 (prevents Soft 404 index pollution)
  return {
    title: 'Page Not Found — INVENIO',
    description: 'The requested page could not be found on INVENIO. Browse movies, TV series, or return home.',
    canonicalUrl: `${origin}/`,
    robots: 'noindex, nofollow',
    ogType: 'website',
    ogImage,
    ogImageAlt: DEFAULT_TITLE,
    isNotFound: true,
    bodyHtml: buildPreRenderedShell({
      h1: '404 — Page Not Found',
      lead: 'The page you requested does not exist on INVENIO. Explore trending movies, browse TV series, or return to the INVENIO homepage.',
    }),
  };
}

function replaceOrInsertHeadTag(html: string, pattern: RegExp, replacement: string): string {
  if (pattern.test(html)) {
    return html.replace(pattern, replacement);
  }
  return html.replace('</head>', `    ${replacement}\n  </head>`);
}

export function applySeoToHtml(html: string, meta: ResolvedSeoMeta): string {
  let out = html;

  out = replaceOrInsertHeadTag(
    out,
    /<title>[\s\S]*?<\/title>/i,
    `<title>${escapeHtmlText(meta.title)}</title>`
  );
  out = replaceOrInsertHeadTag(
    out,
    /<meta\s+name=["']description["'][^>]*>/i,
    `<meta name="description" content="${escapeHtmlAttr(meta.description)}" />`
  );
  out = replaceOrInsertHeadTag(
    out,
    /<meta\s+name=["']robots["'][^>]*>/i,
    `<meta name="robots" content="${escapeHtmlAttr(meta.robots)}" />`
  );
  out = replaceOrInsertHeadTag(
    out,
    /<link\s+rel=["']canonical["'][^>]*>/i,
    `<link rel="canonical" href="${escapeHtmlAttr(meta.canonicalUrl)}" />`
  );

  // OpenGraph
  out = replaceOrInsertHeadTag(
    out,
    /<meta\s+property=["']og:type["'][^>]*>/i,
    `<meta property="og:type" content="${escapeHtmlAttr(meta.ogType)}" />`
  );
  out = replaceOrInsertHeadTag(
    out,
    /<meta\s+property=["']og:url["'][^>]*>/i,
    `<meta property="og:url" content="${escapeHtmlAttr(meta.canonicalUrl)}" />`
  );
  out = replaceOrInsertHeadTag(
    out,
    /<meta\s+property=["']og:title["'][^>]*>/i,
    `<meta property="og:title" content="${escapeHtmlAttr(meta.title)}" />`
  );
  out = replaceOrInsertHeadTag(
    out,
    /<meta\s+property=["']og:description["'][^>]*>/i,
    `<meta property="og:description" content="${escapeHtmlAttr(meta.description)}" />`
  );
  out = replaceOrInsertHeadTag(
    out,
    /<meta\s+property=["']og:image["'][^>]*>/i,
    `<meta property="og:image" content="${escapeHtmlAttr(meta.ogImage)}" />`
  );
  out = replaceOrInsertHeadTag(
    out,
    /<meta\s+property=["']og:image:secure_url["'][^>]*>/i,
    `<meta property="og:image:secure_url" content="${escapeHtmlAttr(meta.ogImage)}" />`
  );
  out = replaceOrInsertHeadTag(
    out,
    /<meta\s+property=["']og:image:alt["'][^>]*>/i,
    `<meta property="og:image:alt" content="${escapeHtmlAttr(meta.ogImageAlt)}" />`
  );

  // Twitter
  out = replaceOrInsertHeadTag(
    out,
    /<meta\s+name=["']twitter:url["'][^>]*>/i,
    `<meta name="twitter:url" content="${escapeHtmlAttr(meta.canonicalUrl)}" />`
  );
  out = replaceOrInsertHeadTag(
    out,
    /<meta\s+name=["']twitter:title["'][^>]*>/i,
    `<meta name="twitter:title" content="${escapeHtmlAttr(meta.title)}" />`
  );
  out = replaceOrInsertHeadTag(
    out,
    /<meta\s+name=["']twitter:description["'][^>]*>/i,
    `<meta name="twitter:description" content="${escapeHtmlAttr(meta.description)}" />`
  );
  out = replaceOrInsertHeadTag(
    out,
    /<meta\s+name=["']twitter:image["'][^>]*>/i,
    `<meta name="twitter:image" content="${escapeHtmlAttr(meta.ogImage)}" />`
  );
  out = replaceOrInsertHeadTag(
    out,
    /<meta\s+name=["']twitter:image:alt["'][^>]*>/i,
    `<meta name="twitter:image:alt" content="${escapeHtmlAttr(meta.ogImageAlt)}" />`
  );

  if (meta.jsonLd) {
    const serialized = JSON.stringify(meta.jsonLd).replace(/</g, '\\u003c');
    out = replaceOrInsertHeadTag(
      out,
      /<script\s+id=["']invenio-seo-jsonld["'][^>]*>[\s\S]*?<\/script>/i,
      `<script id="invenio-seo-jsonld" type="application/ld+json">${serialized}</script>`
    );
  }

  if (meta.bodyHtml) {
    out = out.replace(
      /<!-- INVENIO_SSR_ROOT_START -->[\s\S]*?<!-- INVENIO_SSR_ROOT_END -->/,
      `<!-- INVENIO_SSR_ROOT_START -->\n${meta.bodyHtml}\n      <!-- INVENIO_SSR_ROOT_END -->`
    );
  }

  return out;
}
