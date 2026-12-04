import type {
  LiveSportsResponse,
  SportsGame,
  SportsLeagueSummary,
  SportsTeam,
} from '../../shared/types.js';
import { getAllChannelsInternal } from './liveChannels.js';

interface LeagueConfig {
  id: string;
  name: string;
  shortName: string;
  sportPath: string;
  fallbackLogo: string;
}

const LEAGUE_CONFIGS: LeagueConfig[] = [
  {
    id: 'ncaa-mbb',
    name: 'NCAA Basketball',
    shortName: 'NCAA Basketball',
    sportPath: 'basketball/mens-college-basketball',
    fallbackLogo: 'https://a.espncdn.com/i/teamlogos/ncaa/500/ncaa.png',
  },
  {
    id: 'nhl',
    name: 'National Hockey League',
    shortName: 'NHL',
    sportPath: 'hockey/nhl',
    fallbackLogo: 'https://a.espncdn.com/i/teamlogos/leagues/500/nhl.png',
  },
  {
    id: 'nfl',
    name: 'National Football League',
    shortName: 'NFL',
    sportPath: 'football/nfl',
    fallbackLogo: 'https://a.espncdn.com/i/teamlogos/leagues/500/nfl.png',
  },
  {
    id: 'ncaaf',
    name: 'NCAA Football',
    shortName: 'NCAA Football',
    sportPath: 'football/college-football',
    fallbackLogo: 'https://a.espncdn.com/i/teamlogos/ncaa/500/ncaa.png',
  },
  {
    id: 'nba',
    name: 'National Basketball Association',
    shortName: 'NBA',
    sportPath: 'basketball/nba',
    fallbackLogo: 'https://a.espncdn.com/i/teamlogos/leagues/500/nba.png',
  },
  {
    id: 'f1',
    name: 'Formula 1',
    shortName: 'Formula 1',
    sportPath: 'racing/f1',
    fallbackLogo: 'https://a.espncdn.com/i/teamlogos/leagues/500/f1.png',
  },
  {
    id: 'soccer',
    name: 'Premier League',
    shortName: 'Soccer',
    sportPath: 'soccer/eng.1',
    fallbackLogo: 'https://a.espncdn.com/i/leaguelogos/soccer/500/23.png',
  },
  {
    id: 'ufc',
    name: 'Ultimate Fighting Championship',
    shortName: 'UFC',
    sportPath: 'mma/ufc',
    fallbackLogo: 'https://a.espncdn.com/i/teamlogos/leagues/500/ufc.png',
  },
  {
    id: 'mlb',
    name: 'Major League Baseball',
    shortName: 'MLB',
    sportPath: 'baseball/mlb',
    fallbackLogo: 'https://a.espncdn.com/i/teamlogos/leagues/500/mlb.png',
  },
];

const SPORTS_TTL_MS = 60 * 1000;
const FETCH_TIMEOUT_MS = 5000;

let cachedSports: LiveSportsResponse | null = null;
let sportsCachedAt = 0;
let sportsInFlight: Promise<LiveSportsResponse> | null = null;

function mapCompetitor(comp: any): SportsTeam {
  const team = comp?.team || comp?.athlete || {};
  const record =
    Array.isArray(comp?.records) && comp.records[0]?.summary
      ? String(comp.records[0].summary)
      : undefined;
  return {
    id: String(team.id || comp?.id || Math.random()),
    name: String(team.displayName || team.name || team.shortName || 'TBA'),
    shortName: String(team.shortDisplayName || team.name || team.abbreviation || 'TBA'),
    abbreviation: String(team.abbreviation || (team.shortDisplayName || 'TBA').slice(0, 4).toUpperCase()),
    logo: team.logo || team.logos?.[0]?.href || comp?.athlete?.flag?.href || undefined,
    record,
    score: comp?.score !== undefined ? String(comp.score) : undefined,
    color: team.color ? `#${String(team.color).replace(/^#/, '')}` : undefined,
  };
}

/**
 * Strictly maps a LIVE game to an explicitly matching broadcast or team channel.
 * Never returns an unrelated generic channel or guesses on non-live games.
 */
function matchVerifiedLiveChannelId(
  status: SportsGame['status'],
  awayTeam: string,
  homeTeam: string,
  broadcast: string | undefined,
  channels: Array<{ id: string; name: string; category: string }>
): string | undefined {
  if (status !== 'live') return undefined;

  if (broadcast) {
    const cleanBrd = broadcast.toLowerCase().trim();
    if (cleanBrd.length >= 2) {
      const exact = channels.find((c) => c.name.toLowerCase() === cleanBrd);
      if (exact) return exact.id;
      const direct = channels.find(
        (c) =>
          c.name.toLowerCase().includes(cleanBrd) ||
          (c.name.length >= 3 && cleanBrd.includes(c.name.toLowerCase()))
      );
      if (direct) return direct.id;
    }
  }

  const awayClean = awayTeam.toLowerCase().trim();
  const homeClean = homeTeam.toLowerCase().trim();
  const teamMatch = channels.find(
    (c) =>
      (awayClean.length >= 4 && c.name.toLowerCase().includes(awayClean)) ||
      (homeClean.length >= 4 && c.name.toLowerCase().includes(homeClean))
  );
  if (teamMatch) return teamMatch.id;

  return undefined;
}

async function fetchJsonSafe(url: string): Promise<any | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'INVENIO-Sports/1.0' },
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

