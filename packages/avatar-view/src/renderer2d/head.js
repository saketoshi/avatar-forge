// Head: face, eyes, mouth, hair, accessories and manga symbols.
// Everything is drawn in "head space" (origin = head centre, +y down, face ~200 units tall).
// A cheap pseudo-3D projection shifts each point by its depth z, which gives the parallax for yaw / pitch.
import { clamp, lerp, smooth, spline, splineRev, star4, star5, TAU } from './geom.js';
import { rgba } from './color.js';

export const LW = 2.0;
/** hairline width for inner details */
export const LWI = 1.25;
const EYE_K = 1.16, EYE_X = 44.5, EYE_Y = 19;

let sy = 0, cy = 1, sp = 0;

/** Sets the head projection for this frame. @param {number} yaw rad (+ = faces screen right) @param {number} pitch rad (+ = looks down) */
export function setHeadProjection(yaw, pitch) {
  sy = Math.sin(yaw); cy = Math.cos(yaw); sp = Math.sin(pitch);
}
const px = (x, z) => x + z * sy - x * (1 - cy) * (z / 60);
const py = (y, z) => y + z * sp * 0.9;
/** depth of the hair / face surface for a given x (sphere-like) */
const zf = (x) => 58 * Math.sqrt(Math.max(0, 1 - (x / 100) * (x / 100)));

/** projects a flat [x,y,z,...] list to a flat [x,y,...] list */
function P3(a) {
  const o = new Array((a.length / 3) * 2);
  for (let i = 0, j = 0; i < a.length; i += 3) { o[j++] = px(a[i], a[i + 2]); o[j++] = py(a[i + 1], a[i + 2]); }
  return o;
}

function mirror3(right) {
  // right: points from chin (x=0) up to the top (x=0); returns a closed loop
  const out = right.slice();
  for (let i = right.length / 3 - 2; i >= 1; i--) out.push(-right[i * 3], right[i * 3 + 1], right[i * 3 + 2]);
  return out;
}

const JAW = {
  oval: [0, 103, 46, 20, 99.5, 45, 45, 86.5, 38, 67, 62, 27, 80.5, 30, 14],
  round: [0, 98.5, 46, 26, 96.5, 45, 55, 86, 38, 75.5, 63.5, 27, 85, 31, 14],
  sharp: [0, 110, 46, 12.5, 103, 45, 34, 85, 38, 57, 58, 27, 75.5, 27, 14],
};
function jawOf(kind, A) {
  const j = (JAW[kind] || JAW.oval).slice();
  if (!A) return j;
  const masc = A.presentation === 'masculine', neu = A.presentation === 'neutral';
  const k = masc ? 1 : neu ? 0.4 : 0;
  // squarer jaw: wider chin and jaw corner
  j[3] += 8 * k; j[4] += 2.5 * k; j[6] += 9 * k; j[7] += 5 * k; j[9] += 6 * k; j[10] += 5 * k; j[12] += 2.5 * k; j[1] += 1.5 * k;
  const long = A.age === 'elder' ? 3 : A.age === 'adult' ? 2.5 : 0;
  j[1] += long; j[4] += long; j[7] += long * 0.8;
  if (A.age === 'elder') { j[6] += 3; j[7] += 2; j[9] += 1.5; j[10] += 4; }
  return j;
}
const faceLoop = (kind, A) => mirror3([
  ...jawOf(kind, A), 86, -8, 5, 88, -48, 0, 77, -90, 0, 45, -117, 0, 0, -126, 0,
]);

const CAP = [-97, -2, -102, -44, -94, -90, -68, -124, -32, -140, 0, -143.5, 32, -140, 68, -124, 94, -90, 102, -44, 97, -2];

// ---------------------------------------------------------------------------------------------
// Hair chains: start + [x, y, u, v] nodes. Each node is reached with a quadratic curve whose
// control point is start + (node - start) * (u, v). Sharp corners at every node.
// ---------------------------------------------------------------------------------------------

const FRINGE = {
  straight: { start: [90, 6], segs: [
    [75, -2, 0.5, 0.9], [63, -24, 0.7, 0.3],
    [47, -9, 0.3, 0.75], [38, -27, 0.7, 0.25],
    [21, -11, 0.3, 0.75], [12, -29, 0.7, 0.25],
    [-3, -12, 0.3, 0.75], [-12, -29, 0.7, 0.25],
    [-27, -11, 0.3, 0.75], [-37, -27, 0.7, 0.25],
    [-51, -9, 0.3, 0.75], [-62, -24, 0.7, 0.25],
    [-75, -2, 0.3, 0.7], [-90, 6, 0.5, 0.1],
  ] },
  side: { start: [90, 6], segs: [
    [72, -2, 0.5, 0.9], [50, -74, 0.9, 0.35],
    [-16, -10, 0.72, 0.12], [-24, -40, 0.9, 0.4],
    [-50, -7, 0.35, 0.75], [-58, -34, 0.8, 0.35],
    [-74, -1, 0.3, 0.75], [-90, 6, 0.5, 0.1],
  ] },
  parted: { start: [90, 6], segs: [
    [76, 2, 0.5, 0.9], [66, -30, 0.8, 0.3],
    [57, -6, 0.2, 0.7], [3, -90, 0.18, 0.75],
    [-57, -6, 0.82, 0.25], [-66, -30, 0.8, 0.3],
    [-76, 2, 0.2, 0.7], [-90, 6, 0.5, 0.1],
  ] },
};

function mirrorChain(start, right) {
  const segs = right.map((s) => s.slice());
  for (let i = right.length - 2; i >= -1; i--) {
    const target = i >= 0 ? right[i] : start;
    const from = right[i + 1];
    segs.push([-target[0], target[1], 1 - from[2], 1 - from[3]]);
  }
  return { start, segs };
}

const BACK = {
  bob: mirrorChain([0, -141], [
    [105, -60, 1, 0], [115, 40, 0.9, 0.4], [99, 110, -0.4, 0.75],
    [80, 124, 0.5, 1.1], [64, 108, 0.6, 0.1], [44, 122, 0.3, 0.9], [0, 112, 0.5, 0],
  ]),
  long: mirrorChain([0, -141], [
    [105, -60, 1, 0], [119, 60, 0.9, 0.4], [128, 210, 0.7, 0.5], [116, 326, 0.2, 0.6],
    [98, 292, 0.5, 0.1], [76, 338, 0.2, 0.8], [52, 302, 0.6, 0.1], [26, 340, 0.3, 0.8], [0, 310, 0.6, 0.1],
  ]),
  short: mirrorChain([0, -141], [
    [103, -60, 1, 0], [107, 26, 1.2, 0.5], [102, 66, -0.6, 0.6],
    [84, 50, 0.5, 0.1], [68, 84, 0.2, 0.8], [50, 64, 0.6, 0.1], [30, 88, 0.3, 0.8], [0, 74, 0.6, 0.1],
  ]),
  ponytail: mirrorChain([0, -141], [
    [102, -60, 1, 0], [103, 10, 1.1, 0.5], [88, 52, 0.7, 0.8],
    [62, 74, 0.3, 0.9], [46, 60, 0.6, 0.1], [26, 80, 0.3, 0.8], [0, 70, 0.6, 0.1],
  ]),
  twintails: mirrorChain([0, -141], [
    [103, -60, 1, 0], [105, 14, 1.1, 0.5], [91, 56, 0.7, 0.8],
    [68, 80, 0.3, 0.9], [50, 64, 0.6, 0.1], [30, 86, 0.3, 0.8], [0, 74, 0.6, 0.1],
  ]),
};

/** side lock: [tipX, tipY, innerX at top, width factor] */
const SIDELOCK = {
  bob: [91, 96, 77, 1],
  long: [96, 212, 77, 1],
  short: [91, 40, 80, 0.8],
  ponytail: [89, 76, 79, 0.75],
  twintails: [90, 86, 74, 0.9],
};

const TAIL_TWIN = {
  outer: [88, -78, 130, -72, 160, -22, 169, 70, 160, 170, 138, 266],
  inner: [138, 266, 136, 182, 129, 92, 119, 12, 102, -38, 88, -50],
  base: [92, -62],
};
const TAIL_PONY = {
  outer: [34, -133, 88, -146, 140, -112, 163, -30, 162, 72, 138, 182],
  inner: [138, 182, 138, 84, 131, 2, 111, -54, 84, -88, 54, -106],
  base: [72, -120],
};

