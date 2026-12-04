import type {
  LiveCategoryCount,
  LiveChannel,
  LiveChannelCategory,
  MaturityAudience,
} from '../../shared/types.js';
import { getChannelEpg, getChannelLogoFallback, warmEpgIfNeeded } from './liveEpg.js';

export interface LiveChannelInternal extends LiveChannel {
  primaryUrl: string;
  fallbackUrls: string[];
  normalizedName: string;
  plutoHexId?: string;
}

interface ParsedEntry {
  tvgId: string;
  tvgLogo: string;
  groupTitle: string;
  name: string;
  url: string;
  sourceLabel: string;
  isGeoBlocked: boolean;
  priority: number;
}

const REGISTRY_TTL_MS = 5 * 60 * 1000;
const FETCH_TIMEOUT_MS = 6500;

const M3U_SOURCES: Array<{ label: string; url: string; priority: number }> = [
  { label: 'Pluto TV', url: 'https://raw.githubusercontent.com/iptv-org/iptv/master/streams/us_pluto.m3u', priority: 1 },
  { label: 'Samsung TV Plus', url: 'https://raw.githubusercontent.com/iptv-org/iptv/master/streams/us_samsung.m3u', priority: 2 },
  { label: 'Plex', url: 'https://raw.githubusercontent.com/iptv-org/iptv/master/streams/us_plex.m3u', priority: 3 },
  { label: 'Roku', url: 'https://raw.githubusercontent.com/iptv-org/iptv/master/streams/us_roku.m3u', priority: 4 },
  { label: 'PBS', url: 'https://raw.githubusercontent.com/iptv-org/iptv/master/streams/us_pbs.m3u', priority: 5 },
  { label: 'Tubi', url: 'https://raw.githubusercontent.com/iptv-org/iptv/master/streams/us_tubi.m3u', priority: 6 },
  { label: 'Xumo', url: 'https://raw.githubusercontent.com/iptv-org/iptv/master/streams/us_xumo.m3u', priority: 7 },
  { label: 'Stirr', url: 'https://raw.githubusercontent.com/iptv-org/iptv/master/streams/us_stirr.m3u', priority: 8 },
  { label: 'Pluto TV CA', url: 'https://raw.githubusercontent.com/iptv-org/iptv/master/streams/ca_pluto.m3u', priority: 9 },
  { label: 'Samsung CA', url: 'https://raw.githubusercontent.com/iptv-org/iptv/master/streams/ca_samsung.m3u', priority: 10 },
  { label: 'Pluto TV UK', url: 'https://raw.githubusercontent.com/iptv-org/iptv/master/streams/uk_pluto.m3u', priority: 11 },
  { label: 'Samsung UK', url: 'https://raw.githubusercontent.com/iptv-org/iptv/master/streams/uk_samsung.m3u', priority: 12 },
  { label: 'iptv-org US', url: 'https://iptv-org.github.io/iptv/countries/us.m3u', priority: 13 },
  { label: 'iptv-org CA', url: 'https://iptv-org.github.io/iptv/countries/ca.m3u', priority: 14 },
  { label: 'iptv-org UK', url: 'https://iptv-org.github.io/iptv/countries/uk.m3u', priority: 15 },
  { label: 'iptv-org Sports', url: 'https://iptv-org.github.io/iptv/categories/sports.m3u', priority: 16 },
  { label: 'iptv-org News', url: 'https://iptv-org.github.io/iptv/categories/news.m3u', priority: 17 },
  { label: 'iptv-org Kids', url: 'https://iptv-org.github.io/iptv/categories/kids.m3u', priority: 18 },
];

let cachedChannels: LiveChannelInternal[] | null = null;
let cachedAt = 0;
let inFlightLoad: Promise<LiveChannelInternal[]> | null = null;

