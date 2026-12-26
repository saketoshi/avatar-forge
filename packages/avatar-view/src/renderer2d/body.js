// Body: torso with the five outfits, neck, arms and hands.
// Drawn in "body space" (same units as head space; head centre nominally at 0,0, neck base ~y=128).
import { clamp, lerp, smooth, spline, capsule, star5, TAU } from './geom.js';
import { rgba } from './color.js';
import { LW } from './head.js';

let sB = 0, breath = 0;
/** x projection with body yaw: centre-line details (z>0) slide, far shoulder narrows */
const bx = (x, z = 0) => x * (1 - 0.1 * sB * Math.sign(x) * Math.min(1, Math.abs(x) / 100)) + z * sB;
const by = (y) => y - breath * 2.6 * smooth(340, 150, y);

/** flat [x,y,z,...] -> flat [x,y,...] in body projection */
function B3(a) {
  const o = new Array((a.length / 3) * 2);
  for (let i = 0, j = 0; i < a.length; i += 3) { o[j++] = bx(a[i], a[i + 2]); o[j++] = by(a[i + 1]); }
  return o;
}
/** flat [x,y,...] with constant z */
function B2(a, z = 0) {
  const o = new Array(a.length);
  for (let i = 0; i < a.length; i += 2) { o[i] = bx(a[i], z); o[i + 1] = by(a[i + 1]); }
  return o;
}

const TORSO_R = [17, 106, 30, 126, 60, 136, 92, 145, 112, 163, 115, 196, 103, 238, 89, 292, 91, 345, 101, 425, 105, 560, 105, 960];
const TORSO = (() => {
  const o = TORSO_R.slice();
  for (let i = TORSO_R.length - 2; i >= 0; i -= 2) o.push(-TORSO_R[i], TORSO_R[i + 1]);
  return o;
})();

export const SHOULDER_X = 102, SHOULDER_Y = 171;
const L1 = 104, L2 = 92;

const SLEEVE = {
  tshirt: { upTo: 0.62, pad: 4, flare: 3, tone: 'p', trim: 's' },
  hoodie: { upTo: 2, pad: 5, flare: 2, tone: 'p', cuff: 'p' },
  blazer: { upTo: 2, pad: 3, flare: 0, tone: 'p', cuffShirt: true },
  apron: { upTo: 1.45, pad: 3.5, flare: 2, tone: 's', cuff: 's' },
  kimono: { upTo: 1.95, pad: 5, flare: 17, tone: 'p', kimono: true },
  labcoat: { upTo: 2, pad: 4, flare: 1.5, tone: 'p', cuff: 'p' },
  cardigan: { upTo: 2, pad: 5, flare: 2.5, tone: 'p', cuff: 'p' },
};

/** @param {CanvasRenderingContext2D} ctx @param {object} A appearance @param {object} C palette */
export function createBody(ctx, A, C) {
  const type = A.outfit.type;
  const base = type === 'apron' ? C.s : C.p;
  return { A, C, type, base, sleeve: SLEEVE[type], masc: A.presentation === 'masculine' };
}

/** Sets per-frame body projection values. */
export function setBodyProjection(yaw, br) { sB = Math.sin(yaw); breath = br; }

function poly(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.closePath();
}
function fillStroke(ctx, fill, line, lw = LW) {
  ctx.fillStyle = fill; ctx.fill();
  if (line) { ctx.lineWidth = lw; ctx.strokeStyle = line; ctx.stroke(); }
}

/** Hood / collar parts that sit behind the neck. */
export function drawBodyBack(ctx, Bd) {
  const { C, type } = Bd;
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  if (type === 'hoodie') {
    ctx.beginPath();
    spline(ctx, B2([-70, 152, -66, 108, -36, 86, 0, 82, 36, 86, 66, 108, 70, 152, 0, 164]), true);
    fillStroke(ctx, C.p.base, C.p.line);
    ctx.beginPath();
    spline(ctx, B2([-52, 146, -50, 112, -26, 98, 0, 95, 26, 98, 50, 112, 52, 146, 0, 156]), true);
    ctx.fillStyle = C.p.shade; ctx.fill();
  } else if (type === 'kimono') {
    // collar standing behind the neck
    ctx.beginPath();
    spline(ctx, B2([-36, 124, -30, 102, 0, 96, 30, 102, 36, 124, 0, 134]), true);
    fillStroke(ctx, C.s.shade, C.p.line);
  } else if (type === 'blazer' || type === 'apron' || type === 'labcoat') {
    ctx.beginPath();
    spline(ctx, B2([-33, 126, -28, 104, 0, 99, 28, 104, 33, 126, 0, 136]), true);
    fillStroke(ctx, C.s.shade, C.s.line);
  }
}

