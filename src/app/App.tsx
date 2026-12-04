import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useUser, useAuth, useClerk } from '@clerk/react';
import { Layout } from './components/Layout.js';
import { HomeRoute } from './routes/Home.js';
import { SearchRoute } from './routes/Search.js';
import { DetailsRoute } from './routes/Details.js';
import { PlayerRoute } from './routes/Player.js';
import { WatchlistRoute } from './routes/Watchlist.js';
import { PersonRoute } from './routes/Person.js';
import { PublicListRoute } from './routes/PublicListRoute.js';
import { LiveRoute } from './routes/Live.js';
import { useSearch } from './hooks/useSearch.js';
import { useProfileCollections } from './hooks/useProfileCollections.js';
import { fetchDetails, fetchStreams, fetchCollectionDetails } from './lib/api.js';
import { ProfileGate } from './components/ProfileGate.js';
import { PlatformSettingsScreen } from './components/PlatformSettingsScreen.js';
import { AuthScreen } from './components/AuthScreen.js';
import { LegalPage } from './components/LegalPage.js';
import { LEGAL_DOCUMENTS, type LegalDocId } from './lib/legalContent.js';
import { DocsPage } from './components/DocsPage.js';
import { DOCS_DOCUMENTS, type DocsDocId } from './lib/docsContent.js';
import { DocsNavContext } from './lib/docsNav.js';
import { LoaderOne } from '../components/ui/loader.js';
import { updateDocumentSeo, DEFAULT_TITLE, DEFAULT_DESCRIPTION } from './lib/seo.js';
import { filterForAudience } from './lib/maturity.js';
import { getSettings, getContentLanguageISO, getContentCountryISO, subscribeToSettings } from './lib/settings.js';
import { runMigrationIfNeeded } from './lib/migrateToCloud.js';
import { hydrateFromCloud } from './lib/hydrateFromCloud.js';
import { buildBingeapiFallback } from './lib/embedFallback.js';
import { isAnimeCategory, isAnimeMedia } from '../shared/anime.js';
import { useAnalytics } from './hooks/useAnalytics.js';
import {
  ensureInitialHistoryState,
  getCachedMediaSnapshot,
  getHistoryIdx,
  parseLocationToRoute,
  pushAppRoute,
  replaceAppRoute,
  type AppRoute,
  type InvenioHistoryState,
} from './lib/router.js';
import {
  getActiveProfile,
  getAudience,
  setActiveProfile,
  setCloudHydrated,
  setCloudTokenProvider,
  subscribeToProfiles,
  flushCloudSync,
  getProfileData,
  saveProfileData,
  type Profile,
} from './lib/profiles.js';
import { enqueueSync, flushSyncQueue, listSyncJobs, setSyncUserId } from './lib/syncEngine.js';
import type { MediaItem, MediaDetails, StreamInfo, Episode } from './types.js';

