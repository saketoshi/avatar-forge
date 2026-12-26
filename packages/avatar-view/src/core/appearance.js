// Fills missing appearance fields with defaults. Renderers only see the result.

export const DEFAULT_APPEARANCE = Object.freeze({
  name: '',
  style: 'anime',
  skin: '#f7dcc9',
  hair: { color: '#4a332b', highlight: '#7a5a4b', style: 'bob', bangs: 'straight' },
  eyes: { color: '#7a4a2a', shape: 'round' },
  outfit: { type: 'hoodie', primary: '#5b8def', secondary: '#f4f6fb', accent: '#ffc857' },
  accessories: [],
  background: { top: '#eef4ff', bottom: '#d5e3ff', accent: '#a9c4ff' },
  vrm: { url: '' },
});

const HAIR_STYLES = ['bob', 'long', 'short', 'ponytail', 'twintails'];
const BANGS = ['straight', 'side', 'parted'];
const EYE_SHAPES = ['round', 'tsurime', 'tareme'];
const OUTFITS = ['apron', 'hoodie', 'blazer', 'tshirt', 'kimono'];
const ACCESSORIES = ['glasses', 'hairpin', 'headband', 'ribbon'];

const isColor = (v) => typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v);
const color = (v, d) => (isColor(v) ? v.toLowerCase() : d);
const oneOf = (v, list, d) => (list.includes(v) ? v : d);

export function normalizeAppearance(input) {
  const a = input && typeof input === 'object' ? input : {};
  const d = DEFAULT_APPEARANCE;
  const hair = a.hair || {};
  const eyes = a.eyes || {};
  const outfit = a.outfit || {};
  const bg = a.background || {};
  const vrm = a.vrm || {};
  return {
    name: typeof a.name === 'string' ? a.name.slice(0, 80) : d.name,
    style: 'anime',
    skin: color(a.skin, d.skin),
    hair: {
      color: color(hair.color, d.hair.color),
      highlight: color(hair.highlight, d.hair.highlight),
      style: oneOf(hair.style, HAIR_STYLES, d.hair.style),
      bangs: oneOf(hair.bangs, BANGS, d.hair.bangs),
    },
    eyes: {
      color: color(eyes.color, d.eyes.color),
      shape: oneOf(eyes.shape, EYE_SHAPES, d.eyes.shape),
    },
    outfit: {
      type: oneOf(outfit.type, OUTFITS, d.outfit.type),
      primary: color(outfit.primary, d.outfit.primary),
      secondary: color(outfit.secondary, d.outfit.secondary),
      accent: color(outfit.accent, d.outfit.accent),
    },
    accessories: Array.isArray(a.accessories)
      ? [...new Set(a.accessories.filter((x) => ACCESSORIES.includes(x)))]
      : [],
    background: {
      top: color(bg.top, d.background.top),
      bottom: color(bg.bottom, d.background.bottom),
      accent: color(bg.accent, d.background.accent),
    },
    vrm: { url: typeof vrm.url === 'string' ? vrm.url : '' },
  };
}

export const APPEARANCE_OPTIONS = { HAIR_STYLES, BANGS, EYE_SHAPES, OUTFITS, ACCESSORIES };