/** Torso fill + neckline skin. Returns the torso path for reuse. */
export function drawTorsoBase(ctx, Bd, S) {
  const { C, type, base } = Bd;
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const torso = new Path2D();
  spline(torso, B2(TORSO), true);
  Bd.torsoPath = torso;
  ctx.fillStyle = base.base; ctx.fill(torso);
  ctx.save();
  ctx.clip(torso);
  // lower garment
  if (type === 'tshirt' || type === 'hoodie' || type === 'blazer' || type === 'cardigan') {
    const hem = type === 'hoodie' || type === 'cardigan' ? 446 : type === 'blazer' ? 452 : 436;
    ctx.beginPath();
    ctx.moveTo(-140, by(hem)); ctx.quadraticCurveTo(0, by(hem + 12), 140, by(hem)); ctx.lineTo(140, 1000); ctx.lineTo(-140, 1000); ctx.closePath();
    ctx.fillStyle = C.bottom.base; ctx.fill();
    ctx.lineWidth = LW; ctx.strokeStyle = C.bottom.line; ctx.stroke();
    ctx.beginPath();
    if (Bd.masc) {
      // trousers hint: belt line + fly instead of skirt pleats
      ctx.moveTo(-140, by(hem + 18)); ctx.quadraticCurveTo(0, by(hem + 30), 140, by(hem + 18));
      ctx.moveTo(bx(0, 20), by(hem + 27)); ctx.lineTo(bx(0, 20), 1000);
    } else for (const x of [-70, -35, 0, 35, 70]) { ctx.moveTo(bx(x, 20), by(hem + 12)); ctx.lineTo(bx(x * 1.15, 20), 1000); }
    ctx.lineWidth = 1.6; ctx.strokeStyle = rgba(C.bottom.line, 0.6); ctx.stroke();
  }
  // form shading: sides + under chest
  ctx.fillStyle = rgba(base.shade, 0.85);
  for (const s of [-1, 1]) {
    ctx.beginPath();
    spline(ctx, B2([s * 124, 190, s * 100, 215, s * 88, 262, s * 82, 320, s * 87, 400, s * 99, 470, s * 130, 470, s * 130, 190]), true);
    ctx.fill();
  }
  ctx.beginPath();
  spline(ctx, B3([-70, 250, 10, -40, 268, 22, 0, 264, 26, 40, 268, 22, 70, 250, 10, 44, 259, 22, 0, 256, 26, -44, 259, 22]), true);
  ctx.fillStyle = rgba(base.shade, 0.55); if (!Bd.masc) ctx.fill();

  // neckline skin
  let neck;
  if (type === 'tshirt') neck = [-38, 100, -33, 126, -18, 142, 0, 147, 18, 142, 33, 126, 38, 100];
  else if (type === 'hoodie') neck = [-30, 100, -26, 124, -14, 136, 0, 140, 14, 136, 26, 124, 30, 100];
  else if (type === 'kimono') neck = [-25, 100, -17, 124, -6, 150, 0, 166, 6, 150, 17, 124, 25, 100];
  else if (type === 'cardigan') neck = [-32, 100, -29, 124, -17, 141, 0, 147, 17, 141, 29, 124, 32, 100];
  else neck = [-24, 100, -19, 120, -9, 132, 0, 137, 9, 132, 19, 120, 24, 100];
  if (type === 'hoodie') {
    ctx.beginPath(); spline(ctx, B3([-40, 100, 0, -36, 128, 8, -20, 148, 16, 0, 155, 20, 20, 148, 16, 36, 128, 8, 40, 100, 0]));
    ctx.closePath(); fillStroke(ctx, C.s.base, C.s.line);
  }
  const nk = [];
  for (let i = 0; i < neck.length; i += 2) nk.push(bx(neck[i], 14 * smooth(100, 150, neck[i + 1])), by(neck[i + 1]));
  ctx.beginPath(); spline(ctx, nk); ctx.closePath();
  ctx.fillStyle = C.skin; ctx.fill();
  Bd.neckline = nk;
  ctx.restore();
}

