import React, { useState, useEffect, useMemo } from 'react';
import { Search, X, Film, Tv, Filter, ArrowLeft, Sparkles } from 'lucide-react';
import type { MediaItem, MaturityAudience } from '../types.js';
import { filterForAudience } from '../lib/maturity.js';
import { isAnimeMedia } from '../../shared/anime.js';
import { MediaCard } from '../components/MediaCard.js';
import { CollectionFolderCard } from '../components/CollectionFolderCard.js';
import { GlassmorphicSelect } from '../components/GlassmorphicSelect.js';
import { detectCollectionInQuery } from '../lib/collections.js';
import { fetchCollectionDetails } from '../lib/api.js';
import { LoaderOne } from '../../components/ui/loader.js';
import { GlassPlayButton } from '../../components/ui/GlassPlayButton.js';
import { useTranslation } from '../i18n/index.js';

interface SelectOption {
  value: string;
  label: string;
}

interface SearchRouteProps {
  query: string;
  items: MediaItem[];
  loading: boolean;
  loadingMore?: boolean;
  hasMore?: boolean;
  onLoadMore?: () => void;
  contentType?: 'all' | 'movie' | 'series' | 'anime';
  onContentTypeChange?: (type: 'all' | 'movie' | 'series' | 'anime') => void;
  onPlay: (item: MediaItem) => void;
  onOpenDetails: (item: MediaItem) => void;
  onToggleWatchlist: (item: MediaItem) => void;
  isInWatchlist: (id: string) => boolean;
  audience?: MaturityAudience;
  onSearchChange?: (query: string) => void;
  onClose?: () => void;
}

