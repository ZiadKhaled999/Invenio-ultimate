import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Lock,
  Globe,
  Sparkles,
  Repeat,
  ShieldCheck,
  Eye,
  GripVertical,
  Link2,
  ArrowRight,
  Snowflake,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { useTranslation } from '../i18n/index.js';

interface DynamicListsGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const DynamicListsGuideModal: React.FC<DynamicListsGuideModalProps> = ({ isOpen, onClose }) => {
  const { t } = useTranslation();

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[10050] bg-black/85 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fadeIn"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-3xl bg-[#121214]/95 border-t sm:border border-white/15 rounded-t-[32px] sm:rounded-3xl shadow-[0_24px_80px_rgba(0,0,0,0.95)] flex flex-col max-h-[90vh] overflow-hidden animate-slideUp sm:animate-scaleUp font-['Plus_Jakarta_Sans',sans-serif]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile grab handle */}
        <div className="w-12 h-1.5 bg-white/25 rounded-full mx-auto mt-3 shrink-0 sm:hidden" />

        {/* Ambient glow */}
        <div className="absolute -top-28 -right-24 w-72 h-72 bg-[#E50914]/15 rounded-full blur-3xl pointer-events-none" />

        {/* Sticky Header */}
        <div className="px-6 sm:px-8 pt-5 pb-4 border-b border-white/10 flex items-start justify-between gap-4 relative z-10 shrink-0">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-[#E50914]/15 border border-[#E50914]/35 text-[#E50914] flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-xl sm:text-2xl font-black font-['Outfit'] text-white tracking-tight">
                {t('guide.title')}
              </h2>
              <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
                {t('guide.subtitle')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white flex items-center justify-center transition-all cursor-pointer shrink-0"
            aria-label={t('common.close')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="px-6 sm:px-8 py-6 overflow-y-auto space-y-8 text-slate-200 relative z-10">
          {/* Section 1: Watchlist vs Custom Lists Chart */}
          <section className="space-y-3">
            <h3 className="text-base sm:text-lg font-black font-['Outfit'] text-white flex items-center gap-2">
              <Lock className="w-4 h-4 text-emerald-400" />
              <span>1. Your Watchlist vs. Dynamic Custom Lists</span>
            </h3>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Your main <strong className="text-white">Watchlist</strong> is always 100% private — nobody can see it or get a link to it.
              Only your <strong className="text-white">Custom Lists</strong> in the folders section below can be shared publicly.
            </p>

            {/* Visual Comparison Diagram */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black uppercase tracking-wider text-emerald-400">Main Watchlist</span>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 text-[10px] font-bold">Private Forever</span>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Your personal save queue. Never receives a public URL and never shows up on shared pages.
                </p>
              </div>
              <div className="rounded-2xl bg-[#E50914]/10 border border-[#E50914]/30 p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black uppercase tracking-wider text-red-300">Dynamic Custom Lists</span>
                  <span className="px-2 py-0.5 rounded-full bg-red-500/20 text-red-200 text-[10px] font-bold">Off by Default</span>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Turn <strong className="text-white">Make it public</strong> ON to generate a permanent <code className="px-1.5 py-0.5 rounded bg-black/40 text-white font-mono text-[11px]">/l/abc123</code> link that updates live whenever you add, remove, or reorder titles.
                </p>
              </div>
            </div>
          </section>

          {/* Section 2: SVG Flowchart — How Live Sharing & Visitor Funnel Works */}
          <section className="space-y-3">
            <h3 className="text-base sm:text-lg font-black font-['Outfit'] text-white flex items-center gap-2">
              <Globe className="w-4 h-4 text-sky-400" />
              <span>2. How Live Sharing &amp; Visitor Previews Work</span>
            </h3>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Every time you add a new movie, remove an old one, or drag items into a better watch order, your shared link updates in real time — no need to resend a new URL!
            </p>

            {/* Illustrated SVG Workflow Chart */}
            <div className="rounded-2xl bg-black/50 border border-white/10 p-4 overflow-x-auto">
              <svg viewBox="0 0 760 155" className="w-full min-w-[540px] h-auto" role="img" aria-label="Dynamic List Sharing Flowchart">
                <defs>
                  <linearGradient id="dlCardGrad" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#1f1f24" />
                    <stop offset="100%" stopColor="#141417" />
                  </linearGradient>
                  <linearGradient id="dlRedGrad" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#E50914" stopOpacity="0.28" />
                    <stop offset="100%" stopColor="#E50914" stopOpacity="0.08" />
                  </linearGradient>
                </defs>

                {/* Step 1 */}
                <rect x="8" y="18" width="166" height="118" rx="16" fill="url(#dlCardGrad)" stroke="rgba(255,255,255,0.16)" />
                <text x="24" y="44" fill="#94a3b8" fontSize="10" fontWeight="800">STEP 1 · CURATE</text>
                <text x="24" y="68" fill="#ffffff" fontSize="14" fontWeight="800">Build &amp; Order</text>
                <text x="24" y="88" fill="#cbd5e1" fontSize="11">Add titles &amp; drag ≡</text>
                <text x="24" y="105" fill="#cbd5e1" fontSize="11">handles into your exact</text>
                <text x="24" y="122" fill="#cbd5e1" fontSize="11">watch sequence.</text>

                {/* Arrow 1 -> 2 */}
                <path d="M180 77 L200 77" stroke="#E50914" strokeWidth="2.5" strokeLinecap="round" />
                <polygon points="200,72 208,77 200,82" fill="#E50914" />

                {/* Step 2 */}
                <rect x="212" y="18" width="166" height="118" rx="16" fill="url(#dlRedGrad)" stroke="rgba(229,9,20,0.45)" />
                <text x="228" y="44" fill="#fca5a5" fontSize="10" fontWeight="800">STEP 2 · PUBLISH</text>
                <text x="228" y="68" fill="#ffffff" fontSize="14" fontWeight="800">Permanent Link</text>
                <rect x="228" y="80" width="134" height="24" rx="7" fill="rgba(0,0,0,0.55)" stroke="rgba(255,255,255,0.15)" />
                <text x="238" y="96" fill="#ffffff" fontSize="11" fontFamily="monospace">/l/abc123</text>
                <text x="228" y="122" fill="#e2e8f0" fontSize="11">Live-synced automatically.</text>

                {/* Arrow 2 -> 3 */}
                <path d="M384 77 L404 77" stroke="#38bdf8" strokeWidth="2.5" strokeLinecap="round" />
                <polygon points="404,72 412,77 404,82" fill="#38bdf8" />

                {/* Step 3 */}
                <rect x="416" y="18" width="166" height="118" rx="16" fill="url(#dlCardGrad)" stroke="rgba(56,189,248,0.35)" />
                <text x="432" y="44" fill="#7dd3fc" fontSize="10" fontWeight="800">STEP 3 · PREVIEW</text>
                <text x="432" y="68" fill="#ffffff" fontSize="14" fontWeight="800">Zero Login Wall</text>
                <text x="432" y="88" fill="#cbd5e1" fontSize="11">Friends open that link</text>
                <text x="432" y="105" fill="#cbd5e1" fontSize="11">right away &amp; watch</text>
                <text x="432" y="122" fill="#cbd5e1" fontSize="11">trailers + cast info.</text>

                {/* Arrow 3 -> 4 */}
                <path d="M588 77 L608 77" stroke="#34d399" strokeWidth="2.5" strokeLinecap="round" />
                <polygon points="608,72 616,77 608,82" fill="#34d399" />

                {/* Step 4 */}
                <rect x="620" y="18" width="132" height="118" rx="16" fill="url(#dlCardGrad)" stroke="rgba(52,211,153,0.4)" />
                <text x="634" y="44" fill="#6ee7b7" fontSize="10" fontWeight="800">STEP 4 · JOIN</text>
                <text x="634" y="68" fill="#ffffff" fontSize="14" fontWeight="800">Stream &amp; Remix</text>
                <text x="634" y="88" fill="#cbd5e1" fontSize="11">Sign in returns</text>
                <text x="634" y="105" fill="#cbd5e1" fontSize="11">straight back to</text>
                <text x="634" y="122" fill="#cbd5e1" fontSize="11">this exact list!</text>
              </svg>
            </div>
          </section>

          {/* Section 3: Remixing & The Anti-Spam Real Edit Rule */}
          <section className="space-y-3">
            <h3 className="text-base sm:text-lg font-black font-['Outfit'] text-white flex items-center gap-2">
              <Repeat className="w-4 h-4 text-amber-400" />
              <span>3. Remixing Lists &amp; Making Remixes Public (Real-Edit Rule)</span>
            </h3>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Found someone&apos;s great <strong className="text-white">&ldquo;Marvel Chronological Watch Order&rdquo;</strong>? Click <strong className="text-white">Remix</strong> to clone an independent private copy into any profile in your household. Inside your private folder, you&apos;ll see a small badge noting who originally inspired it.
            </p>

            {/* Diagram explaining Unlock Rule */}
            <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-4 space-y-3">
              <div className="text-xs font-bold text-amber-300 uppercase tracking-wider flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>Why can&apos;t an untouched remix be republished right away?</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <div className="rounded-xl bg-red-500/10 border border-red-500/25 p-3 space-y-1">
                  <p className="font-bold text-red-300">Blocked (No Real Changes)</p>
                  <p className="text-slate-300">
                    Just renaming the list or adding a movie then immediately removing it keeps the exact same titles &amp; order — so publishing stays locked to prevent duplicate spam.
                  </p>
                </div>
                <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 p-3 space-y-1">
                  <p className="font-bold text-emerald-300 flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Unlocks Publishing</span>
                  </p>
                  <p className="text-slate-300">
                    Add new titles, remove titles you don&apos;t want, or drag <GripVertical className="inline w-3.5 h-3.5" /> items into a brand-new order.
                  </p>
                </div>
                <div className="rounded-xl bg-sky-500/10 border border-sky-500/25 p-3 space-y-1">
                  <p className="font-bold text-sky-300 flex items-center gap-1">
                    <Link2 className="w-3.5 h-3.5" />
                    <span>Fresh Clean Credit</span>
                  </p>
                  <p className="text-slate-300">
                    Once you make real edits and publish, your new <code className="text-white">/l/xyz</code> page belongs cleanly to you with your own profile name and avatar.
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* Section 4: Privacy Controls, Remix Stats, Kids & Frozen Rules */}
          <section className="space-y-3">
            <h3 className="text-base sm:text-lg font-black font-['Outfit'] text-white flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span>4. Safety, Privacy &amp; Special Safeguards</span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-4 flex items-start gap-3">
                <Eye className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-bold text-white">Author-Only Remix Counter</p>
                  <p className="text-slate-400 leading-relaxed">
                    Only the profile that created the list can see how many times other people remixed it. Visitors never see this counter.
                  </p>
                </div>
              </div>
              <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-4 flex items-start gap-3">
                <Lock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-bold text-white">Two-Step Lock to Make Private</p>
                  <p className="text-slate-400 leading-relaxed">
                    Turning a live list private lives inside the <strong>···</strong> menu and requires typing the list&apos;s exact name (case-sensitive!) so you never break shared links by accident.
                  </p>
                </div>
              </div>
              <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-4 flex items-start gap-3">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-bold text-white">Automatic Kids Filter</p>
                  <p className="text-slate-400 leading-relaxed">
                    Kids profiles cannot publish lists. If a Kids profile opens or remixes a shared list, mature (PG-13 / R / 18+) titles are automatically hidden.
                  </p>
                </div>
              </div>
              <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-4 flex items-start gap-3">
                <Snowflake className="w-4 h-4 text-cyan-300 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-bold text-white">Frozen Read-Only Preservation</p>
                  <p className="text-slate-400 leading-relaxed">
                    If you delete a profile, its private lists are deleted, while its public lists stay online forever as frozen read-only snapshots so shared links never die.
                  </p>
                </div>
              </div>
            </div>
          </section>
        </div>

        {/* Footer CTA */}
        <div className="px-6 sm:px-8 py-4 border-t border-white/10 bg-black/40 flex items-center justify-between gap-3 shrink-0 relative z-10">
          <span className="text-xs text-slate-400 hidden sm:inline">
            Your draft list stays saved right behind this guide.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="ml-auto px-6 py-2.5 rounded-xl bg-white hover:bg-slate-200 text-black text-xs font-black flex items-center gap-1.5 transition-all cursor-pointer active:scale-95"
          >
            <span>Got it, back to my list</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
};