/** Clothing details drawn above the neck. */
export function drawTorsoDetail(ctx, Bd, S) {
  const { C, type, torsoPath } = Bd;
  const lag = S.lagLight;
  ctx.save();
  ctx.clip(torsoPath);
  // collarbone hint + neckline outline
  ctx.beginPath(); spline(ctx, Bd.neckline);
  ctx.lineWidth = LW; ctx.strokeStyle = type === 'hoodie' ? C.s.line : type === 'apron' ? C.s.line : C.p.line;
  if (type !== 'kimono') ctx.stroke();
  // shoulder highlight + armpit folds (covered by lapels / bibs where those sit on top)
  {
    const b0 = Bd.base;
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    for (const s of [-1, 1]) {
      ctx.beginPath(); spline(ctx, B2([s * 50, 137, s * 80, 145, s * 101, 160, s * 84, 153, s * 56, 145]), true); ctx.fill();
    }
    ctx.fillStyle = rgba(b0.shade, 0.6);
    for (const s of [-1, 1]) {
      ctx.beginPath(); spline(ctx, B2([s * 116, 200, s * 98, 214, s * 80, 246, s * 92, 236, s * 104, 232, s * 118, 236]), true); ctx.fill();
    }
    ctx.beginPath();
    for (const s of [-1, 1]) {
      ctx.moveTo(bx(s * 104, 4), by(204)); ctx.quadraticCurveTo(bx(s * 90, 8), by(214), bx(s * 76, 10), by(240));
      ctx.moveTo(bx(s * 106, 4), by(226)); ctx.quadraticCurveTo(bx(s * 96, 8), by(238), bx(s * 88, 10), by(266));
    }
    ctx.lineWidth = 1.3; ctx.strokeStyle = rgba(b0.line, 0.6); ctx.stroke();
  }

  if (type === 'tshirt') {
    // rib collar
    const outer = B3([-47, 100, 0, -42, 130, 6, -23, 151, 14, 0, 157.5, 16, 23, 151, 14, 42, 130, 6, 47, 100, 0]);
    ctx.beginPath(); spline(ctx, outer);
    for (let i = Bd.neckline.length - 2; i >= 0; i -= 2) ctx.lineTo(Bd.neckline[i], Bd.neckline[i + 1]);
    ctx.closePath();
    ctx.beginPath(); spline(ctx, outer); splineBack(ctx, Bd.neckline); ctx.closePath();
    fillStroke(ctx, C.s.base, C.p.line);
    // chest emblem
    const ex = bx(36, 26), ey = by(214);
    ctx.beginPath(); star5(ctx, ex, ey, 15, 0.1);
    fillStroke(ctx, C.a.base, C.a.line, 2);
    // sleeve / hem stripes
    ctx.beginPath();
    ctx.moveTo(-140, by(416)); ctx.quadraticCurveTo(0, by(428), 140, by(416));
    ctx.lineWidth = 6; ctx.strokeStyle = C.s.base; ctx.stroke();
    // folds
    foldLines(ctx, C.p.line, [[-62, 300, -50, 330, -58, 372], [64, 296, 52, 334, 60, 380], [-20, 330, -8, 352, -22, 392]]);
  } else if (type === 'hoodie') {
    // hem rib
    ctx.beginPath();
    ctx.moveTo(-140, by(424)); ctx.quadraticCurveTo(0, by(436), 140, by(424)); ctx.lineTo(140, by(446)); ctx.quadraticCurveTo(0, by(458), -140, by(446)); ctx.closePath();
    fillStroke(ctx, C.p.shade, C.p.line);
    // kangaroo pocket
    ctx.beginPath();
    spline(ctx, B3([-52, 346, 24, 52, 346, 24, 74, 424, 24, -74, 424, 24]), true);
    ctx.beginPath();
    ctx.moveTo(bx(-50, 24), by(344)); ctx.lineTo(bx(50, 24), by(344)); ctx.lineTo(bx(60, 24), by(366)); ctx.lineTo(bx(76, 24), by(426)); ctx.lineTo(bx(-76, 24), by(426)); ctx.lineTo(bx(-60, 24), by(366)); ctx.closePath();
    fillStroke(ctx, C.p.light, C.p.line);
    // hood flaps
    for (const s of [-1, 1]) {
      ctx.beginPath();
      spline(ctx, B3([s * 30, 98, 0, s * 48, 118, 4, s * 54, 148, 10, s * 32, 176, 18, s * -3, 190, 22]));
      spline(ctx, B3([s * -3, 190, 22, s * 10, 164, 20, s * 22, 138, 12, s * 27, 112, 4, s * 30, 98, 0]), false, false);
      ctx.closePath();
      fillStroke(ctx, s < 0 ? C.p.light : C.p.base, C.p.line);
    }
    // drawstrings
    for (const s of [-1, 1]) {
      const x0 = bx(s * 15, 22), y0 = by(182);
      const x1 = x0 + s * 2 + clamp(lag.x * 0.45, -14, 14), y1 = by(246) + clamp(lag.y * 0.2, -4, 4);
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(x0 + s * 3, (y0 + y1) / 2, x1, y1);
      ctx.lineWidth = 5.4; ctx.strokeStyle = C.p.line; ctx.stroke();
      ctx.lineWidth = 3; ctx.strokeStyle = C.s.base; ctx.stroke();
      ctx.beginPath(); capsule(ctx, x1, y1 - 2, 3.6, x1 + (x1 - x0) * 0.1, y1 + 10, 3.6);
      fillStroke(ctx, C.a.base, C.a.line, 1.8);
    }
    foldLines(ctx, C.p.line, [[-66, 290, -54, 316, -62, 340], [68, 286, 56, 318, 64, 344]]);
  } else if (type === 'blazer') {
    const vx = bx(0, 30), vy = by(270);
    // shirt
    ctx.beginPath();
    ctx.moveTo(bx(-34, 2), by(100)); ctx.lineTo(bx(34, 2), by(100)); ctx.lineTo(vx, vy); ctx.closePath();
    ctx.fillStyle = C.s.base; ctx.fill();
    // skin V at throat
    ctx.beginPath(); spline(ctx, Bd.neckline); ctx.closePath(); ctx.fillStyle = C.skin; ctx.fill();
    // tie
    const tx = bx(0, 28);
    ctx.beginPath();
    ctx.moveTo(tx - 7, by(150)); ctx.lineTo(tx + 7, by(150)); ctx.lineTo(tx + 12.5, by(236)); ctx.lineTo(tx, by(254)); ctx.lineTo(tx - 12.5, by(236)); ctx.closePath();
    fillStroke(ctx, C.a.base, C.a.line);
    ctx.save(); ctx.clip();
    ctx.lineWidth = 5; ctx.strokeStyle = rgba(C.a.deep, 0.55);
    ctx.beginPath();
    for (let y = 160; y < 270; y += 22) { ctx.moveTo(tx - 16, by(y + 12)); ctx.lineTo(tx + 16, by(y - 6)); }
    ctx.stroke(); ctx.restore();
    ctx.beginPath();
    ctx.moveTo(tx - 8.5, by(136)); ctx.lineTo(tx + 8.5, by(136)); ctx.lineTo(tx + 6.5, by(152)); ctx.lineTo(tx - 6.5, by(152)); ctx.closePath();
    fillStroke(ctx, C.a.light, C.a.line);
    // shirt collar
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(bx(s * 26, 2), by(104)); ctx.lineTo(bx(s * 4, 26), by(138)); ctx.lineTo(bx(s * 25, 20), by(160)); ctx.lineTo(bx(s * 38, 6), by(124)); ctx.closePath();
      fillStroke(ctx, C.s.light, C.s.line);
    }
    // lapels
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(bx(s * 36, 2), by(98));
      ctx.lineTo(bx(s * 62, 14), by(176));
      ctx.lineTo(bx(s * 44, 18), by(182));
      ctx.lineTo(bx(s * 50, 18), by(196));
      ctx.lineTo(vx, vy);
      ctx.lineTo(bx(s * 30, 10), by(124));
      ctx.closePath();
      fillStroke(ctx, C.p.light, C.p.line);
    }
    // front edge, buttons, pocket
    ctx.beginPath();
    ctx.moveTo(vx, vy); ctx.quadraticCurveTo(vx + 3, by(370), vx - 6, by(452));
    ctx.lineWidth = LW; ctx.strokeStyle = C.p.line; ctx.stroke();
    for (const y of [300, 348]) {
      ctx.beginPath(); ctx.arc(vx + 12, by(y), 5.4, 0, TAU);
      fillStroke(ctx, C.a.base, C.a.line, 1.8);
    }
    ctx.beginPath();
    ctx.moveTo(bx(40, 22), by(232)); ctx.lineTo(bx(74, 12), by(228));
    ctx.lineWidth = 2; ctx.strokeStyle = C.p.line; ctx.stroke();
    // emblem
    ctx.beginPath(); star5(ctx, bx(57, 18), by(214), 7, 0);
    fillStroke(ctx, C.a.light, C.a.line, 1.4);
    foldLines(ctx, C.p.line, [[-70, 292, -60, 320, -66, 350], [72, 288, 62, 322, 68, 356]]);
  } else if (type === 'labcoat' || type === 'cardigan') {
    const lab = type === 'labcoat';
    const vx = bx(0, 30), vy = by(lab ? 292 : 318);
    const ow = lab ? 34 : 44; // half width of the opening at chest height
    // inner top showing in the open front
    ctx.beginPath();
    ctx.moveTo(bx(-48, 2), by(98)); ctx.lineTo(bx(48, 2), by(98)); ctx.lineTo(bx(ow, 22), by(206)); ctx.lineTo(vx, vy); ctx.lineTo(bx(-ow, 22), by(206)); ctx.closePath();
    ctx.fillStyle = C.s.base; ctx.fill();
    ctx.save(); ctx.clip();
    ctx.beginPath(); spline(ctx, B3([-60, 246, 10, -30, 262, 22, 0, 258, 26, 30, 262, 22, 60, 246, 10, 0, 250, 26]), true);
    ctx.fillStyle = rgba(C.s.shade, 0.6); ctx.fill();
    ctx.restore();
    ctx.beginPath(); spline(ctx, Bd.neckline); ctx.closePath(); ctx.fillStyle = C.skin; ctx.fill();
    ctx.beginPath(); spline(ctx, Bd.neckline); ctx.lineWidth = LW; ctx.strokeStyle = C.s.line; ctx.stroke();
    if (lab) {
      // shirt placket, buttons and collar
      const tx = bx(0, 28);
      ctx.beginPath(); ctx.moveTo(tx, by(140)); ctx.lineTo(tx, vy);
      ctx.lineWidth = 1.8; ctx.strokeStyle = rgba(C.s.line, 0.7); ctx.stroke();
      ctx.fillStyle = C.s.light;
      for (const y of [172, 208, 244]) { ctx.beginPath(); ctx.arc(tx + 5, by(y), 2.6, 0, TAU); ctx.fill(); }
      for (let pass = 0; pass < 2; pass++) for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(bx(s * 26, 2), by(104)); ctx.lineTo(bx(s * 4, 26), by(140)); ctx.lineTo(bx(s * 26, 20), by(162)); ctx.lineTo(bx(s * 39, 6), by(124)); ctx.closePath();
        if (pass) fillStroke(ctx, C.s.light, C.s.line);
        else { ctx.translate(0, 8); ctx.fillStyle = C.s.shade; ctx.fill(); ctx.translate(0, -8); }
      }
      // coat lapels
      for (let pass = 0; pass < 2; pass++) for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(bx(s * 40, 2), by(98));
        ctx.lineTo(bx(s * 70, 12), by(190));
        ctx.lineTo(bx(s * 50, 18), by(198));
        ctx.lineTo(bx(s * 55, 18), by(214));
        ctx.lineTo(vx, vy);
        ctx.lineTo(bx(s * 33, 12), by(150));
        ctx.closePath();
        if (pass) fillStroke(ctx, C.p.light, C.p.line);
        else { ctx.translate(s * 5, 9); ctx.fillStyle = rgba(C.p.shade, 0.9); ctx.fill(); ctx.translate(-s * 5, -9); }
      }
      ctx.beginPath();
      ctx.moveTo(vx, vy); ctx.quadraticCurveTo(vx + 3, by(400), vx - 4, 1000);
      ctx.lineWidth = LW; ctx.strokeStyle = C.p.line; ctx.stroke();
      for (const y of [322, 376, 430]) { ctx.beginPath(); ctx.arc(vx + 13, by(y), 5.2, 0, TAU); fillStroke(ctx, C.p.shade, C.p.line, 1.8); }
      // chest pocket with a pen
      const qx = bx(60, 18);
      ctx.beginPath(); capsule(ctx, qx + 6, by(226), 2.6, qx + 6, by(250), 2.6); fillStroke(ctx, C.a.base, C.a.line, 1.6);
      ctx.beginPath(); ctx.moveTo(qx - 15, by(240)); ctx.lineTo(qx + 17, by(238)); ctx.lineTo(qx + 16, by(276)); ctx.lineTo(qx - 14, by(278)); ctx.closePath();
      fillStroke(ctx, C.p.base, C.p.line, 2);
      foldLines(ctx, C.p.line, [[-72, 300, -62, 330, -68, 366], [74, 296, 64, 332, 70, 368], [-40, 400, -34, 440, -42, 500], [-84, 318, -66, 326, -50, 322], [86, 322, 70, 330, 56, 326], [34, 410, 40, 450, 34, 500]]);
    } else {
      // knit front bands along the opening
      for (let pass = 0; pass < 2; pass++) for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(bx(s * 36, 2), by(98)); ctx.lineTo(bx(s * 52, 2), by(98));
        ctx.quadraticCurveTo(bx(s * (ow + 16), 22), by(200), vx + s * 9, vy + 6);
        ctx.lineTo(vx, vy - 14);
        ctx.quadraticCurveTo(bx(s * (ow + 1), 22), by(196), bx(s * 36, 2), by(98));
        ctx.closePath();
        if (pass) fillStroke(ctx, C.p.light, C.p.line);
        else { ctx.translate(-s * 6, 5); ctx.fillStyle = C.s.shade; ctx.fill(); ctx.translate(s * 6, -5); }
      }
      // front placket + buttons
      ctx.beginPath();
      ctx.moveTo(vx - 9, vy + 6); ctx.lineTo(vx - 9, by(446)); ctx.moveTo(vx + 9, vy + 6); ctx.lineTo(vx + 9, by(446));
      ctx.lineWidth = LW * 0.8; ctx.strokeStyle = C.p.line; ctx.stroke();
      ctx.fillStyle = C.p.light; ctx.fillRect(vx - 8, vy + 4, 16, by(446) - vy - 4);
      for (const y of [342, 384, 424]) { ctx.beginPath(); ctx.arc(vx, by(y), 5, 0, TAU); fillStroke(ctx, C.a.base, C.a.line, 1.8); }
      // hem rib
      ctx.beginPath();
      ctx.moveTo(-140, by(426)); ctx.quadraticCurveTo(0, by(438), 140, by(426)); ctx.lineTo(140, by(446)); ctx.quadraticCurveTo(0, by(458), -140, by(446)); ctx.closePath();
      ctx.fillStyle = rgba(C.p.shade, 0.75); ctx.fill(); ctx.lineWidth = LW * 0.8; ctx.strokeStyle = C.p.line; ctx.stroke();
      // knit texture hints
      ctx.beginPath();
      for (const s of [-1, 1]) for (const x of [58, 72, 86]) { ctx.moveTo(bx(s * x, 12), by(250)); ctx.lineTo(bx(s * (x - 4), 12), by(410)); }
      ctx.lineWidth = 1.4; ctx.strokeStyle = rgba(C.p.line, 0.22); ctx.stroke();
      foldLines(ctx, C.p.line, [[-68, 290, -56, 318, -64, 344], [70, 286, 58, 320, 66, 348], [-86, 312, -70, 322, -54, 318], [88, 316, 72, 326, 58, 322], [-34, 350, -26, 380, -32, 414], [36, 346, 28, 378, 34, 410]]);
    }
  } else if (type === 'apron') {
    // round collar
    for (let pass = 0; pass < 2; pass++) for (const s of [-1, 1]) {
      ctx.beginPath();
      spline(ctx, B3([s * 22, 104, 2, s * 2, 136, 22, s * 16, 156, 20, s * 36, 152, 12, s * 43, 126, 4]), true);
      if (pass) fillStroke(ctx, C.s.light, C.s.line);
      else { ctx.translate(0, 7); ctx.fillStyle = C.s.shade; ctx.fill(); ctx.translate(0, -7); }
    }
    ctx.beginPath(); ctx.arc(bx(0, 24), by(146), 5, 0, TAU);
    fillStroke(ctx, C.a.base, C.a.line, 1.8);
    // straps
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(bx(s * 46, 4), by(126)); ctx.lineTo(bx(s * 66, 2), by(136)); ctx.lineTo(bx(s * 52, 22), by(204)); ctx.lineTo(bx(s * 32, 24), by(204)); ctx.closePath();
      fillStroke(ctx, C.p.base, C.p.line);
      ctx.beginPath(); ctx.arc(bx(s * 43, 24), by(202), 4.6, 0, TAU);
      fillStroke(ctx, C.a.base, C.a.line, 1.6);
    }
    // bib + skirt
    ctx.beginPath();
    spline(ctx, B3([-52, 196, 24, 0, 190, 28, 52, 196, 24]));
    ctx.lineTo(bx(66, 22), by(306)); ctx.lineTo(bx(120, 10), by(312)); ctx.lineTo(140, 1000); ctx.lineTo(-140, 1000); ctx.lineTo(bx(-120, 10), by(312)); ctx.lineTo(bx(-66, 22), by(306));
    ctx.closePath();
    fillStroke(ctx, C.p.base, C.p.line);
    ctx.save(); ctx.clip();
    ctx.fillStyle = rgba(C.p.shade, 0.8);
    // bib: shadow under the chest, soft side shade, a light strip and two folds
    ctx.beginPath(); spline(ctx, B3([-56, 252, 22, -30, 266, 26, 0, 262, 28, 30, 266, 26, 56, 252, 22, 30, 258, 26, 0, 255, 28, -30, 258, 26]), true); ctx.fill();
    ctx.beginPath(); spline(ctx, B3([34, 198, 24, 56, 198, 22, 68, 306, 22, 50, 306, 24, 52, 250, 24]), true); ctx.fill();
    ctx.beginPath(); spline(ctx, B3([-48, 204, 24, -40, 204, 24, -46, 296, 24, -56, 296, 24]), true); ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.fill();
    ctx.beginPath();
    ctx.moveTo(bx(-30, 26), by(206)); ctx.quadraticCurveTo(bx(-36, 26), by(226), bx(-32, 26), by(246));
    ctx.moveTo(bx(36, 26), by(208)); ctx.quadraticCurveTo(bx(44, 26), by(240), bx(40, 26), by(262));
    ctx.lineWidth = 1.3; ctx.strokeStyle = rgba(C.p.line, 0.6); ctx.stroke();
    ctx.fillStyle = rgba(C.p.shade, 0.8);
    ctx.beginPath(); ctx.moveTo(bx(-70, 22), by(322)); ctx.quadraticCurveTo(0, by(336), bx(70, 22), by(322)); ctx.lineTo(bx(120, 0), by(322)); ctx.lineTo(bx(120, 0), by(346)); ctx.quadraticCurveTo(0, by(352), bx(-120, 0), by(346)); ctx.lineTo(bx(-120, 0), by(322)); ctx.closePath(); ctx.fill();
    ctx.restore();
    // waist band
    ctx.beginPath();
    ctx.moveTo(-140, by(304)); ctx.quadraticCurveTo(bx(0, 26), by(314), 140, by(304)); ctx.lineTo(140, by(322)); ctx.quadraticCurveTo(bx(0, 26), by(332), -140, by(322)); ctx.closePath();
    fillStroke(ctx, C.p.light, C.p.line);
    // pocket with accent trim
    const pxx = bx(0, 28);
    ctx.beginPath();
    ctx.moveTo(pxx - 24, by(232)); ctx.lineTo(pxx + 24, by(232)); ctx.lineTo(pxx + 22, by(270)); ctx.quadraticCurveTo(pxx, by(282), pxx - 22, by(270)); ctx.closePath();
    fillStroke(ctx, C.p.light, C.p.line, 2.2);
    ctx.beginPath(); ctx.rect(pxx - 24, by(232), 48, 9);
    fillStroke(ctx, C.a.base, C.a.line, 1.8);
    foldLines(ctx, C.p.line, [[-50, 360, -44, 420, -56, 500], [10, 366, 16, 430, 8, 520], [60, 360, 58, 420, 70, 500]]);
  } else if (type === 'kimono') {
    // blossoms
    ctx.fillStyle = rgba(C.a.base, 0.9);
    for (const [fx, fy, fr] of [[-70, 206, 11], [-48, 236, 7], [74, 250, 9], [58, 420, 12], [-30, 470, 9], [84, 470, 7], [-80, 400, 8]]) blossom(ctx, bx(fx, 14), by(fy), fr, C);
    // under panel collar (wearer's right, screen left)
    collarBand(ctx, C, [bx(-46, 0), by(98), bx(-24, 0), by(98), bx(10, 24), by(176), bx(-10, 26), by(190)], true);
    // top panel collar (wearer's left over right: runs from screen-right shoulder to screen-left waist)
    collarBand(ctx, C, [bx(47, 0), by(98), bx(24, 0), by(98), bx(-50, 26), by(300), bx(-74, 22), by(300)], false);
    // obi
    ctx.beginPath();
    ctx.moveTo(-140, by(294)); ctx.quadraticCurveTo(bx(0, 28), by(304), 140, by(294)); ctx.lineTo(140, by(378)); ctx.quadraticCurveTo(bx(0, 28), by(390), -140, by(378)); ctx.closePath();
    fillStroke(ctx, C.a.base, C.a.line);
    ctx.save(); ctx.clip();
    ctx.beginPath();
    ctx.moveTo(-140, by(294)); ctx.quadraticCurveTo(bx(0, 28), by(304), 140, by(294)); ctx.lineTo(140, by(306)); ctx.quadraticCurveTo(bx(0, 28), by(316), -140, by(306)); ctx.closePath();
    ctx.fillStyle = C.s.base; ctx.fill();
    ctx.fillStyle = rgba(C.a.shade, 0.8);
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.rect(s > 0 ? bx(74) : -140, by(290), 70, 110); ctx.fill(); }
    ctx.restore();
    ctx.beginPath();
    ctx.moveTo(-140, by(336)); ctx.quadraticCurveTo(bx(0, 28), by(347), 140, by(336));
    ctx.lineWidth = 6.5; ctx.strokeStyle = C.a.line; ctx.stroke();
    ctx.lineWidth = 4; ctx.strokeStyle = C.s.light; ctx.stroke();
    ctx.beginPath(); ctx.ellipse(bx(0, 28), by(341.5), 8, 6, 0, 0, TAU);
    fillStroke(ctx, C.s.light, C.a.line, 2);
    // okumi line below the obi
    ctx.beginPath(); ctx.moveTo(bx(-26, 26), by(386)); ctx.quadraticCurveTo(bx(-30, 26), 600, bx(-44, 20), 1000);
    ctx.lineWidth = LW; ctx.strokeStyle = C.p.line; ctx.stroke();
  }
  ctx.restore();
  ctx.lineWidth = LW; ctx.strokeStyle = Bd.base.line; ctx.stroke(torsoPath);
}

