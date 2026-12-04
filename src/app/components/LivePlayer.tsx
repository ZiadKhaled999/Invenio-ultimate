import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import Hls from 'hls.js';
import {
  ChevronLeft,
  ChevronUp,
  ChevronDown,
  ChevronRight,
  Play,
  Pause,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
  Settings,
  PictureInPicture2,
  Cast,
  Maximize2,
  Minimize2,
  Captions,
  Star,
  AlertCircle,
  Search,
  Radio,
  X,
} from 'lucide-react';
import type { LiveChannel, LiveProgram, MaturityAudience, MediaItem } from '../types.js';
import { fetchLiveChannels, fetchLiveEpg, getLivePlayUrl } from '../lib/api.js';
import { getProfileData, saveProfileData, slimMedia } from '../lib/profiles.js';

interface LivePlayerProps {
  media: MediaItem;
  onBack: () => void;
  profileId: string | null;
  audience: MaturityAudience;
  onSwitchChannel?: (channel: LiveChannel) => void;
}

const HLS_LIVE_CONFIG = {
  maxFragLookUpTolerance: 0.25,
  maxBufferLength: 30,
  maxMaxBufferLength: 60,
  liveSyncDuration: 3,
  liveMaxLatencyDuration: 10,
  manifestLoadingMaxRetry: 3,
  manifestLoadingRetryDelay: 1000,
};

const DRAWER_CATEGORIES = ['All', '24/7', 'Sports', 'News', 'Entertainment', 'Kids', 'Locals'] as const;

function readLiveFavorites(profileId: string | null): Set<string> {
  try {
    const raw = localStorage.getItem(`invenio_live_favorites:${profileId || 'default'}`);
    if (!raw) return new Set();
    return new Set(JSON.parse(raw) as string[]);
  } catch {
    return new Set();
  }
}

function writeLiveFavorites(profileId: string | null, ids: Set<string>): void {
  try {
    localStorage.setItem(`invenio_live_favorites:${profileId || 'default'}`, JSON.stringify(Array.from(ids)));
  } catch {
    /* ignore */
  }
}

function formatScheduleAbbr(name: string): string {
  const cleaned = name.replace(/[^a-zA-Z0-9\s]/g, ' ').trim();
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length >= 3) {
    return words.map((w) => w[0]).join('').slice(0, 5).toUpperCase();
  }
  return cleaned.replace(/\s+/g, '').slice(0, 6).toUpperCase() || 'LIVE';
}

