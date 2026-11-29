import React, { useState, useEffect, useRef } from 'react';
import { ArrowLeft, Star, Film, Tv, ExternalLink, Calendar, MapPin, Award, Play, ChevronLeft, ChevronRight } from 'lucide-react';
import type { PersonDetails, PersonCredit, MediaItem } from '../types.js';
import { fetchPersonDetails } from '../lib/api.js';
import { LoaderOne } from '../../components/ui/loader.js';
import { BiographySheet } from '../../components/BiographySheet.js';

interface PersonRouteProps {
  personId: string | number | null;
  onClose: () => void;
  onOpenDetails: (media: MediaItem) => void;
  onPlay: (media: MediaItem) => void;
}

export const PersonRoute: React.FC<PersonRouteProps> = ({
  personId,
  onClose,
  onOpenDetails,
  onPlay,
}) => {
  const [data, setData] = useState<PersonDetails | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [isBioOpen, setIsBioOpen] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<'all' | 'cast' | 'crew'>('all');

  useEffect(() => {
    if (!personId) return;
    let isMounted = true;
    setLoading(true);
    setError(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });

    fetchPersonDetails(personId)
      .then((res) => {
        if (!isMounted) return;
        if (res) {
          setData(res);
          if (res.castCredits.length === 0 && res.crewCredits.length > 0) {
            setActiveTab('crew');
          } else {
            setActiveTab('all');
          }
        } else {
          setError('Person not found.');
        }
      })
      .catch((err) => {
        if (isMounted) {
          setError(err.message || 'Failed to load person details.');
        }
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [personId]);

  if (!personId) return null;

  const creditsToShow: PersonCredit[] = (() => {
    if (!data) return [];
    if (activeTab === 'cast') return data.castCredits;
    if (activeTab === 'crew') return data.crewCredits;
    return data.allCredits;
  })();

  const formatAge = (birthday?: string, deathday?: string) => {
    if (!birthday) return null;
    const birthYear = new Date(birthday).getFullYear();
    const endYear = deathday ? new Date(deathday).getFullYear() : new Date().getFullYear();
    const age = endYear - birthYear;
    return isNaN(age) ? null : age;
  };

  const age = data?.birthday ? formatAge(data.birthday, data.deathday) : null;

  const openDetails = (item: MediaItem) => {
    onClose();
    onOpenDetails(item);
  };

  const openCredit = (credit: PersonCredit) => {
    const mediaItem: MediaItem = {
      id: credit.id,
      provider: 'tmdb',
      title: credit.title,
      poster: credit.poster,
      banner: credit.banner,
      year: credit.year,
      type: credit.type,
      rating: credit.rating,
    };
    openDetails(mediaItem);
  };

  const AutoSlideRow: React.FC<{ title: string; items: PersonCredit[] }> = ({ title, items }) => {
    const trackRef = useRef<HTMLDivElement | null>(null);
    const pausedRef = useRef<boolean>(false);
    const userScrolledRef = useRef<boolean>(false);

    useEffect(() => {
      const el = trackRef.current;
      if (!el) return;
      let raf: number;
      const step = () => {
        if (!pausedRef.current && !userScrolledRef.current && el) {
          el.scrollLeft += 0.6;
          const half = el.scrollWidth / 2;
          if (half > 0 && el.scrollLeft >= half) {
            el.scrollLeft -= half;
          }
        }
        raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
      return () => cancelAnimationFrame(raf);
    }, [items.length]);

    const scrollRow = (direction: 'left' | 'right') => {
      const el = trackRef.current;
      if (!el) return;
      userScrolledRef.current = true;
      const amount = Math.max(el.clientWidth * 0.8, 240);
      el.scrollBy({ left: direction === 'left' ? -amount : amount, behavior: 'smooth' });
    };

    const doubled = [...items, ...items];

    return (
      <div className="flex flex-col gap-3 relative group/row">
        <h3 className="text-base sm:text-xl font-black text-white font-['Outfit'] tracking-tight flex items-center gap-2">
          <span>{title}</span>
          <span className="text-[10px] sm:text-xs font-bold text-zinc-500">({items.length})</span>
        </h3>
        <div className="relative w-full">
          <button
            onClick={() => scrollRow('left')}
            aria-label={`Scroll ${title} left`}
            className="absolute left-0 md:-left-5 top-1/2 -translate-y-1/2 z-30 w-9 h-9 md:w-14 md:h-14 rounded-full bg-zinc-900/90 hover:bg-zinc-800 border border-white/10 backdrop-blur-md text-white flex items-center justify-center shadow-[0_8px_30px_rgba(0,0,0,0.7)] transition-all hover:scale-110 active:scale-95 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4 md:w-6 md:h-6" />
          </button>
          <div
            ref={trackRef}
            onMouseEnter={() => (pausedRef.current = true)}
            onMouseLeave={() => (pausedRef.current = false)}
            onTouchStart={() => (userScrolledRef.current = true)}
            className="flex gap-3 sm:gap-4 overflow-x-auto scrollbar-none py-3 px-1 sm:px-3 scroll-smooth bg-gradient-to-r from-slate-700/20 to-red-900/20 backdrop-blur-md rounded-2xl border border-white/5"
          >
            {doubled.map((credit, idx) => (
              <div
                key={`credit-${credit.id}-${idx}`}
                onClick={() => openCredit(credit)}
                className="group shrink-0 w-28 sm:w-36 md:w-40 cursor-pointer select-none"
              >
                <div className="relative w-full aspect-[2/3] rounded-xl overflow-hidden bg-zinc-800 border border-white/5 shadow-md group-hover:border-[#E50914]/40 transition-all duration-300 group-hover:scale-[1.03]">
                  {credit.poster ? (
                    <img
                      src={credit.poster}
                      alt={credit.title}
                      className="w-full h-full object-cover filter brightness-[0.9] group-hover:brightness-100 transition-all"
                      loading="lazy"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-zinc-600 text-xs font-bold">
                      {credit.type === 'series' ? <Tv className="w-5 h-5" /> : <Film className="w-5 h-5" />}
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end p-2">
                    <Play className="w-6 h-6 text-white fill-current" />
                  </div>
                </div>
                <div className="mt-2 flex flex-col gap-0.5">
                  <h4 className="text-[11px] sm:text-sm font-black text-white group-hover:text-[#E50914] transition-colors line-clamp-1">
                    {credit.title}
                  </h4>
                  <p className="text-[10px] text-zinc-400 line-clamp-1">
                    {credit.character ? `as ${credit.character}` : credit.job || credit.department || 'Credits'}
                  </p>
                  <div className="flex items-center gap-1.5 text-[10px] text-zinc-500 font-bold">
                    <span>{credit.year || '—'}</span>
                    {credit.rating && (
                      <span className="flex items-center gap-0.5 text-zinc-400">
                        <Star className="w-2.5 h-2.5 fill-amber-400 text-amber-400" />
                        {credit.rating.toFixed(1)}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
          <button
            onClick={() => scrollRow('right')}
            aria-label={`Scroll ${title} right`}
            className="absolute right-0 md:-right-5 top-1/2 -translate-y-1/2 z-30 w-9 h-9 md:w-14 md:h-14 rounded-full bg-zinc-900/90 hover:bg-zinc-800 border border-white/10 backdrop-blur-md text-white flex items-center justify-center shadow-[0_8px_30px_rgba(0,0,0,0.7)] transition-all hover:scale-110 active:scale-95 cursor-pointer"
          >
            <ChevronRight className="w-4 h-4 md:w-6 md:h-6" />
          </button>
        </div>
      </div>
    );
  };

  const movieCredits = creditsToShow.filter((c) => c.type === 'movie');
  const seriesCredits = creditsToShow.filter((c) => c.type === 'series');
  const otherCredits = creditsToShow.filter((c) => c.type !== 'movie' && c.type !== 'series');

  return (
    <div className="fixed inset-0 z-[110] bg-[#07090e] overflow-y-auto font-['Plus_Jakarta_Sans',sans-serif] text-white animate-fadeIn select-none">
      <style>{`@import url('https://fonts.googleapis.com/css2?family=Archivo+Black&display=swap');`}</style>

      {/* Ambient background glow */}
      <div className="fixed top-0 left-1/2 -translate-x-1/2 w-[800px] h-[350px] bg-[#E50914]/10 rounded-full blur-[140px] pointer-events-none" />

      {/* Blurred portrait backdrop for a premium look */}
      {data?.profileUrl && (
        <div className="fixed inset-0 z-0 pointer-events-none overflow-hidden">
          <img
            src={data.profileUrl}
            alt=""
            aria-hidden="true"
            className="w-full h-full object-cover scale-110 blur-3xl brightness-[0.45] saturate-[1.3]"
            referrerPolicy="no-referrer"
          />
        </div>
      )}

      {/* Top Floating Back Button */}
      <div className="sticky top-0 z-40 bg-transparent px-4 sm:px-12 py-3 sm:py-4 flex items-center">
        <button
          onClick={onClose}
          className="flex items-center gap-2.5 px-4 py-2 rounded-full bg-white/10 hover:bg-white/20 border border-white/10 text-xs sm:text-sm font-black transition-all active:scale-95 shadow-md group cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4 group-hover:-translate-x-1 transition-transform" />
          <span>Back</span>
        </button>
      </div>

      {loading ? (
        <div className="min-h-[70vh] flex items-center justify-center">
          <LoaderOne />
        </div>
      ) : error || !data ? (
        <div className="min-h-[60vh] flex flex-col items-center justify-center gap-4 px-4 text-center">
          <div className="w-16 h-16 rounded-full bg-red-500/10 border border-red-500/20 flex items-center justify-center text-red-500">
            <Film className="w-8 h-8" />
          </div>
          <h3 className="text-xl font-bold text-white">Profile Unavailable</h3>
          <p className="text-xs text-zinc-400 max-w-md">{error || 'Could not retrieve information for this person.'}</p>
          <button
            onClick={onClose}
            className="mt-2 px-6 py-2.5 rounded-full bg-white/10 hover:bg-white/20 font-bold text-xs"
          >
            Return to browse
          </button>
        </div>
      ) : (
        <div className="relative z-10 w-full px-4 sm:px-12 py-6 sm:py-12 flex flex-col gap-8 sm:gap-12">
          {/* Hero Section */}
          <div className="relative rounded-3xl overflow-hidden bg-transparent p-4 sm:p-10">
            <div className="relative z-10 flex flex-col md:flex-row items-center md:items-end gap-6 sm:gap-12">
              {/* Portrait Image (no solid border) */}
              <div className="w-32 sm:w-52 md:w-60 aspect-[2/3] shrink-0 rounded-2xl overflow-hidden bg-zinc-900 shadow-[0_20px_50px_rgba(0,0,0,0.8)] relative group">
                {data.profileUrl ? (
                  <img
                    src={data.profileUrl}
                    alt={data.name}
                    className="w-full h-full object-cover filter brightness-[0.95] contrast-[1.05]"
                    loading="eager"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center bg-zinc-800 text-zinc-600 gap-2 font-bold text-sm">
                    <Film className="w-8 h-8" />
                    <span>No photo</span>
                  </div>
                )}
              </div>

              {/* Info Column */}
              <div className="flex-1 flex flex-col items-center md:items-start text-center md:text-left gap-4 sm:gap-5">
                <h1 className="text-2xl sm:text-5xl font-black text-white font-['Outfit'] tracking-tight leading-none">
                  {data.name}
                </h1>

                {/* Meta Stats Chips */}
                <div className="flex flex-wrap items-center justify-center md:justify-start gap-2 sm:gap-3 text-[10px] sm:text-xs">
                  {data.birthday && (
                    <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/5 border border-white/10 text-zinc-300 font-semibold">
                      <Calendar className="w-3.5 h-3.5 text-zinc-400" />
                      <span>{data.birthday}{age ? ` (${age} yrs)` : ''}</span>
                    </div>
                  )}

                  {data.placeOfBirth && (
                    <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/5 border border-white/10 text-zinc-300 font-semibold">
                      <MapPin className="w-3.5 h-3.5 text-zinc-400" />
                      <span>{data.placeOfBirth}</span>
                    </div>
                  )}

                  {data.allCredits.length > 0 && (
                    <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/5 border border-white/10 text-zinc-300 font-semibold">
                      <Award className="w-3.5 h-3.5 text-amber-400" />
                      <span>{data.allCredits.length} Credits</span>
                    </div>
                  )}

                  {data.imdbId && (
                    <a
                      href={`https://www.imdb.com/name/${data.imdbId}`}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-300 font-bold hover:bg-amber-500/20 transition-colors"
                    >
                      <span>IMDb</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>

                {/* Biography */}
                {data.biography && (
                  <div className="flex flex-col gap-3 w-full pt-2">
                    <h3 className="text-[11px] font-black uppercase tracking-[0.3em] text-[#E50914]">Biography</h3>
                    <p className="font-['Archivo_Black',sans-serif] font-normal not-italic text-[15px] sm:text-[18px] leading-[1.85] tracking-normal text-zinc-100 border-l-2 border-[#E50914]/40 pl-4 w-full line-clamp-3 sm:line-clamp-4">
                      {data.biography}
                    </p>
                    {data.biography.length > 280 && (
                      <button
                        onClick={() => setIsBioOpen(true)}
                        className="text-xs font-bold text-[#00d2ff] hover:text-white self-start transition-colors pt-1 cursor-pointer"
                      >
                        Read full biography
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Known For Row */}
          {data.knownFor.length > 0 && (
            <div className="flex flex-col gap-3 sm:gap-4 border-t border-white/5 pt-6 sm:pt-8">
              <h2 className="text-lg sm:text-2xl font-black text-white font-['Outfit'] tracking-tight">
                Known For
              </h2>
              <div className="flex items-stretch gap-3 sm:gap-4 overflow-x-auto scrollbar-none py-2 px-1">
                {data.knownFor.map((item) => (
                  <div
                    key={item.id}
                    onClick={() => openDetails(item)}
                    className="group relative w-32 sm:w-48 shrink-0 rounded-2xl overflow-hidden bg-zinc-900 border border-white/10 hover:border-white/30 transition-all duration-300 hover:scale-[1.03] cursor-pointer shadow-lg flex flex-col"
                  >
                    <div className="w-full aspect-[2/3] relative overflow-hidden bg-zinc-800">
                      {item.poster ? (
                        <img
                          src={item.poster}
                          alt={item.title}
                          className="w-full h-full object-cover filter brightness-[0.9] group-hover:brightness-100 transition-all"
                          loading="lazy"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-zinc-600 text-xs font-bold">No poster</div>
                      )}

                      <div
                        onClick={(e) => {
                          e.stopPropagation();
                          onPlay(item);
                        }}
                        className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                      >
                        <div className="w-10 h-10 rounded-full bg-[#E50914] flex items-center justify-center text-white shadow-xl group-hover:scale-110 transition-transform">
                          <Play className="w-4 h-4 fill-current ml-0.5" />
                        </div>
                      </div>

                      {item.rating && (
                        <div className="absolute top-2 right-2 px-2 py-0.5 rounded-full bg-black/70 backdrop-blur-md border border-white/10 text-[10px] font-black text-white flex items-center gap-1">
                          <Star className="w-2.5 h-2.5 fill-amber-400 text-amber-400" />
                          <span>{item.rating.toFixed(1)}</span>
                        </div>
                      )}
                    </div>

                    <div className="p-2.5 flex flex-col gap-0.5">
                      <h4 className="text-xs font-black text-white group-hover:text-red-400 transition-colors line-clamp-1">
                        {item.title}
                      </h4>
                      <div className="flex items-center justify-between text-[10px] text-zinc-500 font-bold">
                        <span>{item.year || ''}</span>
                        <span className="uppercase">{item.type}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Filmography Section */}
          <div className="flex flex-col gap-5 sm:gap-6 border-t border-white/5 pt-6 sm:pt-8">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <h2 className="text-lg sm:text-2xl font-black text-white font-['Outfit'] tracking-tight">
                Filmography
              </h2>

              {/* Filter Tabs */}
              <div className="flex items-center gap-1 bg-zinc-900/90 border border-white/10 p-1 rounded-full text-[10px] sm:text-xs font-bold overflow-x-auto scrollbar-none max-w-full">
                <button
                  onClick={() => setActiveTab('all')}
                  className={`shrink-0 px-3 py-1.5 sm:px-3.5 rounded-full transition-all cursor-pointer ${
                    activeTab === 'all'
                      ? 'bg-white/10 backdrop-blur-2xl border border-white/20 text-[#E50914] shadow-lg'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  All ({data.allCredits.length})
                </button>
                {data.castCredits.length > 0 && (
                  <button
                    onClick={() => setActiveTab('cast')}
                    className={`shrink-0 px-3 py-1.5 sm:px-3.5 rounded-full transition-all cursor-pointer ${
                      activeTab === 'cast'
                        ? 'bg-white/10 backdrop-blur-2xl border border-white/20 text-[#E50914] shadow-lg'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    Acting ({data.castCredits.length})
                  </button>
                )}
                {data.crewCredits.length > 0 && (
                  <button
                    onClick={() => setActiveTab('crew')}
                    className={`shrink-0 px-3 py-1.5 sm:px-3.5 rounded-full transition-all cursor-pointer ${
                      activeTab === 'crew'
                        ? 'bg-white/10 backdrop-blur-2xl border border-white/20 text-[#E50914] shadow-lg'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    Crew ({data.crewCredits.length})
                  </button>
                )}
              </div>
            </div>

            {creditsToShow.length === 0 ? (
              <div className="text-sm text-zinc-500 py-8 text-center">No credits available.</div>
            ) : (
              <div className="flex flex-col gap-8">
                {movieCredits.length > 0 && (
                  <AutoSlideRow title="Movies" items={movieCredits} />
                )}
                {seriesCredits.length > 0 && (
                  <AutoSlideRow title="TV Series" items={seriesCredits} />
                )}
                {otherCredits.length > 0 && (
                  <AutoSlideRow title="Other" items={otherCredits} />
                )}
                {movieCredits.length === 0 && seriesCredits.length === 0 && otherCredits.length === 0 && (
                  <AutoSlideRow title="Credits" items={creditsToShow} />
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {data?.biography && (
        <BiographySheet
          isOpen={isBioOpen}
          onClose={() => setIsBioOpen(false)}
          biography={data.biography}
        />
      )}
    </div>
  );
};