function splineBack(ctx, pts) {
  const n = pts.length >> 1, r = new Array(pts.length);
  for (let i = 0; i < n; i++) { r[2 * i] = pts[2 * (n - 1 - i)]; r[2 * i + 1] = pts[2 * (n - 1 - i) + 1]; }
  spline(ctx, r, false, false);
}

function foldLines(ctx, line, list) {
  ctx.beginPath();
  for (const f of list) { ctx.moveTo(bx(f[0], 14), by(f[1])); ctx.quadraticCurveTo(bx(f[2], 14), by(f[3]), bx(f[4], 14), by(f[5])); }
  ctx.lineWidth = 1.3; ctx.strokeStyle = rgba(line, 0.62); ctx.stroke();
}

function blossom(ctx, x, y, r, C) {
  ctx.fillStyle = rgba(C.a.base, 0.92);
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    const a = (i * TAU) / 5 - Math.PI / 2;
    ctx.moveTo(x, y);
    ctx.ellipse(x + Math.cos(a) * r * 0.62, y + Math.sin(a) * r * 0.62, r * 0.52, r * 0.4, a, 0, TAU);
  }
  ctx.fill();
  ctx.beginPath(); ctx.arc(x, y, r * 0.24, 0, TAU); ctx.fillStyle = C.s.light; ctx.fill();
}