export const SearchRoute: React.FC<SearchRouteProps> = ({
  query,
  items,
  loading,
  loadingMore = false,
  hasMore = false,
  onLoadMore,
  contentType: controlledContentType,
  onContentTypeChange,
  onPlay,
  onOpenDetails,
  onToggleWatchlist,
  isInWatchlist,
  audience = 'mature',
  onSearchChange,
  onClose,
}) => {
  const { t } = useTranslation();
  const [localContentType, setLocalContentType] = useState<'all' | 'movie' | 'series' | 'anime'>('all');
  const contentType = controlledContentType ?? localContentType;
  const setContentType = (next: 'all' | 'movie' | 'series' | 'anime') => {
    setLocalContentType(next);
    onContentTypeChange?.(next);
  };
  const [selectedGenre, setSelectedGenre] = useState<string>('all');
  const [releaseDecade, setReleaseDecade] = useState<string>('all');
  const [ratingFilter, setRatingFilter] = useState<'all' | 'family' | 'mature'>('all');
  const [showFilters, setShowFilters] = useState(false);

  useEffect(() => {
    if (!onLoadMore || !query.trim() || loading || loadingMore || !hasMore) return;
    const onScroll = () => {
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 400) {
        onLoadMore();
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [onLoadMore, query, loading, loadingMore, hasMore]);

  const genreOptions = useMemo(() => {
    if (audience === 'kids') {
      return [
        { value: 'all', label: t('search.all_genres') },
        { value: 'Animation', label: t('home.animation') },
        { value: 'Family', label: t('genre.family') },
        { value: 'Comedy', label: t('home.comedy') },
        { value: 'Adventure', label: t('genre.adventure') },
        { value: 'Fantasy', label: t('genre.fantasy') },
      ];
    }
    return [
      { value: 'all', label: t('search.all_genres') },
      { value: 'Action', label: t('home.action') },
      { value: 'Comedy', label: t('home.comedy') },
      { value: 'Drama', label: t('home.drama') },
      { value: 'Science Fiction', label: t('home.sci_fi') },
      { value: 'Thriller', label: t('genre.thriller') },
      { value: 'Horror', label: t('genre.horror') },
    ];
  }, [t, audience]);

  useEffect(() => {
    if (audience === 'kids') {
      const allowed = new Set(['all', 'Animation', 'Family', 'Comedy', 'Adventure', 'Fantasy']);
      if (!allowed.has(selectedGenre)) setSelectedGenre('all');
      if (ratingFilter === 'mature') setRatingFilter('all');
    }
  }, [audience, selectedGenre, ratingFilter]);

  const decadeOptions = useMemo(() => [
    { value: 'all', label: t('search.all_release_dates') },
    { value: '2020s', label: t('filter.decade_2020s') },
    { value: '2010s', label: t('filter.decade_2010s') },
    { value: '2000s', label: t('filter.decade_2000s') },
    { value: '90s', label: t('filter.decade_90s') },
  ], [t]);

  const contentTypeOptions = useMemo(() => [
    { value: 'all', label: t('filter.all'), icon: null },
    { value: 'movie', label: t('nav.films'), icon: Film },
    { value: 'series', label: t('nav.series'), icon: Tv },
    { value: 'anime', label: t('home.mode_anime'), icon: Sparkles },
  ], [t]);

  const ratingOptions = useMemo(() => [
    { value: 'all', label: t('search.all_ratings') },
    { value: 'family', label: t('filter.family_friendly') },
    { value: 'mature', label: t('filter.mature') },
  ], [t]);

  const filteredItems = useMemo(() => {
    let result = filterForAudience([...items], audience);

    if (contentType === 'anime') {
      result = result.filter(item => isAnimeMedia(item));
    } else if (contentType !== 'all') {
      result = result.filter(item => item.type === contentType);
    }

    if (selectedGenre !== 'all') {
      result = result.filter(item => {
        const genres = item.genre || [];
        return genres.some(g => g.toLowerCase() === selectedGenre.toLowerCase());
      });
    }

    if (releaseDecade !== 'all') {
      result = result.filter(item => {
        if (!item.year) return false;
        if (releaseDecade === '2020s') return item.year >= 2020;
        if (releaseDecade === '2010s') return item.year >= 2010 && item.year < 2020;
        if (releaseDecade === '2000s') return item.year >= 2000 && item.year < 2010;
        if (releaseDecade === '90s') return item.year >= 1990 && item.year < 2000;
        return true;
      });
    }

    if (audience !== 'kids') {
      if (ratingFilter === 'family') {
        result = result.filter(item => {
          const genres = (item.genre || []).map(g => g.toLowerCase());
          return genres.includes('family') || genres.includes('kids') || genres.includes('animation');
        });
      } else if (ratingFilter === 'mature') {
        result = result.filter(item => {
          const genres = (item.genre || []).map(g => g.toLowerCase());
          return genres.includes('horror') || genres.includes('thriller') || genres.includes('crime') || (item.rating && item.rating > 8);
        });
      }
    }

    return filterForAudience(result, audience);
  }, [items, contentType, selectedGenre, releaseDecade, ratingFilter, audience]);

  const [liveCollection, setLiveCollection] = useState<import('../types.js').MovieCollection | null>(null);

  const initialDetected = useMemo(() => {
    if (!query || query.trim().length < 2) return null;
    const detected = detectCollectionInQuery(query, filteredItems);
    if (!detected) return null;
    const safeParts = filterForAudience(detected.parts, audience);
    if (safeParts.length === 0) return null;
    return { ...detected, parts: safeParts };
  }, [query, filteredItems, audience]);

  useEffect(() => {
    if (!initialDetected) {
      setLiveCollection(null);
      return;
    }
    setLiveCollection(initialDetected);

    let cancelled = false;
    const colId = initialDetected.id.replace('tmdb-collection-', '').replace('collection-', '');
    fetchCollectionDetails(colId, audience)
      .then((data) => {
        if (cancelled) return;
        if (data && data.parts && data.parts.length > 0) {
          const safeParts = filterForAudience(data.parts, audience);
          if (safeParts.length > 0) {
            setLiveCollection({ ...data, parts: safeParts });
          } else {
            setLiveCollection(null);
          }
        } else if (audience === 'kids') {
          setLiveCollection(null);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [initialDetected, audience]);

  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (contentType !== 'all') count++;
    if (selectedGenre !== 'all') count++;
    if (releaseDecade !== 'all') count++;
    if (ratingFilter !== 'all') count++;
    return count;
  }, [contentType, selectedGenre, releaseDecade, ratingFilter]);

  const clearAllFilters = () => {
    setContentType('all');
    setSelectedGenre('all');
    setReleaseDecade('all');
    setRatingFilter('all');
  };

  return (
    <div className="min-h-screen bg-[#000000] text-white">
      {/* Sticky Header with Centered Glassmorphic Pill Search Input */}
      <header className="sticky top-0 z-[100] bg-[#000000]/70 backdrop-blur-xl border-b border-white/[0.06] shadow-xl py-4">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              {onClose && (
                <button
                  onClick={onClose}
                  className="p-1.5 rounded-full text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
                  aria-label="Back"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
              )}
              <h1 className="text-xl sm:text-2xl font-black font-['Outfit'] text-white">
                Search
              </h1>
            </div>
            
            <div className="flex items-center gap-2">
              <button
                onClick={() => setShowFilters(!showFilters)}
                className="flex items-center gap-2 px-3.5 py-1.5 bg-white/5 hover:bg-white/10 border border-white/10 rounded-full text-xs font-bold text-white transition-all"
              >
                <Filter className="w-3.5 h-3.5" />
                <span>{t('common.filters')}</span>
                {activeFiltersCount > 0 && (
                  <span className="w-4 h-4 rounded-full bg-[#E50914] text-white text-[9px] font-black flex items-center justify-center">
                    {activeFiltersCount}
                  </span>
                )}
              </button>
            </div>
          </div>

          {/* Centered Pill Glassmorphic Search Input Field (exactly like Screenshot) */}
          <div className="flex justify-center w-full">
            <div className="relative w-full max-w-2xl group">
              <Search className="absolute left-5 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400 group-hover:text-white transition-colors pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => onSearchChange?.(e.target.value)}
                className="w-full pl-13 pr-12 py-3.5 sm:py-4 bg-zinc-900/60 hover:bg-zinc-900/80 focus:bg-zinc-950/90 border border-white/10 focus:border-white/25 rounded-full text-white placeholder:text-zinc-500 font-medium text-base sm:text-lg outline-none transition-all shadow-inner backdrop-blur-md"
                placeholder={t('search.input_placeholder')}
                autoFocus
                autoComplete="off"
              />
              
              {/* Clear search trigger inside the pill */}
              <div className="absolute right-4 top-1/2 -translate-y-1/2 flex items-center">
                {query && (
                  <button
                    onClick={() => onSearchChange?.('')}
                    className="w-6 h-6 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-slate-300 hover:text-white transition-all active:scale-90 cursor-pointer"
                    aria-label={t('search.clear')}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Filters Bar */}
          <div className={`
            overflow-visible pb-2 transition-all duration-300 ease-out relative z-[150]
            ${showFilters ? 'max-h-96 opacity-100' : 'max-h-0 opacity-0 pointer-events-none'}
          `}>
            <div className="flex flex-wrap items-center gap-3">
              {/* Content Type Filter */}
              <div className="flex items-center bg-white/5 border border-white/5 p-1 rounded-full gap-1 shrink-0">
                {contentTypeOptions.map((opt) => (
                  <button
                    key={opt.value}
                    onClick={() => setContentType(opt.value as 'all' | 'movie' | 'series' | 'anime')}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all flex items-center gap-1.5 cursor-pointer ${
                      contentType === opt.value
                        ? 'bg-white text-black font-extrabold shadow-sm'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {opt.icon && <opt.icon className="w-3.5 h-3.5" />}
                    <span>{opt.label}</span>
                  </button>
                ))}
              </div>

              {/* Genre Filter */}
              <GlassmorphicSelect
                value={selectedGenre}
                onChange={setSelectedGenre}
                options={genreOptions}
              />

              {/* Release Decade Filter */}
              <GlassmorphicSelect
                value={releaseDecade}
                onChange={setReleaseDecade}
                options={decadeOptions}
              />

              {/* Rating Filter (Only shown for non-kids) */}
              {audience !== 'kids' && (
                <GlassmorphicSelect
                  value={ratingFilter}
                  onChange={(val) => setRatingFilter(val as 'all' | 'family' | 'mature')}
                  options={ratingOptions}
                />
              )}

              {activeFiltersCount > 0 && (
                <button
                  onClick={clearAllFilters}
                  className="px-4 py-2 bg-red-600/20 hover:bg-red-600/30 border border-red-500/30 text-red-400 hover:text-red-300 text-xs font-bold rounded-full transition-all shrink-0 cursor-pointer"
                >
                  {t('common.clear_all')}
                </button>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Results */}
      <main className="max-w-7xl mx-auto px-4 sm:px-8 py-6 flex-1">
        {loading ? (
          <div className="flex flex-col items-center justify-center py-20 gap-4">
            <LoaderOne size="lg" />
            <p className="text-sm font-semibold text-slate-300">{t('common.loading')}</p>
          </div>
        ) : !query ? (
          <div className="flex flex-col items-center justify-center py-20 text-center gap-4">
            <div className="relative flex items-center justify-center">
              <img
                src="/oti4.png"
                alt="Start your search"
                className="w-28 sm:w-36 h-auto max-h-36 object-contain drop-shadow-xl select-none pointer-events-none"
              />
            </div>
            <p className="text-base font-bold text-white">{t('search.start_search')}</p>
            <p className="text-sm text-slate-400 max-w-xs">{t('search.start_subtitle')}</p>
          </div>
        ) : filteredItems.length > 0 ? (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <p className="text-sm text-slate-400">
                {filteredItems.length === 1 ? t('search.results_found').replace('{count}', '1') : t('search.results_found_plural').replace('{count}', String(filteredItems.length))}
                {activeFiltersCount > 0 && (
                  <span className="ml-2 text-[#E50914]">{t('search.filtered_badge')}</span>
                )}
              </p>
              {activeFiltersCount > 0 && (
                <button
                  onClick={clearAllFilters}
                  className="text-xs font-bold text-[#E50914] hover:text-red-400 transition-colors"
                >
                  {t('search.clear_filters')}
                </button>
              )}
            </div>
            
            {/* Collection Match Detected - Interactive 3D Stacked Franchise Folder Card */}
            {liveCollection && (
              <CollectionFolderCard
                collection={liveCollection}
                onPlay={onPlay}
                onOpenDetails={onOpenDetails}
                onToggleWatchlist={onToggleWatchlist}
                isInWatchlist={isInWatchlist}
              />
            )}

            {/* Top Results - Horizontal Row */}
            {filteredItems.slice(0, 6).length > 0 && (
              <div className="space-y-3">
                <h3 className="text-sm font-extrabold text-white uppercase tracking-wider px-1 font-['Outfit']">{t('search.top_results')}</h3>
                <div className="flex gap-4 overflow-x-auto pb-4 scrollbar-none -mx-1 px-1">
                  {filteredItems.slice(0, 6).map((item) => {
                    const cardImg = item.banner || item.poster;

                    return (
                      <div
                        key={`top-${item.provider}-${item.id}`}
                        onClick={() => onOpenDetails(item)}
                        className="flex-shrink-0 w-[220px] sm:w-[270px] md:w-[310px] relative group cursor-pointer transition-transform duration-300 hover:scale-[1.02]"
                      >
                        {/* Landscape Card Frame */}
                        <div className="relative w-full aspect-[16/9] overflow-hidden rounded-xl bg-zinc-900 border border-white/10 group-hover:border-white/25 shadow-md">
                          <img
                            src={cardImg}
                            alt={item.title}
                            className="w-full h-full object-cover filter brightness-[0.85] group-hover:brightness-100 transition-all duration-300"
                            loading="lazy"
                            referrerPolicy="no-referrer"
                          />
                          
                          {/* Play overlay button on hover */}
                          <div className="absolute inset-0 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-all duration-200">
                            <GlassPlayButton size="sm" />
                          </div>

                          {/* Bottom Title Text & Gradient Overlay */}
                          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/40 to-transparent p-3 pt-6 flex items-end">
                            <h4 className="text-xs sm:text-sm font-bold text-white line-clamp-1 drop-shadow-md">
                              {item.title}
                            </h4>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Movies & Shows - Grid */}
            {filteredItems.length > 0 && (
              <div className="space-y-3 pt-2">
                <h3 className="text-sm font-extrabold text-white uppercase tracking-wider px-1 font-['Outfit']">{t('search.movies_and_shows')}</h3>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-8 gap-3 sm:gap-4">
                  {filteredItems.map((item) => (
                    <MediaCard
                      key={`${item.provider}-${item.id}`}
                      item={item}
                      onPlay={onPlay}
                      onOpenDetails={onOpenDetails}
                      onToggleWatchlist={onToggleWatchlist}
                      isInWatchlist={isInWatchlist(item.id)}
                    />
                  ))}
                </div>
                {loadingMore && (
                  <div className="flex flex-col items-center justify-center py-6 gap-2">
                    <LoaderOne size="sm" />
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center py-20 text-center gap-4">
            <div className="relative flex items-center justify-center">
              <img
                src="/oti3.png"
                alt={t('search.no_titles_found')}
                className="w-28 sm:w-36 h-auto max-h-36 object-contain drop-shadow-xl select-none pointer-events-none"
              />
            </div>
            <p className="text-base font-bold text-white">{t('search.no_titles_found')}</p>
            <p className="text-sm text-slate-400 max-w-xs">{t('search.no_titles_subtitle')}</p>
            {activeFiltersCount > 0 && (
              <button
                onClick={clearAllFilters}
                className="mt-4 px-6 py-2.5 bg-[#E50914] hover:bg-red-700 text-white font-bold text-sm rounded-xl transition-all"
              >
                Clear All Filters
              </button>
            )}
          </div>
        )}
      </main>
    </div>
  );
};

export default SearchRoute;