/**
 * DiceBear avatar integration.
 *
 * Avatars are rendered locally with @dicebear/core + @dicebear/styles — no HTTP
 * API calls — so previews are instant and work offline.
 *
 * Every option we ever pass to `Avatar` is validated against the style's own
 * `OptionsDescriptor` before rendering. `new Avatar()` throws on any unknown or
 * malformed option, and a throw inside React unmounts the whole tree, so
 * sanitising here is what keeps a bad stored value from blanking the app.
 *
 * The `@dicebear/core` runtime is loaded lazily via dynamic `import()` so a
 * missing/broken install can never take the whole React tree down at module
 * evaluation time — callers get a rejected promise / empty string instead of
 * a white screen.
 */
import type { Style } from '@dicebear/core';

export const AVATAR_STYLES = [
  'open-peeps',
  'adventurer',
  'big-smile',
  'big-ears',
  'lorelei',
  'avataaars',
  'micah',
] as const;

export type AvatarStyleId = (typeof AVATAR_STYLES)[number];

const DEFAULT_PALETTES: Record<string, string[]> = {
  skin: ['#f8d25c', '#fce5d8', '#f2d3b1', '#ecb084', '#d08b5b', '#ae5d29', '#8a401a', '#613318', '#3c1c0a'],
  hair: ['#18181b', '#2c1b18', '#4a3728', '#724c30', '#8b5a2b', '#b55239', '#d68938', '#e5c158', '#e50914', '#9333ea', '#3b82f6', '#10b981', '#f43f5e', '#ffffff', '#94a3b8'],
  facialHair: ['#18181b', '#2c1b18', '#4a3728', '#724c30', '#8b5a2b', '#b55239', '#d68938', '#e5c158', '#e50914', '#9333ea', '#3b82f6', '#ffffff'],
  eyes: ['#2c1b18', '#4a3728', '#2563eb', '#0284c7', '#059669', '#10b981', '#7c3aed', '#db2777', '#d97706', '#64748b', '#000000'],
  eye: ['#2c1b18', '#4a3728', '#2563eb', '#0284c7', '#059669', '#10b981', '#7c3aed', '#db2777', '#d97706', '#64748b', '#000000'],
  clothing: ['#e50914', '#dc2626', '#ea580c', '#f59e0b', '#10b981', '#06b6d4', '#2563eb', '#6366f1', '#8b5cf6', '#d946ef', '#f43f5e', '#ffffff', '#18181b', '#334155', '#64748b'],
  clothes: ['#e50914', '#dc2626', '#ea580c', '#f59e0b', '#10b981', '#06b6d4', '#2563eb', '#6366f1', '#8b5cf6', '#d946ef', '#f43f5e', '#ffffff', '#18181b', '#334155', '#64748b'],
  accessories: ['#ffd700', '#c0c0c0', '#e50914', '#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#ffffff', '#18181b', '#475569'],
  earrings: ['#ffd700', '#c0c0c0', '#e50914', '#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#ffffff', '#18181b'],
  glasses: ['#18181b', '#e50914', '#3b82f6', '#10b981', '#ffd700', '#c0c0c0', '#ec4899', '#ffffff', '#64748b'],
  hat: ['#e50914', '#ea580c', '#f59e0b', '#10b981', '#2563eb', '#8b5cf6', '#ffffff', '#18181b', '#475569'],
  headwear: ['#e50914', '#ea580c', '#f59e0b', '#10b981', '#2563eb', '#8b5cf6', '#ffffff', '#18181b', '#475569'],
  lips: ['#e50914', '#ef4444', '#f43f5e', '#fb7185', '#fda4af', '#f472b6', '#db2777', '#be123c', '#881337'],
  mouth: ['#e50914', '#ef4444', '#f43f5e', '#fb7185', '#fda4af', '#f472b6', '#db2777', '#be123c', '#881337'],
};

const EXCLUDED_COLORS = new Set(['sclera', 'teeth', 'throat', 'uvula', 'tongue', 'ink']);

export interface AvatarConfig {
  style: AvatarStyleId;
  seed: string;
  /** Only option keys that passed `sanitizeOptions` for this style. */
  options: Record<string, string | number | string[]>;
}

/** A component the user can pick a variant for (e.g. Mouth). */
export interface ComponentMeta {
  name: string;
  label: string;
  variants: string[];
  /** False when the style hardcodes this component's probability. */
  hasProbability: boolean;
}

/** A colour group the user can repaint (e.g. Skin). */
export interface ColorMeta {
  name: string;
  label: string;
  /** Real palette from the style definition, offered as swatches. */
  palette: string[];
}

export interface StyleSchema {
  id: AvatarStyleId;
  label: string;
  description: string;
  components: ComponentMeta[];
  colors: ColorMeta[];
}

