import React, { useState, useEffect } from 'react';
import { Search, Bell, Bookmark, X, User } from 'lucide-react';

interface HeaderProps {
  activeTab: 'home' | 'tv' | 'movies' | 'popular' | 'mylist';
  setActiveTab: (tab: 'home' | 'tv' | 'movies' | 'popular' | 'mylist') => void;
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  watchlistCount: number;
  onOpenSearch?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  setActiveTab,
  searchQuery,
  setSearchQuery,
  watchlistCount,
  onOpenSearch,
}) => {
  const [isScrolled, setIsScrolled] = useState(false);
  const [isSearchExpanded, setIsSearchExpanded] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && onOpenSearch) {
        e.preventDefault();
        onOpenSearch();
      }
    };
    
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 40);
    };

    window.addEventListener('scroll', handleScroll);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onOpenSearch]);

  return (
    <header 
      className={`fixed top-0 left-0 right-0 z-50 transition-colors duration-300 px-4 sm:px-12 py-3.5 flex items-center justify-between ${
        isScrolled ? 'bg-[#141414]/95 shadow-lg backdrop-blur-md' : 'bg-gradient-to-b from-black/80 via-black/40 to-transparent'
      }`}
    >
      {/* Left: Brand & Nav */}
      <div className="flex items-center gap-6 sm:gap-10">
        
        {/* Netflix Red INVENIO Logo */}
        <a 
          href="#" 
          onClick={(e) => { e.preventDefault(); setActiveTab('home'); setSearchQuery(''); }}
          className="hover:scale-105 transition-transform block shrink-0"
        >
          <img 
            src="/invenio-logo-CV1SI3oe.png" 
            alt="INVENIO Logo" 
            className="h-8 sm:h-10 object-contain"
          />
        </a>

        {/* Navigation Links */}
        <nav className="hidden md:flex items-center gap-5 text-sm font-medium text-slate-300">
          <button
            onClick={() => { setActiveTab('home'); setSearchQuery(''); }}
            className={`transition-colors ${activeTab === 'home' && !searchQuery ? 'text-white font-bold' : 'hover:text-slate-200'}`}
          >
            Home
          </button>
          <button
            onClick={() => { setActiveTab('tv'); setSearchQuery(''); }}
            className={`transition-colors ${activeTab === 'tv' && !searchQuery ? 'text-white font-bold' : 'hover:text-slate-200'}`}
          >
            TV Shows
          </button>
          <button
            onClick={() => { setActiveTab('movies'); setSearchQuery(''); }}
            className={`transition-colors ${activeTab === 'movies' && !searchQuery ? 'text-white font-bold' : 'hover:text-slate-200'}`}
          >
            Movies
          </button>
          <button
            onClick={() => { setActiveTab('popular'); setSearchQuery(''); }}
            className={`transition-colors ${activeTab === 'popular' && !searchQuery ? 'text-white font-bold' : 'hover:text-slate-200'}`}
          >
            New & Popular
          </button>
          <button
            onClick={() => { setActiveTab('mylist'); setSearchQuery(''); }}
            className={`flex items-center gap-1.5 transition-colors ${activeTab === 'mylist' && !searchQuery ? 'text-white font-bold' : 'hover:text-slate-200'}`}
          >
            <span>My List</span>
            {watchlistCount > 0 && (
              <span className="px-1.5 py-0.5 text-[10px] font-bold bg-[#E50914] text-white rounded-full">
                {watchlistCount}
              </span>
            )}
          </button>
        </nav>
      </div>

      {/* Right: Search, Notifications & Profile Avatar */}
      <div className="flex items-center gap-4">
        
        {/* Expandable Search Input */}
        <div className={`relative flex items-center transition-all duration-300 ${isSearchExpanded || searchQuery ? 'w-48 sm:w-64' : 'w-8'}`}>
          <button
            onClick={onOpenSearch || (() => setIsSearchExpanded(!isSearchExpanded))}
            className="text-slate-300 hover:text-white p-1 z-10"
            aria-label="Toggle Search"
          >
            <Search className="w-5 h-5" />
          </button>
          
          {(isSearchExpanded || searchQuery) && (
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Titles, genres, people..."
              autoFocus
              autoComplete="off"
              className="w-full pl-8 pr-7 py-1 bg-black/80 border border-slate-700 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-white transition-all rounded-sm"
            />
          )}

          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-2 text-slate-400 hover:text-white p-0.5"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Notifications */}
        <button className="text-slate-300 hover:text-white hidden sm:block p-1">
          <Bell className="w-5 h-5" />
        </button>

        {/* My List (Mobile Shortcut) */}
        <button
          onClick={() => { setActiveTab('mylist'); setSearchQuery(''); }}
          className="md:hidden relative text-slate-300 hover:text-white p-1"
        >
          <Bookmark className="w-5 h-5" />
          {watchlistCount > 0 && (
            <span className="absolute -top-1 -right-1 w-4 h-4 text-[9px] font-bold bg-[#E50914] text-white rounded-full flex items-center justify-center">
              {watchlistCount}
            </span>
          )}
        </button>

        {/* User Profile Avatar */}
        <div className="w-8 h-8 rounded bg-gradient-to-br from-rose-600 to-amber-600 flex items-center justify-center font-bold text-white text-xs shadow cursor-pointer border border-white/20 hover:border-white">
          <User className="w-4 h-4" />
        </div>

      </div>
    </header>
  );
};
