import React, { useState, useEffect, useMemo } from 'react';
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
import type { LegalDocId } from './lib/legalContent.js';
import { filterForAudience } from './lib/maturity.js';
import { getSettings, getContentLanguageISO, getContentCountryISO, subscribeToSettings } from './lib/settings.js';
import { runMigrationIfNeeded } from './lib/migrateToCloud.js';
import { hydrateFromCloud } from './lib/hydrateFromCloud.js';
import { buildBingeapiFallback } from './lib/embedFallback.js';
import { useAnalytics } from './hooks/useAnalytics.js';
import {
  getActiveProfile,
  getAudience,
  getCloudToken,
  setActiveProfile,
  setCloudTokenProvider,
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

  // Drop the in-memory profile when the Clerk session ends so a signed-out
  // (or account-switched) session can never keep using the previous account's
  // profile surface.
  useEffect(() => {
    if (authReady && !isSignedIn) {
      setActiveProfileState(null);
    }
  }, [authReady, isSignedIn]);

  // One-time migration of localStorage state + cloud hydration into Neon.
  useEffect(() => {
    if (!authReady || !isSignedIn) {
      setCloudTokenProvider(null);
      return;
    }
    let cancelled = false;
    const getToken = async (): Promise<string | null> => {
      try {
        const t = await clerkGetToken();
        if (t) return t;
      } catch { /* fall through */ }
      try {
        return (await clerk.session?.getToken()) ?? null;
      } catch {
        return null;
      }
    };
    const getTokenWithRetry = async (): Promise<string | null> => {
      for (let i = 0; i < 6; i++) {
        if (cancelled) return null;
        const t = await getToken();
        if (t) return t;
        await new Promise((r) => setTimeout(r, 250));
      }
      return null;
    };
    setCloudTokenProvider(getToken);
    (async () => {
      const token = await getTokenWithRetry();
      if (cancelled || !token) return;
      await runMigrationIfNeeded(isSignedIn, clerk.user, async () => token);
      await hydrateFromCloud(async () => token);
      if (cancelled) return;
      // refresh React state from hydrated cache
      setActiveProfileState(getActiveProfile());
    })();
    return () => {
      cancelled = true;
      setCloudTokenProvider(null);
    };
  }, [authReady, isSignedIn, clerk, clerkGetToken]);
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
  // write reaches the database even if the tab is closed immediately after.
  useEffect(() => {
    const flush = () => flushCloudSync();
    window.addEventListener('pagehide', flush);
    return () => window.removeEventListener('pagehide', flush);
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
    setActiveProfileState(profile);
    setActiveProfile(profile);
    // Switching profiles resets the whole surface: no leaking between accounts.
    setActiveTab('home');
    setSelectedCategory('all');
    setSearchQuery('');
    setSelectedDetailsItem(null);
    setDetailsData(null);
    setSelectedPersonId(null);
    setPlayingMedia(null);
    setStreams([]);
    setIsLoadingStreams(false);
    setShowProfileSelector(false);
    window.scrollTo({ top: 0 });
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

  // Play handler
  const handlePlayMedia = async (media: MediaItem, episode?: Episode) => {
    setPlayingMedia(media);
    setPlayingEpisode(episode || null);
    setStreams([]);
    setIsLoadingStreams(true);

    // Used both when the API returns no streams and when the request throws.
    const useFallback = (): boolean => {
      const fallback = buildBingeapiFallback(media, episode);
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

  // Details handler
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

    setSelectedDetailsItem(targetMedia);
    setIsLoadingDetails(true);
    setDetailsData(null);

    try {
      const data = await fetchDetails(targetMedia.provider, targetMedia.id);
      setDetailsData(data);
    } catch (e) {
      setDetailsData(targetMedia as MediaDetails);
    } finally {
      setIsLoadingDetails(false);
    }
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

  // Full-screen black profile gate whenever no profile is active
  if (!activeProfile) {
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
        onBack={() => {
          setPlayingMedia(null);
          setPlayingEpisode(null);
        }}
        profileId={activeProfile?.id ?? null}
      />
    );
  }

  if (activeLegalDoc) {
    return (
      <LegalPage
        activeDoc={activeLegalDoc}
        onSelectDoc={setActiveLegalDoc}
        onBack={() => setActiveLegalDoc(null)}
      />
    );
  }

  return (
    <>
      <Layout
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        isSearchOpen={isSearchOpen}
        setIsSearchOpen={setIsSearchOpen}
        watchlistCount={visibleWatchlist.length}
        onOpenDetails={handleOpenDetails}
        onPlay={handlePlayMedia}
        activeProfile={activeProfile}
        audience={audience}
        onOpenProfileSelector={() => setShowProfileSelector(true)}
        onOpenSettings={() => setShowSettings(true)}
        onOpenLegal={setActiveLegalDoc}
        glassBackground={selectedCategory === 'movie' || selectedCategory === 'series' || !!selectedDetailsItem}
      >
        {selectedDetailsItem ? (
          <DetailsRoute
            details={detailsData}
            loading={isLoadingDetails}
            onClose={() => {
              setSelectedDetailsItem(null);
              setDetailsData(null);
            }}
            onPlay={handlePlayMedia}
            onOpenDetails={handleOpenDetails}
            onOpenPerson={(personId) => setSelectedPersonId(personId)}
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
            onSearchChange={setSearchQuery}
            onClose={() => setIsSearchOpen(false)}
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
            onSelectProvider={setSelectedCategory}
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
          onClose={() => setSelectedPersonId(null)}
          onOpenDetails={(media) => {
            handleOpenDetails(media);
          }}
          onPlay={handlePlayMedia}
        />
      )}

      {showProfileSelector && (
        <ProfileGate
          activeProfile={activeProfile}
          onSelectProfile={handleSelectProfile}
          onClose={() => setShowProfileSelector(false)}
          dismissible
        />
      )}

      {showSettings && (
        <PlatformSettingsScreen
          onClose={() => setShowSettings(false)}
        />
      )}
    </>
  );
}

export default App;