async function fetchLeagueScoreboard(
  cfg: LeagueConfig,
  todayStr: string,
  channels: Array<{ id: string; name: string; category: string }>
): Promise<{ summary: SportsLeagueSummary; games: SportsGame[] }> {
  try {
    // Fetch both today's explicit slate AND default scoreboard so today's games are always present
    const [todayData, defaultData] = await Promise.all([
      fetchJsonSafe(`https://site.api.espn.com/apis/site/v2/sports/${cfg.sportPath}/scoreboard?dates=${todayStr}`),
      fetchJsonSafe(`https://site.api.espn.com/apis/site/v2/sports/${cfg.sportPath}/scoreboard`),
    ]);

    const leagueLogo =
      todayData?.leagues?.[0]?.logos?.[0]?.href ||
      defaultData?.leagues?.[0]?.logos?.[0]?.href ||
      cfg.fallbackLogo;

    const mergedById = new Map<string, any>();
    for (const ev of [...(todayData?.events || []), ...(defaultData?.events || [])]) {
      if (ev?.id && !mergedById.has(String(ev.id))) {
        mergedById.set(String(ev.id), ev);
      }
    }

    const games: SportsGame[] = [];

    for (const ev of mergedById.values()) {
      const comp = ev?.competitions?.[0];
      if (!comp) continue;
      const competitors: any[] = Array.isArray(comp.competitors) ? comp.competitors : [];
      if (competitors.length < 2) continue;

      const awayComp = competitors.find((c) => c.homeAway === 'away') || competitors[0];
      const homeComp = competitors.find((c) => c.homeAway === 'home') || competitors[1];

      const awayTeamObj = mapCompetitor(awayComp);
      const homeTeamObj = mapCompetitor(homeComp);

      const state = String(comp?.status?.type?.state || ev?.status?.type?.state || 'pre');
      const status: SportsGame['status'] =
        state === 'in' ? 'live' : state === 'post' ? 'final' : 'scheduled';

      const statusDetail = String(
        comp?.status?.type?.shortDetail ||
          comp?.status?.type?.detail ||
          ev?.status?.type?.shortDetail ||
          ''
      );

      const broadcastName =
        comp?.broadcasts?.[0]?.names?.[0] ||
        comp?.geoBroadcasts?.[0]?.media?.shortName ||
        undefined;

      games.push({
        id: String(ev.id),
        leagueId: cfg.id,
        leagueName: cfg.name,
        leagueShort: cfg.shortName,
        status,
        statusDetail,
        startTime: String(ev.date || ''),
        venue: comp?.venue?.fullName ? String(comp.venue.fullName) : undefined,
        broadcast: broadcastName ? String(broadcastName) : undefined,
        away: awayTeamObj,
        home: homeTeamObj,
        channelId: matchVerifiedLiveChannelId(
          status,
          awayTeamObj.shortName,
          homeTeamObj.shortName,
          broadcastName,
          channels
        ),
      });
    }

    // Order: live now -> earliest upcoming (today before tomorrow/later) -> final
    games.sort((a, b) => {
      const weight = { live: 0, scheduled: 1, final: 2 } as const;
      if (weight[a.status] !== weight[b.status]) {
        return weight[a.status] - weight[b.status];
      }
      const aTime = Date.parse(a.startTime) || 0;
      const bTime = Date.parse(b.startTime) || 0;
      return aTime - bTime;
    });

    const liveCount = games.filter((g) => g.status === 'live').length;
    return {
      summary: {
        id: cfg.id,
        name: cfg.name,
        shortName: cfg.shortName,
        logo: leagueLogo,
        liveCount,
        totalCount: games.length,
      },
      games,
    };
  } catch {
    return {
      summary: {
        id: cfg.id,
        name: cfg.name,
        shortName: cfg.shortName,
        logo: cfg.fallbackLogo,
        liveCount: 0,
        totalCount: 0,
      },
      games: [],
    };
  }
}

export async function getLiveSports(): Promise<LiveSportsResponse> {
  const now = Date.now();
  if (cachedSports && now - sportsCachedAt < SPORTS_TTL_MS) {
    return cachedSports;
  }

  if (!sportsInFlight) {
    sportsInFlight = (async () => {
      try {
        const { channels } = await getAllChannelsInternal().catch(() => ({ channels: [] }));
        const todayStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
        const results = await Promise.all(
          LEAGUE_CONFIGS.map((cfg) => fetchLeagueScoreboard(cfg, todayStr, channels))
        );

        const leagues: SportsLeagueSummary[] = [];
        const gamesByLeague: Record<string, SportsGame[]> = {};
        const allFeaturedCandidates: SportsGame[] = [];

        for (const r of results) {
          leagues.push(r.summary);
          gamesByLeague[r.summary.id] = r.games;
          for (const g of r.games) {
            if (g.status === 'live' || g.status === 'scheduled') {
              allFeaturedCandidates.push(g);
            }
          }
        }

        // Prioritize live now, then today's upcoming games chronologically
        allFeaturedCandidates.sort((a, b) => {
          if (a.status !== b.status) {
            return a.status === 'live' ? -1 : 1;
          }
          const aTime = Date.parse(a.startTime) || 0;
          const bTime = Date.parse(b.startTime) || 0;
          return aTime - bTime;
        });

        const payload: LiveSportsResponse = {
          leagues,
          featured: allFeaturedCandidates.slice(0, 5),
          gamesByLeague,
          updatedAt: Date.now(),
        };

        cachedSports = payload;
        sportsCachedAt = Date.now();
        return payload;
      } finally {
        sportsInFlight = null;
      }
    })();
  }

  return sportsInFlight;
}
