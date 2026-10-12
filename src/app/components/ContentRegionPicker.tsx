import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { Search, X, Check, Globe2 } from 'lucide-react';
import {
  COUNTRIES,
  countryFlag,
  regionOfCountry,
  representativeCountry,
  type CountryData,
} from '../lib/countries.js';

/**
 * Content-region picker: an efficient searchable country list that replaces
 * the globe as the primary control. Every country resolves to one of the
 * seven supported regions, selecting never leaves the screen by itself —
 * only the Done button (standalone) or the parent's Continue (embedded) does.
 *
 * Mobile is list-only; the lazy globe is a desktop-only side panel and is
 * never downloaded on small screens.
 */

const RED = '#E50914';

const highlight = (text: string, q: string) => {
  if (!q) return text;
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return text;
  return (
    <>
      {text.slice(0, i)}
      <b className="text-white font-bold">{text.slice(i, i + q.length)}</b>
      {text.slice(i + q.length)}
    </>
  );
};

const useIsDesktop = () => {
  const [isDesktop, setIsDesktop] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(min-width: 640px)').matches
  );
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 640px)');
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return isDesktop;
};

/** Desktop-only decorative globe. Loaded lazily so mobile skips three.js. */
const LazyGlobe = React.lazy(() =>
  import('./RegionGlobe.js').then((m) => ({ default: m.RegionGlobe }))
);

const GlobePanel: React.FC<{ country: CountryData }> = ({ country }) => (
  <div className="hidden sm:block sm:w-[42%] lg:w-[46%] shrink-0">
    <div className="w-full h-[46vh] lg:h-[54vh] rounded-[32px] bg-black border border-white/10 overflow-hidden">
      <React.Suspense
        fallback={
          <div className="w-full h-full flex flex-col items-center justify-center gap-3 text-white/30">
            <Globe2 className="w-10 h-10 animate-pulse" />
            <span className="text-xs font-medium">Loading globe…</span>
          </div>
        }
      >
        <LazyGlobe showList={false} selection={country} />
      </React.Suspense>
    </div>
  </div>
);

