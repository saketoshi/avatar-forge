// Static background for the illustration renderer: vertical gradient, soft halo and a few accent shapes.

/** @param {string} hex '#rrggbb' @param {number} a 0..1 */
function rgba(hex, a) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  const n = m ? parseInt(m[1], 16) : 0xffb36b;
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
}

/**
 * Paints the background once (called on resize only).
 * @param {HTMLCanvasElement} cv
 * @param {{top?:string,bottom?:string,accent?:string}|undefined} bg
 * @param {number} w pixel width @param {number} h pixel height
 * @param {{cx:number, cy:number, s:number}} frame head centre in pixels and a scale factor (1 = 300px head)
 */
export function paintBackground(cv, bg, w, h, frame) {
  const b = bg || {};
  const top = b.top || '#fff1dc', bottom = b.bottom || '#ffd9b0', accent = b.accent || '#ffb36b';
  const c = cv.getContext('2d');
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, top); g.addColorStop(1, bottom);
  c.fillStyle = g; c.fillRect(0, 0, w, h);
  const { cx, cy, s } = frame;
  c.save(); c.translate(cx, cy); c.rotate(-0.42);
  c.fillStyle = rgba(accent, 0.14); c.fillRect(-w * 2, 170 * s, w * 4, 60 * s);
  c.fillStyle = 'rgba(255,255,255,0.22)'; c.fillRect(-w * 2, -300 * s, w * 4, 40 * s);
  c.restore();
  const halo = c.createRadialGradient(cx, cy, 40 * s, cx, cy, 340 * s);
  halo.addColorStop(0, 'rgba(255,255,255,0.8)'); halo.addColorStop(0.55, 'rgba(255,255,255,0.3)'); halo.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = halo; c.fillRect(0, 0, w, h);
  c.lineWidth = 9 * s; c.strokeStyle = rgba(accent, 0.32);
  c.beginPath(); c.arc(cx, cy, 235 * s, 0, Math.PI * 2); c.stroke();
  c.lineWidth = 2.5 * s; c.strokeStyle = 'rgba(255,255,255,0.7)';
  c.beginPath(); c.arc(cx, cy, 252 * s, 0, Math.PI * 2); c.stroke();
  let seed = 11;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 14; i++) {
    const x = rnd() * w, y = rnd() * h, r = (14 + rnd() * 40) * s, a = 0.14 + rnd() * 0.18;
    c.fillStyle = i % 2 ? rgba(accent, a) : `rgba(255,255,255,${a + 0.1})`;
    c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
  }
}
