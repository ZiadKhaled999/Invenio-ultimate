import React from 'react';
import { VideoPlayer } from '../components/VideoPlayer.js';
import type { MediaItem, StreamInfo, Episode } from '../types.js';

interface PlayerRouteProps {
  media: MediaItem;
  streams: StreamInfo[];
  isLoadingStreams?: boolean;
  initialEpisode?: Episode | null;
  onBack: () => void;
  profileId: string | null;
}

export const PlayerRoute: React.FC<PlayerRouteProps> = (props) => {
  return <VideoPlayer {...props} />;
};
