import React, { useEffect, useState, useRef } from 'react';
import Hls from 'hls.js';
import { X, Play, Check, Tv, ChevronDown, Volume2, VolumeX } from 'lucide-react';
import { MediaDetails, MediaItem, Episode, StreamInfo } from '../shared/types.js';
import { LoaderOne } from './ui/loader.js';

const CustomBookmarkIcon: React.FC<{ className?: string }> = ({ className = "w-4 h-4" }) => (
  <svg 
    xmlns="http://www.w3.org/2000/svg" 
    viewBox="0 0 24 24" 
    fill="currentColor"
    className={className}
  >
    <path 
      d="M20,4H4v16.3c0,1.3,1.4,2.1,2.5,1.5l5.5-2.8l5.5,2.8c1.1,0.6,2.5-0.3,2.5-1.5V4z" 
      opacity=".35" 
    />
    <path 
      d="M19.5,3c-0.4,0-14.6,0-15,0C3.7,3,3,3.7,3,4.5S3.7,6,4.5,6c0.4,0,14.6,0,15,0C20.3,6,21,5.3,21,4.5S20.3,3,19.5,3z" 
    />
  </svg>
);

interface MediaDetailsModalProps {
  details: MediaDetails | null;
  isLoading: boolean;
  onClose: () => void;
  onPlay: (media: MediaItem, episode?: Episode) => void;
  onToggleWatchlist: (media: MediaItem) => void;
  isInWatchlist: boolean;
  onSwitchSeason?: (season: number) => void;
}

