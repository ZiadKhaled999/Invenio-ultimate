import React, { useState } from 'react';
import { Play, Check, ChevronDown, Film } from 'lucide-react';
import type { MediaItem } from '../types.js';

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
      fill="#E50914"
      d="M19.5,3c-0.4,0-14.6,0-15,0C3.7,3,3,3.7,3,4.5S3.7,6,4.5,6c0.4,0,14.6,0,15,0C20.3,6,21,5.3,21,4.5S20.3,3,19.5,3z" 
    />
  </svg>
);

interface MediaCardProps {
  item: MediaItem;
  onPlay: (item: MediaItem) => void;
  onOpenDetails: (item: MediaItem) => void;
  onToggleWatchlist: (item: MediaItem) => void;
  isInWatchlist: boolean;
  className?: string;
}

// Module-level logo cache + in-flight dedup to stop the N+1 details storm
// when dozens of cards mount at once.
const logoCache = new Map<string, string | null>();
const logoInflight = new Map<string, Promise<string | null>>();

function logoKey(provider: string, id: string): string {
  return `${provider}:${id}`;
}

export function fetchLogoCached(provider: string, id: string): Promise<string | null> {
  const key = logoKey(provider, id);
  if (logoCache.has(key)) return Promise.resolve(logoCache.get(key) ?? null);
  const inflight = logoInflight.get(key);
  if (inflight) return inflight;
  // Collections have no logo endpoint — never call /api/details for them.
  if (id.includes('collection')) {
    logoCache.set(key, null);
    return Promise.resolve(null);
  }
  const p = fetch(`/api/details/${provider}/${id}`)
    .then((res) => res.json())
    .then((data: any) => {
      const logo = (data && data.logo ? String(data.logo) : null) as string | null;
      logoCache.set(key, logo);
      return logo;
    })
    .catch(() => {
      logoCache.set(key, null);
      return null;
    })
    .finally(() => {
      logoInflight.delete(key);
    });
  logoInflight.set(key, p);
  return p;
}

export const MediaCard: React.FC<MediaCardProps> = ({
  item,
  onPlay,
  onOpenDetails,
  onToggleWatchlist,
  isInWatchlist,
  className = '',
}) => {
  const [imageError, setImageError] = useState(false);
  const [logoUrl, setLogoUrl] = useState<string | null>(item.logo || null);
  const [loadingLogo, setLoadingLogo] = useState(false);

  React.useEffect(() => {
    let active = true;
    
    if (item.logo) {
      setLogoUrl(item.logo);
      setLoadingLogo(false);
      return;
    }

    setLoadingLogo(true);
    setLogoUrl(null);

    const key = `${item.provider}:${item.id}`;
    if (logoCache.has(key)) {
      const cached = logoCache.get(key) ?? null;
      if (active) {
        setLogoUrl(cached);
        setLoadingLogo(false);
      }
      return;
    }

    fetchLogoCached(item.provider, item.id)
      .then((logo) => {
        if (active) {
          setLoadingLogo(false);
          setLogoUrl(logo);
        }
      })
      .catch(() => {
        if (active) {
          setLoadingLogo(false);
          setLogoUrl(null);
        }
      });
    return () => {
      active = false;
    };
  }, [item.id, item.provider, item.logo]);

  return (
    <div 
      onClick={() => onOpenDetails(item)}
      className={`group relative shrink-0 w-full cursor-pointer transition-all duration-300 ${className}`} 
      data-testid="media-card"
    >
      <div className="relative aspect-[2/3] w-full rounded-lg overflow-hidden bg-[#000000] shadow-md transition-transform duration-300 group-hover:scale-105 group-hover:z-30">
        {!imageError && item.poster ? (
          <img
            src={item.poster}
            alt={item.title}
            onError={() => setImageError(true)}
            className="w-full h-full object-cover filter brightness-[0.95] group-hover:brightness-[0.6] transition-all duration-500"
            loading="lazy"
            referrerPolicy="no-referrer"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center p-3 bg-gradient-to-br from-[#000000] via-rose-950/20 to-[#000000] text-center">
            <Film className="w-8 h-8 text-[#E50914] mb-2" />
            <span className="text-xs font-bold text-slate-200 line-clamp-2">{item.title}</span>
          </div>
        )}

        {/* Logo Overlay - Movie/Series name logo on thumbnail */}
        {logoUrl ? (
          <img
            src={logoUrl}
            alt={`${item.title} logo`}
            className="absolute bottom-3.5 left-3.5 max-w-[65%] max-h-[35%] object-contain filter drop-shadow-[0_4px_12px_rgba(0,0,0,0.95)] z-20 pointer-events-none transition-all duration-300 group-hover:scale-105"
            loading="lazy"
            referrerPolicy="no-referrer"
          />
        ) : (
          <div className="absolute bottom-3.5 left-3.5 max-w-[85%] bg-black/60 backdrop-blur-md px-2.5 py-1.5 rounded-lg border border-white/5 z-20 pointer-events-none transition-all duration-300 group-hover:scale-105 truncate">
            <span className="text-[10px] font-extrabold text-white uppercase tracking-wider font-['Outfit']">{item.title}</span>
          </div>
        )}

        {/* Refined Hover Overlay - Only Watchlist Button, Title in Glassmorphic Pill, Release Date */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/50 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300 p-4 flex flex-col justify-end z-40">
          
          <div className="flex items-center justify-between gap-3">
            {/* Watchlist Button */}
            <button
              onClick={(e) => { e.stopPropagation(); onToggleWatchlist(item); }}
              className={`flex-shrink-0 w-10 h-10 rounded-full flex items-center justify-center border transition-all duration-300 hover:scale-110 active:scale-95 ${
                isInWatchlist
                  ? 'bg-[#E50914] border-[#E50914] text-white shadow-[0_0_20px_rgba(229,9,20,0.5)]'
                  : 'bg-white/10 backdrop-blur-md border-white/20 text-white hover:bg-white/20 hover:border-white/40'
              }`}
              title={isInWatchlist ? 'Remove from Watchlist' : 'Add to Watchlist'}
            >
              {isInWatchlist ? <Check className="w-5 h-5 stroke-[3px]" /> : <CustomBookmarkIcon className="w-5 h-5" />}
            </button>

            {/* Title in Glassmorphic Pill + Release Date */}
            <div className="flex-1 min-w-0 flex items-center gap-2">
              <div className="glass px-3 py-1.5 rounded-full border border-white/10 backdrop-blur-xl bg-white/5">
                <h4 className="text-sm font-bold text-white truncate font-['Outfit'] select-text whitespace-nowrap max-w-[180px]">
                  {item.title}
                </h4>
              </div>
              {item.year && (
                <span className="flex-shrink-0 px-2.5 py-1.5 text-xs font-semibold text-slate-300 bg-white/5 backdrop-blur-sm rounded-full border border-white/10 whitespace-nowrap">
                  {item.year}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