const ADULT_BLOCK_RE = /\b(xxx|porn|porno|adult|erotic|erotica|brazzers|playboy|penthouse|hustler|vivid|nude|sex|18\+|nsfw)\b/i;
const KIDS_RE = /\b(kids|cartoon\s*network|boomerang|disney\s*(channel|jr|junior|xd)?|nickelodeon|nick\s*jr|nicktoons|pbs\s*kids|metv\s*toons|paw\s*patrol|spongebob|peppa\s*pig|sesame\s*street|cocomelon|baby\s*first|kartoon|moonbug|ducktv|teen\s*nick|kabillion|pocket\.?watch|lego|icarly|phineas|mickey\s*mouse|tom\s*and\s*jerry|scooby|cbbc|cbeebies|treehouse|teletoon|ytv)\b/i;
const ADULT_ANIMATION_RE = /\b(adult\s*swim|rick\s*(&|and)\s*morty|family\s*guy|south\s*park|american\s*dad|futurama|bob'?s\s*burgers|archer|aqua\s*teen|robot\s*chicken|bojack|hazbin|beavis|butt-head)\b/i;
const SPORTS_RE = /\b(sport|sports|espn|fox\s*sports|fs1|fs2|nfl|nba|nhl|mlb|ncaa|ufc|wwe|mma|boxing|golf|tennis|soccer|football|baseball|basketball|hockey|racing|nascar|f1|formula\s*1|acc\s*network|sec\s*network|big\s*12|big\s*ten|pac-12|stadium|fubo|dazn|bein|cbs\s*sports|nbc\s*sports|tnt\s*sports|msg|nesn|yes\s*network|marquee|bally|fanduel|draftkings|wrestling|aew|pbr|nhra|moto|surfing|wsl|pickleball|cornhole|tsn|sportsnet|sky\s*sports)\b/i;
const NEWS_RE = /\b(news|cnn|msnbc|fox\s*news|fox\s*business|cnbc|bbc\s*(news|world)?|abc\s*news|cbs\s*news|nbc\s*news|al\s*jazeera|bloomberg|cheddar|reuters|euronews|sky\s*news|france\s*24|dw\s*news|nhk\s*world|cgtn|newsnation|weather|accuweather|fox\s*weather|court\s*tv|scripps|livenow|eyewitness|cbc\s*news|ctv\s*news|cp24|global\s*news)\b/i;
const LOCALS_RE = /^(wabc|wcbs|wnbc|wnyw|wpix|wten|kabc|kcbs|knbc|ktla|kttv|kcal|wgn|pbs|cw|cbc\s*television|ctv|global\s*tv|citytv)\b|\b(abc|cbs|nbc|fox|cw)\s*(:|\d|west|east|new\s*york|los\s*angeles|sacramento|chicago|local|news\s*\d)|(\blocal\b|\blive\s*news:\s*fox\s*local\b)/i;
const SHOWS_247_RE = /\b(24\/7|adventure\s*time|american\s*dad|bob'?s\s*burgers|dexter|dragon\s*ball|family\s*guy|futurama|icarly|mickey\s*mouse|phineas\s*and\s*ferb|regular\s*show|rick\s*(&|and)\s*morty|seinfeld|simpsons|the\s*office|friends|sanford|king\s*of\s*queens|everyone\s*loves|classic\s*tv|catchy\s*comedy|baywatch|csi|ncis|forensic|unsolved\s*mysteries|mythbusters|hell'?s\s*kitchen|storage\s*wars|american\s*pickers|rifftrax|mst3k|mystery\s*science|bbc\s*earth|top\s*gear|kitchen\s*nightmares|fear\s*factor)\b/i;

function cleanChannelName(raw: string): string {
  return raw
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\((?:720p|1080p|480p|360p|540p|576p|4k|sd|hd|fhd|uhd|geo-blocked|not\s*24\/7|english)\)/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeChannelKey(name: string): string {
  return cleanChannelName(name)
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '');
}

function slugifyId(name: string): string {
  const base = cleanChannelName(name)
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return base || `ch-${Math.random().toString(36).slice(2, 8)}`;
}

function classifyCategory(
  name: string,
  groupTitle: string
): Exclude<LiveChannelCategory, 'All channels'> {
  const text = `${name} ${groupTitle}`.toLowerCase();

  if (LOCALS_RE.test(name) || /\b(local|locals|pbs)\b/i.test(groupTitle)) {
    return 'Locals';
  }
  if (!ADULT_ANIMATION_RE.test(text) && (KIDS_RE.test(text) || /\b(kids|children|family)\b/i.test(groupTitle))) {
    return 'Kids';
  }
  if (SPORTS_RE.test(text) || /\bsports?\b/i.test(groupTitle)) {
    return 'Sports';
  }
  if (NEWS_RE.test(text) || /\bnews\b/i.test(groupTitle)) {
    return 'News';
  }
  if (SHOWS_247_RE.test(text) || /\b(24\/7|comedy|classic|series|shows|documentary)\b/i.test(groupTitle)) {
    return '24/7';
  }
  return 'Entertainment';
}

function classifyAudience(
  name: string,
  category: Exclude<LiveChannelCategory, 'All channels'>
): MaturityAudience {
  if (category === 'Kids' && !ADULT_ANIMATION_RE.test(name) && !ADULT_BLOCK_RE.test(name)) {
    return 'kids';
  }
  return 'mature';
}

function parseExtinfAttributes(header: string): {
  tvgId: string;
  tvgLogo: string;
  groupTitle: string;
  name: string;
} {
  const attr = (key: string): string => {
    const match = header.match(new RegExp(`${key}="([^"]*)"`, 'i'));
    return match ? match[1].trim() : '';
  };

  const commaIdx = header.lastIndexOf(',');
  const rawName = commaIdx >= 0 ? header.slice(commaIdx + 1).trim() : '';
  return {
    tvgId: attr('tvg-id'),
    tvgLogo: attr('tvg-logo'),
    groupTitle: attr('group-title'),
    name: rawName,
  };
}

function parseM3uText(content: string, sourceLabel: string, priority: number): ParsedEntry[] {
  const lines = content.split(/\r?\n/);
  const entries: ParsedEntry[] = [];
  let pendingMeta: ReturnType<typeof parseExtinfAttributes> | null = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    if (line.startsWith('#EXTINF')) {
      pendingMeta = parseExtinfAttributes(line);
      continue;
    }

    if (line.startsWith('#')) {
      continue;
    }

    if (pendingMeta && /^https?:\/\//i.test(line)) {
      if (!ADULT_BLOCK_RE.test(pendingMeta.name)) {
        const isGeoBlocked = /\[geo-blocked\]/i.test(pendingMeta.name);
        const cleanedName = cleanChannelName(pendingMeta.name);
        if (cleanedName) {
          entries.push({
            tvgId: pendingMeta.tvgId,
            tvgLogo: pendingMeta.tvgLogo,
            groupTitle: pendingMeta.groupTitle,
            name: cleanedName,
            url: line,
            sourceLabel,
            isGeoBlocked,
            priority,
          });
        }
      }
      pendingMeta = null;
    } else {
      pendingMeta = null;
    }
  }

  return entries;
}

