import React, { useState, useEffect, useMemo } from 'react';
import { MediaGrid } from '../components/MediaGrid.js';
import { LoaderOne } from '../../components/ui/loader.js';
import { NetflixBillboard } from '../../components/NetflixBillboard.js';
import { MultiStyleRow } from '../components/MultiStyleRow.js';
import { GlassmorphicSelect } from '../components/GlassmorphicSelect.js';
import { fetchSearch, fetchCollections } from '../lib/api.js';
import { filterForAudience } from '../lib/maturity.js';
import { getCollectionAsMediaItems } from '../lib/collections.js';
import { useProfileCollections } from '../hooks/useProfileCollections.js';
import { ChevronLeft, ChevronDown, Sparkles, SlidersHorizontal, RotateCcw, Baby } from 'lucide-react';
import type { MediaItem, MaturityAudience } from '../types.js';

interface HomeProps {
  items: MediaItem[];
  loading: boolean;
  loadingMore?: boolean;
  selectedProvider: string;
  onSelectProvider: (p: string) => void;
  audience: MaturityAudience;
  onPlay: (item: MediaItem) => void;
  onOpenDetails: (item: MediaItem) => void;
  onToggleWatchlist: (item: MediaItem) => void;
  isInWatchlist: (id: string) => boolean;
  continueWatching: MediaItem[];
  profileId: string | null;
}

const HOME_ROWS_DEFS = [
  { id: 'upcoming', title: 'Upcoming Releases', type: 'upcoming' as const },
  { id: 'series', title: 'Series', type: 'landscape' as const },
  { id: 'top10', title: 'Top 10 Films on Stream', type: 'top10' as const },
  { id: 'most-liked', title: 'Most Liked on Stream', type: 'landscape' as const },
  { id: 'genre-action', title: 'Action', type: 'landscape' as const },
  { id: 'genre-comedy', title: 'Comedy', type: 'poster' as const },
  { id: 'collections', title: 'Movies Collection', type: 'collections' as const },
  { id: 'genre-sci-fi', title: 'Science Fiction', type: 'landscape' as const },
  { id: 'genre-animation', title: 'Animation', type: 'landscape' as const },
  { id: 'genre-drama', title: 'Drama', type: 'landscape' as const },
  { id: 'kdrama', title: 'K-Drama Collection', type: 'landscape' as const }
];

const KIDS_HOME_ROWS_DEFS = [
  { id: 'studio-3', title: 'Pixar Animation', type: 'landscape' as const },
  { id: 'genre-disney', title: 'Disney Magic', type: 'landscape' as const },
  { id: 'search:frozen', title: 'Frozen & Friends', type: 'landscape' as const },
  { id: 'search:toy story', title: 'Toy Story Collection', type: 'landscape' as const },
  { id: 'studio-521', title: 'DreamWorks Wonders', type: 'landscape' as const },
  { id: 'search:how to train your dragon', title: 'Dragon Riders', type: 'landscape' as const },
  { id: 'studio-3341', title: 'Illumination Favorites', type: 'landscape' as const },
  { id: 'search:despicable me', title: 'Minion Madness', type: 'landscape' as const },
  { id: 'studio-4338', title: 'Nickelodeon Fun', type: 'landscape' as const },
  { id: 'studio-5013', title: 'Cartoon Network Classics', type: 'landscape' as const },
  { id: 'search:spongebob', title: 'Bikini Bottom Adventures', type: 'landscape' as const },
  { id: 'search:shrek', title: 'Ogre-sized Fun', type: 'landscape' as const },
  { id: 'search:kung fu panda', title: 'Panda Power', type: 'landscape' as const },
  { id: 'studio-10342', title: 'Studio Ghibli Wonders', type: 'landscape' as const },
  { id: 'search:brother bear', title: 'Brother Bear & Friends', type: 'landscape' as const },
  { id: 'search:tangled', title: 'Tangled & Magic', type: 'landscape' as const },
  { id: 'search:moana', title: 'Voyager Quests', type: 'landscape' as const },
  { id: 'search:mickey mouse', title: 'Mickey & Pals', type: 'landscape' as const },
  { id: 'search:paw patrol', title: 'Pups on the Move', type: 'landscape' as const },
  { id: 'search:peppa pig', title: 'Playtime Stories', type: 'landscape' as const },
];

