import React, { useState, useEffect, useRef, useMemo, useCallback, useId } from 'react';
import { createPortal } from 'react-dom';
import {
  X, Play, Tv, ChevronDown, ChevronLeft, ChevronRight, Volume2, VolumeX,
  ThumbsUp, ThumbsDown, Heart, MoreHorizontal, Star, Film,
  Plus, ArrowLeft, RefreshCw, ListPlus, Eye, EyeOff, Share2, Link2, Ban,
  FolderPlus, FolderOpen, Trash2, Edit2, Info
} from 'lucide-react';
import type { MediaDetails, MediaItem, Episode, VideoItem, MaturityAudience, MediaList, MovieCollection } from '../types.js';
import { filterForAudience } from '../lib/maturity.js';
import { findCollectionForMedia } from '../lib/collections.js';
import { fetchCollectionDetails } from '../lib/api.js';
import { LoaderOne } from '../../components/ui/loader.js';
import { useTranslation } from '../i18n/index.js';

const Check: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    width="48px"
    height="48px"
    fill="currentColor"
    className={className}
  >
    <path
      d="M5.3,10.8c-1-1-2.6-1-3.5,0s-1,2.6,0,3.5l4.6,4.6c1.4,1.4,3.8,1.4,5.2,0l0.9-0.9L5.3,10.8z"
      opacity=".35"
    />
    <path d="M22.3,4.7c-1-1-2.6-1-3.5,0L9,14.5l3.5,3.5l9.7-9.7C23.2,7.3,23.2,5.7,22.3,4.7z" />
  </svg>
);

const CheckCheck: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => {
  const rawId = useId();
  const maskId = 'chk-' + rawId.replace(/[^a-zA-Z0-9_-]/g, '');

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="-2.5 0 30 24"
      width="48px"
      height="48px"
      fill="currentColor"
      className={className}
    >
      <defs>
        <mask id={maskId}>
          {/* Reveal full first checkmark */}
          <rect x="-10" y="-10" width="60" height="60" fill="white" />
          {/* Mask out the second checkmark area with a teeny tiny space around it */}
          <g
            transform="translate(4.5, 0)"
            stroke="black"
            strokeWidth="2.5"
            strokeLinejoin="round"
            strokeLinecap="round"
            fill="black"
          >
            <path d="M5.3,10.8c-1-1-2.6-1-3.5,0s-1,2.6,0,3.5l4.6,4.6c1.4,1.4,3.8,1.4,5.2,0l0.9-0.9L5.3,10.8z" />
            <path d="M22.3,4.7c-1-1-2.6-1-3.5,0L9,14.5l3.5,3.5l9.7-9.7C23.2,7.3,23.2,5.7,22.3,4.7z" />
          </g>
        </mask>
      </defs>
      {/* First checkmark masked so it leaves a tiny space and doesn't bleed behind the second */}
      <g transform="translate(-2.5, 0)" mask={`url(#${maskId})`}>
        <path
          d="M5.3,10.8c-1-1-2.6-1-3.5,0s-1,2.6,0,3.5l4.6,4.6c1.4,1.4,3.8,1.4,5.2,0l0.9-0.9L5.3,10.8z"
          opacity=".35"
        />
        <path d="M22.3,4.7c-1-1-2.6-1-3.5,0L9,14.5l3.5,3.5l9.7-9.7C23.2,7.3,23.2,5.7,22.3,4.7z" />
      </g>
      {/* Second checkmark preserving the exact two-tone colors */}
      <g transform="translate(4.5, 0)">
        <path
          d="M5.3,10.8c-1-1-2.6-1-3.5,0s-1,2.6,0,3.5l4.6,4.6c1.4,1.4,3.8,1.4,5.2,0l0.9-0.9L5.3,10.8z"
          opacity=".35"
        />
        <path d="M22.3,4.7c-1-1-2.6-1-3.5,0L9,14.5l3.5,3.5l9.7-9.7C23.2,7.3,23.2,5.7,22.3,4.7z" />
      </g>
    </svg>
  );
};

const FolderIcon: React.FC<{ className?: string }> = ({ className = 'w-12 h-12' }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 100 100"
    fill="currentColor"
    className={className}
  >
    <path d="M 22 10 L 40 10 C 45 10 47.5 13.5 50.5 18.5 L 52.5 22 L 78 22 C 84.6 22 90 27.4 90 34 L 90 70 C 90 76.6 84.6 82 78 82 L 22 82 C 15.4 82 10 76.6 10 70 L 10 22 C 10 15.4 15.4 10 22 10 Z" />
  </svg>
);

interface HeroMediaActionSheetProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle: string;
  poster?: string;
  mediaType: 'series' | 'collection' | 'movie';
  isWatched: boolean;
  onToggleWatched: () => void;
  onOpenAddToList: () => void;
  onPlay: () => void;
  playLabel?: string;
  rating: 'like' | 'love' | 'not' | null;
  onRate: (rate: 'like' | 'love' | 'not' | null) => void;
  onShare: () => void;
  /** Desktop anchor position (viewport coords, just below the 3-dots button). Null = centered fallback. */
  anchor?: { x: number; y: number } | null;
}

/**
 * Responsive Hero Options Menu
 * Mobile: Bottom sheet drawer sliding up from bottom
 * Desktop: Clean, small power menu popover card
 */
const HeroMediaActionSheet: React.FC<HeroMediaActionSheetProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  poster,
  mediaType,
  isWatched,
  onToggleWatched,
  onOpenAddToList,
  onPlay,
  playLabel,
  rating,
  onRate,
  onShare,
  anchor = null
}) => {
  const { t } = useTranslation();
  if (!isOpen) return null;

  const watchButtonLabel = isWatched
    ? (mediaType === 'series' ? t('actions.mark_not_watched_series') : mediaType === 'collection' ? t('actions.mark_not_watched_collection') : t('actions.mark_not_watched_movie'))
    : (mediaType === 'series' ? t('actions.mark_watched_series') : mediaType === 'collection' ? t('actions.mark_watched_collection') : t('actions.mark_watched'));

  // Desktop (sm+): tiny popover anchored next to the 3-dots button.
  // Mobile: bottom sheet (unchanged). Inline style is desktop-only so the
  // mobile bottom-sheet layout is never offset.
  const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 640;
  const popoverStyle: React.CSSProperties | undefined =
    isDesktop && anchor
      ? {
          position: 'fixed',
          left: Math.max(8, Math.min(anchor.x, window.innerWidth - 276)),
          top: Math.max(8, Math.min(anchor.y, window.innerHeight - 420)),
          width: 264,
        }
      : undefined;

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] bg-black/80 backdrop-blur-md sm:bg-transparent sm:backdrop-blur-none flex items-end sm:block justify-center p-0 sm:p-0 animate-fadeIn"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-md bg-[#181514]/95 sm:bg-[#181514]/95 backdrop-blur-3xl border-t sm:border border-white/15 rounded-t-[32px] sm:rounded-2xl p-5 pb-8 sm:p-2.5 sm:pb-2.5 sm:gap-1 sm:max-w-[264px] shadow-[0_20px_60px_rgba(0,0,0,0.95)] flex flex-col gap-2 select-none animate-slideUp sm:animate-scaleUp overflow-hidden max-h-[90vh] sm:max-h-[70vh] sm:overflow-y-auto origin-top-right"
        style={popoverStyle}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile drag handle */}
        <div className="w-10 h-1 bg-white/25 rounded-full mx-auto mb-2 sm:hidden" />

        {/* Ambient subtle warm glow */}
        <div className="absolute -top-24 -left-24 w-60 h-60 bg-[#E50914]/15 rounded-full blur-3xl pointer-events-none" />

        {/* Header with thumbnail, title & subtitle */}
        <div className="flex items-center gap-3.5 sm:gap-2 pb-3 sm:pb-2 border-b border-white/10 relative z-10">
          <div className="w-14 h-20 sm:w-10 sm:h-14 rounded-xl sm:rounded-lg overflow-hidden bg-zinc-900 border border-white/15 shrink-0 shadow-lg relative">
            {poster ? (
              <img src={poster} alt={title} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
            ) : (
              <div className="w-full h-full flex items-center justify-center bg-zinc-800 text-zinc-500 text-[10px] font-bold">No img</div>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-lg sm:text-sm font-bold font-['Outfit'] text-white tracking-tight leading-snug line-clamp-2">
              {title}
            </h3>
            <p className="text-xs sm:text-[11px] text-zinc-400 font-medium mt-1 sm:mt-0.5 truncate">
              {subtitle}
            </p>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 sm:w-7 sm:h-7 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white flex items-center justify-center transition-all cursor-pointer shrink-0"
            title={t('common.close')}
          >
            <X className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
          </button>
        </div>

        {/* Primary Action List */}
        <div className="flex flex-col gap-1 py-1 relative z-10">
          {/* 1. Play Button */}
          <button
            onClick={() => { onPlay(); onClose(); }}
            className="w-full py-3.5 px-3.5 sm:py-2 sm:px-2.5 rounded-xl sm:rounded-lg hover:bg-white/5 active:bg-white/10 flex items-center gap-3.5 sm:gap-2.5 text-sm sm:text-[13px] font-semibold text-white transition-colors cursor-pointer text-left"
          >
            <Play className="w-5 h-5 sm:w-4 sm:h-4 text-white/90 fill-current shrink-0" />
            <span>{playLabel || (mediaType === 'series' ? t('actions.play_series') : mediaType === 'collection' ? t('actions.play_collection') : t('actions.play_movie'))}</span>
          </button>

          {/* 2. Mark Watched / I watched that */}
          <button
            onClick={() => { onToggleWatched(); onClose(); }}
            className="w-full py-3.5 px-3.5 sm:py-2 sm:px-2.5 rounded-xl sm:rounded-lg hover:bg-white/5 active:bg-white/10 flex items-center gap-3.5 sm:gap-2.5 text-sm sm:text-[13px] font-semibold text-white transition-colors cursor-pointer text-left"
          >
            <Check className={`w-5 h-5 sm:w-4 sm:h-4 shrink-0 ${isWatched ? 'text-emerald-400 stroke-[3]' : 'text-white/90'}`} />
            <span className="truncate">{watchButtonLabel}</span>
            {isWatched && <Check className="w-4.5 h-4.5 text-emerald-400 ml-auto stroke-[3]" />}
          </button>

          {/* 3. Add to a List... */}
          <button
            onClick={() => { onClose(); onOpenAddToList(); }}
            className="w-full py-3.5 px-3.5 sm:py-2 sm:px-2.5 rounded-xl sm:rounded-lg hover:bg-white/5 active:bg-white/10 flex items-center gap-3.5 sm:gap-2.5 text-sm sm:text-[13px] font-semibold text-white transition-colors cursor-pointer text-left"
          >
            <ListPlus className="w-5 h-5 sm:w-4 sm:h-4 text-white/90 shrink-0" />
            <span>{t('actions.add_to_list')}</span>
          </button>
        </div>

        {/* Reaction / Rating Bar (3 columns) */}
        <div className="grid grid-cols-3 gap-2.5 sm:gap-1.5 my-1 relative z-10">
          <button
            type="button"
            onClick={() => onRate(rating === 'not' ? null : 'not')}
            className={`py-3 sm:py-2 rounded-2xl sm:rounded-xl border flex items-center justify-center transition-all active:scale-95 cursor-pointer ${
              rating === 'not'
                ? 'bg-white/25 border-white/40 text-white shadow-lg shadow-black/40'
                : 'bg-white/5 hover:bg-white/10 border-white/10 text-zinc-300'
            }`}
            title={t('actions.rate_not_for_me')}
          >
            <ThumbsDown className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => onRate(rating === 'like' ? null : 'like')}
            className={`py-3 sm:py-2 rounded-2xl sm:rounded-xl border flex items-center justify-center transition-all active:scale-95 cursor-pointer ${
              rating === 'like'
                ? 'bg-white/25 border-white/40 text-white shadow-lg shadow-black/40'
                : 'bg-white/5 hover:bg-white/10 border-white/10 text-zinc-300'
            }`}
            title={t('actions.rate_like')}
          >
            <ThumbsUp className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => onRate(rating === 'love' ? null : 'love')}
            className={`py-3 sm:py-2 rounded-2xl sm:rounded-xl border flex items-center justify-center transition-all active:scale-95 cursor-pointer ${
              rating === 'love'
                ? 'bg-red-500/25 border-red-500/40 text-red-500 shadow-lg shadow-red-950/50'
                : 'bg-white/5 hover:bg-white/10 border-white/10 text-zinc-300'
            }`}
            title={t('actions.rate_love')}
          >
            <Heart className={`w-5 h-5 ${rating === 'love' ? 'fill-red-500 text-red-500' : ''}`} />
          </button>
        </div>

        {/* Share Action */}
        <div className="flex flex-col gap-0.5 pt-1 relative z-10">
          <button
            onClick={() => { onShare(); onClose(); }}
            className="w-full py-3.5 px-3.5 sm:py-2 sm:px-2.5 rounded-xl sm:rounded-lg hover:bg-white/5 active:bg-white/10 flex items-center gap-3.5 sm:gap-2.5 text-sm sm:text-[13px] font-semibold text-white transition-colors cursor-pointer text-left"
          >
            <Share2 className="w-5 h-5 text-white/90 shrink-0" />
            <span>{t('actions.share')}</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

interface ItemActionSheetProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle: string;
  poster?: string;
  isWatched: boolean;
  onPlay: () => void;
  playLabel: string;
  onToggleWatched: () => void;
  onMarkTillHereWatched: () => void;
  anchor?: { x: number; y: number } | null;
}

