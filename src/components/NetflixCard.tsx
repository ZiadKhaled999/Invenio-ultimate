import React, { useState } from 'react';
import { Play, Check, ChevronDown, ThumbsUp, Film } from 'lucide-react';
import { MediaItem } from '../shared/types.js';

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

interface NetflixCardProps {
  item: MediaItem;
  onPlay: (item: MediaItem) => void;
  onOpenDetails: (item: MediaItem) => void;
  onToggleWatchlist: (item: MediaItem) => void;
  isInWatchlist: boolean;
}

export const NetflixCard: React.FC<NetflixCardProps> = ({
  item,
  onPlay,
  onOpenDetails,
  onToggleWatchlist,
  isInWatchlist,
}) => {
  const [imageError, setImageError] = useState(false);

  return (
    <div className="group relative shrink-0 w-36 sm:w-48 lg:w-56 cursor-pointer transition-all duration-300">
      
      {/* Poster Image */}
      <div className="relative aspect-[2/3] w-full rounded-sm overflow-hidden bg-[#000000] shadow-md transition-transform duration-300 group-hover:scale-105 group-hover:z-30">
        {!imageError && item.poster ? (
          <img
            src={item.poster}
            alt={item.title}
            onError={() => setImageError(true)}
            className="w-full h-full object-cover"
            loading="lazy"
            referrerPolicy="no-referrer"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center p-3 bg-gradient-to-br from-[#000000] via-rose-950/20 to-[#000000] text-center">
            <Film className="w-8 h-8 text-[#E50914] mb-2" />
            <span className="text-xs font-bold text-slate-200 line-clamp-2">{item.title}</span>
          </div>
        )}

        {/* Hover Quick Action Panel */}
        <div className="absolute inset-0 bg-gradient-to-t from-black via-black/40 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300 p-3 flex flex-col justify-between z-40">
          
          <div className="flex justify-end">
            <span className="text-[10px] font-bold bg-[#E50914] text-white px-1.5 py-0.5 rounded-sm">
              {item.type.toUpperCase()}
            </span>
          </div>

          <div className="flex flex-col gap-2">
            
            {/* Action Toolbar */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <button
                  onClick={(e) => { e.stopPropagation(); onPlay(item); }}
                  className="w-8 h-8 rounded-full bg-white hover:bg-slate-200 text-black flex items-center justify-center shadow transition-transform hover:scale-110"
                  title="Play"
                >
                  <Play className="w-4 h-4 fill-black ml-0.5" />
                </button>
                <button
                  onClick={(e) => { e.stopPropagation(); onToggleWatchlist(item); }}
                  className="w-8 h-8 rounded-full bg-slate-900/80 hover:bg-slate-800 text-white border border-slate-600 flex items-center justify-center transition-transform hover:scale-110"
                  title={isInWatchlist ? 'Remove from My List' : 'Add to My List'}
                >
                  {isInWatchlist ? <Check className="w-4 h-4 text-[#E50914]" /> : <CustomBookmarkIcon className="w-4 h-4" />}
                </button>
              </div>

              <button
                onClick={(e) => { e.stopPropagation(); onOpenDetails(item); }}
                className="w-8 h-8 rounded-full bg-slate-900/80 hover:bg-slate-800 text-white border border-slate-600 flex items-center justify-center transition-transform hover:scale-110"
                title="More Info"
              >
                <ChevronDown className="w-4 h-4" />
              </button>
            </div>

            {/* Quick Metadata */}
            <div className="flex flex-col gap-0.5">
              <h4 className="text-xs font-bold text-white truncate font-['Outfit']">{item.title}</h4>
              <div className="flex items-center gap-2 text-[10px] font-semibold text-slate-300">
                <span className="text-emerald-400 font-bold">98% Match</span>
                <span className="border border-slate-600 px-1 py-0.1 text-[9px]">16+</span>
                <span>{item.year || 2024}</span>
              </div>
            </div>

          </div>

        </div>

      </div>

    </div>
  );
};
