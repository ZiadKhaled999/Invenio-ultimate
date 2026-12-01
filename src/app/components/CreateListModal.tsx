import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Globe, Lock, AlertTriangle, Copy, Check, Link2, Loader2, ArrowLeft } from 'lucide-react';
import type { MediaItem, MediaList } from '../types.js';
import type { ApiResult } from '../lib/listsApi.js';
import { buildPublicListUrl } from '../lib/listsApi.js';
import { DynamicListsGuideModal } from './DynamicListsGuideModal.js';
import { useTranslation } from '../i18n/index.js';

const FolderIcon: React.FC<{ className?: string }> = ({ className = 'w-6 h-6' }) => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" fill="currentColor" className={className}>
    <path d="M 22 10 L 40 10 C 45 10 47.5 13.5 50.5 18.5 L 52.5 22 L 78 22 C 84.6 22 90 27.4 90 34 L 90 70 C 90 76.6 84.6 82 78 82 L 22 82 C 15.4 82 10 76.6 10 70 L 10 22 C 10 15.4 15.4 10 22 10 Z" />
  </svg>
);

interface CreateListModalProps {
  isOpen: boolean;
  onClose: () => void;
  onBack?: () => void;
  isKids?: boolean;
  initialItem?: MediaItem;
  onCreate: (
    name: string,
    opts: { isPublic: boolean; initialItem?: MediaItem },
  ) => Promise<ApiResult<MediaList>>;
  onCreated?: (created: MediaList) => void;
}

