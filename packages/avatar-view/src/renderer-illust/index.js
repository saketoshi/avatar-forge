// Illustration renderer: animates a generated still portrait plus expression-variant patches of the
// same drawing (an "illust pack" built by tools/build_illust_pack.py). Same contract as renderer2d:
// render(pose, dt) draws one frame, no own rAF loop, no fetch (the pack carries data: URIs).
//
// Two stages per frame:
//  1. compose  - base + expression / blink / mouth patches on an offscreen canvas at native size
//                (only when the face inputs changed by more than ~1/255)
//  2. deform   - body (rigid), neck band (thin horizontal strips blending body->head), head (rigid)
import { paintBackground } from './background.js';
import { drawSymbols } from './symbols.js';

const EXPRESSIONS = ['happy', 'angry', 'sad', 'surprised', 'relaxed'];
const VISEMES = ['aa', 'ih', 'ou', 'ee', 'oh'];
const STRIP = 3;          // source px per strip in the neck band
const OVERSCAN = 0.045;   // fraction of the illustration height kept below the view bottom

const num = (v, d = 0) => (typeof v === 'number' && v === v ? v : d);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const c01 = (v) => clamp(num(v), 0, 1);
/** Cross-fades between two drawings look ghosted around 0.5, so weights are pushed towards 0 / 1. */
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** Cross-fades between two drawings look ghosted around 0.5, so weights are pushed towards 0 / 1. */
// Two drawings never look right half-blended (double outlines), so switch within a narrow window like cel animation.
const snap = (x) => smooth(0.49, 0.51, x);

/** @param {string} src data: URI @returns {Promise<HTMLImageElement>} */
function loadImage(src) {
  return new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error('renderer-illust: could not decode a pack image'));
    im.src = src;
  });
}

/** Loads one layer {x,y,w,h,src} -> {x,y,w,h,img}; returns null for a missing layer. */
async function loadLayer(l) {
  if (!l || !l.src) return null;
  return { x: l.x, y: l.y, w: l.w, h: l.h, img: await loadImage(l.src) };
}

/**
 * Creates the illustration renderer.
 * @param {HTMLElement} container element the canvases are appended to (its size drives the canvas size)
 * @param {{appearance?: object, pack: object, pixelRatio?: number, transparent?: boolean}} options
 *   pack = default export of demo/packs/<name>.js; appearance only supplies `background` and `name`.
 * @returns {Promise<{render:(pose:object, dt:number)=>void, resize:()=>void, dispose:()=>void,
 *   capabilities:{kind:'illust', expressions:string[], visemes:string[], gestures:false}}>}
 */
