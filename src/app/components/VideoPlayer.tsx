import React, { useEffect, useRef, useState, useMemo, useCallback } from 'react';
import Hls from 'hls.js';
import { 
  ArrowLeft, 
  Tv, 
  AlertCircle, 
  Play, 
  Info, 
  Users, 
  Server, 
  SkipForward, 
  SkipBack,
  Clock,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  Check,
  X,
  RotateCcw,
  WifiOff
} from 'lucide-react';
import type { StreamInfo, MediaItem, Episode, MediaDetails } from '../types.js';
import { fetchDetails, fetchStreams } from '../lib/api.js';
import { saveWatchProgress } from '../../utils/storage.js';
import { episodeKeyFor, resumeKeyFor } from '../lib/playbackKeys.js';
import { buildBingeapiFallback } from '../lib/embedFallback.js';
import { isAnimeMedia } from '../../shared/anime.js';
import { getProfileData, saveProfileData, slimMedia, type ProfileData } from '../lib/profiles.js';
import { enqueueSync } from '../lib/syncEngine.js';
import { LoaderOne } from '../../components/ui/loader.js';
import { ScopedPlayer } from './ScopedPlayer.js';
import {
  exitFullscreenAndUnlock,
  getFullscreenElement,
  isFullscreenSupported,
  isPhoneDevice,
  isPortraitViewport,
  lockLandscapeOrientation,
  requestElementFullscreen,
  unlockOrientation,
} from '../lib/fullscreenOrientation.js';

// Extended MediaItem for continue watching with progress info
interface ContinueWatchingItem extends MediaItem {
  currentTime: number;
  duration: number;
  episodeId?: string;
  seasonNumber?: number;
  episodeNumber?: number;
  lastWatchedAt: number;
}

interface VideoPlayerProps {
  media: MediaItem;
  streams: StreamInfo[];
  isLoadingStreams?: boolean;
  initialEpisode?: Episode | null;
  onBack: () => void;
  profileId: string | null;
}

