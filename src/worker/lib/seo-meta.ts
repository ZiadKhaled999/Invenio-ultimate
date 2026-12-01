import { TMDBProvider } from '../providers/tmdb.js';
import type { MediaDetails, PersonDetails } from '../../shared/types.js';

export const CANONICAL_ORIGIN = 'https://invenio-ultimate.pages.dev';
export const SITE_NAME = 'INVENIO';
export const DEFAULT_TITLE = 'INVENIO — Free Movies, Series & Media Discovery';
export const DEFAULT_DESCRIPTION =
  'Discover and stream trending movies, TV series, and world cinema on INVENIO—a fast, ad-free PWA media discovery hub with multi-provider HLS playback.';
export const DEFAULT_OG_IMAGE = `${CANONICAL_ORIGIN}/og-cover.jpg`;

export interface ResolvedSeoMeta {
  title: string;
  description: string;
  canonicalUrl: string;
  robots: string;
  ogType: string;
  ogImage: string;
  ogImageAlt: string;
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

const LEGAL_SEO: Record<string, { title: string; description: string }> = {
  privacy: {
    title: 'Privacy Policy — INVENIO Media Discovery',
    description:
      'Learn how INVENIO minimizes personal data, protects household profiles, and maintains strict boundaries with third-party streaming origins.',
  },
  'terms-of-service': {
    title: 'Terms of Service — INVENIO Media Discovery',
    description:
      'Read the INVENIO Terms of Service covering automated metadata indexing, account responsibilities, and acceptable platform usage.',
  },
  'terms-and-conditions': {
    title: 'Terms and Conditions — INVENIO Media Discovery',
    description:
      'Review INVENIO Terms and Conditions, regional eligibility, Kids Mode safety rules, and intellectual property policies.',
  },
  dmca: {
    title: 'DMCA & Copyright Policy — INVENIO',
    description:
      'INVENIO DMCA notice and takedown procedures. INVENIO operates strictly as a non-hosting metadata search index without storing video files.',
  },
};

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
      },
      {
        '@type': 'WebApplication',
        '@id': `${origin}/#webapp`,
        name: 'INVENIO — Media Discovery & Streaming',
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
              text: 'INVENIO is a next-generation media discovery and streaming hub that aggregates movies, TV series, cast filmographies, and multi-provider HLS playback mirrors in a fast, ad-free Progressive Web App.',
            },
          },
          {
            '@type': 'Question',
            name: 'Is INVENIO free to use without a subscription?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'Yes. INVENIO requires no membership fees or payment details. Simply verify your email address to sync household profiles, custom watchlists, and playback history across devices.',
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

  // Private or utility pages: keep out of search index
  const first = (segments[0] || '').toLowerCase();
  if (first === 'settings' || first === 'profiles' || first === 'watchlist') {
    return {
      title: `${first.charAt(0).toUpperCase() + first.slice(1)} — INVENIO`,
      description: DEFAULT_DESCRIPTION,
      canonicalUrl: `${origin}/${first}`,
      robots: 'noindex, nofollow',
      ogType: 'website',
      ogImage,
      ogImageAlt: DEFAULT_TITLE,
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
        : 'Search thousands of movies, TV series, collections, and actors on INVENIO.',
      canonicalUrl: `${origin}/search`,
      robots: 'noindex, follow',
      ogType: 'website',
      ogImage,
      ogImageAlt: DEFAULT_TITLE,
    };
  }

  if (first === 'movies') {
    return {
      title: 'Movies — Watch Trending & Popular Films | INVENIO',
      description:
        'Explore trending movies, top-rated cinema, action blockbusters, and regional film collections on INVENIO with instant HLS discovery.',
      canonicalUrl: `${origin}/movies`,
      robots: 'index, follow, max-image-preview:large',
      ogType: 'website',
      ogImage,
      ogImageAlt: 'Movies on INVENIO',
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: 'Movies on INVENIO',
        url: `${origin}/movies`,
        description: 'Explore trending movies, top-rated cinema, and curated film collections on INVENIO.',
        isPartOf: { '@id': `${origin}/#website` },
      },
    };
  }

  if (first === 'tv' && segments.length === 1) {
    return {
      title: 'TV Series — Stream Trending Shows & Seasons | INVENIO',
      description:
        'Browse trending TV series, binge-worthy dramas, anime, and full episode guides on INVENIO across multiple streaming providers.',
      canonicalUrl: `${origin}/tv`,
      robots: 'index, follow, max-image-preview:large',
      ogType: 'website',
      ogImage,
      ogImageAlt: 'TV Series on INVENIO',
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: 'TV Series on INVENIO',
        url: `${origin}/tv`,
        description: 'Browse trending TV series, episode guides, and curated shows on INVENIO.',
        isPartOf: { '@id': `${origin}/#website` },
      },
    };
  }

  if (first === 'browse' && segments[1]) {
    const cat = segments[1];
    const label = cat.charAt(0).toUpperCase() + cat.slice(1);
    return {
      title: `${label} — Stream & Discover | INVENIO`,
      description: `Discover trending ${label.toLowerCase()} movies and TV shows curated on INVENIO.`,
      canonicalUrl: `${origin}/browse/${encodeURIComponent(cat)}`,
      robots: 'index, follow, max-image-preview:large',
      ogType: 'website',
      ogImage,
      ogImageAlt: `${label} on INVENIO`,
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

  // Details & Watch routes: /movie/:id/details | /tv/:id/details | /movie/:id/watch | /tv/:id/watch
  if (first === 'movie' || first === 'tv' || first === 'series') {
    const mediaSeg = first === 'movie' ? 'movie' : 'tv';
    const tail = segments[segments.length - 1]?.toLowerCase();
    const isWatch = tail === 'watch';
    const isDetails = tail === 'details';

    let id = '';
    if (isWatch || isDetails) {
      id = segments.length === 3 ? segments[1] : segments[2] || '';
    } else if (segments.length >= 2) {
      id = segments.length === 2 ? segments[1] : segments[2] || '';
    }

    if (id) {
      const canonicalUrl = `${origin}/${mediaSeg}/${encodeURIComponent(id)}/details`;
      const details: MediaDetails | null = await withTimeout(tmdb.details(id));

      if (details && details.title) {
        const yearStr = details.year ? ` (${details.year})` : '';
        const actionPrefix = isWatch ? 'Watch ' : '';
        const title = `${actionPrefix}${details.title}${yearStr} — Stream & Details | INVENIO`;
        const description = truncateSeoDescription(
          details.overview ||
            details.description ||
            `Stream ${details.title}${yearStr}, explore cast, trailers, and reviews on INVENIO.`
        );
        const image = details.backdrop || details.banner || details.poster || ogImage;
        const schemaType = mediaSeg === 'tv' ? 'TVSeries' : 'Movie';

        return {
          title,
          description,
          canonicalUrl,
          robots: isWatch ? 'noindex, follow' : 'index, follow, max-image-preview:large',
          ogType: mediaSeg === 'tv' ? 'video.tv_show' : 'video.movie',
          ogImage: image,
          ogImageAlt: `${details.title} on INVENIO`,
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

      return {
        title: `${mediaSeg === 'tv' ? 'TV Series' : 'Movie'} Details | INVENIO`,
        description: DEFAULT_DESCRIPTION,
        canonicalUrl,
        robots: isWatch ? 'noindex, follow' : 'index, follow',
        ogType: mediaSeg === 'tv' ? 'video.tv_show' : 'video.movie',
        ogImage,
        ogImageAlt: DEFAULT_TITLE,
      };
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
      const description = truncateSeoDescription(
        person.biography || `Explore movies, TV series, and credits starring ${person.name} on INVENIO.`
      );
      const image = person.profileUrl || ogImage;
      return {
        title,
        description,
        canonicalUrl,
        robots: 'index, follow, max-image-preview:large',
        ogType: 'profile',
        ogImage: image,
        ogImageAlt: person.name,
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

  // Default: Home / Landing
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

  return out;
}
