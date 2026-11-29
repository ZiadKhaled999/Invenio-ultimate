import React, { useEffect, useState } from 'react';
import { X, User, Calendar, MapPin, Clock } from 'lucide-react';

interface BiographySheetProps {
  isOpen: boolean;
  onClose: () => void;
  name: string;
  biography: string;
  birthday?: string;
  placeOfBirth?: string;
  profileUrl?: string;
}

const splitParagraphs = (text: string): string[] =>
  text
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

export const BiographySheet: React.FC<BiographySheetProps> = ({
  isOpen,
  onClose,
  name,
  biography,
  birthday,
  placeOfBirth,
  profileUrl,
}) => {
  const [shouldRender, setShouldRender] = useState(isOpen);
  const [animateIn, setAnimateIn] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setShouldRender(true);
      const frame = requestAnimationFrame(() => {
        setTimeout(() => setAnimateIn(true), 20);
      });
      return () => cancelAnimationFrame(frame);
    } else {
      setAnimateIn(false);
      const timer = setTimeout(() => setShouldRender(false), 480);
      return () => clearTimeout(timer);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [isOpen, onClose]);

  if (!shouldRender) return null;

  const paragraphs = splitParagraphs(biography);
  const wordCount = biography.split(/\s+/).filter(Boolean).length;
  const readMinutes = Math.max(1, Math.round(wordCount / 200));

  return (
    <div
      className={`fixed inset-0 z-[200] flex items-end md:items-center justify-center transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] p-0 md:p-6 ${
        animateIn
          ? 'bg-black/75 backdrop-blur-md opacity-100 pointer-events-auto'
          : 'bg-black/0 backdrop-blur-none opacity-0 pointer-events-none'
      }`}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Biography of ${name}`}
    >
      <div
        className={`relative w-full md:max-w-3xl lg:max-w-4xl max-h-[92vh] md:max-h-[86vh] flex flex-col overflow-hidden rounded-t-[2rem] md:rounded-3xl border-t md:border border-white/15 bg-[#0b0d12]/60 backdrop-blur-2xl shadow-[0_30px_80px_rgba(0,0,0,0.85)] transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] transform ${
          animateIn
            ? 'opacity-100 translate-y-0 md:translate-y-0 md:scale-100'
            : 'opacity-0 translate-y-full md:translate-y-4 md:scale-[0.96]'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Grab handle (mobile) */}
        <div
          className="w-12 h-1.5 bg-white/30 rounded-full mx-auto mt-3 mb-1 shrink-0 md:hidden cursor-pointer"
          onClick={onClose}
        />

        {/* Header */}
        <div className="flex items-center gap-4 px-6 sm:px-8 pt-4 pb-4 border-b border-white/10 shrink-0">
          {profileUrl ? (
            <img
              src={profileUrl}
              alt={name}
              className="w-12 h-12 rounded-full object-cover border border-white/20 shrink-0"
              referrerPolicy="no-referrer"
            />
          ) : (
            <div className="w-12 h-12 rounded-full bg-white/10 border border-white/20 flex items-center justify-center shrink-0">
              <User className="w-5 h-5 text-zinc-400" />
            </div>
          )}
          <div className="flex-1 min-w-0">
            <p className="text-[10px] font-black uppercase tracking-[0.3em] text-[#E50914]">Biography</p>
            <h2 className="text-lg sm:text-2xl font-black text-white font-['Outfit'] tracking-tight truncate">
              {name}
            </h2>
            <div className="flex flex-wrap items-center gap-3 mt-1 text-xs text-zinc-400">
              {birthday && (
                <span className="flex items-center gap-1">
                  <Calendar className="w-3 h-3" />
                  {birthday}
                </span>
              )}
              {placeOfBirth && (
                <span className="flex items-center gap-1">
                  <MapPin className="w-3 h-3" />
                  {placeOfBirth}
                </span>
              )}
              <span className="flex items-center gap-1">
                <Clock className="w-3 h-3" />
                {readMinutes} min read
              </span>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-white/10 hover:bg-white/20 border border-white/10 flex items-center justify-center text-zinc-300 hover:text-white transition-all active:scale-95 shrink-0"
            aria-label="Close biography"
          >
            <X className="w-4.5 h-4.5 sm:w-5 sm:h-5" />
          </button>
        </div>

        {/* Structured body */}
        <div className="flex-1 overflow-y-auto px-6 sm:px-8 py-6 scrollbar-none">
          <div className="flex flex-col gap-5">
            {paragraphs.map((para, idx) => (
              <p
                key={idx}
                className={`text-[15px] sm:text-[17px] leading-[1.9] tracking-normal text-zinc-100 ${
                  idx === 0
                    ? 'first-letter:text-3xl first-letter:font-black first-letter:text-[#E50914] first-letter:mr-1 first-letter:float-left first-letter:leading-none'
                    : ''
                }`}
              >
                {para}
              </p>
            ))}
            {paragraphs.length === 0 && (
              <p className="text-sm text-zinc-400 italic">No biography available.</p>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 sm:px-8 py-4 border-t border-white/10 shrink-0 flex items-center justify-between">
          <span className="text-xs text-zinc-500 font-bold">
            {paragraphs.length} paragraph{paragraphs.length === 1 ? '' : 's'}
          </span>
          <button
            onClick={onClose}
            className="px-5 py-2 rounded-full bg-white/10 hover:bg-white/20 border border-white/10 text-xs font-bold text-white transition-all active:scale-95"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

export default BiographySheet;
