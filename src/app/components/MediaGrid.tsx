import React from 'react';
import { MediaCard } from './MediaCard.js';
import { Loading } from './Loading.js';
import { EmptyState } from './EmptyState.js';
import type { MediaItem } from '../types.js';

interface MediaGridProps {
  items: MediaItem[];
  loading?: boolean;
  onPlay: (item: MediaItem) => void;
  onOpenDetails: (item: MediaItem) => void;
  onToggleWatchlist: (item: MediaItem) => void;
  isInWatchlist: (id: string) => boolean;
}

export const MediaGrid: React.FC<MediaGridProps> = ({
  items,
  loading,
  onPlay,
  onOpenDetails,
  onToggleWatchlist,
  isInWatchlist,
}) => {
  if (loading) {
    return <Loading />;
  }

  if (!items || items.length === 0) {
    return <EmptyState message="No titles found matching your search or provider." />;
  }

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-8 gap-3 sm:gap-4 my-6 w-full" data-testid="media-grid">
      {items.map((item) => (
        <MediaCard
          key={`${item.provider}-${item.id}`}
          item={item}
          onPlay={onPlay}
          onOpenDetails={onOpenDetails}
          onToggleWatchlist={onToggleWatchlist}
          isInWatchlist={isInWatchlist(item.id)}
        />
      ))}
    </div>
  );
};