export const LivePlayer: React.FC<LivePlayerProps> = ({
  media,
  onBack,
  profileId,
  audience,
  onSwitchChannel,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const pulseTimerRef = useRef<number | null>(null);

  const [activeChannelId, setActiveChannelId] = useState<string>(media.id);
  const [channelName, setChannelName] = useState<string>(media.title || 'Live Channel');
  const [channelLogo, setChannelLogo] = useState<string | undefined>(media.logo || media.poster || undefined);
  const [logoFailed, setLogoFailed] = useState(false);

  const [channels, setChannels] = useState<LiveChannel[]>([]);
  const [currentProgram, setCurrentProgram] = useState<LiveProgram | null>(null);
  const [nextProgram, setNextProgram] = useState<LiveProgram | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const [isBuffering, setIsBuffering] = useState(true);
  const [loadingProgress, setLoadingProgress] = useState(18);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(0.85);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [centerPulse, setCenterPulse] = useState<'play' | 'pause' | null>(null);

  const [menuOpen, setMenuOpen] = useState(false);
  const [menuCategory, setMenuCategory] = useState<string>('All');
  const [menuSearchOpen, setMenuSearchOpen] = useState(false);
  const [menuSearch, setMenuSearch] = useState('');
  const [expandedScheduleId, setExpandedScheduleId] = useState<string | null>(null);
  const [drawerFailedLogos, setDrawerFailedLogos] = useState<Set<string>>(new Set());

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [levels, setLevels] = useState<Array<{ index: number; label: string }>>([]);
  const [activeLevel, setActiveLevel] = useState<number>(-1);
  const [ccEnabled, setCcEnabled] = useState(false);
  const [hasSubtitles, setHasSubtitles] = useState(false);

  const [attempt, setAttempt] = useState(0);
  const [useProxy, setUseProxy] = useState(false);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [favorites, setFavorites] = useState<Set<string>>(() => readLiveFavorites(profileId));

  // Live clock ticker for EPG progress recalculation
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 10_000);
    return () => window.clearInterval(timer);
  }, []);

  // Sync if outer media changes
  useEffect(() => {
    setActiveChannelId(media.id);
    setChannelName(media.title || 'Live Channel');
    setChannelLogo(media.logo || media.poster || undefined);
    setLogoFailed(false);
    setAttempt(0);
    setUseProxy(false);
    setPlaybackError(null);
  }, [media.id, media.title, media.logo, media.poster]);

  // Smooth progress sweep while buffering
  useEffect(() => {
    if (!isBuffering) {
      setLoadingProgress(100);
      return;
    }
    setLoadingProgress(18);
    const interval = window.setInterval(() => {
      setLoadingProgress((prev) => (prev >= 90 ? 28 : prev + 7));
    }, 320);
    return () => window.clearInterval(interval);
  }, [isBuffering, activeChannelId, attempt, useProxy]);

  // Load channel list & EPG
  useEffect(() => {
    let cancelled = false;
    fetchLiveChannels({ audience, limit: 5000 })
      .then((res) => {
        if (cancelled) return;
        setChannels(res.channels);
        const matched = res.channels.find((c) => c.id === activeChannelId);
        if (matched) {
          setChannelName(matched.name);
          if (matched.logo) {
            setChannelLogo(matched.logo);
            setLogoFailed(false);
          }
          if (matched.currentProgram) setCurrentProgram(matched.currentProgram);
          if (matched.nextProgram) setNextProgram(matched.nextProgram);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [audience, activeChannelId]);

  useEffect(() => {
    let cancelled = false;
    const loadEpg = () => {
      fetchLiveEpg(activeChannelId)
        .then((epg) => {
          if (cancelled) return;
          setCurrentProgram(epg.current);
          setNextProgram(epg.next);
        })
        .catch(() => undefined);
    };
    loadEpg();
    const timer = window.setInterval(loadEpg, 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [activeChannelId]);

  // Persist live view in continue watching
  useEffect(() => {
    if (!profileId || !activeChannelId) return;
    try {
      const data = getProfileData(profileId);
      const slim = slimMedia({
        id: activeChannelId,
        provider: 'live',
        title: channelName,
        poster: channelLogo || '',
        backdrop: channelLogo || '',
        logo: channelLogo || '',
        type: 'movie',
      });
      const existing = (data.continueWatching || []).filter(
        (item) => !(item.provider === 'live' && item.id === activeChannelId)
      );
      const updated = [
        { ...slim, currentTime: 1, duration: 100, lastWatchedAt: Date.now() },
        ...existing,
      ].slice(0, 30);
      saveProfileData(profileId, { ...data, continueWatching: updated });
    } catch {
      /* ignore */
    }
  }, [profileId, activeChannelId, channelName, channelLogo]);

  // Attach hls.js
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !activeChannelId) return;

    let destroyed = false;
    setIsBuffering(true);
    setPlaybackError(null);
    setLevels([]);
    setActiveLevel(-1);

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    const playUrl = getLivePlayUrl(activeChannelId, {
      audience,
      attempt,
      refresh: attempt > 0,
      proxy: useProxy,
    });

    const triggerFallback = () => {
      if (destroyed) return;
      if (!useProxy) {
        setUseProxy(true);
      } else if (attempt < 2) {
        setUseProxy(false);
        setAttempt((a) => a + 1);
      } else {
        setIsBuffering(false);
        setPlaybackError('This live channel is currently unavailable or region-restricted.');
      }
    };

    if (Hls.isSupported()) {
      const hls = new Hls({
        ...HLS_LIVE_CONFIG,
        enableWorker: true,
        lowLatencyMode: true,
      });
      hlsRef.current = hls;

      hls.loadSource(playUrl);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, (_evt, data) => {
        if (destroyed) return;
        const mappedLevels = (data.levels || []).map((lvl, idx) => ({
          index: idx,
          label: lvl.height ? `${lvl.height}p` : `${Math.round((lvl.bitrate || 0) / 1000)} kbps`,
        }));
        setLevels(mappedLevels);
        setHasSubtitles((hls.subtitleTracks || []).length > 0);
        video.volume = volume;
        video.muted = isMuted;
        video
          .play()
          .then(() => {
            if (!destroyed) {
              setIsPlaying(true);
              setIsBuffering(false);
            }
          })
          .catch(() => {
            video.muted = true;
            setIsMuted(true);
            video.play().catch(() => undefined);
            setIsBuffering(false);
          });
      });

      hls.on(Hls.Events.ERROR, (_evt, data) => {
        if (destroyed) return;
        const statusCode = data?.response?.code;
        if (statusCode === 401 || statusCode === 403 || statusCode === 404 || statusCode === 502) {
          triggerFallback();
          return;
        }
        if (data.fatal) {
          if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
            hls.recoverMediaError();
          } else {
            triggerFallback();
          }
        }
      });

      return () => {
        destroyed = true;
        hls.destroy();
        hlsRef.current = null;
      };
    }

    if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = playUrl;
      const onLoaded = () => {
        setIsBuffering(false);
        video.play().catch(() => undefined);
      };
      const onErr = () => triggerFallback();
      video.addEventListener('loadedmetadata', onLoaded);
      video.addEventListener('error', onErr);
      return () => {
        destroyed = true;
        video.removeEventListener('loadedmetadata', onLoaded);
        video.removeEventListener('error', onErr);
      };
    }

    setIsBuffering(false);
    setPlaybackError('HLS playback is not supported in this browser.');
    return () => {
      destroyed = true;
    };
  }, [activeChannelId, audience, attempt, useProxy]);

  // Video event listeners
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const onPlay = () => {
      setIsPlaying(true);
      setIsBuffering(false);
    };
    const onPause = () => setIsPlaying(false);
    const onWaiting = () => setIsBuffering(true);
    const onPlaying = () => setIsBuffering(false);

    video.addEventListener('play', onPlay);
    video.addEventListener('pause', onPause);
    video.addEventListener('waiting', onWaiting);
    video.addEventListener('playing', onPlaying);
    return () => {
      video.removeEventListener('play', onPlay);
      video.removeEventListener('pause', onPause);
      video.removeEventListener('waiting', onWaiting);
      video.removeEventListener('playing', onPlaying);
    };
  }, []);

  // Fullscreen listener
  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  // Controls Auto-Hide timer: hides after 3.5s while playing, stays shown when paused
  const scheduleHideControls = useCallback(() => {
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    if (!isPlaying || menuOpen || settingsOpen || isBuffering || Boolean(playbackError)) {
      return;
    }
    hideTimerRef.current = window.setTimeout(() => {
      setControlsVisible(false);
    }, 3500);
  }, [isPlaying, menuOpen, settingsOpen, isBuffering, playbackError]);

  const bumpControls = useCallback(() => {
    setControlsVisible(true);
    scheduleHideControls();
  }, [scheduleHideControls]);

  useEffect(() => {
    if (!isPlaying) {
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
      setControlsVisible(true);
    } else {
      scheduleHideControls();
    }
    return () => {
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    };
  }, [isPlaying, scheduleHideControls]);

  const triggerCenterPulse = (kind: 'play' | 'pause') => {
    setCenterPulse(kind);
    if (pulseTimerRef.current) window.clearTimeout(pulseTimerRef.current);
    pulseTimerRef.current = window.setTimeout(() => setCenterPulse(null), 650);
  };

  const togglePlayPause = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      v.play().catch(() => undefined);
      triggerCenterPulse('play');
    } else {
      v.pause();
      triggerCenterPulse('pause');
    }
    bumpControls();
  };

  const handleVideoSurfaceClick = () => {
    if (settingsOpen) {
      setSettingsOpen(false);
      bumpControls();
      return;
    }
    if (menuOpen) {
      setMenuOpen(false);
      bumpControls();
      return;
    }
    togglePlayPause();
  };

  const toggleMute = () => {
    const v = videoRef.current;
    if (!v) return;
    const nextMuted = !isMuted;
    v.muted = nextMuted;
    setIsMuted(nextMuted);
    bumpControls();
  };

  const handleVolumeChange = (next: number) => {
    const v = videoRef.current;
    setVolume(next);
    if (v) {
      v.volume = next;
      const muted = next === 0;
      v.muted = muted;
      setIsMuted(muted);
    }
    bumpControls();
  };

  const seekRelative = (seconds: number) => {
    const v = videoRef.current;
    if (!v || !Number.isFinite(v.currentTime)) return;
    try {
      v.currentTime = Math.max(0, v.currentTime + seconds);
    } catch {
      /* ignore */
    }
    bumpControls();
  };

  const jumpToLive = () => {
    const v = videoRef.current;
    const hls = hlsRef.current;
    if (hls && typeof hls.liveSyncPosition === 'number' && v) {
      v.currentTime = hls.liveSyncPosition;
    } else if (v && v.seekable && v.seekable.length > 0) {
      v.currentTime = v.seekable.end(v.seekable.length - 1);
    }
    bumpControls();
  };

  const toggleFullscreen = async () => {
    const el = containerRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (el.requestFullscreen) {
        await el.requestFullscreen();
      }
    } catch {
      /* ignore */
    }
    bumpControls();
  };

  const togglePiP = async () => {
    const v = videoRef.current as (HTMLVideoElement & {
      requestPictureInPicture?: () => Promise<void>;
    }) | null;
    if (!v) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else if (v.requestPictureInPicture) {
        await v.requestPictureInPicture();
      }
    } catch {
      /* ignore */
    }
    bumpControls();
  };

  const toggleCast = async () => {
    const v = videoRef.current as (HTMLVideoElement & {
      remote?: { prompt?: () => Promise<void> };
    }) | null;
    try {
      await v?.remote?.prompt?.();
    } catch {
      /* ignore */
    }
    bumpControls();
  };

  const toggleSubtitles = () => {
    const hls = hlsRef.current;
    if (!hls) return;
    const next = !ccEnabled;
    hls.subtitleTrack = next ? 0 : -1;
    setCcEnabled(next);
    bumpControls();
  };

  const selectQualityLevel = (index: number) => {
    const hls = hlsRef.current;
    if (hls) {
      hls.currentLevel = index;
      setActiveLevel(index);
    }
    setSettingsOpen(false);
    bumpControls();
  };

  const selectChannelFromMenu = (ch: LiveChannel) => {
    setMenuOpen(false);
    setActiveChannelId(ch.id);
    setChannelName(ch.name);
    setChannelLogo(ch.logo);
    setLogoFailed(false);
    setCurrentProgram(ch.currentProgram || null);
    setNextProgram(ch.nextProgram || null);
    setAttempt(0);
    setUseProxy(false);
    setPlaybackError(null);
    onSwitchChannel?.(ch);
  };

  const toggleFavorite = (id: string) => {
    const next = new Set(favorites);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setFavorites(next);
    writeLiveFavorites(profileId, next);
  };

  const drawerCategories = useMemo(() => {
    if (audience === 'kids') {
      return ['All', 'Kids'] as const;
    }
    return DRAWER_CATEGORIES;
  }, [audience]);

  const filteredMenuChannels = useMemo(() => {
    let list = channels;
    if (menuCategory !== 'All') {
      list = list.filter((c) => c.category.toLowerCase() === menuCategory.toLowerCase());
    }
    const q = menuSearch.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.category.toLowerCase().includes(q) ||
          (c.currentProgram?.title?.toLowerCase().includes(q) ?? false)
      );
    }
    // Keep currently watching channel pinned at top when viewing All without search
    if (!q && menuCategory === 'All') {
      const idx = list.findIndex((c) => c.id === activeChannelId);
      if (idx > 0) {
        const copy = [...list];
        const [active] = copy.splice(idx, 1);
        return [active, ...copy];
      }
    }
    return list;
  }, [channels, menuCategory, menuSearch, activeChannelId]);

  // Dynamic EPG progress calculation based on start & end time
  const dynamicProgress = useMemo(() => {
    if (!currentProgram || !currentProgram.start || !currentProgram.end) return 42;
    const total = currentProgram.end - currentProgram.start;
    if (total <= 0) return 42;
    const elapsed = nowMs - currentProgram.start;
    const pct = Math.min(100, Math.max(0, Math.round((elapsed / total) * 100)));
    return pct;
  }, [currentProgram, nowMs]);

  const dynamicMinutesLeft = useMemo(() => {
    if (!currentProgram || !currentProgram.end) return currentProgram?.minutesLeft;
    const left = Math.max(1, Math.ceil((currentProgram.end - nowMs) / 60_000));
    return left;
  }, [currentProgram, nowMs]);

  return (
    <div
      ref={containerRef}
      onMouseMove={bumpControls}
      onClick={handleVideoSurfaceClick}
      onContextMenu={(e) => e.preventDefault()}
      onDragStart={(e) => e.preventDefault()}
      className="fixed inset-0 z-[100] bg-black text-white select-none overflow-hidden font-['Plus_Jakarta_Sans',sans-serif]"
      style={{
        WebkitTouchCallout: 'none',
        WebkitUserSelect: 'none',
        userSelect: 'none',
      }}
    >
      {/* Active Video Surface with anti-download protection */}
      <video
        ref={videoRef}
        playsInline
        disablePictureInPicture={false}
        controlsList="nodownload nofullscreen noremoteplayback"
        onContextMenu={(e) => e.preventDefault()}
        className="w-full h-full object-contain bg-black pointer-events-auto cursor-pointer"
        onClick={(e) => {
          e.stopPropagation();
          handleVideoSurfaceClick();
        }}
      />

      {/* Transient Center Play/Pause Feedback */}
      {centerPulse && !isBuffering && !playbackError && (
        <div className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none">
          <div className="w-16 h-16 rounded-full bg-black/60 backdrop-blur-md border border-white/15 flex items-center justify-center animate-ping-once">
            {centerPulse === 'pause' ? (
              <Pause className="w-7 h-7 text-white fill-white" />
            ) : (
              <Play className="w-7 h-7 text-white fill-white ml-0.5" />
            )}
          </div>
        </div>
      )}

      {/* Buffering / Loading Splash */}
      {(isBuffering || playbackError) && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-[radial-gradient(ellipse_at_center,rgba(255,255,255,0.12)_0%,rgba(14,14,18,0.96)_62%,#000000_100%)] px-6 pointer-events-none">
          {channelLogo && !logoFailed ? (
            <img
              src={channelLogo}
              alt={channelName}
              referrerPolicy="no-referrer"
              onError={() => setLogoFailed(true)}
              className="max-h-24 sm:max-h-28 max-w-[260px] object-contain drop-shadow-[0_6px_28px_rgba(0,0,0,0.85)]"
            />
          ) : (
            <div className="flex flex-col items-center gap-2 text-center">
              <Radio className="w-10 h-10 text-white/80" />
              <div className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
                {channelName}
              </div>
            </div>
          )}

          {playbackError ? (
            <div className="mt-6 flex flex-col items-center gap-3 text-center max-w-sm pointer-events-auto">
              <div className="flex items-center gap-2 text-sm text-red-400">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{playbackError}</span>
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setPlaybackError(null);
                    setUseProxy(false);
                    setAttempt((a) => (a + 1) % 3);
                  }}
                  className="px-4 py-2 rounded-full bg-white text-black text-xs font-semibold hover:bg-white/90 transition cursor-pointer"
                >
                  Retry Stream
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setMenuOpen(true);
                  }}
                  className="px-4 py-2 rounded-full bg-white/10 border border-white/15 text-white text-xs font-semibold hover:bg-white/20 transition cursor-pointer"
                >
                  Switch Channel
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-7 w-44 sm:w-52 h-[3px] rounded-full bg-white/15 overflow-hidden">
              <div
                className="h-full bg-white rounded-full transition-all duration-300"
                style={{ width: `${loadingProgress}%` }}
              />
            </div>
          )}
        </div>
      )}

      {/* Top Gradient & Header Bar */}
      <div
        className={`absolute top-0 inset-x-0 z-50 flex items-center justify-between px-5 sm:px-7 py-4 bg-gradient-to-b from-black/80 via-black/35 to-transparent transition-opacity duration-300 ${
          controlsVisible || isBuffering || menuOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onBack();
            }}
            aria-label="Back to Live TV"
            className="w-9 h-9 rounded-full flex items-center justify-center text-white/85 hover:text-white hover:bg-white/10 transition cursor-pointer shrink-0"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <div className="text-sm sm:text-base font-bold text-white truncate">{channelName}</div>
            {currentProgram && !menuOpen && (
              <div className="text-[11px] text-white/60 truncate">
                {currentProgram.title}
                {dynamicMinutesLeft ? ` · ${dynamicMinutesLeft}m left` : ''}
              </div>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setMenuOpen((v) => !v);
            bumpControls();
          }}
          className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium text-white/85 hover:text-white hover:bg-white/10 transition cursor-pointer"
        >
          {menuOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          <span>Menu</span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            toggleFavorite(activeChannelId);
          }}
          aria-label="Toggle favorite channel"
          className="w-9 h-9 rounded-full flex items-center justify-center text-white/75 hover:text-amber-400 hover:bg-white/10 transition cursor-pointer shrink-0"
        >
          <Star
            className={`w-4 h-4 ${favorites.has(activeChannelId) ? 'fill-amber-400 text-amber-400' : ''}`}
          />
        </button>
      </div>

      {/* Left-Side Translucent Menu Drawer (matches Screenshot_20261204_153011_Chrome) */}
      {menuOpen && (
        <>
          {/* Click-outside scrim over the right half of video */}
          <div
            className="absolute inset-0 z-30 bg-black/25 pointer-events-auto"
            onClick={(e) => {
              e.stopPropagation();
              setMenuOpen(false);
            }}
          />

          <aside
            onClick={(e) => e.stopPropagation()}
            className="absolute inset-y-0 left-0 z-40 w-[min(94vw,470px)] bg-gradient-to-r from-black/95 via-black/82 to-black/20 backdrop-blur-md pt-16 pb-6 pl-5 pr-5 sm:pl-7 sm:pr-7 flex flex-col pointer-events-auto"
          >
            {/* Top Category Pills Row + Search Toggle + Circular X Close */}
            <div className="flex items-center gap-2">
              <div className="flex-1 flex items-center gap-1.5 overflow-x-auto no-scrollbar py-1">
                {drawerCategories.map((cat) => {
                  const active = menuCategory === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setMenuCategory(cat)}
                      className={`px-3.5 py-1.5 rounded-full text-xs sm:text-[13px] whitespace-nowrap transition cursor-pointer shrink-0 ${
                        active
                          ? 'bg-white/25 text-white font-semibold'
                          : 'text-white/75 hover:text-white hover:bg-white/10 font-medium'
                      }`}
                    >
                      {cat}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => setMenuSearchOpen((v) => !v)}
                aria-label="Search channels"
                className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition cursor-pointer ${
                  menuSearchOpen
                    ? 'bg-white text-black'
                    : 'bg-white/15 text-white/85 hover:bg-white/25'
                }`}
              >
                <Search className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                aria-label="Close menu"
                className="w-9 h-9 rounded-full bg-white/20 hover:bg-white/30 text-white flex items-center justify-center shrink-0 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Optional Expandable Inline Search */}
            {menuSearchOpen && (
              <div className="mt-3 flex items-center gap-2.5 bg-white/10 border border-white/15 rounded-xl px-3 py-2">
                <Search className="w-4 h-4 text-white/55 shrink-0" />
                <input
                  type="text"
                  autoFocus
                  value={menuSearch}
                  onChange={(e) => setMenuSearch(e.target.value)}
                  placeholder="Filter channels or shows..."
                  className="w-full bg-transparent text-sm text-white placeholder-white/45 focus:outline-none"
                />
                {menuSearch && (
                  <button
                    type="button"
                    onClick={() => setMenuSearch('')}
                    className="text-white/50 hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}

            {/* Vertical Channel Guide List */}
            <div className="mt-5 flex-1 overflow-y-auto space-y-5 pr-1">
              {filteredMenuChannels.length === 0 ? (
                <div className="py-12 text-center text-sm text-white/55">
                  No channels match your filter.
                </div>
              ) : (
                filteredMenuChannels.slice(0, 120).map((ch) => {
                  const isActive = ch.id === activeChannelId;
                  const prog = isActive && currentProgram ? currentProgram : ch.currentProgram;
                  const next = isActive && nextProgram ? nextProgram : ch.nextProgram;
                  const minsLeft =
                    isActive && dynamicMinutesLeft !== undefined
                      ? dynamicMinutesLeft
                      : prog?.minutesLeft;
                  const hasLogo = Boolean(ch.logo) && !drawerFailedLogos.has(ch.id);
                  const scheduleOpen = expandedScheduleId === ch.id;

                  return (
                    <div
                      key={ch.id}
                      onClick={() => selectChannelFromMenu(ch)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') selectChannelFromMenu(ch);
                      }}
                      className="flex items-start gap-4 text-left group cursor-pointer rounded-xl p-2 -mx-2 hover:bg-white/[0.06] transition"
                    >
                      {/* Channel Logo */}
                      <div className="w-16 h-12 shrink-0 flex items-center justify-center rounded-lg overflow-hidden mt-0.5">
                        {hasLogo ? (
                          <img
                            src={ch.logo}
                            alt={ch.name}
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setDrawerFailedLogos((prev) => {
                                const copy = new Set(prev);
                                copy.add(ch.id);
                                return copy;
                              })
                            }
                            className="max-w-full max-h-full object-contain drop-shadow"
                          />
                        ) : (
                          <span className="text-xs font-extrabold tracking-wider text-white/80 uppercase">
                            {formatScheduleAbbr(ch.name)}
                          </span>
                        )}
                      </div>

                      {/* Program & Schedule Metadata */}
                      <div className="min-w-0 flex-1">
                        {isActive && (
                          <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#e50914] text-white text-[10px] font-extrabold tracking-[0.12em] uppercase mb-1.5">
                            <span className="w-1.5 h-1.5 rounded-full bg-white/90" />
                            <span>WATCHING</span>
                          </div>
                        )}

                        <div className="text-[15px] sm:text-base font-bold text-white leading-snug line-clamp-2 group-hover:text-white">
                          {prog?.title || ch.name}
                        </div>

                        <div className="text-xs text-white/70 mt-0.5 truncate">{ch.name}</div>

                        {prog?.description && (
                          <div className="text-xs text-white/50 truncate mt-1">
                            {prog.description}
                          </div>
                        )}

                        <div className="flex items-center gap-3.5 mt-2 text-xs">
                          <span className="text-white/55 tabular-nums">
                            {typeof minsLeft === 'number' ? `${minsLeft}m Left` : 'Live'}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setExpandedScheduleId((prev) => (prev === ch.id ? null : ch.id));
                            }}
                            className="inline-flex items-center gap-0.5 text-[11px] font-bold tracking-wider uppercase text-white/90 hover:text-white cursor-pointer"
                          >
                            <span>{formatScheduleAbbr(ch.name)} SCHEDULE</span>
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {scheduleOpen && (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="mt-2 rounded-lg bg-white/[0.07] border border-white/10 px-3 py-2 text-xs text-white/75"
                          >
                            <div className="text-[10px] font-bold uppercase tracking-wider text-white/45">
                              Up Next
                            </div>
                            <div className="font-semibold text-white mt-0.5 truncate">
                              {next?.title || 'Continuous live programming'}
                            </div>
                            {next?.description && (
                              <div className="text-[11px] text-white/55 truncate mt-0.5">
                                {next.description}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </aside>
        </>
      )}

      {/* Bottom Controls Overlay */}
      <div
        onClick={(e) => {
          e.stopPropagation();
          bumpControls();
        }}
        className={`absolute bottom-0 inset-x-0 z-30 px-5 sm:px-7 pb-5 pt-10 bg-gradient-to-t from-black/90 via-black/45 to-transparent transition-opacity duration-300 ${
          controlsVisible || isBuffering || settingsOpen || !isPlaying
            ? 'opacity-100'
            : 'opacity-0 pointer-events-none'
        }`}
      >
        {/* Dynamic Live Progress Bar */}
        <div className="w-full h-[2px] bg-white/25 rounded-full overflow-hidden mb-4">
          <div
            className="h-full bg-white rounded-full transition-all duration-500"
            style={{ width: `${dynamicProgress}%` }}
          />
        </div>

        <div className="flex items-center justify-between gap-4">
          {/* Left: Volume */}
          <div className="flex items-center gap-2.5 min-w-[120px] sm:min-w-[160px]">
            <button
              type="button"
              onClick={toggleMute}
              aria-label={isMuted ? 'Unmute' : 'Mute'}
              className="p-1.5 text-white/85 hover:text-white transition cursor-pointer"
            >
              {isMuted || volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={isMuted ? 0 : volume}
              onChange={(e) => handleVolumeChange(Number(e.target.value))}
              aria-label="Volume"
              className="w-20 sm:w-24 accent-white h-1 bg-white/30 rounded-lg cursor-pointer"
            />
          </div>

          {/* Center: Transport */}
          <div className="flex items-center gap-5 sm:gap-7">
            <button
              type="button"
              onClick={() => seekRelative(-10)}
              aria-label="Back 10 seconds"
              className="p-1.5 text-white/80 hover:text-white transition cursor-pointer"
            >
              <RotateCcw className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
            </button>
            <button
              type="button"
              onClick={togglePlayPause}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className="p-2 rounded-full text-white hover:bg-white/10 transition cursor-pointer"
            >
              {isPlaying ? (
                <Pause className="w-5 h-5 fill-white" />
              ) : (
                <Play className="w-5 h-5 fill-white" />
              )}
            </button>
            <button
              type="button"
              onClick={jumpToLive}
              title="Jump to Live Edge"
              aria-label="Jump to Live Edge"
              className="p-1.5 text-white/80 hover:text-white transition cursor-pointer"
            >
              <RotateCw className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
            </button>
          </div>

          {/* Right: CC / Quality / PiP / Cast / Fullscreen */}
          <div className="relative flex items-center justify-end gap-2 sm:gap-3.5 min-w-[120px] sm:min-w-[160px]">
            {hasSubtitles && (
              <button
                type="button"
                onClick={toggleSubtitles}
                aria-label="Closed Captions"
                className={`p-1.5 rounded transition cursor-pointer ${
                  ccEnabled ? 'text-white bg-white/15' : 'text-white/75 hover:text-white'
                }`}
              >
                <Captions className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={() => setSettingsOpen((v) => !v)}
              aria-label="Stream quality settings"
              className={`p-1.5 rounded transition cursor-pointer ${
                settingsOpen ? 'text-white bg-white/15' : 'text-white/80 hover:text-white'
              }`}
            >
              <Settings className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={togglePiP}
              aria-label="Picture in Picture"
              className="hidden sm:inline-flex p-1.5 text-white/80 hover:text-white transition cursor-pointer"
            >
              <PictureInPicture2 className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={toggleCast}
              aria-label="Cast"
              className="hidden sm:inline-flex p-1.5 text-white/80 hover:text-white transition cursor-pointer"
            >
              <Cast className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
              className="p-1.5 text-white/80 hover:text-white transition cursor-pointer"
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>

            {settingsOpen && (
              <div className="absolute bottom-11 right-0 w-44 rounded-xl bg-[#111115]/95 backdrop-blur-xl border border-white/15 shadow-2xl p-1.5 text-xs">
                <div className="px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-white/45">
                  Quality
                </div>
                <button
                  type="button"
                  onClick={() => selectQualityLevel(-1)}
                  className={`w-full text-left px-2.5 py-1.5 rounded-lg transition cursor-pointer ${
                    activeLevel === -1 ? 'bg-white text-black font-semibold' : 'text-white/85 hover:bg-white/10'
                  }`}
                >
                  Auto (ABR)
                </button>
                {levels.map((lvl) => (
                  <button
                    key={lvl.index}
                    type="button"
                    onClick={() => selectQualityLevel(lvl.index)}
                    className={`w-full text-left px-2.5 py-1.5 rounded-lg transition cursor-pointer ${
                      activeLevel === lvl.index
                        ? 'bg-white text-black font-semibold'
                        : 'text-white/85 hover:bg-white/10'
                    }`}
                  >
                    {lvl.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