function collarBand(ctx, C, q, under) {
  // q: outerTop, innerTop, innerBottom, outerBottom
  ctx.beginPath();
  ctx.moveTo(q[0], q[1]); ctx.lineTo(q[2], q[3]); ctx.lineTo(q[4], q[5]); ctx.lineTo(q[6], q[7]); ctx.closePath();
  fillStroke(ctx, under ? C.p.shade : C.p.light, C.p.line);
  // han-eri strip along the inner edge
  const t = 0.3;
  ctx.beginPath();
  ctx.moveTo(q[2], q[3]); ctx.lineTo(q[4], q[5]);
  ctx.lineTo(lerp(q[4], q[6], t), lerp(q[5], q[7], t)); ctx.lineTo(lerp(q[2], q[0], t), lerp(q[3], q[1], t)); ctx.closePath();
  fillStroke(ctx, under ? C.s.shade : C.s.base, C.p.line, 1.8);
}

/**
 * Neck, drawn in design space between the body and the head.
 * @param {number[]} b body-space base points [lx,ly,rx,ry] already in design space
 * @param {number[]} h head attach points [lx,ly,rx,ry] in design space
 */
export function drawNeck(ctx, Bd, b, h, chin) {
  const { C } = Bd;
  ctx.beginPath();
  ctx.moveTo(b[0], b[1]);
  ctx.quadraticCurveTo(lerp(b[0], h[0], 0.35) + 3, lerp(b[1], h[1], 0.45), h[0], h[1]);
  ctx.lineTo(h[2], h[3]);
  ctx.quadraticCurveTo(lerp(b[2], h[2], 0.35) - 3, lerp(b[3], h[3], 0.45), b[2], b[3]);
  ctx.closePath();
  ctx.fillStyle = C.skin; ctx.fill();
  ctx.save(); ctx.clip();
  // chin shadow
  ctx.beginPath();
  ctx.moveTo(h[0] - 30, h[1] - 30); ctx.lineTo(h[2] + 30, h[3] - 30);
  ctx.lineTo(lerp(h[2], b[2], 0.62) + 14, lerp(h[3], b[3], 0.62));
  ctx.quadraticCurveTo(chin[0], chin[1] + 34, lerp(h[0], b[0], 0.62) - 14, lerp(h[1], b[1], 0.62));
  ctx.closePath();
  ctx.fillStyle = C.skinShade; ctx.fill();
  ctx.restore();
  ctx.beginPath();
  ctx.moveTo(b[0], b[1]);
  ctx.quadraticCurveTo(lerp(b[0], h[0], 0.35) + 3, lerp(b[1], h[1], 0.45), h[0], h[1]);
  ctx.moveTo(h[2], h[3]);
  ctx.quadraticCurveTo(lerp(b[2], h[2], 0.35) - 3, lerp(b[3], h[3], 0.45), b[2], b[3]);
  ctx.lineWidth = LW; ctx.strokeStyle = C.skinLine; ctx.stroke();
}