// ---------------------------------------------------------------------------------------------

const EYE = {
  // k = overall size factor, dx = extra distance from the centre line
  round: { up: [3, -16, -23.5, -19, -1], lo: [3, 14, 18.5, 14, -1], wing: [5, -3], k: 1.1, dx: 0 },
  tsurime: { up: [14, -6, -17, -23, -19], lo: [14, 16, 14, 2, -19], wing: [11, -24], k: 1, dx: 0 },
  tareme: { up: [-5, -19, -22, -10, 13], lo: [-5, 10, 18, 21, 13], wing: [7, 12], k: 1.03, dx: 2 },
  narrow: { up: [5, -5, -10.5, -10.5, -5], lo: [5, 8, 9, 6, -5], wing: [9, -9], k: 1, dx: 0 },
};
// eyebrow styles: arch = extra lift of the middle (negative flattens), thick = thickness factor, tilt = outer end offset
const BROW = {
  soft: { arch: 0, thick: 1, tilt: 0 },
  straight: { arch: -4.2, thick: 0.95, tilt: -1.6 },
  arched: { arch: 4.5, thick: 0.9, tilt: 1.2 },
  thick: { arch: 0.5, thick: 1.75, tilt: 0 },
};
const EX = [-24, -12, 0, 12, 24];
const ANG = [9, 8, 4, 0, -2];
const SAD = [-2, 4, 9.5, 11, 3]; // upper lid drop (downcast)
const SMILE = [8, 0, -5, -1, 7];
const LASH = [1.0, 3.9, 5.4, 5.3, 3.4];

const VIS = {
  aa: { w: 15, h: 21, r: 0.3, teeth: 0.75, tongue: 1 },
  ih: { w: 19, h: 6.5, r: 0, teeth: 1, tongue: 0 },
  ou: { w: 6.2, h: 7.5, r: 1, teeth: 0, tongue: 0.2 },
  ee: { w: 16.5, h: 12, r: 0.05, teeth: 0.9, tongue: 0.6 },
  oh: { w: 10, h: 17.5, r: 1, teeth: 0, tongue: 0.55 },
};
const VIS_KEYS = ['aa', 'ih', 'ou', 'ee', 'oh'];

/**
 * Prepares static, appearance-dependent data for the head.
 * @param {CanvasRenderingContext2D} ctx @param {object} A normalized appearance @param {object} C palette
 */
export function createHead(ctx, A, C) {
  const g = {};
  g.hair = ctx.createLinearGradient(0, -145, 0, 110);
  g.hair.addColorStop(0, C.hairLight); g.hair.addColorStop(0.45, C.hair); g.hair.addColorStop(1, C.hairShade);
  g.back = ctx.createLinearGradient(0, -100, 0, 330);
  g.back.addColorStop(0, C.hairShade); g.back.addColorStop(0.5, C.hairShade); g.back.addColorStop(1, C.hairDeep);
  g.tail = ctx.createLinearGradient(0, -120, 0, 270);
  g.tail.addColorStop(0, C.hair); g.tail.addColorStop(1, C.hairShade);
  g.iris = ctx.createLinearGradient(0, -19, 0, 19);
  g.iris.addColorStop(0, C.eyeDeep); g.iris.addColorStop(0.42, C.eyeDark); g.iris.addColorStop(0.75, C.eye); g.iris.addColorStop(1, C.eyeLight);
  g.blush = ctx.createRadialGradient(0, 0, 0, 0, 0, 24);
  g.blush.addColorStop(0, rgba(C.blush, 0.85)); g.blush.addColorStop(0.5, rgba(C.blush, 0.4)); g.blush.addColorStop(1, rgba(C.blush, 0));
  g.mouth = ctx.createLinearGradient(0, -6, 0, 18);
  g.mouth.addColorStop(0, C.mouthDeep); g.mouth.addColorStop(1, C.mouthIn);
  const acc = new Set(A.accessories);
  const elder = A.age === 'elder', adult = A.age === 'adult', masc = A.presentation === 'masculine', neu = A.presentation === 'neutral';
  const plain = !elder && !adult && !masc && !neu;
  const fh = A.facialHair && A.facialHair !== 'none' ? A.facialHair : '';
  return {
    A, C, g, acc, style: A.hair.style, fringe: FRINGE[A.hair.bangs], back: BACK[A.hair.style], eye: EYE[A.eyes.shape] || EYE.round,
    face3: faceLoop(A.face, plain ? null : A), brow: BROW[A.eyes.brows] || BROW.soft,
    crop: A.hair.style === 'buzz' || A.hair.style === 'balding', elder, adult, masc, fh,
    // eye size, lid opening factor, upper lid drop, brow thickness / drop, resting blush, mouth offset
    eyeK: (elder ? 0.84 : adult ? 0.94 : 1) * (masc ? 0.9 : neu ? 0.96 : 1),
    eyeOpen: (elder ? 0.84 : adult ? 0.95 : 1) * (masc ? 0.88 : neu ? 0.95 : 1),
    lidDrop: elder ? 2.4 : 0,
    browK: Math.min(1.9, (elder ? 1.25 : 1) * (masc ? 1.45 : neu ? 1.15 : 1)),
    browDy: (elder ? 3 : adult ? 1 : 0) + (masc ? 3 : 0),
    blush0: (elder ? 0 : adult ? 0.11 : 0.2) * (masc ? 0.4 : 1),
    mouthDy: (fh === 'mustache' || fh === 'beard' ? 4 : 0) + (elder || adult ? 1.5 : 0),
  };
}

function chainTo(p, ch, zfn, sway, move) {
  let x0 = ch.start[0], y0 = ch.start[1];
  let z = zfn(x0, y0), d = sway ? sway(x0, y0) : 0;
  const X = px(x0 + d, z), Y = py(y0, z);
  if (move) p.moveTo(X, Y); else p.lineTo(X, Y);
  const segs = ch.segs;
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    const cx = x0 + (s[0] - x0) * s[2], cyy = y0 + (s[1] - y0) * s[3];
    const zc = zfn(cx, cyy), dc = sway ? sway(cx, cyy) : 0;
    z = zfn(s[0], s[1]); d = sway ? sway(s[0], s[1]) : 0;
    p.quadraticCurveTo(px(cx + dc, zc), py(cyy, zc), px(s[0] + d, z), py(s[1], z));
    x0 = s[0]; y0 = s[1];
  }
}

const zBack = (x, y) => -36 * smooth(-100, 40, y) * (1 - smooth(90, 260, y)) - 6;
const zFringe = (x) => zf(x);

/**
 * Back hair layer (behind body and head). Call inside the head transform.
 * @param {CanvasRenderingContext2D} ctx @param {object} H head data from createHead @param {object} S frame state
 */
export function drawBackHair(ctx, H, S) {
  const { C, g } = H;
  const lag = S.lagHair;
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.lineWidth = LW; ctx.strokeStyle = C.hairLine;

  if (H.style === 'ponytail') drawTail(ctx, H, S, TAIL_PONY, 1);
  if (H.style === 'twintails') { drawTail(ctx, H, S, TAIL_TWIN, 1); drawTail(ctx, H, S, TAIL_TWIN, -1); }

  if (H.crop) {
    // cropped styles: only a little hair behind the ears / at the nape
    for (const s of [-1, 1]) {
      ctx.beginPath(); ctx.ellipse(px(s * 86, -14), py(26, -14), 15, 40, s * -0.12, 0, TAU);
      ctx.fillStyle = C.hairShade; ctx.fill(); ctx.stroke();
    }
    return;
  }
  const sway = (x, y) => (lag.x + S.headRoll * (y - 40) * 0.75) * smooth(70, 300, y);
  ctx.beginPath();
  chainTo(ctx, H.back, zBack, sway, true);
  ctx.closePath();
  ctx.fillStyle = g.back; ctx.fill(); ctx.stroke();

  if (H.style === 'long') {
    // strand lines on the long back hair
    ctx.strokeStyle = rgba(C.hairLine, 0.35); ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (const s of [-1, 1]) {
      for (const x of [104, 118]) {
        const z1 = zBack(x, 80);
        ctx.moveTo(px(s * (x - 8), z1), py(60, z1));
        ctx.quadraticCurveTo(s * (x + 6) + sway(0, 200), 190, s * (x - 6) + sway(0, 300), 300);
      }
    }
    ctx.stroke();
  }
}

