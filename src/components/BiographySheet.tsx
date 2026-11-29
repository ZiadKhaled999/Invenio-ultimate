import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';

interface BiographySheetProps {
  isOpen: boolean;
  onClose: () => void;
  name?: string;
  biography: string;
}

/* ----------------------------- tiny markdown renderer ----------------------------- */
/** Inline markdown → React nodes. Everything is built as text/elements, never HTML. */
function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|\*[^*]+\*|_[^_]+_|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text))) {
    if (match.index > lastIndex) nodes.push(text.slice(lastIndex, match.index));
    const token = match[0];
    const key = `${keyPrefix}-${match.index}`;
    if (token.startsWith('**')) {
      nodes.push(<strong key={key} className="font-bold text-white">{token.slice(2, -2)}</strong>);
    } else if (token.startsWith('`')) {
      nodes.push(
        <code key={key} className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[0.9em] text-white">
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('[')) {
      const split = token.indexOf('](');
      const label = token.slice(1, split);
      const href = token.slice(split + 2, -1);
      if (/^https?:\/\//i.test(href)) {
        nodes.push(
          <a key={key} href={href} target="_blank" rel="noreferrer" className="text-[#00d2ff] underline underline-offset-2">
            {label}
          </a>
        );
      } else {
        nodes.push(label);
      }
    } else {
      nodes.push(<em key={key} className="italic">{token.slice(1, -1)}</em>);
    }
    lastIndex = match.index + token.length;
  }
  if (lastIndex < text.length) nodes.push(text.slice(lastIndex));
  return nodes;
}

type MdBlock =
  | { kind: 'heading'; level: 1 | 2 | 3; text: string }
  | { kind: 'paragraph'; text: string }
  | { kind: 'list'; ordered: boolean; items: string[] }
  | { kind: 'quote'; text: string }
  | { kind: 'hr' }
  | { kind: 'code'; text: string };

function parseMarkdown(md: string): MdBlock[] {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const blocks: MdBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }

    if (line.trim() === '---') { blocks.push({ kind: 'hr' }); i++; continue; }

    if (line.trim().startsWith('```')) {
      const code: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) { code.push(lines[i]); i++; }
      i++;
      blocks.push({ kind: 'code', text: code.join('\n') });
      continue;
    }

    const heading = line.match(/^(#{1,3})\s+(.*)$/);
    if (heading) {
      blocks.push({ kind: 'heading', level: heading[1].length as 1 | 2 | 3, text: heading[2] });
      i++;
      continue;
    }

    if (/^\s*([-*+]\s+|\d+\.\s+)/.test(line)) {
      const ordered = /^\s*\d+\.\s+/.test(line);
      const items: string[] = [];
      while (i < lines.length && /^\s*([-*+]\s+|\d+\.\s+)/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*([-*+]\s+|\d+\.\s+)/, ''));
        i++;
      }
      blocks.push({ kind: 'list', ordered, items });
      continue;
    }

    if (line.trimStart().startsWith('> ')) {
      const quote: string[] = [];
      while (i < lines.length && lines[i].trimStart().startsWith('> ')) {
        quote.push(lines[i].trimStart().slice(2));
        i++;
      }
      blocks.push({ kind: 'quote', text: quote.join(' ') });
      continue;
    }

    const paragraph: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,3}\s|>|[-*+]\s|\d+\.\s|```|---)/.test(lines[i].trim())) {
      paragraph.push(lines[i].trim());
      i++;
    }
    if (paragraph.length) blocks.push({ kind: 'paragraph', text: paragraph.join(' ') });
    else i++;
  }
  return blocks;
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

  const blocks = parseMarkdown(biography || '');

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
          <div className="flex flex-col gap-5">
            {blocks.map((block, idx) => {
              const key = `block-${idx}`;
              switch (block.kind) {
                case 'heading': {
                  const content = renderInline(block.text, key);
                  const headingClass = "font-['Outfit'] font-black tracking-tight text-white text-xl sm:text-2xl";
                  if (block.level === 1) return <h1 key={key} className={headingClass}>{content}</h1>;
                  if (block.level === 2) return <h2 key={key} className={headingClass}>{content}</h2>;
                  return <h3 key={key} className={headingClass}>{content}</h3>;
                }
                case 'list': {
                  const items = block.items.map((t, j) => (
                    <li key={`${key}-${j}`}>{renderInline(t, `${key}-${j}`)}</li>
                  ));
                  return block.ordered
                    ? <ol key={key} className="list-decimal pl-6 flex flex-col gap-2">{items}</ol>
                    : <ul key={key} className="list-disc pl-6 flex flex-col gap-2">{items}</ul>;
                }
                case 'quote':
                  return (
                    <blockquote key={key} className="border-l-2 border-[#E50914]/60 pl-4 text-zinc-300">
                      {renderInline(block.text, key)}
                    </blockquote>
                  );
                case 'hr':
                  return <hr key={key} className="border-white/10" />;
                case 'code':
                  return (
                    <pre key={key} className="rounded-xl bg-white/5 border border-white/10 p-4 overflow-x-auto font-mono text-sm">
                      <code>{block.text}</code>
                    </pre>
                  );
                default:
                  return <p key={key}>{renderInline(block.text, key)}</p>;
              }
            })}
            {blocks.length === 0 && <p className="text-sm text-zinc-400 italic">No biography available.</p>}
          </div>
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
