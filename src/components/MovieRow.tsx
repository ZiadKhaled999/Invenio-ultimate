import React, { useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { NetflixCard } from './NetflixCard.js';
import { MediaItem } from '../shared/types.js';

interface MovieRowProps {
  title: string;
  items: MediaItem[];
  onPlay: (item: MediaItem) => void;
  onOpenDetails: (item: MediaItem) => void;
  onToggleWatchlist: (item: MediaItem) => void;
  isInWatchlist: (id: string) => boolean;
}

export const MovieRow: React.FC<MovieRowProps> = ({
  title,
  items,
  onPlay,
  onOpenDetails,
  onToggleWatchlist,
  isInWatchlist,
}) => {
  const rowRef = useRef<HTMLDivElement | null>(null);

  const handleScroll = (direction: 'left' | 'right') => {
    if (!rowRef.current) return;
    const { scrollLeft, clientWidth } = rowRef.current;
    const scrollAmount = clientWidth * 0.75;
    rowRef.current.scrollTo({
      left: direction === 'left' ? scrollLeft - scrollAmount : scrollLeft + scrollAmount,
      behavior: 'smooth',
    });
  };

  if (!items || items.length === 0) return null;

  return (
    <div className="relative flex flex-col gap-2 my-4 px-4 sm:px-12 group/row">
      
      {/* Row Section Title */}
      <h3 className="text-lg sm:text-xl font-bold text-slate-100 font-['Outfit'] tracking-tight flex items-center gap-2 group-hover/row:text-white">
        <span>{title}</span>
        <ChevronRight className="w-4 h-4 text-slate-400 group-hover/row:text-white transition-transform group-hover/row:translate-x-0.5" />
      </h3>

      {/* Container with Arrow Navigation */}
      <div className="relative">
        
        {/* Left Arrow Button */}
        <button
          onClick={() => handleScroll('left')}
          className="absolute left-0 top-0 bottom-0 z-30 w-10 bg-black/60 hover:bg-black/90 text-white flex items-center justify-center opacity-0 group-hover/row:opacity-100 transition-opacity duration-300"
          aria-label="Scroll left"
        >
          <ChevronLeft className="w-6 h-6" />
        </button>

        {/* Scrollable Movies List */}
        <div
          ref={rowRef}
          className="flex items-center gap-2 sm:gap-3 overflow-x-auto scrollbar-none py-2 px-1 scroll-smooth"
        >
          {items.map((item) => (
            <NetflixCard
              key={`${item.provider}-${item.id}`}
              item={item}
              onPlay={onPlay}
              onOpenDetails={onOpenDetails}
              onToggleWatchlist={onToggleWatchlist}
              isInWatchlist={isInWatchlist(item.id)}
            />
          ))}
        </div>

        {/* Right Arrow Button */}
        <button
          onClick={() => handleScroll('right')}
          className="absolute right-0 top-0 bottom-0 z-30 w-10 bg-black/60 hover:bg-black/90 text-white flex items-center justify-center opacity-0 group-hover/row:opacity-100 transition-opacity duration-300"
          aria-label="Scroll right"
        >
          <ChevronRight className="w-6 h-6" />
        </button>

      </div>

    </div>
  );
};
