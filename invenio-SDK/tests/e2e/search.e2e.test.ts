import { describe, it, expect } from 'vitest';
import { Invenio } from '../../src/index.js';

describe('live search', () => {
  it(
    'dailymotion returns results',
    async () => {
      const sdk = new Invenio({ timeout: 15000 });
      const r = await sdk.search({ query: 'Big Buck Bunny', provider: 'DailymotionProvider' });
      expect(r.length).toBeGreaterThan(0);
    },
    30000,
  );
});
