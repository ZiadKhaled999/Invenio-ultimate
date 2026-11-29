import React from 'react';
import { ChevronRight } from 'lucide-react';
import { ScrollNavButtons, useScrollRow } from './ui/ScrollNavButtons.js';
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
  const { ref: rowRef, canLeft, canRight, scrollLeft, scrollRight } = useScrollRow<HTMLDivElement>(items?.length ?? 0);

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
        
        <ScrollNavButtons
          onLeft={scrollLeft}
          onRight={scrollRight}
          canLeft={canLeft}
          canRight={canRight}
          label={title}
          position="inset"
        />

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


      </div>

    </div>
  );
};
