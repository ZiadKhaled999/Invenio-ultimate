import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronRight, Play, Check, MoreHorizontal, X } from 'lucide-react';
import { ScrollNavButtons, useScrollRow } from '../../components/ui/ScrollNavButtons.js';
import { useTranslation } from '../i18n/index.js';
import { MediaItem, Episode } from '../types.js';

const OpenDetailsIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="currentColor"
    className={className}
    aria-hidden="true"
  >
    <rect x="3" y="4" width="18" height="16" rx="4" opacity=".35" />
    <path d="M10.2 8.8c0-.6.7-1 1.2-.7l5.4 3.2c.5.3.5 1.1 0 1.4l-5.4 3.2c-.5.3-1.2-.1-1.2-.7V8.8z" />
    <path
      d="M7 8.5a1 1 0 0 1 1 1v5a1 1 0 1 1-2 0v-5a1 1 0 0 1 1-1z"
      opacity=".75"
    />
  </svg>
);

const RemoveTrashIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="currentColor"
    className={className}
    aria-hidden="true"
  >
    <path
      d="M6.5 7.5h11l-.8 11.1A2.4 2.4 0 0 1 14.3 21H9.7a2.4 2.4 0 0 1-2.4-2.4L6.5 7.5z"
      opacity=".35"
    />
    <path
      fill="#E50914"
      d="M9.5 3h5a1 1 0 0 1 1 1v1h3.25a.75.75 0 0 1 0 1.5H5.25a.75.75 0 0 1 0-1.5H8.5V4a1 1 0 0 1 1-1zm.5 6.75a.75.75 0 0 1 .75.75v6.5a.75.75 0 0 1-1.5 0v-6.5a.75.75 0 0 1 .75-.75zm4 0a.75.75 0 0 1 .75.75v6.5a.75.75 0 0 1-1.5 0v-6.5a.75.75 0 0 1 .75-.75z"
    />
  </svg>
);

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

interface MultiStyleRowProps {
  title: string;
  type: 'poster' | 'landscape' | 'continue' | 'collections' | 'top10' | 'upcoming';
  items: MediaItem[];
  onPlay: (item: MediaItem, episode?: Episode) => void;
  onOpenDetails: (item: MediaItem) => void;
  onToggleWatchlist: (item: MediaItem) => void;
  isInWatchlist: (id: string) => boolean;
  onRemoveContinueWatching?: (item: MediaItem) => void;
  onTitleClick?: () => void;
}

// Module-level logo cache + in-flight dedup shared across all RowCards.
const logoCache = new Map<string, string | null>();
const logoInflight = new Map<string, Promise<string | null>>();

