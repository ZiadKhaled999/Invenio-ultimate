import React, { useState, useEffect, useRef } from 'react';
import { Play, Check, MoreHorizontal, ChevronLeft, ChevronRight } from 'lucide-react';
import { MediaItem } from '../shared/types.js';

const CustomBookmarkIcon: React.FC<{ className?: string }> = ({ className = "w-5 h-5" }) => (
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

/** Generate a premium title-logo image when TMDB has no official logo. */
function makeTitleLogo(title: string): string {
  const safe = title
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
  const fontSize = Math.max(34, Math.min(82, Math.floor(1300 / Math.max(safe.length, 1))));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="260" viewBox="0 0 900 260">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#ffffff"/>
        <stop offset="55%" stop-color="#f4f4f6"/>
        <stop offset="100%" stop-color="#b9b9c2"/>
      </linearGradient>
    </defs>
    <text x="450" y="150" text-anchor="middle" font-family="Outfit, Arial, sans-serif" font-size="${fontSize}" font-weight="900" letter-spacing="2" fill="url(#g)" stroke="#050505" stroke-width="7" paint-order="stroke fill">${safe}</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

interface NetflixBillboardProps {
  items: MediaItem[];
  onPlay: (item: MediaItem) => void;
  onOpenDetails: (item: MediaItem) => void;
  onToggleWatchlist: (item: MediaItem) => void;
  isInWatchlist: (id: string) => boolean;
}

export const NetflixBillboard: React.FC<NetflixBillboardProps> = ({
  items,
  onPlay,
  onOpenDetails,
  onToggleWatchlist,
  isInWatchlist,
}) => {
  const SEGMENT_COUNT = 8;
  const [current, setCurrent] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [progress, setProgress] = useState(0);

  // Extract 8 trending items from API for the slideshow (4 movies + 4 TV shows)
  const trendingSlides = items.slice(0, SEGMENT_COUNT);
  const slidesKey = trendingSlides.map((s) => s.id).join(',');

  // Reset index when slide IDs change (e.g. after region or profile change)
  useEffect(() => {
    setCurrent(0);
    setProgress(0);
  }, [slidesKey]);

  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const touchStartX = useRef<number | null>(null);

  const currentSlide = trendingSlides[current] || trendingSlides[0] || null;

  const goToPrev = () => {
    if (trendingSlides.length <= 1) return;
    setCurrent((prev) => (prev - 1 + trendingSlides.length) % trendingSlides.length);
    setProgress(0);
  };

  const goToNext = () => {
    if (trendingSlides.length <= 1) return;
    setCurrent((prev) => (prev + 1) % trendingSlides.length);
    setProgress(0);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null) return;
    const touchEndX = e.changedTouches[0].clientX;
    const diffX = touchStartX.current - touchEndX;

    // Minimum swipe trigger distance of 50px
    if (Math.abs(diffX) > 50) {
      if (diffX > 0) {
        // Swiped left -> Next Slide
        setCurrent((prev) => (prev + 1) % trendingSlides.length);
        setProgress(0);
      } else {
        // Swiped right -> Previous Slide
        setCurrent((prev) => (prev - 1 + trendingSlides.length) % trendingSlides.length);
        setProgress(0);
      }
    }
    touchStartX.current = null;
  };

  // Segmented progress bar auto-rotation (5s per slide)
  useEffect(() => {
    if (!isPlaying || trendingSlides.length <= 1) return;

    const interval = setInterval(() => {
      setProgress((prev) => {
        const next = prev + (100 * 50) / 5000;
        if (next >= 100) {
          setCurrent((i) => (i + 1) % trendingSlides.length);
          return 0;
        }
        return next;
      });
    }, 50);

    return () => clearInterval(interval);
  }, [isPlaying, trendingSlides.length]);

  // Fetch logo for currently active slide automatically
  useEffect(() => {
    if (!currentSlide) return;
    setLogoUrl(makeTitleLogo(currentSlide.title));

    // Collections resolve to a film on open — no per-slide logo to fetch.
    if (currentSlide.id.includes('collection')) return;

    fetch(`/api/details/${currentSlide.provider}/${currentSlide.id}`)
      .then((res) => res.json())
      .then((data: any) => {
        // Always show an image: use TMDB's official logo when available,
        // otherwise keep the generated title-logo image.
        if (data && data.logo) {
          setLogoUrl(data.logo);
        }
      })
      .catch((e) => console.warn('Hero slide logo loading exception:', e));
  }, [currentSlide]);

  if (!currentSlide) return null;

  const genresString = (currentSlide.genre || []).slice(0, 3).join(' | ');
  const isSlideInWatchlist = isInWatchlist(currentSlide.id);

  return (
    <div 
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      className="relative w-full h-[65vh] sm:h-[80vh] lg:h-[88vh] bg-[#000000] overflow-hidden select-none" 
      data-testid="netflix-billboard"
    >
      
      {/* Background Slideshow Images with dynamic fade transitions */}
      <div className="absolute inset-0 transition-all duration-700 ease-in-out">
        <img
          key={currentSlide.id}
          src={currentSlide.banner || currentSlide.poster}
          alt={currentSlide.title}
          className="w-full h-full object-cover object-center filter brightness-[0.8] saturate-[1.15] animate-fadeIn"
          referrerPolicy="no-referrer"
        />
        {/* Cinematic Vignette overlays and bottom gradients for perfect readability */}
        <div className="absolute inset-0 bg-gradient-to-t from-[#000000] via-[#000000]/35 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-[#000000] to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-b from-[#000000]/30 via-transparent to-transparent" />
      </div>

      {/* Desktop Left / Right Chevron Navigation Buttons */}
      {trendingSlides.length > 1 && (
        <>
          <button
            type="button"
            onClick={goToPrev}
            aria-label="Previous slide"
            className="hidden sm:flex absolute left-4 md:left-6 top-1/2 -translate-y-1/2 z-30 w-11 h-11 md:w-12 md:h-12 rounded-full bg-black/35 hover:bg-white/15 backdrop-blur-xl border border-white/15 hover:border-white/30 text-white items-center justify-center shadow-[0_8px_30px_rgba(0,0,0,0.45)] transition-all duration-200 hover:scale-110 active:scale-95 cursor-pointer"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>
          <button
            type="button"
            onClick={goToNext}
            aria-label="Next slide"
            className="hidden sm:flex absolute right-4 md:right-6 top-1/2 -translate-y-1/2 z-30 w-11 h-11 md:w-12 md:h-12 rounded-full bg-black/35 hover:bg-white/15 backdrop-blur-xl border border-white/15 hover:border-white/30 text-white items-center justify-center shadow-[0_8px_30px_rgba(0,0,0,0.45)] transition-all duration-200 hover:scale-110 active:scale-95 cursor-pointer"
          >
            <ChevronRight className="w-6 h-6" />
          </button>
        </>
      )}

      {/* Centered Billboard details styled exactly like the high-end mobile UI screenshot */}
      <div className="absolute inset-x-0 bottom-8 sm:bottom-16 z-20 flex flex-col items-center justify-end text-center px-4 max-w-2xl mx-auto gap-4 sm:gap-5">
        
        {/* Brand Title Logo or Fallback Text */}
        <div className="h-16 sm:h-28 flex items-center justify-center w-full">
          {logoUrl ? (
            <img
              key={`logo-${currentSlide.id}`}
              src={logoUrl}
              alt={currentSlide.title}
              className="max-h-16 sm:max-h-24 max-w-[85vw] sm:max-w-[450px] object-contain filter drop-shadow-[0_4px_16px_rgba(0,0,0,0.9)] animate-fadeIn"
              referrerPolicy="no-referrer"
            />
          ) : (
            <h1 className="text-2xl sm:text-4xl lg:text-5xl font-black tracking-tighter text-white font-['Outfit'] drop-shadow-[0_4px_12px_rgba(0,0,0,0.9)] leading-tight select-text">
              {currentSlide.title}
            </h1>
          )}
        </div>

        {/* Dynamic Metadata Row from Screenshot (e.g. Year · Seasons / Type · Genres) */}
        <div className="text-[11px] sm:text-[13px] font-black text-slate-200/90 tracking-wide flex items-center flex-wrap justify-center gap-2 drop-shadow-md select-text">
          <span>{currentSlide.year || 2025}</span>
          <span>·</span>
          <span>{currentSlide.type === 'series' ? 'Season 1' : 'Movie'}</span>
          {genresString && (
            <>
              <span>·</span>
              <span className="text-slate-300 font-bold">{genresString}</span>
            </>
          )}
        </div>

        {/* Bottom Actions Row (Watchlist, Play, Details) */}
        <div className="flex items-center gap-4.5 sm:gap-6 pt-1 sm:pt-2 w-full justify-center">
          
          {/* Add to Watchlist (Left circle button) */}
          <button
            onClick={() => onToggleWatchlist(currentSlide)}
            className={`w-12 h-12 sm:w-14 sm:h-14 rounded-full border flex items-center justify-center backdrop-blur-md active:scale-90 transition-all duration-300 shadow-lg ${
              isSlideInWatchlist
                ? 'bg-[#E50914] border-[#E50914] text-white'
                : 'bg-black/35 border-white/10 text-white hover:bg-black/50 hover:border-white/20'
            }`}
            title={isSlideInWatchlist ? 'Remove from Watchlist' : 'Add to Watchlist'}
          >
            {isSlideInWatchlist ? <Check className="w-5.5 h-5.5" /> : <CustomBookmarkIcon className="w-5.5 h-5.5" />}
          </button>

          {/* Watch / Play (Center pill button) */}
          <button
            onClick={() => onPlay(currentSlide)}
            className="px-7 sm:px-10 py-3.5 sm:py-4 bg-white text-black font-black rounded-full flex items-center gap-2.5 text-xs sm:text-sm hover:bg-slate-200 active:scale-95 transition-all duration-300 shadow-xl shadow-black/30"
          >
            <Play className="w-4 h-4 fill-black" />
            <span>{currentSlide.type === 'series' ? 'Watch episode 1' : 'Play movie'}</span>
          </button>

          {/* Details / Info (Right circle button) */}
          <button
            onClick={() => onOpenDetails(currentSlide)}
            className="w-12 h-12 sm:w-14 sm:h-14 rounded-full border border-white/10 bg-black/35 hover:bg-black/50 hover:border-white/20 text-white flex items-center justify-center backdrop-blur-md active:scale-90 transition-all duration-300 shadow-lg"
            title="More Details"
          >
            <MoreHorizontal className="w-5.5 h-5.5" />
          </button>

        </div>

        {/* Story-style segmented progress bar */}
        {trendingSlides.length > 1 && (
          <div className="flex items-center justify-center gap-3 pt-4 select-none w-full max-w-xl mx-auto px-4">
            {/* Play / Pause button */}
            <button
              type="button"
              onClick={() => setIsPlaying((p) => !p)}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className="shrink-0 w-8 h-8 flex items-center justify-center text-white"
            >
              {isPlaying ? (
                <span className="flex items-center justify-center gap-0.5">
                  <span className="w-1 h-4 bg-white rounded-sm" />
                  <span className="w-1 h-4 bg-white rounded-sm" />
                </span>
              ) : (
                <Play className="w-4 h-4 fill-white text-white" />
              )}
            </button>
            {trendingSlides.map((_, idx) => {
              const isCompleted = idx < current;
              const isActive = idx === current;
              const fillWidth = isCompleted ? 100 : isActive ? progress : 0;
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    setCurrent(idx);
                    setProgress(0);
                  }}
                  aria-label={`Go to slide ${idx + 1}`}
                  className="relative h-1 flex-1 rounded-full overflow-hidden bg-white/30"
                  style={{ borderRadius: '999px' }}
                >
                  <span
                    className="absolute inset-y-0 left-0 bg-white rounded-full"
                    style={{ width: `${fillWidth}%`, borderRadius: '999px' }}
                  />
                </button>
              );
            })}
          </div>
        )}

      </div>

    </div>
  );
};