function drawTail(ctx, H, S, T, side) {
  const { C, g } = H;
  const lag = S.lagHair;
  const bx = T.base[0], by = T.base[1];
  const z = -34;
  const conv = (src) => {
    const o = new Array(src.length);
    for (let i = 0; i < src.length; i += 2) {
      const w = clamp(Math.hypot(src[i] - bx, src[i + 1] - by) / 260, 0, 1);
      const ww = w * w * 1.6;
      // tails hang from the head: counter-rotate a little against head roll so they stay vertical-ish
      const dx = lag.x * ww + S.headRoll * (src[i + 1] - by) * 0.7 * Math.min(1, w * 2.2);
      o[i] = px(side * src[i], z) + dx; o[i + 1] = py(src[i + 1], z) + lag.y * ww * 0.4;
    }
    return o;
  };
  const outer = conv(T.outer), inner = conv(T.inner);
  ctx.beginPath();
  spline(ctx, outer, false, true);
  spline(ctx, inner, false, false);
  ctx.closePath();
  ctx.fillStyle = g.tail; ctx.fill();
  ctx.lineWidth = LW; ctx.strokeStyle = C.hairLine; ctx.stroke();
  // inner strands + shine
  const n = outer.length;
  ctx.beginPath();
  for (const t of [0.35, 0.65]) {
    const m = [];
    for (let i = 0; i < n; i += 2) {
      const j = n - 2 - i;
      m.push(lerp(outer[i], inner[j], t), lerp(outer[i + 1], inner[j + 1], t));
    }
    spline(ctx, m.slice(2, n - 2), false, true);
  }
  ctx.lineWidth = 1.5; ctx.strokeStyle = rgba(C.hairLine, 0.4); ctx.stroke();
  // shine band
  const k = 4;
  ctx.beginPath();
  const a = [lerp(outer[k], inner[n - 2 - k], 0.12), lerp(outer[k + 1], inner[n - 1 - k], 0.12)];
  const b = [lerp(outer[k], inner[n - 2 - k], 0.6), lerp(outer[k + 1], inner[n - 1 - k], 0.6)];
  ctx.moveTo(a[0], a[1] - 9); ctx.quadraticCurveTo((a[0] + b[0]) / 2, a[1] - 16, b[0], b[1] - 5);
  ctx.quadraticCurveTo((a[0] + b[0]) / 2, a[1] - 2, a[0], a[1] + 6); ctx.closePath();
  ctx.fillStyle = rgba(C.hairShine, 0.55); ctx.fill();
  // hair tie
  const tx = px(side * bx, z), ty = py(by, z);
  ctx.save();
  ctx.translate(tx, ty);
  ctx.rotate(side * (T === TAIL_PONY ? 0.7 : 0.25));
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(-7, -19, 14, 38, 6); else ctx.rect(-7, -19, 14, 38);
  ctx.fillStyle = C.acc.base; ctx.fill();
  ctx.lineWidth = LW * 0.85; ctx.strokeStyle = C.acc.line; ctx.stroke();
  ctx.restore();
}

/**
 * Head front: ears, face, features, front hair, accessories, symbols. Call inside the head transform.
 */