const STYLE_META: Record<AvatarStyleId, { label: string; description: string }> = {
  'open-peeps': {
    label: 'Open Peeps',
    description: 'Hand-drawn half-body characters with sketchy outlines.',
  },
  adventurer: {
    label: 'Adventurer',
    description: 'Expressive cartoon faces with bold outlines.',
  },
  'big-smile': {
    label: 'Big Smile',
    description: 'Cheerful rounded faces built for small sizes.',
  },
  'big-ears': {
    label: 'Big Ears',
    description: 'Playful heads with oversized round ears.',
  },
  lorelei: {
    label: 'Lorelei',
    description: 'Fine black ink lines with detailed hairstyles.',
  },
  avataaars: {
    label: 'Avataaars',
    description: 'Half-body characters with clothing and accessories.',
  },
  micah: {
    label: 'Micah',
    description: 'Flat-design portraits with bold colour blocking.',
  },
};

/** Labels the generic humaniser would mangle. */
const LABEL_OVERRIDES: Record<string, string> = {
  facialHair: 'Facial Hair',
  frontHair: 'Front Hair',
  hairAccessories: 'Hair Accessories',
  clothesGraphic: 'Clothes Graphic',
  headContrast: 'Head Contrast',
  eyeShadow: 'Eye Shadow',
  sideburns: 'Sideburns',
  bg: 'Background',
  background: 'Background',
};

