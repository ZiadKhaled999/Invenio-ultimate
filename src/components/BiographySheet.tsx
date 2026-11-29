import React, { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';

interface BiographySheetProps {
  isOpen: boolean;
  onClose: () => void;
  biography: string;
}

/* ---------- tiny markdown renderer (no extra deps) ---------- */

const renderInline = (text: string): React.ReactNode[] => {
  const nodes: React.ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) nodes.push(text.slice(lastIndex, match.index));
    const token = match[0];

    if (token.startsWith('**')) {
      nodes.push(<strong key={key++} className="font-bold text-white">{token.slice(2, -2)}</strong>);
    } else if (token.startsWith('`')) {
      nodes.push(
        <code key={key++} className="px-1.5 py-0.5 rounded-md bg-white/10 text-rose-300 font-mono text-[0.9em]">
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith('[')) {
      const linkMatch = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (linkMatch) {
        nodes.push(
          <a
            key={key++}
            href={linkMatch[2]}
            target="_blank"
            rel="noreferrer"
            className="text-[#00d2ff] underline decoration-[#00d2ff]/40 underline-offset-2 hover:text-white transition-colors"
          >
            {linkMatch[1]}
          </a>,
        );
      } else {
        nodes.push(token);
      }
    } else {
      nodes.push(<em key={key++} className="italic text-zinc-100">{token.slice(1, -1)}</em>);
    }

    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) nodes.push(text.slice(lastIndex));
  return nodes;
};

const MarkdownBody: React.FC<{ source: string }> = ({ source }) => {
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];
  const paragraph: string[] = [];
  let key = 0;
  let firstParagraph = true;

  const flushParagraph = () => {
    if (paragraph.length === 0) return;
    const lead = firstParagraph;
    firstParagraph = false;
    blocks.push(
      <p
        key={key++}
        className={`font-['Archivo_Black',sans-serif] font-normal leading-[1.9] tracking-normal text-zinc-100/90 ${
          lead ? 'text-[16px] sm:text-[17px] text-white' : 'text-[15px] sm:text-[16px]'
        }`}
      >
        {renderInline(paragraph.join(' '))}
      </p>,
    );
    paragraph.length = 0;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (!line.trim()) {
      flushParagraph();
      continue;
    }

    const heading = line.match(/^(#{1,6})\s+(.*)$/);
    if (heading) {
      flushParagraph();
      const level = heading[1].length;
      const className =
        level === 1
          ? 'text-2xl sm:text-3xl font-black text-white font-[\'Outfit\'] tracking-tight'
          : level === 2
            ? 'text-xl sm:text-2xl font-black text-white font-[\'Outfit\'] tracking-tight'
            : level === 3
              ? 'text-lg font-black text-white font-[\'Outfit\'] tracking-tight'
              : 'text-base font-black text-white font-[\'Outfit\'] tracking-tight';
      blocks.push(React.createElement(`h${level}`, { key: key++, className }, renderInline(heading[2])));
      continue;
    }

    if (/^(\*\*\*|---|___)\s*$/.test(line.trim())) {
      flushParagraph();
      blocks.push(<hr key={key++} className="border-white/15 my-1" />);
      continue;
    }

    if (/^>\s?/.test(line)) {
      flushParagraph();
      const quote: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) {
        quote.push(lines[i].replace(/^>\s?/, ''));
        i++;
      }
      i--;
      blocks.push(
        <blockquote
          key={key++}
          className="border-l-2 border-[#E50914]/60 pl-4 italic text-zinc-200 font-['Archivo_Black',sans-serif] font-normal text-[15px] sm:text-[16px] leading-[1.9]"
        >
          {renderInline(quote.join(' '))}
        </blockquote>,
      );
      continue;
    }

    if (/^[-*]\s+/.test(line)) {
      flushParagraph();
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^[-*]\s+/, ''));
        i++;
      }
      i--;
      blocks.push(
        <ul key={key++} className="list-disc pl-5 flex flex-col gap-1.5 font-['Archivo_Black',sans-serif] font-normal text-[15px] text-zinc-100/90 leading-[1.8] marker:text-[#E50914]">
          {items.map((item, idx) => <li key={idx}>{renderInline(item)}</li>)}
        </ul>,
      );
      continue;
    }

    if (/^\d+\.\s+/.test(line)) {
      flushParagraph();
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\d+\.\s+/, ''));
        i++;
      }
      i--;
      blocks.push(
        <ol key={key++} className="list-decimal pl-5 flex flex-col gap-1.5 font-['Archivo_Black',sans-serif] font-normal text-[15px] text-zinc-100/90 leading-[1.8] marker:text-[#E50914] marker:font-bold">
          {items.map((item, idx) => <li key={idx}>{renderInline(item)}</li>)}
        </ol>,
      );
      continue;
    }

    paragraph.push(line.trim());
  }

  flushParagraph();
  return <>{blocks}</>;
};

/* ---------- component ---------- */

export const BiographySheet: React.FC<BiographySheetProps> = ({ isOpen, onClose, biography }) => {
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

  const markdown = useMemo(() => {
    const paragraphs = biography
      .split(/\n\s*\n/)
      .map((p) => p.replace(/\s+/g, ' ').trim())
      .filter(Boolean);
    const parts: string[] = ['# Biography', ''];
    paragraphs.forEach((para, idx) => {
      if (idx > 0) parts.push('---', '');
      parts.push(para, '');
    });
    return parts.join('\n');
  }, [biography]);

  if (!shouldRender) return null;

  return (
    <div
      className={`fixed inset-0 z-[200] flex items-end md:items-center justify-center transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] p-0 md:p-6 ${
        animateIn
          ? 'backdrop-blur-md opacity-100 pointer-events-auto'
          : 'backdrop-blur-none opacity-0 pointer-events-none'
      }`}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Biography"
    >
      <div
        className={`relative w-full md:max-w-3xl lg:max-w-4xl max-h-[92vh] md:max-h-[86vh] flex flex-col overflow-hidden rounded-t-[2rem] md:rounded-3xl border-t md:border border-white/20 bg-white/[0.07] backdrop-blur-2xl shadow-[0_30px_80px_rgba(0,0,0,0.35)] transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] transform ${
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

        <button
          onClick={onClose}
          className="absolute top-4 right-4 z-10 w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-white/10 hover:bg-white/20 border border-white/20 flex items-center justify-center text-white transition-all active:scale-95 backdrop-blur-xl"
          aria-label="Close biography"
        >
          <X className="w-4.5 h-4.5 sm:w-5 sm:h-5" />
        </button>

        {/* MD preview body */}
        <div className="flex-1 overflow-y-auto px-6 sm:px-8 md:px-10 py-8 sm:py-10 scrollbar-none">
          <div className="flex flex-col gap-4">
            <MarkdownBody source={markdown} />
          </div>
        </div>
      </div>
    </div>
  );
};

export default BiographySheet;
