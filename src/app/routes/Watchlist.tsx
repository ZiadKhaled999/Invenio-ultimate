import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { WatchlistCard } from '../components/WatchlistCard.js';
import { CreateListModal } from '../components/CreateListModal.js';
import { ManageListVisibilityModal } from '../components/ManageListVisibilityModal.js';
import { buildPublicListUrl, type ApiResult } from '../lib/listsApi.js';
import {
  Plus,
  ArrowLeft,
  Pencil,
  Trash2,
  Check,
  X,
  MoreHorizontal,
  Copy,
  Globe,
  Snowflake,
  ExternalLink,
  ChevronUp,
  ChevronDown,
  Repeat,
  Loader2,
} from 'lucide-react';
import type { MediaItem, MediaList } from '../types.js';
import { useTranslation } from '../i18n/index.js';

interface WatchlistRouteProps {
  watchlist: MediaItem[];
  /** Whose watchlist this is — every profile has its own. */
  profileName?: string;
  /** Active profile's avatar SVG / URI */
  profileAvatar?: string;
  /** Whether the active profile is a Kids profile */
  isKids?: boolean;
  /** Active profile ID */
  activeProfileId?: string | null;
  onPlay: (item: MediaItem) => void;
  onOpenDetails: (item: MediaItem) => void;
  onToggleWatchlist: (item: MediaItem) => void;
  isInWatchlist: (id: string) => boolean;
  /** User's custom lists — 100% server-authoritative in React state. */
  lists?: MediaList[];
  listsLoading?: boolean;
  /** Function to get items in a specific list (independent snapshots). */
  getItemsInList?: (listId: string) => MediaItem[];
  createNewList?: (
    name: string,
    opts?: { isPublic?: boolean; initialItem?: MediaItem },
  ) => Promise<ApiResult<MediaList>>;
  setListVisibility?: (
    listId: string,
    isPublic: boolean,
    confirmName?: string,
  ) => Promise<ApiResult<MediaList>>;
  deleteListById?: (listId: string) => Promise<ApiResult<MediaList[]>>;
  renameListById?: (listId: string, name: string) => Promise<ApiResult<MediaList[]>>;
  removeItemFromListById?: (listId: string, itemId: string) => Promise<ApiResult<MediaList[]>>;
  reorderListItemsById?: (listId: string, orderedItems: MediaItem[]) => Promise<ApiResult<MediaList[]>>;
  refreshListStatsById?: (
    listId: string,
  ) => Promise<ApiResult<{ remixCount: number; isPublic: boolean; isFrozen: boolean }>>;
  onOpenSharedSlug?: (slug: string) => void;
}

type ViewMode = 'large-grid' | 'wide-covers' | 'compact';
type FilterType = 'all' | 'movie' | 'series';
type SortOption = 'added' | 'title' | 'year';

const listCount = (list: MediaList): number =>
  Array.isArray(list.items) && list.items.length > 0
    ? list.items.length
    : (list.itemIds?.length ?? 0);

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

const ThreeStripeHandleIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.2"
    strokeLinecap="round"
    className={className}
  >
    <line x1="4" y1="7" x2="20" y2="7" />
    <line x1="4" y1="12" x2="20" y2="12" />
    <line x1="4" y1="17" x2="20" y2="17" />
  </svg>
);

