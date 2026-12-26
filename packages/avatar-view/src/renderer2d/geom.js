// Small geometry / path helpers shared by the 2D renderer. Paths accept a CanvasRenderingContext2D or a Path2D.

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const TAU = Math.PI * 2;

/**
 * Catmull-Rom spline through a flat [x0,y0,x1,y1,...] list.
 * @param {CanvasRenderingContext2D|Path2D} p
 * @param {number[]} pts
 * @param {boolean} [closed]
 * @param {boolean} [move] start with moveTo (true) or lineTo (false, to chain with a sharp corner)
 */
export function spline(p, pts, closed = false, move = true) {
  const n = pts.length >> 1;
  if (n < 2) return;
  if (move) p.moveTo(pts[0], pts[1]); else p.lineTo(pts[0], pts[1]);
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    let i0 = i - 1, i1 = i, i2 = i + 1, i3 = i + 2;
    if (closed) { i0 = (i0 + n) % n; i2 %= n; i3 %= n; } else { if (i0 < 0) i0 = 0; if (i3 >= n) i3 = n - 1; }
    const x1 = pts[2 * i1], y1 = pts[2 * i1 + 1], x2 = pts[2 * i2], y2 = pts[2 * i2 + 1];
    p.bezierCurveTo(
      x1 + (x2 - pts[2 * i0]) / 6, y1 + (y2 - pts[2 * i0 + 1]) / 6,
      x2 - (pts[2 * i3] - x1) / 6, y2 - (pts[2 * i3 + 1] - y1) / 6,
      x2, y2,
    );
  }
  if (closed) p.closePath();
}

/** Same as spline() but walks the point list backwards. */
export function splineRev(p, pts, move = false) {
  const n = pts.length >> 1;
  const r = new Array(pts.length);
  for (let i = 0; i < n; i++) { r[2 * i] = pts[2 * (n - 1 - i)]; r[2 * i + 1] = pts[2 * (n - 1 - i) + 1]; }
  spline(p, r, false, move);
}

/** Tapered capsule between two circles. */
export function capsule(p, x1, y1, r1, x2, y2, r2) {
  const dx = x2 - x1, dy = y2 - y1;
  const d = Math.hypot(dx, dy);
  if (d < 0.5) { p.moveTo(x1 + Math.max(r1, r2), y1); p.arc(x1, y1, Math.max(r1, r2), 0, TAU); p.closePath(); return; }
  const a = Math.atan2(dy, dx), h = Math.PI / 2;
  p.moveTo(x1 + r1 * Math.cos(a - h), y1 + r1 * Math.sin(a - h));
  p.lineTo(x2 + r2 * Math.cos(a - h), y2 + r2 * Math.sin(a - h));
  p.arc(x2, y2, r2, a - h, a + h);
  p.lineTo(x1 + r1 * Math.cos(a + h), y1 + r1 * Math.sin(a + h));
  p.arc(x1, y1, r1, a + h, a + 3 * h);
  p.closePath();
}

/** Four-point sparkle star. */
export function star4(p, x, y, r, inner = 0.28) {
  for (let i = 0; i < 8; i++) {
    const rr = i % 2 ? r * inner : r, a = (i * Math.PI) / 4 - Math.PI / 2;
    const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
    if (i) p.lineTo(px, py); else p.moveTo(px, py);
  }
  p.closePath();
}

/** Five-point star. */
export function star5(p, x, y, r, rot = 0) {
  for (let i = 0; i < 10; i++) {
    const rr = i % 2 ? r * 0.46 : r, a = (i * Math.PI) / 5 - Math.PI / 2 + rot;
    const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
    if (i) p.lineTo(px, py); else p.moveTo(px, py);
  }
  p.closePath();
}

/** 2D affine helpers: matrices are [a,b,c,d,e,f] as in canvas setTransform. */
export function matMul(m, n) {
  return [
    m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}
export const matT = (x, y) => [1, 0, 0, 1, x, y];
export const matR = (a) => { const c = Math.cos(a), s = Math.sin(a); return [c, s, -s, c, 0, 0]; };
export const matS = (x, y) => [x, 0, 0, y, 0, 0];
export const matApply = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
