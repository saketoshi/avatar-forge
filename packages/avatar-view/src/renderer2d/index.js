// 2D renderer: an original anime-style bust drawn procedurally on a canvas from `appearance`,
// animated only from the `pose` passed to render(). No assets, no libraries, no own rAF loop.
// The only motion added here is secondary physics (hair / ribbon / drawstring lag), as allowed by CONTRACT.md.
import { buildPalette } from './color.js';
import { clamp, matMul, matT, matR, matS, matApply } from './geom.js';
import { paintBackground } from './background.js';
import { createHead, drawBackHair, drawHead, setHeadProjection } from './head.js';
import { createBody, drawBodyBack, drawTorsoBase, drawTorsoDetail, drawNeck, solveArm, drawArm, setBodyProjection } from './body.js';

const EXPRESSIONS = ['happy', 'angry', 'sad', 'surprised', 'relaxed'];
const VISEMES = ['aa', 'ih', 'ou', 'ee', 'oh'];

// Design-space box that must always be visible (head centre = origin).
// Default framing is a bust-up: head + shoulders + upper chest. When an arm is raised the view eases out
// just enough to keep the hand in frame (camera only; no pose values are changed).
const CLOSE_HALF_W = 178, CLOSE_TOP = -184, CLOSE_BOTTOM = 286, HAND_PAD_X = 62, HAND_PAD_Y = 80;
const NECK_PIVOT = 86, BODY_PIVOT = 440;
// the head is drawn a little smaller than its design size and lifted, for a more natural bust proportion (longer neck)
const HEAD_SCALE = 0.9, HEAD_LIFT = 13;

const num = (v, d = 0) => (typeof v === 'number' && v === v ? v : d);
const c01 = (v) => clamp(num(v), 0, 1);

/** Copies an incoming pose into a clean internal one (missing / NaN fields become neutral, ranges clamped). */
function readPose(src, out) {
  const p = src || {};
  const e = p.expr || {}, m = p.mouth || {}, h = p.head || {}, b = p.body || {};
  for (const k of EXPRESSIONS) out.expr[k] = c01(e[k]);
  for (const k of VISEMES) out.mouth[k] = c01(m[k]);
  out.blinkL = c01(p.blinkL); out.blinkR = c01(p.blinkR);
  out.gazeX = clamp(num(p.gazeX), -1, 1); out.gazeY = clamp(num(p.gazeY), -1, 1);
  out.head.yaw = clamp(num(h.yaw), -0.7, 0.7); out.head.pitch = clamp(num(h.pitch), -0.6, 0.6); out.head.roll = clamp(num(h.roll), -0.6, 0.6);
  out.body.yaw = clamp(num(b.yaw), -0.6, 0.6); out.body.lean = clamp(num(b.lean), -0.5, 0.5); out.body.roll = clamp(num(b.roll), -0.4, 0.4);
  out.body.bounce = clamp(num(b.bounce), -1, 1);
  out.breath = c01(p.breath);
  for (const k of ['armL', 'armR']) {
    const a = p[k] || {};
    out[k].raise = c01(a.raise); out[k].front = c01(a.front); out[k].bend = clamp(num(a.bend, 0.06), 0, 1); out[k].swing = clamp(num(a.swing), -1, 1);
  }
  out.blush = c01(p.blush); out.sweat = c01(p.sweat); out.sparkle = c01(p.sparkle);
  return out;
}

function blankPose() {
  return {
    expr: { happy: 0, angry: 0, sad: 0, surprised: 0, relaxed: 0 }, mouth: { aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 },
    blinkL: 0, blinkR: 0, gazeX: 0, gazeY: 0, head: { yaw: 0, pitch: 0, roll: 0 }, body: { yaw: 0, lean: 0, roll: 0, bounce: 0 },
    breath: 0, armL: { raise: 0, front: 0, bend: 0.06, swing: 0 }, armR: { raise: 0, front: 0, bend: 0.06, swing: 0 },
    blush: 0, sweat: 0, sparkle: 0,
  };
}

/** Spring-damper follower used for secondary motion. */
function makeSpring(k, c, limit) {
  return {
    x: 0, y: 0, vx: 0, vy: 0, lag: { x: 0, y: 0 }, ready: false,
    step(tx, ty, dt) {
      if (!this.ready || dt > 0.5) { this.x = tx; this.y = ty; this.vx = this.vy = 0; this.ready = true; }
      let t = Math.min(dt, 0.1);
      while (t > 1e-5) {
        const h = Math.min(t, 1 / 120); t -= h;
        this.vx += (k * (tx - this.x) - c * this.vx) * h; this.vy += (k * (ty - this.y) - c * this.vy) * h;
        this.x += this.vx * h; this.y += this.vy * h;
      }
      this.lag.x = clamp(this.x - tx, -limit, limit); this.lag.y = clamp(this.y - ty, -limit, limit);
    },
  };
}