export function drawHead(ctx, H, S) {
  const { C, g, acc } = H;
  const pose = S.pose, e = pose.expr;
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';

  // ---- ears
  for (const s of [-1, 1]) {
    const ear = P3([s * 83, 4, -8, s * 96, 0, -8, s * 103, 15, -8, s * 100, 34, -8, s * 90, 46, -8, s * 82, 40, -8]);
    ctx.beginPath(); spline(ctx, ear, true);
    ctx.fillStyle = C.skin; ctx.fill();
    ctx.lineWidth = LW; ctx.strokeStyle = C.skinLine; ctx.stroke();
    const inn = P3([s * 92, 10, -8, s * 97, 20, -8, s * 92, 34, -8]);
    ctx.beginPath(); spline(ctx, inn);
    ctx.lineWidth = LWI; ctx.strokeStyle = rgba(C.skinLine, 0.6); ctx.stroke();
  }

  // ---- front hair path (needed for the cast shadow on the face)
  const cap = new Path2D();
  if (H.style === 'buzz') {
    spline(cap, [-88, 12, -94, -40, -88, -84, -64, -115, -32, -129, 0, -132, 32, -129, 64, -115, 88, -84, 94, -40, 88, 12], false, true);
    const hl = H.A.hair.receding
      ? [80, 14, 77, -18, 73, -50, 62, -80, 46, -98, 28, -90, 12, -84, 0, -83, -12, -84, -28, -90, -46, -98, -62, -80, -73, -50, -77, -18, -80, 14]
      : [80, 14, 77, -18, 72, -50, 56, -74, 30, -82, 0, -84, -30, -82, -56, -74, -72, -50, -77, -18, -80, 14];
    const q = [];
    for (let i = 0; i < hl.length; i += 2) { const z = zf(hl[i]) * 0.9; q.push(px(hl[i], z), py(hl[i + 1], z)); }
    spline(cap, q, false, false);
    cap.closePath();
  } else if (H.style === 'balding') {
    for (const s of [-1, 1]) {
      const rec = H.A.hair.receding ? 10 : 0;
      const q = [s * 70, -92 + rec, 6, s * 92, -66, 0, s * 98, -24, 0, s * 91, 14, 0, s * 81, 14, 22, s * 79, -20, 30, s * 73, -50 + rec * 0.5, 36, s * 60, -74 + rec, 44];
      spline(cap, P3(q), true);
    }
  } else {
    spline(cap, CAP, false, true);
    chainTo(cap, H.fringe, zFringe, null, false);
    cap.closePath();
  }

  // ---- face
  const face = new Path2D();
  spline(face, P3(H.face3), true);
  ctx.fillStyle = C.skin; ctx.fill(face);
  ctx.save();
  ctx.clip(face);
  // hair cast shadow
  if (!H.crop) {
    ctx.translate(-sy * 3, 9 + sp * 3);
    ctx.fillStyle = C.skinShade; ctx.fill(cap);
    ctx.translate(sy * 3, -9 - sp * 3);
  } else if (H.style === 'balding') {
    // shine on the bare crown
    ctx.beginPath(); ctx.ellipse(px(-26, 40), py(-96, 40), 26, 11, -0.35, 0, TAU);
    ctx.fillStyle = 'rgba(255,255,255,0.3)'; ctx.fill();
  }
  // soft side shading on the far cheek when turned
  // cheeks
  for (const s of [-1, 1]) {
    const bx = px(s * 50, 44), by = py(47, 44);
    ctx.save();
    ctx.translate(bx, by);
    ctx.scale(1.05 * (1 - 0.3 * sy * s), 0.62);
    ctx.globalAlpha = clamp(H.blush0 + 0.7 * pose.blush + 0.08 * e.happy * (H.blush0 / 0.2), 0, 1);
    ctx.fillStyle = g.blush;
    ctx.beginPath(); ctx.arc(0, 0, 24, 0, TAU); ctx.fill();
    ctx.restore();
  }
  ctx.restore();
  ctx.lineWidth = LW; ctx.strokeStyle = C.skinLine; ctx.stroke(face);

  // blush hatch lines
  if (pose.blush > 0.5) {
    ctx.lineWidth = 1.5; ctx.strokeStyle = rgba(C.blush, 0.85 * smooth(0.5, 0.75, pose.blush));
    ctx.beginPath();
    for (const s of [-1, 1]) {
      const bx = px(s * 50, 44), by = py(47, 44);
      for (let i = -1.5; i <= 1.5; i++) { ctx.moveTo(bx + i * 6.5 + 3, by - 5.5); ctx.lineTo(bx + i * 6.5 - 3, by + 5.5); }
    }
    ctx.stroke();
  }

  // ---- nose
  {
    const nx = px(0, 76), ny = py(50, 76);
    ctx.beginPath();
    ctx.moveTo(nx + sy * 5 - 1.5, ny - 3.5);
    ctx.quadraticCurveTo(nx + sy * 8 + 1.8, ny - 0.5, nx + sy * 4 - 1, ny + 1.6);
    ctx.lineWidth = 1.5; ctx.strokeStyle = rgba(C.skinLine, 0.8); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(nx - sy * 6 + 0.5, ny + 3.2, 3.4, 1.5, 0, 0, TAU);
    ctx.fillStyle = rgba(C.skinDeep, 0.55); ctx.fill();
  }

  if (H.elder || H.adult) drawAgeLines(ctx, H, S, face);
  if (H.fh) drawFacialHair(ctx, H, S, face);
  drawMouth(ctx, H, S);
  drawEye(ctx, H, S, -1);
  drawEye(ctx, H, S, 1);

  // ---- side locks (drawn under the cap so their roots merge)
  const lag = S.lagHair;
  const SL = SIDELOCK[H.style];
  if (!H.crop) for (const s of [-1, 1]) {
    const tipW = smooth(0, 120, SL[1]);
    const tx = SL[0] + 0, tyy = SL[1];
    const dx = lag.x * tipW * 0.8 + S.headRoll * tyy * 0.6 * smooth(70, 200, tyy), dy = lag.y * tipW * 0.3;
    const zt = 26, z0 = 14;
    const outer = [
      px(s * 99, z0), py(-34, z0), px(s * 103, z0), py(8, z0),
      px(s * lerp(101, tx + 6, 0.7), zt) + dx * 0.5, py(tyy * 0.62, zt), px(s * tx, zt) + dx, py(tyy, zt) + dy,
    ];
    const inner = [
      px(s * tx, zt) + dx, py(tyy, zt) + dy, px(s * (lerp(SL[2], tx, 0.55) - 5), zt) + dx * 0.5, py(tyy * 0.58, zt),
      px(s * (SL[2] + 2), z0 + 14), py(tyy * 0.12, z0 + 14), px(s * SL[2], z0 + 18), py(-34, z0 + 18),
    ];
    ctx.beginPath();
    spline(ctx, outer, false, true);
    spline(ctx, inner, false, false);
    ctx.closePath();
    ctx.fillStyle = g.hair; ctx.fill();
    // cel shadow along the inner (face side) half of the lock
    {
      const m = [];
      for (let j = 3; j >= 0; j--) m.push(lerp(inner[j * 2], outer[(3 - j) * 2], 0.42), lerp(inner[j * 2 + 1], outer[(3 - j) * 2 + 1], 0.42));
      const sh = new Path2D();
      spline(sh, inner, false, true);
      spline(sh, m, false, false);
      sh.closePath();
      ctx.fillStyle = rgba(C.hairShade, 0.62); ctx.fill(sh);
    }
    ctx.beginPath();
    spline(ctx, outer, false, true);
    spline(ctx, inner, false, false);
    ctx.closePath();
    ctx.lineWidth = LW; ctx.strokeStyle = C.hairLine; ctx.stroke();
    if (tyy > 60) {
      ctx.beginPath();
      ctx.moveTo(lerp(outer[2], inner[4], 0.5), py(10, z0));
      ctx.quadraticCurveTo(lerp(outer[4], inner[2], 0.45), lerp(outer[5], inner[3], 0.5), lerp(outer[6], outer[4], 0.35), lerp(outer[7], outer[5], 0.3));
      ctx.lineWidth = 1.5; ctx.strokeStyle = rgba(C.hairLine, 0.45); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(lerp(outer[2], inner[4], 0.25), py(tyy * 0.18, z0));
      ctx.quadraticCurveTo(lerp(outer[4], inner[2], 0.2), lerp(outer[5], inner[3], 0.4), lerp(outer[4], inner[2], 0.3), lerp(outer[5], inner[3], 0.5) + tyy * 0.12);
      ctx.lineWidth = 2.4; ctx.strokeStyle = rgba(C.hairShine, 0.14); ctx.stroke();
    }
  }

  // ---- cap + fringe
  ctx.fillStyle = g.hair; ctx.fill(cap);
  ctx.save();
  ctx.clip(cap);
  if (H.crop) {
    // short crop: soft shade towards the hairline and a few short texture strokes
    ctx.fillStyle = rgba(C.hairShade, 0.55);
    ctx.beginPath(); ctx.rect(-130, -160, 260, 200); ctx.ellipse(-sy * 6, -150, 104, 62, 0, 0, TAU); ctx.fill('evenodd');
    ctx.lineWidth = 1.2; ctx.strokeStyle = rgba(C.hairLine, 0.35);
    ctx.beginPath();
    for (let i = -8; i <= 8; i++) {
      const x = i * 11.5 + (i % 2 ? 3 : 0), y = (i % 2 ? -104 : -116) + Math.abs(i) * Math.abs(i) * 1.5, z = zf(x) * 0.8;
      ctx.moveTo(px(x, z), py(y, z)); ctx.lineTo(px(x * 1.03, z), py(y + 8, z));
    }
    ctx.stroke();
  } else {
  // dark wedges between the fringe locks give the bangs some depth
  {
    const fs = H.fringe.segs;
    ctx.beginPath();
    for (let i = 1; i < fs.length - 1; i += 2) {
      const nx = fs[i][0], ny = fs[i][1];
      if (ny < -60) continue;
      const z = zf(nx), X = px(nx, z), Y = py(ny, z);
      const tx = px(nx * 1.01, z * 0.95), ty = py(ny - 15, z * 0.95);
      ctx.moveTo(X - 4, Y + 2); ctx.quadraticCurveTo(X - 1.2, Y - 6, tx, ty); ctx.quadraticCurveTo(X + 1.2, Y - 6, X + 4, Y + 2); ctx.closePath();
    }
    ctx.fillStyle = rgba(C.hairDeep, 0.4); ctx.fill();
  }
  // cel shadow on one side of every fringe lock (two-tone hair)
  {
    const fs = H.fringe.segs;
    ctx.beginPath();
    for (let i = 2; i < fs.length - 1; i += 2) {
      const n0 = fs[i - 1], t = fs[i];
      if (n0[1] < -60 || t[1] < -60) continue;
      const zn = zf(n0[0]), zt = zf(t[0]);
      const NX = px(n0[0], zn), NY = py(n0[1], zn), TX = px(t[0], zt), TY = py(t[1], zt);
      const cx = n0[0] + (t[0] - n0[0]) * t[2], cyy = n0[1] + (t[1] - n0[1]) * t[3], zc = zf(cx);
      const ux = px(lerp(n0[0], t[0], 0.75) * 0.97, zc), uy = py(Math.min(n0[1], t[1]) - 34, zc);
      ctx.moveTo(NX, NY);
      ctx.quadraticCurveTo(px(cx, zc), py(cyy, zc), TX, TY);
      ctx.quadraticCurveTo(lerp(TX, ux, 0.55) + (TX - NX) * 0.28, lerp(TY, uy, 0.5), ux, uy);
      ctx.quadraticCurveTo(lerp(NX, ux, 0.5) - (TX - NX) * 0.05, lerp(NY, uy, 0.5), NX, NY);
    }
    ctx.fillStyle = rgba(C.hairShade, 0.7); ctx.fill();
  }
  // strands from the crown to the fringe notches
  ctx.lineWidth = LWI; ctx.strokeStyle = rgba(C.hairLine, 0.5);
  ctx.beginPath();
  const crx = px(H.A.hair.bangs === 'side' ? 44 : 3, 30), cry = py(-128, 30);
  const segs = H.fringe.segs;
  for (let i = 1; i < segs.length - 1; i += 2) {
    const nx = segs[i][0], ny = segs[i][1], z = zf(nx);
    const X = px(nx, z), Y = py(ny, z);
    if (ny < -60) continue;
    ctx.moveTo(X, Y);
    ctx.quadraticCurveTo(px(nx * 1.02, zf(nx) * 0.9), py(lerp(ny, -128, 0.45), z * 0.8), lerp(X, crx, 0.72), lerp(Y, cry, 0.72));
  }
  ctx.stroke();
  // cel shade along the fringe tips: the part of the cap not covered by a copy shifted upwards
  {
    const rim = new Path2D();
    rim.rect(-160, -170, 320, 330);
    rim.addPath(cap, { a: 1, b: 0, c: 0, d: 1, e: sy * 2, f: -8 });
    ctx.fillStyle = rgba(C.hairShade, 0.75); ctx.fill(rim, 'evenodd');
  }
  // shine band (angel ring): soft crescents following the skull curve
  ctx.fillStyle = rgba(C.hairShine, 0.5);
  const ring = (x) => -99 + 27 * (x / 80) * (x / 80);
  for (const [x0, x1, th] of [[-74, -40, 7], [-33, 22, 10], [29, 58, 8], [64, 78, 5]]) {
    ctx.beginPath();
    const n = 8;
    for (let i = 0; i <= n; i++) {
      const x = lerp(x0, x1, i / n), z = zf(x) * 0.85;
      const X = px(x, z), Y = py(ring(x), z);
      if (i) ctx.lineTo(X, Y); else ctx.moveTo(X, Y);
    }
    for (let i = n; i >= 0; i--) {
      const x = lerp(x0, x1, i / n), z = zf(x) * 0.85;
      ctx.lineTo(px(x, z), py(ring(x) + th * Math.sin((i / n) * Math.PI), z));
    }
    ctx.closePath(); ctx.fill();
  }
  }
  ctx.restore();
  ctx.lineWidth = LW; ctx.strokeStyle = C.hairLine; ctx.stroke(cap);

  // ---- headband (over the cap)
  if (acc.has('headband')) {
    ctx.save(); ctx.clip(cap);
    const band = [];
    for (const [x, y] of [[-104, -8], [-97, -62], [-66, -104], [0, -122], [66, -104], [97, -62], [104, -8]]) {
      const z = 26 * (1 - Math.abs(x) / 104);
      band.push(px(x, z), py(y, z));
    }
    ctx.beginPath(); spline(ctx, band);
    ctx.lineWidth = 14; ctx.strokeStyle = C.acc.line; ctx.stroke();
    ctx.lineWidth = 14 - LW * 1.6; ctx.strokeStyle = C.acc.base; ctx.stroke();
    ctx.translate(0, -2.5);
    ctx.lineWidth = 2.6; ctx.strokeStyle = rgba('#ffffff', 0.55); ctx.stroke();
    ctx.restore();
  }

  // ---- bandana: cloth over the top of the head, tied at the side, polka dots
  if (acc.has('bandana')) {
    const edge = [];
    for (const [x, y] of [[-105, -26], [-99, -66], [-70, -98], [0, -112], [70, -98], [99, -66], [105, -26]]) {
      const z = 30 * (1 - Math.abs(x) / 105);
      edge.push(px(x, z), py(y, z));
    }
    // knot + tails at the side (screen right)
    const kx = 104, ky = -30, lx = clamp(S.lagLight.x * 0.25, -8, 8);
    ctx.lineWidth = LW; ctx.strokeStyle = C.acc.line;
    for (const [ax, ay, bx2, by2] of [[30, 14, 12, 34], [16, -2, 40, 6]]) {
      ctx.beginPath(); ctx.moveTo(kx, ky);
      ctx.quadraticCurveTo(kx + ax + lx, ky + ay, kx + bx2 + lx, ky + by2);
      ctx.quadraticCurveTo(kx + bx2 * 0.4, ky + by2 * 0.8, kx, ky); ctx.closePath();
      ctx.fillStyle = C.acc.shade; ctx.fill(); ctx.stroke();
    }
    const cloth = new Path2D();
    spline(cloth, edge, false, true);
    cloth.lineTo(108, -30);
    spline(cloth, [108, -30, 106, -62, 96, -96, 70, -129, 33, -145.5, 0, -149, -33, -145.5, -70, -129, -96, -96, -106, -62, -108, -30], false, false);
    cloth.closePath();
    ctx.fillStyle = C.acc.base; ctx.fill(cloth);
    ctx.save(); ctx.clip(cloth);
    ctx.fillStyle = rgba(C.acc.shade, 0.8);
    ctx.beginPath(); ctx.ellipse(-sy * 20, -30, 122, 60, 0, 0, TAU); ctx.ellipse(-sy * 20 + 6, -52, 116, 66, 0, 0, TAU); ctx.fill('evenodd');
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.beginPath();
    for (let r = 0; r < 5; r++) for (let i = -5; i <= 5; i++) {
      const x = i * 23 + (r % 2 ? 11.5 : 0), y = -138 + r * 19, z = 34 * (1 - Math.min(1, Math.abs(x) / 110));
      const dx = px(x, z), dy = py(y, z);
      ctx.moveTo(dx + 4, dy); ctx.arc(dx, dy, 4, 0, TAU);
    }
    ctx.fill();
    ctx.restore();
    ctx.lineWidth = LW; ctx.strokeStyle = C.acc.line; ctx.stroke(cloth);
    ctx.beginPath(); ctx.arc(kx - 1, ky, 7.5, 0, TAU); ctx.fillStyle = C.acc.base; ctx.fill(); ctx.stroke();
  }

  drawBrows(ctx, H, S);
  if (acc.has('glasses')) drawGlasses(ctx, H, S);

  if (acc.has('hairpin')) {
    const hx = -60, hy = -34, z = zf(hx);
    ctx.save();
    ctx.translate(px(hx, z), py(hy, z));
    ctx.rotate(-0.5);
    for (const dy of [-5, 5]) {
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(-14, dy - 3, 28, 6, 3); else ctx.rect(-14, dy - 3, 28, 6);
      ctx.fillStyle = C.acc.base; ctx.fill();
      ctx.lineWidth = 1.8; ctx.strokeStyle = C.acc.line; ctx.stroke();
    }
    ctx.beginPath(); star5(ctx, 15, 0, 8.5, 0.3);
    ctx.fillStyle = C.acc.light; ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  // twintail ties show in front
  if (acc.has('ribbon')) {
    if (H.style === 'twintails') {
      drawBow(ctx, H, S, px(-100, -10), py(-62, -10), 0.72, -0.35);
      drawBow(ctx, H, S, px(100, -10), py(-62, -10), 0.72, 0.35);
    } else if (H.style === 'ponytail') {
      drawBow(ctx, H, S, px(74, -20), py(-124, -20), 0.8, 0.6);
    } else {
      drawBow(ctx, H, S, px(-72, 12), py(-104, 12), 0.92, -0.5);
    }
  }

  // ---- manga symbols
  if (pose.sweat > 0.01) {
    const a = smooth(0, 0.25, pose.sweat), k = 0.7 + 0.3 * pose.sweat;
    ctx.save();
    ctx.translate(px(80, 20), py(-52 + pose.sweat * 8, 20));
    ctx.scale(k, k); ctx.globalAlpha = a;
    ctx.beginPath();
    ctx.moveTo(0, -17); ctx.bezierCurveTo(3, -8, 10, -1, 10, 6); ctx.arc(0, 6, 10, 0, Math.PI); ctx.bezierCurveTo(-10, -1, -3, -8, 0, -17);
    ctx.closePath();
    ctx.fillStyle = '#dff3ff'; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = '#6aa6d8'; ctx.stroke();
    ctx.beginPath(); ctx.ellipse(-3.5, 6, 2.2, 4.2, 0.3, 0, TAU); ctx.fillStyle = '#ffffff'; ctx.fill();
    ctx.restore();
  }
  if (e.angry > 0.6) {
    // anger mark: four curved strokes forming the cross-shaped vein symbol
    const a = smooth(0.6, 0.85, e.angry), k = 0.75 + 0.25 * a;
    ctx.save();
    ctx.translate(px(-74, 34), py(-64, 34));
    ctx.rotate(-0.2); ctx.scale(k, k); ctx.globalAlpha = a;
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const c = Math.cos(i * Math.PI / 2), s2 = Math.sin(i * Math.PI / 2);
      const P = (x, y) => [x * c - y * s2, x * s2 + y * c];
      const p0 = P(4.5, 15), p1 = P(5, 5), p2 = P(15, 4.5);
      ctx.moveTo(p0[0], p0[1]); ctx.quadraticCurveTo(p1[0], p1[1], p2[0], p2[1]);
    }
    ctx.lineWidth = 9; ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.stroke();
    ctx.lineWidth = 6.4; ctx.strokeStyle = '#8f1220'; ctx.stroke();
    ctx.lineWidth = 3.6; ctx.strokeStyle = '#ff3b4e'; ctx.stroke();
    ctx.restore();
  }
  if (pose.sparkle > 0.01) {
    const k = pose.sparkle;
    ctx.fillStyle = rgba('#ffffff', 0.95); ctx.strokeStyle = rgba(C.acc.base, 0.9); ctx.lineWidth = 1.4;
    for (const s of [-1, 1]) {
      const ex = px(s * 43, 55), ey = py(16, 55);
      ctx.beginPath();
      star4(ctx, ex + s * 34, ey - 34, 11 * k, 0.25);
      star4(ctx, ex + s * 46, ey - 16, 6 * k, 0.25);
      ctx.fill(); ctx.stroke();
    }
  }
}