function humanise(name: string): string {
  const override = LABEL_OVERRIDES[name];
  if (override) return override;
  const spaced = name.replace(/([a-z0-9])([A-Z])/g, '$1 $2');
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/* ------------------------------------------------------------------ *
 * Style loading
 * ------------------------------------------------------------------ */

const loaders: Record<AvatarStyleId, () => Promise<{ default: unknown }>> = {
  'open-peeps': () => import('@dicebear/styles/open-peeps.json'),
  adventurer: () => import('@dicebear/styles/adventurer.json'),
  'big-smile': () => import('@dicebear/styles/big-smile.json'),
  'big-ears': () => import('@dicebear/styles/big-ears.json'),
  lorelei: () => import('@dicebear/styles/lorelei.json'),
  avataaars: () => import('@dicebear/styles/avataaars.json'),
  micah: () => import('@dicebear/styles/micah.json'),
};

export function isAvatarStyleId(value: unknown): value is AvatarStyleId {
  return typeof value === 'string' && (AVATAR_STYLES as readonly string[]).includes(value);
}

const styleCache = new Map<AvatarStyleId, Promise<Style>>();

/** Lazily loads the DiceBear runtime. Cached by the bundler after first use. */
function loadCore(): Promise<typeof import('@dicebear/core')> {
  return import('@dicebear/core');
}

/** Definitions are large, so each one is code-split and fetched on first use. */
export function loadAvatarStyle(id: AvatarStyleId): Promise<Style> {
  const cached = styleCache.get(id);
  if (cached) return cached;

  const promise = (async () => {
    const [{ Style: StyleCtor }, mod] = await Promise.all([loadCore(), loaders[id]()]);
    return new StyleCtor(mod.default as never);
  })();
  // Don't poison the cache — a failed install should be retryable, not fatal.
  promise.catch(() => {
    styleCache.delete(id);
  });
  styleCache.set(id, promise);
  return promise;
}

/* ------------------------------------------------------------------ *
 * Schema — the single source of truth for which options are valid
 * ------------------------------------------------------------------ */

interface OptionSpec {
  type?: string;
  values?: string[];
  min?: number;
  max?: number;
}

type Descriptor = Record<string, OptionSpec>;

const schemaCache = new Map<AvatarStyleId, Promise<StyleSchema>>();

/**
 * Derives the editable surface straight from the style's own option descriptor,
 * so variant names and colour groups can never drift from the definition.
 */
export function loadStyleSchema(id: AvatarStyleId): Promise<StyleSchema> {
  const cached = schemaCache.get(id);
  if (cached) return cached;

  const promise = (async () => {
    const [{ OptionsDescriptor }, style] = await Promise.all([
      loadCore(),
      loadAvatarStyle(id),
    ]);
    const options = new OptionsDescriptor(style).toJSON() as Descriptor;

    const components: ComponentMeta[] = [];
    for (const key of Object.keys(options)) {
      if (!key.endsWith('Variant')) continue;
      const name = key.slice(0, -'Variant'.length);
      const variants = options[key]?.values ?? [];
      if (variants.length === 0) continue;
      components.push({
        name,
        label: humanise(name),
        variants,
        hasProbability: `${name}Probability` in options,
      });
    }

    const colors: ColorMeta[] = [];
    for (const key of Object.keys(options)) {
      if (!key.endsWith('Color')) continue;
      const name = key.slice(0, -'Color'.length);
      // Background is offered separately, not as a character colour.
      if (name === 'background' || EXCLUDED_COLORS.has(name.toLowerCase())) continue;
      colors.push({
        name,
        label: humanise(name),
        palette: paletteFor(style, name),
      });
    }

    return {
      id,
      label: STYLE_META[id].label,
      description: STYLE_META[id].description,
      components,
      colors,
    };
  })();

  promise.catch(() => {
    schemaCache.delete(id);
  });
  schemaCache.set(id, promise);
  return promise;
}

function paletteFor(style: Style, name: string): string[] {
  const group = style.colors().get(name);
  const values = group?.values;
  if (Array.isArray(values) && values.length > 0) {
    return values.map((v: string) => (v.startsWith('#') ? v : `#${v}`));
  }
  const lower = name.toLowerCase();
  for (const [key, palette] of Object.entries(DEFAULT_PALETTES)) {
    if (lower.includes(key.toLowerCase()) || key.toLowerCase().includes(lower)) {
      return palette;
    }
  }
  return ['#e50914', '#f97316', '#eab308', '#22c55e', '#06b6d4', '#3b82f6', '#8b5cf6', '#ec4899', '#ffffff', '#64748b', '#18181b'];
}

/* ------------------------------------------------------------------ *
 * Option validation
 * ------------------------------------------------------------------ */

/** DiceBear rejects named CSS colors — `transparent` returns HTTP 400. */
const HEX_COLOR = /^#?(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

export function isHexColor(value: unknown): value is string {
  if (Array.isArray(value) && value.length > 0 && typeof value[0] === 'string') {
    return HEX_COLOR.test(value[0].trim());
  }
  return typeof value === 'string' && HEX_COLOR.test(value.trim());
}

/**
 * Drops anything the style would reject. Without this a single bad key throws
 * inside `new Avatar()` and takes the React tree down with it.
 */
export function sanitizeOptions(
  schema: Pick<StyleSchema, 'id' | 'components' | 'colors'>,
  input: Record<string, unknown> | undefined,
): Record<string, string | number | string[]> {
  const out: Record<string, string | number | string[]> = {};
  if (!input) return out;

  for (const component of schema.components) {
    const variant = input[`${component.name}Variant`];
    if (typeof variant === 'string' && component.variants.includes(variant)) {
      out[`${component.name}Variant`] = variant;
    }

    if (component.hasProbability) {
      const raw = input[`${component.name}Probability`];
      let num: number | undefined;
      if (typeof raw === 'number' && Number.isFinite(raw)) {
        num = raw;
      } else if (typeof raw === 'string' && /^-?\d+(\.\d+)?$/.test(raw.trim())) {
        num = Number(raw.trim());
      }
      if (num !== undefined) {
        const clamped = Math.max(0, Math.min(100, Math.round(num)));
        out[`${component.name}Probability`] = clamped;
      }
    }
  }

  for (const color of schema.colors) {
    const raw = input[`${color.name}Color`];
    if (isHexColor(raw)) {
      const str = Array.isArray(raw) ? raw[0] : (raw as string);
      const clean = str.trim().replace('#', '');
      out[`${color.name}Color`] = [clean];
    }
  }

  const background = input.backgroundColor;
  if (isHexColor(background)) {
    const str = Array.isArray(background) ? background[0] : (background as string);
    const clean = str.trim().replace('#', '');
    out.backgroundColor = [clean];
  }

  return out;
}

/* ------------------------------------------------------------------ *
 * Rendering
 * ------------------------------------------------------------------ */

export function randomSeed(): string {
  return Math.random().toString(36).slice(2, 10);
}

export function createConfig(style: AvatarStyleId, seed?: string): AvatarConfig {
  return { style, seed: seed || randomSeed(), options: {} };
}

/**
 * Renders the avatar as an SVG data URI. Returns an empty string only if the
 * style itself fails to load, so callers can fall back to a static image.
 */
export async function renderAvatar(config: AvatarConfig, size = 320): Promise<string> {
  try {
    const [schema, style, { Avatar }] = await Promise.all([
      loadStyleSchema(config.style),
      loadAvatarStyle(config.style),
      loadCore(),
    ]);
    const options = sanitizeOptions(schema, config.options);

    try {
      return new Avatar(style, {
        seed: config.seed,
        size,
        ...options,
      }).toDataUri();
    } catch {
      // Last-resort render with no customisation rather than a broken image.
      return new Avatar(style, { seed: config.seed, size }).toDataUri();
    }
  } catch {
    // Style or runtime failed to load (e.g. missing install) — let callers
    // fall back to a static image instead of crashing the React tree.
    return '';
  }
}