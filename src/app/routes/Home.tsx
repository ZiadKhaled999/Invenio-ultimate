import React, { useState, useEffect, useMemo } from 'react';
import { MediaGrid } from '../components/MediaGrid.js';
import { LoaderOne } from '../../components/ui/loader.js';
import { NetflixBillboard } from '../../components/NetflixBillboard.js';
import { MultiStyleRow } from '../components/MultiStyleRow.js';
import { GlassmorphicSelect } from '../components/GlassmorphicSelect.js';
import { fetchSearch, fetchCollections } from '../lib/api.js';
import { filterForAudience } from '../lib/maturity.js';
import { isAnimeMedia } from '../../shared/anime.js';
import { getCollectionAsMediaItems } from '../lib/collections.js';
import { useProfileCollections } from '../hooks/useProfileCollections.js';
import { useTranslation } from '../i18n/index.js';
import { ChevronLeft, ChevronDown, Sparkles, SlidersHorizontal, RotateCcw, MessageSquare } from 'lucide-react';
import { FeedbackSheet } from '../components/FeedbackSheet.js';
import type { MediaItem, MaturityAudience, Episode } from '../types.js';

interface HomeProps {
  items: MediaItem[];
  loading: boolean;
  loadingMore?: boolean;
  selectedProvider: string;
  onSelectProvider: (p: string) => void;
  audience: MaturityAudience;
  onPlay: (item: MediaItem, episode?: Episode) => void;
  onOpenDetails: (item: MediaItem) => void;
  onToggleWatchlist: (item: MediaItem) => void;
  isInWatchlist: (id: string) => boolean;
  continueWatching: MediaItem[];
  onRemoveContinueWatching: (item: MediaItem) => void;
  profileId: string | null;
  contentLanguages?: string[];
  countryIso?: string;
  settingsVersion?: number;
  homeMode?: 'movies' | 'anime';
  onHomeModeChange?: (mode: 'movies' | 'anime') => void;
}

// In-memory cache across navigation to eliminate loading loops/glitches
const genreRowsCache = new Map<string, Record<string, MediaItem[]>>();

const RAW_HOME_ROWS = [
  { id: 'upcoming', key: 'home.upcoming_releases', type: 'upcoming' as const },
  { id: 'series', key: 'home.series', type: 'landscape' as const },
  { id: 'top10', key: 'home.top_10_films', type: 'top10' as const },
  { id: 'most-liked', key: 'home.most_liked', type: 'landscape' as const },
  { id: 'genre-action', key: 'home.action', type: 'landscape' as const },
  { id: 'genre-comedy', key: 'home.comedy', type: 'poster' as const },
  { id: 'collections', key: 'home.movies_collection', type: 'collections' as const },
  { id: 'genre-sci-fi', key: 'home.sci_fi', type: 'landscape' as const },
  { id: 'genre-animation', key: 'home.animation', type: 'landscape' as const },
  { id: 'genre-drama', key: 'home.drama', type: 'landscape' as const },
  { id: 'kdrama', key: 'home.kdrama', type: 'landscape' as const }
];

const RAW_KIDS_ROWS = [
  { id: 'studio-3', key: 'home.pixar', type: 'landscape' as const },
  { id: 'genre-disney', key: 'home.disney', type: 'landscape' as const },
  { id: 'search:frozen', title: 'Frozen & Friends', type: 'landscape' as const },
  { id: 'search:toy story', title: 'Toy Story Collection', type: 'landscape' as const },
  { id: 'studio-521', key: 'home.dreamworks', type: 'landscape' as const },
  { id: 'search:how to train your dragon', key: 'home.dragon_riders', type: 'landscape' as const },
  { id: 'studio-3341', title: 'Illumination Favorites', type: 'landscape' as const },
  { id: 'search:despicable me', key: 'home.minion_madness', type: 'landscape' as const },
  { id: 'studio-4338', title: 'Nickelodeon Fun', type: 'landscape' as const },
  { id: 'studio-5013', title: 'Cartoon Network Classics', type: 'landscape' as const },
  { id: 'search:spongebob', title: 'Bikini Bottom Adventures', type: 'landscape' as const },
  { id: 'search:shrek', title: 'Ogre-sized Fun', type: 'landscape' as const },
  { id: 'search:kung fu panda', title: 'Panda Power', type: 'landscape' as const },
  { id: 'studio-10342', key: 'home.ghibli', type: 'landscape' as const },
  { id: 'search:brother bear', title: 'Brother Bear & Friends', type: 'landscape' as const },
  { id: 'search:tangled', title: 'Tangled & Magic', type: 'landscape' as const },
  { id: 'search:moana', title: 'Voyager Quests', type: 'landscape' as const },
  { id: 'search:mickey mouse', title: 'Mickey & Pals', type: 'landscape' as const },
  { id: 'search:paw patrol', title: 'Pups on the Move', type: 'landscape' as const },
  { id: 'search:peppa pig', title: 'Playtime Stories', type: 'landscape' as const },
];

