// Accepts either this package's appearance shape or avatar-forge's
// schemas/appearance.schema.json ({ style: { hair:{shape,color}, outfit:{kind,color,inner,accent}, ... } })
// and returns the normalized internal appearance.
import { normalizeAppearance } from './appearance.js';

const OUTFIT = { shirt: 'tshirt', jacket: 'blazer', apron: 'apron', hoodie: 'hoodie', blazer: 'blazer', tshirt: 'tshirt', kimono: 'kimono' };
const ACCESSORY = { hairclip: 'hairpin', bandana: 'headband', glasses: 'glasses', hairpin: 'hairpin', headband: 'headband', ribbon: 'ribbon' };

const hex = (v) => (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v : null);

function mix(a, b, t) {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return '#' + pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, '0')).join('');
}

export function adaptAppearance(input, name) {
  const src = input && typeof input === 'object' ? input : {};
  if (!src.style || typeof src.style !== 'object') {
    return normalizeAppearance({ ...src, name: src.name || name || '' });
  }
  const s = src.style;
  const hair = s.hair || {};
  const outfit = s.outfit || {};
  const scene = s.scene || {};
  const acc = s.accessory || {};
  const out = {
    name: name || src.name || '',
    skin: s.skin,
    hair: { style: hair.style || hair.shape, bangs: hair.bangs, color: hair.color, highlight: hair.highlight },
    eyes: { color: s.eyes && s.eyes.color, shape: s.eyes && s.eyes.shape },
    outfit: { type: OUTFIT[outfit.type || outfit.kind], primary: outfit.primary || outfit.color, secondary: outfit.secondary || outfit.inner, accent: outfit.accent },
    accessories: [],
  };
  if (hex(hair.color) && !hex(hair.highlight)) out.hair.highlight = mix(hair.color, '#ffffff', 0.28);
  const list = Array.isArray(s.accessories) ? s.accessories : [acc.kind];
  for (const k of list) if (ACCESSORY[k]) out.accessories.push(ACCESSORY[k]);
  const base = hex(scene.color);
  if (base) {
    out.background = { top: mix(base, '#ffffff', 0.55), bottom: base, accent: hex(scene.accent) || mix(base, '#ffffff', 0.2) };
  }
  return normalizeAppearance(out);
}