export const WatchlistRoute: React.FC<WatchlistRouteProps> = ({
  watchlist,
  profileName,
  isKids = false,
  activeProfileId,
  onPlay,
  onOpenDetails,
  onToggleWatchlist,
  lists = [],
  listsLoading = false,
  getItemsInList,
  createNewList,
  setListVisibility,
  deleteListById,
  renameListById,
  removeItemFromListById,
  reorderListItemsById,
  refreshListStatsById,
  onOpenSharedSlug,
}) => {
  const { t } = useTranslation();
  const [viewMode, setViewMode] = useState<ViewMode>('large-grid');
  const [filterType, setFilterType] = useState<FilterType>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortBy, setSortBy] = useState<SortOption>('added');
  const [selectedProviderFilter, setSelectedProviderFilter] = useState<string>('all');

  // Your Lists section state
  const [openListId, setOpenListId] = useState<string | null>(null);
  const [showNewListForm, setShowNewListForm] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [showManageModal, setShowManageModal] = useState(false);
  const [isDeletingList, setIsDeletingList] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [isRenaming, setIsRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState('');
  const [listActionError, setListActionError] = useState<string | null>(null);

  // Drag-and-drop reorder state inside an open list
  const [dragItems, setDragItems] = useState<MediaItem[] | null>(null);
  const [draggingItemId, setDraggingItemId] = useState<string | null>(null);
  const dragItemsRef = useRef<MediaItem[] | null>(null);
  const dragStartOrderRef = useRef<string[]>([]);
  const itemCardRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  // Filter & Sort logic — watchlist only, never filtered by list.
  const filteredItems = useMemo(() => {
    let result: MediaItem[] = [...watchlist];

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          item.provider?.toLowerCase().includes(q) ||
          item.overview?.toLowerCase().includes(q)
      );
    }

    if (filterType !== 'all') {
      result = result.filter((item) => item.type === filterType);
    }

    if (selectedProviderFilter !== 'all') {
      result = result.filter((item) => item.provider === selectedProviderFilter);
    }

    if (sortBy === 'title') {
      result.sort((a, b) => a.title.localeCompare(b.title));
    } else if (sortBy === 'year') {
      result.sort((a, b) => (b.year || 0) - (a.year || 0));
    }

    return result;
  }, [watchlist, searchQuery, filterType, selectedProviderFilter, sortBy]);

  // Counts for statistics
  const movieCount = watchlist.filter((i) => i.type === 'movie').length;
  const seriesCount = watchlist.filter((i) => i.type === 'series').length;

  const openList = openListId ? lists.find((l) => l.id === openListId) ?? null : null;
  const serverListItems = useMemo(
    () => (openList && getItemsInList ? getItemsInList(openList.id) : []),
    [openList, getItemsInList]
  );
  const displayedListItems = dragItems ?? serverListItems;

  // Reset drag state if open list changes
  useEffect(() => {
    setDragItems(null);
    dragItemsRef.current = null;
    setDraggingItemId(null);
    setListActionError(null);
  }, [openListId]);

  // Author-only remix counter refresh: on open, window focus, and 60s light polling
  useEffect(() => {
    if (!openList || !refreshListStatsById) return;
    const isAuthor = !openList.authorProfileId || openList.authorProfileId === activeProfileId;
    if (!isAuthor || !openList.isPublic) return;

    void refreshListStatsById(openList.id);

    const onFocus = () => {
      void refreshListStatsById(openList.id);
    };
    window.addEventListener('focus', onFocus);
    const interval = window.setInterval(() => {
      void refreshListStatsById(openList.id);
    }, 60_000);

    return () => {
      window.removeEventListener('focus', onFocus);
      window.clearInterval(interval);
    };
  }, [openList?.id, openList?.isPublic, openList?.authorProfileId, activeProfileId, refreshListStatsById]);

  const handleRenameSave = async () => {
    const name = renameValue.trim();
    if (openList && name && renameListById && !openList.isFrozen) {
      const res = await renameListById(openList.id, name);
      if (!res.ok && res.error) {
        setListActionError(res.error);
      }
    }
    setIsRenaming(false);
  };

  const handleCopyShareUrl = async () => {
    if (!openList?.shareSlug) return;
    try {
      await navigator.clipboard.writeText(buildPublicListUrl(openList.shareSlug));
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      /* ignore */
    }
  };

  const commitReorder = useCallback(
    async (nextItems: MediaItem[]) => {
      if (!openList || !reorderListItemsById || openList.isFrozen) return;
      const res = await reorderListItemsById(openList.id, nextItems);
      if (!res.ok && res.error) {
        setListActionError(res.error);
      }
    },
    [openList, reorderListItemsById]
  );

  const handleMoveItemStep = useCallback(
    async (idx: number, delta: -1 | 1) => {
      if (!openList || openList.isFrozen) return;
      const targetIdx = idx + delta;
      if (targetIdx < 0 || targetIdx >= serverListItems.length) return;
      const next = [...serverListItems];
      const [moved] = next.splice(idx, 1);
      next.splice(targetIdx, 0, moved);
      await commitReorder(next);
    },
    [openList, serverListItems, commitReorder]
  );

  const handleDragHandlePointerDown = (e: React.PointerEvent<HTMLButtonElement>, itemId: string) => {
    if (!openList || openList.isFrozen || !reorderListItemsById) return;
    e.preventDefault();
    e.stopPropagation();

    const initial = [...serverListItems];
    dragItemsRef.current = initial;
    dragStartOrderRef.current = initial.map((m) => m.id);
    setDragItems(initial);
    setDraggingItemId(itemId);

    const onPointerMove = (ev: PointerEvent) => {
      const current = dragItemsRef.current;
      if (!current) return;
      const fromIdx = current.findIndex((m) => m.id === itemId);
      if (fromIdx === -1) return;

      let targetIdx = fromIdx;
      let bestDist = Infinity;
      for (let i = 0; i < current.length; i++) {
        const el = itemCardRefs.current.get(current[i].id);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (
          ev.clientX >= rect.left &&
          ev.clientX <= rect.right &&
          ev.clientY >= rect.top &&
          ev.clientY <= rect.bottom
        ) {
          targetIdx = i;
          bestDist = 0;
          break;
        }
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const dist = Math.hypot(ev.clientX - cx, ev.clientY - cy);
        if (dist < bestDist) {
          bestDist = dist;
          targetIdx = i;
        }
      }

      if (targetIdx !== fromIdx) {
        const next = [...current];
        const [moved] = next.splice(fromIdx, 1);
        next.splice(targetIdx, 0, moved);
        dragItemsRef.current = next;
        setDragItems(next);
      }
    };

    const cleanupAndCommit = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', cleanupAndCommit);
      window.removeEventListener('pointercancel', cleanupAndCommit);

      const finalOrder = dragItemsRef.current;
      setDraggingItemId(null);
      setDragItems(null);
      dragItemsRef.current = null;

      if (finalOrder) {
        const changed =
          finalOrder.length === dragStartOrderRef.current.length &&
          finalOrder.some((m, idx) => m.id !== dragStartOrderRef.current[idx]);
        if (changed) {
          void commitReorder(finalOrder);
        }
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', cleanupAndCommit);
    window.addEventListener('pointercancel', cleanupAndCommit);
  };

  // ---- Full detail view for one list (folder opened) ----
  if (openList) {
    const isFrozen = Boolean(openList.isFrozen);
    const isPublic = Boolean(openList.isPublic);
    const isAuthorProfile = !openList.authorProfileId || openList.authorProfileId === activeProfileId;

    return (
      <div className="w-full px-4 sm:px-8 md:px-12 lg:px-16 xl:px-20 pt-4 sm:pt-6 pb-20 font-['Plus_Jakarta_Sans',sans-serif]" data-testid="watchlist-list-detail">
        {/* Back navigation */}
        <div className="mb-6 flex items-center justify-between">
          <button
            onClick={() => { setOpenListId(null); setIsRenaming(false); }}
            className="flex items-center gap-2 text-xs font-bold tracking-wider text-slate-200 hover:text-white bg-white/10 hover:bg-white/20 border border-white/15 px-4 py-2 rounded-full transition-all active:scale-95 cursor-pointer shadow-md group"
          >
            <ArrowLeft className="w-4 h-4 group-hover:-translate-x-0.5 transition-transform text-[#E50914]" />
            <span>{t('watchlist.back_to_watchlist')}</span>
          </button>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 mb-8 border-b border-slate-800/60 pb-6">
          <div className="flex items-start gap-4">
            <div className="w-14 h-14 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center text-slate-300 shrink-0 relative">
              <FolderIcon className="w-7 h-7" />
              {isPublic && (
                <span className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-[#E50914] border-2 border-black flex items-center justify-center text-white">
                  <Globe className="w-3 h-3" />
                </span>
              )}
            </div>
            <div>
              {isRenaming && !isFrozen ? (
                <div className="flex items-center gap-2">
                  <input
                    value={renameValue}
                    onChange={(e) => setRenameValue(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') void handleRenameSave(); if (e.key === 'Escape') setIsRenaming(false); }}
                    className="bg-zinc-900 border border-white/15 rounded-xl px-3 py-1.5 text-white text-lg font-black font-['Outfit'] focus:outline-none focus:border-red-500"
                    autoFocus
                  />
                  <button onClick={() => void handleRenameSave()} className="p-2 rounded-full bg-white text-black hover:bg-slate-200 cursor-pointer" title={t('common.save')}>
                    <Check className="w-4 h-4" />
                  </button>
                  <button onClick={() => setIsRenaming(false)} className="p-2 rounded-full bg-white/10 text-white hover:bg-white/20 cursor-pointer" title={t('common.cancel')}>
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <h1 className="text-3xl sm:text-4xl font-black text-white font-['Outfit'] tracking-tight flex flex-wrap items-center gap-3">
                  <span>{openList.name}</span>
                  {renameListById && !isFrozen && (
                    <button
                      onClick={() => { setRenameValue(openList.name); setIsRenaming(true); }}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                      title={t('lists.rename')}
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                  )}
                </h1>
              )}

              <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm text-slate-400 mt-2">
                <span>
                  {displayedListItems.length} {displayedListItems.length === 1 ? t('watchlist.title_noun') : t('watchlist.title_noun_plural')} {t('watchlist.in_this_list')}
                </span>
                <span className="text-slate-600">•</span>
                <span>{t('lists.independent_note')}</span>
                {isFrozen ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 text-[11px] font-bold">
                    <Snowflake className="w-3 h-3" />
                    <span>{t('lists.frozen_readonly')}</span>
                  </span>
                ) : isPublic ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#E50914]/15 border border-[#E50914]/35 text-red-300 text-[11px] font-bold">
                    <Globe className="w-3 h-3" />
                    <span>{t('lists.public_badge')}</span>
                  </span>
                ) : null}
              </div>

              {/* Remixed Attribution inside remixer's private folder only */}
              {openList.remixedFromAuthorName && (
                <div className="mt-2.5">
                  {openList.remixedFromSlug && onOpenSharedSlug ? (
                    <button
                      type="button"
                      onClick={() => onOpenSharedSlug(openList.remixedFromSlug!)}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-slate-300 hover:text-white transition-all cursor-pointer"
                    >
                      <Repeat className="w-3.5 h-3.5 text-amber-400" />
                      <span>{t('lists.remixed_from').replace('{name}', openList.remixedFromAuthorName)}</span>
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/5 border border-white/10 text-xs text-slate-400">
                      <Repeat className="w-3.5 h-3.5 text-amber-400" />
                      <span>{t('lists.remixed_from').replace('{name}', openList.remixedFromAuthorName)}</span>
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Open Folder Header Controls: Copy URL, Author-Only Eye + Remix Count, and Three-Dots Menu */}
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {isPublic && openList.shareSlug && (
              <>
                <button
                  type="button"
                  onClick={() => void handleCopyShareUrl()}
                  className="px-4 py-2 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white text-xs font-bold flex items-center gap-2 transition-all cursor-pointer active:scale-95"
                >
                  {copiedUrl ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedUrl ? t('common.copied') : t('lists.copy_url')}</span>
                </button>

                {onOpenSharedSlug && (
                  <button
                    type="button"
                    onClick={() => onOpenSharedSlug(openList.shareSlug!)}
                    className="p-2 rounded-full bg-white/5 hover:bg-white/15 border border-white/10 text-slate-200 hover:text-white transition-all cursor-pointer"
                    title={t('lists.open_public_page')}
                  >
                    <ExternalLink className="w-4 h-4" />
                  </button>
                )}
              </>
            )}

            {/* Author-only remix counter with Eye SVG */}
            {isAuthorProfile && (isPublic || typeof openList.remixCount === 'number') && (
              <div
                className="px-3.5 py-2 rounded-full bg-white/5 border border-white/10 text-slate-200 text-xs font-bold flex items-center gap-2 select-none"
                title={`${openList.remixCount ?? 0} ${(openList.remixCount ?? 0) === 1 ? t('lists.remix_singular') : t('lists.remix_plural')}`}
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="w-4 h-4 text-sky-400 shrink-0"
                >
                  <path d="M2 12s3.636-7 10-7 10 7 10 7-3.636 7-10 7-10-7-10-7Z" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
                <span>{openList.remixCount ?? 0}</span>
              </div>
            )}

            {/* Three-dots menu for Make Public / Make Private / Guide / Delete */}
            <button
              type="button"
              onClick={() => setShowManageModal(true)}
              className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white flex items-center justify-center transition-all cursor-pointer active:scale-95"
              title={t('lists.manage_menu')}
              aria-label={t('lists.manage_menu')}
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>
          </div>
        </div>

        {listActionError && (
          <div className="mb-6 p-3.5 rounded-2xl bg-red-500/15 border border-red-500/35 text-xs text-red-200 flex items-center justify-between gap-3">
            <span>{listActionError}</span>
            <button
              type="button"
              onClick={() => setListActionError(null)}
              className="text-red-300 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Manage List Visibility Modal */}
        {setListVisibility && (
          <ManageListVisibilityModal
            isOpen={showManageModal}
            onClose={() => setShowManageModal(false)}
            list={openList}
            isKids={isKids}
            onSetVisibility={async (nextPublic, confirmName) => {
              return await setListVisibility(openList.id, nextPublic, confirmName);
            }}
            onOpenDelete={deleteListById && !isFrozen ? () => setShowDeleteModal(true) : undefined}
          />
        )}

        {/* Glassmorphism Delete List Confirmation Popup */}
        {showDeleteModal && !isFrozen && (
          <div
            className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fadeIn"
            onClick={() => { if (!isDeletingList) setShowDeleteModal(false); }}
          >
            <div
              className="relative w-full max-w-md bg-zinc-900/95 sm:bg-zinc-900/90 backdrop-blur-3xl border-t sm:border border-white/20 rounded-t-[32px] sm:rounded-3xl p-6 pb-10 sm:p-8 shadow-[0_20px_60px_rgba(0,0,0,0.95)] flex flex-col gap-5 animate-slideUp sm:animate-scaleUp overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="w-12 h-1.5 bg-white/25 rounded-full mx-auto mb-1 shrink-0 sm:hidden" />
              <div className="absolute -top-24 -left-24 w-60 h-60 bg-red-600/20 rounded-full blur-3xl pointer-events-none" />

              <button
                onClick={() => { if (!isDeletingList) setShowDeleteModal(false); }}
                className="absolute top-5 right-5 w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white flex items-center justify-center transition-all cursor-pointer z-10"
                title={t('common.close')}
              >
                <X className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-3.5 relative z-10">
                <div className="w-12 h-12 rounded-2xl bg-red-500/15 border border-red-500/30 flex items-center justify-center text-red-500 shrink-0 shadow-inner">
                  <Trash2 className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-xl font-black font-['Outfit'] text-white tracking-tight">{t('lists.delete_title')}</h3>
                  <p className="text-xs text-red-400 font-semibold">{t('lists.irreversible')}</p>
                </div>
              </div>

              <div className="p-4 bg-red-500/10 border border-red-500/20 rounded-2xl flex flex-col gap-2 relative z-10">
                <p className="text-sm text-slate-200 leading-snug">
                  {t('lists.delete_warning').replace('{name}', openList.name)}
                </p>
                <p className="text-xs text-slate-400 leading-relaxed">
                  {t('lists.delete_subwarning')
                    .replace('{count}', String(displayedListItems.length))
                    .replace('{noun}', displayedListItems.length === 1 ? t('watchlist.title_noun') : t('watchlist.title_noun_plural'))}
                </p>
              </div>

              <div className="flex items-center justify-end gap-3 pt-1 relative z-10">
                <button
                  type="button"
                  disabled={isDeletingList}
                  onClick={() => setShowDeleteModal(false)}
                  className="px-5 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 hover:text-white text-xs font-bold transition-all cursor-pointer"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="button"
                  disabled={isDeletingList}
                  onClick={() => {
                    if (!deleteListById || isDeletingList) return;
                    setIsDeletingList(true);
                    void deleteListById(openList.id).then((res) => {
                      setIsDeletingList(false);
                      if (res.ok) {
                        setShowDeleteModal(false);
                        setOpenListId(null);
                      } else if (res.error) {
                        setListActionError(res.error);
                        setShowDeleteModal(false);
                      }
                    });
                  }}
                  className="px-6 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs font-bold shadow-lg shadow-red-950/50 transition-all active:scale-95 cursor-pointer flex items-center gap-2"
                >
                  {isDeletingList ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                  <span>{t('lists.delete_cta')}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {displayedListItems.length > 0 ? (
          <>
            {!isFrozen && reorderListItemsById && displayedListItems.length > 1 && (
              <p className="text-[11px] text-slate-500 mb-4 flex items-center gap-1.5">
                <ThreeStripeHandleIcon className="w-3.5 h-3.5 text-slate-400" />
                <span>{t('lists.reorder_hint')}</span>
              </p>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-4 gap-3 sm:gap-6 lg:gap-8 w-full">
              {displayedListItems.map((item, idx) => {
                const isDragging = draggingItemId === item.id;
                return (
                  <div
                    key={`${item.provider}-${item.id}`}
                    ref={(el) => {
                      if (el) itemCardRefs.current.set(item.id, el);
                      else itemCardRefs.current.delete(item.id);
                    }}
                    className={`relative rounded-2xl transition-all duration-150 ${
                      isDragging ? 'scale-[1.03] ring-2 ring-[#E50914] z-30 opacity-90' : ''
                    }`}
                  >
                    {/* Three-stripe (≡) press-and-hold drag handle + step buttons */}
                    {!isFrozen && reorderListItemsById && (
                      <div className="absolute top-3 left-3 z-30 flex items-center gap-1">
                        <button
                          type="button"
                          onPointerDown={(e) => handleDragHandlePointerDown(e, item.id)}
                          onClick={(e) => e.stopPropagation()}
                          style={{ touchAction: 'none' }}
                          className="p-2 rounded-full bg-black/75 hover:bg-black text-white border border-white/20 backdrop-blur-md cursor-grab active:cursor-grabbing shadow-lg transition-transform hover:scale-105"
                          title={t('lists.reorder_hint')}
                          aria-label={t('lists.reorder_hint')}
                        >
                          <ThreeStripeHandleIcon className="w-3.5 h-3.5" />
                        </button>
                        {displayedListItems.length > 1 && (
                          <div className="hidden sm:flex items-center bg-black/75 border border-white/15 rounded-full backdrop-blur-md overflow-hidden opacity-0 hover:opacity-100 focus-within:opacity-100 transition-opacity">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleMoveItemStep(idx, -1);
                              }}
                              className="p-1.5 text-slate-300 hover:text-white disabled:opacity-30 cursor-pointer"
                              title={t('lists.move_up')}
                              aria-label={t('lists.move_up')}
                            >
                              <ChevronUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === displayedListItems.length - 1}
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleMoveItemStep(idx, 1);
                              }}
                              className="p-1.5 text-slate-300 hover:text-white disabled:opacity-30 cursor-pointer"
                              title={t('lists.move_down')}
                              aria-label={t('lists.move_down')}
                            >
                              <ChevronDown className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    <WatchlistCard
                      item={item}
                      viewMode={viewMode}
                      onPlay={onPlay}
                      onOpenDetails={onOpenDetails}
                      onRemove={
                        isFrozen
                          ? () => {}
                          : removeItemFromListById
                          ? (m) => {
                              void removeItemFromListById(openList.id, m.id);
                            }
                          : onToggleWatchlist
                      }
                    />
                  </div>
                );
              })}
            </div>
          </>
        ) : (
          <div className="py-20 flex flex-col items-center justify-center text-center bg-[#161618] border border-slate-800 rounded-3xl p-8">
            <FolderIcon className="w-12 h-12 text-slate-600 mb-4" />
            <p className="text-lg font-bold text-slate-300">{t('lists.empty_title')}</p>
            <p className="text-xs text-slate-500 mt-1">{t('lists.empty_subtitle').replace('{name}', openList.name)}</p>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="w-full px-4 sm:px-8 md:px-12 lg:px-16 xl:px-20 pt-8 sm:pt-12 pb-20 font-['Plus_Jakarta_Sans',sans-serif]" data-testid="watchlist-route">
      {/* HEADER SECTION - Minimalist Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8 border-b border-slate-800/60 pb-6">
        <div>
          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-black text-white font-['Outfit'] tracking-tight">
            {profileName ? t('watchlist.profile_watchlist').replace('{name}', profileName) : t('watchlist.title')}
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-2 flex items-center gap-2">
            <span>{t('watchlist.saved_count').replace('{count}', String(watchlist.length)).replace('{noun}', watchlist.length === 1 ? t('watchlist.title_noun') : t('watchlist.title_noun_plural'))}</span>
            <span className="text-slate-600">•</span>
            <span>{movieCount} {t('watchlist.filter_movies')}</span>
            <span className="text-slate-600">•</span>
            <span>{seriesCount} {t('watchlist.filter_series')}</span>
          </p>
        </div>

        {/* View Mode & Filter Controls */}
        <div className="flex flex-wrap items-center justify-between sm:justify-end gap-3 w-full sm:w-auto">
          <div className="flex items-center gap-1 sm:gap-1.5 p-1 sm:p-1.5 bg-[#000000]/90 backdrop-blur-2xl border border-slate-800/80 rounded-full shadow-[0_12px_40px_rgba(0,0,0,0.85)]">
            <button
              onClick={() => setFilterType('all')}
              className={`px-3 sm:px-4 py-1.5 rounded-full text-xs font-bold transition-all duration-300 ${
                filterType === 'all'
                  ? 'text-red-400 bg-red-500/10 scale-105 shadow-inner'
                  : 'text-slate-400 hover:text-white hover:bg-white/5'
              }`}
            >
              {t('watchlist.filter_all')}
            </button>
            <button
              onClick={() => setFilterType('movie')}
              className={`px-3 sm:px-4 py-1.5 rounded-full text-xs font-bold transition-all duration-300 ${
                filterType === 'movie'
                  ? 'text-red-400 bg-red-500/10 scale-105 shadow-inner'
                  : 'text-slate-400 hover:text-white hover:bg-white/5'
              }`}
            >
              {t('watchlist.filter_movies')}
            </button>
            <button
              onClick={() => setFilterType('series')}
              className={`px-3 sm:px-4 py-1.5 rounded-full text-xs font-bold transition-all duration-300 ${
                filterType === 'series'
                  ? 'text-red-400 bg-red-500/10 scale-105 shadow-inner'
                  : 'text-slate-400 hover:text-white hover:bg-white/5'
              }`}
            >
              {t('watchlist.filter_series')}
            </button>
          </div>

          <div className="flex items-center gap-1 p-1 sm:p-1.5 bg-[#000000]/90 backdrop-blur-2xl border border-slate-800/80 rounded-full shadow-[0_12px_40px_rgba(0,0,0,0.85)]">
            <button
              onClick={() => setViewMode('large-grid')}
              className={`p-1.5 sm:p-2 rounded-full text-xs transition-all duration-300 ${
                viewMode === 'large-grid'
                  ? 'text-red-400 bg-red-500/10 scale-105 shadow-inner'
                  : 'text-slate-400 hover:text-white hover:bg-white/5'
              }`}
              title={t('watchlist.view_poster_grid')}
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 21 25"
                fill="currentColor"
                className="w-4 h-4"
              >
                <path
                  d="M6.3 18H3.15c-.58 0-1.05-.448-1.05-1s.47-1 1.05-1H6.3c.58 0 1.05.448 1.05 1s-.47 1-1.05 1m1.05-4H2.1C.94 14 0 14.895 0 16v2c0 1.105.94 2 2.1 2h5.25c1.16 0 2.1-.895 2.1-2v-2c0-1.105-.94-2-2.1-2m10.5-10H14.7c-.58 0-1.05-.448-1.05-1s.47-1 1.05-1h3.15c.58 0 1.05.448 1.05 1s-.47 1-1.05 1m1.05-4h-5.25c-1.16 0-2.1.895-2.1 2v2c0 1.105.94 2 2.1 2h5.25c1.16 0 2.1-.895 2.1-2V2c0-1.105-.94-2-2.1-2m0 17c0 .552-.47 1-1.05 1H14.7c-.58 0-1.05-.448-1.05-1v-6c0-.552.47-1 1.05-1h3.15c.58 0 1.05.448 1.05 1zm0-9h-5.25c-1.16 0-2.1.895-2.1 2v8c0 1.105.94 2 2.1 2h5.25c1.16 0 2.1-.895 2.1-2v-8c0-1.105-.94-2-2.1-2M7.35 9c0 .552-.47 1-1.05 1H3.15c-.58 0-1.05-.448-1.05-1V3c0-.552.47-1 1.05-1H6.3c.58 0 1.05.448 1.05 1zm0-9H2.1C.94 0 0 .895 0 2v8c0 1.105.94 2 2.1 2h5.25c1.16 0 2.1-.895 2.1-2V2c0-1.105-.94-2-2.1-2"
                  fillRule="evenodd"
                />
              </svg>
            </button>
            <button
              onClick={() => setViewMode('wide-covers')}
              className={`p-1.5 sm:p-2 rounded-full text-xs transition-all duration-300 ${
                viewMode === 'wide-covers'
                  ? 'text-red-400 bg-red-500/10 scale-105 shadow-inner'
                  : 'text-slate-400 hover:text-white hover:bg-white/5'
              }`}
              title={t('watchlist.view_wide_covers')}
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="-5.0 -10.0 110.0 135.0"
                fill="currentColor"
                className="w-4 h-4"
              >
                <path d="m82.961 10.938h-22.172c-3.3672 0-6.1016 2.7344-6.1016 6.1016v22.172c0 3.3594 2.7344 6.1016 6.1016 6.1016h22.172c3.3594 0 6.1016-2.7344 6.1016-6.1016zm2.9766 28.273c0 1.6406-1.3359 2.9766-2.9766 2.9766h-22.172c-1.6406 0-2.9766-1.3359-2.9766-2.9766v-22.172c0-1.6406 1.3359-2.9766 2.9766-2.9766h22.172c1.6406 0 2.9766 1.3359 2.9766 2.9766zm3.125 21.578v22.172c0 3.3594-2.7344 6.1016-6.1016 6.1016h-22.172c-3.3594 0-6.1016-2.7344-6.1016-6.1016v-22.172c0-3.3594 2.7344-6.1016 6.1016-6.1016h22.172c3.3672 0 6.1016 2.7344 6.1016 6.1016zm-49.852-6.1016h-22.172c-3.3672 0-6.1016 2.7344-6.1016 6.1016v22.172c0 3.3594 2.7344 6.1016 6.1016 6.1016h22.172c3.3594 0 6.1016-2.7344 6.1016-6.1016v-22.172c0-3.3672-2.7344-6.1016-6.1016-6.1016zm2.9766 28.273c0 1.6406-1.3359 2.9766-2.9766 2.9766h-22.172c-1.6406 0-2.9766-1.3359-2.9766-2.9766v-22.172c0-1.6406 1.3359-2.9766 2.9766-2.9766h22.172c1.6406 0 2.9766 1.3359 2.9766 2.9766zm3.125-65.922v22.172c0 3.3594-2.7344 6.1016-6.1016 6.1016h-22.172c-3.3672 0-6.1016-2.7344-6.1016-6.1016v-22.172c0-3.3594 2.7344-6.1016 6.1016-6.1016h22.172c3.3672 0 6.1016 2.7344 6.1016 6.1016z"/>
              </svg>
            </button>
          </div>
        </div>
      </div>

      {/* WATCHLIST ITEMS GRID / LIST DISPLAY */}
      {filteredItems.length > 0 ? (
        <div
          className={
            viewMode === 'large-grid'
              ? 'grid grid-cols-2 sm:grid-cols-2 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-4 gap-3 sm:gap-6 lg:gap-8 w-full'
              : viewMode === 'wide-covers'
              ? 'grid grid-cols-1 xl:grid-cols-2 gap-4 sm:gap-6 lg:gap-8 w-full'
              : 'flex flex-col gap-3 w-full'
          }
        >
          {filteredItems.map((item) => (
            <WatchlistCard
              key={`${item.provider}-${item.id}`}
              item={item}
              viewMode={viewMode}
              onPlay={onPlay}
              onOpenDetails={onOpenDetails}
              onRemove={onToggleWatchlist}
            />
          ))}
        </div>
      ) : watchlist.length > 0 ? (
        <div className="py-20 flex flex-col items-center justify-center text-center bg-[#161618] border border-slate-800 rounded-3xl p-8">
          <p className="text-lg font-bold text-slate-300">{t('watchlist.no_match')}</p>
          <p className="text-xs text-slate-500 mt-1">{t('watchlist.no_match_hint')}</p>
          <button
            onClick={() => {
              setSearchQuery('');
              setFilterType('all');
              setSelectedProviderFilter('all');
            }}
            className="mt-4 px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer"
          >
            {t('watchlist.reset_filters')}
          </button>
        </div>
      ) : (
        <div className="py-16 flex flex-col items-center justify-center text-center my-8 select-none">
          <img
            src="/oti3.png"
            alt="Empty Watchlist"
            className="w-48 sm:w-64 md:w-80 h-auto object-contain filter drop-shadow-2xl mb-6 transition-transform hover:scale-105 cursor-pointer"
            onClick={() => {
              const homeBtn = document.querySelector('button[title="Home"]') as HTMLButtonElement;
              if (homeBtn) homeBtn.click();
            }}
          />
          <button
            onClick={() => {
              const homeBtn = document.querySelector('button[title="Home"]') as HTMLButtonElement;
              if (homeBtn) homeBtn.click();
            }}
            className="px-6 py-2.5 rounded-full bg-[#E50914] hover:bg-red-700 text-white font-bold text-xs sm:text-sm flex items-center gap-2 shadow-lg shadow-red-950/50 transition-all hover:scale-105 active:scale-95 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{t('watchlist.discover_cta')}</span>
          </button>
        </div>
      )}

      {/* Divider between Watchlist and personal Lists */}
      <hr className="my-12 border-slate-800/70" />

      {/* YOUR LISTS — folders, independent from watchlist */}
      <div data-testid="your-lists-section">
        <div className="flex items-center gap-3 mb-5">
          <h2 className="text-xl sm:text-2xl font-black text-white font-['Outfit'] tracking-tight">
            {t('lists.title')}
          </h2>
          {listsLoading && <Loader2 className="w-4 h-4 text-slate-400 animate-spin" />}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3 sm:gap-5">
          {/* New List folder card */}
          <div className="flex flex-col">
            <button
              onClick={() => setShowNewListForm(true)}
              className="aspect-[2/3] w-full border-2 border-dashed border-white/10 hover:border-white/30 rounded-2xl flex flex-col items-center justify-center gap-3 text-slate-400 hover:text-white transition-all duration-300 group hover:scale-105 active:scale-95 cursor-pointer"
              title={t('lists.create_new')}
            >
              <span className="w-12 h-12 rounded-full bg-white/5 group-hover:bg-white/15 flex items-center justify-center transition-colors">
                <Plus className="w-6 h-6" />
              </span>
              <span className="text-xs font-bold">{t('lists.new_list')}</span>
            </button>
            <div className="mt-3 px-1">
              <p className="text-sm font-bold text-transparent select-none">.</p>
              <p className="text-xs text-transparent select-none">.</p>
            </div>
          </div>

          {/* Existing list folders */}
          {lists.map((list) => {
            const count = listCount(list);
            return (
              <div key={list.id} className="flex flex-col">
                <button
                  onClick={() => setOpenListId(list.id)}
                  className="aspect-[2/3] w-full flex flex-col items-center justify-center p-2 text-slate-400 hover:text-white transition-all duration-300 group relative hover:scale-105 active:scale-95 cursor-pointer"
                  title={`Open ${list.name}`}
                >
                  <FolderIcon className="w-36 h-36 sm:w-44 sm:h-44 max-w-full max-h-full text-slate-400 group-hover:text-white transition-all duration-300 drop-shadow-xl group-hover:drop-shadow-[0_16px_32px_rgba(255,255,255,0.25)]" />
                  {list.isPublic && (
                    <span
                      className={`absolute bottom-3 right-3 px-2 py-0.5 rounded-full text-[10px] font-black flex items-center gap-1 border backdrop-blur-md ${
                        list.isFrozen
                          ? 'bg-cyan-500/20 border-cyan-500/40 text-cyan-200'
                          : 'bg-[#E50914]/25 border-[#E50914]/50 text-red-200'
                      }`}
                    >
                      {list.isFrozen ? <Snowflake className="w-3 h-3" /> : <Globe className="w-3 h-3" />}
                    </span>
                  )}
                </button>
                <div className="mt-3 px-1">
                  <p className="text-sm font-bold text-white truncate" title={list.name}>{list.name}</p>
                  <p className="text-xs text-slate-500">
                    {count} {count === 1 ? t('watchlist.title_noun') : t('watchlist.title_noun_plural')}
                  </p>
                </div>
              </div>
            );
          })}
        </div>

        {lists.length === 0 && !showNewListForm && !listsLoading && (
          <p className="text-xs text-slate-500 mt-4">
            {t('lists.subtitle')}
          </p>
        )}
      </div>

      {/* Shared Create New List Modal with Make it public toggle + Info Guide */}
      {createNewList && (
        <CreateListModal
          isOpen={showNewListForm}
          onClose={() => setShowNewListForm(false)}
          isKids={isKids}
          onCreate={createNewList}
          onCreated={(created) => {
            if (created?.id) setOpenListId(created.id);
          }}
        />
      )}
    </div>
  );
};

