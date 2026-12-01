import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useUser, useAuth, useClerk } from '@clerk/react';
import { Layout } from './components/Layout.js';
import { HomeRoute } from './routes/Home.js';
import { SearchRoute } from './routes/Search.js';
import { DetailsRoute } from './routes/Details.js';
import { PlayerRoute } from './routes/Player.js';
import { WatchlistRoute } from './routes/Watchlist.js';
import { PersonRoute } from './routes/Person.js';
import { useSearch } from './hooks/useSearch.js';
import { useProfileCollections } from './hooks/useProfileCollections.js';
import { fetchDetails, fetchStreams, fetchCollectionDetails } from './lib/api.js';
import { ProfileGate } from './components/ProfileGate.js';
import { PlatformSettingsScreen } from './components/PlatformSettingsScreen.js';
import { AuthScreen } from './components/AuthScreen.js';
import { LegalPage } from './components/LegalPage.js';
import { LEGAL_DOCUMENTS, type LegalDocId } from './lib/legalContent.js';
import { updateDocumentSeo, DEFAULT_TITLE, DEFAULT_DESCRIPTION } from './lib/seo.js';
import { filterForAudience } from './lib/maturity.js';
import { getSettings, getContentLanguageISO, getContentCountryISO, subscribeToSettings } from './lib/settings.js';
import { runMigrationIfNeeded } from './lib/migrateToCloud.js';
import { hydrateFromCloud } from './lib/hydrateFromCloud.js';
import { buildBingeapiFallback } from './lib/embedFallback.js';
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
  getCloudToken,
  setActiveProfile,
  setCloudHydrated,
  setCloudTokenProvider,
  subscribeToProfiles,
  flushCloudSync,
  getProfileData,
  saveProfileData,
  type Profile,
} from './lib/profiles.js';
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

  const [activeTab, setActiveTab] = useState<string>('home');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isSearchOpen, setIsSearchOpen] = useState<boolean>(false);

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

  const clerkRef = useRef(clerk);
  clerkRef.current = clerk;
  const clerkGetTokenRef = useRef(clerkGetToken);
  clerkGetTokenRef.current = clerkGetToken;
  const clerkUserId = clerk.user?.id ?? null;

  // Drop the in-memory profile when the Clerk session ends so a signed-out
  // (or account-switched) session can never keep using the previous account's
  // profile surface.
  useEffect(() => {
    if (authReady && !isSignedIn) {
      setActiveProfileState(null);
      setIsHydratingCloud(false);
      setCloudHydrated(false);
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
      return;
    }
    let cancelled = false;
    setIsHydratingCloud(true);

    const getToken = async (): Promise<string | null> => {
      try {
        const t = await clerkGetTokenRef.current();
        if (t) return t;
      } catch { /* fall through */ }
      try {
        return (await clerkRef.current.session?.getToken()) ?? null;
      } catch {
        return null;
      }
    };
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
        if (cancelled || !token) return;
        // Hydrate cloud state FIRST so a new device / post-sign-out session loads
        // existing cloud profiles before any local-to-cloud migration check runs.
        await hydrateFromCloud(async () => token);
        if (cancelled) return;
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
  }, [authReady, isSignedIn, clerkUserId]);
  const [showSettings, setShowSettings] = useState<boolean>(false);
  const [activeLegalDoc, setActiveLegalDoc] = useState<LegalDocId | null>(null);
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

  const { items, loading, loadingMore, hasMore, loadMore } = useSearch(
    searchQuery,
    selectedCategory,
    audience,
    contentLanguages,
    contentCountryISO
  );
  const { watchlist, continueWatching, isInWatchlist, toggleWatchlist, lists, createNewList, addItemToListById, deleteListById, renameListById, removeItemFromListById, getItemsInList } = useProfileCollections(activeProfile?.id);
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
      setShowProfileSelector(false);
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
      setIsLoadingStreams(true);

      // Used both when the API returns no streams and when the request throws.
      const useFallback = (): boolean => {
        const fallback = buildBingeapiFallback(media, episode || undefined);
        if (!fallback) return false;
        console.warn('Using direct BingeAPI embed fallback');
        setStreams([fallback]);
        return true;
      };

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
      const token = await getCloudToken();
      if (!token) return;
      const res = await fetch('/api/continue-watching', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          profileId,
          mediaId: item.id,
          episodeId: episodeId ?? '',
          watched: true,
        }),
      });
      if (!res.ok) console.warn(`Failed to remove continue watching from DB (${res.status})`);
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
        setShowSettings(false);
        setShowProfileSelector(false);
        setSelectedPersonId(null);
        setSelectedDetailsItem(null);
        setDetailsData(null);
        setIsSearchOpen(false);
        setActiveTab('home');
        setSelectedCategory(route.category || 'all');
        return;
      }

      if (route.kind === 'watchlist') {
        setPlayingMedia(null);
        setPlayingEpisode(null);
        setActiveLegalDoc(null);
        setShowSettings(false);
        setShowProfileSelector(false);
        setSelectedPersonId(null);
        setSelectedDetailsItem(null);
        setDetailsData(null);
        setIsSearchOpen(false);
        setActiveTab('watchlist');
        return;
      }

      if (route.kind === 'search') {
        setPlayingMedia(null);
        setPlayingEpisode(null);
        setActiveLegalDoc(null);
        setShowSettings(false);
        setShowProfileSelector(false);
        setSelectedPersonId(null);
        setSelectedDetailsItem(null);
        setDetailsData(null);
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
        setActiveLegalDoc(route.doc);
        return;
      }

      if (route.kind === 'profiles') {
        setPlayingMedia(null);
        setPlayingEpisode(null);
        setShowSettings(false);
        setActiveLegalDoc(null);
        setShowProfileSelector(true);
      }
    },
    [selectedDetailsItem, detailsData, loadDetailsTarget, startPlayback]
  );

  // Restore deep-linked URL once user is authenticated and a profile is active
  useEffect(() => {
    if (!isSignedIn || !activeProfile || didApplyInitialRouteRef.current) return;
    didApplyInitialRouteRef.current = true;
    const initial = initialRouteRef.current;
    if (initial.kind !== 'home' || initial.category !== 'all') {
      // Normalize legacy hash URLs to clean paths without adding a history step
      replaceAppRoute(initial);
      applyRouteFromBrowser(initial, (window.history.state as InvenioHistoryState | null) ?? null);
    }
  }, [isSignedIn, activeProfile, applyRouteFromBrowser]);

  // Listen to browser Back / Forward buttons
  useEffect(() => {
    const onPopState = (event: PopStateEvent) => {
      if (!isSignedIn || !activeProfile) return;
      const route = parseLocationToRoute(window.location);
      const st = (event.state as InvenioHistoryState | null) ?? null;
      applyRouteFromBrowser(route, st);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [isSignedIn, activeProfile, applyRouteFromBrowser]);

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
    } else if (isSearchOpen) {
      updateDocumentSeo({
        title: searchQuery.trim() ? `Search "${searchQuery.trim()}" — INVENIO` : 'Search Movies, TV Series & Cast | INVENIO',
        description: 'Search trending movies, TV series, collections, and actors on INVENIO.',
        canonicalPath: '/search',
        robots: 'noindex, follow',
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
    showSettings,
    showProfileSelector,
    selectedPersonId,
    detailsData,
    selectedDetailsItem,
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

  const handleDockNavigate = (target: 'home' | 'search' | 'watchlist') => {
    setPlayingMedia(null);
    setPlayingEpisode(null);
    setSelectedDetailsItem(null);
    setDetailsData(null);
    setSelectedPersonId(null);
    setShowSettings(false);
    setActiveLegalDoc(null);
    setShowProfileSelector(false);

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
    setActiveLegalDoc(doc);
    pushAppRoute({ kind: 'legal', doc });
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

  // Loading state
  if (!isLoaded && !authReady) {
    return (
      <div className="fixed inset-0 bg-black flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-red-600" />
      </div>
    );
  }

  // Auth gate is fail-closed: only a live Clerk session grants access.
  // (A previous localStorage flag, `invenio_local_auth`, was accepted as
  // full authentication and could be set by hand — it is no longer read
  // anywhere. Access also requires Clerk's own session, so clearing site
  // data or signing out always returns here.)
  const authenticated = Boolean(isSignedIn);

  // Auth check
  if (!authenticated) {
    return (
      <AuthScreen
        onSuccess={() => {
          setActiveProfileState(getActiveProfile());
        }}
      />
    );
  }

  // Wait for cloud hydration before showing ProfileGate so a fresh device never flashes 0 profiles
  if (!activeProfile) {
    if (isHydratingCloud) {
      return (
        <div className="fixed inset-0 bg-black flex flex-col items-center justify-center gap-3">
          <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-red-600" />
        </div>
      );
    }
    return <ProfileGate activeProfile={null} onSelectProfile={handleSelectProfile} />;
  }

  // Active Fullscreen Video Player View
  if (playingMedia) {
    return (
      <PlayerRoute
        media={playingMedia}
        streams={streams}
        isLoadingStreams={isLoadingStreams}
        initialEpisode={playingEpisode}
        onBack={() =>
          navigateBackOrFallback(() => {
            setPlayingMedia(null);
            setPlayingEpisode(null);
          })
        }
        profileId={activeProfile?.id ?? null}
      />
    );
  }

  if (activeLegalDoc) {
    return (
      <LegalPage
        activeDoc={activeLegalDoc}
        onSelectDoc={(doc) => {
          setActiveLegalDoc(doc);
          replaceAppRoute({ kind: 'legal', doc });
        }}
        onBack={() => navigateBackOrFallback(() => setActiveLegalDoc(null))}
      />
    );
  }

  return (
    <>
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
        onNavigate={handleDockNavigate}
        glassBackground={selectedCategory === 'movie' || selectedCategory === 'series' || !!selectedDetailsItem}
      >
        {selectedDetailsItem ? (
          <DetailsRoute
            details={detailsData}
            loading={isLoadingDetails}
            onClose={() =>
              navigateBackOrFallback(() => {
                setSelectedDetailsItem(null);
                setDetailsData(null);
              })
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
            onPlay={handlePlayMedia}
            onOpenDetails={handleOpenDetails}
            onToggleWatchlist={toggleWatchlist}
            isInWatchlist={isInWatchlist}
            audience={audience}
            onSearchChange={handleSearchQueryChange}
            onClose={() => navigateBackOrFallback(() => setIsSearchOpen(false))}
          />
        ) : activeTab === 'watchlist' ? (
          <WatchlistRoute
            watchlist={visibleWatchlist}
            profileName={activeProfile.name}
            profileAvatar={activeProfile.avatar}
            onPlay={handlePlayMedia}
            onOpenDetails={handleOpenDetails}
            onToggleWatchlist={toggleWatchlist}
            isInWatchlist={isInWatchlist}
            lists={lists}
            getItemsInList={getItemsInList}
            createNewList={createNewList}
            deleteListById={deleteListById}
            renameListById={renameListById}
            removeItemFromListById={removeItemFromListById}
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
    </>
  );
}

export default App;
