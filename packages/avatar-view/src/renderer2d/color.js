// Colour helpers: every shade used by the 2D renderer is derived in code from the appearance colours.

/** @param {string} hex '#rrggbb' @returns {[number,number,number]} 0..255 */
export function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** @returns {[number,number,number]} h in degrees, s/l 0..1 */
export function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  const l = (mx + mn) / 2;
  let h = 0, s = 0;
  if (mx !== mn) {
    const d = mx - mn;
    s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    if (mx === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (mx === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  return [h, s, l];
}

export function hslToHex(h, s, l) {
  h = ((h % 360) + 360) % 360;
  s = Math.min(1, Math.max(0, s));
  l = Math.min(1, Math.max(0, l));
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0, g = 0, b = 0;
  if (h < 60) { r = c; g = x; } else if (h < 120) { r = x; g = c; } else if (h < 180) { g = c; b = x; }
  else if (h < 240) { g = x; b = c; } else if (h < 300) { r = x; b = c; } else { r = c; b = x; }
  const to = (v) => Math.round((v + m) * 255).toString(16).padStart(2, '0');
  return '#' + to(r) + to(g) + to(b);
}

/** Relative HSL shift. @param {string} hex @param {number} dh degrees @param {number} ds @param {number} dl */
export function tone(hex, dh, ds, dl) {
  const [r, g, b] = hexToRgb(hex);
  const [h, s, l] = rgbToHsl(r, g, b);
  return hslToHex(h + dh, s + ds, l + dl);
}

/** Cel-shadow colour: darker, a little more saturated, hue pulled towards cool violet. */
export function shadow(hex, amount = 0.12) {
  const [r, g, b] = hexToRgb(hex);
  let [h, s, l] = rgbToHsl(r, g, b);
  const target = 265;
  const d = ((target - h + 540) % 360) - 180;
  // near-white fabrics get a cool grey shadow instead of a saturated one
  const pale = Math.min(1, Math.max(0, (l - 0.8) / 0.17));
  h += d * (0.05 + 0.08 * pale);
  s = s * (0.88 - 0.66 * pale) + (s > 0.05 ? 0.02 : 0);
  return hslToHex(h, s, l - amount * (0.5 + l * 0.55));
}

/** Line-art colour for a fill colour: a deep, slightly saturated version (never pure black). */
export function lineOf(hex, k = 0.42) {
  const [r, g, b] = hexToRgb(hex);
  const [h, s, l] = rgbToHsl(r, g, b);
  return hslToHex(h - 6, Math.min(0.6, s * 0.75 + 0.1), Math.max(0.1, Math.min(0.34, l * k)));
}

export function mix(a, b, t) {
  const A = hexToRgb(a), B = hexToRgb(b);
  const to = (i) => Math.round(A[i] + (B[i] - A[i]) * t).toString(16).padStart(2, '0');
  return '#' + to(0) + to(1) + to(2);
}

export function rgba(hex, a) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}

export function luminance(hex) {
  const [r, g, b] = hexToRgb(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

/**
 * Builds the whole palette for one appearance.
 * @param {object} a normalized appearance
 */
export function buildPalette(a) {
  const skin = a.skin;
  const hair = a.hair.color;
  const o = a.outfit;
  const set = (c) => ({ base: c, light: tone(c, 0, 0, 0.07), shade: shadow(c, 0.13), deep: shadow(c, 0.26), line: lineOf(c) });
  const hairLum = luminance(hair);
  const hrgb = hexToRgb(hair);
  // grey / white hair: neutral cool-grey shades instead of the hue-derived (brownish) ones
  const greyHair = hairLum > 0.5 && (Math.max(...hrgb) - Math.min(...hrgb)) / 255 < 0.05;
  const elderPale = a.age === 'elder' && hairLum > 0.6;
  const C = {
    skin,
    skinShade: tone(skin, -5, -0.02, -0.085),
    skinDeep: tone(skin, -10, 0.05, -0.17),
    skinLight: tone(skin, 4, 0, 0.04),
    skinLine: (() => { const [h, s] = rgbToHsl(...hexToRgb(skin)); return hslToHex(h - 14, Math.min(0.5, s * 0.6 + 0.12), 0.3); })(),
    blush: '#ff6f86',
    hair,
    hairLight: tone(hair, 0, 0.02, 0.06),
    hairShade: shadow(hair, 0.14),
    hairDeep: shadow(hair, 0.27),
    hairLine: lineOf(hair, 0.4),
    hairHi: a.hair.highlight,
    hairShine: mix(a.hair.highlight, '#ffffff', hairLum > 0.6 ? 0.75 : 0.45),
    lash: mix(lineOf(hair, 0.3), '#1b1218', 0.6),
    brow: mix(lineOf(hair, 0.55), '#2a1d1d', hairLum > 0.6 ? 0.35 : 0.15),
    eye: a.eyes.color,
    eyeDark: tone(a.eyes.color, -8, 0.05, -0.24),
    eyeDeep: tone(a.eyes.color, -12, 0, -0.4),
    eyeLight: tone(a.eyes.color, 14, 0.15, 0.24),
    p: set(o.primary),
    s: set(o.secondary),
    a: set(o.accent),
    acc: set(a.accessoryColor || o.accent),
    bottom: set(mix(tone(o.primary, 0, -0.2, -0.3), '#2b3048', 0.55)),
    mouthIn: '#8a2f3a',
    mouthDeep: '#5e1d2a',
    tongue: '#f38a93',
    white: '#fffdfa',
  };
  if (greyHair) {
    C.hairShade = mix(hair, '#8088a0', 0.3); C.hairDeep = mix(hair, '#6a7088', 0.5); C.hairLine = mix(hair, '#4a4f62', 0.82);
    C.hairLight = mix(hair, '#ffffff', 0.35);
  }
  if (elderPale) C.brow = mix(hair, '#6d7080', 0.32);
  C.facial = a.facialHairColor || (greyHair ? mix(hair, '#ffffff', 0.15) : hair);
  C.facialLine = a.facialHairColor ? lineOf(a.facialHairColor) : C.hairLine;
  C.facialShade = a.facialHairColor ? shadow(a.facialHairColor, 0.14) : C.hairShade;
  return C;
}
