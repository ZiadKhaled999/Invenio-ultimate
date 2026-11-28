import { describe, it, expect } from 'vitest';
import { Invenio } from '../../src/index.js';

// Batch C (movies-tv multi) live smoke tests. Run with `npm run test:e2e` only.
describe('multi batch C live search', () => {
  // ww3.gnulahd.nu + gnulahd.nu mirrors answer HTTP 502 (dead), gnulahd.cc 403 — as of 2026-10-07.
  it.skip('GnulaHD returns results', async () => {
    const sdk = new Invenio({ timeout: 15000 });
    const r = await sdk.search({ query: 'Avengers', provider: 'GnulaHD' });
    expect(r.length).toBeGreaterThan(0);
  });

  // kodasusaka.com answers HTTP 403 to all requests (curl + Node) as of 2026-10-07.
  it.skip('JPFilms returns results', async () => {
    const sdk = new Invenio({ timeout: 15000 });
    const r = await sdk.search({ query: 'Avengers', provider: 'JPFilms' });
    expect(r.length).toBeGreaterThan(0);
  });

  it('Krmzy returns results', async () => {
    const sdk = new Invenio({ timeout: 15000 });
    // Arabic catalogue: English queries yield a genuine noResult page.
    const r = await sdk.search({ query: 'مسلسل', provider: 'Krmzy' });
    expect(r.length).toBeGreaterThan(0);
  }, 30000);

  // latanime.org homepage is live but /buscar?q= answers HTTP 403 (search-endpoint WAF) as of 2026-10-07.
  it.skip('Latanime returns results', async () => {
    const sdk = new Invenio({ timeout: 15000 });
    const r = await sdk.search({ query: 'Naruto', provider: 'Latanime' });
    expect(r.length).toBeGreaterThan(0);
  });

  it('LayarKaca returns results', async () => {
    const sdk = new Invenio({ timeout: 15000 });
    const r = await sdk.search({ query: 'Avengers', provider: 'LayarKaca' });
    expect(r.length).toBeGreaterThan(0);
  }, 30000);

  it('OnShort returns results', async () => {
    const sdk = new Invenio({ timeout: 15000 });
    const r = await sdk.search({ query: 'Love', provider: 'OnShort' });
    expect(r.length).toBeGreaterThan(0);
  }, 30000);

  it('Sokuja returns results', async () => {
    const sdk = new Invenio({ timeout: 15000 });
    const r = await sdk.search({ query: 'Naruto', provider: 'Sokuja' });
    expect(r.length).toBeGreaterThan(0);
  }, 30000);

  // wcoforever.net answers HTTP 403 to all requests (curl + Node) as of 2026-10-07.
  it.skip('Wcoflix returns results', async () => {
    const sdk = new Invenio({ timeout: 15000 });
    const r = await sdk.search({ query: 'Naruto', provider: 'Wcoflix' });
    expect(r.length).toBeGreaterThan(0);
  });

  it('Yablom returns results', async () => {
    const sdk = new Invenio({ timeout: 15000 });
    const r = await sdk.search({ query: 'Avatar', provider: 'Yablom' });
    expect(r.length).toBeGreaterThan(0);
  }, 30000);

  it('YoTurkish returns results', async () => {
    const sdk = new Invenio({ timeout: 15000 });
    const r = await sdk.search({ query: 'Kurulus', provider: 'YoTurkish' });
    expect(r.length).toBeGreaterThan(0);
  }, 30000);

  // cinemacity.cc answers HTTP 403 to all requests (CF-suspect confirmed) as of 2026-10-07.
  it.skip('CinemaCity returns results', async () => {
    const sdk = new Invenio({ timeout: 15000 });
    const r = await sdk.search({ query: 'Avengers', provider: 'CinemaCity' });
    expect(r.length).toBeGreaterThan(0);
  });

  it('Streamed returns results', async () => {
    const sdk = new Invenio({ timeout: 15000 });
    const r = await sdk.search({ query: 'Arsenal', provider: 'Streamed' });
    expect(r.length).toBeGreaterThan(0);
  }, 30000);

  // Temel.kt is an unfilled template stub (mainUrl = "https://") — pre-blocked.
  it.skip('Temel returns results', async () => {
    const sdk = new Invenio({ timeout: 15000 });
    const r = await sdk.search({ query: 'Avengers', provider: 'Temel' });
    expect(r.length).toBeGreaterThan(0);
  });

  // Movix has no static domain in-file (needs MOVIX_URL env) + TMDB key — pre-blocked.
  it.skip('Movix returns results', async () => {
    const sdk = new Invenio({ timeout: 15000 });
    const r = await sdk.search({ query: 'Avengers', provider: 'Movix' });
    expect(r.length).toBeGreaterThan(0);
  });
});
