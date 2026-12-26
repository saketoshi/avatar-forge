// Fills missing appearance fields with defaults. Renderers only see the result.

export const DEFAULT_APPEARANCE = Object.freeze({
  name: '',
  style: 'anime',
  skin: '#f7dcc9',
  hair: { color: '#4a332b', highlight: '#7a5a4b', style: 'bob', bangs: 'straight' },
  eyes: { color: '#7a4a2a', shape: 'round', brows: 'soft' },
  face: 'oval',
  impression: '',
  outfit: { type: 'hoodie', primary: '#5b8def', secondary: '#f4f6fb', accent: '#ffc857' },
  accessories: [],
  accessoryColor: '',
  age: 'young',
  build: 'standard',
  presentation: 'feminine',
  facialHair: 'none',
  facialHairColor: '',
  background: { kind: 'sparkle', top: '#eef4ff', bottom: '#d5e3ff', accent: '#a9c4ff' },
  vrm: { url: '' },
});

const HAIR_STYLES = ['bob', 'long', 'short', 'ponytail', 'twintails', 'buzz', 'balding'];
const AGES = ['young', 'adult', 'elder'];
const BUILDS = ['slim', 'standard', 'sturdy'];
const PRESENTATIONS = ['feminine', 'masculine', 'neutral'];
const FACIAL_HAIR = ['none', 'mustache', 'beard', 'stubble'];
const BANGS = ['straight', 'side', 'parted'];
const EYE_SHAPES = ['round', 'tsurime', 'tareme', 'narrow'];
const BROWS = ['soft', 'straight', 'arched', 'thick'];
const FACES = ['round', 'oval', 'sharp'];
const IMPRESSIONS = ['bright', 'cool', 'gentle'];
const SCENES = ['sparkle', 'plain', 'shop'];
// defaults picked by `impression` when the specific field is absent
const IMPRESSION_DEFAULTS = {
  bright: { shape: 'round', brows: 'arched', face: 'oval' },
  cool: { shape: 'narrow', brows: 'straight', face: 'sharp' },
  gentle: { shape: 'tareme', brows: 'soft', face: 'round' },
};
const OUTFITS = ['apron', 'hoodie', 'blazer', 'tshirt', 'kimono', 'labcoat', 'cardigan'];
const ACCESSORIES = ['glasses', 'hairpin', 'headband', 'ribbon', 'bandana'];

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
  const impression = oneOf(a.impression, IMPRESSIONS, '');
  const imp = IMPRESSION_DEFAULTS[impression] || { shape: d.eyes.shape, brows: d.eyes.brows, face: d.face };
  return {
    name: typeof a.name === 'string' ? a.name.slice(0, 80) : d.name,
    style: a.style === 'mascot' ? 'mascot' : 'anime',
    skin: color(a.skin, d.skin),
    hair: {
      color: color(hair.color, d.hair.color),
      highlight: color(hair.highlight, d.hair.highlight),
      style: oneOf(hair.style, HAIR_STYLES, d.hair.style),
      bangs: oneOf(hair.bangs, BANGS, d.hair.bangs),
      receding: hair.receding === true,
    },
    eyes: {
      color: color(eyes.color, d.eyes.color),
      shape: oneOf(eyes.shape, EYE_SHAPES, imp.shape),
      brows: oneOf(eyes.brows, BROWS, imp.brows),
    },
    face: oneOf(a.face, FACES, imp.face),
    impression,
    outfit: {
      type: oneOf(outfit.type, OUTFITS, d.outfit.type),
      primary: color(outfit.primary, d.outfit.primary),
      secondary: color(outfit.secondary, d.outfit.secondary),
      accent: color(outfit.accent, d.outfit.accent),
    },
    accessories: Array.isArray(a.accessories)
      ? [...new Set(a.accessories.filter((x) => ACCESSORIES.includes(x)))]
      : [],
    accessoryColor: color(a.accessoryColor, ''),
    age: oneOf(a.age, AGES, d.age),
    build: oneOf(a.build, BUILDS, d.build),
    presentation: oneOf(a.presentation, PRESENTATIONS, d.presentation),
    facialHair: oneOf(a.facialHair, FACIAL_HAIR, d.facialHair),
    facialHairColor: color(a.facialHairColor, ''),
    background: {
      kind: oneOf(bg.kind, SCENES, d.background.kind),
      top: color(bg.top, d.background.top),
      bottom: color(bg.bottom, d.background.bottom),
      accent: color(bg.accent, d.background.accent),
    },
    vrm: { url: typeof vrm.url === 'string' ? vrm.url : '' },
  };
}

export const APPEARANCE_OPTIONS = { HAIR_STYLES, BANGS, EYE_SHAPES, BROWS, FACES, IMPRESSIONS, OUTFITS, ACCESSORIES, SCENES, AGES, BUILDS, PRESENTATIONS, FACIAL_HAIR };
