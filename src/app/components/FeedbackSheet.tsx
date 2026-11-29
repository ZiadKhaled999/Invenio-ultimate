import React, { useEffect, useState } from 'react';
import { useAuth } from '@clerk/react';
import { Star, Bug, X, Check, Send, MessageCircle } from 'lucide-react';

interface FeedbackSheetProps {
  isOpen: boolean;
  onClose: () => void;
  profileId?: string | null;
}

type Tab = 'rating' | 'bug';

export const FeedbackSheet: React.FC<FeedbackSheetProps> = ({ isOpen, onClose, profileId }) => {
  const { getToken } = useAuth();
  const [shouldRender, setShouldRender] = useState(isOpen);
  const [animateIn, setAnimateIn] = useState(false);
  const [tab, setTab] = useState<Tab>('rating');
  const [rating, setRating] = useState(0);
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setShouldRender(true);
      const frame = requestAnimationFrame(() => setTimeout(() => setAnimateIn(true), 20));
      return () => cancelAnimationFrame(frame);
    }
    setAnimateIn(false);
    const timer = setTimeout(() => setShouldRender(false), 400);
    return () => clearTimeout(timer);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [isOpen, onClose]);

  // Reset when opening
  useEffect(() => {
    if (!isOpen) return;
    setTab('rating');
    setRating(0);
    setMessage('');
    setSent(false);
    setError(null);
  }, [isOpen]);

  const canSubmit = Boolean(message.trim()) && (tab === 'bug' || rating > 0);

  const submit = async () => {
    if (!canSubmit || sending) return;
    setSending(true);
    setError(null);
    try {
      const token = await getToken();
      if (!token) throw new Error('Please sign in first.');
      const res = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          profileId,
          type: tab,
          rating: tab === 'rating' ? rating : null,
          message: message.trim(),
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.error || 'Could not send feedback.');
      }
      setSent(true);
      setTimeout(() => onClose(), 1200);
    } catch (e: any) {
      setError(e?.message || 'Could not send feedback.');
    } finally {
      setSending(false);
    }
  };

  if (!shouldRender) return null;

  return (
    <div
      className={`fixed inset-0 z-[220] flex items-end sm:items-center justify-center transition-all duration-400 ease-[cubic-bezier(0.16,1,0.3,1)] p-0 sm:p-6 ${
        animateIn
          ? 'backdrop-blur-2xl opacity-100 pointer-events-auto'
          : 'backdrop-blur-none opacity-0 pointer-events-none'
      }`}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Send feedback"
    >
      <div
        className={`relative w-full sm:max-w-md max-h-[92vh] sm:max-h-[86vh] flex flex-col overflow-hidden rounded-t-[2rem] sm:rounded-3xl border-t sm:border border-white/20 bg-white/[0.07] backdrop-blur-2xl shadow-[0_20px_70px_rgba(255,255,255,0.05)] transition-all duration-400 ease-[cubic-bezier(0.16,1,0.3,1)] transform ${
          animateIn
            ? 'opacity-100 translate-y-0 sm:translate-y-0 sm:scale-100'
            : 'opacity-0 translate-y-full sm:translate-y-4 sm:scale-[0.96]'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Grab handle (mobile) */}
        <div
          className="w-12 h-1.5 bg-white/40 rounded-full mx-auto mt-3 mb-1 sm:hidden cursor-pointer"
          onClick={onClose}
        />

        <div className="flex items-center gap-3 px-5 sm:px-6 pt-4 pb-3 border-b border-white/10 shrink-0">
          <div className="w-10 h-10 rounded-2xl bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
            <MessageCircle className="w-5 h-5 text-[#E50914]" />
          </div>
          <h2 className="flex-1 text-lg sm:text-xl font-black text-white font-['Outfit'] tracking-tight">
            Feedback
          </h2>
          <button
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 border border-white/10 flex items-center justify-center text-zinc-200 hover:text-white transition-all active:scale-95"
            aria-label="Close feedback"
          >
            <X className="w-4.5 h-4.5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex gap-2 px-5 sm:px-6 pt-3 shrink-0">
          {([
            { id: 'rating' as Tab, label: 'Rate the app', icon: Star },
            { id: 'bug' as Tab, label: 'Bug report', icon: Bug },
          ]).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => { setTab(id); setRating(0); setMessage(''); setError(null); }}
              className={`flex-1 flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-xs sm:text-sm font-bold border transition-all cursor-pointer ${
                tab === id
                  ? 'bg-white/20 border-white/30 text-white'
                  : 'bg-white/5 border-white/10 text-zinc-300 hover:bg-white/10'
              }`}
            >
              <Icon className="w-4 h-4" /> {label}
            </button>
          ))}
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto px-5 sm:px-6 py-5 flex flex-col gap-5">
          {tab === 'rating' && (
            <div className="flex flex-col gap-2">
              <span className="text-[10px] font-black uppercase tracking-[0.25em] text-zinc-300 font-['Outfit']">
                Your rating
              </span>
              <div className="flex items-center gap-2">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setRating(n)}
                    aria-label={`${n} star${n > 1 ? 's' : ''}`}
                    className="p-1 transition-all cursor-pointer active:scale-90 hover:scale-110"
                  >
                    <Star
                      className={`w-8 h-8 sm:w-9 sm:h-9 transition-colors ${
                        n <= rating ? 'fill-amber-400 text-amber-400' : 'text-zinc-500'
                      }`}
                    />
                  </button>
                ))}
                {rating > 0 && (
                  <span className="ml-2 text-sm font-black text-white font-['Outfit']">{rating}/5 stars</span>
                )}
              </div>
            </div>
          )}

          <div className="flex flex-col gap-2 flex-1">
            <span className="text-[10px] font-black uppercase tracking-[0.25em] text-zinc-300 font-['Outfit']">
              {tab === 'rating' ? 'Your thoughts' : 'The problem'}
            </span>
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={tab === 'rating' ? 'Tell us what you love about Invenio — positive vibes only 💌' : 'Explain your problem'}
              className="flex-1 min-h-[140px] w-full resize-none rounded-2xl bg-black/20 border border-white/15 focus:border-[#E50914]/60 focus:outline-none p-4 text-sm leading-relaxed text-zinc-100 placeholder:text-zinc-500 backdrop-blur-md"
            />
          </div>

          {error && <p className="text-xs text-red-300">{error}</p>}
          {sent && (
            <p className="text-sm text-emerald-300 flex items-center gap-2 font-bold">
              <Check className="w-4 h-4" /> Thank you for your feedback!
            </p>
          )}
        </div>

        <div className="px-5 sm:px-6 py-4 border-t border-white/10 shrink-0 flex justify-end">
          <button
            type="button"
            onClick={submit}
            disabled={!canSubmit || sending}
            className="px-6 py-2.5 rounded-full bg-[#E50914] hover:bg-[#C11119] disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-bold uppercase tracking-wider flex items-center gap-2 transition-all active:scale-95 cursor-pointer"
          >
            {sending ? 'Sending…' : 'Send feedback'}
            {!sending && <Send className="w-4 h-4" />}
          </button>
        </div>
      </div>
    </div>
  );
};

export default FeedbackSheet;