function extractPlutoHexId(url: string): string | undefined {
  const match = url.match(/jmp2\.uk\/plu-([a-f0-9]{16,})\.m3u8/i);
  return match ? match[1] : undefined;
}

async function fetchSourcePlaylist(source: { label: string; url: string; priority: number }): Promise<ParsedEntry[]> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    const res = await fetch(source.url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'INVENIO-Live/1.0',
        Accept: 'application/x-mpegURL, text/plain, */*',
      },
    });
    clearTimeout(timer);
    if (!res.ok) return [];
    const text = await res.text();
    if (!text.includes('#EXTINF')) return [];
    return parseM3uText(text, source.label, source.priority);
  } catch {
    return [];
  }
}

async function buildChannelRegistry(): Promise<LiveChannelInternal[]> {
  const results = await Promise.all(
    M3U_SOURCES.map(async (src) => fetchSourcePlaylist(src))
  );

  const flatEntries: ParsedEntry[] = results.flat();

  // Rank entries for the same channel so HTTPS & non-geo-blocked FAST streams always come first
  flatEntries.sort((a, b) => {
    const aHttps = a.url.startsWith('https://') ? 0 : 1;
    const bHttps = b.url.startsWith('https://') ? 0 : 1;
    if (aHttps !== bHttps) return aHttps - bHttps;
    if (a.isGeoBlocked !== b.isGeoBlocked) return a.isGeoBlocked ? 1 : -1;
    return a.priority - b.priority;
  });

  const byNormKey = new Map<
    string,
    {
      name: string;
      logo: string;
      tvgId: string;
      groupTitle: string;
      plutoHexId?: string;
      urls: string[];
      sourceLabels: string[];
      hasHttps: boolean;
    }
  >();

  for (const entry of flatEntries) {
    if (ADULT_BLOCK_RE.test(entry.groupTitle)) continue;

    // On HTTPS pages, plain HTTP streams are blocked as Mixed Content by browsers and rejected by SSRF guard
    // Only include HTTPS streams (or fallback to HTTP only if we have a tunnel or non-mixed environment)
    if (!entry.url.startsWith('https://')) continue;

    const norm = normalizeChannelKey(entry.name);
    if (!norm) continue;

    const plutoHexId = extractPlutoHexId(entry.url);
    const existing = byNormKey.get(norm);

    if (!existing) {
      byNormKey.set(norm, {
        name: entry.name,
        logo: entry.tvgLogo,
        tvgId: entry.tvgId,
        groupTitle: entry.groupTitle,
        plutoHexId,
        urls: [entry.url],
        sourceLabels: [entry.sourceLabel],
        hasHttps: entry.url.startsWith('https://'),
      });
    } else {
      if (!existing.logo && entry.tvgLogo) existing.logo = entry.tvgLogo;
      if (!existing.tvgId && entry.tvgId) existing.tvgId = entry.tvgId;
      if (!existing.plutoHexId && plutoHexId) existing.plutoHexId = plutoHexId;
      if (!existing.urls.includes(entry.url)) {
        existing.urls.push(entry.url);
      }
      if (!existing.sourceLabels.includes(entry.sourceLabel)) {
        existing.sourceLabels.push(entry.sourceLabel);
      }
    }
  }

  const usedIds = new Set<string>();
  const channels: LiveChannelInternal[] = [];

  for (const [normKey, record] of byNormKey.entries()) {
    let id = slugifyId(record.name);
    if (usedIds.has(id)) {
      let counter = 2;
      while (usedIds.has(`${id}-${counter}`)) counter += 1;
      id = `${id}-${counter}`;
    }
    usedIds.add(id);

    const category = classifyCategory(record.name, record.groupTitle);
    const audience = classifyAudience(record.name, category);
    const epgFallbackLogo = getChannelLogoFallback(record.tvgId, record.name, record.plutoHexId);

    const tunnelBase = process.env.LIVE_RESOLVER_TUNNEL_URL?.trim().replace(/\/+$/, '');
    const tunnelUrl = tunnelBase && /^https:\/\//i.test(tunnelBase)
      ? `${tunnelBase}/r/${encodeURIComponent(id)}`
      : null;

    const allUrls = tunnelUrl ? [...record.urls, tunnelUrl] : record.urls;

    channels.push({
      id,
      name: record.name,
      logo: record.logo || epgFallbackLogo || undefined,
      category,
      audience,
      epgId: record.plutoHexId || record.tvgId || undefined,
      groupTitle: record.groupTitle || undefined,
      sourceLabels: record.sourceLabels,
      primaryUrl: allUrls[0],
      fallbackUrls: allUrls.slice(1),
      normalizedName: normKey,
      plutoHexId: record.plutoHexId,
    });
  }

  channels.sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
  return channels;
}

