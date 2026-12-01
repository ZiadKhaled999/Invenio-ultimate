import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Globe,
  Lock,
  AlertTriangle,
  Copy,
  Check,
  Loader2,
  Trash2,
  Snowflake,
  Info,
} from 'lucide-react';
import type { MediaList } from '../types.js';
import type { ApiResult } from '../lib/listsApi.js';
import { buildPublicListUrl } from '../lib/listsApi.js';
import { DynamicListsGuideModal } from './DynamicListsGuideModal.js';
import { useTranslation } from '../i18n/index.js';

interface ManageListVisibilityModalProps {
  isOpen: boolean;
  onClose: () => void;
  list: MediaList;
  isKids?: boolean;
  onSetVisibility: (isPublic: boolean, confirmName?: string) => Promise<ApiResult<MediaList>>;
  onOpenDelete?: () => void;
}

type ModalStep = 'menu' | 'confirm-public' | 'private-step-1' | 'private-step-2';

export const ManageListVisibilityModal: React.FC<ManageListVisibilityModalProps> = ({
  isOpen,
  onClose,
  list,
  isKids = false,
  onSetVisibility,
  onOpenDelete,
}) => {
  const { t } = useTranslation();
  const [step, setStep] = useState<ModalStep>('menu');
  const [typedName, setTypedName] = useState('');
  const [copiedName, setCopiedName] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showGuide, setShowGuide] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setStep('menu');
      setTypedName('');
      setCopiedName(false);
      setCopiedUrl(false);
      setSubmitting(false);
      setErrorMsg(null);
      setShowGuide(false);
    }
  }, [isOpen]);

  if (!isOpen || typeof document === 'undefined') return null;

  const isPublic = Boolean(list.isPublic);
  const isFrozen = Boolean(list.isFrozen);
  const publicUrl = list.shareSlug ? buildPublicListUrl(list.shareSlug) : '';
  const exactNameMatch = typedName === list.name;

  const handlePublish = async () => {
    if (submitting || isKids || isFrozen) return;
    setSubmitting(true);
    setErrorMsg(null);
    const res = await onSetVisibility(true);
    setSubmitting(false);
    if (!res.ok) {
      setErrorMsg(res.error || 'Could not make list public.');
      return;
    }
    setStep('menu');
  };

  const handleMakePrivate = async () => {
    if (submitting || !exactNameMatch) return;
    setSubmitting(true);
    setErrorMsg(null);
    const res = await onSetVisibility(false, typedName);
    setSubmitting(false);
    if (!res.ok) {
      setErrorMsg(res.error || 'Could not make list private.');
      return;
    }
    onClose();
  };

  const handleCopyName = async () => {
    try {
      await navigator.clipboard.writeText(list.name);
      setCopiedName(true);
      setTimeout(() => setCopiedName(false), 1800);
    } catch {
      /* ignore */
    }
  };

  const handleCopyUrl = async () => {
    if (!publicUrl) return;
    try {
      await navigator.clipboard.writeText(publicUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      /* ignore */
    }
  };

  return createPortal(
    <>
      <div
        className="fixed inset-0 z-[9999] bg-black/80 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fadeIn"
        onClick={() => { if (!submitting) onClose(); }}
      >
        <div
          className="relative w-full max-w-md bg-zinc-900/95 sm:bg-zinc-900/90 backdrop-blur-3xl border-t sm:border border-white/20 rounded-t-[32px] sm:rounded-3xl p-6 pb-10 sm:p-8 shadow-[0_20px_60px_rgba(0,0,0,0.95)] flex flex-col gap-5 animate-slideUp sm:animate-scaleUp overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="w-12 h-1.5 bg-white/25 rounded-full mx-auto mb-1 shrink-0 sm:hidden" />
          <div className="absolute -top-24 -left-24 w-60 h-60 bg-[#E50914]/15 rounded-full blur-3xl pointer-events-none" />

          <button
            type="button"
            onClick={() => { if (!submitting) onClose(); }}
            className="absolute top-5 right-5 w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white flex items-center justify-center transition-all cursor-pointer z-10"
            title={t('common.close')}
          >
            <X className="w-4 h-4" />
          </button>

          {step === 'menu' && (
            <div className="flex flex-col gap-4 relative z-10">
              <div className="flex items-center gap-3">
                <div className={`w-11 h-11 rounded-2xl border flex items-center justify-center shrink-0 ${
                  isFrozen
                    ? 'bg-cyan-500/15 border-cyan-500/30 text-cyan-300'
                    : isPublic
                    ? 'bg-[#E50914]/15 border-[#E50914]/35 text-[#E50914]'
                    : 'bg-white/10 border-white/15 text-slate-300'
                }`}>
                  {isFrozen ? <Snowflake className="w-5 h-5" /> : isPublic ? <Globe className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
                </div>
                <div className="min-w-0 flex-1 pr-6">
                  <h3 className="text-lg font-black font-['Outfit'] text-white truncate">
                    {t('lists.manage_title')}
                  </h3>
                  <p className="text-xs text-slate-400 truncate">{list.name}</p>
                </div>
              </div>

              {isFrozen ? (
                <div className="p-4 rounded-2xl bg-cyan-500/10 border border-cyan-500/25 text-xs text-cyan-100 leading-relaxed">
                  This list is a permanently frozen read-only public snapshot and can no longer be modified or deleted.
                </div>
              ) : (
                <>
                  {/* Status & Share Link */}
                  {isPublic && publicUrl && (
                    <div className="p-3.5 rounded-2xl bg-black/50 border border-white/10 space-y-2">
                      <div className="flex items-center justify-between text-[11px] font-bold text-emerald-400">
                        <span>Public Dynamic Link Live</span>
                        <span>Updates automatically</span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-mono text-white truncate select-all">{publicUrl}</span>
                        <button
                          type="button"
                          onClick={handleCopyUrl}
                          className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                        >
                          {copiedUrl ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                          <span>{copiedUrl ? t('common.copied') : t('lists.copy_url')}</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Visibility Switch Action */}
                  {!isKids && (
                    isPublic ? (
                      <button
                        type="button"
                        onClick={() => { setErrorMsg(null); setStep('private-step-1'); }}
                        className="w-full p-4 rounded-2xl bg-white/[0.04] hover:bg-amber-500/10 border border-white/10 hover:border-amber-500/35 flex items-center justify-between gap-3 text-left transition-all cursor-pointer"
                      >
                        <div className="flex items-center gap-3">
                          <Lock className="w-5 h-5 text-amber-400 shrink-0" />
                          <div>
                            <p className="text-sm font-bold text-white">{t('lists.make_private_cta')}</p>
                            <p className="text-[11px] text-slate-400">Disable the shared /l/ link for visitors</p>
                          </div>
                        </div>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => { setErrorMsg(null); setStep('confirm-public'); }}
                        className="w-full p-4 rounded-2xl bg-white/[0.04] hover:bg-[#E50914]/15 border border-white/10 hover:border-[#E50914]/40 flex items-center justify-between gap-3 text-left transition-all cursor-pointer"
                      >
                        <div className="flex items-center gap-3">
                          <Globe className="w-5 h-5 text-[#E50914] shrink-0" />
                          <div>
                            <p className="text-sm font-bold text-white">{t('lists.make_public')}</p>
                            <p className="text-[11px] text-slate-400">Generate a live permanent URL to share</p>
                          </div>
                        </div>
                      </button>
                    )
                  )}

                  <button
                    type="button"
                    onClick={() => setShowGuide(true)}
                    className="w-full px-4 py-3 rounded-2xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/10 flex items-center gap-3 text-left text-xs font-bold text-slate-300 hover:text-white transition-all cursor-pointer"
                  >
                    <Info className="w-4 h-4 text-sky-400 shrink-0" />
                    <span>{t('lists.public_info_tooltip')}</span>
                  </button>

                  {onOpenDelete && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenDelete();
                      }}
                      className="w-full px-4 py-3 rounded-2xl bg-white/[0.03] hover:bg-red-500/15 border border-white/10 hover:border-red-500/35 flex items-center gap-3 text-left text-xs font-bold text-red-400 transition-all cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4 shrink-0" />
                      <span>{t('watchlist.delete_list')}</span>
                    </button>
                  )}
                </>
              )}
            </div>
          )}

          {step === 'confirm-public' && (
            <div className="flex flex-col gap-4 relative z-10">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-[#E50914]/15 border border-[#E50914]/35 text-[#E50914] flex items-center justify-center shrink-0">
                  <Globe className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-lg font-black font-['Outfit'] text-white">
                    {t('lists.make_public')}?
                  </h3>
                  <p className="text-xs text-slate-400">{list.name}</p>
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-2.5 text-xs text-amber-200 leading-relaxed">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>{t('lists.public_caution')}</span>
              </div>

              {errorMsg && (
                <div className="p-3.5 rounded-2xl bg-red-500/15 border border-red-500/35 text-xs text-red-200 font-medium leading-relaxed">
                  {errorMsg}
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => { setStep('menu'); setErrorMsg(null); }}
                  disabled={submitting}
                  className="px-5 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 hover:text-white text-xs font-bold cursor-pointer"
                >
                  {t('common.back')}
                </button>
                <button
                  type="button"
                  onClick={() => void handlePublish()}
                  disabled={submitting}
                  className="px-6 py-2.5 rounded-xl bg-[#E50914] hover:bg-red-700 disabled:opacity-40 text-white text-xs font-bold shadow-lg flex items-center gap-2 cursor-pointer"
                >
                  {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{t('lists.publish_confirm_cta')}</span>
                </button>
              </div>
            </div>
          )}

          {step === 'private-step-1' && (
            <div className="flex flex-col gap-4 relative z-10">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-amber-500/15 border border-amber-500/35 text-amber-400 flex items-center justify-center shrink-0">
                  <Lock className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-lg font-black font-['Outfit'] text-white leading-snug">
                    {t('lists.private_step1_title')}
                  </h3>
                </div>
              </div>

              {/* Eye SVG + current remix count right below the question */}
              <div className="p-4 rounded-2xl bg-white/[0.04] border border-white/10 flex items-center gap-3">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="w-5 h-5 text-sky-400 shrink-0"
                >
                  <path d="M2 12s3.636-7 10-7 10 7 10 7-3.636 7-10 7-10-7-10-7Z" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
                <span className="text-sm font-bold text-white">
                  {list.remixCount ?? 0} {(list.remixCount ?? 0) === 1 ? t('lists.remix_singular') : t('lists.remix_plural')}
                </span>
              </div>

              <p className="text-xs text-slate-400 leading-relaxed">
                {t('lists.private_step1_desc')}
              </p>

              <div className="flex items-center justify-end gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setStep('menu')}
                  className="px-5 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 hover:text-white text-xs font-bold cursor-pointer"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="button"
                  onClick={() => { setTypedName(''); setErrorMsg(null); setStep('private-step-2'); }}
                  className="px-6 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-black cursor-pointer transition-all"
                >
                  {t('lists.i_understand')}
                </button>
              </div>
            </div>
          )}

          {step === 'private-step-2' && (
            <div className="flex flex-col gap-4 relative z-10">
              <div>
                <h3 className="text-lg font-black font-['Outfit'] text-white">
                  {t('lists.private_step2_title')}
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  {t('lists.private_step2_desc')}
                </p>
              </div>

              {/* Exact list name + Copy button */}
              <div className="p-3 rounded-2xl bg-black/50 border border-white/15 flex items-center justify-between gap-2">
                <code className="text-sm font-bold text-white select-all truncate">{list.name}</code>
                <button
                  type="button"
                  onClick={handleCopyName}
                  className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  {copiedName ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedName ? t('common.copied') : t('lists.copy_name')}</span>
                </button>
              </div>

              <input
                value={typedName}
                onChange={(e) => {
                  setTypedName(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && exactNameMatch) void handleMakePrivate();
                }}
                placeholder={t('lists.private_step2_placeholder')}
                className="w-full bg-black/50 border border-white/15 focus:border-white/40 rounded-2xl px-4 py-3 text-white placeholder:text-slate-500 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-amber-500/40"
                autoFocus
                disabled={submitting}
              />

              {typedName.length > 0 && !exactNameMatch && (
                <p className="text-[11px] text-amber-400 font-semibold">
                  {t('lists.private_step2_exact_hint')}
                </p>
              )}

              {errorMsg && (
                <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-xs text-red-300 font-medium">
                  {errorMsg}
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setStep('private-step-1')}
                  disabled={submitting}
                  className="px-5 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 hover:text-white text-xs font-bold cursor-pointer"
                >
                  {t('common.back')}
                </button>
                <button
                  type="button"
                  onClick={() => void handleMakePrivate()}
                  disabled={!exactNameMatch || submitting}
                  className="px-6 py-2.5 rounded-xl bg-[#E50914] hover:bg-red-700 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-bold flex items-center gap-2 cursor-pointer"
                >
                  {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{t('lists.make_private_confirm')}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      <DynamicListsGuideModal isOpen={showGuide} onClose={() => setShowGuide(false)} />
    </>,
    document.body,
  );
};