/**
 * Solves one arm from its pose parameters.
 * @param {number} side +1 = character's left arm (screen right), -1 = right arm
 * @param {{raise:number,front:number,bend:number,swing:number}} a
 * @returns {{sx:number,sy:number,ex:number,ey:number,wx:number,wy:number,ez:number,wz:number,dx:number,dy:number,front:boolean}}
 */
export function solveArm(side, a) {
  const sx = bx(side * SHOULDER_X), syy = by(SHOULDER_Y);
  const raise = clamp(a.raise, 0, 1), f = clamp(a.front, 0, 1), bend = clamp(a.bend, 0, 1);
  const ang = 0.035 + raise * 2.945;
  let ux = side * Math.sin(ang), uy = Math.cos(ang), uz = 0;
  const fx = side * lerp(-0.1, -0.3, raise), fy = lerp(0.9, -1.1, raise), fz = 0.62;
  ux = lerp(ux, fx, f); uy = lerp(uy, fy, f); uz = lerp(uz, fz, f);
  let n = Math.hypot(ux, uy, uz) || 1; ux /= n; uy /= n; uz /= n;
  // fold direction of the forearm at bend = 1
  let gx = -side * (0.1 + 0.42 * f + 0.34 * raise * (1 - f)), gy = -1, gz = lerp(0.5, 0.1, Math.max(f, raise));
  n = Math.hypot(gx, gy, gz); gx /= n; gy /= n; gz /= n;
  const dot = clamp(ux * gx + uy * gy + uz * gz, -1, 1);
  const th = Math.acos(dot) * Math.pow(bend, 0.8);
  let wx = gx - dot * ux, wy = gy - dot * uy, wz = gz - dot * uz;
  n = Math.hypot(wx, wy, wz) || 1; wx /= n; wy /= n; wz /= n;
  let vx = ux * Math.cos(th) + wx * Math.sin(th), vy = uy * Math.cos(th) + wy * Math.sin(th);
  const vz = uz * Math.cos(th) + wz * Math.sin(th);
  // swing: rotate the forearm in the screen plane (+ = towards screen right)
  const swIn = clamp(a.swing, -1, 1);
  const sw = swIn * (swIn * side > 0 ? 0.36 : 0.56); // a little less outwards than inwards so the hand stays in frame
  if (sw) { const c = Math.cos(sw), s = Math.sin(sw); const t = vx * c - vy * s; vy = vx * s + vy * c; vx = t; }
  const ex = sx + ux * L1, ey = syy + uy * L1;
  const wxx = ex + vx * L2, wyy = ey + vy * L2;
  let dx = vx, dy = vy;
  const dl = Math.hypot(dx, dy);
  if (dl < 0.25) { dx = lerp(side * 0.2, dx / (dl || 1), dl / 0.25); dy = lerp(-0.5, dy / (dl || 1), dl / 0.25); }
  const dn = Math.hypot(dx, dy) || 1;
  return {
    sx, sy: syy, ex, ey, wx: wxx, wy: wyy, ez: uz * L1, wz: uz * L1 + vz * L2, dx: dx / dn, dy: dy / dn,
    front: raise > 0.12 || f > 0.12, raise, f, bend,
  };
}

