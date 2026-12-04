import React, { useEffect, useMemo, useState, useCallback } from 'react';
import { Search, Star, ChevronDown, Tv, Trophy, ArrowLeft, Radio } from 'lucide-react';
import type {
  LiveChannel,
  LiveChannelCategory,
  LiveChannelsResponse,
  LiveSportsResponse,
  MaturityAudience,
  MediaItem,
  SportsGame,
} from '../types.js';
import { fetchLiveChannels, fetchLiveSports } from '../lib/api.js';

interface LiveRouteProps {
  audience: MaturityAudience;
  profileId: string | null;
  initialCategory?: string;
  initialLeague?: string;
  onPlayChannel: (media: MediaItem) => void;
  onRouteStateChange?: (state: { category?: string; league?: string }) => void;
}

type SortMode = 'a-z' | 'z-a' | 'epg';

function loadFavoriteIds(profileId: string | null): Set<string> {
  try {
    const raw = localStorage.getItem(`invenio_live_favorites:${profileId || 'default'}`);
    if (!raw) return new Set();
    return new Set(JSON.parse(raw) as string[]);
  } catch {
    return new Set();
  }
}

function saveFavoriteIds(profileId: string | null, ids: Set<string>): void {
  try {
    localStorage.setItem(
      `invenio_live_favorites:${profileId || 'default'}`,
      JSON.stringify(Array.from(ids))
    );
  } catch {
    /* ignore */
  }
}

function getRelativeScheduleInfo(iso: string): {
  time: string;
  relativeDay: string;
  dateShort: string;
  isToday: boolean;
  isTomorrow: boolean;
  compactSub: string;
  cardLabel: string;
} {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) {
    return {
      time: 'TBA',
      relativeDay: '',
      dateShort: '',
      isToday: false,
      isTomorrow: false,
      compactSub: '',
      cardLabel: 'TBA',
    };
  }

  const d = new Date(ts);
  const now = new Date();
  const startOfGame = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const diffDays = Math.round((startOfGame - startOfToday) / (24 * 60 * 60 * 1000));

  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const dateShort = d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  const weekdayShort = d.toLocaleDateString([], { weekday: 'short' });

  const isToday = diffDays === 0;
  const isTomorrow = diffDays === 1;

  const relativeDay = isToday ? 'Today' : isTomorrow ? 'Tomorrow' : `${weekdayShort}, ${dateShort}`;
  const compactSub = isToday ? 'Today' : isTomorrow ? 'Tomorrow' : dateShort;
  const cardLabel = isToday
    ? `Today · ${time}`
    : isTomorrow
      ? `Tomorrow · ${time}`
      : `${weekdayShort}, ${dateShort} · ${time}`;

  return {
    time,
    relativeDay,
    dateShort,
    isToday,
    isTomorrow,
    compactSub,
    cardLabel,
  };
}

function formatLeagueCountText(leagueId: string, count: number): string {
  if (leagueId === 'f1') return `${count} ${count === 1 ? 'race' : 'races'}`;
  if (leagueId === 'ufc') return `${count} ${count === 1 ? 'card' : 'cards'}`;
  return `${count} ${count === 1 ? 'game' : 'games'}`;
}