function fetchRowLogoCached(provider: string, id: string): Promise<string | null> {
  const key = `${provider}:${id}`;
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

export const MultiStyleRow: React.FC<MultiStyleRowProps> = ({
  title,
  type,
  items,
  onPlay,
  onOpenDetails,
  onToggleWatchlist,
  isInWatchlist,
  onRemoveContinueWatching,
  onTitleClick,
}) => {
  const { ref: rowRef, canLeft, canRight, scrollLeft, scrollRight } = useScrollRow<HTMLDivElement>(items?.length ?? 0);

  if (!items || items.length === 0) return null;

  return (
    <div className="relative flex flex-col gap-2.5 my-6 px-1 sm:px-4 group/row w-full select-none">
      
      {/* Row Section Header */}
      <h3 
        onClick={() => onTitleClick && onTitleClick()}
        className="text-lg sm:text-xl font-bold text-white font-['Outfit'] tracking-tight flex items-center gap-1.5 cursor-pointer hover:text-red-400 transition-colors w-max"
      >
        <span>{title}</span>
        <ChevronRight className="w-4 h-4 text-slate-400 group-hover/row:text-white transition-transform group-hover/row:translate-x-0.5" />
      </h3>

      {/* Row Wrapper with Arrow Hover Triggers */}
      <div className="relative w-full">
        
        <ScrollNavButtons
          onLeft={scrollLeft}
          onRight={scrollRight}
          canLeft={canLeft}
          canRight={canRight}
          label={title}
          position="inset"
        />

        {/* Scrollable Items list */}
        <div
          ref={rowRef}
          className="flex items-start gap-3 sm:gap-4 overflow-x-auto scrollbar-none py-2 px-1 scroll-smooth w-full"
        >
          {items.map((item, idx) => (
            <RowCard
              key={`${item.id}-${idx}`}
              item={item}
              idx={idx}
              type={type}
              onPlay={onPlay}
              onOpenDetails={onOpenDetails}
              onToggleWatchlist={onToggleWatchlist}
              isInWatchlist={isInWatchlist}
              onRemoveContinueWatching={onRemoveContinueWatching}
            />
          ))}
        </div>


      </div>

    </div>
  );
};

/* ---------------- RowCard Component to enable local details fetching for Logo ---------------- */

interface RowCardProps {
  item: MediaItem;
  idx: number;
  type: string;
  onPlay: (item: MediaItem, episode?: Episode) => void;
  onOpenDetails: (item: MediaItem) => void;
  onToggleWatchlist: (item: MediaItem) => void;
  isInWatchlist: (id: string) => boolean;
  onRemoveContinueWatching?: (item: MediaItem) => void;
}

const RowCard: React.FC<RowCardProps> = ({
  item,
  idx,
  type,
  onPlay,
  onOpenDetails,
  onToggleWatchlist,
  isInWatchlist,
  onRemoveContinueWatching,
}) => {
  const { t } = useTranslation();
  const [logoUrl, setLogoUrl] = useState<string | null>(item.logo || null);
  const [loadingLogo, setLoadingLogo] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuAnchor, setMenuAnchor] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);

  const openMenuFromButton = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    const r = e.currentTarget.getBoundingClientRect();
    const x = r.right >= 272 ? r.right - 264 : r.left;
    setMenuAnchor({ x, y: r.bottom + 8 });
    setMenuOpen((prev) => !prev);
  };

  useEffect(() => {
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

    fetchRowLogoCached(item.provider, item.id)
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

  const isSaved = isInWatchlist(item.id);
  const isLandscape = type === 'landscape' || type === 'continue' || type === 'collections' || type === 'top10' || type === 'upcoming';

  const currentTime = Number((item as any).currentTime ?? 0);
  const duration = Number((item as any).duration ?? 0);
  const progressPercent = duration > 0
    ? Math.min(100, Math.max(0, Math.round((currentTime / duration) * 100)))
    : 0;
  const remainingSeconds = Math.max(0, Math.floor(duration - currentTime));
  const remainingHours = Math.floor(remainingSeconds / 3600);
  const remainingMinutes = Math.ceil((remainingSeconds % 3600) / 60);
  // Iframe embeds may not expose a runtime — show a neutral label, not "0m left".
  const remainingLabel = duration <= 0
    ? 'Resume'
    : remainingHours > 0
      ? `${remainingHours}h ${remainingMinutes}m left`
      : `${remainingMinutes}m left`;
  const seasonNumber = (item as any).seasonNumber;
  const episodeNumber = (item as any).episodeNumber;
  const episodeLabel = seasonNumber && episodeNumber
    ? `S${seasonNumber}:E${episodeNumber}`
    : item.type === 'series' ? 'Series' : 'Film';

  // Continue Watching cards resume playback directly, including the exact
  // episode that was left unfinished. Other rows still open details.
  const savedEpisode: Episode | undefined =
    type === 'continue' && episodeNumber
      ? {
          id: String((item as any).episodeId ?? `${item.id}-s${seasonNumber || 1}e${episodeNumber}`),
          number: Number(episodeNumber),
          episodeNumber: Number(episodeNumber),
          seasonNumber: Number(seasonNumber || 1),
          title: `Episode ${episodeNumber}`,
        }
      : undefined;
  const handleCardClick = () => {
    if (type === 'continue') onPlay(item, savedEpisode);
    else onOpenDetails(item);
  };

  return (
    <div
      onClick={handleCardClick}
      className={`group/card relative shrink-0 cursor-pointer transition-all duration-300 select-none ${
        isLandscape 
          ? 'w-[260px] sm:w-[320px] lg:w-[360px]' 
          : 'w-[150px] sm:w-[190px] lg:w-[220px]'
      }`}
    >
      {/* Media Container */}
      <div 
        className={`relative w-full overflow-hidden bg-[#121212] rounded-lg shadow-[0_4px_12px_rgba(0,0,0,0.5)] border border-white/5 transition-all duration-300 group-hover/card:scale-[1.04] group-hover/card:shadow-[0_16px_32px_rgba(0,0,0,0.9)] ${
          isLandscape ? 'aspect-[16/9]' : 'aspect-[2/3]'
        }`}
      >
        {/* Upcoming Release Date Badge - Top Right */}
        {type === 'upcoming' && item.releaseDate && (
          <div className="absolute top-2 right-2 z-30 select-none scale-90 sm:scale-100 origin-top-right">
             <div className="bg-[#E50914] text-white px-2 py-1 rounded font-black text-[10px] sm:text-xs shadow-lg shadow-black/40 flex flex-col items-center leading-none">
                <span className="uppercase text-[8px] opacity-80 mb-0.5">Release</span>
                <span>{new Date(item.releaseDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span>
             </div>
          </div>
        )}

        {/* Backdrop / Poster Image */}
        <img
          src={isLandscape ? (item.banner || item.poster) : item.poster}
          alt={item.title}
          className="w-full h-full object-cover object-center filter brightness-[0.95] group-hover/card:brightness-[0.6] transition-all duration-500"
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={(e) => {
            const target = e.currentTarget;
            target.src = "https://images.unsplash.com/photo-1594909122845-11baa439b7bf?w=600&auto=format&fit=crop&q=80";
          }}
        />

        {/* Logo Overlay - Movie/Series name logo on thumbnail */}
        {logoUrl && (
          <img
            src={logoUrl}
            alt={`${item.title} logo`}
            className="absolute bottom-3.5 left-3.5 max-w-[65%] max-h-[35%] object-contain filter drop-shadow-[0_4px_12px_rgba(0,0,0,0.95)] z-20 pointer-events-none transition-all duration-300 group-hover/card:scale-105"
            loading="lazy"
            referrerPolicy="no-referrer"
          />
        )}

        {/* Top 10 Giant Overlaid Rank Number */}
        {type === 'top10' && (
          <div className="absolute top-1 left-2 select-none z-10">
            <span className="text-4xl sm:text-5xl lg:text-6xl font-black text-white/95 font-sans drop-shadow-[0_2px_12px_rgba(0,0,0,0.95)]">
              {idx + 1}
            </span>
          </div>
        )}

        {/* Continuing Progress Bar Indicator */}
        {type === 'continue' && (
          <div className="absolute bottom-0 left-0 right-0 h-1.5 bg-white/20 z-10">
            <div className="bg-[#E50914] h-full transition-all" style={{ width: `${progressPercent}%` }} />
          </div>
        )}

        {/* Refined Hover Action Panel - Only Watchlist Button, Title in Glassmorphic Pill, Release Date */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/50 to-transparent opacity-0 group-hover/card:opacity-100 transition-opacity duration-300 p-4 flex flex-col justify-end z-20">
          
          {/* Bottom controls - simplified */}
          <div className="flex flex-col gap-2">
            {/* Watchlist button + Title in glassmorphic pill + Release date */}
            <div className="flex items-center justify-between gap-3">
              {/* Watchlist Button */}
              <button
                onClick={(e) => { e.stopPropagation(); onToggleWatchlist(item); }}
                className={`flex-shrink-0 w-10 h-10 rounded-full flex items-center justify-center border transition-all duration-300 hover:scale-110 active:scale-95 ${
                  isSaved
                    ? 'bg-[#E50914] border-[#E50914] text-white shadow-[0_0_20px_rgba(229,9,20,0.5)]'
                    : 'bg-white/10 backdrop-blur-md border-white/20 text-white hover:bg-white/20 hover:border-white/40'
                }`}
                title={isSaved ? 'Remove from Watchlist' : 'Add to Watchlist'}
              >
                {isSaved ? <Check className="w-5 h-5 stroke-[3px]" /> : <CustomBookmarkIcon className="w-5 h-5" />}
              </button>

              {/* Title in Glassmorphic Pill + Release Date */}
              <div className="flex-1 min-w-0 flex items-center gap-2">
                <div className="glass px-3 py-1.5 rounded-full border border-white/10 backdrop-blur-xl bg-white/5">
                  <h4 className="text-sm sm:text-base font-bold text-white truncate font-['Outfit'] select-text whitespace-nowrap max-w-[200px]">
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

      {/* Three-dot menu on every Continue Watching card (mirrors Details HeroMediaActionSheet) */}
      {type === 'continue' && (
        <div className="absolute top-2 right-2 z-40" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            aria-label={t('details.more_options')}
            title={t('details.more_options')}
            onClick={openMenuFromButton}
            className="w-8 h-8 rounded-full flex items-center justify-center bg-black/60 hover:bg-black/85 backdrop-blur-md text-white border border-white/20 hover:border-white/40 shadow-lg cursor-pointer transition-all active:scale-90"
          >
            <MoreHorizontal className="w-4 h-4" />
          </button>
          {menuOpen &&
            createPortal(
              <div
                className="fixed inset-0 z-[9999] bg-black/80 backdrop-blur-md sm:bg-transparent sm:backdrop-blur-none flex items-end sm:block justify-center p-0 sm:p-0 animate-fadeIn"
                onClick={() => setMenuOpen(false)}
              >
                <div
                  className="relative w-full max-w-md bg-[#181514]/95 sm:bg-[#181514]/95 backdrop-blur-3xl border-t sm:border border-white/15 rounded-t-[32px] sm:rounded-2xl p-5 pb-8 sm:p-2.5 sm:pb-2.5 sm:gap-1 sm:max-w-[264px] shadow-[0_20px_60px_rgba(0,0,0,0.95)] flex flex-col gap-2 select-none animate-slideUp sm:animate-scaleUp overflow-hidden max-h-[90vh] sm:max-h-[70vh] sm:overflow-y-auto origin-top-right"
                  style={
                    typeof window !== 'undefined' && window.innerWidth >= 640 && menuAnchor
                      ? {
                          position: 'fixed',
                          left: Math.max(8, Math.min(menuAnchor.x, window.innerWidth - 276)),
                          top: Math.max(8, Math.min(menuAnchor.y, window.innerHeight - 260)),
                          width: 264,
                        }
                      : undefined
                  }
                  onClick={(e) => e.stopPropagation()}
                >
                  {/* Mobile drag handle */}
                  <div className="w-10 h-1 bg-white/25 rounded-full mx-auto mb-2 sm:hidden" />

                  {/* Ambient subtle warm glow */}
                  <div className="absolute -top-24 -left-24 w-60 h-60 bg-[#E50914]/15 rounded-full blur-3xl pointer-events-none" />

                  {/* Header with thumbnail, title & subtitle */}
                  <div className="flex items-center gap-3.5 sm:gap-2 pb-3 sm:pb-2 border-b border-white/10 relative z-10">
                    <div className="w-14 h-20 sm:w-10 sm:h-14 rounded-xl sm:rounded-lg overflow-hidden bg-zinc-900 border border-white/15 shrink-0 shadow-lg relative">
                      {item.poster || item.banner ? (
                        <img
                          src={item.poster || item.banner}
                          alt={item.title}
                          className="w-full h-full object-cover"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center bg-zinc-800 text-zinc-500 text-[10px] font-bold">
                          No img
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="text-lg sm:text-sm font-bold font-['Outfit'] text-white tracking-tight leading-snug line-clamp-2">
                        {item.title}
                      </h3>
                      <p className="text-xs sm:text-[11px] text-zinc-400 font-medium mt-1 sm:mt-0.5 truncate">
                        {episodeLabel} · {remainingLabel}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setMenuOpen(false)}
                      className="w-8 h-8 sm:w-7 sm:h-7 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white flex items-center justify-center transition-all cursor-pointer shrink-0"
                      title={t('common.close')}
                    >
                      <X className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                    </button>
                  </div>

                  {/* Glassmorphic Action Buttons: Open & Remove */}
                  <div className="flex flex-col gap-1.5 py-1 relative z-10">
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenDetails(item);
                      }}
                      className="w-full py-3.5 px-3.5 sm:py-2.5 sm:px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] active:bg-white/[0.16] border border-white/12 hover:border-white/25 backdrop-blur-xl flex items-center gap-3.5 sm:gap-2.5 text-sm sm:text-[13px] font-semibold text-white transition-all cursor-pointer text-left shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                    >
                      <OpenDetailsIcon className="w-5 h-5 sm:w-4 sm:h-4 text-white/95 shrink-0" />
                      <span>{t('actions.open')}</span>
                    </button>

                    {onRemoveContinueWatching && (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          onRemoveContinueWatching(item);
                        }}
                        className="w-full py-3.5 px-3.5 sm:py-2.5 sm:px-3 rounded-xl bg-white/[0.06] hover:bg-[#E50914]/15 active:bg-[#E50914]/25 border border-white/12 hover:border-[#E50914]/35 backdrop-blur-xl flex items-center gap-3.5 sm:gap-2.5 text-sm sm:text-[13px] font-semibold text-white transition-all cursor-pointer text-left shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                      >
                        <RemoveTrashIcon className="w-5 h-5 sm:w-4 sm:h-4 text-white/95 shrink-0" />
                        <span>{t('actions.remove')}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>,
              document.body
            )}
        </div>
      )}

      {/* Continue Watching under-card caption text */}
      {type === 'continue' && (
        <div className="flex flex-col gap-0.5 mt-2 px-1 select-text">
          <h4 className="text-xs sm:text-sm font-black text-white leading-tight font-['Outfit'] truncate">
            {item.title}
          </h4>
          <span className="text-[10px] sm:text-xs font-bold text-zinc-500 uppercase tracking-widest font-mono">
            {episodeLabel} · {remainingLabel}
          </span>
        </div>
      )}
    </div>
  );
};
