import React, { useState, useRef, useEffect } from 'react';
import { ChevronLeft } from 'lucide-react';
import { useTranslation } from '../i18n/index.js';

interface ProviderPickerProps {
  selectedProvider: string;
  onSelectProvider: (p: string) => void;
}

// All available genres from MovieBox image (excluding Music)
export const ALL_GENRES = [
  { id: 'genre-action', name: 'Action', key: 'genre.action' },
  { id: 'genre-adventure', name: 'Adventure', key: 'genre.adventure' },
  { id: 'genre-animation', name: 'Animation', key: 'genre.animation' },
  { id: 'genre-biography', name: 'Biography', key: 'genre.biography' },
  { id: 'genre-comedy', name: 'Comedy', key: 'genre.comedy' },
  { id: 'genre-crime', name: 'Crime', key: 'genre.crime' },
  { id: 'genre-documentary', name: 'Documentary', key: 'genre.documentary' },
  { id: 'genre-drama', name: 'Drama', key: 'genre.drama' },
  { id: 'genre-family', name: 'Family', key: 'genre.family' },
  { id: 'genre-fantasy', name: 'Fantasy', key: 'genre.fantasy' },
  { id: 'genre-film-noir', name: 'Film-Noir', key: 'genre.film_noir' },
  { id: 'genre-game-show', name: 'Game-Show', key: 'genre.game_show' },
  { id: 'genre-history', name: 'History', key: 'genre.history' },
  { id: 'genre-horror', name: 'Horror', key: 'genre.horror' },
  { id: 'genre-musical', name: 'Musical', key: 'genre.musical' },
  { id: 'genre-mystery', name: 'Mystery', key: 'genre.mystery' },
  { id: 'genre-news', name: 'News', key: 'genre.news' },
  { id: 'genre-reality-tv', name: 'Reality-TV', key: 'genre.reality_tv' },
  { id: 'genre-romance', name: 'Romance', key: 'genre.romance' },
  { id: 'genre-sci-fi', name: 'Sci-Fi', key: 'genre.sci_fi' },
  { id: 'genre-short', name: 'Short', key: 'genre.short' },
  { id: 'genre-sport', name: 'Sport', key: 'genre.sport' },
  { id: 'genre-thriller', name: 'Thriller', key: 'genre.thriller' },
  { id: 'genre-war', name: 'War', key: 'genre.war' },
  { id: 'genre-western', name: 'Western', key: 'genre.western' },
];

const BASE_CATEGORIES = [
  { id: 'movie', name: 'Movies', key: 'genre.movies' },
  { id: 'kdrama', name: 'K-Drama', key: 'genre.kdrama' },
];

export const ProviderPicker: React.FC<ProviderPickerProps> = ({
  selectedProvider,
  onSelectProvider,
}) => {
  const { t } = useTranslation();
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

            const label = c.key ? t(c.key) : c.name;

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
                <span>{label}</span>
              </button>
            );
          })}

          {/* "+ More" Tab (when collapsed) */}
          {!isExpanded && (
            <button
              onClick={handleExpand}
              className="px-6 sm:px-8 py-3 sm:py-3.5 text-sm sm:text-base font-bold tracking-wide transition-all duration-300 whitespace-nowrap shrink-0 rounded-[16px] sm:rounded-[18px] bg-[#0a0a0a] text-[#e1e0ea] hover:text-white border border-slate-800/80 hover:bg-[#161616] flex items-center gap-1.5 cursor-pointer"
              title="Expand all genre tabs"
            >
              <span>{t('genre.more')}</span>
            </button>
          )}

          {/* "Less ◂" Collapse Button (when expanded) */}
          {isExpanded && (
            <button
              onClick={handleCollapse}
              className="px-5 sm:px-6 py-3 sm:py-3.5 text-sm sm:text-base font-bold tracking-wide transition-all duration-300 whitespace-nowrap shrink-0 rounded-r-[28px] sm:rounded-r-[32px] rounded-l-[16px] sm:rounded-l-[18px] bg-[#0a0a0a] hover:bg-[#161616] text-slate-400 hover:text-white border border-slate-800/80 flex items-center gap-1 cursor-pointer"
              title="Collapse extra tabs"
            >
              <span>{t('genre.less')}</span>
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
