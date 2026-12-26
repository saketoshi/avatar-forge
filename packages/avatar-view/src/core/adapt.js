// Accepts either this package's appearance shape or avatar-forge's
// schemas/appearance.schema.json ({ style: { hair:{shape,color}, outfit:{kind,color,inner,accent}, ... } })
// and returns the normalized internal appearance.
import { normalizeAppearance } from './appearance.js';

const OUTFIT = { shirt: 'tshirt', apron: 'apron', hoodie: 'hoodie', blazer: 'blazer', tshirt: 'tshirt', kimono: 'kimono', labcoat: 'labcoat', cardigan: 'cardigan' };
const ACCESSORY = { hairclip: 'hairpin', bandana: 'bandana', glasses: 'glasses', hairpin: 'hairpin', headband: 'headband', ribbon: 'ribbon' };

const lum = (c) => (0.299 * parseInt(c.slice(1, 3), 16) + 0.587 * parseInt(c.slice(3, 5), 16) + 0.114 * parseInt(c.slice(5, 7), 16)) / 255;
const sat = (c) => { const v = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)); return (Math.max(...v) - Math.min(...v)) / 255; };

/** app `jacket` -> labcoat (near white), blazer (dark) or cardigan (anything else); `outfit.type` overrides. */
function outfitType(outfit) {
  if (OUTFIT[outfit.type]) return OUTFIT[outfit.type];
  if (outfit.kind !== 'jacket') return OUTFIT[outfit.kind];
  const c = hex(outfit.primary || outfit.color);
  if (!c) return 'blazer';
  if (lum(c) > 0.86 && sat(c) < 0.12) return 'labcoat';
  return lum(c) < 0.36 ? 'blazer' : 'cardigan';
}

const hex = (v) => (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v : null);

function mix(a, b, t) {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return '#' + pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, '0')).join('');
}

export function adaptAppearance(input, name) {
  const src = input && typeof input === 'object' ? input : {};
  if (!src.style || typeof src.style !== 'object') {
    return normalizeAppearance({ ...src, name: src.name || name || '', style: src.style === 'mascot' || src.look === 'mascot' ? 'mascot' : 'anime' });
  }
  const s = src.style;
  const hair = s.hair || {};
  const outfit = s.outfit || {};
  const scene = s.scene || {};
  const acc = s.accessory || {};
  const out = {
    name: name || src.name || '',
    style: s.look === 'mascot' || src.look === 'mascot' ? 'mascot' : 'anime',
    skin: s.skin,
    hair: { style: hair.style || hair.shape, bangs: hair.bangs, color: hair.color, highlight: hair.highlight, receding: hair.receding },
    eyes: { color: s.eyes && s.eyes.color, shape: s.eyes && s.eyes.shape, brows: s.eyes && s.eyes.brows },
    face: s.face,
    impression: s.impression,
    outfit: { type: outfitType(outfit), primary: outfit.primary || outfit.color, secondary: outfit.secondary || outfit.inner, accent: outfit.accent },
    accessories: [],
    accessoryColor: s.accessoryColor || acc.color,
    age: s.age,
    build: s.build,
    presentation: s.presentation,
    facialHair: s.facialHair,
    facialHairColor: s.facialHairColor,
  };
  if (hex(hair.color) && !hex(hair.highlight)) out.hair.highlight = mix(hair.color, '#ffffff', 0.28);
  const list = Array.isArray(s.accessories) ? s.accessories : [acc.kind];
  for (const k of list) if (ACCESSORY[k]) out.accessories.push(ACCESSORY[k]);
  const base = hex(scene.color);
  if (base) {
    out.background = { kind: scene.kind === 'shop' ? 'shop' : scene.kind === 'plain' ? 'plain' : 'sparkle', top: mix(base, '#ffffff', 0.55), bottom: base, accent: hex(scene.accent) || mix(base, '#ffffff', 0.2) };
  }
  return normalizeAppearance(out);
}
