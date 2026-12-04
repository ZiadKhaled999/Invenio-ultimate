import { Express } from 'express';
import { registerHealthRoute } from './routes/health.js';
import { registerProvidersRoute } from './routes/providers.js';
import { registerSearchRoute } from './routes/search.js';
import { registerTasteRoute } from './routes/taste.js';
import { registerDetailsRoute } from './routes/details.js';
import { registerTrailerRoute } from './routes/trailer.js';
import { registerStreamsRoute } from './routes/streams.js';
import { registerProxyRoute } from './routes/proxy.js';
import { registerCollectionsRoute } from './routes/collections.js';
import { registerPersonRoute } from './routes/person.js';
import { registerDataRoute } from './routes/data.js';
import { registerPublicListsRoute } from './routes/publicLists.js';
import { registerSeoRoutes } from './routes/seo.js';
import { registerLiveRoutes } from './routes/live.js';
import { registerLivePlayRoute } from './routes/livePlay.js';
import { registerLiveEpgRoute } from './routes/liveEpg.js';

export function registerWorkerRoutes(app: Express): void {
  registerHealthRoute(app);
  registerProvidersRoute(app);
  registerSearchRoute(app);
  registerTasteRoute(app);
  registerDetailsRoute(app);
  registerTrailerRoute(app);
  registerStreamsRoute(app);
  registerProxyRoute(app);
  registerCollectionsRoute(app);
  registerPersonRoute(app);
  registerDataRoute(app);
  registerPublicListsRoute(app);
  registerLiveRoutes(app);
  registerLivePlayRoute(app);
  registerLiveEpgRoute(app);
  registerSeoRoutes(app);
}


