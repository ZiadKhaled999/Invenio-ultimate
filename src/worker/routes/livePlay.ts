import { Express, Request, Response } from 'express';
import { getChannelCandidates } from '../lib/liveChannels.js';
import { isPublicHttpUrl, resolveLiveStreamUrl } from '../lib/liveResolver.js';

export function registerLivePlayRoute(app: Express): void {
  app.get('/api/live/play/:channelId', async (req: Request, res: Response) => {
    try {
      const channelId = decodeURIComponent(String(req.params.channelId || '').trim());
      if (!channelId) {
        res.status(400).json({ error: 'Missing channelId', code: 'MISSING_CHANNEL_ID' });
        return;
      }

      const audience = String(req.query.audience || '').toLowerCase() === 'kids' ? 'kids' : 'mature';
      const attemptRaw = Number(req.query.attempt ?? 0);
      const attempt = Number.isFinite(attemptRaw) && attemptRaw >= 0 ? Math.floor(attemptRaw) : 0;
      const forceRefresh = String(req.query.refresh || '') === '1';
      const useProxy = String(req.query.proxy || '') === '1';

      const found = await getChannelCandidates(channelId);
      if (!found) {
        res.status(404).json({ error: 'Channel not found', code: 'CHANNEL_NOT_FOUND' });
        return;
      }

      if (audience === 'kids' && found.channel.audience !== 'kids') {
        res.status(403).json({ error: 'Restricted in Kids Mode', code: 'AUDIENCE_RESTRICTED' });
        return;
      }

      const resolved = await resolveLiveStreamUrl(channelId, found.candidates, {
        attempt,
        forceRefresh,
        proxy: useProxy,
      });

      if (!resolved || !isPublicHttpUrl(resolved.resolvedUrl)) {
        res.status(502).json({
          error: 'This channel stream is offline or region-restricted in the server region.',
          code: 'STREAM_UNAVAILABLE',
        });
        return;
      }

      let location = resolved.resolvedUrl;
      if ((useProxy || resolved.needsProxy) && /^https:\/\//i.test(resolved.resolvedUrl)) {
        location = `/api/proxy?url=${encodeURIComponent(resolved.resolvedUrl)}`;
      }

      // Critical rule: master manifests & token redirects must NEVER be edge-cached
      res.status(302);
      res.setHeader('Location', location);
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      res.send('');
    } catch {
      res.status(502).json({ error: 'Failed to resolve live stream', code: 'RESOLVER_ERROR' });
    }
  });
}