/** Wrinkles for adult / elder faces. */
function drawAgeLines(ctx, H, S, face) {
  const { C } = H;
  const a = H.elder ? 1 : 0.4;
  ctx.save(); ctx.clip(face);
  ctx.lineCap = 'round';
  ctx.strokeStyle = rgba(C.skinLine, 0.5 * a); ctx.lineWidth = 1.35;
  ctx.beginPath();
  for (const s of [-1, 1]) {
    // nasolabial fold
    ctx.moveTo(px(s * 13, 72), py(50, 72));
    ctx.quadraticCurveTo(px(s * 25, 66), py(60, 66), px(s * 27, 60), py(78 + H.mouthDy, 60));
    if (!H.elder) continue;
    // crow's feet
    const cx = px(s * 71, 38), cy0 = py(17, 38), f = 1 - 0.5 * Math.max(0, sy * s);
    for (const [dx, dy] of [[9, -6], [10.5, 0], [9, 6]]) { ctx.moveTo(cx, cy0 + dy * 0.35); ctx.lineTo(cx + s * dx * f, cy0 + dy); }
    // bag under the eye
    ctx.moveTo(px(s * 27, 56), py(34, 56)); ctx.quadraticCurveTo(px(s * 43, 58), py(40, 58), px(s * 59, 50), py(33, 50));
    // jowl hint
    ctx.moveTo(px(s * 60, 40), py(76, 40)); ctx.quadraticCurveTo(px(s * 57, 44), py(90, 44), px(s * 46, 48), py(96, 48));
  }
  ctx.stroke();
  if (H.elder) {
    // forehead lines
    ctx.strokeStyle = rgba(C.skinLine, 0.42);
    ctx.beginPath();
    for (const [y, w] of [[-47, 36], [-58, 42], [-69, 34]]) {
      const z = zf(w) * 0.9, zc = 56;
      ctx.moveTo(px(-w, z), py(y + 2, z)); ctx.quadraticCurveTo(px(0, zc), py(y - 3, zc), px(w, z), py(y + 2, z));
    }
    ctx.stroke();
    // soft sag shade on the lower cheeks
    ctx.fillStyle = rgba(C.skinShade, 0.45);
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(px(s * 62, 36), py(84, 36), 16, 13, s * 0.5, 0, TAU); ctx.fill(); }
  }
  ctx.restore();
}

