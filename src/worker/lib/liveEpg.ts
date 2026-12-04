import type { LiveProgram } from '../../shared/types.js';

interface RawProgramme {
  start: number;
  stop: number;
  title: string;
  description?: string;
  episodeLabel?: string;
}

interface EpgIndex {
  byChannelId: Map<string, RawProgramme[]>;
  byNormalizedName: Map<string, RawProgramme[]>;
  logosByChannelId: Map<string, string>;
  logosByNormalizedName: Map<string, string>;
}

const EPG_TTL_MS = 60 * 60 * 1000; // 1 hour per spec
const FETCH_TIMEOUT_MS = 7500;

const EPG_FEEDS = [
  'https://i.mjh.nz/PlutoTV/us.xml',
  'https://i.mjh.nz/SamsungTVPlus/us.xml',
  'https://i.mjh.nz/PBS/all.xml',
];

let epgIndex: EpgIndex | null = null;
let epgLoadedAt = 0;
let epgInFlight: Promise<EpgIndex> | null = null;

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '');
}

/**
 * Parses XMLTV timestamp strings like "20261204033000 +0000" or "20261204033000"
 */
function parseXmltvTime(raw: string): number | null {
  const m = raw.trim().match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(?:\s*([+-]\d{4}))?/);
  if (!m) return null;
  const [, y, mo, d, h, mi, s, tz] = m;
  let utcMs = Date.UTC(
    Number(y),
    Number(mo) - 1,
    Number(d),
    Number(h),
    Number(mi),
    Number(s)
  );
  if (tz) {
    const sign = tz[0] === '-' ? -1 : 1;
    const tzHours = Number(tz.slice(1, 3));
    const tzMins = Number(tz.slice(3, 5));
    const offsetMs = sign * (tzHours * 60 + tzMins) * 60_000;
    utcMs -= offsetMs;
  }
  return utcMs;
}

function formatEpisodeLabel(xmltvNsRaw: string): string | undefined {
  // XMLTV ns format is 0-indexed: "43.58." => S44 E59
  const m = xmltvNsRaw.trim().match(/^(\d*)\.(\d*)\./);
  if (!m) return undefined;
  const s = m[1] ? Number(m[1]) + 1 : null;
  const e = m[2] ? Number(m[2]) + 1 : null;
  if (s && e) return `S${String(s).padStart(2, '0')} E${String(e).padStart(2, '0')}`;
  if (e) return `E${String(e).padStart(2, '0')}`;
  return undefined;
}

function extractTagContent(block: string, tagName: string): string | undefined {
  const re = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const m = block.match(re);
  if (!m) return undefined;
  const cleaned = decodeXmlEntities(m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1'));
  return cleaned || undefined;
}

function parseXmltvIntoIndex(xml: string, target: EpgIndex, windowStart: number, windowEnd: number): void {
  const channelNamesById = new Map<string, string[]>();

  // 1. Parse <channel> entries for display-name & icon
  const channelRe = /<channel\s+id="([^"]+)"[^>]*>([\s\S]*?)<\/channel>/gi;
  let chMatch: RegExpExecArray | null;
  while ((chMatch = channelRe.exec(xml)) !== null) {
    const chId = decodeXmlEntities(chMatch[1]);
    const body = chMatch[2];

    const iconMatch = body.match(/<icon\s+[^>]*src="([^"]+)"/i);
    if (iconMatch) {
      const iconUrl = decodeXmlEntities(iconMatch[1]);
      if (iconUrl && !target.logosByChannelId.has(chId)) {
        target.logosByChannelId.set(chId, iconUrl);
      }
    }

    const dnRe = /<display-name[^>]*>([\s\S]*?)<\/display-name>/gi;
    let dnMatch: RegExpExecArray | null;
    const names: string[] = [];
    while ((dnMatch = dnRe.exec(body)) !== null) {
      const n = normalizeName(decodeXmlEntities(dnMatch[1]));
      if (n) {
        names.push(n);
        if (iconMatch && !target.logosByNormalizedName.has(n)) {
          target.logosByNormalizedName.set(n, decodeXmlEntities(iconMatch[1]));
        }
      }
    }
    if (names.length > 0) {
      channelNamesById.set(chId, names);
    }
  }

  // 2. Parse <programme> entries within [windowStart, windowEnd]
  const progRe = /<programme\s+([^>]+)>([\s\S]*?)<\/programme>/gi;
  let pMatch: RegExpExecArray | null;
  while ((pMatch = progRe.exec(xml)) !== null) {
    const attrs = pMatch[1];
    const startAttr = attrs.match(/start="([^"]+)"/i)?.[1];
    const stopAttr = attrs.match(/stop="([^"]+)"/i)?.[1];
    const chanAttr = attrs.match(/channel="([^"]+)"/i)?.[1];
    if (!startAttr || !stopAttr || !chanAttr) continue;

    const start = parseXmltvTime(startAttr);
    const stop = parseXmltvTime(stopAttr);
    if (start === null || stop === null || stop <= start) continue;

    // Discard programs outside current window to keep memory footprint lean
    if (stop < windowStart || start > windowEnd) continue;

    const body = pMatch[2];
    const title = extractTagContent(body, 'title');
    if (!title) continue;

    const subTitle = extractTagContent(body, 'sub-title');
    const desc = extractTagContent(body, 'desc');
    const epRaw = body.match(/<episode-num[^>]*system="xmltv_ns"[^>]*>([\s\S]*?)<\/episode-num>/i)?.[1];
    const episodeLabel = epRaw ? formatEpisodeLabel(epRaw) : undefined;

    let description = desc || subTitle;
    if (episodeLabel && subTitle && !desc) {
      description = `${episodeLabel} · ${subTitle}`;
    } else if (episodeLabel && desc && !desc.startsWith(episodeLabel)) {
      description = `${episodeLabel} ${desc}`;
    }

    const prog: RawProgramme = {
      start,
      stop,
      title,
      description,
      episodeLabel,
    };

    const chId = decodeXmlEntities(chanAttr);
    let list = target.byChannelId.get(chId);
    if (!list) {
      list = [];
      target.byChannelId.set(chId, list);
    }
    list.push(prog);

    const names = channelNamesById.get(chId);
    if (names) {
      for (const n of names) {
        let nameList = target.byNormalizedName.get(n);
        if (!nameList) {
          nameList = [];
          target.byNormalizedName.set(n, nameList);
        }
        nameList.push(prog);
      }
    }
  }
}

