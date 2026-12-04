import React, { useState, useEffect, useRef } from 'react';
import type { Profile } from '../lib/profiles.js';
import type { MediaItem, MaturityAudience } from '../types.js';
import { useTranslation } from '../i18n/index.js';
import type { LegalDocId } from '../lib/legalContent.js';
import type { DocsDocId } from '../lib/docsContent.js';
import { OfflineBanner } from './OfflineBanner.js';
import { SyncStatusBanner } from './SyncStatusBanner.js';
import { HalftoneWordmarkFooter } from './HalftoneWordmarkFooter.js';

interface LayoutProps {
  children: React.ReactNode;
  activeTab: string;
  setActiveTab: (tab: string) => void;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  isSearchOpen: boolean;
  setIsSearchOpen: (open: boolean) => void;
  watchlistCount: number;
  onOpenDetails: (item: MediaItem) => void;
  onPlay: (item: MediaItem) => void;
  activeProfile?: Profile | null;
  audience?: MaturityAudience;
  onOpenProfileSelector?: () => void;
  onOpenSettings?: () => void;
  onOpenLegal?: (doc: LegalDocId) => void;
  onOpenDocs?: (doc: DocsDocId) => void;
  onNavigate?: (target: 'home' | 'search' | 'watchlist' | 'live') => void;
  onSelectTvShows?: () => void;
  selectedCategory?: string;
  showTopTabBar?: boolean;
  glassBackground?: boolean;
}

