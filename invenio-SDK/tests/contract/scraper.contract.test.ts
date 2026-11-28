import { describe, it, expect } from 'vitest';
import { SCRAPER_REGISTRY, validateRegistry } from '../../src/scrapers/index.js';

describe('registry validity', () => {
  it('has no invalid entries', () => {
    expect(validateRegistry()).toEqual([]);
  });

  it('every scraper implements the interface', () => {
    const entries = Object.entries(SCRAPER_REGISTRY);
    expect(entries.length).toBeGreaterThan(0);
    for (const [key, scraper] of entries) {
      expect(typeof key, `${key}: registry key`).toBe('string');
      expect(typeof scraper.id, `${key}: id`).toBe('string');
      expect(scraper.id.length, `${key}: id non-empty`).toBeGreaterThan(0);
      expect(typeof scraper.name, `${key}: name`).toBe('string');
      expect(scraper.name.length, `${key}: name non-empty`).toBeGreaterThan(0);
      expect(typeof scraper.language, `${key}: language`).toBe('string');
      expect(scraper.language.length, `${key}: language non-empty`).toBeGreaterThan(0);
      expect(Array.isArray(scraper.types), `${key}: types is array`).toBe(true);
      expect(scraper.types.length, `${key}: types non-empty`).toBeGreaterThan(0);
      expect(typeof scraper.search, `${key}: search`).toBe('function');
      expect(typeof scraper.load, `${key}: load`).toBe('function');
      expect(typeof scraper.loadLinks, `${key}: loadLinks`).toBe('function');
    }
  });
});
