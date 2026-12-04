import React from 'react';
import { VideoPlayer } from '../components/VideoPlayer.js';
import { LivePlayer } from '../components/LivePlayer.js';
import type { MediaItem, StreamInfo, Episode, MaturityAudience, LiveChannel } from '../types.js';

interface PlayerRouteProps {
  media: MediaItem;
  streams: StreamInfo[];
  isLoadingStreams?: boolean;
  initialEpisode?: Episode | null;
  onBack: () => void;
  profileId: string | null;
  audience?: MaturityAudience;
  onSwitchLiveChannel?: (channel: LiveChannel) => void;
}

export const PlayerRoute: React.FC<PlayerRouteProps> = (props) => {
  if (props.media.provider === 'live') {
    return (
      <LivePlayer
        media={props.media}
        onBack={props.onBack}
        profileId={props.profileId}
        audience={props.audience || 'mature'}
        onSwitchChannel={props.onSwitchLiveChannel}
      />
    );
  }
  return <VideoPlayer {...props} />;
};
