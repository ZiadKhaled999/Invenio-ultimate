import { Express, Request, Response } from 'express';
import { getChannelInternalById } from '../lib/liveChannels.js';
import { getChannelEpg, warmEpgIfNeeded } from '../lib/liveEpg.js';

export function registerLiveEpgRoute(app: Express): void {
  app.get('/api/live/epg', async (req: Request, res: Response) => {
    try {
      const channelId = typeof req.query.channelId === 'string' ? req.query.channelId.trim() : '';
      const dateStr =
        typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
          ? req.query.date
          : new Date().toISOString().slice(0, 10);

      if (!channelId) {
        res.status(400).json({ error: 'Missing channelId query parameter', code: 'MISSING_CHANNEL_ID' });
        return;
      }

      await warmEpgIfNeeded().catch(() => undefined);
      const ch = await getChannelInternalById(channelId);
      if (!ch) {
        res.status(404).json({ error: 'Channel not found', code: 'CHANNEL_NOT_FOUND' });
        return;
      }

      const { current, next } = getChannelEpg(
        { epgId: ch.epgId, name: ch.name, plutoHexId: ch.plutoHexId },
        Date.now()
      );

      res.setHeader('Cache-Control', 'public, max-age=120');
      res.json({
        channelId,
        date: dateStr,
        current,
        next,
      });
    } catch {
      res.status(500).json({ error: 'Failed to fetch channel EPG', code: 'EPG_ERROR' });
    }
  });
}