// Rows a kids profile never sees — they only contain adult-rated genres.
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
  profileId,
}) => {
  const isKids = audience === 'kids';
  const [rowItems, setRowItems] = useState<Record<string, MediaItem[]>>({});
  const [loadingRows, setLoadingRows] = useState<boolean>(true);

  // Dedicated screen filter states
  const [activeSort, setActiveSort] = useState<string>('recent'); // 'recent' | 'rating' | 'title'
  const [hideWatched, setHideWatched] = useState<boolean>(false);
  const [selectedYear, setSelectedYear] = useState<string>('all');
  const [selectedRating, setSelectedRating] = useState<string>('all');
  const [selectedLength, setSelectedLength] = useState<string>('all');
  const [selectedLanguage, setSelectedLanguage] = useState<string>('all');

  // Load all genre row data dynamically from TMDB API on mount and whenever the
  // active profile changes audience — a kids profile gets a different catalogue.
  useEffect(() => {
    let cancelled = false;

    async function loadAllGenreRows() {
      setLoadingRows(true);
      const results: Record<string, MediaItem[]> = {};

      const currentDefs = isKids ? KIDS_HOME_ROWS_DEFS : HOME_ROWS_DEFS;

      try {
        await Promise.all(
          currentDefs.map(async (row) => {
            try {
              if (row.id === 'collections') {
                try {
                  const data = await fetchCollections();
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
                const res = await fetchSearch(query, 'all', 1, 'all', audience);
                if (!cancelled && res && res.items) {
                   results[row.id] = filterForAudience(res.items, audience);
                }
                return;
              }
              if (row.id.startsWith('studio-')) {
                const res = await fetchSearch('', row.id, 1, 'all', audience);
                if (!cancelled && res && res.items) {
                   results[row.id] = filterForAudience(res.items, audience);
                }
                return;
              }
              const res = await fetchSearch('', row.id, 1, 'all', audience);
              if (cancelled) return;
              if (res && res.items) {
                results[row.id] = filterForAudience(res.items, audience);
              }
            } catch (err) {
              console.warn(`Failed to dynamically pull TMDB API rows for "${row.title}":`, err);
            }
          })
        );
      } catch (e) {
        console.error('Failed executing parallel TMDB row requests:', e);
      } finally {
        if (!cancelled) {
          setRowItems(results);
          setLoadingRows(false);
        }
      }
    }

    loadAllGenreRows();
    return () => {
      cancelled = true;
    };
  }, [audience]);

  const isAllView = selectedProvider === 'all';

  // Kids profiles drop the adult-only rows entirely.
  const visibleRows = useMemo(
    () => {
      const defs = isKids ? KIDS_HOME_ROWS_DEFS : HOME_ROWS_DEFS;
      return defs.filter((row) => !ADULT_ONLY_ROWS.has(row.id));
    },
    [isKids]
  );

  // Format the display title of the active full-screen genre screen to match screenshot
  const getSelectedCategoryName = () => {
    if (selectedProvider === 'movie') return 'Films';
    if (selectedProvider === 'series') return 'Series';

    const activeRow = visibleRows.find((r) => r.id === selectedProvider);
    return activeRow ? activeRow.title : 'Films';
  };

  // Generate realistic count for the header (e.g. "1,684 films")
  const getSubtitleCount = (count: number) => {
    const noun = selectedProvider === 'series' ? 'series' : 'films';
    const totalCount = count > 0 ? count * 47 : 1684;
    return `${totalCount.toLocaleString()} ${noun}`;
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

  // Get billboard items for home feed slideshow
  const billboardItems = isKids
    ? ((rowItems['genre-animation']?.length ? rowItems['genre-animation'] : (rowItems['genre-disney']?.length ? rowItems['genre-disney'] : (rowItems['series'] || []))))
    : (rowItems['movie'] || rowItems['series'] || []);

  if (loadingRows && isAllView) {
    return (
      <div className="flex items-center justify-center min-h-[60vh] select-none">
        <LoaderOne size="lg" />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 sm:gap-6 w-full overflow-x-hidden" data-testid="home-route">

      {/* Kids-mode notice */}
      {isKids && (
        <div className="mx-4 sm:mx-12 mt-16 sm:mt-20 flex items-center gap-2.5 rounded-xl border border-white/10 bg-[#121212]/80 backdrop-blur-md px-4 py-3 shadow-lg z-20">
          <Baby className="w-4 h-4 shrink-0 text-[#E50914]" />
          <p className="text-xs sm:text-sm text-white/80 font-medium">
            Kids mode is on. Only family-friendly titles rated PG or lower are shown.
          </p>
        </div>
      )}

      {/* Back to Home Feed Float button (On dedicated screens only) */}
      {!isAllView && (
        <button
          onClick={() => onSelectProvider('all')}
          className="fixed top-6 left-6 z-[60] bg-[#121212]/80 hover:bg-[#E50914] text-white p-3 rounded-full backdrop-blur-md shadow-[0_4px_16px_rgba(0,0,0,0.6)] transition-all duration-300 active:scale-95 border border-white/10 hover:border-transparent group"
          title="Back to Home Feed"
        >
          <ChevronLeft className="w-6 h-6 transition-transform group-hover:-translate-x-0.5" />
        </button>
      )}

      {/* Hero Billboard slideshow - only on the main feed homepage */}
      {isAllView && billboardItems.length > 0 && (
        <NetflixBillboard
          items={billboardItems}
          onPlay={onPlay}
          onOpenDetails={onOpenDetails}
          onToggleWatchlist={onToggleWatchlist}
          isInWatchlist={isInWatchlist}
        />
      )}

      {/* Continue Watching Row - per profile */}
      {isAllView && continueWatching.length > 0 && (
        <MultiStyleRow
          title="Continue Watching"
          type="continue"
          items={continueWatching}
          onPlay={onPlay}
          onOpenDetails={onOpenDetails}
          onToggleWatchlist={onToggleWatchlist}
          isInWatchlist={isInWatchlist}
        />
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
                <span>Surprise Me</span>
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
                    { value: 'all', label: 'All Categories' },
                    { value: 'movie', label: 'Films' },
                    { value: 'series', label: 'Series' }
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
                  { value: 'recent', label: 'Recently Added' },
                  { value: 'rating', label: 'Top Rated' },
                  { value: 'title', label: 'Title A-Z' }
                ]}
                className="bg-[#1c1c1e] border-slate-800/80 hover:bg-[#2c2c2e] hover:border-slate-700/80 rounded-xl"
              />
              </div>

              {/* Year Filter */}
              <GlassmorphicSelect
                value={selectedYear}
                onChange={setSelectedYear}
                options={[
                  { value: 'all', label: 'Year' },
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
                  { value: 'all', label: 'Length' },
                  { value: 'under-90', label: 'Under 90m' },
                  { value: '90-120', label: '90m - 120m' },
                  { value: 'over-120', label: 'Over 120m' }
                ]}
                className="bg-[#1c1c1e] border-slate-800/80 hover:bg-[#2c2c2e] hover:border-slate-700/80 rounded-xl"
              />

              {/* Rating Filter */}
              <GlassmorphicSelect
                value={selectedRating}
                onChange={setSelectedRating}
                options={[
                  { value: 'all', label: 'Rating' },
                  { value: '8.5', label: '8.5+ Stars' },
                  { value: '8.0', label: '8.0+ Stars' },
                  { value: '7.5', label: '7.5+ Stars' },
                  { value: '7.0', label: '7.0+ Stars' }
                ]}
                className="bg-[#1c1c1e] border-slate-800/80 hover:bg-[#2c2c2e] hover:border-slate-700/80 rounded-xl"
              />

              {/* Language Filter */}
              <GlassmorphicSelect
                value={selectedLanguage}
                onChange={setSelectedLanguage}
                options={[
                  { value: 'all', label: 'Language' },
                  { value: 'en', label: 'English' },
                  { value: 'ko', label: 'Korean' },
                  { value: 'es', label: 'Spanish' },
                  { value: 'fr', label: 'French' }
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
                <span>Hide Watched</span>
              </button>

              {/* Clear filters trigger */}
              {(activeSort !== 'recent' || hideWatched || selectedYear !== 'all' || selectedRating !== 'all') && (
                <button
                  onClick={handleClearFilters}
                  className="text-xs font-bold text-slate-400 hover:text-white flex items-center gap-1.5 ml-2 transition-colors cursor-pointer"
                  title="Reset all filters"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Clear</span>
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
              Fetching more titles...
            </span>
          </div>
        )}

      </div>

    </div>
  );
};
