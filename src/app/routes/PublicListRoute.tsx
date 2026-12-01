import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Copy,
  Check,
  Repeat,
  Snowflake,
  ShieldCheck,
  Film,
  LogIn,
  Lock,
  ExternalLink,
} from 'lucide-react';
import { LoaderOne } from '../../components/ui/loader.js';
import { buildPublicListUrl, fetchPublicListRemoteApi } from '../lib/listsApi.js';
import { filterForAudience } from '../lib/maturity.js';
import type { MediaItem, PublicListResponse } from '../types.js';
import { RemixProfilePickerModal } from '../components/RemixProfilePickerModal.js';
import { AuthorPublicListsModal } from '../components/AuthorPublicListsModal.js';
import { useTranslation } from '../i18n/index.js';

interface PublicListRouteProps {
  slug: string;
  isAuthenticated: boolean;
  viewerProfileId?: string | null;
  viewerIsKids?: boolean;
  onOpenTitle: (item: MediaItem) => void;
  onSignInPrompt: () => void;
  onNavigateHome?: () => void;
  onSelectSharedSlug: (slug: string) => void;
  onAfterRemixToActiveProfile?: () => void;
}

export const PublicListRoute: React.FC<PublicListRouteProps> = ({
  slug,
  isAuthenticated,
  viewerProfileId,
  viewerIsKids = false,
  onOpenTitle,
  onSignInPrompt,
  onNavigateHome,
  onSelectSharedSlug,
  onAfterRemixToActiveProfile,
}) => {
  const { t } = useTranslation();
  const [data, setData] = useState<PublicListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFoundMsg, setNotFoundMsg] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [showRemixPicker, setShowRemixPicker] = useState(false);
  const [showAuthorLists, setShowAuthorLists] = useState(false);
  const [visitorAuthorNotice, setVisitorAuthorNotice] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setNotFoundMsg(null);
    setVisitorAuthorNotice(false);
    void fetchPublicListRemoteApi(slug, isAuthenticated ? viewerProfileId : null).then((res) => {
      if (cancelled) return;
      setLoading(false);
      if (!res.ok || !res.data) {
        setData(null);
        setNotFoundMsg(res.error || 'This shared list is unavailable or private.');
      } else {
        setData(res.data);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [slug, isAuthenticated, viewerProfileId]);

  const effectiveKids = Boolean(viewerIsKids || data?.viewerIsKids);

  const visibleItems = useMemo(() => {
    if (!data?.items) return [];
    return effectiveKids ? filterForAudience(data.items, 'kids') : data.items;
  }, [data?.items, effectiveKids]);

  const shareUrl = buildPublicListUrl(slug);

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      /* ignore */
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#000000] text-white flex flex-col items-center justify-center gap-4 p-6">
        <LoaderOne size="lg" />
        <p className="text-xs text-slate-400 font-medium">{t('common.loading')}</p>
      </div>
    );
  }

  if (!data || notFoundMsg) {
    return (
      <div className="min-h-screen bg-[#000000] text-white flex flex-col items-center justify-center text-center p-6 font-['Plus_Jakarta_Sans',sans-serif]">
        <div className="w-16 h-16 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center text-slate-400 mb-5">
          <Lock className="w-8 h-8" />
        </div>
        <h1 className="text-2xl sm:text-3xl font-black font-['Outfit'] text-white mb-2">
          {t('public_list.unavailable_title')}
        </h1>
        <p className="text-sm text-slate-400 max-w-md mb-6">
          {notFoundMsg || t('public_list.unavailable_desc')}
        </p>
        {isAuthenticated && onNavigateHome ? (
          <button
            type="button"
            onClick={onNavigateHome}
            className="px-6 py-2.5 rounded-full bg-white text-black text-xs font-black hover:bg-slate-200 transition-all cursor-pointer"
          >
            {t('nav.back_to_home')}
          </button>
        ) : (
          <button
            type="button"
            onClick={onSignInPrompt}
            className="px-6 py-2.5 rounded-full bg-[#E50914] hover:bg-red-700 text-white text-xs font-black transition-all cursor-pointer flex items-center gap-2"
          >
            <LogIn className="w-4 h-4" />
            <span>{t('common.sign_in')}</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#000000] text-slate-100 font-['Plus_Jakarta_Sans',sans-serif] pb-24">
      {/* Top Bar */}
      <header className="sticky top-0 z-40 bg-black/80 backdrop-blur-xl border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            {isAuthenticated && onNavigateHome && (
              <button
                type="button"
                onClick={onNavigateHome}
                className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white flex items-center justify-center transition-all cursor-pointer"
                title={t('nav.back_to_home')}
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={isAuthenticated && onNavigateHome ? onNavigateHome : onSignInPrompt}
              className="flex items-center cursor-pointer"
            >
              <img src="/invenio-logo-CV1SI3oe.png" alt="INVENIO" className="h-6 sm:h-7 w-auto object-contain" />
            </button>
          </div>

          <div className="flex items-center gap-2.5">
            {!isAuthenticated ? (
              <button
                type="button"
                onClick={onSignInPrompt}
                className="px-4 py-2 rounded-full bg-[#E50914] hover:bg-red-700 text-white text-xs font-black flex items-center gap-2 shadow-lg transition-all cursor-pointer active:scale-95"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>{t('public_list.visitor_signin_cta')}</span>
              </button>
            ) : (
              onNavigateHome && (
                <button
                  type="button"
                  onClick={onNavigateHome}
                  className="px-4 py-2 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white text-xs font-bold transition-all cursor-pointer"
                >
                  {t('nav.home')}
                </button>
              )
            )}
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-8 pt-8 sm:pt-12">
        {/* Shared List Hero Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-8 border-b border-white/10">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-3 py-1 rounded-full bg-[#E50914]/15 border border-[#E50914]/35 text-red-300 text-[11px] font-black uppercase tracking-wider">
                {t('public_list.badge')}
              </span>
              {data.isFrozen && (
                <span className="px-3 py-1 rounded-full bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 text-[11px] font-bold flex items-center gap-1">
                  <Snowflake className="w-3.5 h-3.5" />
                  <span>{t('public_list.frozen_badge')}</span>
                </span>
              )}
              {effectiveKids && (
                <span className="px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[11px] font-bold flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>{t('public_list.kids_safe_badge')}</span>
                </span>
              )}
            </div>

            <h1 className="text-3xl sm:text-5xl font-black font-['Outfit'] text-white tracking-tight">
              {data.name}
            </h1>

            {/* Creator Attribution Row */}
            <div className="flex flex-wrap items-center gap-3">
              {isAuthenticated && data.authorProfileId ? (
                <button
                  type="button"
                  onClick={() => setShowAuthorLists(true)}
                  className="flex items-center gap-2.5 px-3 py-1.5 rounded-full bg-white/5 hover:bg-white/15 border border-white/10 hover:border-white/25 transition-all cursor-pointer group"
                  title={t('public_list.view_author_lists')}
                >
                  <img
                    src={data.authorAvatar || '/oti.png'}
                    alt={data.authorName}
                    className="w-7 h-7 rounded-full object-cover border border-white/20"
                  />
                  <span className="text-xs sm:text-sm font-bold text-white group-hover:text-red-400 transition-colors">
                    {t('public_list.curated_by').replace('{name}', data.authorName)}
                  </span>
                  <ExternalLink className="w-3.5 h-3.5 text-slate-400 group-hover:text-white" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setVisitorAuthorNotice(true)}
                  className="flex items-center gap-2.5 px-3 py-1.5 rounded-full bg-white/5 border border-white/10 text-left cursor-pointer"
                >
                  <img
                    src={data.authorAvatar || '/oti.png'}
                    alt={data.authorName}
                    className="w-7 h-7 rounded-full object-cover border border-white/20"
                  />
                  <span className="text-xs sm:text-sm font-bold text-slate-200">
                    {t('public_list.curated_by').replace('{name}', data.authorName)}
                  </span>
                </button>
              )}

              <span className="text-xs sm:text-sm text-slate-400 font-semibold">
                • {visibleItems.length} {visibleItems.length === 1 ? t('watchlist.title_noun') : t('watchlist.title_noun_plural')}
              </span>
            </div>

            {visitorAuthorNotice && !isAuthenticated && (
              <div className="p-3 rounded-2xl bg-white/5 border border-white/15 text-xs text-slate-300 flex flex-wrap items-center gap-3 max-w-lg animate-fadeIn">
                <span>{t('public_list.visitor_author_locked')}</span>
                <button
                  type="button"
                  onClick={onSignInPrompt}
                  className="px-3 py-1 rounded-full bg-[#E50914] text-white font-bold cursor-pointer"
                >
                  {t('common.sign_in')}
                </button>
              </div>
            )}
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleCopyUrl}
              className="px-4 py-2.5 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white text-xs font-bold flex items-center gap-2 transition-all cursor-pointer active:scale-95"
            >
              {copiedUrl ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
              <span>{copiedUrl ? t('common.copied') : t('lists.copy_url')}</span>
            </button>

            {isAuthenticated ? (
              !data.isCreatingProfile && (
                <button
                  type="button"
                  onClick={() => setShowRemixPicker(true)}
                  className="px-5 py-2.5 rounded-full bg-[#E50914] hover:bg-red-700 text-white text-xs font-black flex items-center gap-2 shadow-lg shadow-red-950/50 transition-all cursor-pointer active:scale-95"
                >
                  <Repeat className="w-4 h-4" />
                  <span>{t('public_list.remix_cta')}</span>
                </button>
              )
            ) : (
              <button
                type="button"
                onClick={onSignInPrompt}
                className="px-5 py-2.5 rounded-full bg-white hover:bg-slate-200 text-black text-xs font-black flex items-center gap-2 shadow-lg transition-all cursor-pointer active:scale-95"
              >
                <LogIn className="w-4 h-4" />
                <span>{t('public_list.visitor_watch_remix_cta')}</span>
              </button>
            )}
          </div>
        </div>

        {/* Visitor Funnel Hint Banner */}
        {!isAuthenticated && (
          <div className="mt-6 p-4 rounded-2xl bg-gradient-to-r from-zinc-900/90 to-[#E50914]/15 border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs sm:text-sm text-slate-300">
              {t('public_list.visitor_banner')}
            </p>
            <button
              type="button"
              onClick={onSignInPrompt}
              className="px-4 py-2 rounded-xl bg-[#E50914] hover:bg-red-700 text-white text-xs font-black shrink-0 cursor-pointer w-fit"
            >
              {t('public_list.visitor_signin_cta')}
            </button>
          </div>
        )}

        {/* Titles Grid */}
        {visibleItems.length > 0 ? (
          <div className="mt-8 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4 sm:gap-6">
            {visibleItems.map((item, idx) => (
              <button
                key={`${item.provider}-${item.id}-${idx}`}
                type="button"
                onClick={() => onOpenTitle(item)}
                className="group flex flex-col text-left cursor-pointer focus:outline-none"
              >
                <div className="relative aspect-[2/3] w-full rounded-2xl overflow-hidden bg-zinc-900 border border-white/10 group-hover:border-white/30 shadow-lg transition-all duration-300 group-hover:scale-[1.02]">
                  {item.poster || item.banner ? (
                    <img
                      src={item.poster || item.banner}
                      alt={item.title}
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                      referrerPolicy="no-referrer"
                      loading="lazy"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center">
                      <Film className="w-8 h-8 text-[#E50914] mb-2" />
                      <span className="text-xs font-bold text-slate-300 line-clamp-2">{item.title}</span>
                    </div>
                  )}
                  <div className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-full bg-black/75 border border-white/15 text-[10px] font-black text-white">
                    #{idx + 1}
                  </div>
                </div>
                <div className="mt-2.5 px-0.5">
                  <h3 className="text-sm font-bold text-white group-hover:text-red-400 transition-colors truncate font-['Outfit']">
                    {item.title}
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5 flex items-center gap-1.5">
                    <span className="uppercase text-[10px] font-bold">{item.type}</span>
                    {item.year && (
                      <>
                        <span>•</span>
                        <span>{item.year}</span>
                      </>
                    )}
                  </p>
                </div>
              </button>
            ))}
          </div>
        ) : (
          <div className="mt-10 py-20 rounded-3xl bg-white/[0.03] border border-white/10 text-center p-8">
            <Film className="w-10 h-10 text-slate-500 mx-auto mb-3" />
            <p className="text-base font-bold text-slate-200">{t('public_list.empty_list')}</p>
            {effectiveKids && (
              <p className="text-xs text-slate-400 mt-1">{t('public_list.empty_kids_hint')}</p>
            )}
          </div>
        )}
      </main>

      {/* Modals for Logged-In Viewers */}
      {isAuthenticated && (
        <>
          <RemixProfilePickerModal
            isOpen={showRemixPicker}
            onClose={() => setShowRemixPicker(false)}
            slug={slug}
            listName={data.name}
            sourceAuthorProfileId={data.authorProfileId}
            isOwnerAccount={data.isOwnerAccount}
            activeProfileId={viewerProfileId}
            onRemixed={(_, targetProfile) => {
              if (targetProfile.id === viewerProfileId) {
                onAfterRemixToActiveProfile?.();
              }
            }}
          />

          <AuthorPublicListsModal
            isOpen={showAuthorLists}
            onClose={() => setShowAuthorLists(false)}
            authorProfileId={data.authorProfileId}
            viewerProfileId={viewerProfileId}
            onSelectList={(nextSlug) => onSelectSharedSlug(nextSlug)}
          />
        </>
      )}
    </div>
  );
};