export async function createRenderer(container, options = {}) {
  const pack = options.pack;
  if (!pack || !pack.base) throw new Error('renderer-illust: options.pack is required');
  const photoreal = !!(pack.meta && pack.meta.style === 'photoreal');
  const A = options.appearance || {};
  const transparent = !!options.transparent;
  const PW = pack.width, PH = pack.height, LM = pack.landmarks, L = pack.layers || {};

  // ---- assets
  const baseImg = await loadImage(pack.base);
  const eyesClosed = await loadLayer(L.eyes_closed);
  const eyesHalf = await loadLayer(L.eyes_half);
  const mouthClosed = await loadLayer(L.mouth_closed);
  const vis = {};
  for (const v of VISEMES) vis[v] = await loadLayer(L['mouth_' + v]);
  const hasVisemes = VISEMES.some((v) => vis[v]);
  const expr = {};
  for (const e of EXPRESSIONS) {
    const g = L['expr_' + e];
    expr[e] = g ? { eyes: await loadLayer(g.brows_eyes), mouth: await loadLayer(g.mouth) } : null;
  }
  // optional rig: body drawn without head and arms, plus arm pieces that turn at the shoulder and the elbow
  const RIG = pack.rig || null;
  const rigBody = RIG ? await loadImage(RIG.body) : null;
  const rigHeadMask = RIG ? await loadImage(RIG.headMask) : null;
  const rigArms = [];
  if (RIG) for (const k of ['armScrL', 'armScrR']) { const r = RIG[k]; if (r) rigArms.push({ ...r, key: k, side: k === 'armScrL' ? 1 : -1, img: await loadImage(r.src), palmImg: r.palm ? await loadImage(r.palm.src) : null }); }
  // optional pictures of the head turned to either side; shown when the head turns far enough
  const rigTurn = {};
  if (RIG && RIG.headTurn) for (const sd of ['scrL', 'scrR']) { const t = RIG.headTurn[sd]; if (!t || !t.base) continue; rigTurn[sd] = {}; for (const role of ['base', 'closed', 'aa', 'body']) if (t[role]) rigTurn[sd][role] = { x: t[role].x, y: t[role].y, img: await loadImage(t[role].src) }; }
  let turnMix = 0, turnSide = null;
  const available = EXPRESSIONS.filter((e) => expr[e] || (e === 'happy' && eyesClosed) || (e === 'relaxed' && eyesHalf));

  // ---- DOM (same layout as renderer2d: wrapper, static background canvas, character canvas)
  const root = document.createElement('div');
  root.style.cssText = 'position:relative;width:100%;height:100%;overflow:hidden;';
  const layerCss = 'position:absolute;left:0;top:0;width:100%;height:100%;display:block;';
  const bgCanvas = transparent ? null : document.createElement('canvas');
  if (bgCanvas) { bgCanvas.style.cssText = layerCss; bgCanvas.setAttribute('aria-hidden', 'true'); root.appendChild(bgCanvas); }
  const canvas = document.createElement('canvas');
  canvas.style.cssText = layerCss;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', A.name || pack.name || 'avatar');
  const ctx = canvas.getContext('2d', { alpha: true });
  root.appendChild(canvas);
  container.appendChild(root);

  // offscreen composition of the current face at native resolution
  const comp = document.createElement('canvas');
  comp.width = PW; comp.height = PH;
  const cc = comp.getContext('2d', { alpha: true });
  // what is shown: follows `comp` with a short temporal cross-fade, so drawings never pop from one to the next
  const shown = document.createElement('canvas');
  shown.width = PW; shown.height = PH;
  const sc = shown.getContext('2d', { alpha: true });
  let fadeLeft = 0, shownReady = false;
  const headC = RIG ? document.createElement('canvas') : null;
  if (headC) { headC.width = PW; headC.height = PH; }
  const hc2 = headC ? headC.getContext('2d', { alpha: true }) : null;
  const turnC = RIG && RIG.headTurn ? document.createElement('canvas') : null;
  if (turnC) { turnC.width = PW; turnC.height = PH; }
  const tc2 = turnC ? turnC.getContext('2d', { alpha: true }) : null;
  let lastDt = 0;

  // ---- geometry (illustration px)
  const cx = (LM.eyeL.x + LM.eyeR.x) / 2;
  const eyesY = (LM.eyeL.y + LM.eyeR.y) / 2;
  const faceD = LM.mouth.y - eyesY;
  const headRect = LM.headRect || { x: 0, y: 0, w: PW, h: LM.chinY };
  const bandTop = Math.round(LM.chinY + faceD * 0.08);      // above: pure head
  const bandBot = Math.round(LM.shoulderY - faceD * 0.25);   // below: pure body
  const pivotX = cx, pivotY = LM.neckY;
  const splitX = num(LM.eyeSplitX, cx);

  const DEPTH = !!(pack.depth || (pack.meta && pack.meta.depth) || pack.rig);
  // ---- state
  const P = {
    expr: { happy: 0, angry: 0, sad: 0, surprised: 0, relaxed: 0 }, mouth: { aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 },
    blinkL: 0, blinkR: 0, head: { yaw: 0, pitch: 0, roll: 0 }, body: { yaw: 0, lean: 0, roll: 0, bounce: 0 },
    breath: 0, blush: 0, sweat: 0, sparkle: 0, time: 0,
    armL: { raise: 0, front: 0, bend: 0, swing: 0 }, armR: { raise: 0, front: 0, bend: 0, swing: 0 },
  };
  const key = new Float32Array(16), lastKey = new Float32Array(16).fill(-1);
  const Mb = new Float64Array(6), Mh = new Float64Array(6);
  let W = 0, H = 0, view = 1, ox = 0, oy = 0, disposed = false, drawn = false, composed = false;

  function readPose(src) {
    const p = src || {}, e = p.expr || {}, m = p.mouth || {}, h = p.head || {}, b = p.body || {};
    for (const k of EXPRESSIONS) P.expr[k] = c01(e[k]);
    for (const k of VISEMES) P.mouth[k] = c01(m[k]);
    P.blinkL = c01(p.blinkL); P.blinkR = c01(p.blinkR);
    // A flat illustration shows small angles less than a rigged figure, so the motion is amplified (and limited).
    P.head.yaw = clamp(num(h.yaw) * (DEPTH ? 2.4 : 1.9), DEPTH ? -0.62 : -0.45, DEPTH ? 0.62 : 0.45); P.head.pitch = clamp(num(h.pitch) * 1.6, -0.4, 0.4); P.head.roll = clamp(num(h.roll) * 2.1, -0.24, 0.24);
    P.body.yaw = clamp(num(b.yaw) * 2.2, -0.4, 0.4); P.body.lean = clamp(num(b.lean) * 1.5, -0.4, 0.5); P.body.roll = clamp(num(b.roll) * 2.4, -0.2, 0.2);
    P.body.bounce = clamp(num(b.bounce), -1, 1);
    if (photoreal) { // hair and shoulders are one picture: a wide tilt drags them apart, which shows on a photo
      P.head.yaw *= 0.5; P.head.pitch *= 0.5; P.head.roll *= 0.4; P.body.yaw *= 0.5; P.body.roll *= 0.4;
    }
    P.breath = c01(p.breath); P.blush = c01(p.blush); P.sweat = c01(p.sweat); P.sparkle = c01(p.sparkle);
    P.time = num(p.time);
    for (const k of ['armL', 'armR']) { const q = p[k] || {}; P[k].raise = c01(q.raise); P[k].front = c01(q.front); P[k].bend = c01(q.bend); P[k].swing = clamp(num(q.swing), -1, 1); }
  }

  const put = (l, a) => { if (l && a > 0.004) { cc.globalAlpha = a > 1 ? 1 : a; cc.drawImage(l.img, l.x, l.y); } };
  /** Draws the screen-left (side 0) or screen-right (side 1) half of an eye layer. */
  function putEye(l, a, side) {
    if (!l || a <= 0.004) return;
    const cut = clamp(Math.round(splitX - l.x), 0, l.w);
    cc.globalAlpha = a > 1 ? 1 : a;
    if (side === 0) { if (cut > 0) cc.drawImage(l.img, 0, 0, cut, l.h, l.x, l.y, cut, l.h); }
    else if (cut < l.w) cc.drawImage(l.img, cut, 0, l.w - cut, l.h, l.x + cut, l.y, l.w - cut, l.h);
  }

  const mv = { aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 };
  const FALLBACK = [['aa', ['ee', 'oh', 'ih']], ['ih', ['ee', 'aa']], ['ee', ['ih', 'aa', 'oh']], ['oh', ['ou', 'aa']], ['ou', ['oh', 'ih']]];
  const baseMouth = null;
  /** Stage 1: base + patches. Returns immediately when nothing changed visibly. */
  function compose() {
    const e = P.expr, m = P.mouth;
    let open = 0;
    for (const v of VISEMES) if (m[v] > open) open = m[v];
    // happy at high weight closes the eyes into a smile (unless a dedicated happy patch exists)
    const smileEyes = expr.happy && expr.happy.eyes ? 0 : smooth(0.55, 0.9, e.happy);
    const relaxed = eyesHalf ? e.relaxed * 0.6 : e.relaxed * 0.25;
    // eyelid closure per eye. L/R are the character's own sides: the character's right eye is on screen left.
    const closeScrL = Math.max(P.blinkR, smileEyes, relaxed * (eyesHalf ? 1 : 0));
    const closeScrR = Math.max(P.blinkL, smileEyes, relaxed * (eyesHalf ? 1 : 0));
    let i = 0;
    key[i++] = e.happy; key[i++] = e.angry; key[i++] = e.sad; key[i++] = e.surprised; key[i++] = relaxed;
    key[i++] = closeScrL; key[i++] = closeScrR;
    for (const v of VISEMES) key[i++] = m[v];
    let same = composed;
    for (let k = 0; k < i && same; k++) if (Math.abs(key[k] - lastKey[k]) > 0.0035) same = false;
    if (same) return;
    lastKey.set(key); composed = true; fadeLeft = 0.22;

    cc.globalAlpha = 1;
    cc.clearRect(0, 0, PW, PH);
    cc.drawImage(baseImg, 0, 0);
    // expressions: brows + eyes
    for (const k of EXPRESSIONS) if (expr[k]) put(expr[k].eyes, snap(e[k]));
    // eyelids
    for (let side = 0; side < 2; side++) {
      const c = side === 0 ? closeScrL : closeScrR;
      if (eyesHalf) { putEye(eyesHalf, c * 2, side); putEye(eyesClosed || eyesHalf, c * 2 - 1, side); }
      else putEye(eyesClosed, snap(c), side);
    }
    // mouth: the base mouth is OPEN, so rest = the closed patch; speaking cross-fades closed -> shape
    if (hasVisemes && open > 0.004) {
      // Pictures cannot be half-open, so a weakly opened "a" or "o" is shown with the next smaller drawing.
      for (const v of VISEMES) mv[v] = m[v];
      // a shape without a drawing lends its weight to the nearest drawing that exists
      for (const [from, list] of FALLBACK) if (!vis[from] && mv[from] > 0) { const to = list.find((x) => vis[x]); if (to) { mv[to] = Math.max(mv[to], mv[from] * 0.9); } mv[from] = 0; }
      if (vis.ee && mv.aa > 0) { const keep = smooth(0.4, 0.62, mv.aa); mv.ee += mv.aa * (1 - keep); mv.aa *= keep; }
      if (vis.ou && mv.oh > 0) { const keep = smooth(0.35, 0.55, mv.oh); mv.ou += mv.oh * (1 - keep); mv.oh *= keep; }
      // pick the dominant drawing instead of ghosting several
      let best = null, bw = 0;
      for (const v of VISEMES) if (mv[v] > bw && (vis[v] || v === baseMouth)) { bw = mv[v]; best = v; }
      let acc = 0;
      for (const v of VISEMES) {
        if (v !== best) continue;
        acc += m[v] + 1;
        if (vis[v]) put(vis[v], 1);
        else if (acc > m[v]) { cc.globalAlpha = m[v] / acc; const r = mouthClosed || vis[VISEMES.find((x) => vis[x])]; cc.drawImage(baseImg, r.x, r.y, r.w, r.h, r.x, r.y, r.w, r.h); }
      }
    }
    const shut = hasVisemes ? 1 - smooth(0.12, 0.3, open) : 1 - smooth(0.24, 0.36, open);
    // expression mouths replace the resting mouth, and fade out while speaking so lip sync stays readable
    put(mouthClosed, shut);
    for (const k of EXPRESSIONS) if (expr[k]) put(expr[k].mouth, snap(e[k]) * (hasVisemes || mouthClosed ? shut : 1));
    cc.globalAlpha = 1;
    // patches are cut from pictures with a white ground: keep them inside the figure's outline
    if (RIG) { cc.globalCompositeOperation = 'destination-in'; cc.drawImage(baseImg, 0, 0); cc.globalCompositeOperation = 'source-over'; }
  }

  // only the face changes between drawings; the fade touches just that box
  const faceBox = (() => { const f = LM.faceRect; const x = Math.max(0, Math.floor(f.x - f.w * 0.25)), y = Math.max(0, Math.floor(f.y - f.h * 0.25)); return { x, y, w: Math.min(PW - x, Math.ceil(f.w * 1.5)), h: Math.min(PH - y, Math.ceil(f.h * 1.5)) }; })();
  let fadeBottom = false;

  function resize() {
    if (disposed) return;
    const cw = container.clientWidth || 320, ch = container.clientHeight || 400;
    let r = num(options.pixelRatio, 0) || Math.min((typeof devicePixelRatio === 'number' && devicePixelRatio) || 1, 3);
    // the source drawing is small (about 0.3 MP), so more canvas pixels only cost time on weak GPUs
    const maxPx = 1.0e6;
    if (cw * ch * r * r > maxPx) r = Math.sqrt(maxPx / (cw * ch));
    W = Math.max(1, Math.round(cw * r)); H = Math.max(1, Math.round(ch * r));
    canvas.width = W; canvas.height = H;
    // bust-up framing: head top a little below the view top, illustration bottom below the view bottom
    const over = PH * OVERSCAN, top = headRect.y - PH * 0.035;
    view = H / (PH - over - top);
    view = Math.min(view, (W * 0.8) / headRect.w);
    ox = W / 2 - cx * view;
    oy = H + over * view - PH * view;
    // On tall views the figure would sit low with a large empty area above: move it up and fade its lower edge instead.
    const gap = oy + headRect.y * view;
    fadeBottom = gap > H * 0.13;
    if (fadeBottom) oy -= (gap - H * 0.13) * 0.75;
    if (bgCanvas) {
      bgCanvas.width = W; bgCanvas.height = H;
      paintBackground(bgCanvas, A.background, W, H, { cx: W / 2, cy: oy + (headRect.y + headRect.h * 0.55) * view, s: view * headRect.w / 300 });
    }
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    if (drawn) draw();
  }

  /** Writes the affine T(tx,ty) * R(rot) * S(sx,sy) * T(-px,-py) into out. */
  function setAffine(out, px, py, rot, sx, sy, tx, ty) {
    const c = Math.cos(rot), s = Math.sin(rot);
    out[0] = c * sx; out[1] = s * sx; out[2] = -s * sy; out[3] = c * sy;
    out[4] = tx - (out[0] * px + out[2] * py); out[5] = ty - (out[1] * px + out[3] * py);
  }
  const useM = (m) => ctx.setTransform(view * m[0], view * m[1], view * m[2], view * m[3], view * m[4] + ox, view * m[5] + oy);

  let lagX = 0, lagY = 0, lagVX = 0, lagVY = 0, lagPX = 0, lagPY = 0, lagInit = false;
  const armPose = (arm) => (arm.side > 0 ? P.armR : P.armL);   // the character's right arm is on screen left
  const armInFront = (arm) => { const q = armPose(arm); return (q.front > 0.45 && q.raise > 0.15) || q.raise > 0.5; };
  /**
   * Draws one arm in body space. The arm picture is one piece: it turns about the shoulder and is bent like a soft tube,
   * in thin slices across its axis whose angle grows gradually around the elbow, so the sleeve outline never breaks.
   */
  function drawArm(arm) {
    const q = armPose(arm);
    // Without "front" the arm lifts sideways and the forearm bends upwards (waving happens at the elbow, away from the face).
    // With "front" the elbow goes out a little and the forearm folds inwards across the chest towards the chin.
    const f = q.front, rz = Math.max(0, q.raise - 0.06);
    const palm = arm.palmImg && rz > 0.42 && f < 0.3;
    const a1 = arm.side * (rz * 2.6 * (1 - f) + f * (0.38 + rz * 1.0) * Math.min(1, q.bend * 2) + q.swing * 0.1);
    const a2 = arm.side * (q.bend * (1.3 * (1 - f) - 3.1 * f) + q.swing * 0.45 * (1 - f));
    const [sx, sy] = arm.shoulder, [ex, ey] = arm.elbow;
    let dx = ex - sx, dy = ey - sy; const eLen = Math.hypot(dx, dy) || 1; dx /= eLen; dy /= eLen;
    const nx = -dy, ny = dx, R = 400;
    if (!arm.len) {   // furthest point of the arm picture along the axis
      let m = eLen;
      for (const [cx2, cy2] of [[arm.x, arm.y], [arm.x + arm.img.width, arm.y], [arm.x, arm.y + arm.img.height], [arm.x + arm.img.width, arm.y + arm.img.height]]) m = Math.max(m, (cx2 - sx) * dx + (cy2 - sy) * dy);
      arm.len = m; arm.back = -Math.min(0, ...[[arm.x, arm.y], [arm.x + arm.img.width, arm.y], [arm.x, arm.y + arm.img.height], [arm.x + arm.img.width, arm.y + arm.img.height]].map(([cx2, cy2]) => (cx2 - sx) * dx + (cy2 - sy) * dy));
    }
    const slab = (s0, s1) => {
      ctx.beginPath();
      ctx.moveTo(sx + dx * s0 + nx * R, sy + dy * s0 + ny * R); ctx.lineTo(sx + dx * s0 - nx * R, sy + dy * s0 - ny * R);
      ctx.lineTo(sx + dx * s1 - nx * R, sy + dy * s1 - ny * R); ctx.lineTo(sx + dx * s1 + nx * R, sy + dy * s1 + ny * R);
      ctx.closePath(); ctx.clip();
    };
    ctx.save();
    useM(Mb); ctx.translate(sx, sy); ctx.rotate(a1); ctx.translate(-sx, -sy);
    const spread = eLen * 0.42, e0 = eLen - spread, e1 = eLen + spread, far = arm.len + (palm ? Math.max(arm.palmImg.width, arm.palmImg.height) : 2);
    const w = (x) => smooth(e0, e1, x);
    // Only the elbow is cut into slices. Slices overlap, and an outline drawn twice looks dotted, so straight parts stay whole.
    const cuts = [-arm.back - 2];
    if (Math.abs(a2) > 0.01) { for (let x = e0; x < Math.min(e1, far); x += 2) cuts.push(x); cuts.push(Math.min(e1, far)); }
    if (cuts[cuts.length - 1] < far) cuts.push(far);
    for (let i = 0; i + 1 < cuts.length; i++) {
      const s0 = cuts[i], s1 = cuts[i + 1], d = a2 * (w(s1) - w(s0));
      if (d !== 0) { const px = sx + dx * s0, py = sy + dy * s0; ctx.translate(px, py); ctx.rotate(d); ctx.translate(-px, -py); }
      ctx.save(); slab(s0 - (Math.abs(d) * arm.r + 0.5), s1 + 0.5); if (palm) ctx.drawImage(arm.palmImg, arm.palm.x, arm.palm.y); else ctx.drawImage(arm.img, arm.x, arm.y); ctx.restore();
    }
    ctx.restore();
  }

  /** Stage 2: deform and draw. */
  function draw() {
    const p = P, b = p.body, h = p.head;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);

    // body: about the bottom centre
    const bRoll = b.roll * 0.45, bs = 1 + b.lean * 0.07;
    let bty = PH - b.bounce * 0.02 * PH + b.lean * 0.035 * PH;
    const btx = PW / 2 + Math.sin(b.yaw) * 0.045 * PW;
    setAffine(Mb, PW / 2, PH, bRoll, bs * (1 - 0.05 * (1 - Math.cos(b.yaw))), bs * (1 + p.breath * 0.008), btx, bty);
    // never let the cut-off bottom edge of the illustration rise into view
    const limit = PH * (1 - OVERSCAN) + 3;
    const yl = Mb[1] * 0 + Mb[3] * PH + Mb[5], yr = Mb[1] * PW + Mb[3] * PH + Mb[5];
    const low = Math.min(yl, yr);
    if (low < limit) Mb[5] += limit - low;

    // head: rigid about the neck pivot, which rides on the body
    const npx = Mb[0] * pivotX + Mb[2] * pivotY + Mb[4], npy = Mb[1] * pivotX + Mb[3] * pivotY + Mb[5];
    const yaw = clamp(h.yaw + b.yaw * 0.5, -0.7, 0.7), pitch = clamp(h.pitch + b.lean * 0.3, -0.6, 0.6);
    const hs = bs * (1 + b.lean * 0.03);
    setAffine(Mh, pivotX, pivotY, h.roll + bRoll, hs * (1 - (DEPTH ? 0.08 : 0.22) * (1 - Math.cos(yaw))), hs * (1 - 0.1 * (1 - Math.cos(pitch * 1.5))),
      npx + Math.sin(yaw) * faceD * (DEPTH ? 0.3 : 0.52), npy + Math.sin(pitch) * faceD * 0.3 - p.breath * faceD * 0.012);

    const srcMain = RIG ? headC : shown;
    // turned head pictures take over when the head turns far (decided before the body is drawn: a side may bring its own body picture)
    const want = yaw > 0.36 && rigTurn.scrR ? 'scrR' : yaw < -0.36 && rigTurn.scrL ? 'scrL' : (turnSide && Math.abs(yaw) > 0.27 ? turnSide : null);
    if (want) turnSide = want;
    turnMix = clamp(turnMix + (want ? 1 : -1) * (lastDt / 0.09), 0, 1);
    if (RIG) {
      hc2.globalCompositeOperation = 'copy'; hc2.drawImage(shown, 0, 0);
      hc2.globalCompositeOperation = 'destination-in'; hc2.drawImage(rigHeadMask, 0, 0); hc2.globalCompositeOperation = 'source-over';
      useM(Mb);
      const altBody = turnSide && turnMix > 0.5 && rigTurn[turnSide] && rigTurn[turnSide].body;
      if (altBody) ctx.drawImage(altBody.img, altBody.x, altBody.y); else ctx.drawImage(rigBody, 0, 0);
      for (const arm of rigArms) if (!armInFront(arm)) drawArm(arm);
    } else {
      // body block
      useM(Mb);
      ctx.drawImage(shown, 0, bandBot, PW, PH - bandBot, 0, bandBot, PW, PH - bandBot);
      // neck band, bottom-up; each strip overlaps the one below so no seam can open
      const span = bandBot - bandTop;
      for (let y1 = bandBot; y1 > bandTop; y1 -= STRIP) {
        const y0 = Math.max(bandTop, y1 - STRIP);
        const t = 1 - smooth(0, 1, ((y0 + y1) / 2 - bandTop) / span);   // head weight
        const u = 1 - t;
        ctx.setTransform(
          view * (Mb[0] * u + Mh[0] * t), view * (Mb[1] * u + Mh[1] * t), view * (Mb[2] * u + Mh[2] * t), view * (Mb[3] * u + Mh[3] * t),
          view * (Mb[4] * u + Mh[4] * t) + ox, view * (Mb[5] * u + Mh[5] * t) + oy);
        ctx.drawImage(shown, 0, y0, PW, y1 - y0 + 1.5, 0, y0, PW, y1 - y0 + 1.5);
      }
    }
    // head block
    const drawHead = (src, yawW) => {
    if (DEPTH) {
      // Pseudo depth: the head is drawn in narrow columns. Columns near the middle of the head slide further sideways than
      // the ones at its edges (as the front of a ball does when it turns), and the outermost columns (side hair, buns) follow a spring.
      const hc = headRect.x + headRect.w / 2, hw = headRect.w / 2, amp = Math.sin(yawW) * faceD * (RIG ? 0.85 : 0.62);
      const hx = Mh[4], hy = Mh[5];
      if (lagInit && src === srcMain) { lagVX += ((hx - lagPX) * -0.9 - lagX) * 0.16 - lagVX * 0.22; lagVY += ((hy - lagPY) * -0.9 - lagY) * 0.16 - lagVY * 0.22; lagX = clamp(lagX + lagVX, -9, 9); lagY = clamp(lagY + lagVY, -9, 9); }
      if (src === srcMain) { lagPX = hx; lagPY = hy; lagInit = true; }
      const f = (x, k) => { const u = clamp((x - hc) / hw, -1, 1), e = smooth(0.62, 1, Math.abs(u)); return [x + (amp * (1 - u * u) + lagX * e) * k, (lagY * e + Math.sin(pitch) * faceD * 0.1 * (1 - u * u)) * k]; };
      // each column is sheared so that its top and bottom edges continue into its neighbours (no steps on slanted outlines);
      // without a rig the shift fades out over the lowest part of the head block so that it meets the neck and shoulders
      const COL = 6, h1 = RIG ? PH : bandTop + 1.5, FADE = RIG ? 0 : Math.min(56, bandTop * 0.3), yF = RIG ? PH : bandTop - FADE, ROW = 7;
      const col = (x0, x1, y0, y1, k) => {
        const a = f(x0, k), b2 = f(x1, k), w = x1 - x0, sx = (b2[0] - a[0]) / w, shy = (b2[1] - a[1]) / w;
        useM(Mh); ctx.transform(sx, shy, 0, 1, a[0] - x0 * sx, a[1] - x0 * shy);
        ctx.drawImage(src, x0, y0, w + 0.75, y1 - y0, x0, y0, w + 0.75, y1 - y0);
      };
      const xa = RIG ? Math.max(0, headRect.x - 12) : 0, xb = RIG ? Math.min(PW, headRect.x + headRect.w + 12) : PW;
      for (let x0 = xa; x0 < xb; x0 += COL) {
        const x1 = Math.min(xb, x0 + COL);
        col(x0, x1, 0, yF + 1, 1);
        for (let y0 = yF; y0 < h1; y0 += ROW) { const y1 = Math.min(h1, y0 + ROW); col(x0, x1, y0, y1 + 1, 1 - smooth(yF, bandTop, (y0 + y1) / 2)); }
      }
      useM(Mh);
    } else {
      useM(Mh);
      ctx.drawImage(src, 0, 0, PW, bandTop + 1.5, 0, 0, PW, bandTop + 1.5);
    }
    };
    // turned head pictures take over when the head turns far; a short fade hides the switch
    if (turnMix < 1) drawHead(srcMain, yaw);
    if (turnMix > 0 && turnSide) {
      const t = rigTurn[turnSide], open = Math.max(P.mouth.aa, P.mouth.ih, P.mouth.ou, P.mouth.ee, P.mouth.oh);
      const pic = Math.max(P.blinkL, P.blinkR) > 0.5 && t.closed ? t.closed : open > 0.3 && t.aa ? t.aa : t.base;
      tc2.clearRect(0, 0, PW, PH); tc2.drawImage(pic.img, pic.x, pic.y);
      ctx.globalAlpha = turnMix; drawHead(turnC, yaw - (turnSide === 'scrR' ? 0.6 : -0.6)); ctx.globalAlpha = 1;
    }
    useM(Mh);
    if (RIG) { for (const arm of rigArms) if (armInFront(arm)) drawArm(arm); useM(Mh); }
    // Manga symbols (blush lines, sweat drop, sparkles) look wrong on a photo: packs with meta.style 'photoreal' skip them.
    if (!photoreal && (p.blush > 0.01 || p.sweat > 0.01 || p.sparkle > 0.01)) drawSymbols(ctx, LM, faceD, p);
    if (fadeBottom) {
      const yb = oy + PH * (1 - OVERSCAN) * view, fh = Math.max(24, H * 0.13);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const gr = ctx.createLinearGradient(0, yb - fh, 0, yb - fh * 0.1);
      gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,1)');
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = gr; ctx.fillRect(0, yb - fh, W, H - (yb - fh));
      ctx.globalCompositeOperation = 'source-over';
    }
    drawn = true;
  }

  function render(poseIn, dt) { // eslint-disable-line no-unused-vars
    if (disposed) return;
    readPose(poseIn); lastDt = dt > 0 ? dt : 0;
    if (!W) resize();
    compose();
    // Line drawings switch at once, as in cel animation: a half-faded outline leaves a grey ring around the mouth.
    if (!shownReady || !(dt > 0) || (RIG && fadeLeft > 0)) { sc.globalAlpha = 1; sc.clearRect(0, 0, PW, PH); sc.drawImage(comp, 0, 0); shownReady = true; fadeLeft = 0; }
    else if (fadeLeft > 0) {
      fadeLeft -= dt;
      if (fadeLeft <= 0) { sc.globalAlpha = 1; sc.clearRect(0, 0, PW, PH); sc.drawImage(comp, 0, 0); }
      else { sc.globalAlpha = 1 - Math.exp(-dt / 0.04); sc.drawImage(comp, faceBox.x, faceBox.y, faceBox.w, faceBox.h, faceBox.x, faceBox.y, faceBox.w, faceBox.h); sc.globalAlpha = 1; }
    }
    draw();
  }

  function dispose() {
    disposed = true;
    root.remove();
    comp.width = comp.height = 0; shown.width = shown.height = 0;
  }

  resize();
  return { render, resize, dispose, capabilities: { kind: 'illust', expressions: available, visemes: VISEMES.filter((v) => vis[v]), gestures: !!RIG } };
}
