import React from 'react';
import { Home, LayoutGrid } from 'lucide-react';
import type { Profile } from '../lib/profiles.js';
import { useTranslation } from '../i18n/index.js';

interface TopTabBarProps {
  activeTab: string;
  onSelectHome: () => void;
  onSelectTvShows: () => void;
  onSelectLive: () => void;
  onSelectBrowse: () => void;
  activeProfile?: Profile | null;
  onOpenProfileSelector?: () => void;
}

export const TopTabBar: React.FC<TopTabBarProps> = ({
  activeTab,
  onSelectHome,
  onSelectTvShows,
  onSelectLive,
  onSelectBrowse,
  activeProfile,
  onOpenProfileSelector,
}) => {
  const { t } = useTranslation();
  const isLive = activeTab === 'live';
  const isHome = activeTab === 'home';

  return (
    <header className="fixed top-4 sm:top-5 left-1/2 -translate-x-1/2 z-40 pointer-events-auto">
      <div className="flex items-center gap-1 rounded-full bg-black/55 backdrop-blur-2xl border border-white/15 px-1.5 py-1.5 shadow-[0_10px_36px_rgba(0,0,0,0.65)]">
        <button
          type="button"
          onClick={onSelectHome}
          title={t('nav.home')}
          aria-label={t('nav.home')}
          className={`w-9 h-8 rounded-full flex items-center justify-center transition-all cursor-pointer ${
            isHome
              ? 'bg-white/15 text-white'
              : 'text-white/75 hover:text-white hover:bg-white/10'
          }`}
        >
          <Home className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onSelectTvShows}
          className={`px-3.5 py-1.5 rounded-full text-xs sm:text-[13px] font-semibold whitespace-nowrap transition-all cursor-pointer ${
            !isLive && activeTab === 'tvshows'
              ? 'bg-white text-black shadow-sm'
              : 'text-white/80 hover:text-white hover:bg-white/10'
          }`}
        >
          {t('nav.tv_shows') || 'TV Shows'}
        </button>

        <button
          type="button"
          onClick={onSelectLive}
          className={`px-4 py-1.5 rounded-full text-xs sm:text-[13px] font-semibold whitespace-nowrap transition-all cursor-pointer ${
            isLive
              ? 'bg-white text-black shadow-sm'
              : 'text-white/80 hover:text-white hover:bg-white/10'
          }`}
        >
          {t('nav.live_tv') || 'Live TV'}
        </button>

        <button
          type="button"
          onClick={onSelectBrowse}
          title={t('nav.search')}
          aria-label={t('nav.search')}
          className="w-9 h-8 rounded-full flex items-center justify-center text-white/75 hover:text-white hover:bg-white/10 transition-all cursor-pointer"
        >
          <LayoutGrid className="w-4 h-4" />
        </button>

        {activeProfile && onOpenProfileSelector && (
          <button
            type="button"
            onClick={onOpenProfileSelector}
            title={activeProfile.name}
            aria-label={t('nav.switch_profile')}
            className="w-8 h-8 rounded-full overflow-hidden border border-white/20 hover:border-white/50 transition-all cursor-pointer shrink-0 ml-0.5"
          >
            {activeProfile.avatar ? (
              <img
                src={activeProfile.avatar}
                alt={activeProfile.name}
                className="w-full h-full object-cover"
              />
            ) : (
              <span className="w-full h-full bg-white/15 text-white text-xs font-bold flex items-center justify-center">
                {activeProfile.name.slice(0, 1).toUpperCase()}
              </span>
            )}
          </button>
        )}
      </div>
    </header>
  );
};