export function App() {
  const { isSignedIn: isUserSignedIn, isLoaded: isUserLoaded } = useUser();
  const { isSignedIn: isAuthSignedIn, isLoaded: isAuthLoaded, getToken: clerkGetToken } = useAuth();
  const clerk = useClerk();

  const isSignedIn = Boolean(isUserSignedIn || isAuthSignedIn || clerk.session);
  const isLoaded = Boolean(isUserLoaded || isAuthLoaded || clerk.loaded);
  const [authReady, setAuthReady] = useState<boolean>(false);

  const initialRouteRef = useRef<AppRoute>(
    typeof window !== 'undefined'
      ? parseLocationToRoute(window.location)
      : { kind: 'home', category: 'all' }
  );
  const didApplyInitialRouteRef = useRef<boolean>(false);
  const pendingSharedSlugRef = useRef<string | null>(
    initialRouteRef.current.kind === 'sharedList' ? initialRouteRef.current.slug : null
  );

  const [sharedListSlug, setSharedListSlug] = useState<string | null>(() => {
    const r = initialRouteRef.current;
    return r.kind === 'sharedList' ? r.slug : null;
  });
  const [visitorForceAuth, setVisitorForceAuth] = useState<boolean>(false);

  const [activeTab, setActiveTab] = useState<string>('home');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [homeMode, setHomeMode] = useState<'movies' | 'anime'>('movies');
  const [liveRouteParams, setLiveRouteParams] = useState<{ category?: string; league?: string }>({});
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isSearchOpen, setIsSearchOpen] = useState<boolean>(false);
  const [searchContentType, setSearchContentType] = useState<'all' | 'movie' | 'series' | 'anime'>('all');

  // Fallback safety timeout so app NEVER hangs indefinitely if Clerk loading is delayed/unreachable
  useEffect(() => {
    if (isLoaded) {
      setAuthReady(true);
      return;
    }
    const timer = setTimeout(() => {
      setAuthReady(true);
    }, 1000);
    return () => clearTimeout(timer);
  }, [isLoaded]);

  // Profile States — initialized synchronously from localStorage to prevent unneeded re-render loops
  const [activeProfile, setActiveProfileState] = useState<Profile | null>(() => getActiveProfile());
  const [showProfileSelector, setShowProfileSelector] = useState<boolean>(false);
  const [isHydratingCloud, setIsHydratingCloud] = useState<boolean>(() => Boolean(isSignedIn && !getActiveProfile()));
  const [hydrationError, setHydrationError] = useState<string | null>(null);
  const [hydrationAttempt, setHydrationAttempt] = useState(0);

  const clerkRef = useRef(clerk);
  clerkRef.current = clerk;
  const clerkGetTokenRef = useRef(clerkGetToken);
  clerkGetTokenRef.current = clerkGetToken;
  const clerkUserId = clerk.user?.id ?? null;

  const getToken = useCallback(async (): Promise<string | null> => {
    try {
      const t = await clerkGetTokenRef.current();
      if (t) return t;
    } catch { /* fall through */ }
    try {
      return (await clerkRef.current.session?.getToken()) ?? null;
    } catch {
      return null;
    }
  }, []);

  // Drop the in-memory profile when the Clerk session ends so a signed-out
  // (or account-switched) session can never keep using the previous account's
  // profile surface.
  useEffect(() => {
    if (authReady && !isSignedIn) {
      setActiveProfileState(null);
      setIsHydratingCloud(false);
      setCloudHydrated(false);
      setHydrationError(null);
      setSyncUserId(null);
      didApplyInitialRouteRef.current = false;
    } else if (authReady && isSignedIn) {
      setVisitorForceAuth(false);
    }
  }, [authReady, isSignedIn]);

  // Keep activeProfile synced when profiles hydrate or update from ProfileGate.
  useEffect(() => {
    return subscribeToProfiles(() => {
      setActiveProfileState(getActiveProfile());
    });
  }, []);

  // Cloud hydration + one-time legacy migration into Neon.
  useEffect(() => {
    if (!authReady || !isSignedIn) {
      setCloudTokenProvider(null);
      setSyncUserId(null);
      return;
    }
    let cancelled = false;
    setIsHydratingCloud(true);
    setSyncUserId(clerkUserId);

    const getTokenWithRetry = async (): Promise<string | null> => {
      for (let i = 0; i < 8; i++) {
        if (cancelled) return null;
        const t = await getToken();
        if (t) return t;
        await new Promise((r) => setTimeout(r, 250));
      }
      return null;
    };
    setCloudTokenProvider(getToken);
    (async () => {
      try {
        const token = await getTokenWithRetry();
        if (cancelled) return;
        if (!token) {
          setHydrationError('We could not verify your session. Check your connection and try again.');
          return;
        }
        // Hydrate cloud state FIRST so a new device / post-sign-out session loads
        // existing cloud profiles before any local-to-cloud migration check runs.
        const result = await hydrateFromCloud(async () => (await getToken()) ?? token);
        if (cancelled) return;
        if (!result.ok) {
          // Never fall through to onboarding with an empty profile list: that is
          // how a failed hydrate used to create a fresh profile over the cloud one.
          setHydrationError('Could not load your profiles from the cloud.');
          return;
        }
        setHydrationError(null);
        await runMigrationIfNeeded(isSignedIn, clerkRef.current.user, async () => token);
        if (cancelled) return;
        setActiveProfileState(getActiveProfile());
      } finally {
        if (!cancelled) {
          setIsHydratingCloud(false);
        }
      }
    })();
    return () => {
      cancelled = true;
      setCloudTokenProvider(null);
    };
  }, [authReady, isSignedIn, clerkUserId, hydrationAttempt, getToken]);

  /**
   * Background refresh: whenever the tab regains focus (or comes back online)
   * pull the latest account snapshot so changes made on another device appear
   * without a reload. Pending local writes are flushed first and hydration is
   * skipped while any are still queued, so a refresh can never overwrite a
   * newer local change.
   */
  useEffect(() => {
    if (!authReady || !isSignedIn) return;
    let cancelled = false;
    let lastRefresh = 0;

    const refresh = async () => {
      if (cancelled || document.visibilityState === 'hidden') return;
      const now = Date.now();
      if (now - lastRefresh < 10_000) return;
      lastRefresh = now;
      try {
        await flushSyncQueue();
        if (cancelled) return;
        const pending = listSyncJobs().filter((j) => !j.failed);
        if (pending.length > 0) return;
        const token = await getToken();
        if (!token || cancelled) return;
        const result = await hydrateFromCloud(async () => token);
        if (!cancelled && result.ok) {
          setActiveProfileState(getActiveProfile());
          setHydrationError(null);
        }
      } catch { /* background refresh is best-effort */ }
    };

    const onWake = () => { void refresh(); };
    window.addEventListener('focus', onWake);
    window.addEventListener('online', onWake);
    document.addEventListener('visibilitychange', onWake);
    const interval = window.setInterval(onWake, 5 * 60 * 1000);
    return () => {
      cancelled = true;
      window.removeEventListener('focus', onWake);
      window.removeEventListener('online', onWake);
      document.removeEventListener('visibilitychange', onWake);
      window.clearInterval(interval);
    };
  }, [authReady, isSignedIn, clerkUserId, getToken]);

  const [showSettings, setShowSettings] = useState<boolean>(false);
  const [activeLegalDoc, setActiveLegalDoc] = useState<LegalDocId | null>(null);
  const [activeDocsDoc, setActiveDocsDoc] = useState<DocsDocId | null>(() => {
    const r = initialRouteRef.current;
    return r.kind === 'docs' ? r.doc : null;
  });
  const [settingsVersion, setSettingsVersion] = useState(0);

  // Subscribe to settings changes to refresh content languages
  useEffect(() => {
    const unsubscribe = subscribeToSettings(() => {
      setSettingsVersion(v => v + 1);
    });
    return unsubscribe;
  }, []);

  // The player writes progress every few seconds; make sure the last pending
  // write reaches the database even if the tab is hidden or closed immediately after.
  useEffect(() => {
    const flush = () => flushCloudSync();
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flushCloudSync();
    };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  // Everything the signed-in user sees is gated by this profile's maturity.
  const audience = getAudience(activeProfile);

  const settings = getSettings();
  const contentLanguageISO = getContentLanguageISO(settings);
  const contentCountryISO = getContentCountryISO(settings);
  const contentLanguages = useMemo(() => [contentLanguageISO], [contentLanguageISO]);

  const effectiveSearchCategory = isSearchOpen ? searchContentType : selectedCategory;

  const { items, loading, loadingMore, hasMore, loadMore } = useSearch(
    searchQuery,
    effectiveSearchCategory,
    audience,
    contentLanguages,
    contentCountryISO
  );
  const {
    watchlist,
    continueWatching,
    isInWatchlist,
    toggleWatchlist,
    lists,
    listsLoading,
    refreshLists,
    createNewList,
    setListVisibility,
    addItemToListById,
    deleteListById,
    renameListById,
    removeItemFromListById,
    reorderListItemsById,
    refreshListStatsById,
    getItemsInList,
  } = useProfileCollections(activeProfile?.id);
  useAnalytics(activeProfile?.id ?? null, activeTab);
  // A kids profile must never see a mature title, no matter where it came from.
  const visibleWatchlist = filterForAudience(watchlist, audience);
  const visibleContinueWatching = filterForAudience(continueWatching, audience);

  // Active Video Stream State
  const [playingMedia, setPlayingMedia] = useState<MediaItem | null>(null);
  const [playingEpisode, setPlayingEpisode] = useState<Episode | null>(null);
  const [streams, setStreams] = useState<StreamInfo[]>([]);
  const [isLoadingStreams, setIsLoadingStreams] = useState<boolean>(false);

  // Active Details State
  const [selectedDetailsItem, setSelectedDetailsItem] = useState<MediaItem | null>(null);
  const [detailsData, setDetailsData] = useState<MediaDetails | null>(null);
  const [isLoadingDetails, setIsLoadingDetails] = useState<boolean>(false);
  const [selectedPersonId, setSelectedPersonId] = useState<string | number | null>(null);

  // Load active profile and interface language direction from localStorage on mount
  useEffect(() => {
    ensureInitialHistoryState();
    setActiveProfileState(getActiveProfile());
    try {
      const savedLang = localStorage.getItem('invenio_interface_language');
      if (savedLang === 'Arabic' || savedLang === 'Arabic (RTL)') {
        document.documentElement.dir = 'rtl';
        document.documentElement.lang = 'ar';
      }
    } catch {}
  }, []);

  const handleSelectProfile = (profile: Profile) => {
    const wasSwitcherModal = showProfileSelector;
    setActiveProfileState(profile);
    setActiveProfile(profile);
    if (wasSwitcherModal) {
      // Switching profiles resets the whole surface: no leaking between accounts.
      setActiveTab('home');
      setSelectedCategory('all');
      setSearchQuery('');
      setIsSearchOpen(false);
      setSelectedDetailsItem(null);
      setDetailsData(null);
      setSelectedPersonId(null);
      setPlayingMedia(null);
      setPlayingEpisode(null);
      setStreams([]);
      setIsLoadingStreams(false);
      setShowSettings(false);
      setActiveLegalDoc(null);
      setActiveDocsDoc(null);
      setShowProfileSelector(false);
      setSharedListSlug(null);
      pendingSharedSlugRef.current = null;
      replaceAppRoute({ kind: 'home', category: 'all' });
      window.scrollTo({ top: 0 });
    }
  };

  // Scroll handler for infinite scroll pagination on dedicated category screens
  useEffect(() => {
    const handleScroll = () => {
      if (activeTab !== 'home' || searchQuery || selectedCategory === 'all') return;
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 300) {
        loadMore();
      }
    };

    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, [activeTab, searchQuery, selectedCategory, loadMore]);

  // Internal stream loader (shared by user clicks and history popstate / deep links)
  const startPlayback = useCallback(
    async (media: MediaItem, episode?: Episode | null) => {
      setPlayingMedia(media);
      setPlayingEpisode(episode || null);
      setStreams([]);

      // Live TV uses Resolver-First playback directly in LivePlayer (/api/live/play/:channelId)
      if (media.provider === 'live') {
        setIsLoadingStreams(false);
        return;
      }

      setIsLoadingStreams(true);

      // Used both when the API returns no streams and when the request throws.
      const useFallback = (): boolean => {
        const fallback = buildBingeapiFallback(media, episode || undefined);
        if (!fallback) return false;
        console.warn('Using direct BingeAPI embed fallback');
        setStreams([fallback]);
        return true;
      };

      const detectedAnime = isAnimeMedia(media);
      const isLiveActionNonAnime =
        !detectedAnime &&
        Boolean(media.originalLanguage) &&
        media.originalLanguage!.toLowerCase() !== 'ja' &&
        !media.genreIds?.includes(16) &&
        !(media.genre || []).some((g) => g.toLowerCase() === 'animation' || g.toLowerCase() === 'anime');

      try {
        const res = await fetchStreams(
          media.provider,
          media.id,
          episode?.seasonNumber || (media.type === 'series' ? 1 : undefined),
          episode?.episodeNumber || episode?.number,
          {
            title: media.title,
            year: media.year,
            type: media.type,
            languages: contentLanguages,
            isAnime: detectedAnime ? true : isLiveActionNonAnime ? false : undefined,
            animeChecked: detectedAnime || isLiveActionNonAnime ? true : undefined,
            logo: detectedAnime ? media.logo : undefined,
            originalLanguage: media.originalLanguage,
            originCountry: media.originCountry,
            genreIds: media.genreIds,
          }
        );
        const found = res?.streams ?? [];
        if (found.length > 0) {
          setStreams(found);
          return;
        }
        if (!useFallback()) console.warn('No streams returned and no TMDB id to build an embed from');
      } catch (e) {
        console.warn('Failed to load stream:', e);
        if (!useFallback()) console.warn('Stream request failed and no TMDB id to build an embed from');
      } finally {
        setIsLoadingStreams(false);
      }
    },
    [contentLanguages]
  );

  // Play handler (user-initiated)
  const handlePlayMedia = async (media: MediaItem, episode?: Episode) => {
    setShowSettings(false);
    setActiveLegalDoc(null);
    setShowProfileSelector(false);
    pushAppRoute(
      {
        kind: 'watch',
        mediaType: media.type === 'series' ? 'series' : 'movie',
        provider: media.provider || 'tmdb',
        id: media.id,
        season: episode?.seasonNumber ?? (media.type === 'series' ? 1 : undefined),
        episode: episode?.episodeNumber ?? episode?.number,
      },
      { media, episode: episode || null }
    );
    await startPlayback(media, episode || null);
  };

  // Remove a title from Continue Watching in both localStorage and the DB.
  const handleRemoveContinueWatching = async (item: MediaItem) => {
    const profileId = activeProfile?.id;
    if (!profileId) return;
    const episodeId = (item as any).episodeId as string | undefined;
    try {
      const fresh = getProfileData(profileId);
      const remaining = (fresh.continueWatching || []).filter(
        (cw) => cw.id !== item.id || (episodeId && (cw as any).episodeId !== episodeId)
      );
      saveProfileData(profileId, { ...fresh, continueWatching: remaining });
    } catch (e) {
      console.warn('Failed to remove continue watching locally:', e);
    }
    try {
      enqueueSync({
        path: '/api/continue-watching',
        body: { profileId, mediaId: item.id, episodeId: episodeId ?? '', watched: true },
        key: `progress:/api/continue-watching:${profileId}:${item.id}`,
        priority: 10,
        label: 'Remove continue watching',
      });
    } catch (e) {
      console.warn('Failed to remove continue watching from DB:', e);
    }
  };

  // Internal details loader (shared by user clicks, popstate, and deep links)
  const loadDetailsTarget = useCallback(
    async (targetMedia: MediaItem) => {
      setSelectedDetailsItem(targetMedia);
      setIsLoadingDetails(true);
      setDetailsData(null);

      try {
        const data = await fetchDetails(targetMedia.provider, targetMedia.id);
        // Guard direct deep-links in kids mode
        if (audience === 'kids' && filterForAudience([data], audience).length === 0) {
          setSelectedDetailsItem(null);
          setDetailsData(null);
          replaceAppRoute({ kind: 'home', category: 'all' });
          return;
        }
        setSelectedDetailsItem((prev) => (prev?.id === targetMedia.id ? { ...prev, ...data } : prev));
        setDetailsData(data);
      } catch {
        setDetailsData(targetMedia as MediaDetails);
      } finally {
        setIsLoadingDetails(false);
      }
    },
    [audience]
  );

  // Details handler (user-initiated)
  const handleOpenDetails = async (media: MediaItem) => {
    let targetMedia = media;

    // Resolve movie collection IDs to their primary film
    if (media.id.includes('collection')) {
      try {
        const rawColId = media.id.replace('tmdb-collection-', '').replace('collection-', '');
        const colRes = await fetchCollectionDetails(rawColId, audience);
        if (colRes && colRes.parts && colRes.parts.length > 0) {
          targetMedia = colRes.parts[0];
        }
      } catch (err) {
        console.warn('Failed to resolve collection details target:', err);
      }
    }

    setPlayingMedia(null);
    setPlayingEpisode(null);
    setSelectedPersonId(null);
    setShowSettings(false);
    setActiveLegalDoc(null);
    setShowProfileSelector(false);

    pushAppRoute(
      {
        kind: 'details',
        mediaType: targetMedia.type === 'series' ? 'series' : 'movie',
        provider: targetMedia.provider || 'tmdb',
        id: targetMedia.id,
      },
      { media: targetMedia }
    );

    await loadDetailsTarget(targetMedia);
  };

  // Apply parsed URL route into React state (used on initial deep-link load & popstate)
  const applyRouteFromBrowser = useCallback(
    (route: AppRoute, state: InvenioHistoryState | null) => {
      if (route.kind === 'home') {
        setPlayingMedia(null);
        setPlayingEpisode(null);
        setActiveLegalDoc(null);
        setActiveDocsDoc(null);
        setShowSettings(false);
        setShowProfileSelector(false);
        setSelectedPersonId(null);
        setSelectedDetailsItem(null);
        setDetailsData(null);
        setIsSearchOpen(false);
        setSharedListSlug(null);
        setActiveTab('home');
        const nextCat = route.category || 'all';
        setSelectedCategory(nextCat);
        if (isAnimeCategory(nextCat)) {
          setHomeMode('anime');
        }
        return;
      }

      if (route.kind === 'watchlist') {
        setPlayingMedia(null);
        setPlayingEpisode(null);
        setActiveLegalDoc(null);
        setActiveDocsDoc(null);
        setShowSettings(false);
        setShowProfileSelector(false);
        setSelectedPersonId(null);
        setSelectedDetailsItem(null);
        setDetailsData(null);
        setIsSearchOpen(false);
        setSharedListSlug(null);
        setActiveTab('watchlist');
        return;
      }

      if (route.kind === 'live') {
        setPlayingMedia(null);
        setPlayingEpisode(null);
        setActiveLegalDoc(null);
        setActiveDocsDoc(null);
        setShowSettings(false);
        setShowProfileSelector(false);
        setSelectedPersonId(null);
        setSelectedDetailsItem(null);
        setDetailsData(null);
        setIsSearchOpen(false);
        setSharedListSlug(null);
        setLiveRouteParams({ category: route.category, league: route.league });
        setActiveTab('live');
        return;
      }

      if (route.kind === 'sharedList') {
        setPlayingMedia(null);
        setPlayingEpisode(null);
        setActiveLegalDoc(null);
        setActiveDocsDoc(null);
        setShowSettings(false);
        setShowProfileSelector(false);
        setSelectedPersonId(null);
        setSelectedDetailsItem(null);
        setDetailsData(null);
        setIsSearchOpen(false);
        setSharedListSlug(route.slug);
        return;
      }

      if (route.kind === 'search') {
        setPlayingMedia(null);
        setPlayingEpisode(null);
        setActiveLegalDoc(null);
        setActiveDocsDoc(null);
        setShowSettings(false);
        setShowProfileSelector(false);
        setSelectedPersonId(null);
        setSelectedDetailsItem(null);
        setDetailsData(null);
        setSharedListSlug(null);
        setActiveTab('home');
        setIsSearchOpen(true);
        setSearchQuery(route.query);
        return;
      }

      if (route.kind === 'details') {
        setPlayingMedia(null);
        setPlayingEpisode(null);
        setActiveLegalDoc(null);
        setShowSettings(false);
        setShowProfileSelector(false);
        setSelectedPersonId(null);

        const cached = state?.media || getCachedMediaSnapshot(route.provider, route.id);
        const alreadyLoaded =
          selectedDetailsItem?.id === route.id &&
          (selectedDetailsItem?.provider || 'tmdb') === route.provider &&
          detailsData?.id === route.id;
        if (!alreadyLoaded) {
          const target: MediaItem = cached
            ? { ...cached }
            : {
                id: route.id,
                provider: route.provider || 'tmdb',
                type: route.mediaType,
                title: '',
                poster: '',
              };
          void loadDetailsTarget(target);
        }
        return;
      }

      if (route.kind === 'watch') {
        setActiveLegalDoc(null);
        setShowSettings(false);
        setShowProfileSelector(false);

        const cached = state?.media || getCachedMediaSnapshot(route.provider, route.id);
        const target: MediaItem = cached
          ? { ...cached }
          : {
              id: route.id,
              provider: route.provider || 'tmdb',
              type: route.mediaType,
              title: '',
              poster: '',
            };
        const ep: Episode | null =
          state?.episode ??
          (route.season !== undefined || route.episode !== undefined
            ? {
                id: `${route.id}-s${route.season ?? 1}e${route.episode ?? 1}`,
                title: '',
                seasonNumber: route.season,
                episodeNumber: route.episode,
                number: route.episode ?? 1,
              }
            : null);
        void startPlayback(target, ep);
        return;
      }

      if (route.kind === 'person') {
        setPlayingMedia(null);
        setPlayingEpisode(null);
        setActiveLegalDoc(null);
        setShowSettings(false);
        setShowProfileSelector(false);
        setSelectedPersonId(route.personId);
        return;
      }

      if (route.kind === 'settings') {
        setPlayingMedia(null);
        setPlayingEpisode(null);
        setActiveLegalDoc(null);
        setShowProfileSelector(false);
        setShowSettings(true);
        return;
      }

      if (route.kind === 'legal') {
        setPlayingMedia(null);
        setPlayingEpisode(null);
        setShowSettings(false);
        setShowProfileSelector(false);
        setActiveDocsDoc(null);
        setActiveLegalDoc(route.doc);
        return;
      }

      if (route.kind === 'docs') {
        setPlayingMedia(null);
        setPlayingEpisode(null);
        setShowSettings(false);
        setShowProfileSelector(false);
        setActiveLegalDoc(null);
        setActiveDocsDoc(route.doc);
        return;
      }

      if (route.kind === 'profiles') {
        setPlayingMedia(null);
        setPlayingEpisode(null);
        setShowSettings(false);
        setActiveLegalDoc(null);
        setActiveDocsDoc(null);
        setShowProfileSelector(true);
      }
    },
    [selectedDetailsItem, detailsData, loadDetailsTarget, startPlayback]
  );

  // Restore deep-linked URL (or visitor pending shared list) once user is authenticated and a profile is active
  useEffect(() => {
    if (!isSignedIn || !activeProfile || didApplyInitialRouteRef.current) return;
    didApplyInitialRouteRef.current = true;
    const targetRoute = pendingSharedSlugRef.current
      ? ({ kind: 'sharedList', slug: pendingSharedSlugRef.current } as AppRoute)
      : initialRouteRef.current;
    pendingSharedSlugRef.current = null;
    if (targetRoute.kind !== 'home' || targetRoute.category !== 'all') {
      // Normalize legacy hash URLs to clean paths without adding a history step
      replaceAppRoute(targetRoute);
      applyRouteFromBrowser(targetRoute, (window.history.state as InvenioHistoryState | null) ?? null);
    }
  }, [isSignedIn, activeProfile, applyRouteFromBrowser]);

  // Listen to browser Back / Forward buttons (supports both signed-in and visitor funnel routes)
  useEffect(() => {
    const onPopState = (event: PopStateEvent) => {
      const route = parseLocationToRoute(window.location);
      const st = (event.state as InvenioHistoryState | null) ?? null;
      if (!isSignedIn || !activeProfile) {
        if (route.kind === 'docs') {
          setActiveDocsDoc(route.doc);
        } else if (route.kind === 'sharedList') {
          setActiveDocsDoc(null);
          setVisitorForceAuth(false);
          setSelectedDetailsItem(null);
          setDetailsData(null);
          setSharedListSlug(route.slug);
        } else if (route.kind === 'details' && sharedListSlug) {
          setActiveDocsDoc(null);
          setVisitorForceAuth(false);
          applyRouteFromBrowser(route, st);
        } else if (route.kind === 'home') {
          setActiveDocsDoc(null);
        }
        return;
      }
      applyRouteFromBrowser(route, st);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [isSignedIn, activeProfile, sharedListSlug, applyRouteFromBrowser]);

  // Keep document title, meta description, canonical URL, OpenGraph, and JSON-LD synced with the active screen
  useEffect(() => {
    if (playingMedia?.title) {
      updateDocumentSeo({
        title: `Watching ${playingMedia.title} — INVENIO`,
        description: playingMedia.overview || DEFAULT_DESCRIPTION,
        robots: 'noindex, follow',
        ogImage: playingMedia.backdrop || playingMedia.banner || playingMedia.poster,
      });
    } else if (activeLegalDoc) {
      const legalDoc = LEGAL_DOCUMENTS[activeLegalDoc];
      updateDocumentSeo({
        title: `${legalDoc?.title || 'Legal'} — INVENIO`,
        description: legalDoc?.subtitle || DEFAULT_DESCRIPTION,
        canonicalPath: `/legal/${activeLegalDoc}`,
        robots: 'index, follow',
      });
    } else if (activeDocsDoc) {
      const doc = DOCS_DOCUMENTS[activeDocsDoc];
      updateDocumentSeo({
        title: `${doc?.title || 'Documentation'} — INVENIO`,
        description: doc?.subtitle || DEFAULT_DESCRIPTION,
        canonicalPath: `/docs/${activeDocsDoc}`,
        robots: 'index, follow',
      });
    } else if (showSettings) {
      updateDocumentSeo({
        title: 'Settings — INVENIO',
        canonicalPath: '/settings',
        robots: 'noindex, nofollow',
      });
    } else if (showProfileSelector) {
      updateDocumentSeo({
        title: 'Profiles — INVENIO',
        canonicalPath: '/profiles',
        robots: 'noindex, nofollow',
      });
    } else if (selectedPersonId) {
      updateDocumentSeo({
        title: 'Credits & Filmography — INVENIO',
        canonicalPath: `/person/${encodeURIComponent(String(selectedPersonId))}`,
        ogType: 'profile',
      });
    } else if (detailsData || selectedDetailsItem) {
      const target = detailsData || selectedDetailsItem;
      const mediaSeg = target?.type === 'series' ? 'tv' : 'movie';
      const titleText = target?.title ? `${target.title}${target.year ? ` (${target.year})` : ''} — Stream & Details | INVENIO` : DEFAULT_TITLE;
      updateDocumentSeo({
        title: titleText,
        description: target?.overview || detailsData?.description || DEFAULT_DESCRIPTION,
        canonicalPath: target?.id ? `/${mediaSeg}/${encodeURIComponent(target.id)}/details` : '/',
        ogType: mediaSeg === 'tv' ? 'video.tv_show' : 'video.movie',
        ogImage: target?.backdrop || target?.banner || target?.poster,
      });
    } else if (sharedListSlug) {
      updateDocumentSeo({
        title: 'Shared Collection — INVENIO',
        description: 'Browse curated movies and series shared via INVENIO Dynamic Custom Lists.',
        canonicalPath: `/l/${encodeURIComponent(sharedListSlug)}`,
      });
    } else if (isSearchOpen) {
      updateDocumentSeo({
        title: searchQuery.trim() ? `Search "${searchQuery.trim()}" — INVENIO` : 'Search Movies, TV Series & Cast | INVENIO',
        description: 'Search trending movies, TV series, collections, and actors on INVENIO.',
        canonicalPath: '/search',
        robots: 'noindex, follow',
      });
    } else if (activeTab === 'live') {
      updateDocumentSeo({
        title: 'Live TV — Channels & Live Sports | INVENIO',
        description: 'Watch free live FAST channels, news, entertainment, kids TV, and live sports scoreboards on INVENIO.',
        canonicalPath: '/live',
      });
    } else if (activeTab === 'watchlist') {
      updateDocumentSeo({
        title: 'Watchlist — INVENIO',
        canonicalPath: '/watchlist',
        robots: 'noindex, nofollow',
      });
    } else if (selectedCategory === 'movie') {
      updateDocumentSeo({
        title: 'Movies — Watch Trending & Popular Films | INVENIO',
        description: 'Explore trending movies, top-rated cinema, action blockbusters, and regional film collections on INVENIO.',
        canonicalPath: '/movies',
      });
    } else if (selectedCategory === 'series') {
      updateDocumentSeo({
        title: 'TV Series — Stream Trending Shows & Seasons | INVENIO',
        description: 'Browse trending TV series, binge-worthy dramas, anime, and full episode guides on INVENIO.',
        canonicalPath: '/tv',
      });
    } else {
      updateDocumentSeo({
        title: DEFAULT_TITLE,
        description: DEFAULT_DESCRIPTION,
        canonicalPath: '/',
      });
    }
  }, [
    playingMedia,
    activeLegalDoc,
    activeDocsDoc,
    showSettings,
    showProfileSelector,
    selectedPersonId,
    detailsData,
    selectedDetailsItem,
    sharedListSlug,
    isSearchOpen,
    searchQuery,
    activeTab,
    selectedCategory,
  ]);

  // Navigation helpers
  const navigateBackOrFallback = (fallbackReset: () => void, fallbackRoute: AppRoute = { kind: 'home', category: 'all' }) => {
    if (getHistoryIdx() > 0) {
      window.history.back();
    } else {
      fallbackReset();
      pushAppRoute(fallbackRoute);
    }
  };

  const handleDockNavigate = (target: 'home' | 'search' | 'watchlist' | 'live') => {
    setPlayingMedia(null);
    setPlayingEpisode(null);
    setSelectedDetailsItem(null);
    setDetailsData(null);
    setSelectedPersonId(null);
    setShowSettings(false);
    setActiveLegalDoc(null);
    setActiveDocsDoc(null);
    setShowProfileSelector(false);
    setSharedListSlug(null);
    pendingSharedSlugRef.current = null;

    if (target === 'home') {
      setActiveTab('home');
      setSelectedCategory('all');
      setIsSearchOpen(false);
      setSearchQuery('');
      pushAppRoute({ kind: 'home', category: 'all' });
    } else if (target === 'search') {
      setActiveTab('home');
      setIsSearchOpen(true);
      pushAppRoute({ kind: 'search', query: searchQuery });
    } else if (target === 'watchlist') {
      setActiveTab('watchlist');
      setIsSearchOpen(false);
      pushAppRoute({ kind: 'watchlist' });
    } else if (target === 'live') {
      setActiveTab('live');
      setIsSearchOpen(false);
      pushAppRoute({ kind: 'live' });
    }
  };

  const handleSelectCategory = (category: string) => {
    if (category === 'all' && selectedCategory !== 'all' && getHistoryIdx() > 0) {
      window.history.back();
      return;
    }
    setSelectedCategory(category);
    pushAppRoute({ kind: 'home', category });
  };

  const handleSearchQueryChange = (q: string) => {
    setSearchQuery(q);
    if (isSearchOpen) {
      replaceAppRoute({ kind: 'search', query: q });
    }
  };

  const handleOpenPerson = (personId: string | number) => {
    setSelectedPersonId(personId);
    pushAppRoute({ kind: 'person', personId: String(personId) });
  };

  const handleOpenSettings = () => {
    setShowSettings(true);
    pushAppRoute({ kind: 'settings' });
  };

  const handleOpenLegal = (doc: LegalDocId) => {
    setActiveDocsDoc(null);
    setActiveLegalDoc(doc);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
      if (document.documentElement) document.documentElement.scrollTop = 0;
      if (document.body) document.body.scrollTop = 0;
    }
    pushAppRoute({ kind: 'legal', doc });
  };

  const handleOpenDocs = (doc: DocsDocId) => {
    setActiveLegalDoc(null);
    setActiveDocsDoc(doc);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
      if (document.documentElement) document.documentElement.scrollTop = 0;
      if (document.body) document.body.scrollTop = 0;
    }
    pushAppRoute({ kind: 'docs', doc });
  };

  const handleOpenProfileSelector = () => {
    setShowProfileSelector(true);
    pushAppRoute({ kind: 'profiles' });
  };

  // Switch Season handler
  const handleSwitchSeason = async (seasonNum: number) => {
    if (!selectedDetailsItem) return;
    setIsLoadingDetails(true);
    try {
      const data = await fetchDetails(selectedDetailsItem.provider, selectedDetailsItem.id, seasonNum);
      setDetailsData(data);
    } catch (e) {
      console.warn('Failed to switch season:', e);
    } finally {
      setIsLoadingDetails(false);
    }
  };

  const startVisitorSignIn = () => {
    if (sharedListSlug) {
      pendingSharedSlugRef.current = sharedListSlug;
    }
    setSelectedDetailsItem(null);
    setDetailsData(null);
    setVisitorForceAuth(true);
  };

  // Auth gate is fail-closed: only a live Clerk session grants access to account surfaces.
  // Public shared list links (/l/<slug>) allow frictionless visitor browsing of the list
  // and limited title details (trailers/info) without a login wall.
  const authenticated = Boolean(isSignedIn);

  // Auth / Visitor Funnel check
  if (!authenticated) {
    if (activeDocsDoc) {
      return (
        <DocsPage
          key={`app-visitor-docs-${activeDocsDoc}`}
          activeDoc={activeDocsDoc}
          onSelectDoc={(doc) => {
            setActiveDocsDoc(doc);
            replaceAppRoute({ kind: 'docs', doc });
          }}
          onBack={() =>
            navigateBackOrFallback(() => setActiveDocsDoc(null), { kind: 'home', category: 'all' })
          }
        />
      );
    }

    if (sharedListSlug && !visitorForceAuth) {
      if (selectedDetailsItem) {
        return (
          <div className="min-h-screen bg-black text-white">
            <DetailsRoute
              details={detailsData}
              loading={isLoadingDetails}
              onClose={() =>
                navigateBackOrFallback(
                  () => {
                    setSelectedDetailsItem(null);
                    setDetailsData(null);
                  },
                  { kind: 'sharedList', slug: sharedListSlug }
                )
              }
              onPlay={startVisitorSignIn}
              onOpenDetails={handleOpenDetails}
              onOpenPerson={startVisitorSignIn}
              onToggleWatchlist={startVisitorSignIn}
              isInWatchlist={false}
              isInWatchlistFn={() => false}
              onSwitchSeason={handleSwitchSeason}
              audience={audience}
              profileId={null}
              lists={[]}
              isVisitorMode={true}
              onVisitorSignIn={startVisitorSignIn}
            />
          </div>
        );
      }

      return (
        <PublicListRoute
          slug={sharedListSlug}
          isAuthenticated={false}
          onOpenTitle={(item) => void handleOpenDetails(item)}
          onSignInPrompt={startVisitorSignIn}
          onSelectSharedSlug={(slug) => {
            setSharedListSlug(slug);
            pushAppRoute({ kind: 'sharedList', slug });
          }}
        />
      );
    }

    return (
      <>
        <AuthScreen
          onSuccess={() => {
            setVisitorForceAuth(false);
            setActiveProfileState(getActiveProfile());
          }}
        />
        {visitorForceAuth && sharedListSlug && (
          <button
            type="button"
            onClick={() => {
              setVisitorForceAuth(false);
              replaceAppRoute({ kind: 'sharedList', slug: sharedListSlug });
            }}
            className="fixed bottom-5 left-5 z-[110] px-4 py-2.5 rounded-full bg-slate-900/95 hover:bg-slate-800 text-white text-xs font-bold shadow-xl border border-white/15 backdrop-blur-md transition-all cursor-pointer"
          >
            ← Back to shared list
          </button>
        )}
      </>
    );
  }

  // Wait for cloud hydration before showing ProfileGate so a fresh device never flashes 0 profiles
  if (!activeProfile) {
    if (isHydratingCloud) {
      return (
        <div className="fixed inset-0 bg-black flex flex-col items-center justify-center gap-3">
          <LoaderOne size="lg" />
        </div>
      );
    }
    return (
      <ProfileGate
        activeProfile={null}
        onSelectProfile={handleSelectProfile}
        syncError={hydrationError}
        onRetrySync={() => {
          setHydrationError(null);
          setHydrationAttempt((n) => n + 1);
        }}
      />
    );
  }

  // Active Fullscreen Video Player View
  if (playingMedia) {
    return (
      <PlayerRoute
        media={playingMedia}
        streams={streams}
        isLoadingStreams={isLoadingStreams}
        initialEpisode={playingEpisode}
        audience={audience}
        onSwitchLiveChannel={(ch) => {
          const nextMedia: MediaItem = {
            id: ch.id,
            provider: 'live',
            title: ch.name,
            poster: ch.logo || '',
            logo: ch.logo || '',
            type: 'movie',
          };
          setPlayingMedia(nextMedia);
          replaceAppRoute(
            { kind: 'watch', mediaType: 'movie', provider: 'live', id: ch.id },
            { media: nextMedia }
          );
        }}
        onBack={() =>
          navigateBackOrFallback(
            () => {
              setPlayingMedia(null);
              setPlayingEpisode(null);
            },
            playingMedia.provider === 'live' ? { kind: 'live' } : { kind: 'home', category: 'all' }
          )
        }
        profileId={activeProfile?.id ?? null}
      />
    );
  }

  if (activeLegalDoc) {
    return (
      <LegalPage
        key={`app-legal-screen-${activeLegalDoc}`}
        activeDoc={activeLegalDoc}
        onSelectDoc={(doc) => {
          setActiveLegalDoc(doc);
          replaceAppRoute({ kind: 'legal', doc });
        }}
        onBack={() => navigateBackOrFallback(() => setActiveLegalDoc(null))}
      />
    );
  }

  // Keep underlying views/modals mounted while reading DocsPage so draft list names stay preserved on Back
  const docsOverlay = activeDocsDoc ? (
    <div key={`docs-overlay-${activeDocsDoc}`} className="fixed inset-0 z-[10050] bg-[#000000] overflow-y-auto antialiased">
      <DocsPage
        activeDoc={activeDocsDoc}
        onSelectDoc={(doc) => {
          setActiveDocsDoc(doc);
          replaceAppRoute({ kind: 'docs', doc });
        }}
        onBack={() => navigateBackOrFallback(() => setActiveDocsDoc(null))}
      />
    </div>
  ) : null;

  if (
    sharedListSlug &&
    !selectedDetailsItem &&
    !isSearchOpen &&
    !selectedPersonId &&
    !showSettings &&
    !showProfileSelector &&
    !activeDocsDoc
  ) {
    return (
      <PublicListRoute
        slug={sharedListSlug}
        isAuthenticated={true}
        viewerProfileId={activeProfile.id}
        viewerIsKids={Boolean(activeProfile.isKids)}
        onOpenTitle={handleOpenDetails}
        onSignInPrompt={() => {}}
        onNavigateHome={() => handleDockNavigate('home')}
        onSelectSharedSlug={(slug) => {
          setSharedListSlug(slug);
          pushAppRoute({ kind: 'sharedList', slug });
        }}
        onAfterRemixToActiveProfile={() => void refreshLists()}
      />
    );
  }

  return (
    <DocsNavContext.Provider value={{ openDocs: handleOpenDocs }}>
      <Layout
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        searchQuery={searchQuery}
        setSearchQuery={handleSearchQueryChange}
        isSearchOpen={isSearchOpen}
        setIsSearchOpen={setIsSearchOpen}
        watchlistCount={visibleWatchlist.length}
        onOpenDetails={handleOpenDetails}
        onPlay={handlePlayMedia}
        activeProfile={activeProfile}
        audience={audience}
        onOpenProfileSelector={handleOpenProfileSelector}
        onOpenSettings={handleOpenSettings}
        onOpenLegal={handleOpenLegal}
        onOpenDocs={handleOpenDocs}
        onNavigate={handleDockNavigate}
        onSelectTvShows={() => {
          setPlayingMedia(null);
          setSelectedDetailsItem(null);
          setIsSearchOpen(false);
          setSharedListSlug(null);
          setActiveTab('home');
          setSelectedCategory('series');
          pushAppRoute({ kind: 'home', category: 'series' });
        }}
        selectedCategory={selectedCategory}
        showTopTabBar={!selectedDetailsItem}
        glassBackground={selectedCategory === 'movie' || selectedCategory === 'series' || !!selectedDetailsItem}
      >
        {selectedDetailsItem ? (
          <DetailsRoute
            details={detailsData}
            loading={isLoadingDetails}
            onClose={() =>
              navigateBackOrFallback(
                () => {
                  setSelectedDetailsItem(null);
                  setDetailsData(null);
                },
                sharedListSlug ? { kind: 'sharedList', slug: sharedListSlug } : { kind: 'home', category: 'all' }
              )
            }
            onPlay={handlePlayMedia}
            onOpenDetails={handleOpenDetails}
            onOpenPerson={handleOpenPerson}
            onToggleWatchlist={toggleWatchlist}
            isInWatchlist={selectedDetailsItem ? isInWatchlist(selectedDetailsItem.id) : false}
            isInWatchlistFn={isInWatchlist}
            onSwitchSeason={handleSwitchSeason}
            audience={audience}
            profileId={activeProfile?.id ?? null}
            lists={lists}
            createNewList={createNewList}
            addItemToListById={addItemToListById}
            deleteListById={deleteListById}
            renameListById={renameListById}
          />
        ) : isSearchOpen ? (
          <SearchRoute
            query={searchQuery}
            items={items}
            loading={loading}
            loadingMore={loadingMore}
            hasMore={hasMore}
            onLoadMore={loadMore}
            contentType={searchContentType}
            onContentTypeChange={setSearchContentType}
            onPlay={handlePlayMedia}
            onOpenDetails={handleOpenDetails}
            onToggleWatchlist={toggleWatchlist}
            isInWatchlist={isInWatchlist}
            audience={audience}
            onSearchChange={handleSearchQueryChange}
            onClose={() => navigateBackOrFallback(() => setIsSearchOpen(false))}
          />
        ) : activeTab === 'live' ? (
          <LiveRoute
            audience={audience}
            profileId={activeProfile?.id ?? null}
            initialCategory={liveRouteParams.category}
            initialLeague={liveRouteParams.league}
            onPlayChannel={(media) => void handlePlayMedia(media)}
            onRouteStateChange={(st) => {
              setLiveRouteParams(st);
              replaceAppRoute({ kind: 'live', category: st.category, league: st.league });
            }}
          />
        ) : activeTab === 'watchlist' ? (
          <WatchlistRoute
            watchlist={visibleWatchlist}
            profileName={activeProfile.name}
            profileAvatar={activeProfile.avatar}
            isKids={Boolean(activeProfile.isKids)}
            activeProfileId={activeProfile.id}
            onPlay={handlePlayMedia}
            onOpenDetails={handleOpenDetails}
            onToggleWatchlist={toggleWatchlist}
            isInWatchlist={isInWatchlist}
            lists={lists}
            listsLoading={listsLoading}
            getItemsInList={getItemsInList}
            createNewList={createNewList}
            setListVisibility={setListVisibility}
            deleteListById={deleteListById}
            renameListById={renameListById}
            removeItemFromListById={removeItemFromListById}
            reorderListItemsById={reorderListItemsById}
            refreshListStatsById={refreshListStatsById}
            onOpenSharedSlug={(slug) => {
              setSharedListSlug(slug);
              pushAppRoute({ kind: 'sharedList', slug });
            }}
          />
        ) : (
          <HomeRoute
            items={items}
            loading={loading}
            loadingMore={loadingMore}
            selectedProvider={selectedCategory}
            onSelectProvider={handleSelectCategory}
            audience={audience}
            onPlay={handlePlayMedia}
            onOpenDetails={handleOpenDetails}
            onToggleWatchlist={toggleWatchlist}
            isInWatchlist={isInWatchlist}
            continueWatching={visibleContinueWatching}
            onRemoveContinueWatching={handleRemoveContinueWatching}
            profileId={activeProfile?.id ?? null}
            contentLanguages={contentLanguages}
            countryIso={contentCountryISO}
            settingsVersion={settingsVersion}
            homeMode={homeMode}
            onHomeModeChange={(nextMode) => {
              setHomeMode(nextMode);
              if (selectedCategory !== 'all') {
                setSelectedCategory('all');
                replaceAppRoute({ kind: 'home', category: 'all' });
              }
            }}
          />
        )}
      </Layout>

      {selectedPersonId && (
        <PersonRoute
          personId={selectedPersonId}
          onClose={() => navigateBackOrFallback(() => setSelectedPersonId(null))}
          onOpenDetails={handleOpenDetails}
          onPlay={handlePlayMedia}
        />
      )}

      {showProfileSelector && (
        <ProfileGate
          activeProfile={activeProfile}
          onSelectProfile={handleSelectProfile}
          onClose={() => navigateBackOrFallback(() => setShowProfileSelector(false))}
          dismissible
        />
      )}

      {showSettings && (
        <PlatformSettingsScreen
          onClose={() => navigateBackOrFallback(() => setShowSettings(false))}
        />
      )}

      {docsOverlay}
    </DocsNavContext.Provider>
  );
}

export default App;