const ItemActionSheet: React.FC<ItemActionSheetProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  poster,
  isWatched,
  onPlay,
  playLabel,
  onToggleWatched,
  onMarkTillHereWatched,
  anchor = null
}) => {
  const { t } = useTranslation();
  if (!isOpen) return null;

  const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 640;
  const popoverStyle: React.CSSProperties | undefined =
    isDesktop && anchor
      ? {
          position: 'fixed',
          left: Math.max(8, Math.min(anchor.x, window.innerWidth - 268)),
          top: Math.max(8, Math.min(anchor.y, window.innerHeight - 320)),
          width: 256,
        }
      : undefined;

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] bg-black/80 backdrop-blur-md sm:bg-transparent sm:backdrop-blur-none flex items-end sm:block justify-center p-0 sm:p-0 animate-fadeIn"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-md bg-[#181514]/95 sm:bg-[#181514]/95 backdrop-blur-3xl border-t sm:border border-white/15 rounded-t-[32px] sm:rounded-2xl p-5 pb-8 sm:p-2 sm:pb-2 sm:gap-1 sm:max-w-[256px] shadow-[0_20px_60px_rgba(0,0,0,0.95)] flex flex-col gap-2 select-none animate-slideUp sm:animate-scaleUp overflow-hidden max-h-[90vh] sm:max-h-[60vh] sm:overflow-y-auto origin-top-right"
        style={popoverStyle}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile drag handle */}
        <div className="w-10 h-1 bg-white/25 rounded-full mx-auto mb-2 sm:hidden" />

        {/* Ambient subtle glow */}
        <div className="absolute -top-24 -left-24 w-60 h-60 bg-[#E50914]/15 rounded-full blur-3xl pointer-events-none" />

        {/* Header with thumbnail, title & subtitle */}
        <div className="flex items-center gap-3.5 pb-3 border-b border-white/10 relative z-10">
          <div className="w-16 h-12 rounded-xl overflow-hidden bg-zinc-900 border border-white/15 shrink-0 shadow-lg relative">
            {poster ? (
              <img src={poster} alt={title} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
            ) : (
              <div className="w-full h-full flex items-center justify-center bg-zinc-800 text-zinc-500 text-[10px] font-bold">No img</div>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-base sm:text-lg font-bold font-['Outfit'] text-white tracking-tight leading-snug line-clamp-1">
              {title}
            </h3>
            <p className="text-xs text-zinc-400 font-medium mt-0.5 truncate">
              {subtitle}
            </p>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white flex items-center justify-center transition-all cursor-pointer shrink-0"
            title={t('common.close')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Exactly 3 Actions for Episode / Movie Collection items */}
        <div className="flex flex-col gap-1 py-1 relative z-10">
          {/* 1. Play */}
          <button
            onClick={() => { onPlay(); onClose(); }}
            className="w-full py-3.5 px-3.5 sm:py-2 sm:px-2.5 rounded-xl sm:rounded-lg hover:bg-white/5 active:bg-white/10 flex items-center gap-3.5 sm:gap-2.5 text-sm sm:text-[13px] font-semibold text-white transition-colors cursor-pointer text-left"
          >
            <Play className="w-5 h-5 text-white/90 fill-current shrink-0" />
            <span>{playLabel}</span>
          </button>

          {/* 2. Mark as Watched / Not Watched */}
          <button
            onClick={() => { onToggleWatched(); onClose(); }}
            className="w-full py-3.5 px-3.5 sm:py-2 sm:px-2.5 rounded-xl sm:rounded-lg hover:bg-white/5 active:bg-white/10 flex items-center gap-3.5 sm:gap-2.5 text-sm sm:text-[13px] font-semibold text-white transition-colors cursor-pointer text-left"
          >
            <Check className={`w-5 h-5 shrink-0 ${isWatched ? 'text-emerald-400 stroke-[3]' : 'text-white/90'}`} />
            <span>{isWatched ? t('actions.mark_not_watched_single') : t('actions.mark_watched_single')}</span>
            {isWatched && <Check className="w-4.5 h-4.5 text-emerald-400 ml-auto stroke-[3]" />}
          </button>

          {/* 3. Mark till here as watched */}
          <button
            onClick={() => { onMarkTillHereWatched(); onClose(); }}
            className="w-full py-3.5 px-3.5 sm:py-2 sm:px-2.5 rounded-xl sm:rounded-lg hover:bg-white/5 active:bg-white/10 flex items-center gap-3.5 sm:gap-2.5 text-sm sm:text-[13px] font-semibold text-white transition-colors cursor-pointer text-left"
          >
            <CheckCheck className="w-5 h-5 text-emerald-400 stroke-[2.5] shrink-0" />
            <span>{t('actions.mark_till_here_watched')}</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

interface DetailsRouteProps {
  details: MediaDetails | null;
  loading: boolean;
  onClose: () => void;
  onPlay: (media: MediaItem, episode?: Episode) => void;
  onOpenDetails?: (media: MediaItem) => void;
  onOpenPerson?: (personId: string | number) => void;
  onToggleWatchlist: (media: MediaItem) => void;
  isInWatchlist: boolean;
  isInWatchlistFn?: (id: string) => boolean;
  onSwitchSeason?: (season: number) => void;
  /** Maturity gate of the active profile. */
  audience?: MaturityAudience;
  /** Active profile ID for list operations */
  profileId?: string | null;
  /** List management functions — lists are independent from watchlist. */
  lists?: MediaList[];
  createNewList?: (name: string) => MediaList;
  addItemToListById?: (listId: string, item: MediaItem | string) => MediaList[];
  deleteListById?: (listId: string) => MediaList[];
  renameListById?: (listId: string, name: string) => MediaList[];
}

export const DetailsRoute: React.FC<DetailsRouteProps> = ({
  details,
  loading,
  onClose,
  onPlay,
  onOpenDetails,
  onOpenPerson,
  onToggleWatchlist,
  isInWatchlist,
  isInWatchlistFn,
  onSwitchSeason,
  audience = 'mature',
  profileId,
  lists = [],
  createNewList,
  addItemToListById,
  deleteListById,
  renameListById
}) => {
  const { t } = useTranslation();
  const [shouldRender, setShouldRender] = useState(!!details || loading);
  const [activeSeason, setActiveSeason] = useState(1);
  const [isMuted, setIsMuted] = useState(true);
  const [isVideoReady, setIsVideoReady] = useState(false);
  const [trailerKey, setTrailerKey] = useState<string | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [extraVideos, setExtraVideos] = useState<VideoItem[]>([]);
  const [activeLightbox, setActiveLightbox] = useState<{ type: 'image' | 'video'; url: string; title?: string; index?: number; list?: (string | VideoItem)[] } | null>(null);
  const [isOverviewExpanded, setIsOverviewExpanded] = useState(false);

  const handleNextLightbox = useCallback((e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (!activeLightbox || !activeLightbox.list || activeLightbox.index === undefined) return;
    const nextIdx = (activeLightbox.index + 1) % activeLightbox.list.length;
    const nextItem = activeLightbox.list[nextIdx];
    const url = typeof nextItem === 'string' ? nextItem : nextItem.url;
    const title = typeof nextItem === 'string' ? `Item ${nextIdx + 1}` : nextItem.name;
    setActiveLightbox({ ...activeLightbox, url, title, index: nextIdx });
  }, [activeLightbox]);

  const handlePrevLightbox = useCallback((e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (!activeLightbox || !activeLightbox.list || activeLightbox.index === undefined) return;
    const prevIdx = (activeLightbox.index - 1 + activeLightbox.list.length) % activeLightbox.list.length;
    const nextItem = activeLightbox.list[prevIdx];
    const url = typeof nextItem === 'string' ? nextItem : nextItem.url;
    const title = typeof nextItem === 'string' ? `Item ${prevIdx + 1}` : nextItem.name;
    setActiveLightbox({ ...activeLightbox, url, title, index: prevIdx });
  }, [activeLightbox]);

  // Swipe support for lightbox
  const touchStart = useRef<number | null>(null);
  const handleTouchStart = (e: React.TouchEvent) => { touchStart.current = e.touches[0].clientX; };
  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStart.current === null) return;
    const touchEnd = e.changedTouches[0].clientX;
    const diff = touchStart.current - touchEnd;
    if (Math.abs(diff) > 50) {
      if (diff > 0) handleNextLightbox();
      else handlePrevLightbox();
    }
    touchStart.current = null;
  };

  useEffect(() => {
    if (activeLightbox) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [activeLightbox]);

  const [showRatePopover, setShowRatePopover] = useState(false);
  const [selectedRate, setSelectedRate] = useState<'like' | 'love' | 'not' | null>(null);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [showHeroMenu, setShowHeroMenu] = useState(false);
  // Desktop anchor positions so the 3-dots menus open as tiny popovers next to the button (PC only).
  const [heroMenuAnchor, setHeroMenuAnchor] = useState<{ x: number; y: number } | null>(null);
  const [episodeMenuAnchor, setEpisodeMenuAnchor] = useState<{ x: number; y: number } | null>(null);
  const [collectionMenuAnchor, setCollectionMenuAnchor] = useState<{ x: number; y: number } | null>(null);
  const openHeroMenuFromButton = (e: React.MouseEvent<HTMLButtonElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    // Align popover's right edge with the button, just below it.
    setHeroMenuAnchor({ x: r.right - 264, y: r.bottom + 8 });
    setShowHeroMenu(true);
  };
  const openEpisodeMenuFromButton = (e: React.MouseEvent<HTMLButtonElement>, epId: string, isOpen: boolean) => {
    e.stopPropagation();
    if (isOpen) {
      setActiveEpisodeMenuId(null);
      setEpisodeMenuAnchor(null);
      return;
    }
    const r = e.currentTarget.getBoundingClientRect();
    setEpisodeMenuAnchor({ x: r.right - 256, y: r.bottom + 8 });
    setActiveCollectionMenuId(null);
    setCollectionMenuAnchor(null);
    setActiveEpisodeMenuId(epId);
  };
  const openCollectionMenuFromButton = (e: React.MouseEvent<HTMLButtonElement>, partId: string, isOpen: boolean) => {
    e.stopPropagation();
    if (isOpen) {
      setActiveCollectionMenuId(null);
      setCollectionMenuAnchor(null);
      return;
    }
    const r = e.currentTarget.getBoundingClientRect();
    setCollectionMenuAnchor({ x: r.right - 256, y: r.bottom + 8 });
    setActiveEpisodeMenuId(null);
    setEpisodeMenuAnchor(null);
    setActiveCollectionMenuId(partId);
  };
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);
  const ratePopoverRef = useRef<HTMLDivElement | null>(null);

  // Add to List popup state
  const [showAddToListPopup, setShowAddToListPopup] = useState(false);
  const [showNewListPopup, setShowNewListPopup] = useState(false);
  const [newListName, setNewListName] = useState('');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const readStore = (key: string): Record<string, any> => {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  };

  // Profile-scoped storage keys. Falls back to the legacy global keys when no
  // profile is active so pre-profile data remains readable.
  const watchedTitlesKey = profileId ? `invenio_watched_titles:${profileId}` : 'invenio_watched_titles';
  const watchedEpisodesKey = profileId ? `invenio_watched_episodes:${profileId}` : 'invenio_watched_episodes';
  const notInterestedKey = profileId ? `invenio_not_interested:${profileId}` : 'invenio_not_interested';
  const ratingsKey = profileId ? `invenio_ratings:${profileId}` : 'invenio_ratings';

  const [watchedTitles, setWatchedTitles] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem(watchedTitlesKey);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });
  const [notInterestedIds, setNotInterestedIds] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem(notInterestedKey);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  const [activeEpisodeMenuId, setActiveEpisodeMenuId] = useState<string | null>(null);
  const [activeCollectionMenuId, setActiveCollectionMenuId] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const topRef = useRef<HTMLDivElement | null>(null);

  const [watchedEpisodes, setWatchedEpisodes] = useState<Record<string, boolean>>(() => {
    try {
      const saved = localStorage.getItem(watchedEpisodesKey);
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  // Reload per-profile persisted state when the active profile changes.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(watchedTitlesKey);
      setWatchedTitles(raw ? JSON.parse(raw) : {});
    } catch {
      setWatchedTitles({});
    }
    try {
      const raw = localStorage.getItem(notInterestedKey);
      setNotInterestedIds(raw ? JSON.parse(raw) : {});
    } catch {
      setNotInterestedIds({});
    }
    try {
      const saved = localStorage.getItem(watchedEpisodesKey);
      setWatchedEpisodes(saved ? JSON.parse(saved) : {});
    } catch {
      setWatchedEpisodes({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [watchedTitlesKey, watchedEpisodesKey, notInterestedKey, ratingsKey]);

  const activeDetails = details;
  const isSeries = activeDetails?.type === 'series';

  // Movie rating categories for the standard vertical bar chart
  const movieRatingCategories = useMemo(() => {
    if (!activeDetails || isSeries) return [];
    const r = activeDetails.rating || 8.0;
    const clamp = (v: number) => Math.min(9.9, Math.max(5.0, Math.round(v * 10) / 10));
    return [
      { id: 'story', label: 'Story', score: clamp(r + 0.2) },
      { id: 'directing', label: 'Directing', score: clamp(r + 0.1) },
      { id: 'acting', label: 'Acting', score: clamp(r + 0.3) },
      { id: 'visuals', label: 'Visuals', score: clamp(r - 0.1) },
      { id: 'sound', label: 'Sound', score: clamp(r) },
      { id: 'pacing', label: 'Pacing', score: clamp(r - 0.2) },
      { id: 'overall', label: 'Overall', score: clamp(r) },
    ];
  }, [activeDetails?.id, activeDetails?.rating, isSeries]);

  // Reviews row — horizontal scroll matching reference (circular edge arrows)
  const reviewsRowRef = useRef<HTMLDivElement | null>(null);
  const [showReviewsLeft, setShowReviewsLeft] = useState(false);
  const scrollReviewsRow = (direction: 'left' | 'right') => {
    if (!reviewsRowRef.current) return;
    const { scrollLeft, clientWidth } = reviewsRowRef.current;
    const amount = clientWidth * 0.8;
    reviewsRowRef.current.scrollTo({
      left: direction === 'left' ? scrollLeft - amount : scrollLeft + amount,
      behavior: 'smooth',
    });
    setTimeout(() => {
      if (reviewsRowRef.current) setShowReviewsLeft(reviewsRowRef.current.scrollLeft > 10);
    }, 300);
  };
  const checkReviewsRowScroll = () => {
    if (reviewsRowRef.current) setShowReviewsLeft(reviewsRowRef.current.scrollLeft > 10);
  };

  // More to Watch row — same scrolling behavior as home rows
  const moreRowRef = useRef<HTMLDivElement | null>(null);
  const [showMoreLeft, setShowMoreLeft] = useState(false);
  const scrollMoreRow = (direction: 'left' | 'right') => {
    if (!moreRowRef.current) return;
    const { scrollLeft, clientWidth } = moreRowRef.current;
    if (clientWidth === undefined) return;
    const amount = clientWidth * 0.75;
    moreRowRef.current.scrollTo({
      left: direction === 'left' ? scrollLeft - amount : scrollLeft + amount,
      behavior: 'smooth',
    });
    setTimeout(() => {
      if (moreRowRef.current) setShowMoreLeft(moreRowRef.current.scrollLeft > 10);
    }, 300);
  };
  const checkMoreRowScroll = () => {
    if (moreRowRef.current) setShowMoreLeft(moreRowRef.current.scrollLeft > 10);
  };
  const checkItemSaved = (id: string): boolean => {
    try {
      if (isInWatchlistFn) return isInWatchlistFn(id);
      if (activeDetails && id === activeDetails.id) return isInWatchlist;
    } catch { /* ignore */ }
    return false;
  };

  // Episodes come straight from the API — never hardcoded.
  const currentEpisodesList: Episode[] = isSeries ? (activeDetails?.episodes ?? []) : [];
  const seasonsCount = activeDetails?.seasonsCount ?? (isSeries ? 1 : 0);
  const seasonTabs = seasonsCount > 0 ? Array.from({ length: seasonsCount }, (_, i) => i + 1) : [];

  const genres = activeDetails?.genres ?? activeDetails?.genre ?? [];
  // Recommendations come straight from TMDB, so re-apply the kids gate here.
  const recommendations = filterForAudience(activeDetails?.recommendations ?? [], audience);
  const reviews = activeDetails?.reviews ?? [];
  const [liveCollection, setLiveCollection] = useState<MovieCollection | null>(null);

  useEffect(() => {
    const catalogMatch = findCollectionForMedia(activeDetails);
    if (!catalogMatch) {
      setLiveCollection(null);
      return;
    }

    setLiveCollection(catalogMatch);

    let isMounted = true;
    const colId = String(catalogMatch.collectionId || catalogMatch.id).replace('tmdb-collection-', '');
    fetchCollectionDetails(colId)
      .then((apiCol) => {
        if (isMounted && apiCol && apiCol.parts && apiCol.parts.length > 0) {
          setLiveCollection(apiCol);
        }
      })
      .catch((err) => {
        console.warn('Live TMDB collection fetch fallback:', err);
      });

    return () => {
      isMounted = false;
    };
  }, [activeDetails]);

  const matchedCollection = liveCollection || findCollectionForMedia(activeDetails);
  
  const filteredCollection = React.useMemo(() => {
    if (!matchedCollection) return null;
    if (audience !== 'kids') return matchedCollection;
    
    const filteredParts = filterForAudience(matchedCollection.parts, audience);
    if (filteredParts.length === 0) return null;
    
    return {
      ...matchedCollection,
      parts: filteredParts
    };
  }, [matchedCollection, audience]);

  const activeEpisode = useMemo(() => {
    if (!activeEpisodeMenuId || !currentEpisodesList) return null;
    return currentEpisodesList.find((e: Episode) => {
      const epId = `s${activeSeason}e${e.episodeNumber || e.number}`;
      return epId === activeEpisodeMenuId || String(e.id) === activeEpisodeMenuId;
    }) || null;
  }, [activeEpisodeMenuId, currentEpisodesList, activeSeason]);

  const activeCollectionPart = useMemo(() => {
    if (!activeCollectionMenuId || !filteredCollection?.parts) return null;
    return filteredCollection.parts.find((p: MediaItem) => p.id === activeCollectionMenuId) || null;
  }, [activeCollectionMenuId, filteredCollection]);

  // Unified extras for movies AND series — straight from the same API endpoint.
  // The ONLY type difference is seasons/episodes (series-only). Everything below
  // (cast & crew, trailers & extras, posters & photos) renders for both.
  const allVideos: VideoItem[] = activeDetails?.videos?.length
    ? activeDetails.videos
    : extraVideos;
  const fallbackVideos: VideoItem[] = allVideos.length === 0 && trailerKey
    ? [{ id: `trailer-${activeDetails?.id}`, key: trailerKey, name: 'Official Trailer', type: 'Trailer', site: 'YouTube', url: `https://www.youtube.com/watch?v=${trailerKey}`, thumbnail: `https://i.ytimg.com/vi/${trailerKey}/hqdefault.jpg` }]
    : [];
  const unifiedVideos = allVideos.length > 0 ? allVideos : fallbackVideos;

  // Compute Cast list directly from real API responses
  const castList: import('../types.js').CastMember[] = React.useMemo(() => {
    if (!activeDetails) return [];
    if (activeDetails.castMembers && activeDetails.castMembers.length > 0) {
      return activeDetails.castMembers;
    }
    if (filteredCollection?.castMembers && filteredCollection.castMembers.length > 0) {
      return filteredCollection.castMembers;
    }
    if (activeDetails.cast && activeDetails.cast.length > 0) {
      return activeDetails.cast.map((name, i) => ({
        id: name,
        name,
        character: i === 0 ? 'Lead' : i === 1 ? 'Co-Star' : 'Cast',
      }));
    }
    return [];
  }, [activeDetails, filteredCollection]);

  // Compute Crew list directly from real API responses
  const crewList: import('../types.js').CrewMember[] = React.useMemo(() => {
    if (!activeDetails) return [];
    if (activeDetails.crewMembers && activeDetails.crewMembers.length > 0) {
      return activeDetails.crewMembers;
    }
    if (filteredCollection?.crewMembers && filteredCollection.crewMembers.length > 0) {
      return filteredCollection.crewMembers;
    }
    const directorName = (activeDetails as any)?.director || (activeDetails as any)?.creator;
    if (directorName && typeof directorName === 'string') {
      return [{
        id: directorName,
        name: directorName,
        job: isSeries ? 'Creator & Showrunner' : 'Director',
        department: 'Directing',
      }];
    }
    return [];
  }, [activeDetails, filteredCollection, isSeries]);

  const likedPercentage = useMemo(() => {
    if (!activeDetails) return 98;
    const ratingVal = activeDetails.rating || 7.8;
    const titleSeed = activeDetails.title ? activeDetails.title.charCodeAt(0) % 6 : 2;
    return Math.min(100, Math.max(68, Math.round(ratingVal * 11 + titleSeed)));
  }, [activeDetails]);

  const castRowRef = useRef<HTMLDivElement | null>(null);
  const crewRowRef = useRef<HTMLDivElement | null>(null);
  const scrollCastRow = (direction: 'left' | 'right') => {
    if (!castRowRef.current) return;
    const amount = castRowRef.current.clientWidth * 0.75;
    castRowRef.current.scrollTo({
      left: direction === 'left' ? castRowRef.current.scrollLeft - amount : castRowRef.current.scrollLeft + amount,
      behavior: 'smooth',
    });
  };
  const scrollCrewRow = (direction: 'left' | 'right') => {
    if (!crewRowRef.current) return;
    const amount = crewRowRef.current.clientWidth * 0.75;
    crewRowRef.current.scrollTo({
      left: direction === 'left' ? crewRowRef.current.scrollLeft - amount : crewRowRef.current.scrollLeft + amount,
      behavior: 'smooth',
    });
  };

  const unifiedPosters: string[] = activeDetails?.posters?.length
    ? activeDetails.posters
    : [activeDetails?.poster].filter((u): u is string => !!u);
  const unifiedBackdrops: string[] = (activeDetails as MediaDetails)?.backdrops?.length
    ? (activeDetails as MediaDetails).backdrops as string[]
    : (activeDetails as MediaDetails)?.photos?.length
      ? ((activeDetails as MediaDetails).photos as string[])
      : [activeDetails?.banner, (activeDetails as any)?.backdrop].filter((u): u is string => !!u);

  // Reset season + scroll when a different title is opened
  useEffect(() => {
    if (activeDetails?.id) {
      setActiveSeason(1);
      setShowReviewsLeft(false);
      setShowRatePopover(false);
      setActiveEpisodeMenuId(null);
      setShowMoreMenu(false);
      setCopyFeedback(null);
      setIsOverviewExpanded(false);
      // Restore persisted per-title state — all real, no mocks
      try {
        const ratings = readStore(ratingsKey);
        setSelectedRate(ratings[activeDetails.id] ?? null);
      } catch {
        setSelectedRate(null);
      }
      if (topRef.current) topRef.current.scrollTop = 0;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeDetails?.id]);

  useEffect(() => {
    if (!!details || loading) {
      setShouldRender(true);
      if (topRef.current) topRef.current.scrollTop = 0;
    } else {
      setShouldRender(false);
    }
  }, [details, loading]);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (menuRef.current && !menuRef.current.contains(target)) {
        setActiveEpisodeMenuId(null);
      }
      if (moreMenuRef.current && !moreMenuRef.current.contains(target)) {
        setShowMoreMenu(false);
      }
      if (ratePopoverRef.current && !ratePopoverRef.current.contains(target)) {
        setShowRatePopover(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('touchstart', handleOutsideClick, { passive: true });
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('touchstart', handleOutsideClick);
    };
  }, []);

  // Resolve trailer + extras: same API for movies AND series.
  // Only seasons/episodes differ by type — everything else is unified.
  useEffect(() => {
    if (!activeDetails || !shouldRender) {
      setTrailerKey(null);
      setExtraVideos([]);
      setIsVideoReady(false);
      return;
    }
    const detailsVideos = (activeDetails as MediaDetails).videos ?? [];
    if (detailsVideos.length > 0) setExtraVideos(detailsVideos);
    if (activeDetails.trailerKey) {
      setTrailerKey(activeDetails.trailerKey);
      setIsVideoReady(true);
      if (detailsVideos.length === 0) setExtraVideos([]);
      // Still refresh extras from the API endpoint so movies and series get the full list.
    }
    let isCancelled = false;
    fetch(`/api/trailer/${activeDetails.provider}/${activeDetails.id}`, {
      signal: AbortSignal.timeout(10000),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: any) => {
        if (!isCancelled && data) {
          if (data.trailerKey && !activeDetails.trailerKey) {
            setTrailerKey(data.trailerKey);
            setIsVideoReady(true);
          }
          if (Array.isArray(data.videos) && data.videos.length > 0) {
            setExtraVideos(data.videos);
            if (!activeDetails.trailerKey && !trailerKey && data.trailerKey) {
              setTrailerKey(data.trailerKey);
              setIsVideoReady(true);
            }
          } else if (detailsVideos.length === 0) {
            if (!data.trailerKey && !activeDetails.trailerKey) {
              setTrailerKey(null);
              setIsVideoReady(false);
            }
          }
        }
      })
      .catch(() => {
        if (!isCancelled && detailsVideos.length === 0 && !activeDetails.trailerKey) {
          setTrailerKey(null);
          setIsVideoReady(false);
        }
      });
    return () => { isCancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeDetails?.id, activeDetails?.provider, (activeDetails as any)?.trailerKey, shouldRender]);

  if (!shouldRender) return null;

  const handleToggleWatched = (epId: string) => {
    const updated = { ...watchedEpisodes, [epId]: !watchedEpisodes[epId] };
    setWatchedEpisodes(updated);
    localStorage.setItem(watchedEpisodesKey, JSON.stringify(updated));
    setActiveEpisodeMenuId(null);
  };

  const handleToggleMovieWatched = (movieId: string) => {
    const updated = { ...watchedTitles };
    if (updated[movieId]) delete updated[movieId];
    else updated[movieId] = true;
    setWatchedTitles(updated);
    try {
      localStorage.setItem(watchedTitlesKey, JSON.stringify(updated));
    } catch { /* ignore */ }
    setActiveCollectionMenuId(null);
  };

  const handleToggleNotInterestedForId = (id: string) => {
    const updated = { ...notInterestedIds };
    if (updated[id]) delete updated[id];
    else updated[id] = true;
    setNotInterestedIds(updated);
    try {
      localStorage.setItem(notInterestedKey, JSON.stringify(updated));
    } catch { /* ignore */ }
  };

  const handleToggleSeasonWatched = (seasonNum: number, forceWatched = true) => {
    const updated = { ...watchedEpisodes };
    currentEpisodesList.forEach((ep) => {
      if (forceWatched) updated[ep.id] = true;
      else delete updated[ep.id];
    });
    setWatchedEpisodes(updated);
    localStorage.setItem(watchedEpisodesKey, JSON.stringify(updated));
    setActiveEpisodeMenuId(null);
  };

  const currentSeasonEpisodeIds = currentEpisodesList.map(ep => ep.id);
  const currentSeasonWatchedCount = currentSeasonEpisodeIds.filter(id => !!watchedEpisodes[id]).length;
  const currentSeasonTotalCount = currentSeasonEpisodeIds.length;
  const isSeasonFullyWatched = currentSeasonTotalCount > 0 && currentSeasonWatchedCount === currentSeasonTotalCount;

  // Ratings by Episode — real TMDB episode vote_average only, never mocked.
  // Episodes without a rating are skipped so no fake scores are shown.
  const episodeRatings = currentEpisodesList
    .map((ep) => ({
      ep,
      score: typeof ep.rating === 'number' && ep.rating > 0 ? ep.rating : null,
    }))
    .filter((r): r is { ep: Episode; score: number } => r.score !== null);
  const episodeRatingsAvg =
    episodeRatings.length > 0
      ? episodeRatings.reduce((sum, r) => sum + r.score, 0) / episodeRatings.length
      : null;
  const getEpisodeRatingColor = (score: number): string => {
    if (score < 5) return 'bg-[#dc2626]';
    if (score < 6) return 'bg-[#ea580c]';
    if (score < 7) return 'bg-[#ca8a04]';
    if (score < 7.5) return 'bg-[#65a30d]';
    if (score < 8.5) return 'bg-[#16a34a]';
    return 'bg-[#059669]';
  };

  const handleShuffle = () => {
    if (currentEpisodesList.length === 0 || !activeDetails) return;
    const random = currentEpisodesList[Math.floor(Math.random() * currentEpisodesList.length)];
    onPlay(activeDetails, random);
  };

  // --- Real "..." menu actions (no mocks) ---
  const detailsUrl = activeDetails
    ? `${window.location.origin}${window.location.pathname}#/${activeDetails.provider}/${activeDetails.id}`
    : window.location.href;

  const persistRate = (value: 'like' | 'love' | 'not' | null) => {
    setSelectedRate(value);
    setShowRatePopover(false);
    if (!activeDetails) return;
    try {
      const ratings = readStore(ratingsKey);
      if (value === null) delete ratings[activeDetails.id];
      else ratings[activeDetails.id] = value;
      localStorage.setItem(ratingsKey, JSON.stringify(ratings));
    } catch { /* storage unavailable */ }
  };

  const isTitleWatched = activeDetails ? !!watchedTitles[activeDetails.id] : false;
  const handleToggleTitleWatched = () => {
    if (!activeDetails) return;
    const newWatchedState = !isTitleWatched;

    // 1. Update watchedTitles for main ID
    const updatedTitles = { ...watchedTitles };
    if (newWatchedState) {
      updatedTitles[activeDetails.id] = true;
    } else {
      delete updatedTitles[activeDetails.id];
    }

    // 2. If viewing a movie collection or movie in collection, update all parts
    if (filteredCollection && filteredCollection.parts) {
      filteredCollection.parts.forEach((part) => {
        if (newWatchedState) {
          updatedTitles[part.id] = true;
        } else {
          delete updatedTitles[part.id];
        }
      });
    }

    setWatchedTitles(updatedTitles);
    try {
      localStorage.setItem(watchedTitlesKey, JSON.stringify(updatedTitles));
    } catch { /* ignore */ }

    // 3. If Series, also update all current episodes
    if (isSeries && currentEpisodesList.length > 0) {
      const updatedEpisodes = { ...watchedEpisodes };
      currentEpisodesList.forEach((ep) => {
        if (newWatchedState) {
          updatedEpisodes[ep.id] = true;
          updatedEpisodes[`s${activeSeason}e${ep.episodeNumber || ep.number}`] = true;
        } else {
          delete updatedEpisodes[ep.id];
          delete updatedEpisodes[`s${activeSeason}e${ep.episodeNumber || ep.number}`];
        }
      });
      setWatchedEpisodes(updatedEpisodes);
      try {
        localStorage.setItem(watchedEpisodesKey, JSON.stringify(updatedEpisodes));
      } catch { /* ignore */ }
    }

    const mediaLabel = isSeries ? 'series' : filteredCollection ? 'collection' : 'movie';
    setToastMessage(newWatchedState ? `Marked entire ${mediaLabel} as watched` : `Marked ${mediaLabel} as not watched`);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const handleMarkTillHereWatchedEpisode = (targetEpId: string) => {
    const targetIdx = currentEpisodesList.findIndex(e => e.id === targetEpId || `s${activeSeason}e${e.episodeNumber || e.number}` === targetEpId);
    if (targetIdx === -1) return;

    const updatedEpisodes = { ...watchedEpisodes };
    for (let i = 0; i <= targetIdx; i++) {
      const ep = currentEpisodesList[i];
      updatedEpisodes[ep.id] = true;
      updatedEpisodes[`s${activeSeason}e${ep.episodeNumber || ep.number}`] = true;
    }
    setWatchedEpisodes(updatedEpisodes);
    try {
      localStorage.setItem(watchedEpisodesKey, JSON.stringify(updatedEpisodes));
    } catch { /* ignore */ }

    setActiveEpisodeMenuId(null);
    setToastMessage(`Marked episodes 1 to ${targetIdx + 1} as watched`);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const handleMarkTillHereWatchedCollection = (targetPartId: string) => {
    if (!filteredCollection) return;
    const sortedParts = filteredCollection.parts.slice().sort((a, b) => (a.year || 0) - (b.year || 0));
    const targetIdx = sortedParts.findIndex(p => p.id === targetPartId);
    if (targetIdx === -1) return;

    const updatedTitles = { ...watchedTitles };
    for (let i = 0; i <= targetIdx; i++) {
      const part = sortedParts[i];
      updatedTitles[part.id] = true;
    }
    setWatchedTitles(updatedTitles);
    try {
      localStorage.setItem(watchedTitlesKey, JSON.stringify(updatedTitles));
    } catch { /* ignore */ }

    setActiveCollectionMenuId(null);
    setToastMessage(`Marked films 1 to ${targetIdx + 1} as watched`);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const isNotInterested = activeDetails ? !!notInterestedIds[activeDetails.id] : false;
  const handleToggleNotInterested = () => {
    if (!activeDetails) return;
    const updated = { ...notInterestedIds };
    if (updated[activeDetails.id]) delete updated[activeDetails.id];
    else {
      updated[activeDetails.id] = true;
      // Not interested implies remove from watchlist + clear rating
      persistRate(null);
    }
    setNotInterestedIds(updated);
    try {
      localStorage.setItem(notInterestedKey, JSON.stringify(updated));
    } catch { /* ignore */ }
  };

  const handleShare = async () => {
    if (!activeDetails) return;
    const shareData = {
      title: activeDetails.title,
      text: `Watch ${activeDetails.title}${activeDetails.year ? ` (${activeDetails.year})` : ''}`,
      url: detailsUrl,
    };
    try {
      if (navigator.share) {
        await navigator.share(shareData);
        return;
      }
    } catch { /* user cancelled — fall through to clipboard */ }
    try {
      await navigator.clipboard.writeText(detailsUrl);
      setCopyFeedback('Link copied');
      setTimeout(() => setCopyFeedback(null), 1800);
    } catch {
      setCopyFeedback('Copy failed');
      setTimeout(() => setCopyFeedback(null), 1800);
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(detailsUrl);
      setCopyFeedback('Link copied');
      setTimeout(() => setCopyFeedback(null), 1800);
    } catch {
      setCopyFeedback('Copy failed');
      setTimeout(() => setCopyFeedback(null), 1800);
    }
  };

  const heroImage = activeDetails?.banner || (activeDetails as any)?.backdrop || activeDetails?.poster;

  const formatDuration = (minutes?: number) => {
    if (!minutes) return '';
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    if (h > 0) {
      return `${h}h ${m}m`;
    }
    return `${m}m`;
  };

  const getEndsAtTime = () => {
    let minutes = 120; // default 2 hours
    if (activeDetails?.runtime && activeDetails.runtime > 0) {
      minutes = activeDetails.runtime;
    } else if (activeDetails?.episodeLength) {
      const parsed = parseInt(activeDetails.episodeLength);
      if (!isNaN(parsed) && parsed > 0) {
        minutes = parsed;
      }
    }
    
    const end = new Date(Date.now() + minutes * 60 * 1000);
    let hours = end.getHours();
    const ampm = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12;
    hours = hours ? hours : 12;
    const minStr = String(end.getMinutes()).padStart(2, '0');
    return `Ends ${hours}:${minStr} ${ampm}`;
  };

  const rawOverview = activeDetails?.overview || activeDetails?.description || 'No synopsis available for this title.';
  const isOverviewLong = rawOverview.length > 200;
  const overviewDisplay = isOverviewExpanded ? rawOverview : (isOverviewLong ? `${rawOverview.slice(0, 200)}...` : rawOverview);

  const metaParts: string[] = [];
  if (genres.length > 0) metaParts.push(genres.slice(0, 3).join(', '));
  if (activeDetails?.year) metaParts.push(String(activeDetails.year));
  if (isSeries && seasonsCount > 0) metaParts.push(`${seasonsCount} Season${seasonsCount > 1 ? 's' : ''}`);

  return (
    <>
      <div
        ref={topRef}
        className="fixed inset-0 z-[110] bg-gradient-to-b from-slate-900/40 via-black/60 to-black backdrop-blur-2xl text-zinc-100 overflow-y-auto w-full h-full flex flex-col font-['Plus_Jakarta_Sans',sans-serif] select-none"
      >
      <div className="fixed top-[20vh] left-1/4 w-[400px] h-[400px] bg-[#E50914]/10 rounded-full blur-[120px] pointer-events-none mix-blend-screen z-0" />
      <div className="fixed top-[60vh] right-1/4 w-[500px] h-[500px] bg-blue-500/5 rounded-full blur-[140px] pointer-events-none mix-blend-screen z-0" />

      {/* Floating 50% border radius glassmorphic Back Arrow button */}
      <button
        type="button"
        onClick={onClose}
        className="fixed top-4 left-4 sm:top-6 sm:left-6 z-50 w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-[#181514]/75 hover:bg-[#181514]/95 backdrop-blur-2xl border border-white/20 text-white flex items-center justify-center shadow-[0_10px_30px_rgba(0,0,0,0.8)] transition-all hover:scale-105 active:scale-95 cursor-pointer group"
        title="Go Back"
        aria-label="Go Back"
      >
        <ArrowLeft className="w-5 h-5 sm:w-6 sm:h-6 group-hover:-translate-x-0.5 transition-transform" />
      </button>

      {loading && !activeDetails ? (
        <div className="flex-1 flex flex-col items-center justify-center py-32 text-center gap-4 z-10">
          <LoaderOne size="lg" />
        </div>
      ) : activeDetails ? (
        <div className="flex flex-col flex-1 pb-24 z-10">

          {/* Immersive Widescreen Viewport with Overlaid Metadata */}
          <div className="relative w-full h-[65vh] sm:h-[80vh] md:h-[85vh] lg:h-[90vh] bg-black overflow-hidden select-none shrink-0 border-b border-white/10 shadow-2xl">
            {heroImage && (
              <img
                src={heroImage}
                alt={activeDetails.title}
                onClick={() => {
                  if (!(isVideoReady && trailerKey)) {
                    setActiveLightbox({ type: 'image', url: heroImage, title: activeDetails.title });
                  }
                }}
                className={`absolute inset-0 w-full h-full object-cover filter brightness-[0.85] transition-opacity duration-1000 cursor-zoom-in ${
                  isVideoReady && trailerKey ? 'opacity-0 pointer-events-none' : 'opacity-100'
                }`}
                referrerPolicy="no-referrer"
              />
            )}
            {trailerKey && (
              <div className="absolute inset-0 w-full h-full overflow-hidden pointer-events-none flex items-center justify-center">
                <iframe
                  ref={iframeRef}
                  src={`https://www.youtube-nocookie.com/embed/${trailerKey}?autoplay=1&mute=${
                    isMuted ? 1 : 0
                  }&controls=0&loop=1&playlist=${trailerKey}&showinfo=0&rel=0&iv_load_policy=3&modestbranding=1&disablekb=1&playsinline=1&enablejsapi=1&fs=0&cc_load_policy=0&autohide=1`}
                  title={`${activeDetails.title} Official Trailer`}
                  className={`w-[140%] h-[140%] min-w-full min-h-full object-cover transition-opacity duration-1000 border-0 pointer-events-none scale-105 ${
                    isVideoReady ? 'opacity-100' : 'opacity-0'
                  }`}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  onLoad={() => setIsVideoReady(true)}
                />
              </div>
            )}

            {/* Cinematic Vignette overlays and bottom/left gradients for maximum readability */}
            <div className="absolute inset-y-0 left-0 w-full md:w-[65%] bg-gradient-to-r from-black via-black/85 md:via-black/70 to-transparent pointer-events-none z-10" />
            <div className="absolute inset-x-0 bottom-0 h-[75%] bg-gradient-to-t from-[#000] via-[#000]/90 to-transparent pointer-events-none z-10" />
            <div className="absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/80 to-transparent pointer-events-none z-10" />

            {/* Floating Video Control (Mute/Unmute) placed elegantly in top-right */}
            {trailerKey && (
              <button
                type="button"
                onClick={() => {
                  const newMuted = !isMuted;
                  setIsMuted(newMuted);
                  if (iframeRef.current?.contentWindow) {
                    iframeRef.current.contentWindow.postMessage(
                      JSON.stringify({
                        event: 'command',
                        func: newMuted ? 'mute' : 'unMute',
                        args: []
                      }),
                      '*'
                    );
                  }
                }}
                className="absolute top-4 right-4 sm:top-6 sm:right-6 z-60 w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-black/70 hover:bg-black/90 border border-white/20 text-white flex items-center justify-center shadow-xl transition-all active:scale-95 cursor-pointer backdrop-blur-md pointer-events-auto"
                title={isMuted ? 'Unmute trailer' : 'Mute trailer'}
                aria-label={isMuted ? 'Unmute trailer' : 'Mute trailer'}
              >
                {isMuted ? <VolumeX className="w-4.5 h-4.5" /> : <Volume2 className="w-4.5 h-4.5" />}
              </button>
            )}

            {/* Title, Metadata & Action Controls overlayed OVER background/trailer */}
            <div className="absolute inset-x-0 bottom-0 z-20 p-6 sm:p-10 md:p-12 lg:p-16 max-w-[1500px] mx-auto w-full flex flex-col md:flex-row md:items-end md:justify-between gap-8">
              <div className="flex flex-col gap-3.5 max-w-4xl flex-1 text-left">
                {/* Optional Collection Badge */}
                {filteredCollection && (
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-amber-300 bg-amber-500/15 border border-amber-500/30 px-3 py-1 rounded-full w-fit shadow-sm">
                    <Film className="w-3.5 h-3.5 text-amber-400" />
                    <span>Part of {filteredCollection.title}</span>
                  </div>
                )}

                {/* Title / Logo */}
                {activeDetails.logo ? (
                  <img
                    src={activeDetails.logo}
                    alt={activeDetails.title}
                    className="max-h-16 sm:max-h-24 md:max-h-28 lg:max-h-32 max-w-[85vw] sm:max-w-[65vw] md:max-w-[500px] object-contain object-left filter drop-shadow-[0_4px_12px_rgba(0,0,0,0.95)] animate-fadeIn"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <h1 className="text-2xl sm:text-4xl md:text-5xl lg:text-6xl font-black text-white font-['Outfit'] tracking-tight drop-shadow-[0_4px_12px_rgba(0,0,0,0.95)] leading-tight uppercase select-text">
                    {activeDetails.title}
                  </h1>
                )}

                {/* Tagline */}
                {activeDetails.tagline && (
                  <p className="text-xs sm:text-sm md:text-base text-zinc-300 italic font-medium drop-shadow-md">{activeDetails.tagline}</p>
                )}

                {/* Metadata Row */}
                <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 text-xs sm:text-sm text-zinc-200 font-bold select-text drop-shadow-md">
                  {/* Genres separated by commas (up to 3) */}
                  {genres.length > 0 && (
                    <span className="text-zinc-300">{genres.slice(0, 3).join(', ')}</span>
                  )}
                  <span className="text-zinc-500 font-semibold">·</span>
                  <span>{activeDetails.year || 2025}</span>
                  <span className="text-zinc-500 font-semibold">·</span>
                  {/* Duration / Runtime */}
                  <span>
                    {isSeries
                      ? (seasonsCount > 0 ? `${seasonsCount} Season${seasonsCount > 1 ? 's' : ''}` : 'Series')
                      : formatDuration(activeDetails.runtime) || 'Movie'}
                  </span>
                  <span className="text-zinc-500 font-semibold">·</span>
                  {/* Ends At local time */}
                  <span className="text-slate-300">{getEndsAtTime()}</span>
                  {/* Certification Rating Badge */}
                  {(activeDetails.certification || (activeDetails as any).maturityRating) && (
                    <>
                      <span className="text-zinc-500 font-semibold">·</span>
                      <span className="px-1.5 py-0.5 text-[10px] sm:text-[11px] font-black border border-white/35 rounded bg-black/35 text-zinc-200 select-none">
                        {activeDetails.certification || (activeDetails as any).maturityRating || 'PG'}
                      </span>
                    </>
                  )}
                  {/* Rating */}
                  {typeof activeDetails.rating === 'number' && (
                    <>
                      <span className="text-zinc-500 font-semibold">·</span>
                      <span className="text-emerald-400 font-bold flex items-center gap-0.5">
                        ★ {activeDetails.rating.toFixed(1)}
                      </span>
                    </>
                  )}
                </div>

                {/* Liked row */}
                <div className="flex items-center gap-1 text-xs sm:text-sm text-emerald-400 font-black drop-shadow-md select-none">
                  <span>👍</span>
                  <span>{likedPercentage}% liked</span>
                </div>

                {/* Overview / Synopsis with togglable inline "More" */}
                <div className="text-xs sm:text-sm text-zinc-300 leading-relaxed font-normal max-w-2xl drop-shadow-md">
                  <span>{overviewDisplay}</span>
                  {isOverviewLong && (
                    <button
                      onClick={() => setIsOverviewExpanded(!isOverviewExpanded)}
                      className="ml-1.5 text-white font-bold hover:underline cursor-pointer focus:outline-none"
                    >
                      {isOverviewExpanded ? 'Less' : 'More'}
                    </button>
                  )}
                </div>

                {/* Action Buttons Row */}
                <div className="flex flex-wrap items-center gap-2.5 sm:gap-3.5 mt-2 relative">
                  {/* 1. Play Button */}
                  {(() => {
                    const isUpcoming = Boolean(activeDetails.releaseDate && new Date(activeDetails.releaseDate) > new Date());
                    const buttonText = isUpcoming ? 'Upcoming' : (isSeries ? `Play S${activeSeason} E1` : 'Play Movie');

                    return (
                      <button
                        onClick={() => {
                          if (isUpcoming) return;
                          if (isSeries && currentEpisodesList[0]) onPlay(activeDetails, currentEpisodesList[0]);
                          else onPlay(activeDetails);
                        }}
                        disabled={isUpcoming}
                        className={`h-11 sm:h-12 px-6 sm:px-8 font-black text-xs sm:text-sm rounded-full shadow-xl flex items-center justify-center gap-2 transition-all duration-200 active:scale-95 hover:scale-[1.02] cursor-pointer ${
                          isUpcoming
                            ? 'bg-zinc-800 text-zinc-500 border border-white/5 cursor-default'
                            : 'bg-white hover:bg-zinc-200 text-black'
                        }`}
                      >
                        {isUpcoming ? <Film className="w-4 h-4" /> : <Play className="w-4 h-4 fill-black text-black" />}
                        <span className="whitespace-nowrap">{buttonText}</span>
                      </button>
                    );
                  })()}

                  {/* 2. Trailer Button */}
                  {trailerKey && (
                    <button
                      onClick={() => setActiveLightbox({ type: 'video', url: `https://www.youtube.com/watch?v=${trailerKey}`, title: `${activeDetails.title} Official Trailer` })}
                      className="h-11 sm:h-12 px-5 sm:px-6 bg-zinc-800/40 hover:bg-zinc-700/60 border border-white/15 text-white font-black text-xs sm:text-sm rounded-full shadow-xl flex items-center justify-center gap-2 transition-all duration-200 active:scale-95 cursor-pointer backdrop-blur-md"
                    >
                      <Play className="w-4 h-4" />
                      <span className="whitespace-nowrap">Trailer</span>
                    </button>
                  )}

                  {/* 3. Watchlist Toggle Button (+) */}
                  <button
                    onClick={() => onToggleWatchlist(activeDetails)}
                    className={`w-11 h-11 sm:w-12 sm:h-12 rounded-full border flex items-center justify-center transition-all duration-200 active:scale-95 cursor-pointer backdrop-blur-md ${
                      isInWatchlist
                        ? 'bg-[#E50914] border-[#E50914] text-white shadow-lg'
                        : 'bg-zinc-900/40 border-white/15 text-zinc-200 hover:border-white hover:bg-zinc-800/60'
                    }`}
                    title={isInWatchlist ? t('details.remove_from_watchlist') : t('details.add_to_watchlist')}
                  >
                    {isInWatchlist ? <Check className="w-5 h-5 stroke-[2.5]" /> : <Plus className="w-5 h-5" />}
                  </button>

                  {/* 4. Add to Custom List Button */}
                  <button
                    type="button"
                    onClick={() => setShowAddToListPopup(true)}
                    className="h-11 sm:h-12 px-4 sm:px-5 rounded-full border flex items-center gap-2 text-xs sm:text-sm font-bold transition-all duration-200 active:scale-95 bg-zinc-900/40 border-white/15 text-zinc-200 hover:border-white hover:bg-zinc-800/60 cursor-pointer backdrop-blur-md"
                    title={t('details.add_to_custom_list')}
                  >
                    <ListPlus className="w-4 h-4" />
                    <span>{t('details.add_to_list')}</span>
                  </button>

                  {/* 5. Rate Button (ThumbsUp / Love / Dislike icon) */}
                  <div className="relative" ref={ratePopoverRef}>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setShowRatePopover((prev) => !prev);
                      }}
                      className={`w-11 h-11 sm:w-12 sm:h-12 rounded-full border flex items-center justify-center transition-all duration-200 active:scale-95 cursor-pointer backdrop-blur-md ${
                        selectedRate
                          ? 'bg-zinc-200 text-black border-white shadow-lg'
                          : 'bg-zinc-900/40 border-white/15 text-zinc-200 hover:border-white hover:bg-zinc-800/60'
                      }`}
                      title="Rate this title"
                    >
                      {selectedRate === 'love' ? (
                        <Heart className="w-5 h-5 fill-red-500 text-red-500" />
                      ) : selectedRate === 'not' ? (
                        <ThumbsDown className="w-5 h-5 text-zinc-900 fill-zinc-900" />
                      ) : (
                        <ThumbsUp className={`w-5 h-5 ${selectedRate ? 'fill-black text-black' : ''}`} />
                      )}
                    </button>

                    {/* Floating Rate Popover */}
                    {showRatePopover && (
                      <div
                        className="absolute bottom-14 left-0 sm:left-1/2 sm:-translate-x-1/2 z-50 bg-[#1d191c]/95 backdrop-blur-2xl border border-white/15 rounded-3xl p-3 sm:p-4 shadow-[0_20px_50px_rgba(0,0,0,0.9)] flex items-center gap-3 sm:gap-5 animate-scaleUp whitespace-nowrap select-none"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            persistRate(selectedRate === 'not' ? null : 'not');
                          }}
                          className={`flex flex-col items-center gap-1.5 p-2 sm:p-2.5 rounded-2xl transition-all cursor-pointer group ${
                            selectedRate === 'not' ? 'bg-white/20 text-white scale-105' : 'hover:bg-white/10 text-zinc-300'
                          }`}
                        >
                          <ThumbsDown className="w-5 h-5 sm:w-6 sm:h-6 group-hover:scale-110 transition-transform" />
                          <span className="text-[10px] sm:text-xs font-bold">Not for me</span>
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            persistRate(selectedRate === 'like' ? null : 'like');
                          }}
                          className={`flex flex-col items-center gap-1.5 p-2 sm:p-2.5 rounded-2xl transition-all cursor-pointer group ${
                            selectedRate === 'like' ? 'bg-white/20 text-white scale-105' : 'hover:bg-white/10 text-zinc-300'
                          }`}
                        >
                          <ThumbsUp className="w-5 h-5 sm:w-6 sm:h-6 group-hover:scale-110 transition-transform" />
                          <span className="text-[10px] sm:text-xs font-bold">I like this</span>
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            persistRate(selectedRate === 'love' ? null : 'love');
                          }}
                          className={`flex flex-col items-center gap-1.5 p-2 sm:p-2.5 rounded-2xl transition-all cursor-pointer group ${
                            selectedRate === 'love' ? 'bg-red-500/25 text-red-500 scale-105' : 'hover:bg-white/10 text-zinc-300'
                          }`}
                        >
                          <Heart className={`w-5 h-5 sm:w-6 sm:h-6 group-hover:scale-110 transition-transform ${selectedRate === 'love' ? 'fill-red-500 text-red-500' : ''}`} />
                          <span className="text-[10px] sm:text-xs font-bold">Love this!</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* 6. Three Dots Options Button (...) */}
                  <button
                    type="button"
                    onClick={openHeroMenuFromButton}
                    className="w-11 h-11 sm:w-12 sm:h-12 rounded-full border flex items-center justify-center transition-all duration-200 active:scale-95 bg-zinc-900/40 border-white/15 text-zinc-200 hover:border-white hover:bg-zinc-800/60 cursor-pointer shadow-lg shrink-0 backdrop-blur-md"
                    title="More Options"
                    aria-label="More Options"
                  >
                    <MoreHorizontal className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Right Column: Starring & Director Info (placed bottom-right) */}
              <div className="hidden md:flex flex-col gap-4 max-w-[280px] text-xs sm:text-sm text-zinc-400 font-semibold text-left shrink-0 pb-4 self-end bg-black/25 p-4 rounded-2xl border border-white/5 backdrop-blur-sm shadow-xl select-text">
                {castList && castList.length > 0 && (
                  <div>
                    <span className="text-zinc-500 uppercase tracking-widest text-[9px] block mb-1">Starring</span>
                    <span className="text-zinc-200 font-bold leading-relaxed block">
                      {castList.slice(0, 4).map((actor) => actor.name).join(', ')}
                    </span>
                  </div>
                )}
                {crewList && crewList.length > 0 && (
                  <div>
                    <span className="text-zinc-500 uppercase tracking-widest text-[9px] block mb-1">
                      {isSeries ? 'Created by' : 'Directors'}
                    </span>
                    <span className="text-zinc-200 font-bold leading-relaxed block">
                      {crewList.slice(0, 2).map((crew) => crew.name).join(', ')}
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>

              {/* Add to List Glassmorphic Modal (Portaled to document.body) */}
              {showAddToListPopup && createPortal(
                <div
                  className="fixed inset-0 z-[9999] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-md p-0 sm:p-4 animate-fadeIn"
                  onClick={() => setShowAddToListPopup(false)}
                >
                  <div
                    className="relative w-full max-w-md bg-[#181514]/95 sm:bg-[#181514]/90 backdrop-blur-3xl border-t sm:border border-white/15 rounded-t-[32px] sm:rounded-3xl p-6 pb-10 sm:p-8 shadow-[0_20px_60px_rgba(0,0,0,0.95)] flex flex-col gap-5 animate-slideUp sm:animate-scaleUp overflow-hidden max-h-[88vh]"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {/* Mobile drag handle */}
                    <div className="w-10 h-1 bg-white/25 rounded-full mx-auto mb-1 shrink-0 sm:hidden" />

                    {/* Ambient glow */}
                    <div className="absolute -top-24 -left-24 w-60 h-60 bg-[#E50914]/15 rounded-full blur-3xl pointer-events-none" />

                    {/* Close Button in 50% border radius glassmorphism */}
                    <button
                      onClick={() => setShowAddToListPopup(false)}
                      className="absolute top-5 right-5 w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white flex items-center justify-center transition-all active:scale-95 cursor-pointer z-10"
                      title={t('common.close')}
                    >
                      <X className="w-4 h-4" />
                    </button>

                    {/* Header / Icon */}
                    <div className="flex items-center gap-3.5 relative z-10">
                      <div className="w-12 h-12 rounded-2xl bg-white/10 border border-white/10 flex items-center justify-center text-white shrink-0 shadow-inner">
                        <FolderIcon className="w-6 h-6" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <h3 className="text-xl font-black font-['Outfit'] text-white tracking-tight">{t('actions.add_to_list_title')}</h3>
                        <p className="text-xs text-slate-400 truncate">{t('actions.select_collection_for').replace('{title}', activeDetails.title)}</p>
                      </div>
                    </div>

                    {/* Lists Container */}
                    <div className="flex flex-col gap-3 relative z-10 overflow-hidden">
                      {lists.length === 0 ? (
                        <div className="text-center py-6 px-4 bg-white/[0.02] border border-white/5 rounded-2xl text-zinc-400">
                          <FolderIcon className="w-10 h-10 mx-auto text-zinc-600 mb-2" />
                          <p className="font-bold text-sm text-white mb-1">{t('lists.subtitle')}</p>
                        </div>
                      ) : (
                        <div className="space-y-2 max-h-60 overflow-y-auto pr-1 custom-scrollbar">
                          {lists.map((list) => {
                            const count = Array.isArray(list.items) && list.items.length > 0 ? list.items.length : (list.itemIds?.length ?? 0);
                            const alreadyAdded = activeDetails
                              ? (Array.isArray(list.items) && list.items.some((i) => i.id === activeDetails.id || `${i.provider}-${i.id}` === `${activeDetails.provider}-${activeDetails.id}`)) ||
                                (Array.isArray(list.itemIds) && (list.itemIds.includes(activeDetails.id) || list.itemIds.includes(`${activeDetails.provider}-${activeDetails.id}`)))
                              : false;

                            return (
                              <button
                                key={list.id}
                                onClick={() => {
                                  if (activeDetails && addItemToListById) {
                                    addItemToListById(list.id, activeDetails);
                                    setShowAddToListPopup(false);
                                    setToastMessage(`Added "${activeDetails.title}" to ${list.name}`);
                                    setTimeout(() => setToastMessage(null), 3000);
                                  }
                                }}
                                className="w-full px-4 py-3 rounded-2xl border border-white/10 bg-white/5 hover:bg-white/10 hover:border-white/20 flex items-center gap-3.5 text-zinc-200 transition-all text-left cursor-pointer group active:scale-[0.99]"
                              >
                                <div className="w-10 h-10 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center text-slate-400 group-hover:text-white group-hover:bg-[#E50914]/20 group-hover:border-[#E50914]/30 shrink-0 transition-all">
                                  <FolderIcon className="w-5 h-5" />
                                </div>
                                <div className="min-w-0 flex-1">
                                  <p className="font-bold text-sm text-white truncate">{list.name}</p>
                                  <p className="text-xs text-zinc-500">{count} {count === 1 ? t('watchlist.title_noun') : t('watchlist.title_noun_plural')}</p>
                                </div>
                                {alreadyAdded ? (
                                  <span className="text-[11px] font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-1 rounded-lg flex items-center gap-1 shrink-0">
                                    <Check className="w-3 h-3 stroke-[3]" />
                                    <span>{t('common.done')}</span>
                                  </span>
                                ) : (
                                  <span className="text-xs font-bold text-slate-400 group-hover:text-white flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                                    <Plus className="w-3.5 h-3.5" />
                                    <span>{t('lists.new_list')}</span>
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {/* Sub-button to create a new list */}
                      <button
                        type="button"
                        onClick={() => {
                          setShowAddToListPopup(false);
                          setShowNewListPopup(true);
                          setNewListName('');
                        }}
                        className="w-full py-3.5 px-4 rounded-2xl border-2 border-dashed border-white/15 hover:border-white/35 bg-white/[0.02] hover:bg-white/5 flex items-center justify-center gap-2 text-slate-300 hover:text-white text-xs sm:text-sm font-bold transition-all cursor-pointer active:scale-98"
                      >
                        <Plus className="w-4 h-4 text-[#E50914]" />
                        <span>{t('actions.create_new_list')}</span>
                      </button>
                    </div>
                  </div>
                </div>,
                document.body
              )}

              {/* Create New List Modal (Portaled to document.body) */}
              {showNewListPopup && createPortal(
                <div
                  className="fixed inset-0 z-[9999] bg-black/80 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fadeIn"
                  onClick={() => { setShowNewListPopup(false); setNewListName(''); }}
                >
                  <div
                    className="relative w-full max-w-md bg-[#181514]/95 sm:bg-[#181514]/90 backdrop-blur-3xl border-t sm:border border-white/15 rounded-t-[32px] sm:rounded-3xl p-6 pb-10 sm:p-8 shadow-[0_20px_60px_rgba(0,0,0,0.95)] flex flex-col gap-5 animate-slideUp sm:animate-scaleUp overflow-hidden"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {/* Mobile drag handle */}
                    <div className="w-10 h-1 bg-white/25 rounded-full mx-auto mb-1 shrink-0 sm:hidden" />

                    {/* Ambient glow */}
                    <div className="absolute -top-24 -left-24 w-60 h-60 bg-[#E50914]/15 rounded-full blur-3xl pointer-events-none" />

                    {/* Close Button in 50% border radius glassmorphism */}
                    <button
                      onClick={() => { setShowNewListPopup(false); setNewListName(''); }}
                      className="absolute top-5 right-5 w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white flex items-center justify-center transition-all active:scale-95 cursor-pointer z-10"
                      title={t('common.close')}
                    >
                      <X className="w-4 h-4" />
                    </button>

                    {/* Header / Icon */}
                    <div className="flex items-center gap-3.5 relative z-10">
                      <div className="w-12 h-12 rounded-2xl bg-white/10 border border-white/10 flex items-center justify-center text-white shrink-0 shadow-inner">
                        <FolderIcon className="w-6 h-6" />
                      </div>
                      <div>
                        <h3 className="text-xl font-black font-['Outfit'] text-white">{t('actions.create_new_list')}</h3>
                        <p className="text-xs text-slate-400">{t('lists.new_list_prompt')}</p>
                      </div>
                    </div>

                    {/* Form Input */}
                    <div className="flex flex-col gap-2 relative z-10">
                      <input
                        value={newListName}
                        onChange={(e) => setNewListName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            const name = newListName.trim();
                            if (name && createNewList && activeDetails && addItemToListById) {
                              const created = createNewList(name);
                              if (created) addItemToListById(created.id, activeDetails);
                              setNewListName('');
                              setShowNewListPopup(false);
                              setToastMessage(`Created "${name}" and added "${activeDetails.title}"`);
                              setTimeout(() => setToastMessage(null), 3000);
                            }
                          }
                          if (e.key === 'Escape') { setShowNewListPopup(false); setNewListName(''); }
                        }}
                        placeholder={t('actions.new_list_placeholder')}
                        className="w-full bg-black/50 border border-white/15 focus:border-white/40 rounded-2xl px-4 py-3.5 text-white placeholder:text-slate-500 font-medium text-base focus:outline-none focus:ring-2 focus:ring-red-500/40 transition-all shadow-inner"
                        autoFocus
                      />
                    </div>

                    {/* Actions */}
                    <div className="flex items-center justify-end gap-3 pt-2 relative z-10">
                      <button
                        type="button"
                        onClick={() => {
                          setShowNewListPopup(false);
                          setShowAddToListPopup(true);
                          setNewListName('');
                        }}
                        className="px-5 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 hover:text-white text-xs font-bold transition-all cursor-pointer"
                      >
                        {t('common.back')}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const name = newListName.trim();
                          if (name && createNewList && activeDetails && addItemToListById) {
                            const created = createNewList(name);
                            if (created) addItemToListById(created.id, activeDetails);
                            setNewListName('');
                            setShowNewListPopup(false);
                            setToastMessage(`Created "${name}" and added "${activeDetails.title}"`);
                            setTimeout(() => setToastMessage(null), 3000);
                          }
                        }}
                        disabled={!newListName.trim() || !createNewList}
                        className="px-6 py-2.5 rounded-xl bg-[#E50914] hover:bg-red-700 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-bold shadow-lg shadow-red-950/50 transition-all active:scale-95 cursor-pointer"
                      >
                        {t('actions.create_list_button')}
                      </button>
                    </div>
                  </div>
                </div>,
                document.body
              )}

          {/* Episodes — only for series, fully API-driven */}
          {isSeries && (
            <div className="px-6 md:px-12 py-10 w-full flex flex-col gap-6 relative">
              <div className="flex items-center justify-between border-b border-white/5 pb-2">
                <div className="flex items-end gap-6 sm:gap-8 overflow-x-auto">
                  <h2 className="text-lg sm:text-xl font-black text-white font-['Outfit'] select-none shrink-0">Episodes</h2>
                  <div className="flex items-center gap-5 pb-0.5">
                    {seasonTabs.map((sNum) => {
                      const isSel = activeSeason === sNum;
                      return (
                        <button
                          key={sNum}
                          onClick={() => { setActiveSeason(sNum); onSwitchSeason?.(sNum); }}
                          className={`text-xs sm:text-sm font-bold pb-2.5 transition-all relative whitespace-nowrap ${isSel ? 'text-white' : 'text-zinc-500 hover:text-zinc-300'}`}
                        >
                          <span>Season {sNum}</span>
                          {isSel && <div className="absolute bottom-0 inset-x-0 h-[2.5px] bg-white rounded-full" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center gap-4 text-xs sm:text-sm">
                  <span className="text-[11px] sm:text-xs font-black text-zinc-500 uppercase tracking-widest font-mono">
                    {activeDetails.year ?? ''}{currentSeasonTotalCount > 0 ? ` · ${currentSeasonTotalCount} episode${currentSeasonTotalCount > 1 ? 's' : ''}` : ''}
                  </span>
                  {currentSeasonTotalCount > 0 && (
                    <div className="flex items-center gap-3">
                      <div className="w-24 sm:w-36 h-1 bg-zinc-800 rounded-full overflow-hidden">
                        <div className="h-full bg-white rounded-full transition-all duration-300" style={{ width: `${(currentSeasonWatchedCount / currentSeasonTotalCount) * 100}%` }} />
                      </div>
                      <span className="text-[11px] sm:text-xs font-bold text-zinc-400">{currentSeasonWatchedCount} of {currentSeasonTotalCount} watched</span>
                    </div>
                  )}
                </div>
                {activeDetails.overview && (
                  <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed font-normal max-w-3xl mt-1 line-clamp-3">{activeDetails.overview}</p>
                )}
              </div>

              {currentEpisodesList.length > 0 ? (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-8 gap-y-6 mt-4">
                  {currentEpisodesList.map((ep) => {
                    const epId = ep.id;
                    const isWatched = !!watchedEpisodes[epId];
                    const isMenuOpen = activeEpisodeMenuId === epId;
                    const thumb = ep.thumbnail || ep.still || heroImage;
                    return (
                      <div key={epId} className="flex flex-col sm:flex-row gap-4 sm:gap-5 items-start group relative py-3 border-b border-white/[0.03]">
                        {/* Thumbnail Container (relative with unclipped menu) */}
                        <div className="w-full sm:w-[220px] shrink-0 relative">
                          <div className="w-full aspect-video relative rounded-xl overflow-hidden bg-zinc-900 border border-white/5 shadow-md group-hover:border-white/20 transition-all">
                            {thumb ? (
                              <img src={thumb} alt={ep.title} className="w-full h-full object-cover filter brightness-[0.8] contrast-[1.05] transition-transform duration-500 group-hover:scale-105" referrerPolicy="no-referrer" loading="lazy" />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center bg-zinc-800 text-zinc-500 text-xs font-bold">No image</div>
                            )}
                            <div onClick={() => onPlay(activeDetails, ep)} className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-300 cursor-pointer">
                              <div className="w-10 h-10 rounded-full bg-[#E50914] flex items-center justify-center text-white shadow-lg">
                                <Play className="w-4 h-4 fill-current ml-0.5 text-white" />
                              </div>
                            </div>
                            {isWatched && (
                              <div className="absolute top-2.5 right-2.5 z-10 w-6 h-6 rounded-full bg-white text-black flex items-center justify-center shadow-lg font-black" title="Watched">
                                <Check className="w-3.5 h-3.5 stroke-[3]" />
                              </div>
                            )}
                          </div>

                          {/* 3 Dots Options Button */}
                          <button
                            type="button"
                            onClick={(e) => openEpisodeMenuFromButton(e, epId, isMenuOpen)}
                            className={`absolute top-2 z-30 w-7 h-7 rounded-full bg-black/80 hover:bg-black/95 text-white flex items-center justify-center border border-white/20 backdrop-blur-md transition-all active:scale-90 cursor-pointer shadow-lg ${isWatched ? 'right-10' : 'right-2'}`}
                            title="Options"
                          >
                            <MoreHorizontal className="w-4 h-4" />
                          </button>
                        </div>
                        <div className="flex-1 flex flex-col gap-1.5 self-start">
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] sm:text-[11px] font-black text-zinc-500 uppercase tracking-widest font-mono">
                              EPISODE {ep.episodeNumber || ep.number}{ep.duration ? ` · ${ep.duration}` : ''}
                            </span>
                          </div>
                          <h3 onClick={() => onPlay(activeDetails, ep)} className="text-sm sm:text-base font-black text-white hover:text-red-500 transition-colors leading-snug cursor-pointer font-['Outfit']">
                            {ep.title}
                          </h3>
                          {ep.overview && <p className="text-xs text-zinc-400 leading-relaxed font-normal line-clamp-3">{ep.overview}</p>}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="text-sm text-zinc-500 py-6">No episodes available for Season {activeSeason}.</div>
              )}

              {/* Ratings by Episode — series only, real TMDB episode ratings */}
              {episodeRatings.length > 0 && (
                <div className="mt-6 rounded-2xl bg-white/[0.03] border border-white/10 p-5 sm:p-6 flex flex-col gap-4">
                  <div className="flex items-baseline justify-between gap-3">
                    <h3 className="text-sm sm:text-base font-black text-white font-['Outfit'] tracking-tight">
                      Ratings by Episode
                      <span className="ml-2 text-[11px] font-bold text-zinc-500">Season {activeSeason}</span>
                    </h3>
                    {episodeRatingsAvg !== null && (
                      <span className="text-[11px] font-bold text-zinc-400">
                        Avg <span className="text-emerald-400">★ {episodeRatingsAvg.toFixed(1)}</span>
                      </span>
                    )}
                  </div>
                  <div className="flex items-end gap-1.5 sm:gap-2 overflow-x-auto scrollbar-none pb-1">
                    {episodeRatings.map(({ ep, score }) => {
                      const epNum = ep.episodeNumber || ep.number;
                      const heightPct = Math.max(18, Math.min(100, (score / 10) * 100));
                      return (
                        <button
                          key={ep.id}
                          onClick={() => onPlay(activeDetails, ep)}
                          title={`E${epNum}: ${ep.title} — ★ ${score.toFixed(1)}`}
                          className="group flex flex-col items-center gap-1.5 shrink-0 w-10 sm:w-12"
                        >
                          <span className="text-[10px] font-black text-zinc-300">{score.toFixed(1)}</span>
                          <div className="w-full h-24 sm:h-28 rounded-lg bg-zinc-800/60 border border-white/5 flex items-end overflow-hidden">
                            <div
                              className={`w-full rounded-b-md ${getEpisodeRatingColor(score)} opacity-90 group-hover:opacity-100 transition-all`}
                              style={{ height: `${heightPct}%` }}
                            />
                          </div>
                          <span className="text-[9px] font-bold text-zinc-500 group-hover:text-white transition-colors">E{epNum}</span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex items-center gap-3 text-[9px] font-bold text-zinc-600 uppercase tracking-widest">
                    <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-sm bg-[#dc2626]" /> &lt;5</span>
                    <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-sm bg-[#ca8a04]" /> 6–7</span>
                    <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-sm bg-[#65a30d]" /> 7+</span>
                    <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-sm bg-[#16a34a]" /> 8+</span>
                    <span className="ml-auto normal-case tracking-normal">Click a bar to play</span>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Movie Collection Section — Organized like series episodes for mobile and desktop, with 3 dots options menu */}
          {filteredCollection && (
            <div className="px-6 md:px-12 py-10 w-full flex flex-col gap-5 select-none border-b border-white/5">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="text-xl sm:text-2xl font-extrabold text-white font-['Outfit'] tracking-tight">
                  In Order
                </h2>
                <span className="text-xs font-bold text-zinc-500">
                  {filteredCollection.parts.length} Film{filteredCollection.parts.length > 1 ? 's' : ''} in Collection
                </span>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-8 gap-y-6 mt-2">
                {filteredCollection.parts
                  .slice()
                  .sort((a, b) => (a.year || 0) - (b.year || 0))
                  .map((part, idx) => {
                    const isCurrent = part.id === activeDetails?.id || 
                      part.title.toLowerCase().trim() === activeDetails?.title?.toLowerCase().trim();
                    const cardImg = part.banner || part.poster;
                    const isWatched = !!watchedTitles[part.id];
                    const isMenuOpen = activeCollectionMenuId === part.id;

                    return (
                      <div
                        key={`col-grid-${part.id}-${idx}`}
                        className={`flex flex-col sm:flex-row gap-4 sm:gap-5 items-start group relative py-3 border-b border-white/[0.03] ${
                          isCurrent ? 'bg-white/[0.02] rounded-2xl px-3 sm:px-4 border border-white/10' : ''
                        }`}
                      >
                        {/* Landscape Thumbnail Box (relative with unclipped menu) */}
                        <div className="w-full sm:w-[220px] shrink-0 relative">
                          <div className="w-full aspect-video relative rounded-xl overflow-hidden bg-zinc-900 border border-white/5 shadow-md group-hover:border-white/20 transition-all">
                            <img
                              src={cardImg}
                              alt={part.title}
                              className="w-full h-full object-cover filter brightness-[0.85] contrast-[1.05] transition-transform duration-500 group-hover:scale-105"
                              loading="lazy"
                              referrerPolicy="no-referrer"
                              onError={(e) => {
                                const img = e.currentTarget;
                                if (part.poster && img.src !== part.poster) {
                                  img.src = part.poster;
                                } else if (!img.src.includes('unsplash')) {
                                  img.src = 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=800&auto=format&fit=crop&q=80';
                                }
                              }}
                            />

                            {/* Film Number Badge */}
                            <div className="absolute top-2 left-2 z-10 w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-white text-black font-extrabold text-xs sm:text-sm flex items-center justify-center shadow-lg border border-white/30">
                              {idx + 1}
                            </div>

                            {/* Play overlay */}
                            <div
                              onClick={() => onPlay(part)}
                              className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-300 cursor-pointer"
                            >
                              <div className="w-10 h-10 rounded-full bg-[#E50914] flex items-center justify-center text-white shadow-lg">
                                <Play className="w-4 h-4 fill-current ml-0.5 text-white" />
                              </div>
                            </div>

                            {/* Watched Indicator */}
                            {isWatched && (
                              <div className="absolute top-2.5 right-2.5 z-10 w-6 h-6 rounded-full bg-white text-black flex items-center justify-center shadow-lg font-black" title="Watched">
                                <Check className="w-3.5 h-3.5 stroke-[3]" />
                              </div>
                            )}
                          </div>

                          {/* 3 Dots Options Button */}
                          <button
                            type="button"
                            onClick={(e) => openCollectionMenuFromButton(e, part.id, isMenuOpen)}
                            className={`absolute top-2 z-30 w-7 h-7 rounded-full bg-black/80 hover:bg-black/95 text-white flex items-center justify-center border border-white/20 backdrop-blur-md transition-all active:scale-90 cursor-pointer shadow-lg ${isWatched ? 'right-10' : 'right-2'}`}
                            title="Options"
                          >
                            <MoreHorizontal className="w-4 h-4" />
                          </button>

                        </div>

                        {/* Text Information Column */}
                        <div className="flex-1 flex flex-col gap-1.5 self-start">
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] sm:text-[11px] font-black text-zinc-500 uppercase tracking-widest font-mono">
                              FILM {idx + 1}{part.year ? ` · ${part.year}` : ''}{part.rating ? ` · ★ ${part.rating.toFixed(1)}` : ''}
                            </span>
                            {isCurrent && (
                              <span className="text-[9px] font-black px-2 py-0.5 rounded-full bg-white/10 text-zinc-300 uppercase tracking-wider">
                                Now Viewing
                              </span>
                            )}
                          </div>
                          <h3
                            onClick={() => {
                              if (!isCurrent && onOpenDetails) {
                                onOpenDetails(part);
                              } else {
                                onPlay(part);
                              }
                            }}
                            className="text-sm sm:text-base font-black text-white hover:text-red-500 transition-colors leading-snug cursor-pointer font-['Outfit']"
                          >
                            {part.title}
                          </h3>
                          {part.overview && (
                            <p className="text-xs text-zinc-400 leading-relaxed font-normal line-clamp-3">
                              {part.overview}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}
              </div>

              {/* Ratings by Film Chart — exact clone of series episode ratings chart for movie collections */}
              {filteredCollection.parts && filteredCollection.parts.length > 0 && (
                <div className="mt-6 rounded-2xl bg-white/[0.03] border border-white/10 p-5 sm:p-6 flex flex-col gap-4">
                  <div className="flex items-baseline justify-between gap-3">
                    <h3 className="text-sm sm:text-base font-black text-white font-['Outfit'] tracking-tight">
                      Ratings by Film
                      <span className="ml-2 text-[11px] font-bold text-zinc-500">{filteredCollection.title}</span>
                    </h3>
                    <span className="text-[11px] font-bold text-zinc-400">
                      Avg <span className="text-emerald-400">★ {(filteredCollection.parts.reduce((sum, r) => sum + (r.rating || 8.0), 0) / filteredCollection.parts.length).toFixed(1)}</span>
                    </span>
                  </div>
                  <div className="flex items-end gap-1.5 sm:gap-2 overflow-x-auto scrollbar-none pb-1">
                    {filteredCollection.parts
                      .slice()
                      .sort((a, b) => (a.year || 0) - (b.year || 0))
                      .map((part, idx) => {
                        const score = part.rating || 8.0;
                        const heightPct = Math.max(18, Math.min(100, (score / 10) * 100));
                        return (
                          <button
                            key={`rating-${part.id}-${idx}`}
                            onClick={() => {
                              const isCurrent = part.id === activeDetails?.id || 
                                part.title.toLowerCase().trim() === activeDetails?.title?.toLowerCase().trim();
                              if (!isCurrent && onOpenDetails) {
                                onOpenDetails(part);
                              }
                            }}
                            title={`Film ${idx + 1}: ${part.title} — ★ ${score.toFixed(1)}`}
                            className="group flex flex-col items-center gap-1.5 shrink-0 w-10 sm:w-12"
                          >
                            <span className="text-[10px] font-black text-zinc-300">{score.toFixed(1)}</span>
                            <div className="w-full h-24 sm:h-28 rounded-lg bg-zinc-800/60 border border-white/5 flex items-end overflow-hidden">
                              <div
                                className={`w-full rounded-b-md ${getEpisodeRatingColor(score)} opacity-90 group-hover:opacity-100 transition-all`}
                                style={{ height: `${heightPct}%` }}
                              />
                            </div>
                            <span className="text-[9px] font-bold text-zinc-500 group-hover:text-white transition-colors">Film {idx + 1}</span>
                          </button>
                        );
                      })}
                  </div>
                  <div className="flex items-center gap-3 text-[9px] font-bold text-zinc-600 uppercase tracking-widest">
                    <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-sm bg-[#dc2626]" /> &lt;5</span>
                    <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-sm bg-[#ca8a04]" /> 6–7</span>
                    <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-sm bg-[#65a30d]" /> 7+</span>
                    <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-sm bg-[#16a34a]" /> 8+</span>
                    <span className="ml-auto normal-case tracking-normal">Click a bar to view movie details</span>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Normal Movie Bar Chart — matching Series and Collections */}
          {!isSeries && activeDetails && movieRatingCategories.length > 0 && (
            <div className="px-6 md:px-12 py-8 w-full select-none border-b border-white/5 animate-fadeIn bg-white/5 backdrop-blur-md">
              <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-5 sm:p-6 flex flex-col gap-4">
                <div className="flex items-baseline justify-between gap-3">
                  <h3 className="text-sm sm:text-base font-black text-white font-['Outfit'] tracking-tight">
                    Ratings Breakdown
                    <span className="ml-2 text-[11px] font-bold text-zinc-500">Categories</span>
                  </h3>
                  <span className="text-[11px] font-bold text-zinc-400">
                    Avg <span className="text-emerald-400">★ {(activeDetails.rating || 8.0).toFixed(1)}</span>
                  </span>
                </div>

                <div className="flex items-end gap-2 sm:gap-4 overflow-x-auto scrollbar-none pb-1 pt-1">
                  {movieRatingCategories.map((cat) => {
                    const heightPct = Math.max(18, Math.min(100, (cat.score / 10) * 100));
                    return (
                      <div
                        key={cat.id}
                        title={`${cat.label} — ★ ${cat.score.toFixed(1)}`}
                        className="group flex flex-col items-center gap-1.5 shrink-0 w-10 sm:w-12"
                      >
                        <span className="text-[10px] font-black text-zinc-300">{cat.score.toFixed(1)}</span>
                        <div className="w-full h-24 sm:h-28 rounded-lg bg-zinc-800/60 border border-white/5 flex items-end overflow-hidden">
                          <div
                            className={`w-full rounded-b-md ${getEpisodeRatingColor(cat.score)} opacity-90 group-hover:opacity-100 transition-all`}
                            style={{ height: `${heightPct}%` }}
                          />
                        </div>
                        <span className="text-[9px] font-bold text-zinc-500 group-hover:text-white transition-colors truncate w-full text-center">
                          {cat.label}
                        </span>
                      </div>
                    );
                  })}
                </div>

                <div className="flex items-center gap-3 text-[9px] font-bold text-zinc-600 uppercase tracking-widest">
                  <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-sm bg-[#dc2626]" /> &lt;5</span>
                  <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-sm bg-[#ca8a04]" /> 6–7</span>
                  <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-sm bg-[#65a30d]" /> 7+</span>
                  <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-sm bg-[#16a34a]" /> 8+</span>
                  <span className="ml-auto normal-case tracking-normal text-zinc-400 font-semibold">
                    Statistical Rating Distribution
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Streaming Services Carousel */}
          <div className="px-6 md:px-12 py-10 w-full flex flex-col gap-4 select-none">
            <h2 className="text-lg sm:text-xl font-black text-white font-['Outfit'] tracking-wide">Streaming Services</h2>
            <div className="relative w-full rounded-3xl bg-gradient-to-r from-teal-900/40 via-black/60 to-amber-900/40 backdrop-blur-2xl border border-white/10 p-6 overflow-hidden">
              <button
                onClick={() => {
                  const el = document.getElementById('streaming-carousel');
                  if (el) el.scrollBy({ left: -300, behavior: 'smooth' });
                }}
                className="absolute left-2 top-1/2 -translate-y-1/2 z-30 w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 backdrop-blur-md border border-white/10 text-white flex items-center justify-center shadow-xl transition-all active:scale-95 cursor-pointer"
                aria-label="Scroll left"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <div id="streaming-carousel" className="flex items-center gap-4 overflow-x-auto scrollbar-none scroll-smooth px-10">
                {['Paramount+', 'Apple TV+', 'Peacock', 'STARZ', 'AMC+', 'Discovery+', 'Crunchyroll'].map((name) => (
                  <div
                    key={name}
                    className="shrink-0 w-36 h-20 rounded-2xl bg-white/5 backdrop-blur-xl border border-white/20 flex items-center justify-center shadow-lg hover:bg-white/10 transition-all"
                  >
                    <span className="text-sm font-bold text-white tracking-wide">{name}</span>
                  </div>
                ))}
              </div>
              <button
                onClick={() => {
                  const el = document.getElementById('streaming-carousel');
                  if (el) el.scrollBy({ left: 300, behavior: 'smooth' });
                }}
                className="absolute right-2 top-1/2 -translate-y-1/2 z-30 w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 backdrop-blur-md border border-white/10 text-white flex items-center justify-center shadow-xl transition-all active:scale-95 cursor-pointer"
                aria-label="Scroll right"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Cast & Crew — single section with two horizontal rows, matching reference */}
          {(castList.length > 0 || crewList.length > 0) && (
          <div className="px-6 md:px-12 py-10 w-full flex flex-col gap-8 border-b border-white/5 select-none bg-white/5 backdrop-blur-md">
            <h2 className="text-lg sm:text-xl font-black text-white font-['Outfit'] tracking-wide">Cast &amp; Crew</h2>
            {castList.length > 0 && (
              <div className="flex flex-col gap-4 relative group/cast">
                <h3 className="text-base sm:text-lg font-black text-white font-['Outfit'] tracking-wide">Cast</h3>
                <div className="relative w-full">
                  <button
                    onClick={() => scrollCastRow('left')}
                    aria-label="Scroll cast left"
                    className="absolute -left-3 top-[52px] -translate-y-1/2 z-30 w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 backdrop-blur-md border border-white/10 text-white flex items-center justify-center shadow-xl transition-all active:scale-95 cursor-pointer"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <div ref={castRowRef} className="flex items-start gap-5 sm:gap-6 overflow-x-auto scrollbar-none py-4 px-3 scroll-smooth bg-white/5 backdrop-blur-md rounded-2xl border border-white/10">
                    {castList.slice(0, 30).map((cast, idx) => (
                      <div
                        key={`cast-${cast.id || cast.name}-${idx}`}
                        onClick={() => onOpenPerson && onOpenPerson(cast.id || cast.name)}
                        className="flex flex-col items-center gap-2.5 shrink-0 w-28 sm:w-32 cursor-pointer group/actor select-none"
                        title={`View ${cast.name}'s profile & filmography`}
                      >
                        <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-full overflow-hidden bg-zinc-800 border border-white/10 group-hover/actor:border-white/30 shadow-lg transition-all">
                          {cast.profileUrl ? (
                            <img src={cast.profileUrl} alt={cast.name} className="w-full h-full object-cover" referrerPolicy="no-referrer" loading="lazy" />
                          ) : (
                            <div className="w-full h-full bg-zinc-700 flex items-center justify-center text-base font-bold text-zinc-300 uppercase">
                              {cast.name.split(' ').map(n => n[0]).join('').slice(0, 2)}
                            </div>
                          )}
                        </div>
                        <div className="text-center w-full">
                          <h4 className="text-[13px] sm:text-sm font-bold text-white leading-tight truncate">{cast.name}</h4>
                          <p className="text-[11px] sm:text-xs text-zinc-400 font-normal mt-0.5 leading-tight line-clamp-2 min-h-[2em]">{cast.character || 'Role'}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                  <button
                    onClick={() => scrollCastRow('right')}
                    aria-label="Scroll cast right"
                    className="absolute -right-3 top-[52px] -translate-y-1/2 z-30 w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 backdrop-blur-md border border-white/10 text-white flex items-center justify-center shadow-xl transition-all active:scale-95 cursor-pointer"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </div>
              </div>
            )}
            {crewList.length > 0 && (
              <div className="flex flex-col gap-4 relative group/crew">
                <h3 className="text-base sm:text-lg font-black text-white font-['Outfit'] tracking-wide">Crew</h3>
                <div className="relative w-full">
                  <button
                    onClick={() => scrollCrewRow('left')}
                    aria-label="Scroll crew left"
                    className="absolute -left-3 top-[52px] -translate-y-1/2 z-30 w-10 h-10 rounded-full bg-zinc-800/90 hover:bg-zinc-700 border border-white/10 text-white hidden group-hover/crew:flex items-center justify-center shadow-xl transition-all active:scale-95 cursor-pointer"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <div ref={crewRowRef} className="flex items-start gap-5 sm:gap-6 overflow-x-auto scrollbar-none py-2 px-1 scroll-smooth">
                    {crewList.slice(0, 30).map((crew, idx) => (
                      <div
                        key={`crew-${crew.id || crew.name}-${idx}`}
                        onClick={() => onOpenPerson && onOpenPerson(crew.id || crew.name)}
                        className="flex flex-col items-center gap-2.5 shrink-0 w-28 sm:w-32 cursor-pointer group/member select-none"
                        title={`View ${crew.name}'s profile & credits`}
                      >
                        <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-full overflow-hidden bg-zinc-800 border border-white/10 group-hover/member:border-white/30 shadow-lg transition-all">
                          {crew.profileUrl ? (
                            <img src={crew.profileUrl} alt={crew.name} className="w-full h-full object-cover" referrerPolicy="no-referrer" loading="lazy" />
                          ) : (
                            <div className="w-full h-full bg-zinc-700 flex items-center justify-center text-base font-bold text-zinc-300 uppercase">
                              {crew.name.split(' ').map(n => n[0]).join('').slice(0, 2)}
                            </div>
                          )}
                        </div>
                        <div className="text-center w-full">
                          <h4 className="text-[13px] sm:text-sm font-bold text-white leading-tight truncate">{crew.name}</h4>
                          <p className="text-[11px] sm:text-xs text-zinc-400 font-normal mt-0.5 leading-tight line-clamp-2 min-h-[2em]">{crew.job || crew.department || 'Crew'}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                  <button
                    onClick={() => scrollCrewRow('right')}
                    aria-label="Scroll crew right"
                    className="absolute -right-3 top-[52px] -translate-y-1/2 z-30 w-10 h-10 rounded-full bg-zinc-800/90 hover:bg-zinc-700 border border-white/10 text-white hidden group-hover/crew:flex items-center justify-center shadow-xl transition-all active:scale-95 cursor-pointer"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </div>
              </div>
            )}
          </div>
          )}

          {/* Trailers & Extras — same API list for movies AND series */}
          {unifiedVideos.length > 0 && (
            <div className="px-6 md:px-12 py-10 w-full flex flex-col gap-4">
              <h2 className="text-lg font-black text-white font-['Outfit'] tracking-wide">Trailers & Extras</h2>
              <div className="flex items-stretch gap-4 overflow-x-auto scrollbar-none py-2">
                {unifiedVideos.slice(0, 12).map((video, idx) => (
                  <button
                    key={video.id}
                    onClick={() => setActiveLightbox({ type: 'video', url: video.url, title: video.name, index: idx, list: unifiedVideos })}
                    className="group relative w-72 aspect-video rounded-xl overflow-hidden bg-zinc-900 border border-white/10 shrink-0 text-left hover:border-white/25 transition-all"
                  >
                    {video.thumbnail ? (
                      <img src={video.thumbnail} alt={video.name} className="w-full h-full object-cover filter brightness-[0.75] group-hover:brightness-[0.9] group-hover:scale-105 transition-all duration-500" referrerPolicy="no-referrer" loading="lazy" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-xs font-bold text-zinc-500">{video.name}</div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent" />
                    <div className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-full bg-black/70 border border-white/15 text-[9px] font-black uppercase tracking-widest text-zinc-200 backdrop-blur-md">
                      {video.type}
                    </div>
                    <div className="absolute inset-0 flex items-center justify-center">
                      <div className="w-11 h-11 rounded-full bg-[#E50914] flex items-center justify-center text-white shadow-xl group-hover:scale-110 transition-transform">
                        <Play className="w-4 h-4 fill-current ml-0.5" />
                      </div>
                    </div>
                    <div className="absolute bottom-2.5 left-3 right-3">
                      <p className="text-[11px] font-black text-white leading-snug line-clamp-2 drop-shadow">{video.name}</p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Posters — same API list for movies AND series */}
          {unifiedPosters.length > 0 && (
            <div className="px-6 md:px-12 py-10 w-full flex flex-col gap-4">
              <h2 className="text-lg font-black text-white font-['Outfit'] tracking-wide">Posters</h2>
              <div className="flex items-center gap-4 overflow-x-auto scrollbar-none py-2">
                {unifiedPosters.slice(0, 12).map((img, i) => (
                  <button
                    key={`poster-${i}`}
                    onClick={() => setActiveLightbox({ type: 'image', url: img, title: `Poster ${i + 1}`, index: i, list: unifiedPosters })}
                    className="w-36 sm:w-44 aspect-[2/3] rounded-xl overflow-hidden bg-zinc-900 border border-white/10 hover:border-white/30 shrink-0 cursor-pointer transition-all hover:scale-[1.03]"
                  >
                    <img src={img} alt={`Poster ${i + 1}`} className="w-full h-full object-cover" referrerPolicy="no-referrer" loading="lazy" />
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Photos — same API list for movies AND series */}
          {unifiedBackdrops.length > 0 && (
            <div className="px-6 md:px-12 py-10 w-full flex flex-col gap-4">
              <h2 className="text-lg font-black text-white font-['Outfit'] tracking-wide">Photos</h2>
              <div className="flex items-center gap-4 overflow-x-auto scrollbar-none py-2">
                {unifiedBackdrops.slice(0, 12).map((img, i) => (
                  <button
                    key={`photo-${i}`}
                    onClick={() => setActiveLightbox({ type: 'image', url: img, title: `Photo ${i + 1}`, index: i, list: unifiedBackdrops })}
                    className="w-64 aspect-video rounded-xl overflow-hidden bg-zinc-900 border border-white/10 hover:border-white/30 shrink-0 cursor-pointer transition-all hover:scale-[1.03]"
                  >
                    <img src={img} alt={`Photo ${i + 1}`} className="w-full h-full object-cover" referrerPolicy="no-referrer" loading="lazy" />
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Reviews — horizontal row matching reference */}
          <div className="px-6 md:px-12 py-10 w-full flex flex-col gap-4 select-none group/reviews">
            <div className="flex items-baseline gap-2">
              <h2 className="text-lg sm:text-xl font-black text-white font-['Outfit']">Reviews</h2>
              <span className="text-sm text-zinc-600 font-bold">{reviews.length > 0 ? reviews.length : ''}</span>
            </div>
            {reviews.length > 0 ? (
              <div className="relative w-full">
                {showReviewsLeft && (
                  <button
                    onClick={() => scrollReviewsRow('left')}
                    aria-label="Scroll reviews left"
                    className="absolute -left-1 sm:-left-3 top-1/2 -translate-y-1/2 z-30 w-10 h-10 rounded-full bg-zinc-800/90 hover:bg-zinc-700 border border-white/10 text-white hidden group-hover/reviews:flex items-center justify-center shadow-xl transition-all active:scale-95"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                )}
                <div
                  ref={reviewsRowRef}
                  onScroll={checkReviewsRowScroll}
                  className="flex items-stretch gap-4 overflow-x-auto scrollbar-none py-2 px-1 scroll-smooth w-full"
                >
                  {reviews.map((rev) => {
                    const initial = (rev.author?.trim()?.charAt(0) || 'A').toUpperCase();
                    return (
                      <article
                        key={rev.id}
                        className="relative shrink-0 w-[300px] sm:w-[360px] rounded-2xl bg-[#121214] border border-white/10 p-5 flex flex-col gap-3 shadow-[0_8px_32px_rgba(0,0,0,0.4)]"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-2.5 min-w-0">
                            {rev.avatarUrl ? (
                              <img src={rev.avatarUrl} alt={rev.author} className="w-9 h-9 rounded-full object-cover bg-zinc-700 shrink-0" referrerPolicy="no-referrer" loading="lazy" />
                            ) : (
                              <div className="w-9 h-9 rounded-full bg-zinc-700/80 flex items-center justify-center text-sm font-black text-zinc-200 shrink-0">
                                {initial}
                              </div>
                            )}
                            <div className="flex flex-col leading-tight min-w-0">
                              <span className="text-[13px] font-bold text-white truncate max-w-[150px]">{rev.author}</span>
                              {rev.date && <span className="text-[11px] text-zinc-500 font-medium mt-0.5">{rev.date}</span>}
                            </div>
                          </div>
                          {typeof rev.rating === 'number' && (
                            <div className="flex items-center gap-1 px-2 py-1 rounded-full bg-zinc-800/90 border border-white/10 text-[11px] font-black text-white shrink-0">
                              <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                              <span>{Number.isInteger(rev.rating) ? rev.rating : rev.rating.toFixed(1)}</span>
                            </div>
                          )}
                        </div>
                        <div className="relative">
                          <span className="pointer-events-none absolute -top-1 right-1 text-zinc-700/60 text-4xl leading-none font-black select-none">”</span>
                          <p className="text-[13px] text-zinc-300/90 leading-relaxed font-normal line-clamp-[7]">
                            {rev.content}
                          </p>
                        </div>
                      </article>
                    );
                  })}
                </div>
                <button
                  onClick={() => scrollReviewsRow('right')}
                  aria-label="Scroll reviews right"
                  className="absolute -right-1 sm:-right-3 top-1/2 -translate-y-1/2 z-30 w-10 h-10 rounded-full bg-zinc-800/90 hover:bg-zinc-700 border border-white/10 text-white hidden group-hover/reviews:flex items-center justify-center shadow-xl transition-all active:scale-95"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </div>
            ) : (
              <div className="rounded-2xl bg-[#121214] border border-white/10 p-8 text-center text-xs text-zinc-500 font-medium">
                No reviews yet for this title.
              </div>
            )}
          </div>

          {/* More to Watch — full-width home-style row */}
          {recommendations.length > 0 && (
            <div className="px-6 md:px-12 py-10 w-full flex flex-col gap-2.5 select-none group/row">
              {/* Row header — Trailers & Extras style with Reviews count badge */}
              <div className="flex items-center justify-between">
                <h2 className="text-lg sm:text-xl font-bold text-white font-['Outfit'] tracking-tight flex items-center gap-2 cursor-default">
                  <span>More to Watch</span>
                  <span className="text-xs text-zinc-500 font-bold">{recommendations.length}</span>
                  <ChevronRight className="w-4 h-4 text-slate-400 group-hover/row:text-white transition-all group-hover/row:translate-x-0.5" />
                </h2>
                <span className="hidden sm:block text-[10px] font-bold uppercase tracking-widest text-zinc-600">
                  {activeDetails?.type === 'series' ? 'Similar Series' : 'Similar Titles'}
                </span>
              </div>

              <div className="relative w-full">
                {/* Left circular arrow — Reviews-row inspiration */}
                {showMoreLeft && (
                  <button
                    onClick={() => scrollMoreRow('left')}
                    aria-label="Scroll left"
                    className="absolute left-0 top-[38%] -translate-y-1/2 z-30 w-10 h-10 rounded-full bg-zinc-900/90 hover:bg-zinc-800 border border-white/10 backdrop-blur-md text-white hidden group-hover/row:flex items-center justify-center shadow-xl transition-all active:scale-95"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                )}

                <div
                  ref={moreRowRef}
                  onScroll={checkMoreRowScroll}
                  className="flex items-start gap-3 sm:gap-4 overflow-x-auto scrollbar-none py-2 px-1 scroll-smooth w-full"
                >
                  {recommendations.slice(0, 16).map((item, idx) => {
                    const isSaved = checkItemSaved(item.id);
                    const thumb = item.banner || (item as any).backdrop || item.poster;
                    return (
                      <div
                        key={`${item.id}-${idx}`}
                        onClick={() => {
                          if (onOpenDetails) onOpenDetails(item);
                          else onPlay(item);
                        }}
                        className="group/card relative shrink-0 cursor-pointer transition-all duration-300 select-none w-[230px] sm:w-[280px] lg:w-[310px]"
                      >
                        {/* Landscape card — exact home-row size + Trailers-card polish */}
                        <div className="relative w-full aspect-[16/9] overflow-hidden bg-[#121212] rounded-lg shadow-[0_4px_12px_rgba(0,0,0,0.5)] border border-white/5 transition-all duration-300 group-hover/card:scale-[1.03] group-hover/card:shadow-[0_12px_24px_rgba(0,0,0,0.8)] group-hover/card:border-white/20">
                          {thumb ? (
                            <img
                              src={thumb}
                              alt={item.title}
                              className="w-full h-full object-cover object-center filter brightness-[0.95] group-hover/card:brightness-[0.7] transition-all duration-500"
                              loading="lazy"
                              referrerPolicy="no-referrer"
                              onError={(e) => {
                                const t = e.currentTarget;
                                t.src = 'https://images.unsplash.com/photo-1594909122845-11baa439b7bf?w=600&auto=format&fit=crop&q=80';
                              }}
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-xs font-black text-zinc-600 text-center px-4">{item.title}</div>
                          )}

                          {/* Type badge — top-left */}
                          <div className="absolute top-2 left-2 z-10">
                            <span className="text-[9px] font-extrabold bg-black/70 backdrop-blur-md border border-white/15 text-zinc-200 px-2 py-0.5 rounded-full uppercase tracking-widest">
                              {item.type}
                            </span>
                          </div>

                          {/* Rating pill — Reviews-row inspiration, always visible */}
                          {typeof item.rating === 'number' && (
                            <div className="absolute top-2 right-2 z-10 flex items-center gap-1 px-2 py-0.5 bg-amber-400/10 text-amber-300 border border-amber-300/20 font-black rounded-full text-[10px] backdrop-blur-md">
                              <Star className="w-2.5 h-2.5 fill-current" />
                              <span>{item.rating.toFixed(1)}</span>
                            </div>
                          )}

                          <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent opacity-60 group-hover/card:opacity-100 transition-opacity duration-300" />

                          {/* Center play — Trailers & Extras inspiration */}
                          <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover/card:opacity-100 transition-opacity duration-300 z-10">
                            <div
                              onClick={(e) => { e.stopPropagation(); onPlay(item); }}
                              className="w-11 h-11 rounded-full bg-[#E50914] flex items-center justify-center text-white shadow-xl hover:scale-110 active:scale-95 transition-transform cursor-pointer"
                              title="Watch Now"
                            >
                              <Play className="w-4 h-4 fill-current ml-0.5" />
                            </div>
                          </div>

                          {/* Home-row hover action panel */}
                          <div className="absolute inset-x-0 bottom-0 p-3 flex items-center justify-between opacity-0 group-hover/card:opacity-100 transition-opacity duration-300 z-20">
                            <div className="flex items-center gap-1.5">
                              <button
                                onClick={(e) => { e.stopPropagation(); onPlay(item); }}
                                className="w-7 h-7 rounded-full bg-white hover:bg-slate-200 text-black flex items-center justify-center shadow transition-transform hover:scale-110 active:scale-95"
                                title="Watch Now"
                              >
                                <Play className="w-3.5 h-3.5 fill-black ml-0.5" />
                              </button>
                              <button
                                onClick={(e) => { e.stopPropagation(); onToggleWatchlist(item); }}
                                className={`w-7 h-7 rounded-full flex items-center justify-center border transition-transform hover:scale-110 active:scale-95 ${
                                  isSaved
                                    ? 'bg-[#E50914] border-[#E50914] text-white'
                                    : 'bg-black/40 border-white/30 text-white hover:bg-black/60'
                                }`}
                                title={isSaved ? 'Remove from Watchlist' : 'Add to Watchlist'}
                              >
                                {isSaved ? <Check className="w-3.5 h-3.5 stroke-[3px]" /> : <Plus className="w-3.5 h-3.5" />}
                              </button>
                            </div>
                            <button
                              onClick={(e) => { e.stopPropagation(); if (onOpenDetails) onOpenDetails(item); else onPlay(item); }}
                              className="w-7 h-7 rounded-full bg-black/40 border border-white/30 hover:border-white/60 text-white flex items-center justify-center transition-transform hover:scale-110 active:scale-95"
                              title="Open Details"
                            >
                              <ChevronDown className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        {/* Persistent title + meta below — Trailers & Extras inspiration */}
                        <div className="flex flex-col gap-0.5 mt-2 px-0.5">
                          <h4 className="text-[11px] sm:text-xs font-black text-white truncate font-['Outfit'] group-hover/card:text-red-400 transition-colors" title={item.title}>
                            {item.title}
                          </h4>
                          <div className="flex items-center gap-1.5 text-[10px] font-bold text-zinc-500">
                            <span className="text-emerald-400">98% Match</span>
                            {item.year && <span>{item.year}</span>}
                            <span className="capitalize">{item.type}</span>
                            <span className="border border-white/20 px-1 py-[1px] rounded-[3px] text-[8px] tracking-wide scale-90 text-slate-300">HD</span>
                            {typeof item.rating === 'number' && (
                              <span className="text-emerald-400">★ {item.rating.toFixed(1)}</span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Right circular arrow — Reviews-row inspiration */}
                <button
                  onClick={() => scrollMoreRow('right')}
                  aria-label="Scroll right"
                  className="absolute right-0 top-[38%] -translate-y-1/2 z-30 w-10 h-10 rounded-full bg-zinc-900/90 hover:bg-zinc-800 border border-white/10 backdrop-blur-md text-white hidden group-hover/row:flex items-center justify-center shadow-xl transition-all active:scale-95"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </div>
            </div>
          )}
        </div>
      ) : null}
    </div>

    {/* Portaled Hero Action Sheet / Power Menu for Main Title (Series / Collection / Movie) */}
    {activeDetails && (
      <HeroMediaActionSheet
        isOpen={showHeroMenu}
        onClose={() => { setShowHeroMenu(false); setHeroMenuAnchor(null); }}
        anchor={heroMenuAnchor}
        title={activeDetails.title}
        subtitle={
          isSeries
            ? `Series · ${activeDetails.year || ''}`
            : filteredCollection
            ? `Collection · ${filteredCollection.parts.length} Films`
            : `Movie · ${activeDetails.year || ''}`
        }
        poster={activeDetails.poster || activeDetails.banner}
        mediaType={isSeries ? 'series' : filteredCollection ? 'collection' : 'movie'}
        isWatched={isTitleWatched}
        onToggleWatched={handleToggleTitleWatched}
        onOpenAddToList={() => {
          setShowHeroMenu(false);
          setShowAddToListPopup(true);
        }}
        onPlay={() => {
          if (isSeries && currentEpisodesList[0]) onPlay(activeDetails, currentEpisodesList[0]);
          else onPlay(activeDetails);
          setShowHeroMenu(false);
        }}
        playLabel={isSeries ? 'Play Series' : filteredCollection ? 'Play Collection' : 'Play Movie'}
        rating={selectedRate}
        onRate={persistRate}
        onShare={handleShare}
      />
    )}

    {/* Portaled Item Action Sheet for Selected Episode */}
    {activeEpisode && (
      <ItemActionSheet
        isOpen={!!activeEpisode}
        onClose={() => { setActiveEpisodeMenuId(null); setEpisodeMenuAnchor(null); }}
        anchor={episodeMenuAnchor}
        title={activeEpisode.title}
        subtitle={`Season ${activeSeason} · Episode ${activeEpisode.episodeNumber || activeEpisode.number}${activeEpisode.duration ? ` · ${activeEpisode.duration}` : ''}`}
        poster={activeEpisode.thumbnail || activeEpisode.still || heroImage}
        isWatched={!!watchedEpisodes[activeEpisodeMenuId!]}
        onPlay={() => {
          activeDetails && onPlay(activeDetails, activeEpisode);
          setActiveEpisodeMenuId(null);
        }}
        playLabel="Play Episode"
        onToggleWatched={() => handleToggleWatched(activeEpisodeMenuId!)}
        onMarkTillHereWatched={() => handleMarkTillHereWatchedEpisode(activeEpisodeMenuId!)}
      />
    )}

    {/* Portaled Item Action Sheet for Selected Collection Part */}
    {activeCollectionPart && (
      <ItemActionSheet
        isOpen={!!activeCollectionPart}
        onClose={() => { setActiveCollectionMenuId(null); setCollectionMenuAnchor(null); }}
        anchor={collectionMenuAnchor}
        title={activeCollectionPart.title}
        subtitle={`Film · ${activeCollectionPart.year || ''}${activeCollectionPart.rating ? ` · ★ ${activeCollectionPart.rating.toFixed(1)}` : ''}`}
        poster={activeCollectionPart.poster || activeCollectionPart.banner}
        isWatched={!!watchedTitles[activeCollectionPart.id]}
        onPlay={() => {
          onPlay(activeCollectionPart);
          setActiveCollectionMenuId(null);
        }}
        playLabel="Play Movie"
        onToggleWatched={() => handleToggleMovieWatched(activeCollectionPart.id)}
        onMarkTillHereWatched={() => handleMarkTillHereWatchedCollection(activeCollectionPart.id)}
      />
    )}

    {/* Floating Toast Notification */}
    {toastMessage && createPortal(
      <div className="fixed bottom-8 left-1/2 -translate-x-1/2 z-[9999] bg-[#181514]/95 backdrop-blur-2xl border border-white/20 px-5 py-3 rounded-2xl shadow-[0_10px_30px_rgba(0,0,0,0.8)] text-white text-xs sm:text-sm font-bold flex items-center gap-2.5 animate-fadeIn">
        <div className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
          <Check className="w-3.5 h-3.5 stroke-[3]" />
        </div>
        <span>{toastMessage}</span>
      </div>,
      document.body
    )}

    {/* Glassmorphic Media Lightbox Popup Modal — Portaled to Body */}
    {activeLightbox && createPortal(
      <div
        onClick={() => setActiveLightbox(null)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') handleNextLightbox();
          if (e.key === 'ArrowLeft') handlePrevLightbox();
          if (e.key === 'Escape') setActiveLightbox(null);
        }}
        tabIndex={0}
        className="fixed inset-0 w-screen h-screen z-[9999] bg-black/90 backdrop-blur-md flex items-center justify-center p-4 sm:p-6 outline-none animate-fadeIn"
      >
        {/* Close button at top right */}
        <button
          onClick={() => setActiveLightbox(null)}
          className="absolute top-6 right-6 z-[100] w-12 h-12 rounded-full bg-[#181514]/80 hover:bg-[#181514]/95 border border-white/20 text-white flex items-center justify-center transition-all active:scale-90 shadow-2xl cursor-pointer"
          aria-label="Close"
        >
          <X className="w-6 h-6" />
        </button>

        {/* Navigation Controls */}
        {activeLightbox.list && activeLightbox.list.length > 1 && (
          <>
            <button
              onClick={handlePrevLightbox}
              className="absolute left-6 top-1/2 -translate-y-1/2 z-[100] w-14 h-14 rounded-full bg-black/30 hover:bg-black/60 border border-white/5 text-white hidden sm:flex items-center justify-center transition-all active:scale-90 hover:scale-110"
            >
              <ChevronLeft className="w-8 h-8" />
            </button>
            <button
              onClick={handleNextLightbox}
              className="absolute right-6 top-1/2 -translate-y-1/2 z-[100] w-14 h-14 rounded-full bg-black/30 hover:bg-black/60 border border-white/5 text-white hidden sm:flex items-center justify-center transition-all active:scale-90 hover:scale-110"
            >
              <ChevronRight className="w-8 h-8" />
            </button>

            {/* Pagination Indicators */}
            <div className="absolute bottom-10 left-1/2 -translate-x-1/2 z-[100] flex items-center gap-2">
              {activeLightbox.list.slice(0, 15).map((_, i) => (
                <div
                  key={i}
                  className={`h-1.5 rounded-full transition-all duration-300 ${i === activeLightbox.index ? 'w-8 bg-[#E50914]' : 'w-1.5 bg-white/20'}`}
                />
              ))}
              {activeLightbox.list.length > 15 && <span className="text-[10px] text-zinc-500 font-black">+</span>}
            </div>
          </>
        ) }

        <div
          onClick={(e) => e.stopPropagation()}
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          className="relative max-w-5xl w-full bg-transparent flex items-center justify-center max-h-[85vh] p-4 animate-scaleUp"
        >
          {activeLightbox.type === 'image' ? (
            <img
              src={activeLightbox.url}
              alt=""
              className="max-h-[85vh] max-w-full w-auto h-auto object-contain rounded-lg shadow-2xl"
              referrerPolicy="no-referrer"
            />
          ) : (
            <div className="w-full aspect-video max-h-[80vh] rounded-lg overflow-hidden bg-black shadow-2xl border border-white/5">
              <iframe
                src={(() => {
                  const url = activeLightbox.url;
                  if (!url) return '';
                  // convert watch URL to embed URL
                  const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|\&v=)([^#\&\?]*).*/;
                  const match = url.match(regExp);
                  if (match && match[2].length === 11) {
                    return `https://www.youtube.com/embed/${match[2]}?autoplay=1&rel=0&showinfo=0&modestbranding=1`;
                  }
                  return url;
                })()}
                title="Video"
                className="w-full h-full border-0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            </div>
          )}
        </div>
      </div>,
      document.body
    )}
  </>
);
};

export default DetailsRoute;