/** Mustache / beard / stubble, drawn under the mouth layer so the visemes stay readable. */
function drawFacialHair(ctx, H, S, face) {
  const { C } = H;
  const kind = H.fh, m = S.pose.mouth, e = S.pose.expr;
  const open = clamp(m.aa + m.oh * 0.8 + m.ee * 0.5 + m.ih * 0.2 + e.surprised * 0.4, 0, 1);
  const my = 73 + H.mouthDy;
  const beardPath = () => {
    const q = [];
    for (const [x, y] of [[-90, 26], [-70, 56], [-46, my - 4], [-22, my + 11 + open * 6], [0, my + 14 + open * 8], [22, my + 11 + open * 6], [46, my - 4], [70, 56], [90, 26]]) {
      const z = zf(x) * 0.95; q.push(px(x, z), py(y, z));
    }
    ctx.beginPath(); spline(ctx, q, false, true);
    ctx.lineTo(130, 140); ctx.lineTo(-130, 140); ctx.closePath();
  };
  const stache = (fill, line) => {
    ctx.save();
    ctx.translate(px(0, 68), py(my - 14.5 - open * 1.5 - e.happy * 0.8, 68));
    ctx.scale(1 - 0.14 * Math.abs(sy), 1);
    ctx.beginPath();
    for (const s of [-1, 1]) {
      ctx.moveTo(0, -4.2);
      ctx.bezierCurveTo(s * 8, -8.5, s * 21, -5, s * 27, 7.5 - e.happy * 3);
      ctx.bezierCurveTo(s * 19, 8.5, s * 9, 6, 0, 4.6);
    }
    ctx.closePath();
    ctx.fillStyle = fill; ctx.fill();
    if (line) {
      ctx.lineWidth = 1.5; ctx.strokeStyle = line; ctx.stroke();
      ctx.beginPath();
      for (const s of [-1, 1]) for (const x of [6, 12, 18]) { ctx.moveTo(s * x, -3.5 + x * 0.12); ctx.lineTo(s * (x + 2.5), 3.5 + x * 0.12); }
      ctx.lineWidth = 1; ctx.strokeStyle = rgba(C.facialLine, 0.45); ctx.stroke();
    }
    ctx.restore();
  };
  if (kind === 'stubble') {
    const col = rgba(C.facialLine, 0.2);
    ctx.save(); ctx.clip(face); beardPath(); ctx.fillStyle = col; ctx.fill(); ctx.restore();
    stache(col, null);
    return;
  }
  if (kind === 'beard') {
    ctx.save(); ctx.clip(face); beardPath();
    ctx.fillStyle = C.facial; ctx.fill();
    ctx.lineWidth = 1.5; ctx.strokeStyle = C.facialLine; ctx.stroke();
    ctx.restore();
    ctx.lineWidth = LW; ctx.strokeStyle = C.facialLine; ctx.stroke(face);
  }
  stache(C.facial, C.facialLine);
}

function drawBow(ctx, H, S, x, y, k, rot) {
  const { C } = H;
  const lag = S.lagLight;
  ctx.save();
  ctx.translate(x, y); ctx.rotate(rot); ctx.scale(k, k);
  ctx.lineWidth = LW / k; ctx.strokeStyle = C.acc.line;
  // tails
  const sx = clamp(lag.x * 0.5, -10, 10);
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(s * 2, 2);
    ctx.quadraticCurveTo(s * 10 + sx * 0.5, 16, s * 13 + sx, 34);
    ctx.lineTo(s * 20 + sx, 27);
    ctx.lineTo(s * 25 + sx, 36);
    ctx.quadraticCurveTo(s * 20 + sx * 0.5, 14, s * 6, 0);
    ctx.closePath();
    ctx.fillStyle = C.acc.shade; ctx.fill(); ctx.stroke();
  }
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(s * 10, -20, s * 34, -26, s * 38, -12);
    ctx.bezierCurveTo(s * 40, 2, s * 32, 18, s * 26, 17);
    ctx.bezierCurveTo(s * 16, 14, s * 8, 6, 0, 0);
    ctx.closePath();
    ctx.fillStyle = C.acc.base; ctx.fill(); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(s * 7, -1); ctx.quadraticCurveTo(s * 18, -6, s * 27, -4);
    ctx.moveTo(s * 7, 3); ctx.quadraticCurveTo(s * 15, 6, s * 22, 9);
    ctx.lineWidth = 1.4 / k; ctx.strokeStyle = rgba(C.acc.line, 0.55); ctx.stroke();
    ctx.lineWidth = LW / k; ctx.strokeStyle = C.acc.line;
    ctx.beginPath(); ctx.ellipse(s * 25, -11, 7, 3, s * -0.4, 0, TAU);
    ctx.fillStyle = rgba('#ffffff', 0.35); ctx.fill();
  }
  ctx.beginPath(); ctx.ellipse(0, 1, 6.5, 8, 0, 0, TAU);
  ctx.fillStyle = C.acc.light; ctx.fill(); ctx.stroke();
  ctx.restore();
}

function eyeParams(H, S, side) {
  const pose = S.pose, e = pose.expr, sh = H.eye, eo = H.eyeOpen, ld = H.lidDrop;
  const blink = side > 0 ? pose.blinkL : pose.blinkR;
  const smileClose = smooth(0.5, 0.95, e.happy);
  const o = clamp((1 - blink) * (1 - smileClose) * (1 - 0.42 * e.relaxed) * (1 - 0.16 * e.angry) * (1 - 0.06 * e.sad), 0, 1);
  const smileAmt = smooth(0.25, 0.8, e.happy);
  const sur = clamp(e.surprised, 0, 1);
  const U = new Array(5), L = new Array(5);
  for (let i = 0; i < 5; i++) {
    const mid = i > 0 && i < 4;
    const up = sh.up[i] * eo * (mid ? 1 + 0.17 * sur : 1) + (mid ? ld : 0) + e.angry * ANG[i] + e.sad * SAD[i];
    let lo = sh.lo[i] * eo * (mid ? 1 + 0.1 * sur : 1) - (mid ? e.happy * 5.5 + e.relaxed * 2.5 + e.angry * 1.5 : 0) + (i === 4 ? e.sad * 3 : 0);
    const cBlink = lerp(up, sh.lo[i] * eo, 0.8) + (mid ? 2.5 : 0);
    const cSmile = SMILE[i] + sh.up[i] * 0.12;
    const closed = lerp(cBlink, cSmile, smileAmt);
    L[i] = lerp(closed, lo, o);
    U[i] = Math.min(lerp(closed, up, o), L[i]);
  }
  return { U, L, o, sur };
}