export const CreateListModal: React.FC<CreateListModalProps> = ({
  isOpen,
  onClose,
  onBack,
  isKids = false,
  initialItem,
  onCreate,
  onCreated,
}) => {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [isPublic, setIsPublic] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [showTooltip, setShowTooltip] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [createdPublicList, setCreatedPublicList] = useState<MediaList | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  // Reset only when modal closes cleanly
  useEffect(() => {
    if (!isOpen) {
      setName('');
      setIsPublic(false);
      setShowGuide(false);
      setShowTooltip(false);
      setSubmitting(false);
      setErrorMsg(null);
      setCreatedPublicList(null);
      setCopiedUrl(false);
    }
  }, [isOpen]);

  // Kids profiles can never create public lists
  useEffect(() => {
    if (isKids && isPublic) {
      setIsPublic(false);
    }
  }, [isKids, isPublic]);

  if (!isOpen || typeof document === 'undefined') return null;

  const handleClose = () => {
    if (submitting) return;
    if (createdPublicList && onCreated) {
      onCreated(createdPublicList);
    }
    onClose();
  };

  const handleSubmit = async () => {
    const trimmed = name.trim();
    if (!trimmed || submitting) return;
    setSubmitting(true);
    setErrorMsg(null);
    const res = await onCreate(trimmed, {
      isPublic: isKids ? false : isPublic,
      initialItem,
    });
    setSubmitting(false);

    if (!res.ok || !res.data) {
      setErrorMsg(res.error || 'Could not create list. Please try again.');
      return;
    }

    if (res.data.isPublic && res.data.shareSlug) {
      // Reveal the newly generated permanent URL immediately with copy option
      setCreatedPublicList(res.data);
    } else {
      onCreated?.(res.data);
      onClose();
    }
  };

  const generatedUrl = createdPublicList?.shareSlug
    ? buildPublicListUrl(createdPublicList.shareSlug)
    : '';

  const handleCopy = async () => {
    if (!generatedUrl) return;
    try {
      await navigator.clipboard.writeText(generatedUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      /* ignore */
    }
  };

  return createPortal(
    <>
      <div
        className="fixed inset-0 z-[9999] bg-black/80 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fadeIn"
        onClick={handleClose}
      >
        <div
          className="relative w-full max-w-md bg-zinc-900/95 sm:bg-zinc-900/90 backdrop-blur-3xl border-t sm:border border-white/20 rounded-t-[32px] sm:rounded-3xl p-6 pb-10 sm:p-8 shadow-[0_20px_60px_rgba(0,0,0,0.95)] flex flex-col gap-5 animate-slideUp sm:animate-scaleUp overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Mobile drag handle */}
          <div className="w-12 h-1.5 bg-white/25 rounded-full mx-auto mb-1 shrink-0 sm:hidden" />

          {/* Ambient glow */}
          <div className="absolute -top-24 -left-24 w-60 h-60 bg-[#E50914]/15 rounded-full blur-3xl pointer-events-none" />

          {/* Close Button */}
          <button
            type="button"
            onClick={handleClose}
            className="absolute top-5 right-5 w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white flex items-center justify-center transition-all cursor-pointer z-10"
            title={t('common.close')}
          >
            <X className="w-4 h-4" />
          </button>

          {createdPublicList && createdPublicList.shareSlug ? (
            /* Post-creation Live URL Reveal */
            <div className="flex flex-col gap-4 relative z-10">
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center text-emerald-400 shrink-0">
                  <Globe className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-xl font-black font-['Outfit'] text-white">
                    {t('lists.public_created_title')}
                  </h3>
                  <p className="text-xs text-slate-400">
                    {createdPublicList.name}
                  </p>
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-black/60 border border-white/15 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Link2 className="w-4 h-4 text-[#E50914] shrink-0" />
                  <span className="text-xs font-mono text-white truncate select-all">
                    {generatedUrl}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer transition-all"
                >
                  {copiedUrl ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedUrl ? t('common.copied') : t('lists.copy_url')}</span>
                </button>
              </div>

              <p className="text-xs text-slate-400 leading-relaxed">
                {t('lists.public_live_hint')}
              </p>

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={handleClose}
                  className="px-6 py-2.5 rounded-xl bg-[#E50914] hover:bg-red-700 text-white text-xs font-bold shadow-lg transition-all cursor-pointer active:scale-95"
                >
                  {t('common.done')}
                </button>
              </div>
            </div>
          ) : (
            /* Creation Form */
            <>
              <div className="flex items-center gap-3.5 relative z-10">
                <div className="w-12 h-12 rounded-2xl bg-white/10 border border-white/10 flex items-center justify-center text-white shrink-0 shadow-inner">
                  <FolderIcon className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-xl font-black font-['Outfit'] text-white">{t('lists.create_new')}</h3>
                  <p className="text-xs text-slate-400">
                    {initialItem
                      ? `Save "${initialItem.title}" inside a new list`
                      : t('lists.give_name')}
                  </p>
                </div>
              </div>

              <div className="flex flex-col gap-2 relative z-10">
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleSubmit();
                    if (e.key === 'Escape' && !showGuide) handleClose();
                  }}
                  placeholder={t('lists.list_name_placeholder')}
                  className="w-full bg-black/50 border border-white/15 focus:border-white/40 rounded-2xl px-4 py-3.5 text-white placeholder:text-slate-500 font-medium text-base focus:outline-none focus:ring-2 focus:ring-red-500/40 transition-all shadow-inner"
                  autoFocus
                  disabled={submitting}
                />
              </div>

              {/* Make it public toggle — HIDDEN completely for Kids profiles */}
              {!isKids && (
                <div className="flex flex-col gap-3 relative z-10">
                  <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-white/[0.04] border border-white/10">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {isPublic ? (
                        <Globe className="w-4 h-4 text-[#E50914] shrink-0" />
                      ) : (
                        <Lock className="w-4 h-4 text-slate-400 shrink-0" />
                      )}
                      <span className="text-sm font-bold text-white truncate">
                        {t('lists.make_public')}
                      </span>

                      {/* Small (i) Info SVG with tooltip */}
                      <div
                        className="relative flex items-center"
                        onMouseEnter={() => setShowTooltip(true)}
                        onMouseLeave={() => setShowTooltip(false)}
                      >
                        <button
                          type="button"
                          onClick={() => setShowGuide(true)}
                          onFocus={() => setShowTooltip(true)}
                          onBlur={() => setShowTooltip(false)}
                          className="p-1 rounded-full text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                          title={t('lists.public_info_tooltip')}
                          aria-label={t('lists.public_info_tooltip')}
                        >
                          <svg
                            xmlns="http://www.w3.org/2000/svg"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            className="w-4 h-4"
                          >
                            <circle cx="12" cy="12" r="10" />
                            <line x1="12" y1="16" x2="12" y2="12" />
                            <line x1="12" y1="8" x2="12.01" y2="8" />
                          </svg>
                        </button>

                        {showTooltip && (
                          <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-56 px-3 py-2 rounded-xl bg-black/95 border border-white/20 text-[11px] font-medium text-slate-200 shadow-2xl pointer-events-none z-50 text-center">
                            {t('lists.public_info_tooltip')}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Switch */}
                    <button
                      type="button"
                      role="switch"
                      aria-checked={isPublic}
                      aria-label={t('lists.make_public')}
                      onClick={() => setIsPublic((v) => !v)}
                      disabled={submitting}
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none ${
                        isPublic ? 'bg-[#E50914]' : 'bg-white/15'
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ${
                          isPublic ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  {/* Caution & live URL preview when Make it public is ON */}
                  {isPublic && (
                    <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 space-y-2 animate-fadeIn">
                      <div className="flex items-start gap-2.5 text-xs text-amber-200 leading-relaxed">
                        <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                        <span>{t('lists.public_caution')}</span>
                      </div>
                      <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-black/45 border border-white/10 text-[11px] font-mono text-slate-300">
                        <Link2 className="w-3.5 h-3.5 text-[#E50914] shrink-0" />
                        <span className="truncate">
                          {typeof window !== 'undefined' ? window.location.origin : 'https://invenio-ultimate.pages.dev'}/l/&lt;unique-link&gt;
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {errorMsg && (
                <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-xs text-red-300 font-medium relative z-10">
                  {errorMsg}
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-1 relative z-10">
                <button
                  type="button"
                  onClick={onBack ?? handleClose}
                  disabled={submitting}
                  className="px-5 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 hover:text-white text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5"
                >
                  {onBack && <ArrowLeft className="w-3.5 h-3.5" />}
                  <span>{onBack ? t('common.back') : t('common.cancel')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleSubmit()}
                  disabled={!name.trim() || submitting}
                  className="px-6 py-2.5 rounded-xl bg-[#E50914] hover:bg-red-700 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-bold shadow-lg shadow-red-950/50 transition-all active:scale-95 cursor-pointer flex items-center gap-2"
                >
                  {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{t('lists.create_cta')}</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Guide modal keeps typed draft name & toggle completely intact behind it */}
      <DynamicListsGuideModal isOpen={showGuide} onClose={() => setShowGuide(false)} />
    </>,
    document.body,
  );
};
