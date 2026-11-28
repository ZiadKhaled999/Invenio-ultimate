import type { PluginMetadata, ProvidersFilter } from '../types/index.js';

/**
 * In-memory registry of plugin metadata with filtering helpers.
 */
export class PluginRegistry {
  private plugins: PluginMetadata[];

  constructor(plugins: PluginMetadata[] = []) {
    this.plugins = [...plugins];
  }

  setPlugins(plugins: PluginMetadata[]): void {
    this.plugins = [...plugins];
  }

  getAll(): PluginMetadata[] {
    return [...this.plugins];
  }

  filter(f?: ProvidersFilter): PluginMetadata[] {
    if (f === undefined) {
      return [...this.plugins];
    }
    const language = f.language?.toLowerCase();
    const type = f.type?.toLowerCase();
    return this.plugins.filter((plugin) => {
      if (language !== undefined) {
        if ((plugin.language ?? '').toLowerCase() !== language) {
          return false;
        }
      }
      if (type !== undefined) {
        const matches = plugin.tvTypes.some((t) => t.toLowerCase() === type);
        if (!matches) {
          return false;
        }
      }
      return true;
    });
  }

  resolveScraperId(plugin: PluginMetadata): string {
    return plugin.internalName;
  }

  countByLanguage(): Record<string, number> {
    const counts: Record<string, number> = {};
    for (const plugin of this.plugins) {
      const key = plugin.language ?? '';
      counts[key] = (counts[key] ?? 0) + 1;
    }
    return counts;
  }
}
