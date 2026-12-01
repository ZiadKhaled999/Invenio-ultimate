import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, FolderOpen, ArrowRight } from 'lucide-react';
import { LoaderOne } from '../../components/ui/loader.js';
import { fetchAuthorPublicListsRemoteApi } from '../lib/listsApi.js';
import type { PublicAuthorListsResponse } from '../types.js';
import { useTranslation } from '../i18n/index.js';

interface AuthorPublicListsModalProps {
  isOpen: boolean;
  onClose: () => void;
  authorProfileId: string | null;
  viewerProfileId?: string | null;
  onSelectList: (slug: string) => void;
}

export const AuthorPublicListsModal: React.FC<AuthorPublicListsModalProps> = ({
  isOpen,
  onClose,
  authorProfileId,
  viewerProfileId,
  onSelectList,
}) => {
  const { t } = useTranslation();
  const [data, setData] = useState<PublicAuthorListsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !authorProfileId) return;
    let cancelled = false;
    setLoading(true);
    setErrorMsg(null);
    void fetchAuthorPublicListsRemoteApi(authorProfileId, viewerProfileId).then((res) => {
      if (cancelled) return;
      setLoading(false);
      if (!res.ok || !res.data) {
        setErrorMsg(res.error || 'Could not load public collections.');
        setData(null);
      } else {
        setData(res.data);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isOpen, authorProfileId, viewerProfileId]);

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] bg-black/80 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fadeIn"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-xl bg-zinc-900/95 sm:bg-zinc-900/90 backdrop-blur-3xl border-t sm:border border-white/20 rounded-t-[32px] sm:rounded-3xl p-6 pb-10 sm:p-8 shadow-[0_20px_60px_rgba(0,0,0,0.95)] flex flex-col gap-5 animate-slideUp sm:animate-scaleUp max-h-[85vh] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-12 h-1.5 bg-white/25 rounded-full mx-auto mb-1 shrink-0 sm:hidden" />

        <button
          type="button"
          onClick={onClose}
          className="absolute top-5 right-5 w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white flex items-center justify-center transition-all cursor-pointer z-10"
          title={t('common.close')}
        >
          <X className="w-4 h-4" />
        </button>

        {loading ? (
          <div className="py-16 flex flex-col items-center justify-center gap-4">
            <LoaderOne size="md" />
            <p className="text-xs text-slate-400 font-medium">{t('common.loading')}</p>
          </div>
        ) : errorMsg ? (
          <div className="py-10 text-center space-y-2">
            <p className="text-sm font-bold text-white">Unavailable</p>
            <p className="text-xs text-slate-400">{errorMsg}</p>
          </div>
        ) : data ? (
          <>
            <div className="flex items-center gap-3.5 pr-8">
              <img
                src={data.authorAvatar || '/oti.png'}
                alt={data.authorName}
                className="w-12 h-12 rounded-2xl object-cover bg-zinc-800 border border-white/15 shrink-0"
              />
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  {t('public_list.creator_lists_badge')}
                </p>
                <h3 className="text-xl font-black font-['Outfit'] text-white truncate">
                  {data.authorName}
                </h3>
              </div>
            </div>

            <div className="space-y-2.5 overflow-y-auto pr-1">
              {data.lists.map((list) => (
                <button
                  key={list.id}
                  type="button"
                  onClick={() => {
                    onSelectList(list.shareSlug);
                    onClose();
                  }}
                  className="w-full p-3.5 rounded-2xl bg-white/[0.04] hover:bg-white/10 border border-white/10 hover:border-white/25 flex items-center justify-between gap-3 text-left transition-all cursor-pointer group"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {list.previewPosters.length > 0 ? (
                      <div className="flex -space-x-2 shrink-0">
                        {list.previewPosters.slice(0, 3).map((src, i) => (
                          <img
                            key={i}
                            src={src}
                            alt=""
                            className="w-9 h-12 rounded-lg object-cover border border-black/80 bg-zinc-800"
                            referrerPolicy="no-referrer"
                          />
                        ))}
                      </div>
                    ) : (
                      <div className="w-11 h-12 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center text-slate-400 shrink-0">
                        <FolderOpen className="w-5 h-5" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-white truncate group-hover:text-red-400 transition-colors">
                        {list.name}
                      </p>
                      <p className="text-xs text-slate-400 mt-0.5">
                        {list.itemCount} {list.itemCount === 1 ? t('watchlist.title_noun') : t('watchlist.title_noun_plural')}
                      </p>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-white group-hover:translate-x-0.5 transition-all shrink-0" />
                </button>
              ))}
            </div>
          </>
        ) : null}
      </div>
    </div>,
    document.body,
  );
};