async function fetchFeed(url: string): Promise<string | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'INVENIO-EPG/1.0' },
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}

async function loadEpgIndex(): Promise<EpgIndex> {
  const index: EpgIndex = {
    byChannelId: new Map(),
    byNormalizedName: new Map(),
    logosByChannelId: new Map(),
    logosByNormalizedName: new Map(),
  };

  const now = Date.now();
  const windowStart = now - 2 * 60 * 60 * 1000;
  const windowEnd = now + 6 * 60 * 60 * 1000;

  const feeds = await Promise.all(EPG_FEEDS.map((url) => fetchFeed(url)));
  for (const xml of feeds) {
    if (xml && xml.includes('<programme')) {
      parseXmltvIntoIndex(xml, index, windowStart, windowEnd);
    }
  }

  for (const list of index.byChannelId.values()) {
    list.sort((a, b) => a.start - b.start);
  }
  for (const list of index.byNormalizedName.values()) {
    list.sort((a, b) => a.start - b.start);
  }

  return index;
}

export async function warmEpgIfNeeded(): Promise<EpgIndex> {
  const now = Date.now();
  if (epgIndex && now - epgLoadedAt < EPG_TTL_MS) {
    return epgIndex;
  }
  if (!epgInFlight) {
    epgInFlight = (async () => {
      try {
        const built = await loadEpgIndex();
        epgIndex = built;
        epgLoadedAt = Date.now();
        return built;
      } finally {
        epgInFlight = null;
      }
    })();
  }
  return epgInFlight;
}

export function getChannelLogoFallback(
  epgId?: string,
  name?: string,
  plutoHexId?: string
): string | undefined {
  if (!epgIndex) return undefined;
  if (plutoHexId && epgIndex.logosByChannelId.has(plutoHexId)) {
    return epgIndex.logosByChannelId.get(plutoHexId);
  }
  if (epgId && epgIndex.logosByChannelId.has(epgId)) {
    return epgIndex.logosByChannelId.get(epgId);
  }
  if (name) {
    const norm = normalizeName(name);
    if (epgIndex.logosByNormalizedName.has(norm)) {
      return epgIndex.logosByNormalizedName.get(norm);
    }
  }
  return undefined;
}

function toLiveProgram(raw: RawProgramme, nowMs: number, includeProgress: boolean): LiveProgram {
  const duration = Math.max(1, raw.stop - raw.start);
  const progress = includeProgress
    ? Math.min(100, Math.max(0, Math.round(((nowMs - raw.start) / duration) * 100)))
    : undefined;
  const minutesLeft = includeProgress
    ? Math.max(1, Math.ceil((raw.stop - nowMs) / 60_000))
    : undefined;

  return {
    title: raw.title,
    description: raw.description,
    start: raw.start,
    end: raw.stop,
    progress,
    minutesLeft,
    episodeLabel: raw.episodeLabel,
  };
}

export function getChannelEpg(
  channel: { epgId?: string; name: string; plutoHexId?: string },
  atMs: number = Date.now()
): { current: LiveProgram | null; next: LiveProgram | null } {
  if (!epgIndex) return { current: null, next: null };

  const candidates: RawProgramme[] | undefined =
    (channel.plutoHexId && epgIndex.byChannelId.get(channel.plutoHexId)) ||
    (channel.epgId && epgIndex.byChannelId.get(channel.epgId)) ||
    (channel.epgId && epgIndex.byChannelId.get(channel.epgId.split('@')[0])) ||
    epgIndex.byNormalizedName.get(normalizeName(channel.name));

  if (!candidates || candidates.length === 0) {
    return { current: null, next: null };
  }

  let currentRaw: RawProgramme | null = null;
  let nextRaw: RawProgramme | null = null;

  for (let i = 0; i < candidates.length; i++) {
    const p = candidates[i];
    if (p.start <= atMs && p.stop > atMs) {
      currentRaw = p;
      nextRaw = candidates[i + 1] ?? null;
      break;
    }
    if (p.start > atMs) {
      nextRaw = p;
      break;
    }
  }

  return {
    current: currentRaw ? toLiveProgram(currentRaw, atMs, true) : null,
    next: nextRaw ? toLiveProgram(nextRaw, atMs, false) : null,
  };
}
