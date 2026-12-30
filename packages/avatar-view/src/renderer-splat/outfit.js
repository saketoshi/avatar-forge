// Clothes and belongings for a splat animal, described as data that any AI can write (see outfit-guide.js).
// Everything is measured on the animal itself: one unit is the width of its head, and cloth follows its own surface,
// so the same description fits an owl and a bear. No picture, no download, no code from outside is run.

const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const lim = (v, a, b, d = 0) => Math.min(b, Math.max(a, num(v, d)));
const vec = (v, d = [0, 0, 0], a = -4, b = 4) => d.map((x, i) => lim(Array.isArray(v) ? v[i] : undefined, a, b, x));
const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const colour = (v, d) => { const m = /^#([0-9a-f]{6})$/i.exec(v || ''); return m ? [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255) : d; };
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

export const LIMITS = { items: 10, parts: 60, points: 120000 };
const HEAD = ['headTop', 'brow', 'eyes', 'eyeL', 'eyeR', 'nose', 'earL', 'earR', 'face'];
export const ANCHORS = [...HEAD, 'neck', 'chest', 'belly', 'back', 'hands', 'handL', 'handR', 'groundL', 'groundR', 'groundFront'];
export const SHAPES = ['ball', 'box', 'lathe', 'tube', 'plate', 'wrap', 'cloth'];

/** The animal's solid shape on a coarse grid, blurred, so that surfaces and normals can be read anywhere. */
function field(at, n, blur, grow = 0) {
  const c = 0.02, lo = [-0.9, -0.1, -0.9], N = [90, 62, 90], [nx, ny, nz] = N, B = new Float32Array(nx * ny * nz), id = (x, y, z) => x + nx * (y + ny * z);
  const hit = new Uint16Array(B.length), part = new Uint32Array(at.buffer);
  for (let i = 0; i < n; i++) {
    if (part[i * 8 + 3] >>> 24 < 77 || (part[i * 8 + 7] & 255) === 1) continue;
    const x = Math.floor((at[i * 8] - lo[0]) / c), y = Math.floor((at[i * 8 + 1] - lo[1]) / c), z = Math.floor((at[i * 8 + 2] - lo[2]) / c);
    if (x > 0 && y > 0 && z > 0 && x < nx - 1 && y < ny - 1 && z < nz - 1) hit[id(x, y, z)]++;
  }
  const step = [1, nx, nx * ny], spread = (F, on) => { for (const s of step) { const to = F.slice(); for (let i = s; i < F.length - s; i++) if ((F[i - s] > 0) === on || (F[i + s] > 0) === on) to[i] = on ? 1 : 0; F = to; } return F; };
  const wall = spread(hit.map((v) => (v > 0 ? 1 : 0)), true), air = new Uint8Array(B.length), todo = [0]; air[0] = 1; // small holes are closed first; what the outside air cannot reach is inside
  while (todo.length) {
    const i = todo.pop(), x = i % nx, y = Math.floor(i / nx) % ny, z = Math.floor(i / nx / ny);
    for (const [a, b, d] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      const X = x + a, Y = y + b, Z = z + d; if (X < 0 || Y < 0 || Z < 0 || X >= nx || Y >= ny || Z >= nz) continue;
      const j = id(X, Y, Z); if (!air[j] && !wall[j]) { air[j] = 1; todo.push(j); }
    }
  }
  for (let i = 0; i < B.length; i++) B[i] = air[i] ? 0 : 1;
  let from = spread(B, false);
  for (let k = 0; k < grow; k++) from = spread(from, true);
  for (let k = 0; k < blur; k++) for (const s of step) { const to = new Float32Array(B.length); for (let i = s; i < B.length - s; i++) to[i] = 0.25 * from[i - s] + 0.5 * from[i] + 0.25 * from[i + s]; from = to; }
  const F = from;
  return (x, y, z) => {
    const a = (x - lo[0]) / c - 0.5, b = (y - lo[1]) / c - 0.5, d = (z - lo[2]) / c - 0.5, i = Math.floor(a), j = Math.floor(b), k = Math.floor(d);
    if (i < 0 || j < 0 || k < 0 || i > nx - 2 || j > ny - 2 || k > nz - 2) return 0;
    const u = a - i, v = b - j, w = d - k, o = id(i, j, k), p = o + nx * ny;
    return (1 - w) * ((1 - v) * (F[o] * (1 - u) + F[o + 1] * u) + v * (F[o + nx] * (1 - u) + F[o + nx + 1] * u)) + w * ((1 - v) * (F[p] * (1 - u) + F[p + 1] * u) + v * (F[p + nx] * (1 - u) + F[p + nx + 1] * u));
  };
}

/** Reads the animal once: its shape, its size and the places where things can be put. */
export function measure(pack, data) {
  const at = new Float32Array(data.buffer, data.byteOffset, pack.count * 8), r = pack.rig, tight = field(at, pack.count, 1), soft = field(at, pack.count, 5), hull = field(at, pack.count, 5, 1);
  const ray = (F, o, d, far = 1.6, level = 0.5) => { for (let t = 0; t < far; t += 0.008) if (F(o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t) > level) return [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t]; return null; };
  const front = (x, y, F = tight) => (ray(F, [x, y, 0.88], [0, 0, -1]) || [x, y, 0])[2], rear = (x, y) => (ray(tight, [x, y, -0.88], [0, 0, 1]) || [x, y, 0])[2];
  const mid = (r.eyeL[0] + r.eyeR[0]) / 2, ey = (r.eyeL[1] + r.eyeR[1]) / 2, ez = Math.min(r.eyeL[2], r.eyeR[2]);
  let a = mid, b = mid; // head width a little behind the eyes
  for (let z = ez - 0.16; z < ez; z += 0.02) for (let x = 0; x < 0.6; x += 0.01) { if (tight(mid - x, ey, z) > 0.5) a = Math.min(a, mid - x); if (tight(mid + x, ey, z) > 0.5) b = Math.max(b, mid + x); }
  const unit = Math.max(0.15, b - a), hz = ez - unit * 0.42;
  const crown = (ray(tight, [mid, 0.0 + 1.12, hz], [0, -1, 0]) || [mid, ey + unit * 0.4, hz])[1];
  const ny = r.neck[1], body = (y) => [(a + b) / 2 * 0 + mid * 0.5, y, front(mid * 0.5, y)];
  const hand = (s) => { const y = ny * 0.42, x = mid * 0.5 + s * unit * 0.24; return [x, y, front(x, y)]; };
  const spots = {
    headTop: [mid, crown, hz], brow: [mid, ey + (crown - ey) * 0.45, front(mid, ey + (crown - ey) * 0.45)], eyes: [mid, ey, front(mid, ey)], face: [mid, ey, hz],
    eyeL: r.eyeL, eyeR: r.eyeR, nose: [r.mouth[0], r.mouth[1] + r.mouthSize[1] * 1.6, r.mouth[2]], earL: r.earL, earR: r.earR,
    neck: [mid * 0.5, ny, hz], chest: body(ny * 0.78), belly: body(ny * 0.5), back: [mid * 0.5, ny * 0.8, rear(mid * 0.5, ny * 0.8)],
    handL: r.handL || hand(-1), handR: r.handR || hand(1), groundL: [-unit * 0.95, 0, 0.2], groundR: [unit * 0.95, 0, 0.2], groundFront: [mid * 0.5, 0, front(mid * 0.5, 0.06) + unit * 0.3],
  };
  spots.hands = [0, 1, 2].map((i) => (spots.handL[i] + spots.handR[i]) / 2); spots.hands[2] = Math.max(spots.handL[2], spots.handR[2]);
  const R = (v) => Math.round(v / unit * 100) / 100;
  return { unit, spots, tight, soft, hull, ray, front, rig: r, neckY: ny, headZ: hz,
    size: { eyeApart: R(r.eyeR[0] - r.eyeL[0]), eyeRadius: R(r.eyeSize[0]), eyesBelowHeadTop: R(crown - ey), noseBelowEyes: R(ey - spots.nose[1]), noseInFrontOfEyes: R(r.mouth[2] - ez), neckAboveGround: R(ny), handsAboveGround: R(spots.hands[1]), headTopAboveHands: R(crown - spots.hands[1]), earsApart: R(r.earR[0] - r.earL[0]), earTopAboveHeadTop: R(Math.max(r.earL[1], r.earR[1]) + r.earSize * 0.6 - crown) } };
}

const LIGHT = norm([-0.35, 0.75, 0.65]);
/** Colour of a surface: its pattern, its weave, and a soft studio light. u and v run along the surface in head widths. */
function paint(p, n, u, v, shade) {
  let c = p.color;
  const k = p.scale, U = u / k, V = v / k, f = (x) => x - Math.floor(x);
  if (p.pattern === 'stripes') c = f(V * 5) < 0.5 ? p.color : p.color2;
  else if (p.pattern === 'pinstripes') c = f(U * 9) < 0.16 ? p.color2 : p.color;
  else if (p.pattern === 'check') { const a = f(U * 4) < 0.5, b = f(V * 4) < 0.5, m = (a ? 0.5 : 0) + (b ? 0.5 : 0); c = p.color.map((x, i) => x * (1 - m) + p.color2[i] * m); }
  else if (p.pattern === 'dots') { const V2 = V * 5, U2 = U * 5 + (Math.floor(V2) % 2) * 0.5; c = Math.hypot(f(U2) - 0.5, f(V2) - 0.5) < 0.24 ? p.color2 : p.color; }
  let w = 1, shine = 0;
  if (p.weave === 'knit') { const a = f(u * 26), b = f(v * 22 + Math.abs(a - 0.5) * 1.1); w = 0.8 + 0.28 * Math.sin(Math.PI * b) * (0.65 + 0.35 * Math.sin(Math.PI * f(a * 2))); }
  else if (p.weave === 'straw') w = 0.82 + 0.22 * (f(u * 22) < 0.5 === f(v * 22) < 0.5 ? 1 : 0.3) + 0.06 * hash(Math.floor(u * 40), Math.floor(v * 40));
  else if (p.weave === 'cloth') w = 0.95 + 0.07 * hash(Math.floor(u * 90), Math.floor(v * 90));
  else if (p.weave === 'wood') w = 0.86 + 0.16 * Math.sin(v * 34 + Math.sin(u * 9) * 1.4) ** 2;
  else if (p.weave === 'fluff') w = 0.84 + 0.24 * hash(Math.floor(u * 70), Math.floor(v * 70));
  if (p.weave === 'metal' || p.weave === 'glossy') { const h = Math.max(0, n[0] * -0.25 + n[1] * 0.55 + n[2] * 0.8); shine = h ** (p.weave === 'metal' ? 14 : 40) * 0.65; }
  const l = (0.56 + 0.5 * Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]) + 0.08 * Math.max(0, -n[1] * 0.3 + n[2] * 0.4)) * w * shade;
  return c.map((x) => Math.min(1, x * l + shine));
}

