import React from 'react';
import { Play, Check, Film, ChevronRight } from 'lucide-react';
import type { MovieCollection, MediaItem } from '../types.js';

const CustomBookmarkIcon: React.FC<{ className?: string }> = ({ className = "w-4 h-4" }) => (
  <svg 
    xmlns="http://www.w3.org/2000/svg" 
    viewBox="0 0 24 24" 
    fill="currentColor"
    className={className}
  >
    <path 
      d="M20,4H4v16.3c0,1.3,1.4,2.1,2.5,1.5l5.5-2.8l5.5,2.8c1.1,0.6,2.5-0.3,2.5-1.5V4z" 
      opacity=".35" 
    />
    <path 
      d="M19.5,3c-0.4,0-14.6,0-15,0C3.7,3,3,3.7,3,4.5S3.7,6,4.5,6c0.4,0,14.6,0,15,0C20.3,6,21,5.3,21,4.5S20.3,3,19.5,3z" 
    />
  </svg>
);

interface CollectionFolderCardProps {
  collection: MovieCollection;
  onPlay: (item: MediaItem) => void;
  onOpenDetails: (item: MediaItem) => void;
  onToggleWatchlist: (item: MediaItem) => void;
  isInWatchlist: (id: string) => boolean;
}

export const CollectionFolderCard: React.FC<CollectionFolderCardProps> = ({
  collection,
  onPlay,
  onOpenDetails,
  onToggleWatchlist,
  isInWatchlist,
}) => {
  // Sort movies in chronological release order
  const orderedParts = [...collection.parts].sort((a, b) => (a.year || 0) - (b.year || 0));
  const activeMovie = orderedParts[0];
  const prevMovie = orderedParts[orderedParts.length - 1];
  const nextMovie = orderedParts[1] || orderedParts[0];

  const isSaved = activeMovie ? isInWatchlist(activeMovie.id) : false;

  return (
    <div className="relative w-full rounded-2xl bg-[#0D1119]/80 backdrop-blur-xl border border-white/10 p-4 sm:p-5 shadow-xl my-4 overflow-hidden animate-fadeIn select-none">
      {/* Main Flex Layout: Left Compact 3D Stacked Deck, Right Info & Controls */}
      <div className="flex flex-col sm:flex-row items-center sm:items-start gap-4 sm:gap-6 relative z-10">
        
        {/* LEFT: Compact 3D Stacked Card Deck */}
        <div className="relative w-[130px] sm:w-[150px] h-[170px] sm:h-[190px] flex items-center justify-center shrink-0">
          
          {/* Card 3 (Right Back Layer) */}
          <div
            onClick={() => nextMovie && onOpenDetails(nextMovie)}
            className="absolute w-[95px] sm:w-[110px] aspect-[2/3] rounded-xl overflow-hidden border border-white/10 shadow-lg transform rotate-6 translate-x-8 -translate-y-0.5 opacity-70 hover:opacity-100 cursor-pointer z-10 bg-black/80 transition-all duration-300"
          >
            <img
              src={nextMovie?.poster || activeMovie?.poster}
              alt={nextMovie?.title}
              className="w-full h-full object-cover filter brightness-75 hover:brightness-100"
              loading="lazy"
              referrerPolicy="no-referrer"
            />
          </div>

          {/* Card 2 (Left Back Layer) */}
          <div
            onClick={() => prevMovie && onOpenDetails(prevMovie)}
            className="absolute w-[95px] sm:w-[110px] aspect-[2/3] rounded-xl overflow-hidden border border-white/10 shadow-lg transform -rotate-6 -translate-x-8 -translate-y-0.5 opacity-70 hover:opacity-100 cursor-pointer z-20 bg-black/80 transition-all duration-300"
          >
            <img
              src={prevMovie?.poster || activeMovie?.poster}
              alt={prevMovie?.title}
              className="w-full h-full object-cover filter brightness-75 hover:brightness-100"
              loading="lazy"
              referrerPolicy="no-referrer"
            />
          </div>

          {/* Card 1 (Center Front Layer) */}
          <div
            onClick={() => activeMovie && onOpenDetails(activeMovie)}
            className="absolute w-[100px] sm:w-[115px] aspect-[2/3] rounded-xl overflow-hidden border border-white/20 shadow-2xl transform scale-100 hover:scale-105 cursor-pointer z-30 bg-black group transition-all duration-300"
          >
            <img
              src={activeMovie?.poster}
              alt={activeMovie?.title}
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
              loading="lazy"
              referrerPolicy="no-referrer"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent opacity-60" />
            
            <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-200">
              <div className="w-9 h-9 rounded-full bg-[#E50914] text-white flex items-center justify-center shadow-md">
                <Play className="w-4 h-4 fill-current ml-0.5" />
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT: Collection Details & Action Buttons */}
        <div className="flex-1 flex flex-col justify-between space-y-3 w-full text-center sm:text-left">
          
          <div className="space-y-1">
            <h2 className="text-lg sm:text-xl font-bold font-['Outfit'] text-white tracking-tight">
              {collection.title}
            </h2>

            <p className="text-xs text-slate-400 line-clamp-2 max-w-xl leading-relaxed">
              {collection.overview || `Official collection featuring all ${orderedParts.length} titles.`}
            </p>
          </div>

          {/* Action Buttons & Repositioned Film Count Pill */}
          {activeMovie && (
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5 pt-2">
              {/* Wide Play Collection Button with border radius and black text */}
              <button
                onClick={() => onPlay(activeMovie)}
                className="w-full sm:w-auto flex-1 min-w-[150px] py-2.5 px-6 rounded-full bg-white hover:bg-slate-200 text-black font-extrabold text-xs sm:text-sm shadow-md hover:shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-95"
              >
                <Play className="w-4 h-4 fill-black text-black" />
                <span>Play Collection</span>
              </button>

              <button
                onClick={() => onOpenDetails(activeMovie)}
                className="py-2.5 px-4 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white text-xs font-semibold transition-all flex items-center gap-1 cursor-pointer"
              >
                <span>View Titles</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>

              {/* Save to Watchlist Button */}
              <button
                onClick={() => onToggleWatchlist(activeMovie)}
                className={`p-2.5 rounded-full border transition-all cursor-pointer ${
                  isSaved
                    ? 'bg-[#E50914] border-[#E50914] text-white'
                    : 'bg-white/10 hover:bg-white/20 border-white/15 text-slate-200 hover:text-white'
                }`}
                title={isSaved ? 'In Watchlist' : 'Add to Watchlist'}
              >
                {isSaved ? <Check className="w-4 h-4 stroke-[3px]" /> : <CustomBookmarkIcon className="w-4 h-4" />}
              </button>

              {/* Repositioned Film Count Pill next to Save to Watchlist */}
              <div className="inline-flex items-center justify-center px-3.5 py-2 rounded-full bg-white/10 border border-white/15 text-xs font-bold text-slate-200 shadow-sm shrink-0">
                <span>{orderedParts.length} films</span>
              </div>
            </div>
          )}
        </div>

      </div>
    </div>
  );
};
