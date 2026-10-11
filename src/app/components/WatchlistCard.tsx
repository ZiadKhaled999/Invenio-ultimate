import React, { useState } from 'react';
import { Play, Film } from 'lucide-react';
import type { MediaItem } from '../types.js';

const CustomTrashIcon: React.FC<{ className?: string }> = ({ className = "w-4 h-4" }) => (
  <svg 
    xmlns="http://www.w3.org/2000/svg" 
    viewBox="0 0 24 24" 
    fill="currentColor"
    className={className}
  >
    <path 
      d="M15.4,22H8.6c-1.5,0-2.8-1.1-3-2.6L4.1,6.8C4,6.4,4.4,6,4.8,6h14.5c0.4,0,0.7,0.4,0.7,0.8l-1.6,12.6 C18.1,20.9,16.9,22,15.4,22z" 
      opacity=".35" 
    />
    <path d="M16,4H8V3c0-0.6,0.4-1,1-1h6c0.6,0,1,0.4,1,1V4z" />
    <path d="M19,3C18.4,3,5.6,3,5,3C3.9,3,3,3.9,3,5s0.9,2,2,2c0.6,0,13.4,0,14,0c1.1,0,2-0.9,2-2S20.1,3,19,3z" />
  </svg>
);

interface WatchlistCardProps {
  item: MediaItem;
  viewMode?: 'large-grid' | 'wide-covers' | 'compact';
  onPlay: (item: MediaItem) => void;
  onOpenDetails: (item: MediaItem) => void;
  onRemove: (item: MediaItem) => void;
}

export const WatchlistCard: React.FC<WatchlistCardProps> = ({
  item,
  viewMode = 'large-grid',
  onPlay,
  onOpenDetails,
  onRemove,
}) => {
  const [imageError, setImageError] = useState(false);

  // WIDE COVERS VIEW MODE (Minimalist Horizontal Banner)
  if (viewMode === 'wide-covers') {
    return (
      <div 
        onClick={() => onOpenDetails(item)}
        className="group relative w-full bg-[#000000] hover:bg-[#0a0a0a] border border-slate-800/80 hover:border-slate-700/80 rounded-2xl overflow-hidden shadow-lg transition-all duration-300 flex flex-col sm:flex-row cursor-pointer"
        data-testid="watchlist-wide-card"
      >
        <div className="relative w-full sm:w-72 md:w-80 aspect-[16/10] shrink-0 overflow-hidden bg-[#000000]">
          {!imageError && (item.banner || item.backdrop || item.poster) ? (
            <img
              src={item.banner || item.backdrop || item.poster}
              alt={item.title}
              onError={() => setImageError(true)}
              className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
              loading="lazy"
              referrerPolicy="no-referrer"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-[#000000]">
              <Film className="w-8 h-8 text-red-500/80" />
            </div>
          )}

          {/* Minimal Play Hover */}
          <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex items-center justify-center z-10">
            <button
              onClick={(e) => { e.stopPropagation(); onPlay(item); }}
              className="w-12 h-12 rounded-full bg-white text-black flex items-center justify-center shadow-xl transition-transform hover:scale-110 active:scale-95"
              title="Play Stream"
            >
              <Play className="w-5 h-5 fill-black ml-0.5" />
            </button>
          </div>
        </div>

        <div className="flex-1 p-5 flex flex-col justify-between gap-3">
          <div>
            <div className="flex items-start justify-between gap-3">
              <h3 className="text-lg font-bold text-white font-['Outfit'] group-hover:text-red-400 transition-colors line-clamp-1">
                {item.title}
              </h3>
              <button
                onClick={(e) => { e.stopPropagation(); onRemove(item); }}
                className="p-1.5 rounded-lg text-slate-500 hover:text-red-400 hover:bg-white/5 transition-colors"
                title="Remove"
              >
                <CustomTrashIcon className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-400 mt-1 flex items-center gap-2 font-medium">
              <span className="uppercase text-[10px] font-bold text-slate-300">{item.type}</span>
              <span>•</span>
              <span>{item.year || 2024}</span>
              {item.provider && item.provider.toLowerCase() !== 'tmdb' && (
                <>
                  <span>•</span>
                  <span className="text-red-400/90 text-[10px] font-bold uppercase">{item.provider}</span>
                </>
              )}
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={(e) => { e.stopPropagation(); onPlay(item); }}
              className="px-4 py-2 rounded-xl bg-white hover:bg-slate-200 text-black font-bold text-xs flex items-center gap-2 transition-transform hover:scale-105 active:scale-95"
            >
              <Play className="w-3.5 h-3.5 fill-black" />
              <span>Play</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // DEFAULT MINIMALIST SCALED CARD (Poster Grid)
  return (
    <div 
      onClick={() => onOpenDetails(item)}
      className="group relative flex flex-col w-full cursor-pointer transition-all duration-300" 
      data-testid="watchlist-large-card"
    >
      {/* Poster Image Frame */}
      <div className="relative aspect-[2/3] w-full rounded-2xl overflow-hidden bg-[#000000] border border-slate-800/60 shadow-lg transition-all duration-300 group-hover:border-slate-700 group-hover:shadow-2xl">
        {!imageError && item.poster ? (
          <img
            src={item.poster}
            alt={item.title}
            onError={() => setImageError(true)}
            className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
            loading="lazy"
            referrerPolicy="no-referrer"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center p-4 bg-[#000000] text-center">
            <Film className="w-10 h-10 text-red-500 mb-2" />
            <span className="text-xs font-bold text-slate-300 line-clamp-2">{item.title}</span>
          </div>
        )}

        {/* Minimal Provider Badge - Always visible top-left if not TMDB */}
        {item.provider && item.provider.toLowerCase() !== 'tmdb' && (
          <div className="absolute top-3 left-3 z-20 pointer-events-none">
            <span className="text-[9px] font-black bg-black/60 backdrop-blur-md text-slate-200 px-2 py-0.5 rounded-md uppercase tracking-wider border border-white/10">
              {item.provider}
            </span>
          </div>
        )}

        {/* Minimal Delete Button - Top Right on Hover */}
        <button
          onClick={(e) => { e.stopPropagation(); onRemove(item); }}
          className="absolute top-3 right-3 z-30 p-2 rounded-full bg-black/60 hover:bg-red-600 text-slate-300 hover:text-white backdrop-blur-md opacity-0 group-hover:opacity-100 transition-all duration-200 hover:scale-110 active:scale-95"
          title="Remove from Watchlist"
        >
          <CustomTrashIcon className="w-4 h-4" />
        </button>

        {/* Minimalist Overlay - Single Centered Play Button */}
        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex items-center justify-center z-20">
          <button
            onClick={(e) => { e.stopPropagation(); onPlay(item); }}
            className="w-14 h-14 rounded-full bg-white text-black flex items-center justify-center shadow-2xl transition-all duration-300 transform scale-90 group-hover:scale-100 hover:scale-110 hover:bg-slate-100 active:scale-95"
            title="Play Stream"
          >
            <Play className="w-6 h-6 fill-black ml-0.5" />
          </button>
        </div>
      </div>

      {/* Minimal Card Footer Below Poster */}
      <div className="mt-3 flex flex-col gap-0.5 px-1">
        <h4 className="text-base font-bold text-white group-hover:text-red-400 transition-colors truncate font-['Outfit']">
          {item.title}
        </h4>
        <div className="flex items-center gap-2 text-xs text-slate-400 font-medium">
          <span className="uppercase text-[10px] font-bold text-slate-400">{item.type}</span>
          <span>•</span>
          <span>{item.year || 2024}</span>
        </div>
      </div>
    </div>
  );
};
