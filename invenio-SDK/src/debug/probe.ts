import axios from 'axios';
import type { StreamResult } from '../types/index.js';

export interface ProbeResult {
  url: string;
  provider: string;
  reachable: boolean;
  status?: number;
  contentType?: string;
  isPlaylist?: boolean;
  segmentCount?: number;
  error?: string;
  durationMs: number;
}

/**
 * Playback probe: fetches a resolved stream URL and checks whether it
 * looks like a playable playlist/media response.
 */
export async function probeStream(stream: StreamResult): Promise<ProbeResult> {
  const started = Date.now();
  try {
    const res = await axios.get(stream.url, {
      // Range-fetch the head only: full media files can be gigabytes.
      headers: { ...stream.headers, Range: 'bytes=0-65535' },
      timeout: 10000,
      responseType: 'text',
      validateStatus: () => true,
    });
    const body = typeof res.data === 'string' ? res.data : '';
    const isPlaylist = body.includes('#EXTM3U');
    const segmentCount = (body.match(/#EXTINF/g) ?? []).length;
    return {
      url: stream.url,
      provider: stream.provider,
      reachable: res.status >= 200 && res.status < 400,
      status: res.status,
      contentType: res.headers['content-type'] as string | undefined,
      isPlaylist,
      segmentCount,
      durationMs: Date.now() - started,
    };
  } catch (err) {
    return {
      url: stream.url,
      provider: stream.provider,
      reachable: false,
      error: err instanceof Error ? err.message : String(err),
      durationMs: Date.now() - started,
    };
  }
}