export async function getAllChannelsInternal(): Promise<{ channels: LiveChannelInternal[]; cached: boolean }> {
  const now = Date.now();
  if (cachedChannels && now - cachedAt < REGISTRY_TTL_MS && cachedChannels.length > 0) {
    return { channels: cachedChannels, cached: true };
  }

  if (!inFlightLoad) {
    inFlightLoad = (async () => {
      try {
        await warmEpgIfNeeded().catch(() => undefined);
        const built = await buildChannelRegistry();
        if (built.length > 0) {
          cachedChannels = built;
          cachedAt = Date.now();
        }
        return cachedChannels ?? built;
      } finally {
        inFlightLoad = null;
      }
    })();
  }

  const channels = await inFlightLoad;
  return { channels, cached: false };
}

export async function getChannelInternalById(id: string): Promise<LiveChannelInternal | undefined> {
  const { channels } = await getAllChannelsInternal();
  return channels.find((ch) => ch.id === id);
}

export async function getChannelCandidates(id: string): Promise<{ channel: LiveChannelInternal; candidates: string[] } | null> {
  const ch = await getChannelInternalById(id);
  if (!ch) return null;
  return {
    channel: ch,
    candidates: [ch.primaryUrl, ...ch.fallbackUrls].filter(Boolean),
  };
}

