import React from 'react';

/** Safely renders a small, common subset of Markdown as React nodes. */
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

export function MarkdownPreview({
  content,
  className = '',
  emptyLabel = 'Nothing here yet.',
}: {
  content: string;
  className?: string;
  emptyLabel?: string;
}) {
  const blocks = parseMarkdown(content || '');
  return (
    <div className={`flex flex-col gap-5 ${className}`}>
      {blocks.map((block, idx) => {
        const key = `block-${idx}`;
        switch (block.kind) {
          case 'heading': {
            const inner = renderInline(block.text, key);
            const headingClass = "font-['Outfit'] font-black tracking-tight text-white text-xl sm:text-2xl";
            if (block.level === 1) return <h1 key={key} className={headingClass}>{inner}</h1>;
            if (block.level === 2) return <h2 key={key} className={headingClass}>{inner}</h2>;
            return <h3 key={key} className={headingClass}>{inner}</h3>;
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
      {blocks.length === 0 && <p className="text-sm text-zinc-400 italic">{emptyLabel}</p>}
    </div>
  );
}