export const MediaDetailsModal: React.FC<MediaDetailsModalProps> = ({
  details,
  isLoading,
  onClose,
  onPlay,
  onToggleWatchlist,
  isInWatchlist,
  onSwitchSeason
}) => {
  const [startY, setStartY] = useState<number | null>(null);
  const [currentY, setCurrentY] = useState<number>(0);
  const [isSeasonPickerOpen, setIsSeasonPickerOpen] = useState(false);
  
  const [shouldRender, setShouldRender] = useState(!!details || isLoading);
  const [animateIn, setAnimateIn] = useState(false);
  const cachedDetailsRef = React.useRef<MediaDetails | null>(details);

  if (details) {
    cachedDetailsRef.current = details;
  }
  const activeDetails = details || cachedDetailsRef.current;

  // Video Trailer State
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const [trailerKey, setTrailerKey] = useState<string | null>(activeDetails?.trailerKey || null);
  const [previewStream, setPreviewStream] = useState<StreamInfo | null>(null);
  const [isVideoReady, setIsVideoReady] = useState(false);
  const [isMuted, setIsMuted] = useState(true);

  // Fetch real trailer + extras from the same API endpoint for movies AND series.
  // Only seasons/episodes differ by type — cast/crew, trailers/extras, posters/photos are unified.
  useEffect(() => {
    if (!activeDetails || !shouldRender) {
      setTrailerKey(null);
      setPreviewStream(null);
      setIsVideoReady(false);
      return;
    }

    if (activeDetails.trailerKey) {
      setTrailerKey(activeDetails.trailerKey);
      setIsVideoReady(true);
    }

    let isCancelled = false;

    // Call real trailer API endpoint to check for trailer + full extras list
    fetch(`/api/trailer/${activeDetails.provider}/${activeDetails.id}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: any) => {
        if (!isCancelled) {
          if (data && data.trailerKey) {
            setTrailerKey((prev) => prev || data.trailerKey);
            setIsVideoReady(true);
          } else if (!activeDetails.trailerKey) {
            // Strictly display static thumbnail/poster image if there is no trailer. Do not load random fallbacks.
            setTrailerKey(null);
            setPreviewStream(null);
            setIsVideoReady(false);
          }
        }
      })
      .catch(() => {
        if (!isCancelled && !activeDetails.trailerKey) {
          setTrailerKey(null);
          setPreviewStream(null);
          setIsVideoReady(false);
        }
      });

    return () => {
      isCancelled = true;
    };
  }, [activeDetails?.id, activeDetails?.provider, activeDetails?.trailerKey, shouldRender]);

  // Attach Hls.js or Native Video Source when stream fallback is used
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !previewStream?.url || !shouldRender || trailerKey) return;

    let targetUrl = previewStream.url;
    if (previewStream.headers && Object.keys(previewStream.headers).length > 0) {
      const referer = previewStream.headers.Referer || previewStream.headers.referer || '';
      targetUrl = `/api/proxy?url=${encodeURIComponent(targetUrl)}&referer=${encodeURIComponent(referer)}`;
    }

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    const isHls = targetUrl.includes('.m3u8') || previewStream.type === 'hls' || previewStream.format === 'hls';

    if (isHls && Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: true,
        backBufferLength: 30,
      });
      hlsRef.current = hls;
      hls.loadSource(targetUrl);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        video.play().catch(() => {});
      });
      hls.on(Hls.Events.ERROR, (_, data) => {
        if (data.fatal) {
          hls.destroy();
          hlsRef.current = null;
        }
      });
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = targetUrl;
      video.play().catch(() => {});
    } else {
      video.src = targetUrl;
      video.play().catch(() => {});
    }

    return () => {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      if (video) {
        video.removeAttribute('src');
        video.load();
      }
    };
  }, [previewStream, shouldRender, trailerKey]);

  useEffect(() => {
    if (!!details || isLoading) {
      setShouldRender(true);
      const frame = requestAnimationFrame(() => {
        setTimeout(() => setAnimateIn(true), 20);
      });
      return () => cancelAnimationFrame(frame);
    } else {
      setAnimateIn(false);
      const timer = setTimeout(() => {
        setShouldRender(false);
      }, 480);
      return () => clearTimeout(timer);
    }
  }, [!!details, isLoading]);

  // Prevent scroll propagation on body when open
  useEffect(() => {
    if (details || isLoading) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [details, isLoading]);

  if (!shouldRender) return null;

  // Touch gesture support to swipe down to dismiss the bottom sheet on mobile
  const handleTouchStart = (e: React.TouchEvent) => {
    // Only allow swipe to close from near the top handle area
    const touchY = e.touches[0].clientY;
    setStartY(touchY);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (startY === null) return;
    const delta = e.touches[0].clientY - startY;
    if (delta > 0) {
      setCurrentY(delta);
    }
  };

  const handleTouchEnd = () => {
    if (currentY > 150) {
      onClose();
    }
    setStartY(null);
    setCurrentY(0);
  };

  const activeSeasonNum = activeDetails?.episodes?.[0]?.seasonNumber || 1;

  return (
    <div
      className={`fixed inset-0 z-50 flex items-end sm:items-center justify-center transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] p-0 sm:p-4 md:p-6 ${
        animateIn 
          ? 'bg-black/80 backdrop-blur-md opacity-100 pointer-events-auto' 
          : 'bg-black/0 backdrop-blur-none opacity-0 pointer-events-none'
      }`}
      onClick={onClose}
    >
      <div
        className={`relative w-full sm:max-w-5xl md:max-w-6xl lg:max-w-7xl bg-[#000000] sm:rounded-2xl rounded-t-[2rem] overflow-hidden shadow-2xl flex flex-col h-[85vh] sm:h-auto sm:max-h-[86vh] transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] overflow-y-auto scrollbar-none transform ${
          animateIn 
            ? 'opacity-100 scale-100 translate-y-0' 
            : 'opacity-0 scale-[0.93] sm:scale-[0.95] translate-y-8 sm:translate-y-4'
        }`}
        style={{
          transform: currentY ? `translateY(${currentY}px)` : undefined,
          transition: startY ? 'none' : undefined,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile Swipe/Drag Handle */}
        <div 
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          className="absolute top-0 left-0 right-0 z-50 flex sm:hidden flex-col items-center py-3.5 shrink-0 cursor-grab active:cursor-grabbing select-none"
        >
          <div className="w-12 h-1.5 bg-white/40 rounded-full shadow backdrop-blur-md" />
        </div>

        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-4 sm:top-5 right-4 sm:right-5 z-40 w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-black/60 text-white hover:bg-black/90 flex items-center justify-center transition-all border border-slate-700/80 hover:scale-105 active:scale-95 shadow-xl backdrop-blur-md"
          aria-label="Close"
        >
          <X className="w-5 h-5" />
        </button>

        {isLoading && !activeDetails ? (
          <div className="flex-1 p-16 flex flex-col items-center justify-center text-center gap-4">
            <LoaderOne size="lg" />
            <p className="text-xs font-bold text-slate-400 tracking-wider">Gathering media data...</p>
          </div>
        ) : activeDetails ? (
          <div className="flex flex-col flex-1 animate-fadeIn">
            
            {/* Poster/Backdrop Hero Section with Real Video Trailer Autoplay */}
            <div className="relative h-[25vh] sm:h-[38vh] md:h-[44vh] w-full overflow-hidden bg-black shrink-0 select-none">
              
              {/* Fallback & Loading Poster Image */}
              <img
                src={activeDetails.banner || activeDetails.poster}
                alt={activeDetails.title}
                className={`absolute inset-0 w-full h-full object-cover filter brightness-[0.85] transition-opacity duration-1000 ${
                  isVideoReady ? 'opacity-0 pointer-events-none' : 'opacity-100'
                }`}
                referrerPolicy="no-referrer"
              />

              {/* Real Official Trailer via API (YouTube Embed with Autoplay & Zero Controls) */}
              {trailerKey ? (
                <div className="absolute inset-0 w-full h-full overflow-hidden pointer-events-none flex items-center justify-center">
                  <iframe
                    ref={iframeRef}
                    src={`https://www.youtube-nocookie.com/embed/${trailerKey}?autoplay=1&mute=${
                      isMuted ? 1 : 0
                    }&controls=0&loop=1&playlist=${trailerKey}&showinfo=0&rel=0&iv_load_policy=3&modestbranding=1&disablekb=1&playsinline=1&enablejsapi=1`}
                    title={`${activeDetails.title} Official Trailer`}
                    className={`w-[130%] h-[130%] min-w-full min-h-full object-cover filter brightness-[0.85] transition-opacity duration-1000 border-0 pointer-events-none ${
                      isVideoReady ? 'opacity-100' : 'opacity-0'
                    }`}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    onLoad={() => setIsVideoReady(true)}
                  />
                </div>
              ) : (
                /* Fallback Autoplaying Direct Video Stream */
                <video
                  ref={videoRef}
                  autoPlay
                  muted={isMuted}
                  loop
                  playsInline
                  controls={false}
                  onPlaying={() => setIsVideoReady(true)}
                  onLoadedData={() => setIsVideoReady(true)}
                  className={`absolute inset-0 w-full h-full object-cover filter brightness-[0.85] transition-opacity duration-1000 pointer-events-none ${
                    isVideoReady ? 'opacity-100' : 'opacity-0'
                  }`}
                />
              )}

              {/* Optional Subtle Audio Mute/Unmute Toggle in Corner */}
              {isVideoReady && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    const newMuted = !isMuted;
                    setIsMuted(newMuted);
                    if (videoRef.current) {
                      videoRef.current.muted = newMuted;
                    }
                    if (iframeRef.current?.contentWindow) {
                      iframeRef.current.contentWindow.postMessage(
                        JSON.stringify({
                          event: 'command',
                          func: newMuted ? 'mute' : 'unMute',
                          args: []
                        }),
                        '*'
                      );
                    }
                  }}
                  className="absolute top-4 sm:top-5 right-16 sm:right-18 z-60 w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-black/70 text-white hover:bg-black/90 flex items-center justify-center transition-all border border-slate-700/80 hover:scale-105 active:scale-95 shadow-xl backdrop-blur-md cursor-pointer pointer-events-auto"
                  title={isMuted ? 'Unmute trailer' : 'Mute trailer'}
                  aria-label={isMuted ? 'Unmute trailer' : 'Mute trailer'}
                >
                  {isMuted ? <VolumeX className="w-4.5 h-4.5" /> : <Volume2 className="w-4.5 h-4.5" />}
                </button>
              )}

              {/* Seamless Vignette Overlay */}
              <div className="absolute inset-0 bg-gradient-to-t from-[#000000] via-[#000000]/30 to-transparent pointer-events-none" />
              
              {/* Overlay Metadata */}
              <div className="absolute bottom-5 left-5 right-5 sm:bottom-8 sm:left-10 sm:right-10 flex flex-col gap-2.5">
                {activeDetails.logo ? (
                  <img
                    src={activeDetails.logo}
                    alt={activeDetails.title}
                    className="max-h-14 sm:max-h-20 md:max-h-24 max-w-[80vw] sm:max-w-[380px] object-contain mb-1 filter drop-shadow-[0_2px_12px_rgba(0,0,0,0.9)] select-none animate-fadeIn"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <h2 className="text-2xl sm:text-3xl md:text-4xl font-black text-white font-['Outfit'] tracking-tight drop-shadow-md leading-tight text-wrap">
                    {activeDetails.title}
                  </h2>
                )}

                <div className="flex items-center gap-3 mt-0.5">
                  <button
                    onClick={() => onPlay(activeDetails)}
                    className="h-10 sm:h-11 px-6 sm:px-8 bg-white hover:bg-slate-200 text-black font-black text-xs sm:text-sm rounded-full shadow-xl flex items-center gap-2 transition-transform active:scale-95 hover:scale-[1.03]"
                  >
                    <Play className="w-4 h-4 fill-black" />
                    <span>PLAY {activeDetails.type === 'series' ? 'SERIES' : 'MOVIE'}</span>
                  </button>

                  <button
                    onClick={() => onToggleWatchlist(activeDetails)}
                    className={`w-10 h-10 sm:w-11 sm:h-11 rounded-full border flex items-center justify-center transition-all active:scale-95 hover:scale-105 ${
                      isInWatchlist 
                        ? 'bg-[#E50914] border-[#E50914] text-white shadow-md' 
                        : 'bg-black/40 border-slate-600 text-white hover:border-white'
                    }`}
                    title={isInWatchlist ? 'Remove from Watchlist' : 'Add to Watchlist'}
                  >
                    {isInWatchlist ? <Check className="w-4 h-4" /> : <CustomBookmarkIcon className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>

            {/* Content Details Panel */}
            <div className="p-5 sm:p-8 lg:p-10 flex flex-col lg:flex-row gap-6 lg:gap-10">
              
              {/* Left Column: Description & Episodes */}
              <div className="flex-1 flex flex-col gap-6">
                
                {/* Modern unboxed metadata */}
                <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm font-semibold text-slate-400">
                  <span className="text-emerald-400 font-bold">98% Match</span>
                  <span>·</span>
                  <span>{activeDetails.year || 2024}</span>
                  <span>·</span>
                  <span className="border border-slate-700/80 px-1.5 py-0.2 rounded-sm text-[10px] text-slate-300 font-bold">16+</span>
                  <span>·</span>
                  <span className="capitalize">{activeDetails.type}</span>
                </div>

                {/* Synopsis */}
                <p className="text-xs sm:text-sm text-slate-200 leading-relaxed font-normal text-balance">
                  {activeDetails.overview || 'Stream full movies and series with advanced proxy-assisted multi-bitrate HLS playback.'}
                </p>

                {/* Episodes Section (If Series) */}
                {activeDetails.episodes && activeDetails.episodes.length > 0 && (
                  <div className="flex flex-col gap-4 pt-6 border-t border-slate-800/80">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2 font-['Outfit']">
                        <Tv className="w-4 h-4 text-[#E50914]" />
                        <span>Episodes Catalog</span>
                      </h3>
                      
                      {/* Premium Custom Season Selector Dropdown */}
                      {activeDetails.seasonsCount && activeDetails.seasonsCount > 1 ? (
                        <button 
                          onClick={() => setIsSeasonPickerOpen(true)}
                          className="flex items-center gap-1.5 text-xs font-bold text-white bg-slate-900 border border-slate-800/80 px-3 py-1.5 rounded-full hover:bg-slate-800 transition-colors shadow-md active:scale-95"
                        >
                          <span>Season {activeSeasonNum}</span>
                          <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400 font-medium bg-slate-900 px-3 py-1 rounded-full border border-slate-800/60">
                          Season 1
                        </span>
                      )}
                    </div>

                    <div className="flex flex-col gap-2.5 max-h-72 overflow-y-auto pr-1">
                      {activeDetails.episodes.map((ep: Episode) => (
                        <button
                          key={ep.id}
                          onClick={() => onPlay(activeDetails, ep)}
                          className="p-3.5 bg-[#0a0a0a] hover:bg-[#121212] rounded-xl text-left transition-all flex items-center justify-between group border border-slate-900/80 hover:border-slate-800"
                        >
                          <div className="flex items-center gap-3.5">
                            <span className="text-xs sm:text-sm font-black text-[#E50914] w-5 text-center">
                              {ep.episodeNumber || ep.number}
                            </span>
                            <div className="flex flex-col gap-0.5">
                              <span className="text-xs sm:text-sm font-bold text-white group-hover:text-[#E50914] transition-colors line-clamp-1">
                                {ep.title}
                              </span>
                              <span className="text-[10px] sm:text-xs text-slate-400 font-medium">
                                {ep.duration || '45m'}
                              </span>
                            </div>
                          </div>
                          <div className="w-8 h-8 rounded-full bg-slate-800/60 flex items-center justify-center group-hover:bg-[#E50914] group-hover:text-white transition-colors">
                            <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

              </div>

              {/* Right Column: Sidebar Metadata */}
              <div className="w-full lg:w-64 flex flex-col gap-5 text-xs text-slate-400 border-t lg:border-t-0 lg:border-l border-slate-800/80 pt-6 lg:pt-0 lg:pl-8">
                {activeDetails.cast && activeDetails.cast.length > 0 && (
                  <div className="flex flex-col gap-1">
                    <span className="text-slate-500 font-bold tracking-wider uppercase text-[10px]">Starring Cast:</span>
                    <span className="text-slate-300 leading-relaxed font-medium">{activeDetails.cast.slice(0, 4).join(', ')}</span>
                  </div>
                )}

                {activeDetails.director && (
                  <div className="flex flex-col gap-1">
                    <span className="text-slate-500 font-bold tracking-wider uppercase text-[10px]">Creator / Director:</span>
                    <span className="text-slate-300 font-medium">{activeDetails.director}</span>
                  </div>
                )}

                {(activeDetails.genre || activeDetails.genres) && (
                  <div className="flex flex-col gap-1">
                    <span className="text-slate-500 font-bold tracking-wider uppercase text-[10px]">Genres:</span>
                    <span className="text-slate-300 font-medium">
                      {(activeDetails.genre || activeDetails.genres || []).join(', ')}
                    </span>
                  </div>
                )}

                <div className="flex flex-col gap-1">
                  <span className="text-slate-500 font-bold tracking-wider uppercase text-[10px]">Age Suitability:</span>
                  <span className="text-slate-300 font-medium">16+. Appropriate for mature audiences.</span>
                </div>
              </div>

            </div>

            {/* Cast & Crew — unified for movies AND series, from the same API */}
            {((activeDetails.castMembers && activeDetails.castMembers.length > 0) || (activeDetails.crewMembers && activeDetails.crewMembers.length > 0)) && (
              <div className="border-t border-slate-900/60 px-6 sm:px-10 py-7 bg-[#1c1c1c]/20 flex flex-col gap-6">
                {activeDetails.castMembers && activeDetails.castMembers.length > 0 && (
                  <div>
                    <h3 className="text-[11px] font-black text-slate-400 tracking-widest uppercase mb-4 font-['Outfit'] flex items-center gap-1.5 select-none">
                      <span className="w-1.5 h-1.5 bg-[#E50914] rounded-full" />
                      <span>Cast</span>
                    </h3>
                    <div className="flex items-start gap-4.5 overflow-x-auto pb-2 scrollbar-none scroll-smooth">
                      {activeDetails.castMembers.map((member, idx) => (
                        <div key={`cast-${idx}`} className="flex flex-col items-center text-center gap-1.5 shrink-0 w-20 sm:w-24 group select-none">
                          <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-full overflow-hidden border border-slate-800/80 group-hover:border-[#E50914] transition-all duration-300 shadow-md">
                            {member.profileUrl ? (
                              <img
                                src={member.profileUrl}
                                alt={member.name}
                                className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                                referrerPolicy="no-referrer"
                                loading="lazy"
                              />
                            ) : (
                              <div className="w-full h-full bg-slate-900 flex items-center justify-center text-[10px] font-black text-slate-500 uppercase">
                                {member.name.split(' ').map(n => n[0]).join('').slice(0, 2)}
                              </div>
                            )}
                          </div>
                          <div className="flex flex-col gap-0.5">
                            <span className="text-[10px] sm:text-[11px] font-bold text-white group-hover:text-[#E50914] transition-colors leading-snug line-clamp-1">{member.name}</span>
                            {member.character && (
                              <span className="text-[8px] sm:text-[9px] text-slate-500 font-semibold leading-none line-clamp-1 truncate">{member.character}</span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {activeDetails.crewMembers && activeDetails.crewMembers.length > 0 && (
                  <div>
                    <h3 className="text-[11px] font-black text-slate-400 tracking-widest uppercase mb-4 font-['Outfit'] flex items-center gap-1.5 select-none">
                      <span className="w-1.5 h-1.5 bg-[#E50914] rounded-full" />
                      <span>Crew</span>
                    </h3>
                    <div className="flex items-start gap-4.5 overflow-x-auto pb-2 scrollbar-none scroll-smooth">
                      {activeDetails.crewMembers.map((member, idx) => (
                        <div key={`crew-${idx}`} className="flex flex-col items-center text-center gap-1.5 shrink-0 w-20 sm:w-24 group select-none">
                          <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-full overflow-hidden border border-slate-800/80 group-hover:border-[#E50914] transition-all duration-300 shadow-md">
                            {member.profileUrl ? (
                              <img
                                src={member.profileUrl}
                                alt={member.name}
                                className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                                referrerPolicy="no-referrer"
                                loading="lazy"
                              />
                            ) : (
                              <div className="w-full h-full bg-slate-900 flex items-center justify-center text-[10px] font-black text-slate-500 uppercase">
                                {member.name.split(' ').map(n => n[0]).join('').slice(0, 2)}
                              </div>
                            )}
                          </div>
                          <div className="flex flex-col gap-0.5">
                            <span className="text-[10px] sm:text-[11px] font-bold text-white group-hover:text-[#E50914] transition-colors leading-snug line-clamp-1">{member.name}</span>
                            {(member.job || member.department) && (
                              <span className="text-[8px] sm:text-[9px] text-slate-500 font-semibold leading-none line-clamp-1 truncate">{member.job || member.department}</span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Trailers & Extras — unified for movies AND series, from the same API */}
            {activeDetails.videos && activeDetails.videos.length > 0 && (
              <div className="border-t border-slate-900/60 px-6 sm:px-10 py-7 bg-[#1c1c1c]/20">
                <h3 className="text-[11px] font-black text-slate-400 tracking-widest uppercase mb-4 font-['Outfit'] flex items-center gap-1.5 select-none">
                  <span className="w-1.5 h-1.5 bg-[#E50914] rounded-full" />
                  <span>Trailers & Extras</span>
                </h3>
                <div className="flex items-stretch gap-4 overflow-x-auto pb-2 scrollbar-none scroll-smooth">
                  {activeDetails.videos.slice(0, 12).map((video) => (
                    <button
                      key={video.id}
                      onClick={() => window.open(video.url, '_blank')}
                      className="group relative w-64 aspect-video rounded-xl overflow-hidden bg-slate-900 border border-slate-800/80 shrink-0 text-left hover:border-[#E50914] transition-all"
                    >
                      {video.thumbnail ? (
                        <img src={video.thumbnail} alt={video.name} className="w-full h-full object-cover brightness-[0.75] group-hover:brightness-90 group-hover:scale-105 transition-all duration-500" referrerPolicy="no-referrer" loading="lazy" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-xs font-bold text-slate-500">{video.name}</div>
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent" />
                      <div className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-black/70 border border-white/15 text-[9px] font-black uppercase tracking-widest text-slate-200">
                        {video.type}
                      </div>
                      <div className="absolute inset-0 flex items-center justify-center">
                        <div className="w-10 h-10 rounded-full bg-[#E50914] flex items-center justify-center text-white shadow-xl group-hover:scale-110 transition-transform">
                          <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                        </div>
                      </div>
                      <div className="absolute bottom-2 left-2.5 right-2.5">
                        <p className="text-[11px] font-bold text-white leading-snug line-clamp-2">{video.name}</p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Posters & Photos — unified for movies AND series, from the same API */}
            {((activeDetails.posters && activeDetails.posters.length > 0) || (activeDetails.backdrops && activeDetails.backdrops.length > 0) || (activeDetails.photos && activeDetails.photos.length > 0) || activeDetails.poster || activeDetails.banner) && (
              <div className="border-t border-slate-900/60 px-6 sm:px-10 py-7 bg-[#1c1c1c]/20 flex flex-col gap-6">
                <div>
                  <h3 className="text-[11px] font-black text-slate-400 tracking-widest uppercase mb-4 font-['Outfit'] flex items-center gap-1.5 select-none">
                    <span className="w-1.5 h-1.5 bg-[#E50914] rounded-full" />
                    <span>Posters</span>
                  </h3>
                  <div className="flex items-center gap-3 overflow-x-auto pb-2 scrollbar-none">
                    {(activeDetails.posters?.length ? activeDetails.posters : [activeDetails.poster].filter(Boolean) as string[]).slice(0, 12).map((img, i) => (
                      <div key={`poster-${i}`} className="w-28 aspect-[2/3] rounded-xl overflow-hidden bg-slate-900 border border-slate-800/80 shrink-0">
                        <img src={img} alt={`Poster ${i + 1}`} className="w-full h-full object-cover" referrerPolicy="no-referrer" loading="lazy" />
                      </div>
                    ))}
                  </div>
                </div>
                <div>
                  <h3 className="text-[11px] font-black text-slate-400 tracking-widest uppercase mb-4 font-['Outfit'] flex items-center gap-1.5 select-none">
                    <span className="w-1.5 h-1.5 bg-[#E50914] rounded-full" />
                    <span>Photos</span>
                  </h3>
                  <div className="flex items-center gap-3 overflow-x-auto pb-2 scrollbar-none">
                    {(activeDetails.backdrops?.length ? activeDetails.backdrops : activeDetails.photos?.length ? activeDetails.photos : [activeDetails.banner].filter(Boolean) as string[]).slice(0, 12).map((img, i) => (
                      <div key={`photo-${i}`} className="w-56 aspect-video rounded-xl overflow-hidden bg-slate-900 border border-slate-800/80 shrink-0">
                        <img src={img} alt={`Photo ${i + 1}`} className="w-full h-full object-cover" referrerPolicy="no-referrer" loading="lazy" />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

          </div>
        ) : null}

      </div>

      {/* Sub-BottomSheet: Season Picker */}
      {isSeasonPickerOpen && details && details.seasonsCount && details.seasonsCount > 1 && (
        <div 
          className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm transition-opacity duration-300"
          onClick={() => setIsSeasonPickerOpen(false)}
        >
          <div 
            className="w-full sm:max-w-xs bg-[#1a1a1a] rounded-t-3xl sm:rounded-2xl p-6 flex flex-col gap-4 border border-slate-800/80 shadow-2xl max-h-[60vh] sm:max-h-none overflow-hidden animate-slideUp"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h4 className="text-sm font-black text-white font-['Outfit'] tracking-wide">Select Season</h4>
              <button 
                onClick={() => setIsSeasonPickerOpen(false)} 
                className="w-8 h-8 rounded-full bg-slate-900 flex items-center justify-center text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex flex-col gap-1.5 overflow-y-auto pr-1">
              {Array.from({ length: details.seasonsCount }, (_, idx) => {
                const sNum = idx + 1;
                const isSelected = activeSeasonNum === sNum;
                return (
                  <button
                    key={sNum}
                    onClick={() => {
                      onSwitchSeason?.(sNum);
                      setIsSeasonPickerOpen(false);
                    }}
                    className={`w-full py-3.5 px-4 rounded-xl text-left text-xs font-bold transition-all flex items-center justify-between ${
                      isSelected 
                        ? 'bg-[#E50914] text-white shadow-lg shadow-[#E50914]/25' 
                        : 'bg-[#222]/50 text-slate-300 hover:bg-slate-800/80 hover:text-white border border-slate-800/20'
                    }`}
                  >
                    <span>Season {sNum}</span>
                    {isSelected && <Check className="w-3.5 h-3.5" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
