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
export function paintBackground(cv, bg, w, h, frame) {
  const c = cv.getContext('2d');
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, bg.top);
  g.addColorStop(1, bg.bottom);
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
  const s = frame.s, cx = frame.cx, cy = frame.cy;
  const acc = bg.accent, accLight = mix(acc, '#ffffff', 0.55), accDeep = tone(acc, -6, 0.05, -0.08);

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