/** Points along a smooth curve through the given ones, about `s` apart. */
function curve(pts, closed, s) {
  const n = pts.length, out = [], P = (i) => pts[closed ? (i + n) % n : Math.min(n - 1, Math.max(0, i))];
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [a, b, c, d] = [P(i - 1), P(i), P(i + 1), P(i + 2)], m = Math.max(1, Math.min(400, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2]) / s)));
    for (let k = 0; k < m; k++) { const t = k / m; out.push([0, 1, 2].map((j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3))); }
  }
  if (!closed) out.push(pts[n - 1]);
  return out;
}

/**
 * Turns an outfit into Gaussians in the pack's own layout.
 * @returns {{data: Uint32Array, count: number, hide: Uint8Array, notes: string[]}} `hide` marks the fur that cloth covers; `notes` says what was not understood.
 */
export function dress(pack, data, body, outfit) {
  const { unit: K, spots } = body, notes = [], out = [], hide = new Uint8Array(pack.count), at = new Float32Array(data.buffer, data.byteOffset, pack.count * 8);
  const S = 0.0056; let part = 4, pad = 0; // pad: how thick the clothes already worn are, so that belts and ties lie on top
  function put(p, n, c, s = S) { if (out.length < LIMITS.points) out.push([p, n, c, s, part]); }
  const tilt = body.rig.neckRange[2], height = (p) => p[1] + tilt * (p[2] - body.rig.neck[2]);

  const items = Array.isArray(outfit?.items) ? outfit.items.slice(0, LIMITS.items) : [];
  for (const item of items) {
    const parts = Array.isArray(item?.parts) ? item.parts.slice(0, LIMITS.parts) : [], first = out.length;
    for (const raw of parts) for (const side of raw?.mirror ? [1, -1] : [1]) {
      if (!SHAPES.includes(raw?.shape)) { notes.push(`unknown shape: ${String(raw?.shape).slice(0, 30)}`); continue; }
      const name = side < 0 ? { eyeL: 'eyeR', eyeR: 'eyeL', earL: 'earR', earR: 'earL', handL: 'handR', handR: 'handL', groundL: 'groundR', groundR: 'groundL' }[raw.on] || raw.on : raw.on;
      const spot = (Object.hasOwn(spots, name) && spots[name]) || (notes.push(`unknown place: ${String(raw.on).slice(0, 30)}`), spots.chest);
      const m = { color: colour(raw.color, [0.7, 0.2, 0.2]), color2: colour(raw.color2, [0.95, 0.93, 0.88]), pattern: raw.pattern, weave: raw.weave || 'cloth', scale: lim(raw.scale, 0.2, 5, 1) };
      const off = vec(raw.at), t = vec(raw.turn, [0, 0, 0], -360, 360).map((d) => d * Math.PI / 180);
      const [sx, cx, sy, cy, sz, cz] = [Math.sin(t[0]), Math.cos(t[0]), Math.sin(t[1]), Math.cos(t[1]), Math.sin(t[2]), Math.cos(t[2])];
      const spin = ([x, y, z]) => { let a = [x, y * cx - z * sx, y * sx + z * cx]; a = [a[0] * cy + a[2] * sy, a[1], -a[0] * sy + a[2] * cy]; a = [a[0] * cz - a[1] * sz, a[0] * sz + a[1] * cz, a[2]]; a[0] *= side; return a; };
      const place = (q) => { const a = spin(q); return [spot[0] + (a[0] + off[0] * side) * K, spot[1] + (a[1] + off[1]) * K, spot[2] + (a[2] + off[2]) * K]; };
      part = HEAD.includes(name) ? 5 : /^ground|^hand/.test(name) ? 6 : 4;
      const s = S / K; // spacing in head widths
      const make = { ball, box, lathe, tube, plate, wrap, cloth }; make[raw.shape]();
      if (raw.shape === 'cloth' && part === 4) pad = Math.max(pad, lim(raw.thick, 0.01, 0.2, 0.04) * K + (pad ? 0.008 : 0));

      function ball() {
        const [a, b, c] = raw.size ? vec(raw.size, [0.1, 0.1, 0.1], 0.005, 3).map((x) => x / 2) : [1, 1, 1].map(() => lim(raw.r, 0.005, 1.5, 0.05));
        const n = Math.min(20000, Math.ceil(12.57 * ((a * b) ** 1.6 / 3 + (a * c) ** 1.6 / 3 + (b * c) ** 1.6 / 3) ** (1 / 1.6) / s / s));
        for (let i = 0; i < n; i++) { const y = 1 - 2 * (i + 0.5) / n, q = Math.sqrt(1 - y * y), h = i * 2.399963, d = [Math.cos(h) * q, y, Math.sin(h) * q], g = norm(spin([d[0] / a, d[1] / b, d[2] / c])); put(place([d[0] * a, d[1] * b, d[2] * c]), g, paint(m, g, Math.atan2(d[0], d[2]) * a, d[1] * b, 1), Math.min(S, a * K, b * K, c * K)); }
      }
      function box() {
        const e = vec(raw.size, [0.2, 0.2, 0.2], 0.005, 3).map((x) => x / 2);
        for (let a = 0; a < 3; a++) { const b = (a + 1) % 3, c = (a + 2) % 3, n1 = Math.max(2, Math.ceil(2 * e[b] / s)), n2 = Math.max(2, Math.ceil(2 * e[c] / s));
          for (const f of [-1, 1]) for (let i = 0; i <= n1; i++) for (let j = 0; j <= n2; j++) { const p = [0, 0, 0], n = [0, 0, 0]; p[a] = f * e[a]; p[b] = (2 * i / n1 - 1) * e[b]; p[c] = (2 * j / n2 - 1) * e[c]; n[a] = f; const g = spin(n), uv = a === 1 ? [p[0], p[2]] : a === 0 ? [p[2], p[1]] : [p[0], p[1]]; put(place(p), g, paint(m, g, uv[0], uv[1], 1)); } }
      }
      function lathe() { // a profile [radius, height] turned about the vertical axis: hats, cups, bowls, bells
        let pr = (Array.isArray(raw.profile) ? raw.profile : [[0.2, 0], [0.2, 0.2], [0, 0.2]]).slice(0, 60).map((q) => [lim(q?.[0], 0, 2), lim(q?.[1], -2, 2)]);
        if (raw.round) pr = curve(pr.map((q) => [...q, 0]), false, s * 2).map((q) => [Math.max(0, q[0]), q[1]]);
        if (name === 'headTop') { // the crown of the head goes into the hat instead of through it
          const low = Math.min(...pr.map((q) => q[1])), brim = Math.max(...pr.map((q) => q[0])), wide = (y) => { let r = 0; for (let i = 0; i + 1 < pr.length; i++) { const [a, b] = [pr[i], pr[i + 1]]; if ((a[1] - y) * (b[1] - y) <= 0) r = r ? Math.min(r, Math.max(a[0], b[0])) : Math.max(a[0], b[0]); } return r; };
          for (let i = 0; i < pack.count; i++) { const y = (at[i * 8 + 1] - spot[1]) / K - off[1]; const p = [at[i * 8], at[i * 8 + 1], at[i * 8 + 2]], ear = [spots.earL, spots.earR].some((e) => Math.hypot(p[0] - e[0], p[1] - e[1]) < body.rig.earSize * 1.1); if (!ear && y > low + 0.02 && Math.hypot((at[i * 8] - spot[0]) / K - off[0] * side, (at[i * 8 + 2] - spot[2]) / K - off[2]) < wide(y) + (brim > wide(y) + 0.14 ? 0.14 : 0.07)) hide[i] = 1; }
        }
        let run = 0;
        for (let i = 0; i + 1 < pr.length; i++) { const [a, b] = [pr[i], pr[i + 1]], len = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.max(1, Math.round(len / s)); if (len < 1e-6) continue;
          const nr = (b[1] - a[1]) / len, nyy = -(b[0] - a[0]) / len;
          for (let j = 0; j < k; j++) { const f = (j + 0.5) / k, r = a[0] + (b[0] - a[0]) * f, y = a[1] + (b[1] - a[1]) * f, c = Math.max(1, Math.round(6.2832 * r / s)); for (let q = 0; q < c; q++) { const h = 6.2832 * (q + (j % 2) * 0.5) / c, g = spin([Math.sin(h) * nr, nyy, Math.cos(h) * nr]); put(place([Math.sin(h) * r, y, Math.cos(h) * r]), g, paint(m, g, h * Math.max(0.12, r), run + len * f, 1)); } } run += len; }
      }
      function skin(path, wide, thick, closed) { // an elliptic tube along a path of finished points
        let run = 0; const n = path.length, ring = Math.max(6, Math.round(6.2832 * Math.sqrt((wide * wide + thick * thick) / 2) / S));
        for (let i = 0; i < n; i++) {
          const a = path[closed ? (i + n - 1) % n : Math.max(0, i - 1)], b = path[closed ? (i + 1) % n : Math.min(n - 1, i + 1)], d = norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), here = path[i], o = here.n || norm(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), up = norm(cross(o, d)), end = closed ? 1 : Math.sqrt(Math.max(0.04, 1 - Math.max(0, 1 - Math.min(i, n - 1 - i) * S / Math.max(thick, 1e-4)) ** 2));
          for (let q = 0; q < ring; q++) { const h = 6.2832 * (q + (i % 2) * 0.5) / ring, u = Math.cos(h) * thick * end, w = Math.sin(h) * wide * end, g = norm([0, 1, 2].map((j) => o[j] * Math.cos(h) / thick + up[j] * Math.sin(h) / wide)); put([0, 1, 2].map((j) => here[j] + o[j] * u + up[j] * w), g, paint(m, g, m.weave === 'knit' ? h * wide / K : run / K, m.weave === 'knit' ? run / K : h * wide / K, 1)); }
          run += Math.hypot(b[0] - here[0], b[1] - here[1], b[2] - here[2]);
        }
      }
      function tube() {
        const pts = (Array.isArray(raw.points) ? raw.points : []).slice(0, 60).map((q) => place(vec(q))); if (pts.length < 2) { notes.push('tube needs points'); return; }
        const r = lim(raw.r, 0.006, 0.6, 0.03) * K, path = curve(pts, !!raw.closed, S);
        if (raw.hug) for (const p of path) { const z = body.front(p[0], p[1], part === 5 ? body.tight : body.hull) + r; p[2] = part === 5 ? Math.max(p[2], z + r) : z + off[2] * K + pad; }
        skin(path, lim(raw.flat, 0.2, 6, 1) * r, r, !!raw.closed);
      }
      function wrap() { // a band around the neck or the body: scarf, collar, necklace, belt; on brow it goes around the forehead, elsewhere on the head over the top from side to side
        if (part === 5 && name !== 'brow') { const r = lim(raw.r, 0.005, 0.4, 0.04) * K, reach = lim(raw.reach, 0.3, 1.4, 1), c = [spots.face[0], spots.eyes[1], body.headZ + off[2] * K], path = []; for (let i = -30; i <= 30; i++) { const h = i / 30 * reach * 1.65, d = [Math.sin(h), Math.cos(h), 0], p = body.ray(body.hull, [c[0] + d[0] * 0.7, c[1] + d[1] * 0.7, c[2]], [-d[0], -d[1], 0], 0.65); const round = (Math.abs(d[0] / (K * 0.52)) ** 3 + Math.max(0, d[1] / (spots.headTop[1] - c[1] + 0.02)) ** 3) ** (-1 / 3); path.push(Math.min(round, p ? Math.hypot(p[0] - c[0], p[1] - c[1]) : 0.2)); } // the ears stand outside the band
          let R = path; for (let k = 0; k < 12; k++) R = R.map((v, i) => Math.max(v * 0.985, 0.25 * R[Math.max(0, i - 1)] + 0.5 * v + 0.25 * R[Math.min(60, i + 1)])); const line = curve(R.map((v, i) => { const h = (i - 30) / 30 * reach * 1.65; return [c[0] + Math.sin(h) * (v + r * 0.6), c[1] + Math.cos(h) * (v + r * 0.6) + off[1] * K, c[2]]; }), false, S); for (const p of line) p.n = norm([p[0] - c[0], p[1] - c[1], 0]); skin(line, r * lim(raw.flat, 0.2, 8, 1.4), r, false); return; }
        const y0 = spot[1] + off[1] * K, slope = lim(raw.slope, -1, 1, name === 'neck' ? tilt : 0), r = lim(raw.r, 0.005, 0.4, 0.05) * K, axis = [part === 5 ? spots.face[0] : spots.neck[0], 0, body.headZ - K * 0.02], path = [];
        for (let i = 0; i < 72; i++) { const h = i / 72 * 6.2832, d = [Math.sin(h), -slope * Math.cos(h), Math.cos(h)], p = body.ray(body.hull, [axis[0] + d[0] * 0.75, y0 + d[1] * 0.75, axis[2] + d[2] * 0.75], [-d[0], -d[1], -d[2]], 0.74); const v = p ? Math.hypot(p[0] - axis[0], p[2] - axis[2]) : 0.05; path.push(part === 5 ? Math.min(v, K * 0.5 / Math.max(0.02, Math.abs(d[0]))) : v); }
        let R = path; for (let k = 0; k < 6; k++) R = R.map((v, i) => Math.max(v * 0.98, 0.25 * R[(i + 71) % 72] + 0.5 * v + 0.25 * R[(i + 1) % 72]));
        const ring = curve(R.map((v, i) => { const h = i / 72 * 6.2832, q = v + r * 0.35 - 0.012 + (part === 5 ? 0 : pad); return [axis[0] + Math.sin(h) * q, y0 - slope * Math.cos(h) * q, axis[2] + Math.cos(h) * q]; }), true, S);
        for (const p of ring) p.n = norm([p[0] - axis[0], 0, p[2] - axis[2]]);
        skin(ring, r * lim(raw.flat, 0.2, 8, 1.4), r, true);
      }
      function plate() { // a flat shape cut from an outline; with hug it lies on the body like an apron or a neckerchief
        const pts = (Array.isArray(raw.points) ? raw.points : []).slice(0, 80).map((q) => [lim(q?.[0], -3, 3), lim(q?.[1], -3, 3)]); if (pts.length < 3) { notes.push('plate needs points'); return; }
        const line = raw.round ? curve(pts.map((q) => [...q, 0]), true, s * 2).map((q) => [q[0], q[1]]) : pts, d = lim(raw.depth, 0.004, 1, 0.03) / 2, xs = line.map((q) => q[0]), ys = line.map((q) => q[1]), back = raw.on === 'back';
        const inside = (x, y) => { let c = false; for (let i = 0, j = line.length - 1; i < line.length; j = i++) { const [a, b] = [line[i], line[j]]; if (a[1] > y !== b[1] > y && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
        const edge = (x, y) => { let e = 9; for (let i = 0, j = line.length - 1; i < line.length; j = i++) { const [a, b] = [line[i], line[j]], l = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 || 1e-9, f = Math.min(1, Math.max(0, ((x - a[0]) * (b[0] - a[0]) + (y - a[1]) * (b[1] - a[1])) / l)); e = Math.min(e, Math.hypot(x - a[0] - f * (b[0] - a[0]), y - a[1] - f * (b[1] - a[1]))); } return e; };
        const put2 = (x, y) => {
          const e = edge(x, y), u = Math.min(1, e / d), z = d * Math.sqrt(Math.max(0, 1 - (1 - u) ** 2)), hem = raw.hem ? 0.86 + 0.14 * smooth(0.012, 0.03, Math.abs(e - 0.035)) : 1;
          if (raw.hug) {
            const p = place([x, y, 0]), F = body.hull, q = back ? body.ray(F, [p[0], p[1], -0.88], [0, 0, 1]) : body.ray(F, [p[0], p[1], 0.88], [0, 0, -1]); if (!q || (back ? q[2] > 0.1 : q[2] < body.headZ - K * 0.7)) return;
            const h = 0.02, g = norm([F(q[0] - h, q[1], q[2]) - F(q[0] + h, q[1], q[2]), F(q[0], q[1] - h, q[2]) - F(q[0], q[1] + h, q[2]), F(q[0], q[1], q[2] - h) - F(q[0], q[1], q[2] + h)]);
            const lift2 = (z + 0.012 + Math.max(0, off[2])) * K + pad, w = 1 / Math.max(0.35, Math.abs(g[2])), k = Math.min(3, Math.ceil(w)); // steep places need more points
            for (let j = 0; j < k; j++) { const f = (j / k - 0.5 + 0.5 / k) * s * K, dy = -(g[1] / (g[2] || 1e-3)) * f, dx = 0; put([q[0] + g[0] * lift2 + dx, q[1] + g[1] * lift2 + f * (k > 1 ? 1 : 0), q[2] + g[2] * lift2 + (k > 1 ? dy : 0)], g, paint(m, g, x, y, hem)); }
          } else for (const f of [1, -1]) { const g = spin([0, 0, f]); put(place([x, y, f * z]), g, paint(m, g, x, y, hem)); }
        };
        for (let y = Math.min(...ys); y <= Math.max(...ys); y += s) for (let x = Math.min(...xs); x <= Math.max(...xs); x += s) if (inside(x, y)) put2(x, y);
        if (!raw.hug) for (let i = 0, j = line.length - 1; i < line.length; j = i++) { const [a, b] = [line[j], line[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.ceil(l / s), w = Math.max(1, Math.round(2 * d / s)); let nn = [b[1] - a[1], a[0] - b[0], 0]; if (inside((a[0] + b[0]) / 2 + nn[0] / (l || 1) * 0.01, (a[1] + b[1]) / 2 + nn[1] / (l || 1) * 0.01)) nn = nn.map((v) => -v); const g = norm(spin(norm(nn))); if (d > s) for (let q = 0; q < k; q++) for (let h = 0; h <= w; h++) put(place([a[0] + (b[0] - a[0]) * q / k, a[1] + (b[1] - a[1]) * q / k, (2 * h / w - 1) * d]), g, paint(m, g, a[0] + a[1], h * s, 1)); }
      }
      function cloth() { // a garment: the animal's own surface, moved outwards. from/to: 0 = ground, 1 = neck
        const over = raw.on === 'headTop' || raw.on === 'face' ? 'head' : 'body', F = body.tight, thick = lim(raw.thick, 0.01, 0.2, 0.04) * K + (raw.on === 'headTop' || raw.on === 'face' ? 0 : pad), open = lim(raw.open, 0, 1, 0) * K, wideAt = spots.neck[0];
        const crown = spots.headTop[1] + K * 0.4, y1 = over === 'head' ? spots.eyes[1] + lim(raw.from, -1, 1.5, 0.3) * K : lim(raw.from, 0, 1, 0.35) * body.neckY, y2 = over === 'head' ? crown : lim(raw.to, 0, 1.15, 1) * body.neckY, top = body.neckY;
        const inR = (p, e = 0) => (over === 'head' ? p[1] - 0.3 * (p[2] - spots.brow[2]) > y1 - e && p[1] > spots.nose[1] : p[1] > y1 - e && height(p) < y2 + tilt * Math.max(0, spots.chest[2] - body.rig.neck[2]) + e && p[1] < top + (p[2] < body.headZ + K * 0.1 ? 0.12 : 0.02) + e) && !(open && p[2] > body.headZ && Math.abs(p[0] - wideAt) < open * (1 + 0.5 * smooth(y1, y2, p[1])) - e);
        part = over === 'head' ? 5 : 4;
        const lo = [-0.7, over === 'head' ? y1 - 0.15 : y1 - 0.02, -0.85], hi = [0.7, over === 'head' ? 1.12 : top + 0.08, 0.85], g = 0.02, L = 0.42, C = S * 1.35;
        for (let ax = 0; ax < 3; ax++) { const b = (ax + 1) % 3, c = (ax + 2) % 3, q = [0, 0, 0];
          for (q[b] = lo[b]; q[b] < hi[b]; q[b] += C) for (q[c] = lo[c]; q[c] < hi[c]; q[c] += C) { let was = null; 
            for (q[ax] = lo[ax]; q[ax] < hi[ax]; q[ax] += g) { const f = F(q[0], q[1], q[2]) - L; if (was !== null && f > 0 !== was > 0) {
              const p = q.slice(); p[ax] -= g * f / (f - was); if (inR(p)) { const h = 0.02, G = [F(p[0] - h, p[1], p[2]) - F(p[0] + h, p[1], p[2]), F(p[0], p[1] - h, p[2]) - F(p[0], p[1] + h, p[2]), F(p[0], p[1], p[2] - h) - F(p[0], p[1], p[2] + h)], n = norm(G);
                if (Math.abs(n[ax]) >= Math.max(Math.abs(n[b]), Math.abs(n[c])) * 0.98) { const e = Math.min(p[1] - y1, over === 'head' ? 1 : y2 - p[1]), puff = thick * (e < 0.05 && m.weave === 'knit' ? 1.15 : 1), P2 = p.map((v, i) => v + n[i] * puff), fold = Math.min(1.06, Math.max(0.55, 1.45 - 0.95 * body.soft(P2[0], P2[1], P2[2])));
                  const hem = raw.hem !== false && p[1] - y1 < K * 0.07 ? 0.86 : 1; put(P2, n, paint(m, n, Math.atan2(p[0] - wideAt, p[2] - body.headZ) * K * 1.1 / K, p[1] / K, fold * hem), C); } } } was = f; } } }
        for (let i = 0; i < pack.count; i++) { const p = [at[i * 8], at[i * 8 + 1], at[i * 8 + 2]]; if ((data[i * 8 + 7] & 255) !== 1 && inR(p, -0.006)) hide[i] = 1; }
      }
    }
    if (parts.some((q) => q?.on === 'hands')) { // what is held stands in front of the body, however round the body is
      const deep = []; for (let i = first; i < out.length; i += 7) { const [x, y, z] = out[i][0], q = body.ray(body.tight, [x, y, 0.88], [0, 0, -1], 1.1); if (q && q[1] < body.neckY) deep.push(q[2] - z); }
      deep.sort((a, b) => a - b); const push = Math.min(K * 0.7, Math.max(0, (deep[Math.floor(deep.length * 0.97)] ?? 0) + pad + 0.01));
      if (push) for (let i = first; i < out.length; i++) out[i][0][2] += push;
    }
  }
  if (out.length >= LIMITS.points) notes.push('too many points: the rest was left out');
  const n = out.length, d = new Uint32Array(n * 8), f = new Float32Array(d.buffer);
  out.forEach(([p, g, c, s, w], i) => {
    f.set(p, i * 8); d[i * 8 + 3] = (c[0] * 255 | c[1] * 255 << 8 | c[2] * 255 << 16 | 246 << 24) >>> 0;
    const a = (s * 0.66) ** 2 * 1024, b = (s * 0.2) ** 2 * 1024 - a, q = (x, y) => (x === y ? a : 0) + b * g[x] * g[y];
    d[i * 8 + 4] = half(q(0, 0)) | half(q(0, 1)) << 16; d[i * 8 + 5] = half(q(0, 2)) | half(q(1, 1)) << 16; d[i * 8 + 6] = half(q(1, 2)) | half(q(2, 2)) << 16; d[i * 8 + 7] = w;
  });
  return { data: d, count: n, hide, notes };
}

const F32 = new Float32Array(1), I32 = new Int32Array(F32.buffer);
function half(v) { F32[0] = v; const x = I32[0], s = x >>> 16 & 0x8000, e = (x >>> 23 & 255) - 112; if (e <= 0) return e < -10 ? s : s | ((x & 0x7fffff | 0x800000) >> 1 - e) + 0x1000 >> 13; return e > 30 ? s | 0x7bff : (s | e << 10 | x >>> 13 & 0x3ff) + (x >>> 12 & 1); }