/**
 * Creates the 2D renderer.
 * @param {HTMLElement} container element the canvas is appended to (its size drives the canvas size)
 * @param {{appearance: object, pixelRatio?: number, transparent?: boolean}} options appearance must be normalized
 * @returns {Promise<{render:(pose:object, dt:number)=>void, resize:()=>void, dispose:()=>void,
 *   capabilities:{kind:'2d', expressions:string[], gestures:boolean}}>}
 */
export async function createRenderer(container, options = {}) {
  const A = options.appearance;
  if (!A) throw new Error('renderer2d: options.appearance is required');
  const transparent = !!options.transparent;
  // Two stacked canvases: a static background (painted only on resize) and the character on top,
  // so a frame never has to repaint or copy the background.
  const root = document.createElement('div');
  root.style.cssText = 'position:relative;width:100%;height:100%;overflow:hidden;';
  const layerCss = 'position:absolute;left:0;top:0;width:100%;height:100%;display:block;';
  const canvas = document.createElement('canvas');
  canvas.style.cssText = layerCss;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', A.name || 'avatar');
  const ctx = canvas.getContext('2d', { alpha: true });
  const C = buildPalette(A);
  const H = createHead(ctx, A, C);
  const Bd = createBody(ctx, A, C);
  const bgCanvas = transparent ? null : document.createElement('canvas');
  if (bgCanvas) { bgCanvas.style.cssText = layerCss; bgCanvas.setAttribute('aria-hidden', 'true'); root.appendChild(bgCanvas); }
  root.appendChild(canvas);
  container.appendChild(root);

  const pose = blankPose();
  const hairSpring = makeSpring(52, 6.2, 26), lightSpring = makeSpring(120, 7.5, 30);
  const sturdy = A.build === 'sturdy', slim = A.build === 'slim', masc = A.presentation === 'masculine';
  // body width factor, head scale factor and neck width factor per build / presentation (all 1 for the default look)
  const BW = (sturdy ? 1.17 : slim ? 0.94 : 1) * (masc ? 1.05 : 1);
  const HK = sturdy ? 0.93 : slim ? 1.02 : 1;
  const NK = (sturdy ? 1.3 : slim ? 0.94 : 1) * (masc ? 1.14 : 1);
  const S = { pose, lagHair: hairSpring.lag, lagLight: lightSpring.lag, headRoll: 0 };
  let W = 0, Hh = 0, dpr = 1, base = [1, 0, 0, 1, 0, 0];
  let disposed = false, drawn = false;
  // camera box in design units: extents to screen-left / screen-right of the head centre, and the top edge
  const cam = { l: CLOSE_HALF_W, r: CLOSE_HALF_W, top: CLOSE_TOP, ready: false };
  const probe = { raise: 0, front: 0, bend: 0, swing: 0 };

  function setBase() {
    const s = Math.min(W / (cam.l + cam.r), Hh / (CLOSE_BOTTOM - cam.top));
    const spare = Hh / s - (CLOSE_BOTTOM - cam.top);
    base = [s, 0, 0, s, W / 2 - ((cam.r - cam.l) / 2) * s, (-cam.top + spare * 0.3) * s];
  }

  /** Eases the camera box towards what the current arm pose needs (zooms out / shifts a little for raised hands). */
  function updateCamera(dt) {
    let l = CLOSE_HALF_W, r = CLOSE_HALF_W, top = CLOSE_TOP;
    for (const side of [-1, 1]) {
      const a = side > 0 ? pose.armL : pose.armR;
      const act = clamp((Math.max(a.raise, a.front) - 0.06) / 0.14, 0, 1);
      if (act <= 0) continue;
      // outward swing extreme, so the view does not pump while waving
      probe.raise = a.raise; probe.front = a.front; probe.bend = a.bend; probe.swing = side;
      const k = solveArm(side, probe);
      const kx = Math.max(k.wx * BW * side + HAND_PAD_X, k.ex * BW * side + 30), ky = Math.min(k.wy - HAND_PAD_Y, k.ey - 30) - Math.abs(pose.body.bounce) * 11;
      const need = CLOSE_HALF_W + Math.max(0, kx - CLOSE_HALF_W) * act;
      if (side > 0) r = need; else l = need;
      top = Math.min(top, CLOSE_TOP + Math.min(0, ky - CLOSE_TOP) * act);
    }
    // a one-sided gesture may crop a little of the opposite shoulder instead of zooming out further
    if (r > CLOSE_HALF_W && l === CLOSE_HALF_W) l -= Math.min(26, (r - CLOSE_HALF_W) * 0.4);
    else if (l > CLOSE_HALF_W && r === CLOSE_HALF_W) r -= Math.min(26, (l - CLOSE_HALF_W) * 0.4);
    // never shrink the character much: on narrow screens a raised hand may leave the frame instead
    l = Math.min(l, CLOSE_HALF_W * 1.28); r = Math.min(r, CLOSE_HALF_W * 1.28); top = Math.max(top, CLOSE_TOP - 70);
    const f = cam.ready && dt > 0 ? 1 - Math.exp(-Math.min(dt, 0.1) / 0.16) : 1;
    cam.l += (l - cam.l) * f; cam.r += (r - cam.r) * f; cam.top += (top - cam.top) * f; cam.ready = true;
    setBase();
  }

  function resize() {
    if (disposed) return;
    const cw = container.clientWidth || 320, ch = container.clientHeight || 400;
    let r = num(options.pixelRatio, 0) || Math.min((typeof devicePixelRatio === 'number' && devicePixelRatio) || 1, 3);
    // keep the backing store within a sane budget for phones
    const maxPx = 3.2e6;
    if (cw * ch * r * r > maxPx) r = Math.sqrt(maxPx / (cw * ch));
    dpr = r; W = Math.max(1, Math.round(cw * r)); Hh = Math.max(1, Math.round(ch * r));
    canvas.width = W; canvas.height = Hh;
    // the background is painted once for the resting (bust-up) frame
    const keep = [cam.l, cam.r, cam.top];
    cam.l = cam.r = CLOSE_HALF_W; cam.top = CLOSE_TOP; setBase();
    const s = base[0], ox = base[4], oy = base[5];
    cam.l = keep[0]; cam.r = keep[1]; cam.top = keep[2]; setBase();
    if (bgCanvas) {
      bgCanvas.width = W; bgCanvas.height = Hh;
      paintBackground(bgCanvas, A.background, W, Hh, { cx: ox, cy: oy, s });
    }
    if (drawn) draw();
  }

  const use = (m) => { const t = matMul(base, m); ctx.setTransform(t[0], t[1], t[2], t[3], t[4], t[5]); };

  function draw() {
    const p = pose;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, Hh);

    // ---- rig
    const lean = p.body.lean;
    const Bm = matMul(matMul(matMul(matT(0, -p.body.bounce * 11 + BODY_PIVOT), matR(p.body.roll)), matS(BW, 1 - 0.13 * lean)), matT(0, -BODY_PIVOT));
    const yaw = clamp(p.head.yaw + p.body.yaw * 0.6, -0.62, 0.62);
    const pitch = clamp(p.head.pitch + lean * 0.35, -0.55, 0.55);
    const roll = p.head.roll + p.body.roll;
    setHeadProjection(yaw, pitch);
    setBodyProjection(p.body.yaw, p.breath);
    const sy = Math.sin(yaw), sbY = Math.sin(p.body.yaw);
    const hp = matApply(Bm, sbY * 10 / BW, NECK_PIVOT - HEAD_LIFT - p.breath * 1.6);
    const hs = (1 + 0.12 * lean) * HEAD_SCALE * HK;
    const Hm = matMul(matMul(matMul(matT(hp[0], hp[1]), matR(roll)), matS(hs, hs)), matT(0, -NECK_PIVOT));
    S.headRoll = roll;

    // ---- layers
    use(Hm); drawBackHair(ctx, H, S);
    use(Bm); drawBodyBack(ctx, Bd);
    drawTorsoBase(ctx, Bd, S);
    use([1, 0, 0, 1, 0, 0]);
    const nw = NK / BW;
    const nb0 = matApply(Bm, -27 * nw + sbY * 12 / BW, 138), nb1 = matApply(Bm, 27 * nw + sbY * 12 / BW, 138);
    const nh0 = matApply(Hm, -23 * NK - sy * 5, 82), nh1 = matApply(Hm, 23 * NK - sy * 5, 82);
    const chin = matApply(Hm, sy * 40, 100);
    drawNeck(ctx, Bd, [nb0[0], nb0[1], nb1[0], nb1[1]], [nh0[0], nh0[1], nh1[0], nh1[1]], chin);
    use(Bm); drawTorsoDetail(ctx, Bd, S);
    const aR = solveArm(-1, p.armR), aL = solveArm(1, p.armL);
    if (!aR.front) drawArm(ctx, Bd, -1, aR);
    if (!aL.front) drawArm(ctx, Bd, 1, aL);
    use(Hm); drawHead(ctx, H, S);
    use(Bm);
    if (aR.front) drawArm(ctx, Bd, -1, aR);
    if (aL.front) drawArm(ctx, Bd, 1, aL);
    drawn = true;
  }

  function render(poseIn, dt) {
    if (disposed) return;
    readPose(poseIn, pose);
    if (!W) resize();
    // secondary physics: followers chase the head; their lag bends hair tips, ribbons and strings
    const d = num(dt, 0);
    const tx = Math.sin(pose.head.yaw + pose.body.yaw * 0.6) * 55 + (pose.head.roll + pose.body.roll) * 90 + Math.sin(pose.body.yaw) * 20;
    const ty = -pose.body.bounce * 11 + pose.head.pitch * 30 + pose.body.lean * 40;
    if (d > 0 || !hairSpring.ready) { hairSpring.step(tx, ty, d); lightSpring.step(tx, ty, d); }
    updateCamera(d);
    draw();
  }

  function dispose() {
    disposed = true;
    root.remove();
  }

  resize();
  return { render, resize, dispose, capabilities: { kind: '2d', expressions: EXPRESSIONS.slice(), gestures: true } };
}
