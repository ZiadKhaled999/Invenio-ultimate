import axios from 'axios';
import type { PluginMetadata } from '../types/index.js';

export interface RepositoryManagerOptions {
  cacheTtl?: number;
}

interface RawPluginEntry {
  [key: string]: unknown;
}

function toStringSafe(value: unknown, fallback = ''): string {
  if (typeof value === 'string') {
    return value;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return fallback;
}

function toStringArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((item) => String(item));
  }
  if (typeof value === 'string' && value.length > 0) {
    return [value];
  }
  return [];
}

function toNumberSafe(value: unknown, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return fallback;
}

function toPluginMetadata(entry: RawPluginEntry, repositoryUrl: string): PluginMetadata {
  const name = toStringSafe(entry['name'], '');
  const internalName =
    toStringSafe(entry['internalName'], '') ||
    toStringSafe(entry['internal_name'], '') ||
    toStringSafe(entry['id'], '') ||
    name;
  const description = toStringSafe(entry['description'], '');
  const authorsRaw: unknown =
    entry['authors'] ?? entry['author'] ?? entry['authorName'] ?? [];
  const authors = toStringArray(authorsRaw);
  const tvTypesRaw: unknown =
    entry['tvTypes'] ?? entry['tv_types'] ?? entry['types'] ?? [];
  const tvTypes = toStringArray(tvTypesRaw);
  const languageRaw = entry['language'];
  const language = typeof languageRaw === 'string' ? languageRaw : undefined;
  const version = toNumberSafe(entry['version'], 0);
  const status = toNumberSafe(entry['status'], 0);
  const url = toStringSafe(entry['url'], '');
  const jarUrl =
    toStringSafe(entry['jarUrl'], '') ||
    toStringSafe(entry['jar_url'], '') ||
    toStringSafe(entry['fileUrl'], '') ||
    toStringSafe(entry['file_url'], '');
  const iconUrl =
    toStringSafe(entry['iconUrl'], '') ||
    toStringSafe(entry['icon_url'], '');
  const sourceAvailable =
    typeof entry['sourceAvailable'] === 'boolean'
      ? (entry['sourceAvailable'] as boolean)
      : false;
  const repoTypeRaw = entry['repoType'];
  const repoType: PluginMetadata['repoType'] =
    repoTypeRaw === 'source' || repoTypeRaw === 'binary' ? repoTypeRaw : 'unknown';
  const kotlinPathRaw = entry['kotlinPath'];
  const kotlinPath =
    typeof kotlinPathRaw === 'string' ? kotlinPathRaw : undefined;

  const metadata: PluginMetadata = {
    name,
    internalName,
    description,
    authors,
    tvTypes,
    version,
    status,
    repositoryUrl: toStringSafe(
      entry['repositoryUrl'] ?? entry['repository_url'],
      repositoryUrl,
    ),
    url,
    jarUrl,
    iconUrl,
    sourceAvailable,
    repoType,
  };
  if (language !== undefined) {
    metadata.language = language;
  }
  if (kotlinPath !== undefined) {
    metadata.kotlinPath = kotlinPath;
  }
  return metadata;
}

function extractPluginArray(parsed: unknown): unknown {
  if (Array.isArray(parsed)) {
    return parsed;
  }
  if (parsed !== null && typeof parsed === 'object') {
    const record = parsed as Record<string, unknown>;
    const candidates = record['plugins'] ?? record['pluginList'] ?? [];
    return candidates;
  }
  return [];
}

/**
 * Manages a set of CloudStream-style repository JSON URLs and aggregates
 * their plugin listings with TTL caching.
 */
export class RepositoryManager {
  private repositories: string[] = [];
  private cache: PluginMetadata[] | null = null;
  private cacheTimestamp = 0;
  private readonly cacheTtl: number;

  constructor(options?: RepositoryManagerOptions) {
    this.cacheTtl = options?.cacheTtl ?? 3600000;
  }

  addRepository(repoJsonUrl: string): void {
    if (!this.repositories.includes(repoJsonUrl)) {
      this.repositories.push(repoJsonUrl);
    }
  }

  getRepositories(): string[] {
    return [...this.repositories];
  }

  async refresh(): Promise<PluginMetadata[]> {
    this.cache = null;
    this.cacheTimestamp = 0;
    return this.getPlugins();
  }

  async getPlugins(): Promise<PluginMetadata[]> {
    const now = Date.now();
    if (this.cache !== null && now - this.cacheTimestamp < this.cacheTtl) {
      return [...this.cache];
    }

    const aggregated: PluginMetadata[] = [];
    for (const repoUrl of this.repositories) {
      try {
        const entries = await this.fetchRepoEntries(repoUrl);
        for (const item of entries) {
          if (item !== null && typeof item === 'object') {
            aggregated.push(
              toPluginMetadata(item as RawPluginEntry, repoUrl),
            );
          }
        }
      } catch (err) {
        console.warn(`Failed to fetch repository ${repoUrl}:`, err);
      }
    }

    this.cache = aggregated;
    this.cacheTimestamp = Date.now();
    return [...aggregated];
  }

  private async fetchRepoEntries(repoUrl: string): Promise<unknown[]> {
    let parsed: unknown;
    try {
      const response = await axios.get(repoUrl, { timeout: 15000 });
      parsed = response.data;
      if (typeof parsed === 'string') {
        try {
          parsed = JSON.parse(parsed);
        } catch {
          parsed = {};
        }
      }
    } catch (err) {
      console.warn(`Failed to fetch repository ${repoUrl}:`, err);
      return [];
    }

    let candidates: unknown = extractPluginArray(parsed);

    if (!Array.isArray(candidates)) {
      candidates = await this.fetchSiblingPluginsJson(repoUrl);
    }

    if (!Array.isArray(candidates)) {
      return [];
    }
    return candidates;
  }

  private async fetchSiblingPluginsJson(repoUrl: string): Promise<unknown> {
    let siblingUrl: string;
    try {
      siblingUrl = new URL('plugins.json', repoUrl).href;
    } catch (err) {
      console.warn(`Invalid repository URL ${repoUrl}:`, err);
      return [];
    }
    try {
      const response = await axios.get(siblingUrl, { timeout: 15000 });
      let data: unknown = response.data;
      if (typeof data === 'string') {
        try {
          data = JSON.parse(data);
        } catch {
          return [];
        }
      }
      if (Array.isArray(data)) {
        return data;
      }
      const extracted: unknown = extractPluginArray(data);
      return Array.isArray(extracted) ? extracted : [];
    } catch (err) {
      console.warn(`Failed to fetch sibling plugins.json for ${repoUrl}:`, err);
      return [];
    }
  }
}
