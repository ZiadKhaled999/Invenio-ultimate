import React, { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  ArrowLeft,
  Eye,
  GripVertical,
  Lock,
  Link2,
  ShieldCheck,
  Snowflake,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import {
  DOCS_DOCUMENTS,
  DOCS_ORDER,
  type DocsDocId,
} from '../lib/docsContent.js';

interface DocsPageProps {
  activeDoc: DocsDocId;
  onSelectDoc: (doc: DocsDocId) => void;
  onBack: () => void;
}

interface ChartSeriesSpec {
  key: string;
  label: string;
  color: string;
}

interface ChartBlockSpec {
  type: 'bar' | 'area';
  title: string;
  subtitle?: string;
  data: Array<Record<string, string | number>>;
  series: ChartSeriesSpec[];
}

const MarkdownChartBlock: React.FC<{ rawJson: string }> = ({ rawJson }) => {
  let spec: ChartBlockSpec | null = null;
  try {
    spec = JSON.parse(rawJson) as ChartBlockSpec;
  } catch {
    return null;
  }
  if (!spec || !Array.isArray(spec.data) || !Array.isArray(spec.series)) {
    return null;
  }

  const xKey = Object.keys(spec.data[0] || {})[0] || 'name';

  return (
    <figure className="my-6 rounded-xl border border-white/10 bg-[#070709] p-5 space-y-4">
      <div className="space-y-1">
        <figcaption className="text-sm font-semibold text-white tracking-tight">
          {spec.title}
        </figcaption>
        {spec.subtitle && (
          <p className="text-xs text-zinc-500">{spec.subtitle}</p>
        )}
      </div>

      <div className="w-full h-[250px] sm:h-[270px]">
        <ResponsiveContainer width="100%" height="100%">
          {spec.type === 'area' ? (
            <AreaChart data={spec.data} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
              <CartesianGrid stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey={xKey}
                tick={{ fill: '#a1a1aa', fontSize: 11 }}
                axisLine={{ stroke: 'rgba(255,255,255,0.1)' }}
                tickLine={false}
              />
              <YAxis
                tick={{ fill: '#71717a', fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#09090b',
                  borderColor: 'rgba(255,255,255,0.15)',
                  borderRadius: '10px',
                  fontSize: '12px',
                  color: '#f4f4f5',
                }}
              />
              <Legend wrapperStyle={{ fontSize: '11px', color: '#a1a1aa', paddingTop: '8px' }} />
              {spec.series.map((s) => (
                <Area
                  key={s.key}
                  type="monotone"
                  dataKey={s.key}
                  name={s.label}
                  stroke={s.color}
                  fill={s.color}
                  fillOpacity={0.18}
                  strokeWidth={2}
                />
              ))}
            </AreaChart>
          ) : (
            <BarChart data={spec.data} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
              <CartesianGrid stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey={xKey}
                tick={{ fill: '#a1a1aa', fontSize: 11 }}
                axisLine={{ stroke: 'rgba(255,255,255,0.1)' }}
                tickLine={false}
              />
              <YAxis
                tick={{ fill: '#71717a', fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                cursor={{ fill: 'rgba(255,255,255,0.03)' }}
                contentStyle={{
                  backgroundColor: '#09090b',
                  borderColor: 'rgba(255,255,255,0.15)',
                  borderRadius: '10px',
                  fontSize: '12px',
                  color: '#f4f4f5',
                }}
              />
              <Legend wrapperStyle={{ fontSize: '11px', color: '#a1a1aa', paddingTop: '8px' }} />
              {spec.series.map((s) => (
                <Bar
                  key={s.key}
                  dataKey={s.key}
                  name={s.label}
                  fill={s.color}
                  radius={[4, 4, 0, 0]}
                  maxBarSize={28}
                />
              ))}
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
    </figure>
  );
};

const MarkdownDiagramBlock: React.FC<{ kind: string }> = ({ kind }) => {
  const normalized = kind.trim();

  if (normalized === 'watchlist-vs-custom') {
    return (
      <div className="my-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="rounded-xl border border-white/10 bg-[#070709] p-5 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-white flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-emerald-400" />
              <span>Main Watchlist</span>
            </span>
            <span className="font-mono text-[11px] text-zinc-500">private · personal</span>
          </div>
          <p className="text-xs text-zinc-400 leading-relaxed">
            Top section of your Watchlist screen. Never receives a share slug and never appears on public pages.
          </p>
        </div>

        <div className="rounded-xl border border-[#E50914]/35 bg-[#070709] p-5 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-white flex items-center gap-1.5">
              <Link2 className="w-3.5 h-3.5 text-[#E50914]" />
              <span>Dynamic Custom Lists</span>
            </span>
            <span className="font-mono text-[11px] text-zinc-400">/l/&lt;slug&gt; · optional</span>
          </div>
          <p className="text-xs text-zinc-400 leading-relaxed">
            Collection folders below your Watchlist. Toggle <strong className="text-zinc-200">Make it public</strong> ON to generate a live-updating link.
          </p>
        </div>
      </div>
    );
  }

  if (normalized === 'visitor-funnel') {
    return (
      <div className="my-6 rounded-xl border border-white/10 bg-[#070709] p-4 sm:p-5 overflow-x-auto">
        <svg
          viewBox="0 0 760 132"
          className="w-full min-w-[560px] h-auto"
          role="img"
          aria-label="Live sharing and visitor preview workflow diagram"
        >
          <rect x="4" y="14" width="166" height="104" rx="10" fill="#0d0d10" stroke="rgba(255,255,255,0.12)" />
          <text x="18" y="38" fill="#71717a" fontSize="10" fontFamily="monospace">01. CURATE</text>
          <text x="18" y="60" fill="#ffffff" fontSize="13" fontWeight="700">Order Titles</text>
          <text x="18" y="80" fill="#a1a1aa" fontSize="11">Add items &amp; drag ≡</text>
          <text x="18" y="96" fill="#a1a1aa" fontSize="11">into exact sequence.</text>

          <path d="M176 66 L196 66" stroke="#52525b" strokeWidth="1.5" />
          <polygon points="196,62 203,66 196,70" fill="#52525b" />

          <rect x="208" y="14" width="166" height="104" rx="10" fill="#0d0d10" stroke="rgba(229,9,20,0.45)" />
          <text x="222" y="38" fill="#f87171" fontSize="10" fontFamily="monospace">02. PUBLISH</text>
          <text x="222" y="60" fill="#ffffff" fontSize="13" fontWeight="700">Generate Link</text>
          <text x="222" y="80" fill="#e4e4e7" fontSize="11" fontFamily="monospace">/l/abc123</text>
          <text x="222" y="96" fill="#a1a1aa" fontSize="11">Updates live on edit.</text>

          <path d="M380 66 L400 66" stroke="#52525b" strokeWidth="1.5" />
          <polygon points="400,62 407,66 400,70" fill="#52525b" />

          <rect x="412" y="14" width="166" height="104" rx="10" fill="#0d0d10" stroke="rgba(255,255,255,0.12)" />
          <text x="426" y="38" fill="#71717a" fontSize="10" fontFamily="monospace">03. PREVIEW</text>
          <text x="426" y="60" fill="#ffffff" fontSize="13" fontWeight="700">No Login Wall</text>
          <text x="426" y="80" fill="#a1a1aa" fontSize="11">Visitors browse list</text>
          <text x="426" y="96" fill="#a1a1aa" fontSize="11">&amp; watch trailers free.</text>

          <path d="M584 66 L604 66" stroke="#52525b" strokeWidth="1.5" />
          <polygon points="604,62 611,66 604,70" fill="#52525b" />

          <rect x="616" y="14" width="140" height="104" rx="10" fill="#0d0d10" stroke="rgba(255,255,255,0.12)" />
          <text x="630" y="38" fill="#71717a" fontSize="10" fontFamily="monospace">04. SIGN IN</text>
          <text x="630" y="60" fill="#ffffff" fontSize="13" fontWeight="700">Stream &amp; Remix</text>
          <text x="630" y="80" fill="#a1a1aa" fontSize="11">Returns straight back</text>
          <text x="630" y="96" fill="#a1a1aa" fontSize="11">to this /l/ page.</text>
        </svg>
      </div>
    );
  }

  if (normalized === 'remix-gate') {
    return (
      <div className="my-6 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
        <div className="rounded-xl border border-white/10 bg-[#070709] p-4 space-y-1.5">
          <p className="font-semibold text-red-400 flex items-center gap-1.5">
            <XCircle className="w-3.5 h-3.5 shrink-0" />
            <span>Stays Locked</span>
          </p>
          <p className="text-zinc-400 leading-relaxed">
            Rename-only edits or reverted add/remove pairs match the original snapshot and stay private.
          </p>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#070709] p-4 space-y-1.5">
          <p className="font-semibold text-emerald-400 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>Unlocks Public</span>
          </p>
          <p className="text-zinc-400 leading-relaxed">
            Adding a title, removing one, or dragging <GripVertical className="inline w-3.5 h-3.5" /> into a new order unlocks sharing.
          </p>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#070709] p-4 space-y-1.5">
          <p className="font-semibold text-white flex items-center gap-1.5">
            <Link2 className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
            <span>Clean Attribution</span>
          </p>
          <p className="text-zinc-400 leading-relaxed">
            Private folder keeps &ldquo;Initially remixed from&rdquo;; published <code className="font-mono text-zinc-200">/l/</code> link shows your profile cleanly.
          </p>
        </div>
      </div>
    );
  }

  if (normalized === 'privacy-matrix') {
    return (
      <div className="my-6 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
        <div className="rounded-xl border border-white/10 bg-[#070709] p-4 flex items-start gap-3">
          <Eye className="w-4 h-4 text-zinc-300 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold text-white">Author-Only Remix Count</p>
            <p className="text-zinc-400 leading-relaxed">
              Visible only inside your own folder header (60s polling). Omitted from all public API responses.
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#070709] p-4 flex items-start gap-3">
          <Lock className="w-4 h-4 text-zinc-300 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold text-white">Two-Step Exact Name Gate</p>
            <p className="text-zinc-400 leading-relaxed">
              Turning a live list private via <strong className="text-zinc-200">•••</strong> requires strict case-sensitive name typing.
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#070709] p-4 flex items-start gap-3">
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold text-white">Kids Safety Gate</p>
            <p className="text-zinc-400 leading-relaxed">
              Kids profiles cannot publish lists; mature titles are filtered automatically on shared views and remixes.
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#070709] p-4 flex items-start gap-3">
          <Snowflake className="w-4 h-4 text-cyan-300 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold text-white">Frozen Public Survival</p>
            <p className="text-zinc-400 leading-relaxed">
              Deleting a profile deletes private lists while freezing public lists as permanent read-only snapshots.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return null;
};

export const DocsPage: React.FC<DocsPageProps> = ({
  activeDoc,
  onSelectDoc,
  onBack,
}) => {
  const doc = DOCS_DOCUMENTS[activeDoc];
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
      {/* Minimalist sticky header */}
      <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-[#000000]/90 backdrop-blur-md">
        <div className="max-w-3xl mx-auto px-5 sm:px-8 h-14 sm:h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 text-xs sm:text-sm font-medium text-zinc-400 hover:text-white transition-colors cursor-pointer py-1.5 whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>

          <img
            src="/invenio-logo-CV1SI3oe.png"
            alt="INVENIO"
            className="h-5 sm:h-6 object-contain opacity-85 select-none pointer-events-none"
          />

          <div className="w-12 shrink-0" aria-hidden="true" />
        </div>

        {/* Minimalist document tab bar */}
        <nav
          aria-label="Documentation guides"
          className="max-w-3xl mx-auto px-5 sm:px-8 flex items-center gap-6 overflow-x-auto scrollbar-none border-t border-white/[0.04]"
        >
          {DOCS_ORDER.map((id) => {
            const item = DOCS_DOCUMENTS[id];
            const isActive = id === activeDoc;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  onSelectDoc(id);
                  scrollToTop();
                }}
                className={`relative py-3 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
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

      {/* Editorial Markdown Reading Column */}
      <main className="flex-1 w-full max-w-3xl mx-auto px-5 sm:px-8 py-12 sm:py-16 space-y-8">
        <div className="space-y-3 border-b border-white/[0.07] pb-7">
          <p className="text-[11px] uppercase tracking-[0.18em] text-zinc-500 font-mono">
            {doc.badge}
          </p>
          <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-white">
            {doc.title}
          </h1>
          <p className="text-sm text-zinc-400 leading-relaxed">
            {doc.subtitle}
          </p>
        </div>

        <article className="space-y-4">
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              components={{
                h2: ({ children }) => (
                  <h2 className="text-lg sm:text-xl font-semibold text-white tracking-tight pt-4 pb-1">
                    {children}
                  </h2>
                ),
                h3: ({ children }) => (
                  <h3 className="text-sm sm:text-base font-semibold text-zinc-100 tracking-tight pt-3">
                    {children}
                  </h3>
                ),
                p: ({ children }) => (
                  <p className="text-sm sm:text-[15px] text-zinc-400 leading-relaxed">
                    {children}
                  </p>
                ),
                strong: ({ children }) => (
                  <strong className="font-semibold text-zinc-100">{children}</strong>
                ),
                ul: ({ children }) => (
                  <ul className="space-y-2 ps-5 list-disc text-sm text-zinc-400 leading-relaxed">
                    {children}
                  </ul>
                ),
                ol: ({ children }) => (
                  <ol className="space-y-2 ps-5 list-decimal text-sm text-zinc-400 leading-relaxed">
                    {children}
                  </ol>
                ),
                li: ({ children }) => <li className="leading-relaxed">{children}</li>,
                blockquote: ({ children }) => (
                  <blockquote className="my-4 rounded-xl border border-white/10 bg-white/[0.02] px-4 py-3 text-xs sm:text-sm text-zinc-300 leading-relaxed [&>p]:text-zinc-300 [&>p]:text-xs sm:[&>p]:text-sm">
                    {children}
                  </blockquote>
                ),
                hr: () => <hr className="my-8 border-white/[0.07]" />,
                table: ({ children }) => (
                  <div className="my-5 overflow-x-auto rounded-xl border border-white/10 bg-[#070709]">
                    <table className="w-full text-left border-collapse text-xs sm:text-sm">
                      {children}
                    </table>
                  </div>
                ),
                thead: ({ children }) => (
                  <thead className="border-b border-white/10 bg-white/[0.02] text-zinc-200">
                    {children}
                  </thead>
                ),
                th: ({ children }) => (
                  <th className="py-2.5 px-3.5 font-semibold text-xs whitespace-nowrap">
                    {children}
                  </th>
                ),
                td: ({ children }) => (
                  <td className="py-2.5 px-3.5 border-t border-white/[0.06] text-zinc-400 text-xs">
                    {children}
                  </td>
                ),
                pre: ({ children }) => <>{children}</>,
                code: ({ className, children }) => {
                  const text = String(children).replace(/\n$/, '');
                  if (className === 'language-chart') {
                    return <MarkdownChartBlock rawJson={text} />;
                  }
                  if (className === 'language-diagram') {
                    return <MarkdownDiagramBlock kind={text} />;
                  }
                  if (className?.startsWith('language-')) {
                    return (
                      <pre className="my-4 rounded-xl border border-white/10 bg-[#070709] p-4 text-xs font-mono text-zinc-300 overflow-x-auto">
                        <code>{text}</code>
                      </pre>
                    );
                  }
                  return (
                    <code className="px-1.5 py-0.5 rounded bg-white/[0.07] text-zinc-200 font-mono text-[12px]">
                      {children}
                    </code>
                  );
                },
              }}
            >
              {doc.markdown}
            </ReactMarkdown>
          </article>
      </main>
    </div>
  );
};