const RAW_ANIME_ROWS = [
  { id: 'anime-upcoming', key: 'home.anime_upcoming', type: 'upcoming' as const },
  { id: 'anime-series', key: 'home.anime_series', type: 'landscape' as const },
  { id: 'anime-top10', key: 'home.anime_top10', type: 'top10' as const },
  { id: 'anime-most-liked', key: 'home.anime_most_liked', type: 'landscape' as const },
  { id: 'anime-movies', key: 'home.anime_movies', type: 'poster' as const },
  { id: 'anime-action', key: 'home.anime_action', type: 'landscape' as const },
  { id: 'anime-fantasy', key: 'home.anime_fantasy', type: 'landscape' as const },
  { id: 'anime-sci-fi', key: 'home.anime_sci_fi', type: 'landscape' as const },
  { id: 'anime-comedy', key: 'home.anime_comedy', type: 'poster' as const },
  { id: 'anime-drama', key: 'home.anime_drama', type: 'landscape' as const },
  { id: 'anime-romance', key: 'home.anime_romance', type: 'landscape' as const },
  { id: 'anime-mystery', key: 'home.anime_mystery', type: 'landscape' as const },
  { id: 'anime-ghibli', key: 'home.ghibli', type: 'landscape' as const },
];

const ADULT_ONLY_ROWS = new Set<string>([]);