export const Layout: React.FC<LayoutProps> = ({
  children,
  activeTab,
  setActiveTab,
  searchQuery,
  setSearchQuery,
  isSearchOpen,
  setIsSearchOpen,
  watchlistCount,
  onOpenDetails,
  onPlay,
  activeProfile,
  audience = 'mature',
  onOpenProfileSelector,
  onOpenSettings,
  onOpenLegal,
  onOpenDocs,
  onNavigate,
  onSelectTvShows,
  selectedCategory = 'all',
  showTopTabBar = true,
  glassBackground = false,
}) => {
  const { t } = useTranslation();
  const [isVisible, setIsVisible] = useState(true);
  const [isAtAbsoluteTop, setIsAtAbsoluteTop] = useState(true);
  const lastScrollY = useRef(0);

  // Monitor scrolling to dynamically show/hide the glassy dock
  useEffect(() => {
    const handleScroll = () => {
      const currentScrollY = window.scrollY;
      setIsAtAbsoluteTop(currentScrollY < 10);

      // Ensure we don't hide near the very top of the page
      if (currentScrollY < 60) {
        setIsVisible(true);
        lastScrollY.current = currentScrollY;
        return;
      }

      if (currentScrollY > lastScrollY.current) {
        // Scrolling down -> fade out and transition down
        setIsVisible(false);
      } else {
        // Scrolling up -> fade in and transition up
        setIsVisible(true);
      }
      lastScrollY.current = currentScrollY;
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleScroll);
    };
  }, []);

  return (
    <div className={`min-h-screen text-white flex flex-col font-['Plus_Jakarta_Sans',sans-serif] selection:bg-[#E50914] selection:text-white relative overflow-hidden ${glassBackground ? 'bg-gradient-to-b from-slate-900/40 via-black/60 to-black' : 'bg-[#000000]'}`} data-testid="layout">
      <OfflineBanner />
      <SyncStatusBanner />
      {glassBackground && (
        <>
          <div className="fixed top-[20vh] left-1/4 w-[400px] h-[400px] bg-[#E50914]/10 rounded-full blur-[120px] pointer-events-none mix-blend-screen z-0" />
          <div className="fixed top-[60vh] right-1/4 w-[500px] h-[500px] bg-blue-500/5 rounded-full blur-[140px] pointer-events-none mix-blend-screen z-0" />
        </>
      )}
      {/* Top ambient shadow gradient */}
      <div className="fixed top-0 left-0 right-0 h-28 bg-gradient-to-b from-black/90 to-transparent pointer-events-none z-30" />

      {/* Top Left Floating Brand Logo (Fades out when scrolling, returns only at absolute top, visible ONLY on home screen) */}
      <div 
        className={`fixed top-5 left-6 sm:left-12 z-40 transition-all duration-500 ease-out select-none ${
          isAtAbsoluteTop && activeTab === 'home' && !searchQuery
            ? 'opacity-100 translate-y-0 scale-100 pointer-events-auto'
            : 'opacity-0 -translate-y-6 scale-95 pointer-events-none'
        }`}
      >
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            if (onNavigate) {
              onNavigate('home');
            } else {
              setActiveTab('home');
              setSearchQuery('');
            }
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className="hover:scale-105 transition-transform flex items-center gap-2 sm:gap-2.5 shrink-0"
        >
          <img 
            src="/invenio-logo-CV1SI3oe.png" 
            alt="INVENIO Logo" 
            className="h-7 sm:h-9 object-contain"
          />
          {audience === 'kids' && (
            <img
              src="/kids-logo.png"
              alt="Kids"
              className="h-6 sm:h-8 object-contain select-none"
            />
          )}
        </a>
      </div>



      {/* Floating iOS Glassy Navigation Dock */}
      <nav 
        className={`fixed bottom-5 sm:bottom-8 left-1/2 -translate-x-1/2 z-50 bg-[#121212]/70 backdrop-blur-2xl border border-slate-800/40 px-5 sm:px-7 py-2.5 sm:py-3 rounded-full flex items-center justify-center gap-4.5 sm:gap-9 shadow-[0_12px_40px_rgba(0,0,0,0.85)] transition-all duration-500 ease-out ${
          isVisible 
            ? 'opacity-100 translate-y-0 scale-100 pointer-events-auto' 
            : 'opacity-0 translate-y-16 scale-[0.93] pointer-events-none'
        }`}
        aria-label={t('nav.dock_label')}
      >
        {/* HOME Button */}
        <button
          onClick={() => {
            if (onNavigate) {
              onNavigate('home');
            } else {
              setActiveTab('home');
              setIsSearchOpen(false);
            }
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className={`relative p-2 sm:p-2.5 rounded-full transition-all duration-300 active:scale-90 flex items-center justify-center ${
            activeTab === 'home' && !isSearchOpen
              ? 'text-red-400 bg-red-500/10 scale-110 shadow-inner'
              : 'text-slate-400 hover:text-white hover:bg-white/5'
          }`}
          title={t('nav.home')}
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            fill="currentColor"
            className="w-6 h-6 sm:w-7 sm:h-7 transition-transform"
          >
            <path
              d="M18,21H6c-1.7,0-3-1.3-3-3V8.8c0-1.1,0.6-2.1,1.5-2.6l6-3.3c0.9-0.5,2-0.5,2.9,0l6,3.3c1,0.5,1.5,1.5,1.5,2.6V18C21,19.7,19.7,21,18,21z"
              opacity=".35"
            />
            <path d="M15,21H9v-6c0-1.1,0.9-2,2-2h2c1.1,0,2,0.9,2,2V21z" />
          </svg>
        </button>

        {/* SEARCH Button */}
        <button
          onClick={() => {
            if (onNavigate) {
              onNavigate('search');
            } else {
              setIsSearchOpen(true);
              setActiveTab('home');
            }
          }}
          className={`relative p-2 sm:p-2.5 rounded-full transition-all duration-300 active:scale-90 flex items-center justify-center ${
            isSearchOpen
              ? 'text-red-400 bg-red-500/10 scale-110 shadow-inner'
              : 'text-slate-400 hover:text-white hover:bg-white/5'
          }`}
          title={t('nav.search')}
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            fill="currentColor"
            className="w-6 h-6 sm:w-7 sm:h-7 transition-transform"
          >
            <path d="M21.4,18.6c-0.3-0.3-1.9-1.9-2.8-2.8c-0.7,1.1-1.7,2.1-2.8,2.8c0.9,0.9,2.5,2.5,2.8,2.8c0.8,0.8,2,0.8,2.8,0C22.2,20.6,22.2,19.4,21.4,18.6z" />
            <path d="M11,2c5,0,9,4,9,9c0,1.8-0.5,3.4-1.4,4.8l-0.3,2.5l-2.5,0.3c-1.4,0.9-3.1,1.5-4.9,1.5c-5,0-9-4-9-9S6,2,11,2z" opacity=".35" />
          </svg>
        </button>

        {/* WATCHLIST / SAVED Button */}
        <button
          onClick={() => {
            if (onNavigate) {
              onNavigate('watchlist');
            } else {
              setActiveTab('watchlist');
              setIsSearchOpen(false);
            }
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className={`relative p-2 sm:p-2.5 rounded-full transition-all duration-300 active:scale-90 flex items-center justify-center ${
            activeTab === 'watchlist' && !isSearchOpen
              ? 'text-red-400 bg-red-500/10 scale-110 shadow-inner'
              : 'text-slate-400 hover:text-white hover:bg-white/5'
          }`}
          title={t('nav.watchlist')}
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            fill="currentColor"
            className="w-6 h-6 sm:w-7 sm:h-7 transition-transform"
          >
            <path d="M19,20H5c-1.7,0-3-1.3-3-3V5l4-1l5,1h8c1.7,0,3,1.3,3,3v9C22,18.7,20.7,20,19,20z" opacity=".35" />
            <path d="M11,5H2V4c0-1.1,0.9-2,2-2h4.6c0.9,0,1.6,0.6,1.9,1.4L11,5z" />
          </svg>
        </button>

        {/* LIVE TV Button */}
        <button
          onClick={() => {
            if (onNavigate) {
              onNavigate('live');
            } else {
              setActiveTab('live');
              setIsSearchOpen(false);
            }
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className={`relative p-2 sm:p-2.5 rounded-full transition-all duration-300 active:scale-90 flex items-center justify-center ${
            activeTab === 'live' && !isSearchOpen
              ? 'text-red-400 bg-red-500/10 scale-110 shadow-inner'
              : 'text-slate-400 hover:text-white hover:bg-white/5'
          }`}
          title={t('nav.live_tv') || 'Live TV'}
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            fill="currentColor"
            className="w-6 h-6 sm:w-7 sm:h-7 transition-transform"
          >
            <rect x="2" y="6" width="20" height="14" rx="3" opacity=".35" />
            <path d="M8.5 3.5l3.5 3 3.5-3M7 20h10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" fill="none" />
            <circle cx="17.5" cy="10" r="1.5" />
          </svg>
        </button>

        {/* SETTINGS Button */}
        {onOpenSettings && (
          <button
            onClick={onOpenSettings}
            className={`relative p-2 sm:p-2.5 rounded-full transition-all duration-300 active:scale-90 flex items-center justify-center ${
              activeTab === 'settings' && !isSearchOpen
                ? 'text-red-400 bg-red-500/10 scale-110 shadow-inner'
                : 'text-slate-400 hover:text-white hover:bg-white/5'
            }`}
            title={t('nav.settings')}
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              x="0px"
              y="0px"
              viewBox="0 0 24 24"
              fill="currentColor"
              className="w-6 h-6 sm:w-7 sm:h-7 transition-transform"
            >
              <path d="M12,8c-2.2,0-4,1.8-4,4s1.8,4,4,4s4-1.8,4-4S14.2,8,12,8z" />
              <path
                d="M16,18.9c0.7-0.4,1.5-0.4,2.1-0.2c0.6,0.2,1.2,0,1.6-0.4c0.7-0.8,1.2-1.8,1.6-2.8c0.2-0.6,0-1.2-0.5-1.6 C20.3,13.4,20,12.8,20,12s0.3-1.4,0.9-1.9c0.5-0.4,0.7-1.1,0.5-1.6c-0.4-1-0.9-2-1.6-2.8c-0.4-0.5-1-0.6-1.6-0.4 c-0.7,0.3-1.5,0.2-2.1-0.2c-0.7-0.4-1.1-1.1-1.2-1.8c-0.1-0.6-0.6-1.1-1.1-1.2C13.1,2,12.6,2,12,2s-1.1,0-1.6,0.1 C9.8,2.2,9.3,2.7,9.2,3.3C9.1,4,8.7,4.7,8,5.1C7.3,5.5,6.5,5.5,5.9,5.2C5.3,5,4.7,5.2,4.3,5.7C3.6,6.5,3,7.4,2.7,8.5 c-0.2,0.6,0,1.2,0.5,1.6C3.7,10.6,4,11.2,4,12s-0.3,1.4-0.9,1.9c-0.5,0.4-0.7,1.1-0.5,1.6c0.4,1,0.9,2,1.6,2.8 c0.4,0.5,1,0.6,1.6,0.4c0.7-0.3,1.5-0.2,2.1,0.2c0.7,0.4,1.1,1.1,1.2,1.8c0.1,0.6,0.6,1.1,1.1,1.2C10.9,22,11.4,22,12,22 s1.1,0,1.6-0.1c0.6-0.1,1.1-0.6,1.1-1.2C14.9,20,15.3,19.3,16,18.9z"
                opacity=".35"
              />
            </svg>
          </button>
        )}

        {/* PROFILE Button */}
        {activeProfile && onOpenProfileSelector && (
          <button
            onClick={onOpenProfileSelector}
            className={`relative p-1.5 sm:p-2 rounded-full transition-all duration-300 active:scale-90 flex items-center justify-center ${
              activeTab === 'profile' && !isSearchOpen
                ? 'text-red-400 bg-red-500/10 scale-110 shadow-inner'
                : 'text-slate-400 hover:text-white hover:bg-white/5'
            } group shrink-0`}
            title={`${t('nav.switch_profile')} (${t('common.active')}: ${activeProfile.name})`}
          >
            <img
              src={activeProfile.avatar}
              alt={activeProfile.name}
              className="w-8 h-8 sm:w-10 sm:h-10 rounded-full object-cover transition-all shadow-md shrink-0"
            />
          </button>
        )}


      </nav>

      {/* Main Viewport Content */}
      <main className="flex-1 min-h-screen pb-24">{children}</main>

      {/* Interactive Halftone Wordmark Footer */}
      <HalftoneWordmarkFooter
        wordmark="INVENIO"
        label={t('footer.brand')}
        meta={t('footer.tagline')}
        disclosure={t('footer.disclosure_body')}
        backToTopLabel={t('footer.back_to_top')}
        className="pb-20 sm:pb-24"
        columns={[
          {
            title: t('footer.col_discover'),
            links: [
              {
                label: t('nav.home'),
                onClick: () =>
                  onNavigate
                    ? onNavigate('home')
                    : (setActiveTab('home'), setIsSearchOpen(false)),
              },
              {
                label: t('nav.search'),
                onClick: () =>
                  onNavigate ? onNavigate('search') : setIsSearchOpen(true),
              },
              {
                label: t('nav.watchlist'),
                onClick: () =>
                  onNavigate
                    ? onNavigate('watchlist')
                    : (setActiveTab('watchlist'), setIsSearchOpen(false)),
              },
              {
                label: t('nav.live_tv') || 'Live TV',
                onClick: () =>
                  onNavigate
                    ? onNavigate('live')
                    : (setActiveTab('live'), setIsSearchOpen(false)),
              },
            ],
          },
          {
            title: t('footer.col_legal'),
            links: [
              {
                label: t('footer.privacy'),
                onClick: () => onOpenLegal?.('privacy'),
              },
              {
                label: t('footer.terms_service'),
                onClick: () => onOpenLegal?.('terms-of-service'),
              },
              {
                label: t('footer.terms_conditions'),
                onClick: () => onOpenLegal?.('terms-and-conditions'),
              },
              {
                label: t('footer.dmca'),
                onClick: () => onOpenLegal?.('dmca'),
              },
            ],
          },
          {
            title: t('footer.col_docs'),
            links: [
              {
                label: t('footer.doc_public_lists'),
                href: '/docs/public-lists',
                onClick: () => onOpenDocs?.('public-lists'),
              },
              {
                label: t('footer.doc_remixing_privacy'),
                href: '/docs/remixing-and-privacy',
                onClick: () => onOpenDocs?.('remixing-and-privacy'),
              },
            ],
          },
        ]}
      />
    </div>
  );
};
