// Static background: vertical gradient plus soft decorative shapes in the accent colour.
import { rgba, mix, tone } from './color.js';
import { star4, TAU } from './geom.js';

/**
 * Paints the background once into a canvas of the given pixel size (cached by the renderer).
 * @param {HTMLCanvasElement|OffscreenCanvas} cv
 * @param {{top:string,bottom:string,accent:string}} bg
 * @param {number} w pixel width @param {number} h pixel height
 * @param {{cx:number, cy:number, s:number}} frame head centre in pixels and design->pixel scale
 */
/** Soft, low-contrast shop interior hint: awning stripes, shelves with goods, all blurred. */
function paintShop(c, bg, w, h, s) {
  const acc = bg.accent, wood = mix(mix(bg.bottom, '#8a6a4a', 0.35), '#ffffff', 0.25), dark = mix(bg.bottom, '#3a4a5a', 0.3);
  c.save();
  try { c.filter = 'blur(' + Math.max(2, 5 * s) + 'px)'; } catch (e) { /* no filter support: just unblurred */ }
  // back wall panel
  c.fillStyle = rgba(mix(bg.bottom, '#ffffff', 0.35), 0.6); c.fillRect(0, h * 0.2, w, h * 0.8);
  // shelves with goods
  const sh = 150 * s, bw = 46 * s;
  let seed = 11;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const cols = [acc, mix(acc, '#ffffff', 0.5), mix(bg.bottom, '#f4d35e', 0.6), mix(bg.bottom, '#ffffff', 0.6), dark];
  for (let y = h * 0.2 + sh; y < h + sh; y += sh) {
    for (let x = -bw * 0.5; x < w; ) {
      const ww = bw * (0.6 + rnd() * 0.7), hh = sh * (0.35 + rnd() * 0.4);
      c.fillStyle = rgba(cols[(rnd() * cols.length) | 0], 0.3);
      if (rnd() < 0.5) c.fillRect(x, y - hh, ww, hh);
      else { c.beginPath(); c.ellipse(x + ww / 2, y - hh / 2, ww / 2, hh / 2, 0, 0, TAU); c.fill(); c.fillRect(x + ww * 0.1, y - hh * 0.5, ww * 0.8, hh * 0.5); }
      x += ww + bw * (0.15 + rnd() * 0.3);
    }
    c.fillStyle = rgba(wood, 0.75); c.fillRect(0, y, w, 12 * s);
    c.fillStyle = rgba(dark, 0.12); c.fillRect(0, y + 12 * s, w, 10 * s);
  }
  // striped awning along the top
  const ah = h * 0.15, sw = 70 * s;
  for (let x = 0, i = 0; x < w; x += sw, i++) {
    c.fillStyle = i % 2 ? rgba('#ffffff', 0.75) : rgba(acc, 0.5);
    c.beginPath(); c.rect(x, 0, sw, ah); c.arc(x + sw / 2, ah, sw / 2, 0, Math.PI); c.fill();
  }
  c.restore();
  // veil to keep the contrast low behind the character
  c.fillStyle = rgba(mix(bg.top, '#ffffff', 0.4), 0.34); c.fillRect(0, 0, w, h);
}

export function paintBackground(cv, bg, w, h, frame) {
  const c = cv.getContext('2d');
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, bg.top);
  g.addColorStop(1, bg.bottom);
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
  const s = frame.s, cx = frame.cx, cy = frame.cy;
  const acc = bg.accent, accLight = mix(acc, '#ffffff', 0.55), accDeep = tone(acc, -6, 0.05, -0.08);
  if (bg.kind === 'plain' || bg.kind === 'shop') {
    if (bg.kind === 'shop') paintShop(c, bg, w, h, s);
    const halo = c.createRadialGradient(cx, cy + 20 * s, 40 * s, cx, cy + 20 * s, 360 * s);
    halo.addColorStop(0, 'rgba(255,255,255,' + (bg.kind === 'shop' ? 0.5 : 0.6) + ')');
    halo.addColorStop(0.6, 'rgba(255,255,255,0.18)');
    halo.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = halo; c.fillRect(0, 0, w, h);
    const fg = c.createLinearGradient(0, h * 0.7, 0, h);
    fg.addColorStop(0, rgba(accDeep, 0)); fg.addColorStop(1, rgba(accDeep, bg.kind === 'shop' ? 0.12 : 0.16));
    c.fillStyle = fg; c.fillRect(0, h * 0.7, w, h * 0.3);
    return;
  }

  // diagonal soft bands
  c.save();
  c.translate(cx, cy);
  c.rotate(-0.42);
  c.fillStyle = rgba(accLight, 0.28);
  c.fillRect(-w * 2, 150 * s, w * 4, 70 * s);
  c.fillStyle = rgba(acc, 0.16);
  c.fillRect(-w * 2, 240 * s, w * 4, 26 * s);
  c.fillStyle = rgba('#ffffff', 0.22);
  c.fillRect(-w * 2, -330 * s, w * 4, 46 * s);
  c.restore();

  // big halo behind the head
  const halo = c.createRadialGradient(cx, cy + 20 * s, 40 * s, cx, cy + 20 * s, 330 * s);
  halo.addColorStop(0, 'rgba(255,255,255,0.75)');
  halo.addColorStop(0.55, 'rgba(255,255,255,0.28)');
  halo.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = halo;
  c.fillRect(0, 0, w, h);

  // ring + disc
  c.lineWidth = 10 * s;
  c.strokeStyle = rgba(acc, 0.35);
  c.beginPath(); c.arc(cx, cy + 10 * s, 232 * s, 0, TAU); c.stroke();
  c.lineWidth = 2.5 * s;
  c.strokeStyle = rgba('#ffffff', 0.7);
  c.beginPath(); c.arc(cx, cy + 10 * s, 250 * s, 0, TAU); c.stroke();

  // bokeh circles (fixed pseudo-random layout, spread over the whole canvas)
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 16; i++) {
    const x = rnd() * w, y = rnd() * h, r = (14 + rnd() * 46) * s;
    const dx = (x - cx) / (190 * s), dy = (y - cy) / (240 * s);
    if (dx * dx + dy * dy < 0.6) continue;
    c.fillStyle = rgba(i % 3 === 0 ? '#ffffff' : i % 3 === 1 ? acc : accLight, 0.16 + rnd() * 0.2);
    c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
  }
  // sparkles
  for (let i = 0; i < 9; i++) {
    const x = rnd() * w, y = rnd() * h * 0.8, r = (7 + rnd() * 11) * s;
    c.fillStyle = rgba(i % 2 ? '#ffffff' : accDeep, i % 2 ? 0.85 : 0.5);
    c.beginPath(); star4(c, x, y, r); c.fill();
  }
  // floor glow at the bottom
  const fg = c.createLinearGradient(0, h * 0.72, 0, h);
  fg.addColorStop(0, rgba(accDeep, 0));
  fg.addColorStop(1, rgba(accDeep, 0.22));
  c.fillStyle = fg;
  c.fillRect(0, h * 0.72, w, h * 0.28);
}