export const VideoPlayer: React.FC<VideoPlayerProps> = ({
  media,
  streams,
  isLoadingStreams = false,
  initialEpisode,
  onBack,
  profileId,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const playerBoxRef = useRef<HTMLDivElement | null>(null);
  const autoFsAttemptedRef = useRef(false);
  const hlsRef = useRef<Hls | null>(null);
  const episodeScrollRef = useRef<HTMLDivElement | null>(null);
  const loadedRef = useRef(false);
  const mediaErrRef = useRef(0);
  const netErrRef = useRef(0);
  const reqSeqRef = useRef(0);
  const lastSaveRef = useRef(0);
  const watchedMarkedRef = useRef(false);
  const lastIframeSaveRef = useRef(0);
  const iframeDurationRef = useRef(0);
  const iframeReadyAtRef = useRef(0);
  const iframeElapsedRef = useRef(0);
  const iframeTickRef = useRef(0);
  const iframeLastEventRef = useRef(0);
  const [needsGesture, setNeedsGesture] = useState(false);

  const [isPhone] = useState<boolean>(() => isPhoneDevice());
  const [isPortrait, setIsPortrait] = useState<boolean>(() => isPortraitViewport());
  const [isNativeFullscreen, setIsNativeFullscreen] = useState<boolean>(() => Boolean(getFullscreenElement()));
  const [isCssFullscreen, setIsCssFullscreen] = useState<boolean>(false);
  const [orientationLocked, setOrientationLocked] = useState<boolean>(false);

  const enterFullscreenLandscape = useCallback(async () => {
    const el = playerBoxRef.current;
    if (!el) return;

    let enteredNative = Boolean(getFullscreenElement());
    if (!enteredNative && isFullscreenSupported()) {
      enteredNative = await requestElementFullscreen(el);
    }

    if (enteredNative) {
      setIsNativeFullscreen(true);
      if (isPhone) {
        const locked = await lockLandscapeOrientation();
        setOrientationLocked(locked);
        if (!locked && isPortraitViewport()) {
          setIsCssFullscreen(true);
        }
      }
      return;
    }

    if (isPhone) {
      setIsCssFullscreen(true);
    }
  }, [isPhone]);

  const exitPlayerFullscreen = useCallback(async () => {
    setIsCssFullscreen(false);
    setOrientationLocked(false);
    setIsNativeFullscreen(false);
    await exitFullscreenAndUnlock();
  }, []);

  // Enter fullscreen (and landscape on phones) immediately when playback opens
  useEffect(() => {
    if (autoFsAttemptedRef.current) return;
    autoFsAttemptedRef.current = true;
    void enterFullscreenLandscape();
  }, [enterFullscreenLandscape]);

  // Keep native fullscreen + phone landscape orientation in sync
  useEffect(() => {
    const handleFullscreenChange = () => {
      const fsEl = getFullscreenElement();
      const active = Boolean(fsEl);
      setIsNativeFullscreen(active);
      if (active) {
        if (isPhone) {
          void lockLandscapeOrientation().then((locked) => {
            setOrientationLocked(locked);
            if (!locked && isPortraitViewport() && fsEl === playerBoxRef.current) {
              setIsCssFullscreen(true);
            }
          });
        }
      } else {
        setOrientationLocked(false);
        setIsCssFullscreen(false);
        unlockOrientation();
      }
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
      void exitFullscreenAndUnlock();
    };
  }, [isPhone]);

  // Track viewport orientation so CSS landscape rotation turns off if the user physically rotates
  useEffect(() => {
    const updateOrientation = () => {
      setIsPortrait(isPortraitViewport());
    };
    window.addEventListener('resize', updateOrientation);
    window.addEventListener('orientationchange', updateOrientation);
    const orientation = typeof screen !== 'undefined' ? screen.orientation : undefined;
    orientation?.addEventListener?.('change', updateOrientation);
    return () => {
      window.removeEventListener('resize', updateOrientation);
      window.removeEventListener('orientationchange', updateOrientation);
      orientation?.removeEventListener?.('change', updateOrientation);
    };
  }, []);

  // Prevent background page scrolling while in CSS landscape fullscreen fallback
  useEffect(() => {
    if (isCssFullscreen && !isNativeFullscreen) {
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = '';
      };
    }
    return undefined;
  }, [isCssFullscreen, isNativeFullscreen]);

  const isSelfNativeFs = isNativeFullscreen && getFullscreenElement() === playerBoxRef.current;
  const shouldRotateLandscape = isPhone && isPortrait && !orientationLocked && (isCssFullscreen || isSelfNativeFs);
  const isFullscreenActive = isNativeFullscreen || isCssFullscreen;

  const clampSeasonEp = (v: number | undefined | null, fallback: number, max = 10000) => {
    const n = v ?? fallback;
    if (!Number.isFinite(n)) return fallback;
    const i = Math.floor(n);
    if (i < 0 || i > max) return fallback;
    return i;
  };

  // Active Stream State
  const [currentStreams, setCurrentStreams] = useState<StreamInfo[]>(streams);
  const [selectedStreamIndex, setSelectedStreamIndex] = useState(0);
  const [isUseProxy, setIsUseProxy] = useState(false);
  const [isLoadingStream, setIsLoadingStream] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [triedStreamIndices, setTriedStreamIndices] = useState<Set<number>>(new Set());
  const [isAutoSwitching, setIsAutoSwitching] = useState(false);

  const activeStream = currentStreams[selectedStreamIndex] || currentStreams[0];

  // TV Series & Episode Navigation State
  const [episodes, setEpisodes] = useState<Episode[]>([]);
  const [activeSeason, setActiveSeason] = useState<number>(() =>
    clampSeasonEp(initialEpisode?.seasonNumber, 1, 200) === 0 ? 1 : clampSeasonEp(initialEpisode?.seasonNumber, 1, 200)
  );
  const [activeEpisode, setActiveEpisode] = useState<Episode | null>(initialEpisode || null);
  const [seasonsCount, setSeasonsCount] = useState<number>(media.seasonsCount || 1);
  const [mediaDetails, setMediaDetails] = useState<MediaDetails | null>(null);
  const [isLoadingEpisodes, setIsLoadingEpisodes] = useState(false);

  const isSeries = media.type === 'series';

  // Completion is per title/episode — switching episodes must allow the next
  // one to be marked finished (and removed from Continue Watching) as well.
  useEffect(() => {
    watchedMarkedRef.current = false;
  }, [media.id, activeEpisode?.id]);

  // Update stream list when prop changes
  useEffect(() => {
    setCurrentStreams(streams);
    setSelectedStreamIndex(0);
    setTriedStreamIndices(new Set());
    setIsAutoSwitching(false);
    if (!isLoadingStreams && streams.length === 0) {
      setErrorMsg('No direct streaming sources were found for this title. Try retrying or choosing another title.');
    } else {
      setErrorMsg(null);
    }
  }, [streams, isLoadingStreams]);

  // Auto-switch to next available stream on error
  const tryNextStream = useCallback(() => {
    const availableIndices = currentStreams
      .map((_, idx) => idx)
      .filter(idx => idx !== selectedStreamIndex && !triedStreamIndices.has(idx));
    
    if (availableIndices.length > 0) {
      const nextIndex = availableIndices[0];
      setTriedStreamIndices(prev => new Set(prev).add(selectedStreamIndex));
      setSelectedStreamIndex(nextIndex);
      setIsAutoSwitching(true);
      setIsLoadingStream(true);
      setErrorMsg(null);
    } else {
      setErrorMsg('All streaming mirrors are currently unavailable. Please try again later.');
      setIsAutoSwitching(false);
      setIsLoadingStream(false);
    }
  }, [currentStreams, selectedStreamIndex, triedStreamIndices]);

  // Reset tried streams when episode changes
  useEffect(() => {
    setTriedStreamIndices(new Set());
    setIsAutoSwitching(false);
  }, [activeEpisode, media.id]);

  const isIframe = useMemo(() => {
    if (!activeStream) return false;
    // Check explicit type/format fields first — authoritative when present.
    if (activeStream.type === 'iframe' || activeStream.format === 'iframe') return true;
    if (
      activeStream.type === 'hls' || activeStream.type === 'mp4' || activeStream.type === 'dash' ||
      activeStream.format === 'hls' || activeStream.format === 'mp4' || activeStream.format === 'm3u8'
    ) {
      return false;
    }
    // Fall back to extension regex for direct files, then embed markers.
    const url = activeStream.url || '';
    if (/\.(m3u8|mp4|mpd)(\?|#|$)/i.test(url)) return false;
    return url.includes('/embed/');
  }, [activeStream]);

  // Compute active stream URL (direct or proxied)
  const activeUrl = useMemo(() => {
    if (!activeStream?.url) return '';
    const url = activeStream.url;
    if (isIframe) return url;

    if (isUseProxy || (activeStream.headers && Object.keys(activeStream.headers).length > 0)) {
      const referer = activeStream.headers?.Referer || activeStream.headers?.referer || '';
      const origin = activeStream.headers?.Origin || activeStream.headers?.origin || '';
      const ua = activeStream.headers?.['User-Agent'] || activeStream.headers?.['user-agent'] || '';
      const params = new URLSearchParams({ url });
      if (referer) params.set('referer', referer);
      if (origin) params.set('origin', origin);
      if (ua) params.set('user-agent', ua);
      return `/api/proxy?${params.toString()}`;
    }
    return url;
  }, [activeStream, isUseProxy, isIframe]);

  // Stable resume key per provider/media/episode (not per URL, which churns).
  const episodeNumber = clampSeasonEp(activeEpisode?.episodeNumber ?? activeEpisode?.number, 0);
  const resumeKey = useMemo(
    () => resumeKeyFor(media.provider, media.id, episodeNumber),
    [media.provider, media.id, episodeNumber]
  );
  const epSeason = clampSeasonEp(activeEpisode?.seasonNumber ?? activeSeason, 1);
  const epNum = clampSeasonEp(activeEpisode?.episodeNumber ?? activeEpisode?.number, 0);
  const lastCwPostRef = useRef(0);

  /**
   * Durable progress/detail write. Progress is high-frequency, so each
   * title/episode has one deduped outbox entry holding the latest values; it is
   * replayed automatically if the request fails or the tab closes.
   */
  const postProgress = (path: string, body: Record<string, unknown>) => {
    const subject = String(body.mediaId ?? body.episodeKey ?? '');
    enqueueSync({
      path,
      body,
      key: `progress:${path}:${String(body.profileId ?? '')}:${subject}`,
      priority: 10,
      label: 'Playback progress',
    });
  };

  /** Mark the title/episode as watched once playback reaches completion. */
  const markWatchedIfNeeded = (progress: number) => {
    if (!profileId || watchedMarkedRef.current || progress < 0.9) return;
    watchedMarkedRef.current = true;
    void (async () => {
      try {
        postProgress('/api/details/watched-title', { profileId, mediaId: media.id, watched: true });
        if (activeEpisode?.id) {
          postProgress('/api/details/watched-episode', { profileId, episodeKey: activeEpisode.id, watched: true });
        }
      } catch { /* best effort */ }
    })();

    // Completed items must not reappear in the Continue Watching row.
    try {
      const profileData = getProfileData(profileId);
      const remaining = (profileData.continueWatching || []).filter(
        (item) => item.id !== media.id || Boolean(activeEpisode?.id && (item as ContinueWatchingItem).episodeId !== activeEpisode?.id)
      );
      saveProfileData(profileId, { ...profileData, continueWatching: remaining });
    } catch { /* ignore */ }
    // Remove the row from the DB too, not just localStorage/full-state sync.
    postProgress('/api/continue-watching', {
      profileId, mediaId: media.id, episodeId: activeEpisode?.id ?? '', watched: true,
    });
    try { localStorage.removeItem(resumeKey); } catch { /* ignore */ }
  };

  /** Run time in minutes from whichever source has it (movie runtime or episode duration). */
  const runtimeMinutes = () => {
    const read = (value: unknown): number => {
      if (typeof value === 'number' && Number.isFinite(value) && value > 0) return value;
      if (typeof value === 'string') {
        const hours = value.match(/(\d+)\s*h/i);
        const minutes = value.match(/(\d+)\s*m/i);
        const total = (hours ? parseInt(hours[1], 10) * 60 : 0) + (minutes ? parseInt(minutes[1], 10) : 0);
        if (total > 0) return total;
      }
      return 0;
    };
    return Math.max(
      read(mediaDetails?.runtime),
      read((media as any).runtime),
      read(activeEpisode?.duration)
    );
  };

  /** Stored progress for this exact title/episode, used to resume iframe estimates. */
  const getSavedContinueTime = () => {
    if (!profileId) return 0;
    try {
      const cw = (getProfileData(profileId).continueWatching || []) as ContinueWatchingItem[];
      const saved = cw.find(
        (item) => item.id === media.id && (!activeEpisode?.id || item.episodeId === activeEpisode.id)
      );
      const value = Number(saved?.currentTime ?? 0);
      return Number.isFinite(value) && value > 0 ? value : 0;
    } catch {
      return 0;
    }
  };

  /** Single writer for the Home screen's Continue Watching row. */
  const persistContinueWatching = (currentTime: number, duration: number, immediate = false) => {
    if (!profileId) return;
    try {
      const profileData: ProfileData = getProfileData(profileId);
      const continueWatching = (profileData.continueWatching || []) as ContinueWatchingItem[];
      const episodeId = activeEpisode?.id;
      const roundedTime = Math.max(0, Math.round(currentTime));
      const roundedDuration = Math.max(0, Math.round(duration));
      const baseMedia = slimMedia(media);
      const cwItem: ContinueWatchingItem = {
        ...baseMedia,
        currentTime: roundedTime,
        duration: roundedDuration,
        episodeId,
        seasonNumber: epSeason === 0 ? 1 : epSeason,
        episodeNumber: epNum,
        lastWatchedAt: Date.now(),
      };
      const filtered = continueWatching.filter(
        (item) => item.id !== media.id || (episodeId && item.episodeId !== episodeId)
      );
      saveProfileData(profileId, {
        ...profileData,
        continueWatching: [cwItem, ...filtered].slice(0, 20),
      });

      // Write straight to the DB as well — /api/playback/position atomically
      // updates both playback_positions and continue_watching in one request.
      const now = Date.now();
      if (immediate || now - lastCwPostRef.current >= 5000) {
        lastCwPostRef.current = now;
        postProgress('/api/playback/position', {
          profileId,
          mediaId: media.id,
          episodeKey: episodeKeyFor(media.provider, media.id, episodeNumber),
          position: cwItem.currentTime,
          episodeId: cwItem.episodeId ?? '',
          duration: cwItem.duration,
          seasonNumber: cwItem.seasonNumber,
          episodeNumber: cwItem.episodeNumber,
          lastWatchedAt: cwItem.lastWatchedAt,
          media: cwItem,
        });
      }
    } catch (e) {
      console.warn('Failed to save continue watching to profile:', e);
    }
  };
  // Kept in refs so the iframe interval always calls the latest render's data.
  const persistContinueWatchingRef = useRef(persistContinueWatching);
  persistContinueWatchingRef.current = persistContinueWatching;
  const runtimeMinutesRef = useRef(runtimeMinutes);
  runtimeMinutesRef.current = runtimeMinutes;

  // Timeout-based fallback for iframe streams (can't detect errors cross-origin).
  // 8s grace once the URL changes; cancelled as soon as the iframe reports load.
  const tryNextStreamRef = useRef(tryNextStream);
  tryNextStreamRef.current = tryNextStream;
  useEffect(() => {
    loadedRef.current = false;
    if (!isIframe || !activeUrl) return;
    const timeout = setTimeout(() => {
      if (!loadedRef.current) {
        tryNextStreamRef.current();
      }
    }, 8000);

    return () => clearTimeout(timeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeUrl]);

  // Prefer exact postMessage time events; fall back to elapsed time when an
  // embed does not emit them (e.g. it stays on the welcome/verification page).
  useEffect(() => {
    const now = Date.now();
    iframeReadyAtRef.current = now;
    iframeTickRef.current = now;
    iframeLastEventRef.current = 0;
    iframeElapsedRef.current = getSavedContinueTime();
    lastIframeSaveRef.current = 0;
    iframeDurationRef.current = 0;

    if (!isIframe || !activeUrl) return;
    const timer = setInterval(() => {
      const tick = Date.now();
      if (document.visibilityState !== 'visible') {
        iframeTickRef.current = tick;
        return;
      }
      const delta = Math.floor((tick - iframeTickRef.current) / 1000);
      iframeTickRef.current = tick;
      // Real time events are flowing — don't overwrite them with an estimate.
      if (tick - iframeLastEventRef.current < 6000) return;
      if (tick - lastIframeSaveRef.current < 5000) return;
      lastIframeSaveRef.current = tick;
      const duration = iframeDurationRef.current > 0
        ? iframeDurationRef.current
        : runtimeMinutesRef.current() * 60;
      iframeElapsedRef.current += delta;
      const capped = duration > 0 ? Math.min(iframeElapsedRef.current, duration - 1) : iframeElapsedRef.current;
      if (duration > 0 && capped / duration >= 0.9) return;
      persistContinueWatchingRef.current(capped, duration);
    }, 5000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeUrl, isIframe]);

  const handleIframeTime = (seconds: number) => {
    if (!Number.isFinite(seconds) || seconds < 0) return;
    const now = Date.now();
    // Ignore pre-seek `time` events so the resume point isn't overwritten by 0.
    if (now - iframeReadyAtRef.current < 2000) return;
    iframeElapsedRef.current = seconds;
    iframeLastEventRef.current = now;
    iframeTickRef.current = now;
    if (now - lastIframeSaveRef.current < 5000) return;
    lastIframeSaveRef.current = now;
    const duration = iframeDurationRef.current > 0
      ? iframeDurationRef.current
      : runtimeMinutesRef.current() * 60;
    if (duration > 0 && seconds / duration >= 0.9) return;
    persistContinueWatchingRef.current(seconds, duration);
  };
  const handleIframeDuration = (seconds: number) => {
    if (Number.isFinite(seconds) && seconds > 0) iframeDurationRef.current = seconds;
  };
  const handleIframeEnded = () => markWatchedIfNeeded(1);

  // Load TV show details and episodes catalog (request seq guard against races)
  useEffect(() => {
    let isMounted = true;
    const seq = ++reqSeqRef.current;
    const season = clampSeasonEp(activeSeason, 1) === 0 ? 1 : clampSeasonEp(activeSeason, 1);
    const loadSeriesData = async () => {
      setIsLoadingEpisodes(true);
      try {
        const details = await fetchDetails(media.provider, media.id, season);
        if (!isMounted || reqSeqRef.current !== seq) return;
        if (details) {
          setMediaDetails(details);
          if (details.episodes && details.episodes.length > 0) {
            setEpisodes(details.episodes);
            if (!activeEpisode) {
              setActiveEpisode(details.episodes[0]);
            }
          }
          if (details.seasonsCount) {
            setSeasonsCount(details.seasonsCount);
          }
        }
      } catch (err) {
        console.warn('Failed to load series details:', err);
      } finally {
        if (isMounted && reqSeqRef.current === seq) setIsLoadingEpisodes(false);
      }
    };

    if (media.type === 'series') {
      loadSeriesData();
    } else {
      fetchDetails(media.provider, media.id).then((details) => {
        if (isMounted && reqSeqRef.current === seq && details) {
          setMediaDetails(details);
        }
      }).catch(() => {});
    }

    return () => {
      isMounted = false;
    };
  }, [media.id, media.provider, media.type, activeSeason]);

  // Handle switching season via horizontal navigation tabs
  const handleSeasonChange = async (seasonNum: number) => {
    const valid = clampSeasonEp(seasonNum, activeSeason);
    if (valid === 0) return;
    const seq = ++reqSeqRef.current;
    setActiveSeason(valid);
    setIsLoadingEpisodes(true);
    try {
      const details = await fetchDetails(media.provider, media.id, valid);
      if (reqSeqRef.current !== seq) return;
      if (details?.episodes && details.episodes.length > 0) {
        setEpisodes(details.episodes);
        handleSelectEpisode(details.episodes[0], valid);
      }
    } catch (e) {
      console.warn('Error loading new season:', e);
    } finally {
      if (reqSeqRef.current === seq) setIsLoadingEpisodes(false);
    }
  };

  const buildStreamHint = () => {
    const src = mediaDetails || media;
    const detectedAnime = isAnimeMedia(src) || isAnimeMedia(media);
    const isLiveActionNonAnime =
      !detectedAnime &&
      Boolean(src.originalLanguage) &&
      src.originalLanguage!.toLowerCase() !== 'ja' &&
      !src.genreIds?.includes(16) &&
      !(src.genre || []).some((g) => g.toLowerCase() === 'animation' || g.toLowerCase() === 'anime');
    return {
      title: src.title || media.title,
      year: src.year || media.year,
      type: src.type || media.type,
      isAnime: detectedAnime ? true : isLiveActionNonAnime ? false : undefined,
      animeChecked: detectedAnime || isLiveActionNonAnime ? true : undefined,
      logo: detectedAnime ? (mediaDetails?.logo || media.logo) : undefined,
      originalLanguage: src.originalLanguage,
      originCountry: src.originCountry,
      genreIds: src.genreIds,
    };
  };

  // Handle selecting an episode
  const handleSelectEpisode = async (ep: Episode, seasonNum = activeSeason) => {
    const seq = ++reqSeqRef.current;
    const validSeason = clampSeasonEp(seasonNum, activeSeason, 200);
    const epNum = clampSeasonEp(ep.episodeNumber ?? ep.number, 0, 10000);
    setActiveEpisode(ep);
    setIsLoadingStream(true);
    setErrorMsg(null);
    try {
      const res = await fetchStreams(
        media.provider,
        media.id,
        validSeason,
        epNum,
        buildStreamHint()
      );
      if (reqSeqRef.current !== seq) return;
      if (res?.streams && res.streams.length > 0) {
        setCurrentStreams(res.streams);
        setSelectedStreamIndex(0);
      } else {
        setErrorMsg(`No active streaming links found for Episode ${epNum}.`);
      }
    } catch (err) {
      if (reqSeqRef.current !== seq) return;
      setErrorMsg('Failed to fetch episode stream links.');
    } finally {
      if (reqSeqRef.current === seq) setIsLoadingStream(false);
    }
  };

  const handleRetryStreams = async () => {
    const seq = ++reqSeqRef.current;
    setIsLoadingStream(true);
    setErrorMsg(null);
    setTriedStreamIndices(new Set());
    try {
      const s = isSeries ? activeSeason : undefined;
      const e = isSeries ? clampSeasonEp(activeEpisode?.episodeNumber ?? activeEpisode?.number, 1, 10000) : undefined;
      const res = await fetchStreams(media.provider, media.id, s, e, buildStreamHint());
      if (reqSeqRef.current !== seq) return;
      if (res?.streams && res.streams.length > 0) {
        setCurrentStreams(res.streams);
        setSelectedStreamIndex(0);
      } else {
        const enrichedMedia = mediaDetails
          ? { ...media, ...mediaDetails, isAnime: isAnimeMedia(mediaDetails) }
          : media;
        const fallback = buildBingeapiFallback(enrichedMedia, activeEpisode);
        if (fallback) {
          setCurrentStreams([fallback]);
          setSelectedStreamIndex(0);
        } else {
          setErrorMsg('No direct streaming sources were found for this title.');
        }
      }
    } catch {
      if (reqSeqRef.current !== seq) return;
      const enrichedMedia = mediaDetails
        ? { ...media, ...mediaDetails, isAnime: isAnimeMedia(mediaDetails) }
        : media;
      const fallback = buildBingeapiFallback(enrichedMedia, activeEpisode);
      if (fallback) {
        setCurrentStreams([fallback]);
        setSelectedStreamIndex(0);
      } else {
        setErrorMsg('Failed to fetch streams from sources.');
      }
    } finally {
      if (reqSeqRef.current === seq) setIsLoadingStream(false);
    }
  };

  // A transient empty-stream state (e.g. a slow/aborted stream request) used
  // to leave the player stuck on an error. Retry once automatically.
  const autoRetriedRef = useRef(false);
  useEffect(() => {
    autoRetriedRef.current = false;
  }, [media.id, activeEpisode?.id]);
  useEffect(() => {
    if (!errorMsg || autoRetriedRef.current) return;
    if (isLoadingStreams || isLoadingStream || currentStreams.length > 0) return;
    autoRetriedRef.current = true;
    const timer = setTimeout(() => { void handleRetryStreams(); }, 400);
    return () => clearTimeout(timer);
  }, [errorMsg, isLoadingStreams, isLoadingStream, currentStreams.length]);

  // Next and Previous Episode Handlers
  const currentEpIndex = useMemo(() => {
    if (!activeEpisode || episodes.length === 0) return -1;
    const activeNum = activeEpisode.episodeNumber ?? activeEpisode.number;
    return episodes.findIndex(
      (ep) => (ep.episodeNumber ?? ep.number) === activeNum
    );
  }, [activeEpisode, episodes]);

  const hasPrevEpisode = currentEpIndex > 0;
  const hasNextEpisode = currentEpIndex >= 0 && currentEpIndex < episodes.length - 1;

  const handlePrevEpisode = () => {
    if (hasPrevEpisode) {
      handleSelectEpisode(episodes[currentEpIndex - 1]);
    }
  };

  const handleNextEpisode = () => {
    if (hasNextEpisode) {
      handleSelectEpisode(episodes[currentEpIndex + 1]);
    }
  };

  // Setup standard HTML5 Video playback with Hls.js fallback
  useEffect(() => {
    if (isIframe) return;
    const video = videoRef.current;
    if (!video || !activeUrl) return;

    setErrorMsg(null);
    setNeedsGesture(false);
    mediaErrRef.current = 0;
    netErrRef.current = 0;

    const teardown = () => {
      if (hlsRef.current) {
        try { hlsRef.current.destroy(); } catch { /* noop */ }
        hlsRef.current = null;
      }
      try {
        video.pause();
      } catch { /* noop */ }
      video.removeAttribute('src');
      try { video.load(); } catch { /* noop */ }
    };
    teardown();

    const attemptPlay = () => {
      video.muted = true;
      const p = video.play();
      if (p && typeof (p as Promise<void>).catch === 'function') {
        (p as Promise<void>).catch(() => {
          setNeedsGesture(true);
        });
      }
    };

    const isHls = activeUrl.includes('.m3u8') || activeStream?.type === 'hls' || activeStream?.format === 'hls';
    let initialTime = 0;
    try {
      const savedPos = localStorage.getItem(resumeKey);
      initialTime = savedPos ? parseFloat(savedPos) : 0;
      if (!Number.isFinite(initialTime) || initialTime < 0) initialTime = 0;
    } catch { initialTime = 0; }
    // Seek once metadata is available (setting currentTime earlier is ignored).
    const seekOnce = () => {
      if (initialTime > 0) {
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
        backBufferLength: 90,
      });

      hlsRef.current = hls;
      hls.loadSource(activeUrl);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        attemptPlay();
        setIsLoadingStream(false);
        setIsAutoSwitching(false);
      });

      hls.on(Hls.Events.ERROR, (_, data) => {
        if (data.fatal) {
          console.warn('HLS fatal error:', data.type, data.details);
          switch (data.type) {
            case Hls.ErrorTypes.NETWORK_ERROR:
              netErrRef.current += 1;
              if (netErrRef.current <= 2) {
                try { hls.startLoad(); } catch { /* noop */ }
              } else if (!isUseProxy) {
                setIsUseProxy(true);
              } else {
                tryNextStream();
              }
              break;
            case Hls.ErrorTypes.MEDIA_ERROR:
              mediaErrRef.current += 1;
              if (mediaErrRef.current <= 2) {
                try { hls.recoverMediaError(); } catch { /* noop */ }
              } else {
                tryNextStream();
              }
              break;
            default:
              try { hls.destroy(); } catch { /* noop */ }
              hlsRef.current = null;
              tryNextStream();
              break;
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
      
      // Handle video element errors for non-HLS streams
      const handleVideoError = () => {
        console.warn('Video element error:', video.error);
        if (isUseProxy) {
          tryNextStream();
        } else {
          setIsUseProxy(true);
        }
      };
      
      // Reset loading state when video starts playing
      const handlePlaying = () => {
        setIsLoadingStream(false);
        setIsAutoSwitching(false);
      };
      
      video.addEventListener('error', handleVideoError);
      video.addEventListener('playing', handlePlaying);
      
      return () => {
        video.removeEventListener('error', handleVideoError);
        video.removeEventListener('playing', handlePlaying);
        video.removeEventListener('loadedmetadata', seekOnce);
        teardown();
      };
    }

    return () => {
      video.removeEventListener('loadedmetadata', seekOnce);
      teardown();
    };
  }, [activeUrl, activeStream]);

  // Periodic watch progress saver (throttled: at most one write per 5s)
  const handleTimeUpdate = () => {
    const video = videoRef.current;
    if (!video) return;
    const cur = video.currentTime;
    const dur = video.duration || 0;
    if (!(dur > 0)) return;

    const now = Date.now();
    if (now - lastSaveRef.current < 5000) return;
    lastSaveRef.current = now;

    if (resumeKey) {
      try {
        localStorage.setItem(resumeKey, cur.toString());
      } catch (e) {}

      // DB writes (continue-watching + playback position) happen inside
      // persistContinueWatching below, so direct and iframe playback share one path.

      saveWatchProgress(
        media,
        cur,
        dur,
        activeEpisode?.id,
        epSeason === 0 ? 1 : epSeason,
        epNum
      );

      // Save to profile's continueWatching only while the title is unfinished.
      if (cur / dur < 0.9) persistContinueWatching(cur, dur);
    }

    markWatchedIfNeeded(cur / dur);
  };

  const handleGesturePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (!isNativeFullscreen) {
      void enterFullscreenLandscape();
    }
    video.muted = false;
    video.play().then(() => {
      setNeedsGesture(false);
    }).catch(() => {
      setNeedsGesture(true);
    });
  };

  return (
    <div className="flex flex-col w-full min-h-screen bg-[#000000] text-white select-none relative overflow-hidden" data-testid="stream-screen">
      {/* Blurred thumbnail background for a premium glassmorphic look */}
      {(media.banner || media.poster) && (
        <div className="fixed inset-0 z-0 pointer-events-none overflow-hidden">
          <img
            src={media.banner || media.poster}
            alt=""
            aria-hidden="true"
            className="w-full h-full object-cover scale-110 blur-3xl brightness-[0.35] saturate-[1.2]"
            referrerPolicy="no-referrer"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-black/60 via-black/40 to-black/80" />
        </div>
      )}
      
      {/* Floating back arrow */}
      <button
        onClick={() => {
          void exitFullscreenAndUnlock();
          onBack();
        }}
        className="fixed top-4 left-4 z-40 flex items-center justify-center w-10 h-10 rounded-full bg-black/50 hover:bg-black/70 text-white backdrop-blur-md transition-all"
        aria-label="Back"
      >
        <ArrowLeft className="w-5 h-5" />
      </button>

      {/* Video Player Box */}
      <div
        ref={playerBoxRef}
        className={
          isNativeFullscreen
            ? 'relative z-10 w-full h-full bg-black flex items-center justify-center'
            : isCssFullscreen
              ? 'fixed inset-0 z-[9999] bg-black flex items-center justify-center'
              : 'relative z-10 w-full bg-black/40 flex items-center justify-center aspect-video max-h-[75vh] sm:min-h-[500px]'
        }
      >
        <div
          className={
            shouldRotateLandscape
              ? 'player-landscape-fallback flex items-center justify-center'
              : 'relative w-full h-full flex items-center justify-center'
          }
        >
          {isLoadingStream || isLoadingStreams ? (
            <div className="absolute inset-0 bg-black/95 z-20 flex flex-col items-center justify-center p-8">
              <div className="flex flex-col items-center gap-4">
                {(mediaDetails?.logo || media.logo) && (
                  <img
                    src={mediaDetails?.logo || media.logo}
                    alt={media.title}
                    className="max-h-16 sm:max-h-20 max-w-[240px] object-contain drop-shadow-[0_6px_28px_rgba(229,9,20,0.45)] animate-scaleUp select-none pointer-events-none"
                  />
                )}
                <LoaderOne size="lg" />
                <p className="text-sm font-semibold text-slate-300">Loading stream...</p>
              </div>
            </div>
          ) : errorMsg ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-black/95 z-20 gap-3">
              <AlertCircle className="w-12 h-12 text-red-500 animate-pulse" />
              <p className="text-sm font-bold text-slate-200 max-w-md">{errorMsg}</p>
              <div className="flex items-center gap-3 mt-2">
                <button
                  onClick={handleRetryStreams}
                  className="px-4 py-2 bg-white/10 hover:bg-white/20 text-white font-bold text-xs rounded-xl transition-all shadow-md active:scale-95 flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Retry Sources</span>
                </button>
                {currentStreams.length > 0 && (
                  <button
                    onClick={() => setIsUseProxy(!isUseProxy)}
                    className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white font-bold text-xs rounded-xl transition-all shadow-md active:scale-95"
                  >
                    {isUseProxy ? 'Try Direct Connection' : 'Try Proxy Connection'}
                  </button>
                )}
              </div>
              {isAutoSwitching && (
                <div className="flex items-center gap-2 text-emerald-400 text-xs font-semibold">
                  <RotateCcw className="w-4 h-4 animate-spin" />
                  <span>Auto-switching to next mirror...</span>
                </div>
              )}
            </div>
          ) : null}

          {/* Video Player Element */}
          {isIframe ? (
            <ScopedPlayer 
              embedUrl={activeUrl}
              managedFullscreen
              isFullscreen={isFullscreenActive}
              initialPosition={getSavedContinueTime()}
              onClose={() => {
                if (isFullscreenActive) {
                  void exitPlayerFullscreen();
                } else {
                  void exitFullscreenAndUnlock();
                  onBack();
                }
              }}
              onTime={handleIframeTime}
              onDuration={handleIframeDuration}
              onEnded={handleIframeEnded}
              onLoad={() => {
                loadedRef.current = true;
                setIsLoadingStream(false);
                setIsAutoSwitching(false);
                // Seed the row as soon as the embed opens; exact progress is
                // then updated by the player's `time` events.
                const savedTime = getSavedContinueTime();
                persistContinueWatching(savedTime, iframeDurationRef.current || runtimeMinutes() * 60);
              }}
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
              poster={media.banner || media.poster}
              onTimeUpdate={handleTimeUpdate}
              onEnded={() => markWatchedIfNeeded(1)}
              className="w-full h-full object-contain bg-black focus:outline-none"
            >
              {activeStream?.subtitles?.map((sub, sIdx) => (
                <track
                  key={`${sub.url}-${sIdx}`}
                  kind="subtitles"
                  src={sub.url}
                  srcLang={sub.lang}
                  label={sub.label}
                  default={sIdx === 0}
                />
              ))}
            </video>
            {needsGesture && (
              <button
                onClick={handleGesturePlay}
                className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-3 bg-black/70 text-white"
                aria-label="Tap to play with sound"
              >
                <span className="flex h-16 w-16 items-center justify-center rounded-full bg-white/10 border border-white/20">
                  <Play className="w-7 h-7" />
                </span>
                <span className="text-sm font-bold">Tap to play with sound</span>
              </button>
            )}
            </>
          )}

          {/* Exit fullscreen control when in fullscreen/landscape mode for direct video, loading, or error states */}
          {isFullscreenActive && (!isIframe || isLoadingStream || isLoadingStreams || Boolean(errorMsg)) && (
            <button
              onClick={() => void exitPlayerFullscreen()}
              className="absolute top-4 right-4 z-40 p-3 h-11 w-11 flex items-center justify-center rounded-full bg-black/60 hover:bg-black/80 text-white hover:text-[#E50914] border border-white/10 active:scale-95 transition-all cursor-pointer shadow-lg"
              title="Exit Fullscreen"
              aria-label="Exit Fullscreen"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>

      <main className="relative z-10 flex-1 w-full px-4 sm:px-6 lg:px-8 py-6 flex flex-col gap-6">
        {/* Series Stream Navigation Tabs (as shown in images one.png and two.png) */}
        {isSeries && (
          <div className="flex flex-col gap-6">
            
            {/* Navigation arrows */}
            <div className="flex items-center gap-3">
              <button
                disabled={!hasPrevEpisode}
                onClick={handlePrevEpisode}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white/5 border border-white/10 text-slate-200 hover:text-white hover:bg-white/10 disabled:opacity-30 disabled:pointer-events-none transition-all"
              >
                <ChevronLeft className="w-5 h-5" />
                <span className="text-sm font-bold">Prev</span>
              </button>
              <button
                disabled={!hasNextEpisode}
                onClick={handleNextEpisode}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white/5 border border-white/10 text-slate-200 hover:text-white hover:bg-white/10 disabled:opacity-30 disabled:pointer-events-none transition-all"
              >
                <span className="text-sm font-bold">Next</span>
                <ChevronRight className="w-5 h-5" />
              </button>
            </div>

            {/* 1. Season Navigation Tabs (exact style as in image one.png) */}
            {seasonsCount > 1 && (
              <div className="flex items-center gap-2.5 sm:gap-3.5 overflow-x-auto pb-1 scrollbar-none">
                {Array.from({ length: seasonsCount }, (_, i) => i + 1).map((sNum, idx) => {
                  const isSelected = activeSeason === sNum;

                  // Exact asymmetrical rounding from one.png
                  let borderRoundness = 'rounded-[16px] sm:rounded-[18px]';
                  if (idx === 0) {
                    borderRoundness = 'rounded-l-[32px] sm:rounded-l-[36px] rounded-r-[16px] sm:rounded-r-[18px]';
                  }

                  return (
                    <button
                      key={sNum}
                      onClick={() => handleSeasonChange(sNum)}
                      className={`px-6 sm:px-8 py-3.5 sm:py-4 text-sm sm:text-base font-bold tracking-wide transition-all duration-300 whitespace-nowrap shrink-0 ${borderRoundness} ${
                        isSelected
                          ? 'bg-[#2f2740] text-white border-[2.5px] border-[#816da8] shadow-[0_8px_24px_rgba(129,109,168,0.32)] scale-[1.02]'
                          : 'bg-[#1c1a25] text-[#e1e0ea] hover:text-white border border-white/[0.04] hover:bg-[#252233]'
                      }`}
                    >
                      <span>Season {sNum}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* 2. Episode Navigation Tabs (exact capsule navigation design from one.png) */}
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-400">
                  Select Episode
                </h3>
                <span className="text-xs font-semibold text-slate-400">
                  {episodes.length} Episodes available
                </span>
              </div>

              {isLoadingEpisodes ? (
                <div className="flex items-center justify-center py-8 gap-2">
                  <LoaderOne size="sm" />
                  <span className="text-xs text-slate-400">Loading episodes...</span>
                </div>
              ) : (
                <div
                  ref={episodeScrollRef}
                  className="flex items-center gap-2.5 sm:gap-3.5 overflow-x-auto pb-3 pt-1 scrollbar-none scroll-smooth"
                >
                  {episodes.map((ep, idx) => {
                    const epNum = clampSeasonEp(ep.episodeNumber ?? ep.number, 0);
                    const isSelected = (activeEpisode?.episodeNumber ?? activeEpisode?.number) === epNum;
                    const epFormatted = String(epNum).padStart(2, '0');

                    // Exact asymmetrical rounding from one.png
                    let borderRoundness = 'rounded-[16px] sm:rounded-[18px]';
                    if (idx === 0) {
                      borderRoundness = 'rounded-l-[32px] sm:rounded-l-[36px] rounded-r-[16px] sm:rounded-r-[18px]';
                    }

                    return (
                      <button
                        key={ep.id || epNum}
                        onClick={() => handleSelectEpisode(ep)}
                        className={`px-6 sm:px-8 py-3.5 sm:py-4 text-sm sm:text-base font-bold tracking-wide transition-all duration-300 whitespace-nowrap shrink-0 flex items-center justify-center gap-2.5 ${borderRoundness} ${
                          isSelected
                            ? 'bg-[#281316] text-white border-[2.5px] border-[#E50914] shadow-[0_0_24px_rgba(229,9,20,0.4)] scale-[1.02]'
                            : 'bg-[#1c181a] text-[#e1e0ea] hover:text-white border border-white/[0.04] hover:bg-[#281c1f]'
                        }`}
                        title={ep.title || `Episode ${epNum}`}
                      >
                        <span>EP {epFormatted}</span>
                        {/* Authentic smooth equalizer audio wave animation on the right */}
                        {isSelected && (
                          <span className="inline-flex items-end justify-center gap-[2.5px] h-4 w-3.5 shrink-0 pl-0.5" aria-hidden="true">
                            <span className="w-[2.5px] bg-[#E50914] rounded-full animate-[eqBar1_0.8s_ease-in-out_infinite]" />
                            <span className="w-[2.5px] bg-[#E50914] rounded-full animate-[eqBar2_0.8s_ease-in-out_infinite]" />
                            <span className="w-[2.5px] bg-[#E50914] rounded-full animate-[eqBar3_0.8s_ease-in-out_infinite]" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Mobile-only Season/Episode and Navigation Panel (exactly under Select Episode scroll list) */}
            {activeEpisode && (
              <div className="flex sm:hidden items-center justify-between bg-[#141215] border border-white/[0.06] rounded-2xl p-4.5 mt-2 shadow-inner">
                <div className="flex flex-col gap-0.5">
                  <span className="text-[10px] text-slate-500 font-bold tracking-wider uppercase">Active Episode</span>
                  <span className="text-xs font-black text-[#e1e0ea] font-['Outfit']">
                    Season {activeSeason} : Episode {activeEpisode.episodeNumber ?? activeEpisode.number}
                  </span>
                </div>

                {/* Prev & Next episode navigation buttons on mobile */}
                <div className="flex items-center gap-1 bg-white/5 p-1 rounded-xl border border-white/10">
                  <button
                    disabled={!hasPrevEpisode}
                    onClick={handlePrevEpisode}
                    className="p-1.5 rounded-lg text-slate-300 hover:text-white disabled:opacity-30 disabled:pointer-events-none hover:bg-white/10 active:scale-95 transition-all"
                    title="Previous Episode"
                  >
                    <SkipBack className="w-4 h-4" />
                  </button>
                  <button
                    disabled={!hasNextEpisode}
                    onClick={handleNextEpisode}
                    className="p-1.5 rounded-lg text-slate-300 hover:text-white disabled:opacity-30 disabled:pointer-events-none hover:bg-white/10 active:scale-95 transition-all"
                    title="Next Episode"
                  >
                    <SkipForward className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

          </div>
        )}

      </main>

    </div>
  );
};

export const NormalChromePlayer = VideoPlayer;
export default VideoPlayer;