function drawEye(ctx, H, S, side) {
  const { C, g } = H;
  const pose = S.pose;
  const { U, L, o, sur } = eyeParams(H, S, side);
  const far = sy * side; // >0: this eye is on the far side
  const sx = far > 0 ? 1 - 0.42 * far : 1 - 0.12 * far;
  const ex = px(side * (43 + (H.eye.dx || 0)), 55), ey = py(16, 55);
  const ek = EYE_K * H.eyeK * (H.eye.k || 1);
  const sad = clamp(pose.expr.sad, 0, 1);
  ctx.save();
  ctx.translate(ex, ey);
  ctx.scale(side * sx * ek, ek);
  const up = [], lo = [];
  for (let i = 0; i < 5; i++) { up.push(EX[i], U[i]); lo.push(EX[i], L[i]); }

  if (o > 0.02) {
    const shape = new Path2D();
    spline(shape, up, false, true);
    splineRev(shape, lo, false);
    shape.closePath();
    ctx.fillStyle = C.white; ctx.fill(shape);
    ctx.save();
    ctx.clip(shape);
    // iris
    const k = 1 - 0.2 * sur;
    const ix = (pose.gazeX * 6.5 + sy * 3.5) * side, iy = -2 - pose.gazeY * 4.5 + sp * 2;
    ctx.save();
    ctx.translate(ix, iy);
    ctx.scale(k, k);
    ctx.beginPath(); ctx.ellipse(0, 0, 15.5, 19, 0, 0, TAU);
    ctx.fillStyle = g.iris; ctx.fill();
    ctx.lineWidth = 2.6; ctx.strokeStyle = C.eyeDeep; ctx.stroke();
    // inner ring around the pupil
    ctx.beginPath(); ctx.ellipse(0, 0.5, 10.2, 12.8, 0, 0, TAU);
    ctx.lineWidth = 1; ctx.strokeStyle = rgba(C.eyeDeep, 0.22); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(0, 0.5, 6.4, 8.2, 0, 0, TAU);
    ctx.fillStyle = rgba(C.eyeDeep, 0.95); ctx.fill();
    // lighter lower crescent (reflected light)
    ctx.beginPath(); ctx.ellipse(0, 11.5, 10.5, 5.6, 0, 0, TAU);
    ctx.fillStyle = rgba(C.eyeLight, 0.72); ctx.fill();
    ctx.beginPath(); ctx.ellipse(0, 14.2, 6.5, 2.2, 0, 0, TAU);
    ctx.fillStyle = 'rgba(255,255,255,0.26)'; ctx.fill();
    ctx.beginPath(); ctx.ellipse(0, -10, 13, 8.5, 0, 0, TAU);
    ctx.fillStyle = rgba(C.eyeDeep, 0.38); ctx.fill();
    // highlights (kept on the same screen side for both eyes)
    const hs = (1 + 0.35 * pose.sparkle) * (1 - 0.28 * sad);
    ctx.fillStyle = rgba('#ffffff', 1 - 0.3 * sad);
    ctx.beginPath(); ctx.ellipse(-5.8 * side, -9, 4.6 * hs, 6 * hs, -0.45 * side, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(6 * side, 9.5, 2.5 * hs, 0, TAU); ctx.fill();
    if (pose.sparkle > 0.01) {
      ctx.beginPath();
      star4(ctx, 6.5 * side, -7, 6.5 * pose.sparkle, 0.3);
      star4(ctx, -7 * side, 8, 4 * pose.sparkle, 0.3);
      ctx.fill();
    }
    ctx.restore();
    // lid shadow over white + iris
    ctx.beginPath();
    spline(ctx, up, false, true);
    const sh = [];
    for (let i = 4; i >= 0; i--) sh.push(EX[i], U[i] + (i === 0 || i === 4 ? 2 : 7));
    spline(ctx, sh, false, false);
    ctx.closePath();
    ctx.fillStyle = 'rgba(70,55,95,0.3)'; ctx.fill();
    ctx.restore();
  }

  // upper lash
  const th = (0.8 + 0.2 * o) * (H.masc ? 0.6 : 1);
  const top = [];
  for (let i = 0; i < 5; i++) top.push(EX[i] + (i === 0 ? -1.5 : 0), U[i] - LASH[i] * th);
  const wing = H.masc ? [H.eye.wing[0] * 0.2 - 2, H.eye.wing[1] * 0.3] : H.eye.wing;
  const wx = 24 + wing[0], wy = lerp(U[4] - 1, U[4] + wing[1] * 0.5, o) + lerp(0, wing[1] * 0.5, o);
  ctx.beginPath();
  spline(ctx, up, false, true);
  ctx.quadraticCurveTo(26, U[4] + 0.5, wx, wy);
  ctx.quadraticCurveTo(27, U[4] - 4, top[8], top[9]);
  splineRev(ctx, top, false);
  ctx.closePath();
  ctx.fillStyle = C.lash; ctx.fill();
  // small extra lash flick
  ctx.beginPath();
  if (!H.masc) {
  ctx.moveTo(18, lerp(U[3], U[4], 0.5) - 3 * th);
  ctx.quadraticCurveTo(24, lerp(U[3], U[4], 0.5) - 6, 28.5, lerp(U[3], U[4], 0.5) - 8.5 * th + wing[1] * 0.25);
  ctx.lineTo(22, lerp(U[3], U[4], 0.6) - 2);
  ctx.closePath(); ctx.fill();
  }

  // lower lash
  if (o > 0.05) {
    ctx.beginPath();
    ctx.moveTo(6, lerp(L[2], L[3], 0.5) + 0.6);
    ctx.quadraticCurveTo(15, L[3] + 1.2, 22.5, lerp(L[3], L[4], 0.72));
    ctx.lineWidth = 1.5; ctx.strokeStyle = rgba(C.lash, 0.7 * o); ctx.stroke();
    // skin-tinted hint for the inner part of the lower lid
    ctx.beginPath();
    ctx.moveTo(-17, lerp(L[0], L[1], 0.6) + 1); ctx.quadraticCurveTo(-6, L[2] + 1.6, 6, lerp(L[2], L[3], 0.5) + 0.8);
    ctx.lineWidth = 1.1; ctx.strokeStyle = rgba(C.skinLine, 0.5 * o); ctx.stroke();
    // crease
    ctx.beginPath();
    ctx.moveTo(-15, U[1] - 8.5);
    ctx.quadraticCurveTo(0, U[2] - 13.5, 17, U[3] - 10.5);
    ctx.lineWidth = 1.2; ctx.strokeStyle = rgba(C.skinLine, 0.55 * o); ctx.stroke();
  }
  // tear glint at the lower outer corner
  const tear = smooth(0.6, 0.9, sad);
  if (tear > 0.01) {
    const tx = 17.5, ty = lerp(L[3], L[4], 0.45) + 1.5, r = 3.4;
    ctx.save();
    ctx.globalAlpha *= tear;
    ctx.beginPath();
    ctx.moveTo(tx, ty - r * 2.1);
    ctx.bezierCurveTo(tx + r * 0.5, ty - r, tx + r, ty - r * 0.3, tx + r, ty + r * 0.2);
    ctx.arc(tx, ty + r * 0.2, r, 0, Math.PI);
    ctx.bezierCurveTo(tx - r, ty - r * 0.3, tx - r * 0.5, ty - r, tx, ty - r * 2.1);
    ctx.closePath();
    ctx.fillStyle = 'rgba(176,224,255,0.92)'; ctx.fill();
    ctx.lineWidth = 0.8; ctx.strokeStyle = 'rgba(96,160,220,0.85)'; ctx.stroke();
    ctx.beginPath(); ctx.ellipse(tx - r * 0.35, ty - r * 0.1, r * 0.3, r * 0.45, 0.3, 0, TAU);
    ctx.fillStyle = 'rgba(255,255,255,0.95)'; ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function drawBrows(ctx, H, S) {
  const { C } = H;
  const e = S.pose.expr;
  const shape = H.A.eyes.shape;
  const bs = H.brow, bt = bs.thick * H.browK;
  const tilt = (shape === 'tsurime' ? -5 : shape === 'tareme' ? 5.5 : shape === 'narrow' ? -1 : 0) + bs.tilt;
  for (const side of [-1, 1]) {
    const far = sy * side;
    const sx = far > 0 ? 1 - 0.42 * far : 1 - 0.12 * far;
    const blink = side > 0 ? S.pose.blinkL : S.pose.blinkR;
    const ex = px(side * (43 + (H.eye.dx || 0)), 57), ey = py(16, 57);
    const lift = -4.5 * e.happy - 11 * e.surprised - 1 * e.relaxed + 2.2 * blink + H.browDy;
    const yi = -37 + lift + 11 * e.angry - 15 * e.sad - tilt * 0.6;
    const ym = -42.5 + lift + 3 * e.angry - 6 * e.sad - bs.arch;
    const yo = -38 + lift - 4 * e.angry + 9 * e.sad + tilt;
    ctx.save();
    ctx.translate(ex, ey);
    ctx.scale(side * sx * 1.08, 1.08);
    ctx.beginPath();
    ctx.moveTo(-19, yi - 2.3 * bt);
    ctx.quadraticCurveTo(2, ym - 3.2 * bt, 26, yo - 0.4 * bt);
    ctx.quadraticCurveTo(2, ym + 1.6 * bt, -19, yi + 2.6 * bt);
    ctx.quadraticCurveTo(-21.5, yi, -19, yi - 2.3 * bt);
    ctx.closePath();
    ctx.fillStyle = rgba(C.brow, 0.92); ctx.fill();
    ctx.restore();
  }
}

function drawMouth(ctx, H, S) {
  const { C, g } = H;
  const pose = S.pose, e = pose.expr, m = pose.mouth;
  // closed expression mouth
  let w = 10.5 + 6.5 * e.happy - 1 * e.angry - 2.5 * e.sad - 4.5 * e.surprised + 2 * e.relaxed;
  let c = 2 + 5.5 * e.happy - 6 * e.angry - 7.5 * e.sad - 1.5 * e.surprised + 2.6 * e.relaxed;
  let h = 8.5 * e.surprised, r = clamp(e.surprised, 0, 1), teeth = 0, tongue = 0;
  w = Math.max(4, w);
  let sum = 0;
  for (const k of VIS_KEYS) sum += m[k];
  if (sum > 0.001) {
    let vw = 0, vh = 0, vr = 0, vt = 0, vg = 0;
    for (const k of VIS_KEYS) { const q = m[k] / sum, v = VIS[k]; vw += v.w * q; vh += v.h * q; vr += v.r * q; vt += v.teeth * q; vg += v.tongue * q; }
    const v = clamp(sum, 0, 1);
    w = lerp(w, vw + 1.5 * e.happy, v); h = lerp(h, vh, v); r = lerp(r, vr, v);
    teeth = vt * v; tongue = vg * v;
    c = lerp(c, c * 0.55, v);
  }
  const mx = px(0, 62), my = py(73 + H.mouthDy, 62);
  ctx.save();
  ctx.translate(mx, my);
  ctx.scale(1 - 0.14 * Math.abs(sy), 1);
  const yT = c * 0.55 - h * (0.3 + 0.18 * r);
  const yB = c * 0.55 + h * (0.7 - 0.18 * r);
  const kx = 0.52 + 0.14 * r;
  const upper = [-w, -c, -w * (1 - 0.1 * r), -c - h * 0.2 * r, -w * kx, lerp(-c, yT, 0.82), 0, yT, w * kx, lerp(-c, yT, 0.82), w * (1 - 0.1 * r), -c - h * 0.2 * r, w, -c];
  const lower = [w, -c, w * (1 - 0.08 * r), -c + h * 0.25 * r, w * (0.6 + 0.1 * r), lerp(-c, yB, 0.8), 0, yB, -w * (0.6 + 0.1 * r), lerp(-c, yB, 0.8), -w * (1 - 0.08 * r), -c + h * 0.25 * r, -w, -c];
  const open = smooth(0.4, 3, h);
  if (h > 0.4) {
    const shape = new Path2D();
    spline(shape, upper, false, true);
    spline(shape, lower, false, false);
    shape.closePath();
    ctx.fillStyle = g.mouth; ctx.fill(shape);
    ctx.save();
    ctx.clip(shape);
    if (tongue > 0.02) {
      ctx.beginPath(); ctx.ellipse(0, yB + h * 0.05, w * 0.62, h * 0.36, 0, 0, TAU);
      ctx.fillStyle = rgba(C.tongue, clamp(tongue * 1.2, 0, 1)); ctx.fill();
    }
    if (teeth > 0.02) {
      const th = Math.min(h * 0.3, 4.6) * teeth;
      ctx.beginPath();
      ctx.moveTo(-w - 2, -c - 8); ctx.lineTo(-w - 2, -c);
      ctx.quadraticCurveTo(0, yT + th * 2 - (-c - yT) * 0.0 + (yT + c) * 0.9, w + 2, -c);
      ctx.lineTo(w + 2, -c - 8);
      ctx.closePath();
      ctx.fillStyle = '#fffdf8'; ctx.fill();
    }
    ctx.restore();
    ctx.beginPath(); spline(ctx, lower, false, true);
    ctx.lineWidth = 1.7; ctx.strokeStyle = rgba(C.skinLine, open); ctx.stroke();
  }
  ctx.beginPath(); spline(ctx, upper, false, true);
  ctx.lineWidth = 1.9; ctx.strokeStyle = C.skinLine; ctx.stroke();
  // lower lip hint
  ctx.beginPath();
  ctx.moveTo(-4, yB + 5.5); ctx.quadraticCurveTo(0, yB + 7, 4, yB + 5.5);
  ctx.lineWidth = 1.6; ctx.strokeStyle = rgba(C.skinDeep, 0.8); ctx.stroke();
  ctx.restore();
}

function drawGlasses(ctx, H, S) {
  const { C } = H;
  const frame = C.acc.line, rim = C.acc.base;
  const pts = [];
  for (const side of [-1, 1]) {
    const far = sy * side;
    const sx = far > 0 ? 1 - 0.42 * far : 1 - 0.12 * far;
    pts.push([px(side * EYE_X, 60), py(EYE_Y + 2, 60), sx]);
  }
  // temples
  ctx.lineWidth = 2.4; ctx.strokeStyle = frame;
  ctx.beginPath();
  for (let i = 0; i < 2; i++) {
    const side = i ? 1 : -1, p = pts[i];
    ctx.moveTo(p[0] + side * 35 * p[2], p[1] - 6);
    ctx.lineTo(px(side * 92, 0), py(8, 0));
  }
  // bridge
  ctx.moveTo(pts[0][0] + 35 * pts[0][2], pts[0][1] - 4);
  ctx.quadraticCurveTo((pts[0][0] + pts[1][0]) / 2 + sy * 6, pts[0][1] - 11, pts[1][0] - 35 * pts[1][2], pts[1][1] - 4);
  ctx.stroke();
  for (let i = 0; i < 2; i++) {
    const p = pts[i];
    ctx.save();
    ctx.translate(p[0], p[1]); ctx.scale(p[2], 1);
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-35, -28, 70, 55, 19); else ctx.rect(-35, -28, 70, 55);
    ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fill();
    ctx.save(); ctx.clip();
    ctx.beginPath();
    ctx.moveTo(-34, 6); ctx.lineTo(-8, -28); ctx.lineTo(2, -28); ctx.lineTo(-34, 20); ctx.closePath();
    ctx.fillStyle = 'rgba(255,255,255,0.32)'; ctx.fill();
    ctx.restore();
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-35, -28, 70, 55, 19); else ctx.rect(-35, -28, 70, 55);
    ctx.lineWidth = 3.4; ctx.strokeStyle = frame; ctx.stroke();
    ctx.lineWidth = 1.1; ctx.strokeStyle = rim; ctx.stroke();
    ctx.restore();
  }
}