export const LiveRoute: React.FC<LiveRouteProps> = ({
  audience,
  profileId,
  initialCategory,
  initialLeague,
  onPlayChannel,
  onRouteStateChange,
}) => {
  const isKids = audience === 'kids';

  const [channelsData, setChannelsData] = useState<LiveChannelsResponse | null>(null);
  const [sportsData, setSportsData] = useState<LiveSportsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>(
    initialCategory || 'All channels'
  );
  const [selectedLeague, setSelectedLeague] = useState<string | null>(
    !isKids && initialLeague ? initialLeague : null
  );
  const [sortMode, setSortMode] = useState<SortMode>('a-z');
  const [sortMenuOpen, setSortMenuOpen] = useState(false);

  const [featuredIndex, setFeaturedIndex] = useState(0);
  const [displayLimit, setDisplayLimit] = useState(300);
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(() => loadFavoriteIds(profileId));
  const [failedLogos, setFailedLogos] = useState<Set<string>>(new Set());

  useEffect(() => {
    setDisplayLimit(300);
  }, [selectedCategory, searchQuery, sortMode]);

  useEffect(() => {
    setFavoriteIds(loadFavoriteIds(profileId));
  }, [profileId]);

  useEffect(() => {
    if (isKids && selectedLeague) {
      setSelectedLeague(null);
    }
  }, [isKids, selectedLeague]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [chRes, spRes] = await Promise.all([
        fetchLiveChannels({ audience, limit: 5000 }),
        isKids ? Promise.resolve(null) : fetchLiveSports(audience).catch(() => null),
      ]);
      setChannelsData(chRes);
      if (spRes) setSportsData(spRes);
    } catch {
      setError('Could not load Live TV channels right now.');
    } finally {
      setLoading(false);
    }
  }, [audience, isKids]);

  useEffect(() => {
    void loadData();
    const interval = window.setInterval(() => {
      void fetchLiveChannels({ audience, limit: 5000 })
        .then((res) => setChannelsData(res))
        .catch(() => undefined);
      if (!isKids) {
        void fetchLiveSports(audience)
          .then((sp) => setSportsData(sp))
          .catch(() => undefined);
      }
    }, 60_000);
    return () => window.clearInterval(interval);
  }, [loadData, audience, isKids]);

  const toggleFavorite = (e: React.MouseEvent, channelId: string) => {
    e.stopPropagation();
    const next = new Set(favoriteIds);
    if (next.has(channelId)) next.delete(channelId);
    else next.add(channelId);
    setFavoriteIds(next);
    saveFavoriteIds(profileId, next);
  };

  const handleSelectCategory = (catId: string) => {
    setSelectedLeague(null);
    setSelectedCategory(catId);
    onRouteStateChange?.({ category: catId, league: undefined });
  };

  const handleSelectLeague = (leagueId: string) => {
    setSelectedLeague(leagueId);
    onRouteStateChange?.({ league: leagueId });
  };

  const launchChannel = (ch: LiveChannel) => {
    onPlayChannel({
      id: ch.id,
      provider: 'live',
      title: ch.name,
      poster: ch.logo || '',
      logo: ch.logo || '',
      overview: ch.currentProgram?.description || ch.currentProgram?.title || `${ch.category} Live TV`,
      type: 'movie',
      genre: [ch.category],
    });
  };

  const allChannels = channelsData?.channels || [];

  const resolvePlayableGameChannel = useCallback(
    (game: SportsGame): LiveChannel | null => {
      if (game.status !== 'live' || !game.channelId) return null;
      return allChannels.find((c) => c.id === game.channelId) || null;
    },
    [allChannels]
  );

  // Only open player if the game is currently LIVE AND matched to a verified live channel
  const handleLaunchGame = (game: SportsGame) => {
    const matched = resolvePlayableGameChannel(game);
    if (!matched) return;
    launchChannel(matched);
  };

  const sidebarCategories = useMemo(() => {
    const rawCats = channelsData?.categories || [];
    const baseOrder: LiveChannelCategory[] = isKids
      ? ['All channels', 'Kids']
      : ['All channels', '24/7', 'Sports', 'News', 'Entertainment', 'Kids', 'Locals'];

    const countById = new Map<string, number>();
    for (const c of rawCats) countById.set(c.id, c.count);

    const favCount = allChannels.filter((c) => favoriteIds.has(c.id)).length;

    const list: Array<{ id: string; label: string; count: number }> = [
      { id: 'All channels', label: 'All channels', count: countById.get('All channels') ?? allChannels.length },
      { id: 'Favorites', label: 'Favorites', count: favCount },
    ];

    for (const cat of baseOrder) {
      if (cat === 'All channels') continue;
      list.push({
        id: cat,
        label: cat,
        count: countById.get(cat) ?? 0,
      });
    }
    return list;
  }, [channelsData, allChannels, favoriteIds, isKids]);

  const displayedChannels = useMemo(() => {
    let list = [...allChannels];

    if (selectedCategory === 'Favorites') {
      list = list.filter((c) => favoriteIds.has(c.id));
    } else if (selectedCategory && selectedCategory !== 'All channels') {
      list = list.filter((c) => c.category.toLowerCase() === selectedCategory.toLowerCase());
    }

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.category.toLowerCase().includes(q) ||
          (c.currentProgram?.title?.toLowerCase().includes(q) ?? false) ||
          (c.currentProgram?.description?.toLowerCase().includes(q) ?? false)
      );
    }

    if (sortMode === 'z-a') {
      list.sort((a, b) => b.name.localeCompare(a.name, 'en', { sensitivity: 'base' }));
    } else if (sortMode === 'epg') {
      list.sort((a, b) => {
        const aHas = a.currentProgram ? 1 : 0;
        const bHas = b.currentProgram ? 1 : 0;
        if (aHas !== bHas) return bHas - aHas;
        return a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
      });
    } else {
      list.sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
    }

    return list;
  }, [allChannels, selectedCategory, favoriteIds, searchQuery, sortMode]);

  const featuredGames = sportsData?.featured || [];
  const heroGame = featuredGames[featuredIndex] || featuredGames[0] || null;
  const heroPlayableChannel = heroGame ? resolvePlayableGameChannel(heroGame) : null;
  const heroSchedule = heroGame ? getRelativeScheduleInfo(heroGame.startTime) : null;

  const activeLeagueSummary = useMemo(
    () => sportsData?.leagues.find((l) => l.id === selectedLeague) || null,
    [sportsData, selectedLeague]
  );
  const activeLeagueGames = selectedLeague ? sportsData?.gamesByLeague[selectedLeague] || [] : [];

  const sortLabel =
    sortMode === 'a-z' ? 'Sorted A–Z' : sortMode === 'z-a' ? 'Sorted Z–A' : 'Live Guide First';

  return (
    <div className="relative h-[100dvh] bg-[#000000] text-white overflow-hidden">
      {/* Blurred Ambient Live TV Layer — soft unidentifiable colors behind glass */}
      <div
        aria-hidden="true"
        className="relative h-full overflow-hidden pt-20 sm:pt-24 pb-16 px-4 sm:px-8 lg:px-10 max-w-[1440px] mx-auto blur-[44px] scale-110 opacity-75 saturate-150 pointer-events-none select-none"
      >
        <div className="absolute -top-10 left-[8%] w-72 h-72 rounded-full bg-[#E50914]/35 pointer-events-none" />
        <div className="absolute top-36 right-[10%] w-80 h-80 rounded-full bg-[#2563eb]/30 pointer-events-none" />
        <div className="absolute bottom-24 left-[28%] w-72 h-72 rounded-full bg-[#f59e0b]/20 pointer-events-none" />
        <div className="absolute bottom-12 right-[22%] w-64 h-64 rounded-full bg-[#10b981]/20 pointer-events-none" />

      {/* Hero Sports Banner + Featured Matchups */}
      {!isKids && !selectedLeague && !searchQuery.trim() && heroGame && heroSchedule && (
        <section className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_330px] gap-4 mb-8">
          {/* Hero Matchup Card — strictly non-interactive unless LIVE with verified stream */}
          <div
            onClick={heroPlayableChannel ? () => handleLaunchGame(heroGame) : undefined}
            role={heroPlayableChannel ? 'button' : undefined}
            tabIndex={heroPlayableChannel ? 0 : undefined}
            onKeyDown={
              heroPlayableChannel
                ? (e) => {
                    if (e.key === 'Enter' || e.key === ' ') handleLaunchGame(heroGame);
                  }
                : undefined
            }
            className={`relative rounded-2xl overflow-hidden border border-white/[0.08] bg-[#0a0a0d] min-h-[300px] sm:min-h-[360px] flex flex-col justify-between group ${
              heroPlayableChannel ? 'cursor-pointer hover:border-white/20' : 'cursor-default'
            }`}
          >
            {/* Atmospheric Arena & Team Gradient Glow */}
            <div
              className={`absolute inset-0 pointer-events-none opacity-65 transition-opacity ${
                heroPlayableChannel ? 'group-hover:opacity-80' : ''
              }`}
              style={{
                background: `radial-gradient(circle at 22% 45%, ${heroGame.away.color || '#7c1d26'}44 0%, transparent 48%), radial-gradient(circle at 78% 45%, ${heroGame.home.color || '#133b7a'}44 0%, transparent 48%), linear-gradient(180deg, rgba(20,20,28,0.6) 0%, rgba(7,7,10,0.96) 100%)`,
              }}
            />

            <div className="relative z-10 flex-1 grid grid-cols-3 items-center px-4 sm:px-10 py-8 gap-2 sm:gap-6">
              {/* Away Team */}
              <div className="flex flex-col items-center text-center min-w-0">
                {heroGame.away.logo ? (
                  <img
                    src={heroGame.away.logo}
                    alt={heroGame.away.name}
                    referrerPolicy="no-referrer"
                    className="w-16 h-16 sm:w-24 sm:h-24 object-contain mb-3 drop-shadow-[0_8px_20px_rgba(0,0,0,0.7)]"
                  />
                ) : (
                  <div className="w-16 h-16 sm:w-24 sm:h-24 rounded-full bg-white/10 flex items-center justify-center text-lg font-bold mb-3">
                    {heroGame.away.abbreviation}
                  </div>
                )}
                <div className="text-[10px] sm:text-xs font-medium tracking-[0.16em] text-white/60 uppercase truncate max-w-full">
                  {heroGame.away.abbreviation}
                </div>
                <div className="text-sm sm:text-2xl font-extrabold tracking-tight text-white uppercase truncate max-w-full mt-0.5">
                  {heroGame.away.shortName}
                </div>
                {heroGame.away.record && (
                  <div className="text-xs sm:text-sm font-medium text-white/60 tabular-nums mt-1">
                    {heroGame.away.record}
                  </div>
                )}
              </div>

              {/* Center Score / VS + Start Time */}
              <div className="flex flex-col items-center text-center">
                {sportsData?.leagues.find((l) => l.id === heroGame.leagueId)?.logo ? (
                  <img
                    src={sportsData.leagues.find((l) => l.id === heroGame.leagueId)?.logo}
                    alt={heroGame.leagueShort}
                    referrerPolicy="no-referrer"
                    className="w-9 h-9 sm:w-12 sm:h-12 object-contain mb-3 opacity-90 drop-shadow-[0_4px_12px_rgba(0,0,0,0.6)]"
                  />
                ) : (
                  <div className="text-[11px] font-semibold tracking-[0.16em] text-white/55 uppercase mb-2">
                    {heroGame.leagueShort}
                  </div>
                )}

                {heroGame.status === 'live' ? (
                  <>
                    <div className="flex items-center gap-1.5 text-[11px] sm:text-xs font-bold tracking-[0.18em] text-[#ff4d4f] uppercase">
                      <span className="w-2 h-2 rounded-full bg-[#ff4d4f] animate-pulse" />
                      <span>LIVE NOW</span>
                    </div>
                    <div className="text-3xl sm:text-5xl font-extrabold tracking-tight text-white tabular-nums mt-2">
                      {heroGame.away.score ?? '0'} — {heroGame.home.score ?? '0'}
                    </div>
                    <div className="text-xs sm:text-sm text-white/65 tabular-nums mt-2">
                      {heroGame.statusDetail}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="text-sm sm:text-lg font-black tracking-[0.22em] text-white/45 uppercase">
                      VS
                    </div>
                    <div className="text-2xl sm:text-4xl font-extrabold tracking-tight text-white tabular-nums mt-1.5 drop-shadow-sm">
                      {heroSchedule.time}
                    </div>
                    <div className="text-xs sm:text-sm font-medium text-white/75 mt-1">
                      {heroSchedule.isToday || heroSchedule.isTomorrow
                        ? `${heroSchedule.relativeDay} · ${heroSchedule.dateShort}`
                        : heroSchedule.relativeDay}
                    </div>
                  </>
                )}
              </div>

              {/* Home Team */}
              <div className="flex flex-col items-center text-center min-w-0">
                {heroGame.home.logo ? (
                  <img
                    src={heroGame.home.logo}
                    alt={heroGame.home.name}
                    referrerPolicy="no-referrer"
                    className="w-16 h-16 sm:w-24 sm:h-24 object-contain mb-3 drop-shadow-[0_8px_20px_rgba(0,0,0,0.7)]"
                  />
                ) : (
                  <div className="w-16 h-16 sm:w-24 sm:h-24 rounded-full bg-white/10 flex items-center justify-center text-lg font-bold mb-3">
                    {heroGame.home.abbreviation}
                  </div>
                )}
                <div className="text-[10px] sm:text-xs font-medium tracking-[0.16em] text-white/60 uppercase truncate max-w-full">
                  {heroGame.home.abbreviation}
                </div>
                <div className="text-sm sm:text-2xl font-extrabold tracking-tight text-white uppercase truncate max-w-full mt-0.5">
                  {heroGame.home.shortName}
                </div>
                {heroGame.home.record && (
                  <div className="text-xs sm:text-sm font-medium text-white/60 tabular-nums mt-1">
                    {heroGame.home.record}
                  </div>
                )}
              </div>
            </div>

            {/* Venue Footer */}
            <div className="relative z-10 border-t border-white/[0.07] bg-black/50 px-5 py-3 flex items-center justify-center gap-3 text-xs text-white/55">
              <span>{heroGame.venue || heroGame.leagueName}</span>
              {heroGame.broadcast && (
                <>
                  <span className="text-white/25">·</span>
                  <span className="text-white/75 font-medium">{heroGame.broadcast}</span>
                </>
              )}
              {heroPlayableChannel && (
                <>
                  <span className="text-white/25">·</span>
                  <span className="text-[#ff4d4f] font-semibold">Watch Live on {heroPlayableChannel.name}</span>
                </>
              )}
            </div>
          </div>

          {/* Right Featured Stack */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between px-1 mb-0.5">
              <span className="text-xs font-semibold text-white">Featured</span>
              <span className="text-xs text-white/45 tabular-nums">
                {featuredIndex + 1}/{featuredGames.length}
              </span>
            </div>

            <div className="flex flex-col gap-2 flex-1 justify-between">
              {featuredGames.map((game, idx) => {
                const isSelected = idx === featuredIndex;
                const sched = getRelativeScheduleInfo(game.startTime);
                const playable = Boolean(resolvePlayableGameChannel(game));
                return (
                  <button
                    key={game.id}
                    type="button"
                    onClick={() => setFeaturedIndex(idx)}
                    onDoubleClick={playable ? () => handleLaunchGame(game) : undefined}
                    className={`w-full text-left rounded-xl border px-3.5 py-2.5 transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-[#17171c] border-white/25'
                        : 'bg-[#0b0b0e] border-white/[0.07] hover:bg-[#121217] hover:border-white/15'
                    }`}
                  >
                    <div className="text-[10px] font-semibold tracking-wider text-white/40 uppercase truncate mb-1.5">
                      {game.leagueName}
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {game.away.logo && (
                          <img
                            src={game.away.logo}
                            alt={game.away.abbreviation}
                            referrerPolicy="no-referrer"
                            className="w-5 h-5 object-contain shrink-0"
                          />
                        )}
                        <span className="text-xs font-bold text-white truncate">
                          {game.away.abbreviation}
                        </span>
                      </div>

                      {game.status === 'live' ? (
                        <span className="px-2.5 py-0.5 rounded-full bg-[#e11d2e] text-white text-[10px] font-bold tracking-wide uppercase shrink-0">
                          LIVE
                        </span>
                      ) : (
                        <div className="text-center leading-tight shrink-0">
                          <div className="text-[11px] font-semibold text-white tabular-nums">
                            {sched.time}
                          </div>
                          {sched.compactSub && (
                            <div className="text-[10px] text-white/45">{sched.compactSub}</div>
                          )}
                        </div>
                      )}

                      <div className="flex items-center gap-2 min-w-0 justify-end">
                        <span className="text-xs font-bold text-white truncate">
                          {game.home.abbreviation}
                        </span>
                        {game.home.logo && (
                          <img
                            src={game.home.logo}
                            alt={game.home.abbreviation}
                            referrerPolicy="no-referrer"
                            className="w-5 h-5 object-contain shrink-0"
                          />
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* Main 2-Pane Guide Layout */}
      <div className="flex flex-col lg:flex-row gap-6 lg:gap-8 items-start">
        {/* Left Sidebar */}
        <aside className="w-full lg:w-[235px] shrink-0 lg:sticky lg:top-20">
          {/* Search Input */}
          <div className="flex items-center gap-2.5 bg-[#0c0c0f] border border-white/[0.08] focus-within:border-white/25 rounded-xl px-3.5 py-2.5 transition">
            <Search className="w-4 h-4 text-white/40 shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                if (selectedLeague) setSelectedLeague(null);
              }}
              placeholder="Search channels"
              className="w-full bg-transparent text-sm text-white placeholder-white/40 focus:outline-none"
            />
          </div>

          {/* CHANNELS Section */}
          <div className="mt-6">
            <div className="px-2.5 mb-2 text-[10px] font-semibold tracking-[0.14em] text-white/40 uppercase">
              CHANNELS
            </div>
            <div className="flex flex-row lg:flex-col gap-1 overflow-x-auto pb-2 lg:pb-0">
              {sidebarCategories.map((cat) => {
                const isActive = !selectedLeague && selectedCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => handleSelectCategory(cat.id)}
                    className={`flex items-center justify-between gap-3 px-3 py-2 rounded-lg text-[13px] whitespace-nowrap transition cursor-pointer shrink-0 ${
                      isActive
                        ? 'bg-white/[0.09] text-white font-semibold'
                        : 'text-white/70 hover:text-white hover:bg-white/[0.04]'
                    }`}
                  >
                    <span className="truncate">{cat.label}</span>
                    <span className="text-xs text-white/40 tabular-nums">{cat.count}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* SPORTS Section */}
          {!isKids && sportsData && sportsData.leagues.length > 0 && (
            <div className="mt-6 hidden lg:block">
              <div className="px-2.5 mb-2 text-[10px] font-semibold tracking-[0.14em] text-white/40 uppercase">
                SPORTS
              </div>
              <div className="flex flex-col gap-1">
                {sportsData.leagues.map((league) => {
                  const isActive = selectedLeague === league.id;
                  return (
                    <button
                      key={league.id}
                      type="button"
                      onClick={() => handleSelectLeague(league.id)}
                      className={`flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-lg text-[13px] transition cursor-pointer ${
                        isActive
                          ? 'bg-white/[0.09] text-white font-semibold'
                          : 'text-white/75 hover:text-white hover:bg-white/[0.04]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {league.logo ? (
                          <img
                            src={league.logo}
                            alt={league.shortName}
                            referrerPolicy="no-referrer"
                            className="w-4 h-4 object-contain shrink-0"
                          />
                        ) : (
                          <Trophy className="w-4 h-4 text-white/50 shrink-0" />
                        )}
                        <span className="truncate">{league.shortName}</span>
                      </div>

                      {league.liveCount > 0 ? (
                        <span className="px-2 py-0.5 rounded-full bg-[#e11d2e] text-white text-[10px] font-bold tracking-wide uppercase tabular-nums shrink-0">
                          {league.liveCount} LIVE
                        </span>
                      ) : (
                        <span className="text-[11px] text-white/40 tabular-nums shrink-0">
                          {formatLeagueCountText(league.id, league.totalCount)}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </aside>

        {/* Right Main Content Area */}
        <div className="flex-1 min-w-0 w-full">
          {selectedLeague && activeLeagueSummary ? (
            /* Sports League 3-Column Scoreboard Grid */
            <div>
              <div className="flex items-center justify-between gap-4 mb-5">
                <div className="flex items-baseline gap-3">
                  <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
                    {activeLeagueSummary.shortName}
                  </h1>
                  <span className="text-xs sm:text-sm text-white/45 tabular-nums">
                    {formatLeagueCountText(activeLeagueSummary.id, activeLeagueGames.length)}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => handleSelectCategory(selectedCategory)}
                  className="flex items-center gap-1.5 text-xs text-white/65 hover:text-white px-3 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.09] transition cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>All channels</span>
                </button>
              </div>

              {activeLeagueGames.length === 0 ? (
                <div className="rounded-2xl border border-white/[0.07] bg-[#0b0b0e] p-12 text-center text-sm text-white/55">
                  No scheduled games found right now for {activeLeagueSummary.shortName}.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
                  {activeLeagueGames.map((game) => {
                    const isLive = game.status === 'live';
                    const sched = getRelativeScheduleInfo(game.startTime);
                    const playableCh = resolvePlayableGameChannel(game);
                    const isPlayable = Boolean(playableCh);

                    return (
                      <div
                        key={game.id}
                        onClick={isPlayable ? () => handleLaunchGame(game) : undefined}
                        role={isPlayable ? 'button' : undefined}
                        tabIndex={isPlayable ? 0 : undefined}
                        onKeyDown={
                          isPlayable
                            ? (e) => {
                                if (e.key === 'Enter' || e.key === ' ') handleLaunchGame(game);
                              }
                            : undefined
                        }
                        className={`rounded-2xl border p-4 transition-all ${
                          isPlayable ? 'cursor-pointer' : 'cursor-default'
                        } ${
                          isLive
                            ? `bg-gradient-to-b from-[#2b100c]/75 via-[#110c0c] to-[#0b0b0e] border-white/[0.12] ${
                                isPlayable ? 'hover:border-white/25' : ''
                              }`
                            : 'bg-[#09090b] border-white/[0.06] opacity-80'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px] font-semibold tracking-wide mb-3 truncate">
                          {isLive ? (
                            <span className="text-[#ef4444] truncate">
                              LIVE · {game.statusDetail}
                            </span>
                          ) : game.status === 'final' ? (
                            <span className="text-white/40 truncate">{game.statusDetail || 'Final'}</span>
                          ) : (
                            <span className="text-white/55 tabular-nums truncate">{sched.cardLabel}</span>
                          )}
                          {isPlayable && playableCh && (
                            <span className="text-[10px] font-bold text-white/80 shrink-0">
                              Watch · {playableCh.name}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-col gap-3">
                          {[game.away, game.home].map((team, idx) => (
                            <div key={`${game.id}-${idx}`} className="flex items-center justify-between gap-3">
                              <div className="flex items-center gap-3 min-w-0">
                                {team.logo ? (
                                  <img
                                    src={team.logo}
                                    alt={team.shortName}
                                    referrerPolicy="no-referrer"
                                    className="w-7 h-7 object-contain shrink-0"
                                  />
                                ) : (
                                  <div className="w-7 h-7 rounded-md bg-white/[0.08] flex items-center justify-center text-[10px] font-bold text-white/60 shrink-0">
                                    {team.abbreviation.slice(0, 3)}
                                  </div>
                                )}
                                <div className="min-w-0">
                                  <div className="text-sm font-semibold text-white truncate">
                                    {team.shortName}
                                  </div>
                                  {team.record && (
                                    <div className="text-[11px] text-white/45 tabular-nums">
                                      {team.record}
                                    </div>
                                  )}
                                </div>
                              </div>
                              {(isLive || game.status === 'final') && (
                                <div className="text-xl font-bold text-white tabular-nums shrink-0">
                                  {team.score ?? '0'}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            /* Channels Grid ("On now") */
            <div>
              <div className="flex items-center justify-between gap-4 mb-5">
                <div className="flex items-baseline gap-3">
                  <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
                    On now
                  </h1>
                  <span className="text-xs sm:text-sm text-white/45 tabular-nums">
                    {displayedChannels.length} channels live
                  </span>
                </div>

                {/* Sort Dropdown */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setSortMenuOpen((v) => !v)}
                    className="flex items-center gap-1.5 text-xs sm:text-[13px] text-white/65 hover:text-white transition cursor-pointer"
                  >
                    <span>{sortLabel}</span>
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>

                  {sortMenuOpen && (
                    <div className="absolute right-0 mt-2 w-40 rounded-xl bg-[#111115] border border-white/15 shadow-2xl p-1 z-30 text-xs">
                      {(
                        [
                          { id: 'a-z', label: 'Sorted A–Z' },
                          { id: 'z-a', label: 'Sorted Z–A' },
                          { id: 'epg', label: 'Live Guide First' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setSortMode(opt.id);
                            setSortMenuOpen(false);
                          }}
                          className={`w-full text-left px-3 py-2 rounded-lg transition cursor-pointer ${
                            sortMode === opt.id
                              ? 'bg-white text-black font-semibold'
                              : 'text-white/80 hover:bg-white/10'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {loading && !channelsData ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {Array.from({ length: 10 }).map((_, idx) => (
                    <div
                      key={idx}
                      className="h-[104px] rounded-2xl bg-[#0d0d0f] border border-white/[0.06] animate-pulse"
                    />
                  ))}
                </div>
              ) : error ? (
                <div className="rounded-2xl border border-white/[0.08] bg-[#0b0b0e] p-10 text-center">
                  <p className="text-sm text-white/70 mb-4">{error}</p>
                  <button
                    type="button"
                    onClick={() => void loadData()}
                    className="px-4 py-2 rounded-full bg-white text-black text-xs font-semibold hover:bg-white/90 transition cursor-pointer"
                  >
                    Try Again
                  </button>
                </div>
              ) : displayedChannels.length === 0 ? (
                <div className="rounded-2xl border border-white/[0.08] bg-[#0b0b0e] p-12 text-center">
                  <Tv className="w-8 h-8 text-white/30 mx-auto mb-3" />
                  <p className="text-sm font-medium text-white/80">
                    {selectedCategory === 'Favorites'
                      ? 'No favorite channels yet.'
                      : 'No channels match your filter.'}
                  </p>
                  <p className="text-xs text-white/45 mt-1">
                    {selectedCategory === 'Favorites'
                      ? 'Click the star icon on any channel card to save it here.'
                      : 'Try clearing your search or selecting another category.'}
                  </p>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    {displayedChannels.slice(0, displayLimit).map((ch) => {
                    const isFav = favoriteIds.has(ch.id);
                    const hasLogo = Boolean(ch.logo) && !failedLogos.has(ch.id);
                    const prog = ch.currentProgram;
                    const progress = prog?.progress ?? 50;
                    const timeLeftLabel = prog?.minutesLeft ? `${prog.minutesLeft}m left` : 'Live';

                    return (
                      <div
                        key={ch.id}
                        onClick={() => launchChannel(ch)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') launchChannel(ch);
                        }}
                        className="rounded-2xl bg-[#0d0d0f] hover:bg-[#141418] border border-white/[0.07] hover:border-white/[0.16] p-4 flex items-center gap-4 transition-all cursor-pointer group"
                      >
                        {/* Channel Logo */}
                        <div className="w-20 h-14 sm:w-24 sm:h-16 shrink-0 flex items-center justify-center rounded-xl bg-black/35 px-2 overflow-hidden">
                          {hasLogo ? (
                            <img
                              src={ch.logo}
                              alt={ch.name}
                              loading="lazy"
                              referrerPolicy="no-referrer"
                              onError={() => {
                                setFailedLogos((prev) => {
                                  const next = new Set(prev);
                                  next.add(ch.id);
                                  return next;
                                });
                              }}
                              className="max-w-full max-h-full object-contain transition-transform duration-300 group-hover:scale-105"
                            />
                          ) : (
                            <div className="flex flex-col items-center justify-center text-white/75">
                              <Radio className="w-4 h-4 text-white/40 mb-0.5" />
                              <span className="text-[11px] font-bold tracking-wide uppercase text-center leading-tight line-clamp-2">
                                {ch.name.slice(0, 12)}
                              </span>
                            </div>
                          )}
                        </div>

                        {/* Channel Info + Current Program + Progress Bar */}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="w-1.5 h-1.5 rounded-full bg-[#e50914] shrink-0" />
                            <span className="text-[11px] font-semibold tracking-wider text-white/55 uppercase truncate">
                              {ch.name}
                            </span>
                          </div>

                          <div className="text-[15px] font-semibold text-white truncate mt-0.5">
                            {prog?.title || ch.name}
                          </div>

                          <div className="text-xs text-white/45 truncate mt-0.5">
                            {prog?.description || `${ch.category} · ${ch.sourceLabels[0] || 'FAST Live Stream'}`}
                          </div>

                          <div className="flex items-center gap-2.5 mt-2.5">
                            <div className="flex-1 h-[2px] rounded-full bg-white/15 overflow-hidden">
                              <div
                                className="h-full bg-white/80 rounded-full"
                                style={{ width: `${progress}%` }}
                              />
                            </div>
                            <span className="text-[11px] text-white/45 tabular-nums shrink-0">
                              {timeLeftLabel}
                            </span>
                          </div>
                        </div>

                        {/* Favorite Toggle Star */}
                        <button
                          type="button"
                          onClick={(e) => toggleFavorite(e, ch.id)}
                          aria-label={isFav ? `Remove ${ch.name} from favorites` : `Add ${ch.name} to favorites`}
                          className="p-2 rounded-lg text-white/30 hover:text-amber-400 hover:bg-white/[0.06] transition shrink-0 cursor-pointer"
                        >
                          <Star className={`w-4 h-4 ${isFav ? 'fill-amber-400 text-amber-400' : ''}`} />
                        </button>
                      </div>
                    );
                  })}
                  </div>
                  {displayedChannels.length > displayLimit && (
                    <div className="mt-6 flex justify-center">
                      <button
                        type="button"
                        onClick={() => setDisplayLimit((prev) => prev + 300)}
                        className="px-6 py-2.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] border border-white/15 text-xs font-semibold text-white transition cursor-pointer"
                      >
                        Show more channels ({displayedChannels.length - displayLimit} remaining)
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>
      </div>

      {/* Minimalist Full-Screen Frosted Beta Overlay */}
      <div
        className="fixed inset-0 z-40 flex items-center justify-center px-6 pb-24 sm:pb-28 bg-black/45 backdrop-blur-3xl"
        aria-labelledby="live-under-dev-heading"
      >
        <div className="max-w-lg text-center">
          <p className="text-xs font-semibold tracking-[0.28em] uppercase text-[#ff4d4f] mb-3">
            Beta
          </p>
          <h1
            id="live-under-dev-heading"
            className="text-3xl sm:text-4xl font-bold tracking-tight text-white leading-tight"
          >
            This section is under development
          </h1>
          <p className="mt-4 text-sm sm:text-base text-white/75 leading-relaxed">
            Live TV brings live channels, news, entertainment, and big games together in one effortless place—so you can see what is airing right now and jump straight into watching without switching apps or hunting around.
          </p>
          <p className="mt-3 text-xs sm:text-sm text-white/50 leading-relaxed">
            Soon you will be able to browse live moments at a glance, keep your favorite channels handy, and start watching in a single tap.
          </p>
        </div>
      </div>
    </div>
  );
};
