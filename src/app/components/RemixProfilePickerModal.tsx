import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Repeat, Baby, Check, Loader2 } from 'lucide-react';
import { getProfiles, type Profile } from '../lib/profiles.js';
import { remixPublicListRemoteApi } from '../lib/listsApi.js';
import type { MediaList } from '../types.js';
import { useTranslation } from '../i18n/index.js';

interface RemixProfilePickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  slug: string;
  listName: string;
  sourceAuthorProfileId?: string | null;
  isOwnerAccount?: boolean;
  activeProfileId?: string | null;
  onRemixed?: (createdList: MediaList, targetProfile: Profile) => void;
}

export const RemixProfilePickerModal: React.FC<RemixProfilePickerModalProps> = ({
  isOpen,
  onClose,
  slug,
  listName,
  sourceAuthorProfileId,
  isOwnerAccount = false,
  activeProfileId,
  onRemixed,
}) => {
  const { t } = useTranslation();
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [loadingProfileId, setLoadingProfileId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successProfile, setSuccessProfile] = useState<{ profile: Profile; list: MediaList } | null>(null);

  useEffect(() => {
    if (isOpen) {
      setProfiles(getProfiles());
      setLoadingProfileId(null);
      setErrorMsg(null);
      setSuccessProfile(null);
    }
  }, [isOpen]);

  if (!isOpen || typeof document === 'undefined') return null;

  const handleSelectProfile = async (profile: Profile) => {
    if (loadingProfileId) return;
    setLoadingProfileId(profile.id);
    setErrorMsg(null);
    const res = await remixPublicListRemoteApi(slug, profile.id);
    setLoadingProfileId(null);
    if (!res.ok || !res.data) {
      setErrorMsg(res.error || 'Could not remix this list.');
      return;
    }
    setSuccessProfile({ profile, list: res.data });
    onRemixed?.(res.data, profile);
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] bg-black/80 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fadeIn"
      onClick={() => { if (!loadingProfileId) onClose(); }}
    >
      <div
        className="relative w-full max-w-md bg-zinc-900/95 sm:bg-zinc-900/90 backdrop-blur-3xl border-t sm:border border-white/20 rounded-t-[32px] sm:rounded-3xl p-6 pb-10 sm:p-8 shadow-[0_20px_60px_rgba(0,0,0,0.95)] flex flex-col gap-5 animate-slideUp sm:animate-scaleUp overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-12 h-1.5 bg-white/25 rounded-full mx-auto mb-1 shrink-0 sm:hidden" />
        <div className="absolute -top-24 -left-24 w-60 h-60 bg-[#E50914]/15 rounded-full blur-3xl pointer-events-none" />

        <button
          type="button"
          onClick={() => { if (!loadingProfileId) onClose(); }}
          className="absolute top-5 right-5 w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white flex items-center justify-center transition-all cursor-pointer z-10"
          title={t('common.close')}
        >
          <X className="w-4 h-4" />
        </button>

        {successProfile ? (
          <div className="flex flex-col items-center text-center gap-4 py-2 relative z-10">
            <div className="w-14 h-14 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-400 flex items-center justify-center">
              <Check className="w-7 h-7 stroke-[2.5]" />
            </div>
            <div>
              <h3 className="text-xl font-black font-['Outfit'] text-white">
                {t('public_list.remixed_success_title')}
              </h3>
              <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
                {t('public_list.remixed_success_desc')
                  .replace('{name}', listName)
                  .replace('{profile}', successProfile.profile.name)}
              </p>
              {successProfile.profile.isKids && (
                <p className="text-[11px] text-amber-300 mt-2">
                  {t('public_list.kids_filtered_remix_note')}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="mt-1 px-6 py-2.5 rounded-xl bg-white hover:bg-slate-200 text-black text-xs font-black cursor-pointer transition-all"
            >
              {t('common.done')}
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-4 relative z-10">
            <div className="flex items-center gap-3.5 pr-8">
              <div className="w-11 h-11 rounded-2xl bg-[#E50914]/15 border border-[#E50914]/35 text-[#E50914] flex items-center justify-center shrink-0">
                <Repeat className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-lg font-black font-['Outfit'] text-white truncate">
                  {t('public_list.remix_picker_title')}
                </h3>
                <p className="text-xs text-slate-400 truncate">
                  {t('public_list.remix_picker_subtitle').replace('{name}', listName)}
                </p>
              </div>
            </div>

            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {profiles.map((p) => {
                const isSourceCreator = Boolean(isOwnerAccount && sourceAuthorProfileId && p.id === sourceAuthorProfileId);
                const isBusy = loadingProfileId === p.id;
                const isCurrentActive = p.id === activeProfileId;
                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={isSourceCreator || Boolean(loadingProfileId)}
                    onClick={() => void handleSelectProfile(p)}
                    className={`w-full px-4 py-3 rounded-2xl border flex items-center gap-3.5 text-left transition-all ${
                      isSourceCreator
                        ? 'bg-white/[0.02] border-white/5 opacity-50 cursor-not-allowed'
                        : 'bg-white/[0.05] hover:bg-white/10 border-white/10 hover:border-white/25 cursor-pointer active:scale-[0.99]'
                    }`}
                  >
                    <img
                      src={p.avatar}
                      alt={p.name}
                      className="w-10 h-10 rounded-xl object-cover bg-zinc-800 border border-white/15 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-white truncate">{p.name}</span>
                        {isCurrentActive && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/10 text-slate-300">
                            {t('common.active')}
                          </span>
                        )}
                      </div>
                      {p.isKids ? (
                        <p className="text-[11px] text-amber-300 font-semibold flex items-center gap-1 mt-0.5">
                          <Baby className="w-3 h-3" />
                          <span>{t('profiles.kids_profile')} · Auto-filters mature titles</span>
                        </p>
                      ) : isSourceCreator ? (
                        <p className="text-[11px] text-slate-400 mt-0.5">Original author profile</p>
                      ) : (
                        <p className="text-[11px] text-slate-400 mt-0.5">Clones an independent private copy</p>
                      )}
                    </div>
                    {isBusy && <Loader2 className="w-4 h-4 text-white animate-spin shrink-0" />}
                  </button>
                );
              })}
            </div>

            {errorMsg && (
              <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-xs text-red-300">
                {errorMsg}
              </div>
            )}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
};