/** Draws one arm (sleeve, forearm, hand). */
export function drawArm(ctx, Bd, side, k) {
  const { C, sleeve } = Bd;
  const tone = C[sleeve.tone];
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const rS = 19, rE = 13.2, rW = 9.8;
  const lw2 = LW * 2;
  // skin: forearm (and upper arm for short sleeves)
  ctx.strokeStyle = C.skinLine; ctx.lineWidth = lw2;
  const skinUpper = sleeve.upTo < 1;
  ctx.beginPath();
  if (skinUpper) capsule(ctx, k.sx, k.sy, rS, k.ex, k.ey, rE);
  capsule(ctx, k.ex, k.ey, rE, k.wx, k.wy, rW);
  ctx.stroke();
  ctx.fillStyle = C.skin; ctx.fill();
  // skin shading: shifted copy clipped to the arm
  ctx.save(); ctx.clip();
  ctx.beginPath();
  if (skinUpper) capsule(ctx, k.sx - side * 21, k.sy + 9, rS, k.ex - side * 17, k.ey + 8, rE);
  capsule(ctx, k.ex - side * 17, k.ey + 8, rE, k.wx - side * 12.5, k.wy + 6, rW);
  ctx.fillStyle = C.skinShade; ctx.fill('nonzero');
  ctx.restore();


  // sleeve
  const pad = sleeve.pad;
  ctx.strokeStyle = tone.line; ctx.lineWidth = lw2;
  const upT = clamp(sleeve.upTo, 0, 1), foT = clamp(sleeve.upTo - 1, 0, 1);
  const ux = lerp(k.sx, k.ex, upT), uy = lerp(k.sy, k.ey, upT);
  const fxx = lerp(k.ex, k.wx, foT), fyy = lerp(k.ey, k.wy, foT);
  const rUpEnd = lerp(rS, rE, upT) + pad + (foT > 0 ? 0 : sleeve.flare);
  const rFoEnd = lerp(rE, rW, foT) + pad + sleeve.flare;
  ctx.beginPath();
  capsule(ctx, k.sx, k.sy, rS + pad + 1, ux, uy, rUpEnd);
  if (foT > 0) capsule(ctx, k.ex, k.ey, rE + pad, fxx, fyy, rFoEnd);
  ctx.stroke();
  ctx.fillStyle = tone.base; ctx.fill();
  // sleeve shade: a shifted copy clipped to the sleeve gives a soft cel edge on the inner side
  ctx.save(); ctx.clip();
  ctx.beginPath();
  const ox = -side * 16, oy = 10;
  capsule(ctx, k.sx + ox, k.sy + oy, rS + pad, ux + ox, uy + oy, rUpEnd);
  if (foT > 0) capsule(ctx, k.ex + ox, k.ey + oy, rE + pad, fxx + ox, fyy + oy, rFoEnd);
  ctx.fillStyle = rgba(tone.shade, 0.7); ctx.fill('nonzero');
  ctx.restore();
  // sleeve folds: short creases from the inner edge near the armpit and from the outer edge near the elbow
  {
    let ax = k.ex - k.sx, ay = k.ey - k.sy; const al = Math.hypot(ax, ay) || 1; ax /= al; ay /= al;
    const nx = -ay * side, ny = ax * side; // towards the body side of the arm
    ctx.beginPath();
    const fold = (t, dir, len) => {
      const r = (lerp(rS, rE, t) + pad) * 0.98, cx = lerp(k.sx, k.ex, t), cy2 = lerp(k.sy, k.ey, t);
      ctx.moveTo(cx + nx * r * dir, cy2 + ny * r * dir);
      ctx.quadraticCurveTo(cx + nx * r * dir * 0.5 + ax * 4, cy2 + ny * r * dir * 0.5 + ay * 4, cx + nx * r * dir * (1 - len) + ax * 16, cy2 + ny * r * dir * (1 - len) + ay * 16);
    };
    if (upT > 0.5) fold(0.36, 1, 0.8);
    if (upT >= 1) fold(0.84, -1, 0.7);
    ctx.lineWidth = 1.3; ctx.strokeStyle = rgba(tone.line, 0.55); ctx.stroke();
  }
  // elbow: crease on the inside of the joint and a small fold on the outside
  if (k.bend > 0.12) {
    let ax = k.sx - k.ex, ay = k.sy - k.ey, bx2 = k.wx - k.ex, by2 = k.wy - k.ey;
    const al = Math.hypot(ax, ay) || 1, bl = Math.hypot(bx2, by2) || 1;
    ax /= al; ay /= al; bx2 /= bl; by2 /= bl;
    let mx = ax + bx2, my = ay + by2; const ml = Math.hypot(mx, my);
    if (ml > 0.05 && bl > 20) {
      mx /= ml; my /= ml;
      const r = (foT > 0 || upT >= 1 ? rE + pad : rE), kk = smooth(0.12, 0.5, k.bend);
      ctx.beginPath();
      ctx.moveTo(k.ex + mx * r * 1.05, k.ey + my * r * 1.05); ctx.lineTo(k.ex + mx * r * (1.05 - 0.95 * kk), k.ey + my * r * (1.05 - 0.95 * kk));
      ctx.moveTo(k.ex - mx * r * 0.95 + ax * 7, k.ey - my * r * 0.95 + ay * 7); ctx.quadraticCurveTo(k.ex - mx * r * 0.45, k.ey - my * r * 0.45, k.ex - mx * r * 0.95 + bx2 * 7, k.ey - my * r * 0.95 + by2 * 7);
      ctx.lineWidth = 1.8; ctx.strokeStyle = rgba(upT >= 1 ? tone.line : C.skinLine, 0.65 * kk); ctx.stroke();
    }
  }
  if (!sleeve.kimono) drawHand(ctx, Bd, side, k);

  // cuffs / trims: a band across the sleeve end
  const band = (x0, y0, x1, y1, r, t0, t1, fill, line) => {
    const dx = x1 - x0, dy = y1 - y0, d = Math.hypot(dx, dy) || 1;
    const nx = -dy / d, ny = dx / d;
    const ax = lerp(x0, x1, t0), ay = lerp(y0, y1, t0), bxx = lerp(x0, x1, t1), byy = lerp(y0, y1, t1);
    ctx.beginPath();
    ctx.moveTo(ax + nx * r, ay + ny * r); ctx.lineTo(bxx + nx * r, byy + ny * r); ctx.lineTo(bxx - nx * r, byy - ny * r); ctx.lineTo(ax - nx * r, ay - ny * r); ctx.closePath();
    ctx.fillStyle = fill; ctx.fill();
    ctx.lineWidth = LW * 0.85; ctx.strokeStyle = line; ctx.stroke();
  };
  const foreLen = Math.hypot(k.wx - k.ex, k.wy - k.ey);
  if (sleeve.trim) {
    band(k.sx, k.sy, k.ex, k.ey, rUpEnd + 0.5, upT - 0.1, upT + 0.02, C[sleeve.trim].base, tone.line);
  }
  if (foreLen > 12) {
    if (sleeve.cuff) {
      band(k.ex, k.ey, k.wx, k.wy, rFoEnd + 1.2, foT - 0.16, foT + 0.02, C[sleeve.cuff].shade, tone.line);
    }
    if (sleeve.cuffShirt) {
      band(k.ex, k.ey, k.wx, k.wy, rFoEnd - 0.5, 0.97, 1.06, C.s.light, C.s.line);
      band(k.ex, k.ey, k.wx, k.wy, rFoEnd + 0.8, 0.86, 0.98, tone.light, tone.line);
    }
    if (sleeve.kimono) {
      // sleeve opening lining
      band(k.ex, k.ey, k.wx, k.wy, rFoEnd - 2, foT - 0.02, foT + 0.05, C.s.base, tone.line);
    }
  }
  if (sleeve.kimono) drawHand(ctx, Bd, side, k);
}

