import React, { useState, useEffect, useRef } from 'react';
import type { Profile } from '../lib/profiles.js';
import type { MediaItem, MaturityAudience } from '../types.js';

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
}) => {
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
    <div className="min-h-screen bg-[#000000] text-white flex flex-col font-['Plus_Jakarta_Sans',sans-serif] selection:bg-[#E50914] selection:text-white" data-testid="layout">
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
          href="#"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('home');
            setSearchQuery('');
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
        aria-label="Bottom Navigation Dock"
      >
        {/* HOME Button */}
        <button
          onClick={() => {
            setActiveTab('home');
            setIsSearchOpen(false);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className={`relative p-2 sm:p-2.5 rounded-full transition-all duration-300 active:scale-90 flex items-center justify-center ${
            activeTab === 'home' && !isSearchOpen
              ? 'text-red-400 bg-red-500/10 scale-110 shadow-inner'
              : 'text-slate-400 hover:text-white hover:bg-white/5'
          }`}
          title="Home"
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
            setIsSearchOpen(true);
            setActiveTab('home');
          }}
          className={`relative p-2 sm:p-2.5 rounded-full transition-all duration-300 active:scale-90 flex items-center justify-center ${
            isSearchOpen
              ? 'text-red-400 bg-red-500/10 scale-110 shadow-inner'
              : 'text-slate-400 hover:text-white hover:bg-white/5'
          }`}
          title="Search Library"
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
            setActiveTab('watchlist');
            setIsSearchOpen(false);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className={`relative p-2 sm:p-2.5 rounded-full transition-all duration-300 active:scale-90 flex items-center justify-center ${
            activeTab === 'watchlist' && !isSearchOpen
              ? 'text-red-400 bg-red-500/10 scale-110 shadow-inner'
              : 'text-slate-400 hover:text-white hover:bg-white/5'
          }`}
          title="Watchlist"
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

        {/* SETTINGS Button */}
        {onOpenSettings && (
          <button
            onClick={onOpenSettings}
            className={`relative p-2 sm:p-2.5 rounded-full transition-all duration-300 active:scale-90 flex items-center justify-center ${
              activeTab === 'settings' && !isSearchOpen
                ? 'text-red-400 bg-red-500/10 scale-110 shadow-inner'
                : 'text-slate-400 hover:text-white hover:bg-white/5'
            }`}
            title="Settings"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
              className="w-6 h-6 sm:w-7 sm:h-7 transition-transform"
            >
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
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
            title={`Switch Profile (Active: ${activeProfile.name})`}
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

      {/* Footer without any technical terms */}
      <footer className="relative w-full bg-[#000000] overflow-hidden pt-24 pb-28 sm:pb-32 flex flex-col items-center justify-center select-none">
        {/* Cool Shadow and Fade-Out Effect from the Top */}
        <div className="absolute top-0 left-0 right-0 h-32 bg-gradient-to-b from-[#000000] via-[#000000]/90 to-transparent pointer-events-none z-10" />

        {/* Decorative ambient subtle glow */}
        <div className="absolute top-4 left-1/2 -translate-x-1/2 w-[600px] h-[150px] bg-[#E50914]/5 rounded-full blur-[130px] pointer-events-none" />

        {/* Huge aesthetic branding logo stretching full width with top shadow fade-out */}
        <div className="w-full max-w-5xl px-8 sm:px-16 md:px-24 flex items-center justify-center select-none pointer-events-none relative z-0 opacity-25 mix-blend-screen py-4">
          <img 
            src="/invenio-logo-CV1SI3oe.png" 
            alt="INVENIO Logo" 
            className="w-full h-auto object-contain max-h-[14vh] sm:max-h-[22vh] filter brightness-110" 
          />
        </div>

        {/* Small aesthetic caption */}
        <div className="absolute bottom-8 text-[9px] sm:text-[10px] font-black tracking-[0.25em] text-[#3e3e48]/90 uppercase z-20">
          © 2026 INVENIO • STREAMS DELIVERED DIRECT
        </div>
      </footer>

      </div>
  );
};
