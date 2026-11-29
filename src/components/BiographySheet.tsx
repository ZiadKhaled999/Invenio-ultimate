import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { MarkdownPreview } from '../app/lib/markdown.js';

interface BiographySheetProps {
  isOpen: boolean;
  onClose: () => void;
  name?: string;
  biography: string;
}

export const BiographySheet: React.FC<BiographySheetProps> = ({
  isOpen,
  onClose,
  name,
  biography,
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

  return (
    <div
      className={`fixed inset-0 z-[200] flex items-end md:items-center justify-center transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] p-0 md:p-6 ${
        animateIn
          ? 'bg-white/[0.03] backdrop-blur-2xl opacity-100 pointer-events-auto'
          : 'bg-transparent backdrop-blur-none opacity-0 pointer-events-none'
      }`}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={name ? `Biography of ${name}` : 'Full biography'}
    >
      <div
        className={`relative w-full md:max-w-3xl lg:max-w-4xl max-h-[92vh] md:max-h-[86vh] flex flex-col overflow-hidden rounded-t-[2rem] md:rounded-3xl border-t md:border border-white/20 bg-white/[0.07] backdrop-blur-2xl shadow-[0_20px_70px_rgba(255,255,255,0.06)] transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] transform ${
          animateIn
            ? 'opacity-100 translate-y-0 md:translate-y-0 md:scale-100'
            : 'opacity-0 translate-y-full md:translate-y-4 md:scale-[0.96]'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Grab handle (mobile) */}
        <div
          className="w-12 h-1.5 bg-white/40 rounded-full mx-auto mt-3 mb-1 shrink-0 md:hidden cursor-pointer"
          onClick={onClose}
        />

        {/* Header — name only, no person metadata */}
        <div className="flex items-center gap-4 px-6 sm:px-8 pt-4 pb-4 border-b border-white/10 shrink-0">
          <div className="flex-1 min-w-0">
            <p className="text-[10px] font-black uppercase tracking-[0.3em] text-[#E50914] font-['Outfit']">Biography</p>
            <h2 className="text-lg sm:text-2xl font-black text-white font-['Outfit'] tracking-tight truncate">
              {name || 'Full Biography'}
            </h2>
          </div>
          <button
            onClick={onClose}
            className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-white/10 hover:bg-white/20 border border-white/10 flex items-center justify-center text-zinc-200 hover:text-white transition-all active:scale-95 shrink-0"
            aria-label="Close biography"
          >
            <X className="w-4.5 h-4.5 sm:w-5 sm:h-5" />
          </button>
        </div>

        {/* Markdown preview body — same font as the hero biography */}
        <div className="flex-1 overflow-y-auto px-6 sm:px-8 py-6 scrollbar-none font-['Archivo_Black',sans-serif] font-normal not-italic text-[16px] sm:text-[17px] leading-[1.85] text-zinc-100">
          <MarkdownPreview content={biography} emptyLabel="No biography available." />
        </div>

        {/* Footer — close only */}
        <div className="px-6 sm:px-8 py-4 border-t border-white/10 shrink-0 flex justify-end">
          <button
            onClick={onClose}
            className="px-5 py-2 rounded-full bg-white/10 hover:bg-white/20 border border-white/10 text-xs font-bold text-white transition-all active:scale-95 font-['Outfit']"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

export default BiographySheet;
