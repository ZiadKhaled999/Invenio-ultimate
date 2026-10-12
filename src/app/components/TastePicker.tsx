import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Loader2, RefreshCw } from 'lucide-react';
import { fetchTaste } from '../lib/api.js';
import type { MediaItem, MaturityAudience } from '../types.js';

/**
 * Step 6 of onboarding: "What are you in the mood for?"
 *
 * Eight real TMDB posters (movies and series mixed) instead of local mascot
 * art. Selection is capped at three, tiles scale and lift on hover, and the
 * whole row refetches on demand.
 */

const PICKS = 8;
const MAX_SELECTED = 3;

const COUNTRY_NAMES: Record<string, string> = {
  ES: 'Spain',
  JP: 'Japan',
  DE: 'Germany',
  FR: 'France',
  EG: 'Egypt',
  LB: 'Lebanon',
  JO: 'Jordan',
  SA: 'Saudi Arabia',
  AE: 'UAE',
  BR: 'Brazil',
  PT: 'Portugal',
  KR: 'South Korea',
  IT: 'Italy',
  IN: 'India',
  TR: 'Turkey',
  ID: 'Indonesia',
  MY: 'Malaysia',
  CZ: 'Czech Republic',
  DK: 'Denmark',
  HR: 'Croatia',
  HU: 'Hungary',
  NL: 'Netherlands',
  FI: 'Finland',
  SE: 'Sweden',
  VN: 'Vietnam',
  GR: 'Greece',
  RU: 'Russia',
  UA: 'Ukraine',
  IL: 'Israel',
  TH: 'Thailand',
  PH: 'Philippines',
  US: 'United States',
  GB: 'United Kingdom',
};

interface TastePickerProps {
  audience: MaturityAudience;
  favorites: string[];
  onChange: (ids: string[]) => void;
  seed: string;
  languages?: string[];
  countryIso?: string;
  countryName?: string;
}

interface Pick extends MediaItem {
  match: number;
}

export const TastePicker: React.FC<TastePickerProps> = ({ audience, favorites, onChange, seed, languages = [], countryIso = '', countryName = '' }) => {
  const [picks, setPicks] = useState<Pick[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);
  const [hovered, setHovered] = useState<string | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);

  const selectedCount = favorites.length;
  const remaining = Math.max(0, MAX_SELECTED - selectedCount);
  const languagesKey = languages.join(',');

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetchTaste(PICKS, audience, `${seed}-${nonce}`, languages, countryIso, countryName);
        if (cancelled) return;
        const items = (res.items || []).slice(0, PICKS);
        setPicks(items.map((item, i) => ({ ...item, match: 96 - i * 3 })));
      } catch (err: unknown) {
        if (!cancelled) setError((err as { message?: string })?.message || 'Could not load titles.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [audience, seed, nonce, languagesKey, countryIso, countryName]);

  const toggle = useCallback(
    (id: string) => {
      if (favorites.includes(id)) {
        onChange(favorites.filter((x) => x !== id));
        return;
      }
      if (favorites.length >= MAX_SELECTED) return;
      onChange([...favorites, id]);
    },
    [favorites, onChange]
  );

  const onKeyDown = (e: React.KeyboardEvent, pick: Pick) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      toggle(pick.id);
      return;
    }
    const cards = Array.from(gridRef.current?.querySelectorAll<HTMLElement>('[data-taste-card]') || []);
    const index = cards.indexOf(e.currentTarget as HTMLElement);
    if (index === -1) return;
    let next = -1;
    if (e.key === 'ArrowRight') next = (index + 1) % cards.length;
    if (e.key === 'ArrowLeft') next = (index - 1 + cards.length) % cards.length;
    if (e.key === 'ArrowDown') next = (index + 4) % cards.length;
    if (e.key === 'ArrowUp') next = (index - 4 + cards.length) % cards.length;
    if (next >= 0) {
      e.preventDefault();
      cards[next]?.focus();
    }
  };

  return (
    <div className="pt-2">
      {/* Grid — exact poster-card design from Auth-Onboaring-Flow.html */}
      {loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2">
          {Array.from({ length: PICKS }).map((_, i) => (
            <div
              key={i}
              className="aspect-[2/3] rounded-xl bg-slate-100 overflow-hidden relative"
              style={{ animationDelay: `${i * 70}ms` }}
            >
              <div className="absolute inset-0 animate-pulse bg-gradient-to-br from-slate-100 to-slate-200" />
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-6 text-center">
          <p className="text-sm text-slate-500">{error}</p>
          <button
            onClick={() => setNonce((n) => n + 1)}
            className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-[#E50914] hover:underline cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Try again
          </button>
        </div>
      ) : (
        <div
          ref={gridRef}
          className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2"
          role="group"
          aria-label="Suggested titles"
        >
          {picks.map((pick) => {
            const selected = favorites.includes(pick.id);

            return (
              <motion.div
                key={pick.id}
                data-taste-card
                tabIndex={0}
                role="button"
                aria-pressed={selected}
                aria-label={`${pick.title}${pick.year ? ` (${pick.year})` : ''}`}
                onClick={() => toggle(pick.id)}
                onKeyDown={(e) => onKeyDown(e, pick)}
                onMouseEnter={() => setHovered(pick.id)}
                onMouseLeave={() => setHovered((h) => (h === pick.id ? null : h))}
                animate={{ scale: selected ? 1.02 : 1 }}
                transition={{ type: 'spring', stiffness: 380, damping: 28 }}
                className={`poster-card relative group rounded-xl overflow-hidden border-2 cursor-pointer transition-all duration-200 aspect-[2/3] bg-slate-900 outline-none focus-visible:ring-2 focus-visible:ring-[#E50914] focus-visible:ring-offset-2 ${
                  selected ? 'border-[#E50914] ring-2 ring-[#E50914]/20' : 'border-transparent hover:border-slate-300'
                }`}
              >
                {/* Poster */}
                <img
                  src={pick.poster}
                  alt={pick.title}
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300 opacity-80 group-hover:opacity-100"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent flex flex-col justify-end p-3 pointer-events-none">
                  <div className="flex items-center gap-1.5 mb-0.5">
                    <span className="text-[10px] font-bold text-red-500 uppercase">{pick.type === 'series' ? 'Series' : 'Film'}</span>
                    {pick.originCountry && (
                      <>
                        <span className="text-[10px] text-slate-400">•</span>
                        <span className="text-[10px] font-semibold text-slate-300">
                          {COUNTRY_NAMES[pick.originCountry] || pick.originCountry}
                        </span>
                      </>
                    )}
                  </div>
                  <span className="text-sm font-bold text-white leading-tight line-clamp-2">{pick.title}</span>
                </div>
                <div className={`badge absolute top-2 right-2 w-6 h-6 rounded-full bg-[#E50914] text-white items-center justify-center text-xs font-bold shadow ${selected ? 'flex' : 'hidden'}`}>✓</div>
              </motion.div>
            );
          })}
        </div>
      )}

      {/* Footer: refresh + counter */}
      {!loading && picks.length > 0 && (
        <div className="mt-4 flex items-center justify-between">
          <button
            onClick={() => setNonce((n) => n + 1)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900 disabled:opacity-40 cursor-pointer"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            Different titles
          </button>
          <span className="text-xs font-bold tabular-nums text-slate-500">
            {selectedCount}/{MAX_SELECTED} selected
          </span>
        </div>
      )}
    </div>
  );
};