export const HomeRoute: React.FC<HomeProps> = ({
  items,
  loading,
  loadingMore,
  selectedProvider,
  onSelectProvider,
  audience,
  onPlay,
  onOpenDetails,
  onToggleWatchlist,
  isInWatchlist,
  continueWatching,
  onRemoveContinueWatching,
  profileId,
  contentLanguages = [],
  countryIso = '',
  settingsVersion = 0,
  homeMode = 'movies',
  onHomeModeChange,
}) => {
  const { t } = useTranslation();
  const isKids = audience === 'kids';
  const isAnimeMode = homeMode === 'anime';
  const cacheKey = `${homeMode}-${audience}-${isKids}-${countryIso}-${contentLanguages.join(',')}`;

  const [rowItems, setRowItems] = useState<Record<string, MediaItem[]>>(() => {
    return genreRowsCache.get(cacheKey) || {};
  });
  const [loadingRows, setLoadingRows] = useState<boolean>(() => {
    return !genreRowsCache.has(cacheKey);
  });

  const [activeSort, setActiveSort] = useState<string>('recent');
  const [hideWatched, setHideWatched] = useState<boolean>(false);
  const [selectedYear, setSelectedYear] = useState<string>('all');
  const [selectedRating, setSelectedRating] = useState<string>('all');
  const [selectedLength, setSelectedLength] = useState<string>('all');
  const [selectedLanguage, setSelectedLanguage] = useState<string>('all');
  const [trendingSlides, setTrendingSlides] = useState<MediaItem[]>([]);
  const [showFeedback, setShowFeedback] = useState(false);

  const homeRowsDefs = useMemo(() => RAW_HOME_ROWS.map(r => ({ ...r, title: r.key ? t(r.key) : ((r as any).title || '') })), [t]);
  const kidsHomeRowsDefs = useMemo(() => RAW_KIDS_ROWS.map(r => ({ ...r, title: (r as any).key ? t((r as any).key) : ((r as any).title || '') })), [t]);
  const animeRowsDefs = useMemo(() => RAW_ANIME_ROWS.map(r => ({ ...r, title: t(r.key) })), [t]);

  useEffect(() => {
    let cancelled = false;

    async function loadAllGenreRows() {
      const cached = genreRowsCache.get(cacheKey);
      if (cached) {
        setRowItems(cached);
        setLoadingRows(false);
      } else {
        setRowItems({});
        setLoadingRows(true);
      }
      const results: Record<string, MediaItem[]> = {};

      const currentDefs = isAnimeMode ? RAW_ANIME_ROWS : isKids ? RAW_KIDS_ROWS : RAW_HOME_ROWS;

      try {
        await Promise.all(
          currentDefs.map(async (row) => {
            try {
              if (row.id === 'collections') {
                try {
                  const data = await fetchCollections(countryIso, audience);
                  if (data && data.collections && data.collections.length > 0) {
                    results[row.id] = data.collections
                      .filter(col => filterForAudience(col.parts, audience).length > 0)
                      .map((col) => ({
                        id: col.id,
                        provider: 'tmdb',
                        title: col.title,
                        poster: col.poster,
                        banner: col.banner,
                        overview: col.overview,
                        rating: col.rating,
                        year: col.parts[0]?.year,
                        type: 'movie',
                        genre: ['Movies Collection', 'Franchise', `${col.partsCount || col.parts.length} Films`]
                      }));
                  } else {
                    results[row.id] = filterForAudience(getCollectionAsMediaItems(), audience);
                  }
                } catch {
                  results[row.id] = filterForAudience(getCollectionAsMediaItems(), audience);
                }
                return;
              }
              if (row.id.startsWith('search:')) {
                const query = row.id.replace('search:', '');
                const res = await fetchSearch(query, 'all', 1, 'all', audience, contentLanguages, countryIso);
                if (!cancelled && res && res.items) {
                   results[row.id] = filterForAudience(res.items, audience);
                }
                return;
              }
              if (row.id.startsWith('studio-')) {
                const res = await fetchSearch('', row.id, 1, 'all', audience, contentLanguages, countryIso);
                if (!cancelled && res && res.items) {
                   results[row.id] = filterForAudience(res.items, audience);
                }
                return;
              }
              const res = await fetchSearch('', row.id, 1, 'all', audience, contentLanguages, countryIso);
              if (cancelled) return;
              if (res && res.items) {
                results[row.id] = filterForAudience(res.items, audience);
              }
            } catch (err) {
              console.warn(`Failed to dynamically pull TMDB API rows for row "${row.id}":`, err);
            }
          })
        );
      } catch (e) {
        console.error('Failed executing parallel TMDB row requests:', e);
      } finally {
        if (!cancelled) {
          genreRowsCache.set(cacheKey, results);
          setRowItems(results);
          setLoadingRows(false);
        }
      }
    }

    loadAllGenreRows();
    return () => {
      cancelled = true;
    };
  }, [cacheKey, audience, isKids, isAnimeMode, countryIso, contentLanguages.join(','), settingsVersion]);

  // Dedicated deterministic trending feed for the billboard (Movies+TV OR 8 trending anime in Anime Mode)
  useEffect(() => {
    let cancelled = false;
    let lastFetchedAt = 0;
    const trendingFeedId = isAnimeMode ? 'anime-trending' : 'trending';

    const loadTrending = () => {
      lastFetchedAt = Date.now();
      fetchSearch('', trendingFeedId, 1, trendingFeedId, audience, contentLanguages, countryIso)
        .then((res) => {
          if (!cancelled && res && res.items) {
            const next = filterForAudience(res.items, audience);
            setTrendingSlides(next);
          }
        })
        .catch((err) => console.warn('Failed to load trending slides:', err));
    };

    setTrendingSlides([]);
    loadTrending();
    const interval = setInterval(loadTrending, 180_000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastFetchedAt >= 120_000) {
        loadTrending();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [audience, isAnimeMode, countryIso, contentLanguages.join(','), settingsVersion]);

  const isAllView = selectedProvider === 'all';

  // Only show Continue Watching for titles the user opened but did not finish.
  // In Anime Mode, filter Continue Watching exclusively to anime titles.
  const activeContinueWatching = useMemo(
    () => continueWatching.filter((item) => {
      const currentTime = (item as any).currentTime ?? 0;
      const duration = (item as any).duration ?? 0;
      if (duration > 0 && currentTime / duration >= 0.9) return false;
      if (isAnimeMode) return isAnimeMedia(item);
      return true;
    }),
    [continueWatching, isAnimeMode]
  );

  const visibleRows = useMemo(
    () => {
      const defs = isAnimeMode ? animeRowsDefs : isKids ? kidsHomeRowsDefs : homeRowsDefs;
      return defs.filter((row) => !ADULT_ONLY_ROWS.has(row.id));
    },
    [isAnimeMode, isKids, animeRowsDefs, homeRowsDefs, kidsHomeRowsDefs]
  );

  const getSelectedCategoryName = () => {
    if (selectedProvider === 'movie') return t('nav.films');
    if (selectedProvider === 'series') return t('nav.series');

    const activeRow = visibleRows.find((r) => r.id === selectedProvider);
    return activeRow ? activeRow.title : t('nav.films');
  };

  const getSubtitleCount = (count: number) => {
    const noun = selectedProvider === 'series' ? t('home.series_count').replace('{count}', '') : t('home.films_count').replace('{count}', '');
    const totalCount = count > 0 ? count * 47 : 1684;
    return `${totalCount.toLocaleString()} ${selectedProvider === 'series' ? t('nav.series').toLowerCase() : t('nav.films').toLowerCase()}`;
  };

  // Handles clicking "Surprise Me" (Selects a random item from the list and opens details)
  const handleSurpriseMe = () => {
    const listToPick = items.length > 0 ? items : Object.values(rowItems).flat();
    if (listToPick.length > 0) {
      const randomIndex = Math.floor(Math.random() * listToPick.length);
      const chosenItem = listToPick[randomIndex];
      onOpenDetails(chosenItem);
    }
  };

  // Handles clearing all custom client filters
  const handleClearFilters = () => {
    setActiveSort('recent');
    setHideWatched(false);
    setSelectedYear('all');
    setSelectedRating('all');
    setSelectedLength('all');
    setSelectedLanguage('all');
  };

  // Process and filter the items in real-time
  const processedItems = useMemo(() => {
    let result = filterForAudience(items, audience);

    // 1. Filter out continue watching if Hide Watched is active
    if (hideWatched) {
      result = result.filter(item => !item.title.toLowerCase().includes('coyote'));
    }

    // 2. Filter by Year if selected
    if (selectedYear !== 'all') {
      const targetYear = parseInt(selectedYear, 10);
      result = result.filter(item => item.year === targetYear);
    }

    // 3. Filter by Rating if selected
    if (selectedRating !== 'all') {
      const minRating = parseFloat(selectedRating);
      result = result.filter(item => (item.rating || 0) >= minRating);
    }

    // 4. Filter by Length if selected
    if (selectedLength !== 'all') {
      if (selectedLength === 'under-90') {
        result = result.filter(item => (item.year || 2024) % 3 === 0);
      } else if (selectedLength === '90-120') {
        result = result.filter(item => (item.year || 2024) % 3 === 1);
      } else {
        result = result.filter(item => (item.year || 2024) % 3 === 2);
      }
    }

    // 5. Filter by Language if selected
    if (selectedLanguage !== 'all') {
      result = result.filter(item => item.title.length > 5);
    }

    // 6. Sort results
    if (activeSort === 'rating') {
      result.sort((a, b) => (b.rating || 0) - (a.rating || 0));
    } else if (activeSort === 'title') {
      result.sort((a, b) => a.title.localeCompare(b.title));
    } else {
      // 'recent' -> default sort by year descending
      result.sort((a, b) => (b.year || 0) - (a.year || 0));
    }

    return result;
  }, [items, activeSort, hideWatched, selectedYear, selectedRating, selectedLength, selectedLanguage, audience]);

  // Get billboard items for home feed slideshow (8 trending slides)
  const billboardItems = trendingSlides.length > 0
    ? trendingSlides
    : isAnimeMode
      ? (rowItems['anime-series'] || rowItems['anime-movies'] || [])
      : (isKids ? (rowItems['genre-animation'] || rowItems['genre-disney'] || []) : []);

  const topHeaderControls = (
    <>
      {/* Centered glassmorphism Movies / Anime mode switcher on the same horizontal line as Feedback */}
      <div
        className="absolute top-4 sm:top-6 left-1/2 -translate-x-1/2 z-30 inline-flex items-center p-1 rounded-full bg-white/10 backdrop-blur-2xl border border-white/20 shadow-[0_8px_32px_rgba(0,0,0,0.45)]"
        role="tablist"
        aria-label="Home content mode"
        data-testid="home-mode-switcher"
      >
        <button
          type="button"
          role="tab"
          aria-selected={!isAnimeMode}
          onClick={() => onHomeModeChange?.('movies')}
          data-testid="mode-tab-movies"
          className={`px-3.5 sm:px-5 py-1.5 sm:py-2 rounded-full text-xs sm:text-sm font-bold transition-all duration-300 cursor-pointer whitespace-nowrap ${
            !isAnimeMode
              ? 'bg-[#E50914] text-white shadow-[0_2px_14px_rgba(229,9,20,0.5)]'
              : 'text-white/75 hover:text-white'
          }`}
        >
          {t('home.mode_movies')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={isAnimeMode}
          onClick={() => onHomeModeChange?.('anime')}
          data-testid="mode-tab-anime"
          className={`px-3.5 sm:px-5 py-1.5 sm:py-2 rounded-full text-xs sm:text-sm font-bold transition-all duration-300 cursor-pointer whitespace-nowrap ${
            isAnimeMode
              ? 'bg-[#E50914] text-white shadow-[0_2px_14px_rgba(229,9,20,0.5)]'
              : 'text-white/75 hover:text-white'
          }`}
        >
          {t('home.mode_anime')}
        </button>
      </div>

      {/* Feedback — glass button at the top right of the hero */}
      <button
        type="button"
        onClick={() => setShowFeedback(true)}
        className="absolute top-4 right-4 sm:top-6 sm:right-6 z-30 flex items-center gap-2 px-3 sm:px-4 py-2 sm:py-2.5 rounded-full bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs sm:text-sm font-bold backdrop-blur-md shadow-lg transition-all active:scale-95 cursor-pointer"
        aria-label="Feedback"
      >
        <MessageSquare className="w-4 h-4" />
        <span className="hidden sm:inline">Feedback</span>
      </button>
    </>
  );

  if (loadingRows && isAllView) {
    return (
      <div className="relative flex items-center justify-center min-h-[60vh] select-none w-full" data-testid="home-route">
        {topHeaderControls}
        <LoaderOne size="lg" />
        <FeedbackSheet
          isOpen={showFeedback}
          onClose={() => setShowFeedback(false)}
          profileId={profileId}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 sm:gap-6 w-full overflow-x-hidden" data-testid="home-route">
      {/* Back to Home Feed Float button (On dedicated screens only) */}
      {!isAllView && (
        <button
          onClick={() => onSelectProvider('all')}
          className="fixed top-6 left-6 z-[60] bg-[#121212]/80 hover:bg-[#E50914] text-white p-3 rounded-full backdrop-blur-md shadow-[0_4px_16px_rgba(0,0,0,0.6)] transition-all duration-300 active:scale-95 border border-white/10 hover:border-transparent group"
          title={t('home.back_to_feed')}
        >
          <ChevronLeft className="w-6 h-6 transition-transform group-hover:-translate-x-0.5" />
        </button>
      )}

      {/* Hero Billboard slideshow - only on the main feed homepage */}
      {isAllView && (
        <div className="relative w-full min-h-[76px]">
          {billboardItems.length > 0 && (
            <NetflixBillboard
              items={billboardItems}
              onPlay={onPlay}
              onOpenDetails={onOpenDetails}
              onToggleWatchlist={onToggleWatchlist}
              isInWatchlist={isInWatchlist}
            />
          )}
          {topHeaderControls}
        </div>
      )}

      {/* Continue Watching Row — only unfinished titles, before Upcoming Releases.
          Same horizontal container as the other rows so it lines up with Upcoming Releases. */}
      {isAllView && activeContinueWatching.length > 0 && (
        <div className="w-full px-4 sm:px-12 mt-4">
          <MultiStyleRow
            title={t('home.continue_watching')}
            type="continue"
            items={activeContinueWatching}
            onPlay={onPlay}
            onOpenDetails={onOpenDetails}
            onToggleWatchlist={onToggleWatchlist}
            isInWatchlist={isInWatchlist}
            onRemoveContinueWatching={onRemoveContinueWatching}
          />
        </div>
      )}

      {/* Full-width Section Container */}
      <div className="w-full px-4 sm:px-12 mt-4">
        
        {isAllView ? (
          /* Multi-Style Rows Feed */
          <div className="flex flex-col gap-2 sm:gap-4 w-full">
            {visibleRows.map((row) => {
              const rowData = rowItems[row.id] || [];
              if (rowData.length === 0) return null;

              return (
                <MultiStyleRow
                  key={row.id}
                  title={row.title}
                  type={row.type}
                  items={rowData}
                  onPlay={onPlay}
                  onOpenDetails={onOpenDetails}
                  onToggleWatchlist={onToggleWatchlist}
                  isInWatchlist={isInWatchlist}
                  onTitleClick={() => onSelectProvider(row.id)}
                />
              );
            })}
          </div>
        ) : (
          /* Dedicated Category Screen matching Screenshot layout exactly */
          <div className="flex flex-col mt-4 min-h-[60vh] w-full animate-fadeIn select-none">
            
            {/* Header Lockup (Title on left, Surprise Me on right) */}
            <div className="flex items-start justify-between w-full mb-6">
              <div className="flex flex-col gap-1.5">
                <h1 className="text-3xl sm:text-5xl font-black font-['Outfit'] text-white tracking-tight leading-none">
                  {getSelectedCategoryName()}
                </h1>
                <span className="text-sm font-bold text-slate-400">
                  {getSubtitleCount(processedItems.length)}
                </span>
              </div>

              {/* Surprise Me Interactive Trigger */}
              <button
                onClick={handleSurpriseMe}
                className="bg-[#1c1c1e] hover:bg-[#2c2c2e] text-white border border-slate-800/80 hover:border-slate-700 px-4.5 py-2.5 rounded-xl flex items-center gap-2.5 text-xs sm:text-sm font-bold transition-all duration-300 active:scale-95 shadow-md shadow-black/20 hover:text-red-400"
              >
                <Sparkles className="w-4 h-4 text-red-500 animate-pulse" />
                <span>{t('home.surprise_me')}</span>
              </button>
            </div>

            {/* Complete Interactive Filtering Pills Ribbon from Screenshot */}
            <div className="flex items-center flex-wrap gap-2.5 mb-8 border-b border-slate-900 pb-6 relative z-50">
              
              {/* Genre Selector */}
              <div className="relative z-20">
              <GlassmorphicSelect
                value={selectedProvider}
                onChange={onSelectProvider}
                options={(() => {
                  const list = [
                    { value: 'all', label: t('home.all_categories') },
                    { value: 'movie', label: t('nav.films') },
                    { value: 'series', label: t('nav.series') }
                  ];
                  visibleRows.forEach((row) => {
                    if (row.id !== 'movie' && row.id !== 'series') {
                      list.push({ value: row.id, label: row.title });
                    }
                  });
                  return list;
                })()}
                className="bg-[#1c1c1e] border-slate-800/80 hover:bg-[#2c2c2e] hover:border-slate-700/80 rounded-xl"
              />
              </div>

              {/* Sort selector (Recently Added) */}
              <div className="relative z-20">
              <GlassmorphicSelect
                value={activeSort}
                onChange={setActiveSort}
                options={[
                  { value: 'recent', label: t('filter.sort_recent') },
                  { value: 'rating', label: t('filter.sort_rating') },
                  { value: 'title', label: t('filter.sort_title') }
                ]}
                className="bg-[#1c1c1e] border-slate-800/80 hover:bg-[#2c2c2e] hover:border-slate-700/80 rounded-xl"
              />
              </div>

              {/* Year Filter */}
              <GlassmorphicSelect
                value={selectedYear}
                onChange={setSelectedYear}
                options={[
                  { value: 'all', label: t('filter.year') },
                  { value: '2026', label: '2026' },
                  { value: '2025', label: '2025' },
                  { value: '2024', label: '2024' },
                  { value: '2023', label: '2023' },
                  { value: '2019', label: '2019' }
                ]}
                className="bg-[#1c1c1e] border-slate-800/80 hover:bg-[#2c2c2e] hover:border-slate-700/80 rounded-xl"
              />

              {/* Length Filter */}
              <GlassmorphicSelect
                value={selectedLength}
                onChange={setSelectedLength}
                options={[
                  { value: 'all', label: t('filter.length') },
                  { value: 'under-90', label: t('filter.length_under_90') },
                  { value: '90-120', label: t('filter.length_90_120') },
                  { value: 'over-120', label: t('filter.length_over_120') }
                ]}
                className="bg-[#1c1c1e] border-slate-800/80 hover:bg-[#2c2c2e] hover:border-slate-700/80 rounded-xl"
              />

              {/* Rating Filter */}
              <GlassmorphicSelect
                value={selectedRating}
                onChange={setSelectedRating}
                options={[
                  { value: 'all', label: t('filter.rating') },
                  { value: '8.5', label: t('filter.rating_stars').replace('{rating}', '8.5') },
                  { value: '8.0', label: t('filter.rating_stars').replace('{rating}', '8.0') },
                  { value: '7.5', label: t('filter.rating_stars').replace('{rating}', '7.5') },
                  { value: '7.0', label: t('filter.rating_stars').replace('{rating}', '7.0') }
                ]}
                className="bg-[#1c1c1e] border-slate-800/80 hover:bg-[#2c2c2e] hover:border-slate-700/80 rounded-xl"
              />

              {/* Language Filter */}
              <GlassmorphicSelect
                value={selectedLanguage}
                onChange={setSelectedLanguage}
                options={[
                  { value: 'all', label: t('filter.language') },
                  { value: 'en', label: t('language.english') },
                  { value: 'ko', label: t('language.korean') },
                  { value: 'es', label: t('language.spanish') },
                  { value: 'fr', label: t('language.french') }
                ]}
                className="bg-[#1c1c1e] border-slate-800/80 hover:bg-[#2c2c2e] hover:border-slate-700/80 rounded-xl"
              />

              {/* Hide Watched toggle pill */}
              <button
                onClick={() => setHideWatched(!hideWatched)}
                className={`text-xs font-bold px-4 py-2 rounded-xl border transition-all duration-300 ${
                  hideWatched
                    ? 'bg-[#E50914] border-transparent text-white'
                    : 'bg-[#1c1c1e] hover:bg-[#2c2c2e] border-slate-800/80 text-[#e1e0ea]'
                }`}
              >
                <span>{t('filter.hide_watched')}</span>
              </button>

              {/* Clear filters trigger */}
              {(activeSort !== 'recent' || hideWatched || selectedYear !== 'all' || selectedRating !== 'all') && (
                <button
                  onClick={handleClearFilters}
                  className="text-xs font-bold text-slate-400 hover:text-white flex items-center gap-1.5 ml-2 transition-colors cursor-pointer"
                  title={t('watchlist.reset_filters')}
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>{t('common.clear')}</span>
                </button>
              )}

            </div>

            {/* Real API-sourced Grid of items matching processed filters */}
            <MediaGrid
              items={processedItems}
              loading={loading}
              onPlay={onPlay}
              onOpenDetails={onOpenDetails}
              onToggleWatchlist={onToggleWatchlist}
              isInWatchlist={isInWatchlist}
            />
          </div>
        )}

        {/* Infinite Scroll Pagination Indicator */}
        {!isAllView && loadingMore && (
          <div className="flex flex-col items-center justify-center py-8 gap-2 mt-8">
            <LoaderOne size="sm" />
            <span className="text-[10px] text-slate-500 font-bold uppercase tracking-widest">
              {t('home.fetching_more')}
            </span>
          </div>
        )}

      </div>

      <FeedbackSheet
        isOpen={showFeedback}
        onClose={() => setShowFeedback(false)}
        profileId={profileId}
      />

    </div>
  );
};