export function buildCategoryCounts(channels: LiveChannel[]): LiveCategoryCount[] {
  const order: LiveChannelCategory[] = [
    'All channels',
    '24/7',
    'Sports',
    'News',
    'Entertainment',
    'Kids',
    'Locals',
  ];

  const counts = new Map<LiveChannelCategory, number>();
  for (const cat of order) counts.set(cat, 0);
  counts.set('All channels', channels.length);

  for (const ch of channels) {
    counts.set(ch.category, (counts.get(ch.category) ?? 0) + 1);
  }

  return order.map((cat) => ({
    id: cat,
    label: cat,
    count: counts.get(cat) ?? 0,
  }));
}

export async function getPublicChannels(options: {
  audience?: MaturityAudience;
  category?: string;
  query?: string;
  sort?: string;
  limit?: number;
}): Promise<{
  channels: LiveChannel[];
  categories: LiveCategoryCount[];
  totalCount: number;
  cached: boolean;
}> {
  const audience: MaturityAudience = options.audience === 'kids' ? 'kids' : 'mature';
  const { channels: rawChannels, cached } = await getAllChannelsInternal();
  const now = Date.now();

  const audienceScoped =
    audience === 'kids'
      ? rawChannels.filter((ch) => ch.audience === 'kids')
      : rawChannels;

  const publicAll: LiveChannel[] = audienceScoped.map((ch) => {
    const epg = getChannelEpg(
      {
        epgId: ch.epgId,
        name: ch.name,
        plutoHexId: ch.plutoHexId,
      },
      now
    );
    return {
      id: ch.id,
      name: ch.name,
      logo: ch.logo || getChannelLogoFallback(ch.epgId, ch.name, ch.plutoHexId),
      category: ch.category,
      audience: ch.audience,
      epgId: ch.epgId,
      groupTitle: ch.groupTitle,
      sourceLabels: ch.sourceLabels,
      currentProgram: epg.current,
      nextProgram: epg.next,
    };
  });

  const categories = buildCategoryCounts(publicAll);

  let filtered = publicAll;

  if (options.category && options.category !== 'All channels') {
    const targetCat = options.category.toLowerCase();
    filtered = filtered.filter((ch) => ch.category.toLowerCase() === targetCat);
  }

  if (options.query && options.query.trim()) {
    const q = options.query.trim().toLowerCase();
    filtered = filtered.filter(
      (ch) =>
        ch.name.toLowerCase().includes(q) ||
        ch.category.toLowerCase().includes(q) ||
        (ch.currentProgram?.title?.toLowerCase().includes(q) ?? false) ||
        (ch.currentProgram?.description?.toLowerCase().includes(q) ?? false)
    );
  }

  if (options.sort === 'epg') {
    filtered = [...filtered].sort((a, b) => {
      const aHas = a.currentProgram ? 1 : 0;
      const bHas = b.currentProgram ? 1 : 0;
      if (aHas !== bHas) return bHas - aHas;
      return a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
    });
  } else if (options.sort === 'z-a') {
    filtered = [...filtered].sort((a, b) =>
      b.name.localeCompare(a.name, 'en', { sensitivity: 'base' })
    );
  } else {
    filtered = [...filtered].sort((a, b) =>
      a.name.localeCompare(b.name, 'en', { sensitivity: 'base' })
    );
  }

  const maxLimit = options.limit && options.limit > 0 ? Math.min(options.limit, 5000) : 5000;
  const sliced = filtered.slice(0, maxLimit);

  return {
    channels: sliced,
    categories,
    totalCount: filtered.length,
    cached,
  };
}