function drawHand(ctx, Bd, side, k) {
  const { C } = Bd;
  const dx = k.dx, dy = k.dy;
  // perpendicular pointing towards the thumb side
  let nx = -dy, ny = dx;
  const pref = nx * -side + ny * -0.6;
  const sgn = pref >= 0 ? 1 : -1;
  const thumbAmt = clamp(Math.abs(pref) * 1.6, 0, 1);
  nx *= sgn; ny *= sgn;
  const spread = Math.max(smooth(0.3, 0.7, k.raise), smooth(0.5, 0.85, k.bend) * (1 - k.f) * 0.8) * (1 - 0.8 * k.f * k.bend);
  const curl = Math.max(smooth(0.45, 0.95, k.f * k.bend + (1 - spread) * 0.25), 0.32 * (1 - spread));
  const HK = 1.66;
  ctx.save();
  ctx.translate(k.wx, k.wy); ctx.scale(HK, HK); ctx.translate(-k.wx, -k.wy);
  const pcx = k.wx + dx * 9, pcy = k.wy + dy * 9;
  ctx.beginPath();
  // palm
  ctx.moveTo(pcx + 12, pcy);
  ctx.ellipse(pcx, pcy, 11, 13.5, Math.atan2(dy, dx) + Math.PI / 2, 0, TAU);
  // fingers
  const fl = [17, 20.5, 19, 14.5];
  for (let i = 0; i < 4; i++) {
    const t = (i - 1.5) / 1.5; // -1..1 from thumb side to pinky side
    const a = -t * (0.08 + 0.42 * spread);
    const ca = Math.cos(a * sgn), sa = Math.sin(a * sgn);
    const fx = dx * ca - dy * sa, fy = dx * sa + dy * ca;
    const bxx = pcx + dx * 8 - nx * t * 7.6, byy = pcy + dy * 8 - ny * t * 7.6;
    const len = fl[i] * (1 - 0.6 * curl);
    capsule(ctx, bxx, byy, 3.7, bxx + fx * len, byy + fy * len, 3);
  }
  // thumb
  if (thumbAmt > 0.05) {
    const a = (0.75 + 0.35 * spread) * sgn;
    const ca = Math.cos(-a), sa = Math.sin(-a);
    const tx = dx * ca - dy * sa, ty = dx * sa + dy * ca;
    const bxx = pcx + nx * 8.5 - dx * 2, byy = pcy + ny * 8.5 - dy * 2;
    const len = 12.5 * thumbAmt * (1 - 0.4 * curl);
    capsule(ctx, bxx, byy, 4.6, bxx + tx * len, byy + ty * len, 3.9);
  }
  ctx.lineWidth = (LW * 2) / HK; ctx.strokeStyle = C.skinLine; ctx.stroke();
  ctx.fillStyle = C.skin; ctx.fill();
  // palm crease when the hand is open
  if (spread > 0.4) {
    ctx.beginPath(); ctx.moveTo(pcx + nx * 6 + dx * 4, pcy + ny * 6 + dy * 4); ctx.quadraticCurveTo(pcx + dx * 1, pcy + dy * 1, pcx - nx * 7 + dx * 5, pcy - ny * 7 + dy * 5);
    ctx.lineWidth = 1.1; ctx.strokeStyle = rgba(C.skinLine, 0.4 * spread); ctx.stroke();
  }
  // finger separation lines when the fingers are together
  if (spread < 0.6) {
    ctx.beginPath();
    for (let i = 0; i < 3; i++) {
      const t = (i - 1) / 1.5;
      const bxx = pcx + dx * 12 - nx * t * 7.6, byy = pcy + dy * 12 - ny * t * 7.6;
      const len = 11 * (1 - 0.6 * curl);
      ctx.moveTo(bxx, byy); ctx.lineTo(bxx + dx * len, byy + dy * len);
    }
    ctx.lineWidth = 1.3; ctx.strokeStyle = rgba(C.skinLine, 0.6 * (1 - spread / 0.6)); ctx.stroke();
  }
  ctx.restore();
}
