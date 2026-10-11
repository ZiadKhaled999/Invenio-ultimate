import React, { useState, useRef, useEffect } from 'react';
import { ChevronLeft } from 'lucide-react';

interface ProviderPickerProps {
  selectedProvider: string;
  onSelectProvider: (p: string) => void;
}

// All available genres from MovieBox image (excluding Music)
export const ALL_GENRES = [
  { id: 'genre-action', name: 'Action' },
  { id: 'genre-adventure', name: 'Adventure' },
  { id: 'genre-animation', name: 'Animation' },
  { id: 'genre-biography', name: 'Biography' },
  { id: 'genre-comedy', name: 'Comedy' },
  { id: 'genre-crime', name: 'Crime' },
  { id: 'genre-documentary', name: 'Documentary' },
  { id: 'genre-drama', name: 'Drama' },
  { id: 'genre-family', name: 'Family' },
  { id: 'genre-fantasy', name: 'Fantasy' },
  { id: 'genre-film-noir', name: 'Film-Noir' },
  { id: 'genre-game-show', name: 'Game-Show' },
  { id: 'genre-history', name: 'History' },
  { id: 'genre-horror', name: 'Horror' },
  { id: 'genre-musical', name: 'Musical' },
  { id: 'genre-mystery', name: 'Mystery' },
  { id: 'genre-news', name: 'News' },
  { id: 'genre-reality-tv', name: 'Reality-TV' },
  { id: 'genre-romance', name: 'Romance' },
  { id: 'genre-sci-fi', name: 'Sci-Fi' },
  { id: 'genre-short', name: 'Short' },
  { id: 'genre-sport', name: 'Sport' },
  { id: 'genre-thriller', name: 'Thriller' },
  { id: 'genre-war', name: 'War' },
  { id: 'genre-western', name: 'Western' },
];

const BASE_CATEGORIES = [
  { id: 'movie', name: 'Movies' },
  { id: 'kdrama', name: 'K-Drama' },
];

export const ProviderPicker: React.FC<ProviderPickerProps> = ({
  selectedProvider,
  onSelectProvider,
}) => {
  const [isExpanded, setIsExpanded] = useState(true);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [showLeftFade, setShowLeftFade] = useState(false);
  const [showRightFade, setShowRightFade] = useState(false);

  const visibleTabs = isExpanded
    ? [...BASE_CATEGORIES, ...ALL_GENRES]
    : BASE_CATEGORIES;

  const handleScroll = () => {
    if (!scrollContainerRef.current) return;
    const { scrollLeft, scrollWidth, clientWidth } = scrollContainerRef.current;
    setShowLeftFade(scrollLeft > 10);
    setShowRightFade(scrollLeft < scrollWidth - clientWidth - 10);
  };

  useEffect(() => {
    handleScroll();
  }, [isExpanded, visibleTabs.length]);

  const handleTabClick = (tabId: string, e: React.MouseEvent<HTMLButtonElement>) => {
    if (selectedProvider === tabId) {
      onSelectProvider('all');
    } else {
      onSelectProvider(tabId);
    }
    e.currentTarget.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  };

  const handleExpand = () => {
    setIsExpanded(true);
    setTimeout(() => {
      if (scrollContainerRef.current) {
        scrollContainerRef.current.scrollBy({ left: 160, behavior: 'smooth' });
      }
    }, 100);
  };

  const handleCollapse = () => {
    setIsExpanded(false);
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTo({ left: 0, behavior: 'smooth' });
    }
  };

  return (
    <div
      className="relative w-full my-6 select-none flex items-center justify-center"
      data-testid="provider-picker"
    >
      <div className="relative w-full max-w-full flex items-center justify-center">
        {/* Ambient fade edges */}
        {isExpanded && showLeftFade && (
          <div className="absolute left-0 top-0 bottom-0 w-10 sm:w-16 bg-gradient-to-r from-[#000000] to-transparent z-10 pointer-events-none" />
        )}

        {isExpanded && showRightFade && (
          <div className="absolute right-0 top-0 bottom-0 w-10 sm:w-16 bg-gradient-to-l from-[#000000] to-transparent z-10 pointer-events-none" />
        )}

        {/* Scrollable Tabs Wrapper */}
        <div
          ref={scrollContainerRef}
          onScroll={handleScroll}
          className={`flex items-center gap-2.5 sm:gap-3.5 overflow-x-auto pb-3 pt-1 scroll-smooth scrollbar-none px-3 ${
            isExpanded ? 'justify-start md:justify-center' : 'justify-center'
          } w-full`}
        >
          {visibleTabs.map((c, idx) => {
            const isSelected = selectedProvider === c.id;

            let borderRoundness = 'rounded-[16px] sm:rounded-[18px]';
            if (idx === 0) {
              borderRoundness = 'rounded-l-[28px] sm:rounded-l-[32px] rounded-r-[16px] sm:rounded-r-[18px]';
            }

            return (
              <button
                key={c.id}
                onClick={(e) => handleTabClick(c.id, e)}
                className={`px-5 sm:px-7 py-3 sm:py-3.5 text-sm sm:text-base font-bold tracking-wide transition-all duration-300 whitespace-nowrap shrink-0 ${borderRoundness} ${
                  isSelected
                    ? 'bg-[#E50914] text-white shadow-lg shadow-red-900/40 scale-[1.02]'
                    : 'bg-[#0a0a0a] text-[#e1e0ea] hover:text-white border border-slate-800/80 hover:bg-[#161616]'
                }`}
              >
                <span>{c.name}</span>
              </button>
            );
          })}

          {/* "+ More" Tab (when collapsed) */}
          {!isExpanded && (
            <button
              onClick={handleExpand}
              className="px-6 sm:px-8 py-3 sm:py-3.5 text-sm sm:text-base font-bold tracking-wide transition-all duration-300 whitespace-nowrap shrink-0 rounded-[16px] sm:rounded-[18px] bg-[#0a0a0a] text-[#e1e0ea] hover:text-white border border-slate-800/80 hover:bg-[#161616] flex items-center gap-1.5"
              title="Expand all genre tabs"
            >
              <span>+ More</span>
            </button>
          )}

          {/* "Less ◂" Collapse Button (when expanded) */}
          {isExpanded && (
            <button
              onClick={handleCollapse}
              className="px-5 sm:px-6 py-3 sm:py-3.5 text-sm sm:text-base font-bold tracking-wide transition-all duration-300 whitespace-nowrap shrink-0 rounded-r-[28px] sm:rounded-r-[32px] rounded-l-[16px] sm:rounded-l-[18px] bg-[#0a0a0a] hover:bg-[#161616] text-slate-400 hover:text-white border border-slate-800/80 flex items-center gap-1"
              title="Collapse extra tabs"
            >
              <span>Less</span>
              <ChevronLeft className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export const CategoryPicker = ProviderPicker;
export default ProviderPicker;
