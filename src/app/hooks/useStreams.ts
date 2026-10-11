import { useState, useEffect } from 'react';
import { fetchStreams } from '../lib/api.js';
import type { StreamInfo } from '../types.js';

export function useStreams(provider: string, id: string, season?: number, episode?: number) {
  const [streams, setStreams] = useState<StreamInfo[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let isCancelled = false;

    async function load() {
      if (!provider || !id) {
        if (!isCancelled) setLoading(false);
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const res = await fetchStreams(provider, id, season, episode);
        if (!isCancelled) {
          setStreams(res.streams || []);
        }
      } catch (err: any) {
        if (!isCancelled) {
          setError(err.message || 'Streams failed');
        }
      } finally {
        if (!isCancelled) {
          setLoading(false);
        }
      }
    }

    load();
    return () => {
      isCancelled = true;
    };
  }, [provider, id, season, episode]);

  return { streams, loading, error };
}
