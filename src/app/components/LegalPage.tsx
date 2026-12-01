import React, { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { ArrowLeft } from 'lucide-react';
import { LEGAL_DOCUMENTS, LEGAL_DOC_ORDER, type LegalDocId } from '../lib/legalContent.js';

interface LegalPageProps {
  activeDoc: LegalDocId;
  onSelectDoc: (doc: LegalDocId) => void;
  onBack: () => void;
}

/**
 * Minimalist full-page reader for Privacy Policy, Terms of Service,
 * Terms & Conditions, and DMCA Policy (no modal pop-up).
 */
export const LegalPage: React.FC<LegalPageProps> = ({
  activeDoc,
  onSelectDoc,
  onBack,
}) => {
  const doc = LEGAL_DOCUMENTS[activeDoc];
  const rootRef = useRef<HTMLDivElement | null>(null);

  const scrollToTop = useCallback(() => {
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
      if (document.documentElement) document.documentElement.scrollTop = 0;
      if (document.body) document.body.scrollTop = 0;
    }
    if (rootRef.current) {
      rootRef.current.scrollTop = 0;
    }
    let parent = rootRef.current?.parentElement;
    while (parent) {
      if (parent.scrollTop > 0) {
        parent.scrollTop = 0;
      }
      parent = parent.parentElement;
    }
  }, []);

  useLayoutEffect(() => {
    scrollToTop();
    const rafId = requestAnimationFrame(scrollToTop);
    const timer = setTimeout(scrollToTop, 60);
    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(timer);
    };
  }, [activeDoc, scrollToTop]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onBack();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onBack]);

  return (
    <div
      ref={rootRef}
      className="min-h-screen bg-[#000000] text-zinc-200 font-['Plus_Jakarta_Sans',sans-serif] selection:bg-[#E50914] selection:text-white flex flex-col"
    >
      {/* Minimalist sticky top bar */}
      <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-[#000000]/90 backdrop-blur-md">
        <div className="max-w-3xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 text-xs sm:text-sm font-medium text-zinc-400 hover:text-white transition-colors cursor-pointer py-1.5"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>

          <img
            src="/invenio-logo-CV1SI3oe.png"
            alt="INVENIO"
            className="h-5 sm:h-6 object-contain opacity-85 select-none pointer-events-none"
          />

          <span className="text-[11px] text-zinc-500 hidden sm:inline">
            {doc.effectiveDate}
          </span>
        </div>

        {/* Quiet minimalist document switcher */}
        <nav
          aria-label="Legal documents"
          className="max-w-3xl mx-auto px-5 sm:px-8 flex items-center gap-6 overflow-x-auto scrollbar-none border-t border-white/[0.04]"
        >
          {LEGAL_DOC_ORDER.map((id) => {
            const item = LEGAL_DOCUMENTS[id];
            const isActive = id === activeDoc;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  onSelectDoc(id);
                  scrollToTop();
                }}
                className={`relative py-3 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  isActive ? 'text-white' : 'text-zinc-500 hover:text-zinc-300'
                }`}
              >
                {item.shortTitle}
                {isActive && (
                  <span className="absolute left-0 right-0 bottom-0 h-[1.5px] bg-[#E50914]" />
                )}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Clean editorial reading column */}
      <main className="flex-1 w-full max-w-3xl mx-auto px-5 sm:px-8 py-12 sm:py-16 space-y-10">
        <div className="space-y-3 border-b border-white/[0.07] pb-8">
          <p className="text-[11px] uppercase tracking-[0.2em] text-zinc-500 font-medium">
            {doc.jurisdictionTag}
          </p>
          <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-white">
            {doc.title}
          </h1>
          <p className="text-sm text-zinc-400 leading-relaxed">
            {doc.subtitle}
          </p>
        </div>

        <p className="text-sm sm:text-[15px] text-zinc-300 leading-relaxed">
          {doc.preamble}
        </p>

        <div className="space-y-9">
          {doc.sections.map((section) => (
            <section key={section.heading} className="space-y-3">
              <h2 className="text-sm sm:text-base font-semibold text-white tracking-tight">
                {section.heading}
              </h2>
              {section.paragraphs.map((p, idx) => (
                <p key={idx} className="text-sm text-zinc-400 leading-relaxed">
                  {p}
                </p>
              ))}
              {section.bullets && section.bullets.length > 0 && (
                <ul className="space-y-2 pt-1 pl-4 border-l border-white/[0.08]">
                  {section.bullets.map((b, idx) => (
                    <li key={idx} className="text-sm text-zinc-400 leading-relaxed">
                      {b}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>
      </main>
    </div>
  );
};
