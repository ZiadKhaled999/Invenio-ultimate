import React, { useState, useEffect, useRef } from 'react';
import { Search, X, Film, Filter, Clapperboard, Tv, HelpCircle } from 'lucide-react';
import { fetchSearch } from '../app/lib/api.js';
import { filterForAudience } from '../app/lib/maturity.js';
import type { MediaItem, MaturityAudience } from '../app/types.js';
import { LoaderOne } from './ui/loader.js';

interface SelectOption {
  value: string;
  label: string;
}

interface CustomSelectProps {
  label: string;
  value: string;
  options: SelectOption[];
  onChange: (val: string) => void;
}

const CustomDropdown: React.FC<CustomSelectProps> = ({
  label,
  value,
  options,
  onChange,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const selectedOption = options.find(opt => opt.value === value) || options[0];

  return (
    <div ref={dropdownRef} className="relative inline-block select-none">
      {/* Trigger Button */}
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="bg-[#2b263c]/25 border border-white/5 hover:border-white/15 text-xs text-slate-300 px-3.5 py-2.5 rounded-xl transition-all font-bold flex items-center gap-1.5 hover:text-white"
      >
        <span>{selectedOption.label}</span>
        <span className="text-[10px] text-slate-500">▼</span>
      </button>

      {/* Desktop Popup Layout */}
      {isOpen && (
        <div className="hidden md:block absolute top-full left-0 mt-2 w-48 bg-[#000000] border border-slate-800 rounded-xl shadow-xl z-50 overflow-hidden animate-fadeIn py-1">
          {options.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => {
                onChange(opt.value);
                setIsOpen(false);
              }}
              className={`w-full text-left px-4 py-2.5 text-xs font-semibold transition-all hover:bg-white/5 ${
                opt.value === value ? 'text-[#816da8] font-extrabold bg-[#2b263c]/20' : 'text-slate-300 hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      )}

      {/* Mobile Bottomsheet Drawer Layout */}
      {isOpen && (
        <div 
          className="md:hidden fixed inset-0 bg-black/75 backdrop-blur-sm z-[100] flex items-end justify-center animate-fadeIn"
          onClick={() => setIsOpen(false)}
        >
          <div 
            className="w-full bg-[#000000] border-t border-slate-800 rounded-t-3xl p-5 pb-8 flex flex-col gap-4 animate-slideUp max-h-[60vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Grab handle */}
            <div className="w-12 h-1 bg-slate-700 rounded-full mx-auto" onClick={() => setIsOpen(false)} />
            
            <div className="text-center font-black text-xs text-slate-400 uppercase tracking-wider mb-1">{label}</div>
            
            <div className="flex flex-col gap-1">
              {options.map((opt) => {
                const isActive = opt.value === value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      onChange(opt.value);
                      setIsOpen(false);
                    }}
                    className={`w-full text-left py-3.5 px-4 rounded-xl text-xs font-bold transition-all ${
                      isActive 
                        ? 'bg-[#4a3e68]/40 border border-[#816da8] text-white' 
                        : 'bg-[#2b263c]/10 text-slate-300 active:bg-[#2b263c]/25'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const GENRE_OPTIONS = [
  { value: 'all', label: 'All Genres' },
  { value: 'Action', label: 'Action' },
  { value: 'Comedy', label: 'Comedy' },
  { value: 'Drama', label: 'Drama' },
  { value: 'Science Fiction', label: 'Sci-Fi' },
  { value: 'Thriller', label: 'Thriller' },
  { value: 'Horror', label: 'Horror' },
];

const KIDS_GENRE_OPTIONS = [
  { value: 'all', label: 'All Genres' },
  { value: 'Animation', label: 'Animation' },
  { value: 'Family', label: 'Family' },
  { value: 'Comedy', label: 'Comedy' },
  { value: 'Adventure', label: 'Adventure' },
  { value: 'Fantasy', label: 'Fantasy' },
];

const DECADE_OPTIONS = [
  { value: 'all', label: 'All Release Dates' },
  { value: '2020s', label: '2020s (New)' },
  { value: '2010s', label: '2010s' },
  { value: '2000s', label: '2000s' },
  { value: '90s', label: '90s classics' },
];

interface SearchBottomSheetProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenDetails: (item: MediaItem) => void;
  onPlay: (item: MediaItem) => void;
  /** Maturity gate of the active profile — kids search only sees family titles. */
  audience?: MaturityAudience;
}

export const SearchBottomSheet: React.FC<SearchBottomSheetProps> = ({
  isOpen,
  onClose,
  onOpenDetails,
  onPlay,
  audience = 'mature',
}) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<MediaItem[]>([]);
  const [filteredResults, setFilteredResults] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [shouldRender, setShouldRender] = useState(isOpen);
  const [animateIn, setAnimateIn] = useState(false);

  // Filters State
  const [contentType, setContentType] = useState<'all' | 'movie' | 'series'>('all');
  const [selectedGenre, setSelectedGenre] = useState<string>('all');
  const [releaseDecade, setReleaseDecade] = useState<string>('all');
  const [ratingFilter, setRatingFilter] = useState<'all' | 'family' | 'mature'>('all');

  useEffect(() => {
    if (isOpen) {
      setShouldRender(true);
      const frame = requestAnimationFrame(() => {
        setTimeout(() => setAnimateIn(true), 20);
      });
      return () => cancelAnimationFrame(frame);
    } else {
      setAnimateIn(false);
      const timer = setTimeout(() => {
        setShouldRender(false);
      }, 480);
      return () => clearTimeout(timer);
    }
  }, [isOpen]);

  // Trigger search when query changes
  useEffect(() => {
    if (!isOpen || !query) {
      setResults([]);
      return;
    }

    let isCancelled = false;

    async function doSearch() {
      setLoading(true);
      try {
        const data = await fetchSearch(query, 'all', 1, 'all', audience);
        if (!isCancelled) {
          setResults(filterForAudience(data.items || [], audience));
        }
      } catch (err) {
        console.error('Search failed:', err);
      } finally {
        if (!isCancelled) {
          setLoading(false);
        }
      }
    }

    const delayDebounce = setTimeout(doSearch, 300);

    return () => {
      isCancelled = true;
      clearTimeout(delayDebounce);
    };
  }, [query, isOpen, audience]);

  useEffect(() => {
    if (audience === 'kids') {
      const allowed = new Set(['all', 'Animation', 'Family', 'Comedy', 'Adventure', 'Fantasy']);
      if (!allowed.has(selectedGenre)) setSelectedGenre('all');
      if (ratingFilter === 'mature') setRatingFilter('all');
    }
  }, [audience, selectedGenre, ratingFilter]);

  // Apply filters in real-time
  useEffect(() => {
    let temp = filterForAudience([...results], audience);

    // 1. Filter by Content Type (Movie vs Series)
    if (contentType !== 'all') {
      temp = temp.filter(item => item.type === contentType);
    }

    // 2. Filter by Genre
    if (selectedGenre !== 'all') {
      temp = temp.filter(item => {
        const genres = item.genre || [];
        return genres.some(g => g.toLowerCase() === selectedGenre.toLowerCase());
      });
    }

    // 3. Filter by Release Date (Decade)
    if (releaseDecade !== 'all') {
      temp = temp.filter(item => {
        if (!item.year) return false;
        if (releaseDecade === '2020s') return item.year >= 2020;
        if (releaseDecade === '2010s') return item.year >= 2010 && item.year < 2020;
        if (releaseDecade === '2000s') return item.year >= 2000 && item.year < 2010;
        if (releaseDecade === '90s') return item.year >= 1990 && item.year < 2000;
        return true;
      });
    }

    // 4. Filter by Rating/Audience Type (Family vs Mature)
    if (audience !== 'kids') {
      if (ratingFilter === 'family') {
        // Family friendly: contains Animation, Family, Kids genres, or is rated mildly
        temp = temp.filter(item => {
          const genres = (item.genre || []).map(g => g.toLowerCase());
          return genres.includes('family') || genres.includes('kids') || genres.includes('animation');
        });
      } else if (ratingFilter === 'mature') {
        // 18+ Mature: thriller, horror, crime, or high mature score
        temp = temp.filter(item => {
          const genres = (item.genre || []).map(g => g.toLowerCase());
          return genres.includes('horror') || genres.includes('thriller') || genres.includes('crime') || (item.rating && item.rating > 8);
        });
      }
    }

    setFilteredResults(filterForAudience(temp, audience));
  }, [results, contentType, selectedGenre, releaseDecade, ratingFilter, audience]);

  if (!shouldRender) return null;

  return (
    <div 
      className={`fixed inset-0 z-50 flex items-end md:items-center justify-center transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] p-0 md:p-6 ${
        animateIn 
          ? 'bg-black/80 backdrop-blur-md opacity-100 pointer-events-auto' 
          : 'bg-black/0 backdrop-blur-none opacity-0 pointer-events-none'
      }`} 
      onClick={onClose}
    >
      <div 
        className={`w-full md:max-w-5xl lg:max-w-6xl xl:max-w-7xl bg-[#000000] rounded-t-[2rem] md:rounded-3xl border-t md:border border-slate-800/80 p-5 sm:p-7 md:p-8 flex flex-col h-[85vh] md:h-[78vh] md:max-h-[760px] transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] overflow-hidden shadow-2xl shadow-black/95 transform ${
          animateIn 
            ? 'opacity-100 scale-100 translate-y-0' 
            : 'opacity-0 scale-[0.93] md:scale-[0.95] translate-y-8 md:translate-y-4'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Grab Handle (Mobile Only) */}
        <div className="w-12 h-1.5 bg-slate-700/80 rounded-full mx-auto mb-4 shrink-0 md:hidden cursor-pointer" onClick={onClose} />

        {/* Header and Close */}
        <div className="flex items-center justify-end mb-4 shrink-0">
          <button 
            onClick={onClose} 
            className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-slate-900 border border-slate-800 flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 transition-all active:scale-95"
            aria-label="Close search"
          >
            <X className="w-4.5 h-4.5 sm:w-5 sm:h-5" />
          </button>
        </div>

        {/* Search Input Box */}
        <div className="relative mb-4 shrink-0 group flex items-center">
          <Search className="absolute left-1 top-1/2 -translate-y-1/2 w-6 h-6 text-slate-400 group-focus-within:text-red-400 transition-colors pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search titles, creators, stars..."
            className="w-full pl-10 pr-12 py-3 sm:py-4 bg-transparent border-0 outline-none focus:outline-none focus:ring-0 font-['Outfit'] font-extrabold text-lg sm:text-2xl text-white placeholder:text-slate-600 placeholder:font-semibold placeholder:text-base sm:placeholder:text-xl tracking-tight transition-all"
            autoFocus
            autoComplete="off"
          />
          {query && (
            <button 
              onClick={() => setQuery('')} 
              className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-slate-300 hover:text-white transition-all active:scale-90"
              aria-label="Clear search"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Filtering Options Block */}
        <div className="flex flex-col mb-6 pb-2 border-b border-white/5 shrink-0">
          <div className="flex flex-wrap gap-3 animate-fadeIn">
            {/* Content Type Filter */}
            <div className="flex items-center bg-white/5 border border-white/5 p-1 rounded-2xl gap-1">
              <button 
                onClick={() => setContentType('all')} 
                className={`px-4 py-2 rounded-[14px] text-xs font-bold whitespace-nowrap transition-all ${
                  contentType === 'all' 
                    ? 'bg-white text-black font-extrabold shadow-sm' 
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                All
              </button>
              <button 
                onClick={() => setContentType('movie')} 
                className={`px-4 py-2 rounded-[14px] text-xs font-bold whitespace-nowrap transition-all flex items-center gap-1.5 ${
                  contentType === 'movie' 
                    ? 'bg-white text-black font-extrabold shadow-sm' 
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Clapperboard className="w-3.5 h-3.5" />
                <span>Movies</span>
              </button>
              <button 
                onClick={() => setContentType('series')} 
                className={`px-4 py-2 rounded-[14px] text-xs font-bold whitespace-nowrap transition-all flex items-center gap-1.5 ${
                  contentType === 'series' 
                    ? 'bg-white text-black font-extrabold shadow-sm' 
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Tv className="w-3.5 h-3.5" />
                <span>Series</span>
              </button>
            </div>

            {/* Genre Filter */}
            <CustomDropdown
              label="Genre"
              value={selectedGenre}
              options={audience === 'kids' ? KIDS_GENRE_OPTIONS : GENRE_OPTIONS}
              onChange={setSelectedGenre}
            />

            {/* Release Decade Filter */}
            <CustomDropdown
              label="Release Date"
              value={releaseDecade}
              options={DECADE_OPTIONS}
              onChange={setReleaseDecade}
            />
          </div>
        </div>

        {/* Results Stream Area */}
        <div className="flex-1 overflow-y-auto pr-1 pb-6 scrollbar-none">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-20 gap-3">
              <LoaderOne size="md" />
              <p className="text-xs text-slate-400 font-bold tracking-wider uppercase">Loading matching titles...</p>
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
                <p className="text-base font-bold text-white">Start your search</p>
                <p className="text-sm text-slate-400 max-w-xs">Explore movies and series by title, genre, or release year.</p>
            </div>
          ) : filteredResults.length > 0 ? (
            <div className="space-y-6">
              {/* Top Results - Horizontal Row */}
              {filteredResults.slice(0, 6).length > 0 && (
                <div>
                  <h3 className="text-sm font-extrabold text-white uppercase tracking-wider mb-3 px-1">Top Results</h3>
                  <div className="flex gap-3 overflow-x-auto pb-4 scrollbar-none -mx-1 px-1">
                    {filteredResults.slice(0, 6).map((item) => (
                      <div 
                        key={item.id}
                        onClick={() => {
                          onOpenDetails(item);
                          onClose();
                        }}
                        className="group relative flex-shrink-0 w-36 sm:w-40 md:w-44 bg-[#1c1c1c] rounded-xl overflow-hidden border border-slate-900 hover:border-slate-700 transition-all cursor-pointer select-none shadow-md"
                      >
                        <div className="aspect-[2/3] relative overflow-hidden bg-slate-900">
                          {item.poster ? (
                            <img 
                              src={item.poster} 
                              alt={item.title} 
                              className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                              referrerPolicy="no-referrer"
                              loading="lazy"
                            />
                          ) : (
                            <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center">
                              <Film className="w-8 h-8 text-[#E50914] mb-2" />
                              <span className="text-[10px] text-slate-400 font-bold uppercase">{item.type}</span>
                            </div>
                          )}
                          <div className="absolute top-2 right-2 px-1.5 py-0.5 rounded bg-black/60 text-[9px] font-bold uppercase text-slate-300 border border-slate-800/40">
                            {item.type}
                          </div>
                          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
                        </div>
                        <div className="p-3 flex flex-col gap-1">
                          <h4 className="text-xs font-bold text-white group-hover:text-[#E50914] transition-colors truncate">{item.title}</h4>
                          <div className="flex items-center justify-between text-[10px] text-slate-400">
                            <span>{item.year || 2024}</span>
                            <span className="text-emerald-400 font-bold">★ {item.rating || '8.0'}</span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* All Results - Grid */}
              {filteredResults.length > 6 && (
                <div>
                  <h3 className="text-sm font-extrabold text-white uppercase tracking-wider mb-3 px-1">All Results</h3>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3 sm:gap-4">
                    {filteredResults.slice(6).map((item) => (
                      <div 
                        key={item.id}
                        onClick={() => {
                          onOpenDetails(item);
                          onClose();
                        }}
                        className="group relative bg-[#1c1c1c] rounded-xl overflow-hidden border border-slate-900 hover:border-slate-700 transition-all cursor-pointer select-none shadow-md"
                      >
                        <div className="aspect-[2/3] relative overflow-hidden bg-slate-900">
                          {item.poster ? (
                            <img 
                              src={item.poster} 
                              alt={item.title} 
                              className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                              referrerPolicy="no-referrer"
                              loading="lazy"
                            />
                          ) : (
                            <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center">
                              <Film className="w-8 h-8 text-[#E50914] mb-2" />
                              <span className="text-[10px] text-slate-400 font-bold uppercase">{item.type}</span>
                            </div>
                          )}
                          <div className="absolute top-2 right-2 px-1.5 py-0.5 rounded bg-black/60 text-[9px] font-bold uppercase text-slate-300 border border-slate-800/40">
                            {item.type}
                          </div>
                        </div>

                        <div className="p-3 flex flex-col gap-1">
                          <h4 className="text-xs font-bold text-white group-hover:text-[#E50914] transition-colors truncate">{item.title}</h4>
                          <div className="flex items-center justify-between text-[10px] text-slate-400">
                            <span>{item.year || 2024}</span>
                            <span className="text-emerald-400 font-bold">★ {item.rating || '8.0'}</span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* If 6 or fewer results, show all in grid */}
              {filteredResults.length <= 6 && filteredResults.length > 0 && (
                <div>
                  <h3 className="text-sm font-extrabold text-white uppercase tracking-wider mb-3 px-1">Results</h3>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3 sm:gap-4">
                    {filteredResults.map((item) => (
                      <div 
                        key={item.id}
                        onClick={() => {
                          onOpenDetails(item);
                          onClose();
                        }}
                        className="group relative bg-[#1c1c1c] rounded-xl overflow-hidden border border-slate-900 hover:border-slate-700 transition-all cursor-pointer select-none shadow-md"
                      >
                        <div className="aspect-[2/3] relative overflow-hidden bg-slate-900">
                          {item.poster ? (
                            <img 
                              src={item.poster} 
                              alt={item.title} 
                              className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                              referrerPolicy="no-referrer"
                              loading="lazy"
                            />
                          ) : (
                            <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center">
                              <Film className="w-8 h-8 text-[#E50914] mb-2" />
                              <span className="text-[10px] text-slate-400 font-bold uppercase">{item.type}</span>
                            </div>
                          )}
                          <div className="absolute top-2 right-2 px-1.5 py-0.5 rounded bg-black/60 text-[9px] font-bold uppercase text-slate-300 border border-slate-800/40">
                            {item.type}
                          </div>
                        </div>

                        <div className="p-3 flex flex-col gap-1">
                          <h4 className="text-xs font-bold text-white group-hover:text-[#E50914] transition-colors truncate">{item.title}</h4>
                          <div className="flex items-center justify-between text-[10px] text-slate-400">
                            <span>{item.year || 2024}</span>
                            <span className="text-emerald-400 font-bold">★ {item.rating || '8.0'}</span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-20 text-center gap-4">
                <div className="relative flex items-center justify-center">
                    <img 
                      src="/oti3.png" 
                      alt="No titles found" 
                      className="w-28 sm:w-36 h-auto max-h-36 object-contain drop-shadow-xl select-none pointer-events-none" 
                    />
                </div>
                <p className="text-base font-bold text-white">No titles found</p>
                <p className="text-sm text-slate-400 max-w-xs">Try adjusting your filters or search query to find something else.</p>
            </div>
          )}
        </div>

      </div>
    </div>
  );
};
