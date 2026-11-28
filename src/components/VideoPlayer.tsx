import React, { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import { 
  ArrowLeft, 
  Shield, 
  Tv, 
  AlertCircle 
} from 'lucide-react';
import { MediaItem, StreamInfo, Episode } from '../shared/types.js';
import { saveWatchProgress } from '../utils/storage.js';
import { LoaderOne } from './ui/loader.js';

interface VideoPlayerProps {
  media: MediaItem;
  streamInfo?: StreamInfo | null;
  streams?: StreamInfo[];
  isLoadingStream?: boolean;
  episodes?: Episode[];
  selectedEpisode?: Episode | null;
  onSelectEpisode?: (ep: Episode) => void;
  onBack: () => void;
}

export const VideoPlayer: React.FC<VideoPlayerProps> = ({
  media,
  streamInfo,
  streams = [],
  isLoadingStream = false,
  episodes,
  selectedEpisode,
  onSelectEpisode,
  onBack,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const loadedRef = useRef(false);
  const mediaErrRef = useRef(0);
  const netErrRef = useRef(0);
  const reqSeqRef = useRef(0);
  const lastSaveRef = useRef(0);
  const [needsGesture, setNeedsGesture] = useState(false);

  const clampSeasonEp = (v: number | undefined | null, fallback: number) => {
    const n = v ?? fallback;
    if (!Number.isFinite(n)) return fallback;
    const i = Math.floor(n);
    if (i < 0 || i > 99) return fallback;
    return i;
  };

  const [isUseProxy, setIsUseProxy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activeStream = streamInfo || streams[0] || null;

  const epNum = clampSeasonEp(selectedEpisode?.episodeNumber ?? selectedEpisode?.number, 0);

  // Stable resume key per provider/media/episode (not per URL, which churns).
  const resumeKey = `${media.provider}_${media.id}_${epNum}`;

  const isIframe = React.useMemo(() => {
    if (!activeStream) return false;
    // Check explicit type/format fields first — authoritative when present.
    if (activeStream.type === 'iframe' || activeStream.format === 'iframe') return true;
    if (
      activeStream.type === 'hls' || activeStream.type === 'mp4' || activeStream.type === 'dash' ||
      activeStream.format === 'hls' || activeStream.format === 'mp4' || activeStream.format === 'm3u8'
    ) {
      return false;
    }
    const url = activeStream.url || '';
    if (/\.(m3u8|mp4|mpd)(\?|#|$)/i.test(url)) return false;
    return url.includes('/embed/');
  }, [activeStream]);

  // Compute active video stream URL
  const activeUrl = React.useMemo(() => {
    if (!activeStream?.url) return '';
    if (isIframe) return activeStream.url;
    const target = activeStream.url;
    if (isUseProxy || (activeStream.headers && Object.keys(activeStream.headers).length > 0)) {
      const referer = activeStream.headers?.Referer || activeStream.headers?.referer || '';
      const origin = activeStream.headers?.Origin || activeStream.headers?.origin || '';
      const ua = activeStream.headers?.['User-Agent'] || activeStream.headers?.['user-agent'] || '';
      const params = new URLSearchParams({ url: target });
      if (referer) params.set('referer', referer);
      if (origin) params.set('origin', origin);
      if (ua) params.set('user-agent', ua);
      return `/api/proxy?${params.toString()}`;
    }
    return target;
  }, [activeStream, isUseProxy, isIframe]);

  // Iframe load watchdog: 8s grace once the URL changes; cleared on load.
  const [iframeStale, setIframeStale] = useState(false);
  useEffect(() => {
    loadedRef.current = false;
    setIframeStale(false);
    if (!isIframe || !activeUrl) return;
    const timeout = setTimeout(() => {
      if (!loadedRef.current) {
        setIframeStale(true);
      }
    }, 8000);
    return () => clearTimeout(timeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeUrl]);

  // Attach Video & HLS
  useEffect(() => {
    if (isIframe) return;
    const video = videoRef.current;
    if (!video || !activeUrl) return;

    setErrorMsg(null);
    setNeedsGesture(false);
    mediaErrRef.current = 0;
    netErrRef.current = 0;
    const seq = ++reqSeqRef.current;

    const teardown = () => {
      if (hlsRef.current) {
        try { hlsRef.current.destroy(); } catch { /* noop */ }
        hlsRef.current = null;
      }
      try { video.pause(); } catch { /* noop */ }
      video.removeAttribute('src');
      try { video.load(); } catch { /* noop */ }
    };
    teardown();

    const attemptPlay = () => {
      if (reqSeqRef.current !== seq) return;
      video.muted = true;
      const p = video.play();
      if (p && typeof (p as Promise<void>).catch === 'function') {
        (p as Promise<void>).catch(() => {
          if (reqSeqRef.current === seq) setNeedsGesture(true);
        });
      }
    };

    const isHls = activeUrl.includes('.m3u8') || activeStream?.type === 'hls' || activeStream?.format === 'hls';
    let initialTime = 0;
    try {
      const savedPos = localStorage.getItem(`pos_${resumeKey}`);
      initialTime = savedPos ? parseFloat(savedPos) : 0;
      if (!Number.isFinite(initialTime) || initialTime < 0) initialTime = 0;
    } catch { initialTime = 0; }
    const seekOnce = () => {
      if (initialTime > 0 && reqSeqRef.current === seq) {
        try {
          if (Number.isFinite(video.duration) && video.duration > 0 && initialTime < video.duration - 2) {
            video.currentTime = initialTime;
          } else if (!Number.isFinite(video.duration)) {
            video.currentTime = initialTime;
          }
        } catch { /* noop */ }
      }
    };
    video.addEventListener('loadedmetadata', seekOnce, { once: true });

    if (isHls && Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: true,
      });

      hlsRef.current = hls;
      hls.loadSource(activeUrl);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        if (reqSeqRef.current !== seq) return;
        attemptPlay();
      });

      hls.on(Hls.Events.ERROR, (_, data) => {
        if (data.fatal && reqSeqRef.current === seq) {
          if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
            netErrRef.current += 1;
            if (netErrRef.current <= 2) {
              try { hls.startLoad(); } catch { /* noop */ }
            } else if (!isUseProxy) {
              setIsUseProxy(true);
            } else {
              setErrorMsg('Unable to play stream format. Please try another provider mirror.');
            }
          } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
            mediaErrRef.current += 1;
            if (mediaErrRef.current <= 2) {
              try { hls.recoverMediaError(); } catch { /* noop */ }
            } else {
              setErrorMsg('Unable to play stream format. Please try another provider mirror.');
            }
          } else {
            setErrorMsg('Unable to play stream format. Please try another provider mirror.');
          }
        }
      });

      return () => {
        video.removeEventListener('loadedmetadata', seekOnce);
        teardown();
      };
    } else if (video.canPlayType('application/vnd.apple.mpegurl') || !isHls) {
      video.src = activeUrl;
      video.muted = true;
      attemptPlay();
      const handleVideoError = () => {
        if (reqSeqRef.current !== seq) return;
        if (!isUseProxy) {
          setIsUseProxy(true);
        } else {
          setErrorMsg('Unable to play stream format. Please try another provider mirror.');
        }
      };
      video.addEventListener('error', handleVideoError);
      return () => {
        video.removeEventListener('error', handleVideoError);
        video.removeEventListener('loadedmetadata', seekOnce);
        teardown();
      };
    }

    return () => {
      video.removeEventListener('loadedmetadata', seekOnce);
      teardown();
    };
  }, [activeUrl, activeStream, isIframe, resumeKey]);

  // Update time and save watch history progress (throttled: at most one write per 5s)
  const handleTimeUpdate = () => {
    const video = videoRef.current;
    if (!video) return;
    const current = video.currentTime;
    const dur = video.duration || 0;
    if (!(dur > 0)) return;

    const now = Date.now();
    if (now - lastSaveRef.current < 5000) return;
    lastSaveRef.current = now;

    if (resumeKey) {
      try {
        localStorage.setItem(`pos_${resumeKey}`, current.toString());
      } catch (e) {}

      const seasonNum = clampSeasonEp(selectedEpisode?.seasonNumber, 1);
      saveWatchProgress(
        media,
        current,
        dur,
        selectedEpisode?.id,
        seasonNum === 0 ? 1 : seasonNum,
        epNum
      );
    }
  };

  const handleGesturePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = false;
    video.play().then(() => {
      setNeedsGesture(false);
    }).catch(() => {
      setNeedsGesture(true);
    });
  };

  return (
    <div className="flex flex-col w-full min-h-screen bg-[#070a12] text-white">
      
      {/* Top Header Bar */}
      <header className="flex items-center justify-between px-4 sm:px-8 py-3.5 bg-slate-900/90 border-b border-slate-800/80 sticky top-0 z-30">
        <button
          onClick={onBack}
          className="flex items-center gap-2 px-3.5 py-1.5 text-sm font-semibold text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-xl transition-all"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Catalog</span>
        </button>

        <div className="flex items-center gap-3 text-center">
          <span className="text-xs sm:text-sm font-bold text-red-400 capitalize px-2.5 py-1 bg-red-950/50 border border-red-800/40 rounded-lg">
            {activeStream?.provider || media.provider} Engine
          </span>
          <h2 className="text-sm sm:text-base font-bold text-white line-clamp-1 font-['Outfit']">
            {media.title} {selectedEpisode ? `— S${selectedEpisode.seasonNumber ?? 1}E${selectedEpisode.episodeNumber ?? selectedEpisode.number}` : ''}
          </h2>
        </div>

        {/* Proxy Mode Toggle */}
        <button
          onClick={() => setIsUseProxy(!isUseProxy)}
          className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl border transition-all ${
            isUseProxy 
              ? 'bg-emerald-950/60 border-emerald-500/50 text-emerald-300' 
              : 'bg-slate-800/80 border-slate-700/60 text-slate-400 hover:text-slate-200'
          }`}
          title="Toggle CORS Proxy mode for protected video streams"
        >
          <Shield className={`w-3.5 h-3.5 ${isUseProxy ? 'text-emerald-400' : 'text-slate-500'}`} />
          <span className="hidden sm:inline">CORS Proxy {isUseProxy ? 'ON' : 'OFF'}</span>
        </button>
      </header>

      {/* Main Player Area */}
      <main className="flex-1 flex flex-col lg:flex-row max-w-7xl w-full mx-auto p-4 sm:p-6 lg:p-8 gap-6">
        
        {/* Left / Top: Video Container */}
        <div className="flex-1 flex flex-col items-center">
          <div className="relative w-full aspect-video bg-black rounded-2xl overflow-hidden border border-slate-800/80 shadow-2xl flex items-center justify-center">
            
            {isLoadingStream ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-slate-950 z-20">
                <LoaderOne size="lg" className="mb-4" />
                <p className="text-sm font-semibold text-slate-300">Resolving HD Stream...</p>
              </div>
            ) : errorMsg ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-slate-950 text-slate-300 z-20">
                <AlertCircle className="w-12 h-12 text-red-500 mb-3" />
                <p className="text-sm font-bold text-red-200 mb-2">{errorMsg}</p>
                <button
                  onClick={() => setIsUseProxy(!isUseProxy)}
                  className="px-4 py-2 bg-red-600 hover:bg-red-500 text-white font-medium text-xs rounded-xl"
                >
                  Switch to Proxy Engine
                </button>
              </div>
            ) : null}

            {/* Standard Chrome Video Player with Native Browser Controls */}
            {isIframe ? (
              <iframe
                key={activeUrl}
                src={activeUrl}
                className="w-full h-full border-0 bg-black"
                referrerPolicy="strict-origin-when-cross-origin"
                allow="autoplay; fullscreen"
                allowFullScreen
                onLoad={() => { loadedRef.current = true; }}
                data-testid="player-iframe"
              />
            ) : (
              <>
              <video
                ref={videoRef}
                controls
                autoPlay
                muted
                playsInline
                crossOrigin="anonymous"
                onTimeUpdate={handleTimeUpdate}
                className="w-full h-full object-contain focus:outline-none"
                poster={media.banner || media.poster}
              />
              {needsGesture && (
                <button
                  onClick={handleGesturePlay}
                  className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-3 bg-black/70 text-white"
                  aria-label="Tap to play with sound"
                >
                  <span className="text-sm font-bold">Tap to play with sound</span>
                </button>
              )}
              </>
            )}
            {isIframe && iframeStale && (
              <div className="absolute inset-x-0 bottom-0 z-20 flex items-center justify-center p-2 bg-black/70 text-xs text-slate-300">
                Stream is taking longer than expected…
              </div>
            )}

          </div>

          {/* Details below Player */}
          <div className="w-full mt-6 bg-slate-900/60 p-6 rounded-2xl border border-slate-800/80 flex flex-col gap-3">
            <h1 className="text-2xl font-bold text-white font-['Outfit']">{media.title}</h1>
            
            <div className="flex items-center gap-2 text-xs text-slate-400 font-medium">
              <span>{media.year}</span>
              <span>·</span>
              <span className="capitalize">{media.type}</span>
              <span>·</span>
              <span className="text-amber-400 font-bold">★ {media.rating || '8.5'}</span>
              <span>·</span>
              <span>Engine: {media.provider}</span>
            </div>

            {media.genre && (
              <div className="flex items-center gap-2 text-xs text-red-400 font-semibold">
                {media.genre.join(' · ')}
              </div>
            )}

            <p className="text-sm text-slate-300 leading-relaxed mt-1">{media.overview}</p>
          </div>

        </div>

        {/* Right / Sidebar: Episode List for Series */}
        {episodes && episodes.length > 0 && (
          <div className="w-full lg:w-80 flex flex-col gap-3 bg-slate-900/80 p-4 rounded-2xl border border-slate-800/80 h-fit max-h-[600px]">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="font-bold text-sm text-white flex items-center gap-2">
                <Tv className="w-4 h-4 text-red-500" />
                Episodes ({episodes.length})
              </h3>
              <span className="text-xs text-slate-400">Season 1</span>
            </div>

            <div className="flex flex-col gap-2 overflow-y-auto pr-1 scrollbar-thin scrollbar-thumb-slate-700">
              {episodes.map((ep) => {
                const isCurrent = selectedEpisode?.id === ep.id;
                return (
                  <button
                    key={ep.id}
                    onClick={() => onSelectEpisode && onSelectEpisode(ep)}
                    className={`p-3 rounded-xl text-left transition-all flex flex-col gap-1 border ${
                      isCurrent
                        ? 'bg-red-950/60 border-red-500/80 text-white'
                        : 'bg-slate-800/40 border-slate-800 hover:bg-slate-800 text-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-red-400">E{ep.episodeNumber ?? ep.number}</span>
                      <span className="text-[11px] text-slate-500">{ep.duration}</span>
                    </div>
                    <span className="text-xs font-semibold line-clamp-1">{ep.title}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

      </main>

    </div>
  );
};

export default VideoPlayer;