const CountryList: React.FC<{
  query: string;
  setQuery: (q: string) => void;
  selected: CountryData;
  onSelect: (country: CountryData) => void;
  className?: string;
}> = ({ query, setQuery, selected, onSelect, className = '' }) => {
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return COUNTRIES;
    const starts = COUNTRIES.filter((c) => c.name.toLowerCase().startsWith(q));
    const rest = COUNTRIES.filter(
      (c) => !c.name.toLowerCase().startsWith(q) && c.name.toLowerCase().includes(q)
    );
    return [...starts, ...rest];
  }, [query]);

  return (
    <div className={`flex flex-col min-h-0 ${className}`}>
      <div className="flex items-center gap-3 h-12 px-4 rounded-full bg-white/[0.06] border border-white/10 focus-within:border-[#E50914]/60 focus-within:bg-white/[0.09] transition-colors">
        <Search className="w-4 h-4 text-white/40 shrink-0" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search countries…"
          spellCheck={false}
          autoComplete="off"
          className="flex-1 min-w-0 bg-transparent border-0 outline-0 text-white text-sm font-medium placeholder:text-white/35"
        />
        {query && (
          <button
            onClick={() => setQuery('')}
            aria-label="Clear search"
            className="w-6 h-6 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white/60 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      <div className="mt-3 flex-1 min-h-0 overflow-y-auto pr-1 region-scroll">
        {filtered.length === 0 && (
          <div className="py-10 text-center text-white/40 text-sm">No countries found</div>
        )}
        {filtered.map((c) => {
          const isSelected = c.name === selected.name;
          return (
            <motion.button
              key={c.name}
              whileTap={{ scale: 0.98 }}
              onClick={() => onSelect(c)}
              aria-pressed={isSelected}
              className={`group w-full flex items-center gap-3 px-4 py-3 mb-2 rounded-2xl border text-left transition-colors duration-150 cursor-pointer ${
                isSelected
                  ? 'border-[#E50914] bg-[#E50914]/10'
                  : 'border-white/10 bg-white/[0.04] hover:bg-white/[0.08] hover:border-white/20'
              }`}
            >
              <span className="text-xl leading-none shrink-0 select-none" aria-hidden="true">
                {countryFlag(c.name)}
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-semibold text-white truncate">
                  {highlight(c.name, query.trim())}
                </span>
                <span className="block text-[11px] text-white/40 truncate">{regionOfCountry(c.name)}</span>
              </span>
              <span
                className={`w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${
                  isSelected ? 'border-[#E50914] bg-[#E50914] text-white' : 'border-white/25'
                }`}
              >
                {isSelected && <Check className="w-3.5 h-3.5" strokeWidth={3} />}
              </span>
            </motion.button>
          );
        })}
      </div>
    </div>
  );
};

export interface ContentRegionPickerProps {
  /** Region currently saved in settings. */
  currentRegion: string;
  /** Fires on every tap — embedded mode (onboarding) persists immediately. */
  onSelect?: (country: CountryData) => void;
  /** Fires when the user confirms with Done — standalone mode (settings). */
  onConfirm?: (region: string) => void;
  /** Fires when the user dismisses via X — standalone mode only. */
  onClose?: () => void;
  /** Render inside the onboarding card instead of as a full-screen overlay. */
  embedded?: boolean;
}

export const ContentRegionPicker: React.FC<ContentRegionPickerProps> = ({
  currentRegion,
  onSelect,
  onConfirm,
  onClose,
  embedded = false,
}) => {
  const initial = useMemo(() => representativeCountry(currentRegion), [currentRegion]);
  const [selected, setSelected] = useState<CountryData>(initial);
  const [query, setQuery] = useState('');
  const isDesktop = useIsDesktop();

  const handleSelect = (country: CountryData) => {
    setSelected(country);
    onSelect?.(country);
  };

  const selectedRegion = regionOfCountry(selected.name);

  const body = (
    <>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-white text-2xl sm:text-3xl font-black tracking-tight">
            Content Region
          </h1>
          <p className="mt-1 text-white/45 text-xs sm:text-sm">
            {embedded
              ? 'Pick a country — it sets your content region.'
              : 'Pick a country, then confirm.'}
          </p>
        </div>
        {!embedded && onClose && (
          <button
            onClick={onClose}
            aria-label="Close"
            className="w-11 h-11 rounded-full flex items-center justify-center text-white/70 hover:text-white bg-white/10 hover:bg-white/20 transition-all active:scale-90 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      <div className="mt-5 sm:mt-6 flex-1 min-h-0 flex flex-col sm:flex-row gap-4 sm:gap-6">
        <CountryList
          query={query}
          setQuery={setQuery}
          selected={selected}
          onSelect={handleSelect}
          className="flex-1 min-w-0"
        />
        {isDesktop && <GlobePanel country={selected} />}
      </div>

      {!embedded && onConfirm && (
        <div className="mt-5 flex justify-end">
          <button
            onClick={() => onConfirm(selectedRegion)}
            className="w-full sm:w-auto min-h-[44px] px-8 py-2.5 rounded-full bg-[#E50914] hover:bg-[#C11119] text-white text-xs sm:text-sm font-bold uppercase tracking-wider transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-2"
          >
            <Check className="w-4 h-4" />
            <span>Done</span>
          </button>
        </div>
      )}
    </>
  );

  if (embedded) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
        className="w-full rounded-3xl bg-black border border-white/10 p-5 sm:p-6 flex flex-col h-[62vh] sm:h-[64vh] min-h-[420px]"
      >
        {body}
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.22 }}
      className="fixed inset-0 z-[120] bg-black font-['Plus_Jakarta_Sans',sans-serif] select-none"
      data-testid="content-region-picker"
    >
      <div className="min-h-full w-full flex items-center justify-center px-4 sm:px-8 py-10">
        <div className="w-full max-w-5xl h-[82vh] sm:h-[78vh] flex flex-col">{body}</div>
      </div>
    </motion.div>
  );
};

export default ContentRegionPicker;
