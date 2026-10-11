import { useState, useEffect } from 'react';
import { fetchDetails } from '../lib/api.js';
import type { MediaDetails } from '../types.js';

export function useDetails(provider: string, id: string) {
  const [details, setDetails] = useState<MediaDetails | null>(null);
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
        const data = await fetchDetails(provider, id);
        if (!isCancelled) {
          setDetails(data);
        }
      } catch (err: any) {
        if (!isCancelled) {
          setError(err.message || 'Details failed');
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
  }, [provider, id]);

  return { details, loading, error };
}
