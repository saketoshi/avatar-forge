// Mascot renderer: a soft picture-book / yuru-chara style full-body figure (about 2.5 heads tall) drawn
// procedurally on a canvas from the normalized `appearance`, animated only from the `pose` given to render().
// No assets, no libraries, no own rAF loop. The only motion added here is spring lag on tails / ribbon / knot.

const EXPRESSIONS = ['happy', 'angry', 'sad', 'surprised', 'relaxed'];
const VISEMES = ['aa', 'ih', 'ou', 'ee', 'oh'];
const TAU = Math.PI * 2;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const num = (v, d = 0) => (typeof v === 'number' && v === v ? v : d);
const c01 = (v) => clamp(num(v), 0, 1);
const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

const isHex = (c) => typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c);
const rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
function mix(a, b, t) {
  const pa = rgb(a), pb = rgb(b);
  return '#' + pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, '0')).join('');
}
const lum = (c) => { const v = rgb(c); return (0.299 * v[0] + 0.587 * v[1] + 0.114 * v[2]) / 255; };
const col = (c, d) => (isHex(c) ? c : d);
/** Pulls extremes towards a warm pastel: very dark colours are lifted, everything gets a little cream. */
let BOLD = false; // classic manga-like look: black ink, flat vivid colours
function soften(c) {
  if (BOLD) return c;
  const l = lum(c);
  let o = mix(c, '#fff3e4', 0.14);
  if (l < 0.3) o = mix(o, '#b9a090', (0.3 - l) * 0.9);
  return o;
}

// ---- design space: origin = ground centre between the feet, y up is negative
const HEAD_Y = -212, HRX = 66, HRY = 58, NECK_Y = -160;
const SH_Y = -144, ARM_U = 30, ARM_F = 30, ARM_W = 19, HAND_R = 11.5;
const BOX = { l: -134, r: 134, t: -312, b: 22 };
const LINE = 4.2, DROP = 13, HEAD_K = 1.16;

function blankPose() {
  return {
    expr: { happy: 0, angry: 0, sad: 0, surprised: 0, relaxed: 0 }, mouth: { aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 },
    blinkL: 0, blinkR: 0, gazeX: 0, gazeY: 0, head: { yaw: 0, pitch: 0, roll: 0 }, body: { yaw: 0, lean: 0, roll: 0, bounce: 0 },
    breath: 0, armL: { raise: 0, front: 0, bend: 0.06, swing: 0 }, armR: { raise: 0, front: 0, bend: 0.06, swing: 0 },
    blush: 0, sweat: 0, sparkle: 0,
  };
}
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

function makeSpring(k, c, limit) {
  return {
    x: 0, y: 0, vx: 0, vy: 0, lx: 0, ly: 0, ready: false,
    step(tx, ty, dt) {
      if (!this.ready || dt > 0.5) { this.x = tx; this.y = ty; this.vx = this.vy = 0; this.ready = true; }
      let t = Math.min(dt, 0.1);
      while (t > 1e-5) {
        const h = Math.min(t, 1 / 120); t -= h;
        this.vx += (k * (tx - this.x) - c * this.vx) * h; this.vy += (k * (ty - this.y) - c * this.vy) * h;
        this.x += this.vx * h; this.y += this.vy * h;
      }
      this.lx = clamp(this.x - tx, -limit, limit); this.ly = clamp(this.y - ty, -limit, limit);
    },
  };
}

function buildPalette(A) {
  BOLD = A.ink === 'bold';
  const o = A.outfit || {}, h = A.hair || {}, bg = A.background || {};
  const skin = mix(col(A.skin, '#f7dcc9'), '#fff1e6', 0.12);
  const hair = soften(col(h.color, '#4a332b'));
  const primary = soften(col(o.primary, '#5b8def'));
  const secondary = mix(col(o.secondary, '#f4f6fb'), '#fff8ee', 0.1);
  const accent = soften(col(o.accent, '#ffc857'));
  const line = BOLD ? '#1b1512' : '#5b3f31';
  const acc = soften(col(A.accessoryColor, '') || col(o.accent, '#ff8a7a'));
  return {
    line, skin, skinShade: mix(skin, '#e08a6a', 0.22), hair, hairShade: mix(hair, line, 0.22),
    primary, primaryShade: mix(primary, line, 0.16), secondary, accent, acc,
    pants: mix(mix(primary, line, 0.5), '#8a8fa8', 0.25), shoe: mix(accent, line, 0.35),
    cheek: '#ff9f9a', mouth: '#8a4038', tongue: '#ff9aa2', white: '#fffdf8',
    facial: soften(col(A.facialHairColor, '') || col(h.color, '#4a332b')),
    bgTop: col(bg.top, '#eef4ff'), bgBottom: col(bg.bottom, '#d5e3ff'), bgAccent: col(bg.accent, '#a9c4ff'),
  };
}

function paintBackground(cv, C, W, H, s, ox, oy) {
  const g = cv.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, H);
  gr.addColorStop(0, mix(C.bgTop, '#ffffff', 0.25)); gr.addColorStop(1, mix(C.bgBottom, '#ffffff', 0.2));
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  // a few soft shapes: big pale circles and a rounded hill under the feet
  const soft = [[-0.34, -0.62, 0.2, 0.3], [0.38, -0.78, 0.13, 0.26], [0.3, -0.22, 0.09, 0.2], [-0.4, -0.2, 0.06, 0.22]];
  const m = Math.max(W, H);
  for (const [x, y, r, a] of soft) {
    g.globalAlpha = a; g.fillStyle = mix(C.bgAccent, '#ffffff', 0.45);
    g.beginPath(); g.arc(W / 2 + x * W, oy + y * 330 * s, r * m * 0.5 + 20 * s, 0, TAU); g.fill();
  }
  g.globalAlpha = 0.55; g.fillStyle = mix(C.bgBottom, '#ffffff', 0.5);
  g.beginPath(); g.ellipse(ox, oy + 70 * s, Math.max(W * 0.75, 260 * s), 96 * s, 0, 0, TAU); g.fill();
  g.globalAlpha = 1;
}

/**
 * Creates the mascot renderer.
 * @param {HTMLElement} container
 * @param {{appearance: object, pixelRatio?: number, transparent?: boolean}} options appearance must be normalized
 * @returns {Promise<{render:(pose:object, dt:number)=>void, resize:()=>void, dispose:()=>void,
 *   capabilities:{kind:'2d', style:'mascot', expressions:string[], gestures:boolean}}>}
 */
export async function createRenderer(container, options = {}) {
  const A = options.appearance;
  if (!A) throw new Error('renderer-mascot: options.appearance is required');
  const transparent = !!options.transparent;
  const C = buildPalette(A);
  const hairStyle = (A.hair && A.hair.style) || 'bob', bangs = (A.hair && A.hair.bangs) || 'straight';
  const receding = !!(A.hair && A.hair.receding);
  const outfit = (A.outfit && A.outfit.type) || 'hoodie';
  const accs = Array.isArray(A.accessories) ? A.accessories : [];
  const has = (k) => accs.includes(k);
  const elder = A.age === 'elder', sturdy = A.build === 'sturdy', slim = A.build === 'slim';
  const BW = sturdy ? 1.18 : slim ? 0.93 : 1;
  const SH_X = 32 * BW;

  const root = document.createElement('div');
  root.style.cssText = 'position:relative;width:100%;height:100%;overflow:hidden;';
  const layerCss = 'position:absolute;left:0;top:0;width:100%;height:100%;display:block;';
  const bgCanvas = transparent ? null : document.createElement('canvas');
  if (bgCanvas) { bgCanvas.style.cssText = layerCss; bgCanvas.setAttribute('aria-hidden', 'true'); root.appendChild(bgCanvas); }
  const canvas = document.createElement('canvas');
  canvas.style.cssText = layerCss;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', A.name || 'avatar');
  const ctx = canvas.getContext('2d', { alpha: true });
  root.appendChild(canvas);
  container.appendChild(root);

  const pose = blankPose();
  const spring = makeSpring(60, 6.5, 16);
  let W = 0, Hh = 0, sc = 1, ox = 0, oy = 0, disposed = false, drawn = false;
  const armK = { L: { sx: 0, sy: 0, ex: 0, ey: 0, hx: 0, hy: 0, front: false }, R: { sx: 0, sy: 0, ex: 0, ey: 0, hx: 0, hy: 0, front: false } };

  function resize() {
    if (disposed) return;
    const cw = container.clientWidth || 320, ch = container.clientHeight || 400;
    let r = num(options.pixelRatio, 0) || Math.min((typeof devicePixelRatio === 'number' && devicePixelRatio) || 1, 3);
    r = Math.min(r, 3);
    if (cw * ch * r * r > 3.2e6) r = Math.sqrt(3.2e6 / (cw * ch));
    W = Math.max(1, Math.round(cw * r)); Hh = Math.max(1, Math.round(ch * r));
    canvas.width = W; canvas.height = Hh;
    const bw = BOX.r - BOX.l, bh = BOX.b - BOX.t;
    sc = Math.min(W / bw, Hh / bh);
    ox = W / 2; oy = Hh / 2 - ((BOX.t + BOX.b) / 2) * sc;
    if (bgCanvas) { bgCanvas.width = W; bgCanvas.height = Hh; paintBackground(bgCanvas, C, W, Hh, sc, ox, oy); }
    if (drawn) draw();
  }

  // ---- small drawing helpers (all in design units)
  const INKK = A.ink === 'bold' ? 0.62 : 1;
  const ink = (w = LINE) => { ctx.strokeStyle = C.line; ctx.lineWidth = w * INKK; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; };
  const fillStroke = (fill, w) => {
    ctx.fillStyle = fill; ctx.fill(); ink(w);
    if (A.ink === 'bold') {
      // brush-like weight: a thin stroke plus the same stroke shifted down-right, so lines swell where they turn across that direction
      ctx.lineWidth *= 0.78;
      ctx.shadowColor = C.line; ctx.shadowBlur = 0; ctx.shadowOffsetX = 0.8 * sc; ctx.shadowOffsetY = 1.2 * sc;
      ctx.stroke(); ctx.shadowColor = 'transparent'; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0;
    } else ctx.stroke();
  };
  const ell = (x, y, rx, ry, rot = 0) => { ctx.beginPath(); ctx.ellipse(x, y, Math.max(0.01, rx), Math.max(0.01, ry), rot, 0, TAU); };
  function drop(x, y, s, fill) {
    ctx.beginPath(); ctx.moveTo(x, y - 9 * s);
    ctx.bezierCurveTo(x + 7 * s, y, x + 6 * s, y + 7 * s, x, y + 7 * s);
    ctx.bezierCurveTo(x - 6 * s, y + 7 * s, x - 7 * s, y, x, y - 9 * s); ctx.closePath();
    ctx.fillStyle = fill; ctx.fill(); ink(2.6); ctx.stroke();
  }
  function star(x, y, r, fill) {
    ctx.beginPath();
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU - Math.PI / 2, q = i % 2 ? r * 0.38 : r; ctx.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); }
    ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); ink(2); ctx.stroke();
  }

  function solveArm(side, a, K) {
    const th = 0.36 + a.raise * (Math.PI * 0.8 - 0.36);
    const fr = a.front;
    const sx = side * (SH_X + a.raise * 6 - fr * 5), sy = SH_Y - a.raise * 4;
    const ex = sx + side * Math.sin(th) * ARM_U * (1 - fr * 0.75), ey = sy + Math.cos(th) * ARM_U * (1 - fr * 0.25 * a.raise);
    const tf = Math.min(th + a.bend * 2.2, Math.PI * 0.95) + a.swing * 0.5 * (0.35 + 0.65 * sstep(0.2, 0.6, a.raise));
    const hx = ex + side * Math.sin(tf) * ARM_F * (1 - 1.9 * fr), hy = ey + Math.cos(tf) * ARM_F;
    K.sx = sx; K.sy = sy; K.ex = ex; K.ey = ey; K.hx = hx; K.hy = hy;
    K.front = a.raise > 0.3 || fr > 0.3;
  }
  const shortSleeve = outfit === 'tshirt' || outfit === 'apron';
  const sleeve = outfit === 'apron' ? C.secondary : C.primary;
  const isFront = (K) => K.front || (A.ink === 'bold' && K.sx < 0 && K.hy - K.sy - 30 > 12);
  function drawArm(K) {
    let hip = false;
    if (A.ink === 'bold' && K.sx < 0) {
      // classic look: the resting arm on screen left sits on the hip with the elbow out
      const t = clamp((K.hy - K.sy - 30) / 25, 0, 1), sg = -1;
      hip = t > 0.5;
      if (t > 0) K = { ...K, hx: lerp(K.hx, sg * 44, t), hy: lerp(K.hy, -88, t), ex: lerp(K.ex, sg * 96, t), ey: lerp(K.ey, -126, t) };
    }
    const path = () => { ctx.beginPath(); ctx.moveTo(K.sx, K.sy); ctx.quadraticCurveTo(K.ex, K.ey, K.hx, K.hy); };
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    path(); ctx.strokeStyle = C.line; ctx.lineWidth = ARM_W + LINE * 2; ctx.stroke();
    path(); ctx.strokeStyle = shortSleeve && !hip ? C.skin : sleeve; ctx.lineWidth = ARM_W; ctx.stroke();
    if (shortSleeve && !hip) {
      const mx = (K.sx + K.ex) / 2 * 0.5 + (K.sx + K.hx) / 4 * 0.5, my = (K.sy + K.ey) / 2 * 0.5 + (K.sy + K.hy) / 4 * 0.5 + 0;
      ctx.beginPath(); ctx.moveTo(K.sx, K.sy); ctx.lineTo(lerp(K.sx, mx, 0.9), lerp(K.sy, my, 0.9));
      ctx.strokeStyle = C.line; ctx.lineWidth = ARM_W + LINE * 2 + 3; ctx.stroke();
      ctx.strokeStyle = sleeve; ctx.lineWidth = ARM_W + 3; ctx.stroke();
    }
    ell(K.hx, K.hy, HAND_R, HAND_R); fillStroke(C.skin);
  }

  function torsoPath(bw) {
    ctx.beginPath();
    ctx.moveTo(-27 * BW, -172);
    ctx.bezierCurveTo(-37 * BW, -150, -bw - 5, -110, -bw, -78);
    ctx.bezierCurveTo(-bw, -52, -bw * 0.6, -48, 0, -48);
    ctx.bezierCurveTo(bw * 0.6, -48, bw, -52, bw, -78);
    ctx.bezierCurveTo(bw + 5, -110, 37 * BW, -150, 27 * BW, -172);
    ctx.closePath();
  }
  function drawTorso(p) {
    const bw = 43 * BW, dx = p.body.yaw * 9;
    // legs + shoes
    const skirt = outfit === 'kimono';
    for (const s of [-1, 1]) {
      const lx = s * 17 * BW;
      if (!skirt) {
        ctx.beginPath(); ctx.moveTo(lx, -58); ctx.lineTo(lx, -17 - DROP);
        ctx.lineCap = 'round'; ctx.strokeStyle = C.line; ctx.lineWidth = 21 + LINE * 2; ctx.stroke();
        ctx.strokeStyle = C.pants; ctx.lineWidth = 21; ctx.stroke();
      }
      ell(lx + s * 3 + dx * 0.3, -8 - DROP, 17, 10.5); fillStroke(C.shoe);
    }
    ctx.save();
    ctx.translate(0, -48); ctx.scale(1 + p.breath * 0.018, 1 - p.body.lean * 0.1 + p.breath * 0.008); ctx.translate(0, 48);
    if (skirt) {
      ctx.beginPath(); ctx.moveTo(-bw, -90); ctx.lineTo(-bw + 3, -20 - DROP); ctx.quadraticCurveTo(0, -14 - DROP, bw - 3, -20 - DROP); ctx.lineTo(bw, -90); ctx.closePath();
      fillStroke(C.primary);
    }
    torsoPath(bw); ctx.fillStyle = outfit === 'apron' ? C.secondary : C.primary; ctx.fill();
    ctx.save(); torsoPath(bw); ctx.clip();
    ink(3);
    if (outfit === 'apron') {
      ctx.beginPath(); ctx.moveTo(-17 + dx, -160); ctx.lineTo(-22 + dx, -128); ctx.lineTo(-bw - 6, -112); ctx.lineTo(-bw - 6, -40); ctx.lineTo(bw + 6, -40);
      ctx.lineTo(bw + 6, -112); ctx.lineTo(22 + dx, -128); ctx.lineTo(17 + dx, -160); ctx.closePath(); fillStroke(C.primary, 3);
      ctx.beginPath(); ctx.roundRect(-13 + dx, -96, 26, 20, 6); fillStroke(C.accent, 2.6);
    } else if (outfit === 'hoodie') {
      ctx.beginPath(); ctx.moveTo(-20 + dx, -70); ctx.quadraticCurveTo(dx, -92, 20 + dx, -70); ctx.lineTo(24 + dx, -52); ctx.lineTo(-24 + dx, -52); ctx.closePath();
      fillStroke(C.primaryShade, 2.6);
      ctx.strokeStyle = C.accent; ctx.lineWidth = 3.4;
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * 9 + dx, -150); ctx.lineTo(s * 10 + dx, -116); ctx.stroke(); ell(s * 10 + dx, -113, 3.2, 3.2); ctx.fillStyle = C.accent; ctx.fill(); }
    } else if (outfit === 'tshirt') {
      star(dx, -100, 11, C.accent);
      ctx.beginPath(); ctx.moveTo(-bw, -60); ctx.lineTo(bw, -60); ctx.strokeStyle = C.secondary; ctx.lineWidth = 5; ctx.stroke();
    } else if (outfit === 'kimono') {
      ctx.beginPath(); ctx.moveTo(-22 + dx, -170); ctx.lineTo(6 + dx, -108); ctx.lineTo(24 + dx, -170); ctx.closePath(); fillStroke(C.secondary, 2.6);
      ctx.beginPath(); ctx.moveTo(6 + dx, -108); ctx.lineTo(-6 + dx, -84); ink(2.6); ctx.stroke();
      ctx.beginPath(); ctx.rect(-bw - 8, -92, bw * 2 + 16, 24); fillStroke(C.accent, 2.6);
    } else {
      // blazer / labcoat / cardigan: open front showing the inner colour
      const gap = outfit === 'cardigan' ? 13 : 9;
      ctx.beginPath(); ctx.moveTo(-20 + dx, -172); ctx.lineTo(-gap * 0.4 + dx, outfit === 'cardigan' ? -116 : -104); ctx.lineTo(-gap * 0.4 + dx, -40);
      ctx.lineTo(gap * 0.4 + dx, -40); ctx.lineTo(gap * 0.4 + dx, outfit === 'cardigan' ? -116 : -104); ctx.lineTo(20 + dx, -172); ctx.closePath(); fillStroke(C.secondary, 2.6);
      if (outfit === 'blazer') { ctx.beginPath(); ctx.moveTo(dx, -146); ctx.lineTo(-5 + dx, -122); ctx.lineTo(dx, -112); ctx.lineTo(5 + dx, -122); ctx.closePath(); fillStroke(C.accent, 2.2); }
      if (outfit === 'labcoat') {
        for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * 20 + dx, -168); ctx.lineTo(s * 24 + dx, -126); ctx.lineTo(s * 4 + dx, -108); ink(2.6); ctx.stroke(); }
        ctx.beginPath(); ctx.roundRect(14 + dx, -86, 16, 14, 3); ink(2.4); ctx.stroke();
      }
      ctx.fillStyle = outfit === 'labcoat' ? C.line : C.accent;
      for (let i = 0; i < (outfit === 'blazer' ? 2 : 3); i++) { ell(gap * 0.4 + 7 + dx, -98 + i * 17, 3, 3); ctx.fill(); }
    }
    ctx.restore();
    torsoPath(bw); ink(); ctx.stroke();
    ctx.restore();
  }

  // ---- hair
  const HX = HRX + 5, HY = HRY + 6; // hair shell radii
  function drawBackHair(p, lx, ly) {
    const sh = -p.head.yaw * 9, y = HEAD_Y;
    if (hairStyle === 'long') {
      ctx.beginPath(); ctx.moveTo(-HX - 4 + sh, y - 6);
      ctx.bezierCurveTo(-HX - 10 + sh, y + 60, -HX - 2 + sh + lx * 0.5, y + 96, -46 + sh + lx * 0.6, y + 104);
      ctx.lineTo(46 + sh + lx * 0.6, y + 104);
      ctx.bezierCurveTo(HX + 2 + sh + lx * 0.5, y + 96, HX + 10 + sh, y + 60, HX + 4 + sh, y - 6);
      ctx.closePath(); fillStroke(C.hairShade);
    } else if (hairStyle === 'bob') {
      ctx.beginPath(); ctx.moveTo(-HX - 3 + sh, y - 8);
      ctx.bezierCurveTo(-HX - 12 + sh, y + 34, -HX + 2 + sh, y + 62, -40 + sh, y + 58);
      ctx.lineTo(40 + sh, y + 58);
      ctx.bezierCurveTo(HX - 2 + sh, y + 62, HX + 12 + sh, y + 34, HX + 3 + sh, y - 8);
      ctx.closePath(); fillStroke(C.hairShade);
    } else if (hairStyle === 'twintails') {
      for (const s of [-1, 1]) {
        const bx = s * (HX + 4) + sh;
        ctx.beginPath(); ctx.moveTo(bx - s * 12, y - 30);
        ctx.bezierCurveTo(bx + s * 34 + lx, y - 26 + ly, bx + s * 36 + lx * 1.6, y + 50 + ly, bx + s * 10 + lx * 1.8, y + 70 + ly);
        ctx.bezierCurveTo(bx - s * 4 + lx, y + 50, bx - s * 6, y + 10, bx - s * 12, y - 30);
        ctx.closePath(); fillStroke(C.hair);
      }
    } else if (hairStyle === 'ponytail') {
      const bx = 44 + sh, by = y - 44;
      ctx.beginPath(); ctx.moveTo(bx - 10, by);
      ctx.bezierCurveTo(bx + 44 + lx, by - 26 + ly, bx + 66 + lx * 1.6, by + 44 + ly, bx + 40 + lx * 1.8, by + 96 + ly);
      ctx.bezierCurveTo(bx + 30 + lx, by + 60, bx + 22, by + 30, bx - 4, by + 22);
      ctx.closePath(); fillStroke(C.hair);
    } else if (hairStyle === 'balding') {
      for (const s of [-1, 1]) { ell(s * (HRX - 2) + sh, y - 2, 11, 17); fillStroke(C.hair); }
    }
  }
  function fringe(f, top) {
    // drawn from screen right to screen left along the forehead
    const y0 = HEAD_Y + top, xr = HX - 3 + f, xl = -HX + 3 + f;
    if (bangs === 'side') {
      ctx.bezierCurveTo(xr - 10, y0 - 6, 34 + f, y0 - 34, 22 + f, y0 - 36);
      ctx.bezierCurveTo(10 + f, y0 - 6, -30 + f, y0 + 6, xl, y0 + 14);
    } else if (bangs === 'parted') {
      ctx.bezierCurveTo(xr - 6, y0 - 4, 22 + f, y0 - 14, 2 + f, y0 - 42);
      ctx.bezierCurveTo(-18 + f, y0 - 14, xl + 6, y0 - 4, xl, y0 + 14);
    } else if (A.ink === 'bold') {
      // classic look: four pointed tufts sweeping to one side
      const w = (xr - xl) / 4;
      for (let i = 0; i < 4; i++) { const a = xr - w * i, b = a - w; ctx.quadraticCurveTo(a - w * 0.25, y0 + 2, a - w * 0.78, y0 + 3 + (i % 2) * 6); ctx.quadraticCurveTo(b + w * 0.1, y0 + 2, b, i === 3 ? y0 + 14 : y0 - 8); }
    } else {
      const w = (xr - xl) / 3;
      for (let i = 0; i < 3; i++) { const a = xr - w * i, b = a - w; ctx.quadraticCurveTo((a + b) / 2, y0 + 9, b, i === 2 ? y0 + 14 : y0 - 3); }
    }
  }
  function drawFrontHair(f) {
    const y = HEAD_Y;
    if (hairStyle === 'balding') {
      ink(3); for (const s of [-1, 0, 1]) { ctx.beginPath(); ctx.moveTo(s * 5 + f * 0.3, y - HRY - 1); ctx.quadraticCurveTo(s * 9 + f * 0.3, y - HRY - 12, s * 13 + f * 0.3 + 3, y - HRY - 9); ctx.stroke(); }
      return;
    }
    const buzz = hairStyle === 'buzz';
    const a0 = buzz ? (receding ? -0.42 : -0.2) : 0.12; // where the cap meets the head side (radians below horizontal = positive)
    const sy = Math.sin(a0) * HY, cx = Math.cos(a0) * HX;
    ctx.beginPath();
    ctx.ellipse(0, y, buzz ? HRX + 2 : HX, buzz ? HRY + 3 : HY, 0, Math.PI - a0, TAU + a0, false);
    if (buzz) {
      ctx.quadraticCurveTo(f * 0.6, y + sy - (receding ? 16 : 26), -cx, y + sy);
    } else {
      // end of the arc is at screen right (cx, y + sy); come back along the fringe
      ctx.lineTo(HX - 3 + f * 0.4, y - 12 + 14);
      fringe(f * 0.4, -12);
    }
    ctx.closePath(); fillStroke(C.hair);
    // a soft highlight stroke
    ctx.beginPath(); ctx.ellipse(-4, y - 2, HRX - 12, HRY - 8, 0, Math.PI * 1.18, Math.PI * 1.42); ctx.strokeStyle = C.white; ctx.globalAlpha = 0.35; ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.stroke(); ctx.globalAlpha = 1;
  }

  // ---- face
  function drawEye(x, y, blink, p, side) {
    const e = p.expr;
    const hp = sstep(0.35, 0.7, e.happy), rl = sstep(0.3, 0.8, e.relaxed) * (1 - hp);
    const cl = clamp(Math.max(blink, hp, rl * 0.96), 0, 1);
    const sur = e.surprised * (1 - cl);
    const curve = (hp * -1 + rl * 0.8) * (1 - blink * 0.7) ;
    const gx = p.gazeX * 3.2 * (1 - cl), gy = -p.gazeY * 2.6 * (1 - cl);
    const bold = A.ink === 'bold';
    const rx = (bold ? 7.6 : 5.6) + sur * 1.6, ry = ((bold ? 11.2 : 7.2) + sur * 1.8) * (1 - cl);
    if (sur > 0.02) { ctx.globalAlpha = sur; ell(x, y, rx + 4.5, ry + 4.5 * (1 - cl)); ctx.fillStyle = C.white; ctx.fill(); ink(2.4); ctx.stroke(); ctx.globalAlpha = 1; }
    if (cl > 0.5) {
      const w = 9 + hp * 1.5;
      ctx.globalAlpha = sstep(0.5, 0.85, cl);
      ctx.beginPath(); ctx.moveTo(x - w, y + 1 - curve * 2.5); ctx.quadraticCurveTo(x, y + 1 + curve * 9.5, x + w, y + 1 - curve * 2.5);
      ctx.strokeStyle = C.line; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.stroke(); ctx.globalAlpha = 1;
    }
    if (ry > 0.9) {
      ctx.globalAlpha = 1 - sstep(0.75, 0.95, cl);
      ell(x + gx, y + gy, rx, ry); ctx.fillStyle = bold ? '#17110f' : '#3a2a24'; ctx.fill();
      if (bold) {
        // classic look: big glossy highlight, small second light, a firm upper lash stroke that flicks outwards
        ctx.fillStyle = C.white; ell(x + gx - 2.2, y + gy - ry * 0.36, 3.3, Math.min(4.2, ry * 0.42), -0.25); ctx.fill();
        ell(x + gx + 2.6, y + gy + ry * 0.42, 1.5, Math.min(1.5, ry * 0.2)); ctx.fill();
      } else {
      ctx.fillStyle = C.white; ell(x + gx - 1.8, y + gy - ry * 0.38, 2.1, Math.min(2.1, ry * 0.4)); ctx.fill();
      }
      if (p.sparkle > 0.05) { ctx.globalAlpha *= p.sparkle; ell(x + gx + 2, y + gy + ry * 0.35, 1.3, Math.min(1.3, ry * 0.3)); ctx.fill(); }
      ctx.globalAlpha = 1;
    }
    // brows: only when the expression (or the character) calls for them
    const base = elder ? 0.9 : (A.eyes && A.eyes.brows === 'thick') ? 0.8 : A.ink === 'bold' ? 0.9 : 0;
    const ba = Math.max(base, sstep(0.1, 0.5, e.angry), sstep(0.1, 0.5, e.sad), sstep(0.2, 0.6, e.surprised));
    if (ba > 0.02) {
      const tilt = e.sad * 5 - e.angry * 5.5, by = y - (A.ink === 'bold' ? 19 : 17) - e.surprised * 5 + e.angry * 3;
      ctx.globalAlpha = ba;
      ctx.beginPath(); ctx.moveTo(x - side * 8, by - tilt * 0.6); ctx.quadraticCurveTo(x, by + tilt * 0.2 - (A.ink === 'bold' ? 4 : 0), x + side * 7, by + tilt);
      // (side = +1 on screen right: inner end is at x - side*8)
      ctx.strokeStyle = elder ? mix(C.hair, C.line, 0.25) : C.line; ctx.lineWidth = A.ink === 'bold' ? 3 : base ? 4.4 : 3.6; ctx.lineCap = 'round'; ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  const MSH = { aa: [13, 19, 0.15], ih: [15.5, 4, 0.5], ou: [5.5, 7, 1], ee: [13.5, 10, 0.35], oh: [9, 14.5, 1] };
  function drawMouth(x, y, p) {
    const e = p.expr, m = p.mouth;
    let w = 7 + e.happy * 3.5 - e.surprised * 3, o = e.happy * 5.5 * sstep(0.3, 0.8, e.happy) + e.surprised * 7, rnd = e.surprised;
    let curve = 2.6 + e.happy * 2.6 + e.relaxed * 0.8 - e.angry * 5.2 - e.sad * 5 - e.surprised * 2.4;
    const sum = m.aa + m.ih + m.ou + m.ee + m.oh;
    if (sum > 0.001) {
      let tw = 0, to = 0, tr = 0;
      for (const k of VISEMES) { tw += MSH[k][0] * m[k]; to += MSH[k][1] * m[k]; tr += MSH[k][2] * m[k]; }
      const t = Math.min(1, sum);
      w = lerp(w, tw / sum, t); o = lerp(o, to / sum, t); rnd = lerp(rnd, tr / sum, t); curve = lerp(curve, curve * 0.35, t);
    }
    const open = sstep(0.4, 3, o), tU = o * rnd * 0.5, tD = o * (1 - rnd * 0.5);
    const cy = y - curve * 0.5;
    ctx.beginPath(); ctx.moveTo(x - w, cy);
    ctx.bezierCurveTo(x - w * (0.4 + rnd * 0.6), cy + curve * 1.33 * (1 - open) - tU * 1.33, x + w * (0.4 + rnd * 0.6), cy + curve * 1.33 * (1 - open) - tU * 1.33, x + w, cy);
    ctx.bezierCurveTo(x + w * (0.55 + rnd * 0.45), cy + curve * 1.33 * (1 - open * 0.6) + tD * 1.33, x - w * (0.55 + rnd * 0.45), cy + curve * 1.33 * (1 - open * 0.6) + tD * 1.33, x - w, cy);
    ctx.closePath();
    if (open > 0.02) { ctx.globalAlpha = open; ctx.fillStyle = C.mouth; ctx.fill(); ctx.globalAlpha = 1; }
    ink(3.4); ctx.stroke();
    const tg = sstep(5, 10, tD) * open;
    if (tg > 0.02) { ctx.globalAlpha = tg; ell(x, cy + tD * 0.66, w * 0.5, tD * 0.24); ctx.fillStyle = C.tongue; ctx.fill(); ctx.globalAlpha = 1; }
  }

  function drawHead(p, lx, ly) {
    const y = HEAD_Y, e = p.expr;
    const yaw = clamp(p.head.yaw + p.body.yaw * 0.4, -0.6, 0.6);
    const fx = yaw * 46, fy = p.head.pitch * 30 + e.sad * 2;
    if (A.ink === 'bold') for (const s of [-1, 1]) { ell(s * (HRX - 1) + fx * 0.2, y + 12, 9, 12); fillStroke(C.skin); }
    if (A.ink === 'bold') {
      // classic look: round skull, full cheeks low on the face and a small soft chin
      ctx.beginPath(); ctx.ellipse(0, y, HRX, HRY, 0, Math.PI, TAU);
      ctx.bezierCurveTo(HRX + 4, y + HRY * 0.66, HRX * 0.46, y + HRY + 4, 0, y + HRY + 4);
      ctx.bezierCurveTo(-HRX * 0.46, y + HRY + 4, -HRX - 4, y + HRY * 0.66, -HRX, y);
      ctx.closePath(); fillStroke(C.skin);
    } else { ell(0, y, HRX, HRY); fillStroke(C.skin); }
    // features are clipped by nothing: shifts are bounded so they stay inside the head
    const ey = y + 10 + fy, ex = 25;
    // cheeks
    const ca = 0.5 + e.happy * 0.25 + p.blush * 0.45;
    ctx.save(); ell(0, y, HRX - 1, HRY - 1); ctx.clip();
    // one soft shadow tone under the fringe / chin side
    ctx.fillStyle = C.skinShade; ctx.globalAlpha = A.ink === 'bold' ? 0 : 0.16; ell(-fx * 0.5, y + HRY + 8, HRX, 22); ctx.fill();
    ctx.fillStyle = C.cheek;
    for (const s of [-1, 1]) {
      ctx.globalAlpha = Math.min(1, ca); ell(s * 39 + fx * 0.9, ey + 15, 10.5 + p.blush * 2, 7 + p.blush * 1.2); ctx.fill();
    }
    ctx.restore(); ctx.globalAlpha = 1;
    const bh = sstep(0.55, 0.85, p.blush);
    if (bh > 0.02) {
      ctx.globalAlpha = bh; ctx.strokeStyle = '#e8686c'; ctx.lineWidth = 2; ctx.lineCap = 'round';
      for (const s of [-1, 1]) for (let i = -1; i <= 1; i++) { const cx = s * 39 + fx * 0.9 + i * 5; ctx.beginPath(); ctx.moveTo(cx + 2, ey + 12); ctx.lineTo(cx - 2, ey + 18); ctx.stroke(); }
      ctx.globalAlpha = 1;
    }
    if (elder) {
      ink(2.2); ctx.globalAlpha = 0.55;
      for (const s of [-1, 1]) {
        if (!has('glasses')) { ctx.beginPath(); ctx.moveTo(s * 40 + fx, ey - 4); ctx.quadraticCurveTo(s * 45 + fx, ey - 1, s * 44 + fx, ey + 3); ctx.stroke(); }
        ctx.beginPath(); ctx.moveTo(s * 13 + fx, ey + 15); ctx.quadraticCurveTo(s * 17 + fx, ey + 21, s * 15 + fx, ey + 26); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    const my = ey + 21;
    if (A.facialHair === 'beard') {
      ctx.beginPath(); ctx.moveTo(-36 + fx, ey + 12); ctx.bezierCurveTo(-34 + fx, ey + 52, 34 + fx, ey + 52, 36 + fx, ey + 12);
      ctx.bezierCurveTo(20 + fx, ey + 20, -20 + fx, ey + 20, -36 + fx, ey + 12); ctx.closePath(); fillStroke(C.facial, 3);
      ell(fx, my + 2, 15, 10); ctx.fillStyle = mix(C.skin, C.facial, 0.12); ctx.fill();
    } else if (A.facialHair === 'stubble') {
      ctx.globalAlpha = 0.22; ell(fx, ey + 28, 26, 13); ctx.fillStyle = C.facial; ctx.fill(); ctx.globalAlpha = 1;
    }
    drawEye(-ex + fx, ey, p.blinkR, p, -1);
    drawEye(ex + fx, ey, p.blinkL, p, 1);
    drawMouth(fx, my + (A.facialHair === 'mustache' ? 5 : 0), p);
    if (A.facialHair === 'mustache') {
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(fx, my - 5); ctx.bezierCurveTo(fx + s * 8, my - 11, fx + s * 21, my - 5, fx + s * 22, my + 3); ctx.bezierCurveTo(fx + s * 14, my + 5, fx + s * 5, my + 3, fx, my - 5); ctx.closePath(); fillStroke(C.facial, 2.6); }
    }
    if (has('glasses')) {
      ctx.strokeStyle = isHex(A.accessoryColor) ? mix(A.accessoryColor, C.line, 0.3) : C.line; ctx.lineWidth = 3;
      for (const s of [-1, 1]) { ell(s * ex + fx, ey, 13.5, 13.5); ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.fill(); ctx.stroke(); }
      ctx.beginPath(); ctx.moveTo(-ex + 13.5 + fx, ey - 2); ctx.quadraticCurveTo(fx, ey - 6, ex - 13.5 + fx, ey - 2); ctx.stroke();
    }
    drawFrontHair(fx);
    // ---- accessories on the hair
    if (has('bandana')) {
      const a0 = -0.42, hy = Math.sin(a0) * HY, hx = Math.cos(a0) * (HX + 2);
      // knot (spring lagged) on screen right
      for (const d of [[16, 12, 0.5], [18, -6, -0.3]]) { ell(hx + d[0] + lx, y + hy + d[1] + ly, 12, 6.5, d[2]); fillStroke(C.acc, 3); }
      ctx.beginPath(); ctx.ellipse(0, y, HX + 2, HY + 2, 0, Math.PI - a0, TAU + a0, false);
      ctx.quadraticCurveTo(fx * 0.3, y + hy - 16, -hx, y + hy); ctx.closePath(); fillStroke(C.acc);
      ctx.fillStyle = C.white;
      for (const d of [[-34, -34], [-8, -50], [20, -40], [42, -30], [-22, -18 - 22], [6, -34]]) { if (d[1] < -31) { ell(d[0], y + d[1] - 4, 3.4, 3.4); ctx.fill(); } }
      ell(hx + 6, y + hy + 2, 6, 6); fillStroke(C.acc, 3);
    }
    if (has('headband')) {
      ctx.beginPath(); ctx.ellipse(0, y + 6, HX - 1, HY - 4, 0, Math.PI * 1.13, Math.PI * 1.87); ctx.strokeStyle = C.line; ctx.lineWidth = 12; ctx.lineCap = 'butt'; ctx.stroke();
      ctx.strokeStyle = C.acc; ctx.lineWidth = 6.5; ctx.stroke();
    }
    if (has('hairpin')) {
      ctx.save(); ctx.translate(-40 + fx * 0.4, y - 26); ctx.rotate(-0.5);
      ctx.beginPath(); ctx.roundRect(-10, -3.5, 20, 7, 3.5); fillStroke(C.acc, 2.6); ctx.restore();
    }
    if (has('ribbon')) {
      const rx = 36 + lx * 0.6, ry = y - HRY - 2 + ly * 0.6;
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(rx, ry); ctx.bezierCurveTo(rx + s * 8, ry - 16, rx + s * 24, ry - 14, rx + s * 22, ry); ctx.bezierCurveTo(rx + s * 24, ry + 12, rx + s * 8, ry + 10, rx, ry); ctx.closePath(); fillStroke(C.acc, 3); }
      ell(rx, ry, 5, 5); fillStroke(C.acc, 3);
    }
    // ---- manga marks
    const an = sstep(0.55, 0.8, e.angry);
    if (an > 0.02) {
      ctx.globalAlpha = an; ctx.strokeStyle = '#e8565a'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
      const ax = 44, ay = y - 40;
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { ctx.beginPath(); ctx.moveTo(ax + sx * 9, ay + sy * 3); ctx.quadraticCurveTo(ax + sx * 3, ay + sy * 3, ax + sx * 3, ay + sy * 9); ctx.stroke(); }
      ctx.globalAlpha = 1;
    }
    const tr = sstep(0.55, 0.8, e.sad);
    if (tr > 0.02) { ctx.globalAlpha = tr; drop(-ex + fx - 6, ey + 17, 0.75, '#bfe6ff'); ctx.globalAlpha = 1; }
    if (p.sweat > 0.02) { ctx.globalAlpha = Math.min(1, p.sweat * 1.4); drop(52, y - 18 + p.sweat * 4, 0.9, '#cdeeff'); ctx.globalAlpha = 1; }
    if (p.sparkle > 0.05) {
      ctx.globalAlpha = p.sparkle;
      star(-ex + fx - 22, ey - 20, 7.5, '#fff3a8'); star(ex + fx + 23, ey - 17, 6, '#fff3a8'); star(ex + fx + 34, ey - 2, 3.6, '#fff3a8');
      ctx.globalAlpha = 1;
    }
  }

  function draw() {
    const p = pose;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, Hh);
    ctx.setTransform(sc, 0, 0, sc, ox, oy);
    const up = p.body.bounce * 6;
    // ground shadow (stays on the ground, shrinks as the figure goes up)
    const sk = 1 - Math.max(0, p.body.bounce) * 0.16 + Math.max(0, -p.body.bounce) * 0.05;
    ctx.fillStyle = C.line; ctx.globalAlpha = 0.16; ell(0, 3, 64 * BW * sk, 9.5 * sk); ctx.fill(); ctx.globalAlpha = 1;
    // whole figure: bounce + a tiny squash-and-stretch about the feet, body roll about the feet
    const st = 1 + p.body.bounce * 0.022;
    ctx.translate(0, -up); ctx.rotate(p.body.roll * 0.5); ctx.scale(1 / st, st); ctx.translate(0, DROP);
    solveArm(1, p.armL, armK.L); solveArm(-1, p.armR, armK.R);
    const hx = p.body.yaw * 5 + p.body.roll * 8, hy = p.body.lean * 7 - p.breath * 1.4, lx = spring.lx, ly = spring.ly;
    const headT = () => { ctx.save(); ctx.translate(hx, hy + NECK_Y); ctx.rotate(p.head.roll * 0.85); ctx.scale(HEAD_K, HEAD_K); ctx.translate(0, -NECK_Y - 3); };
    headT(); drawBackHair(p, lx, ly); ctx.restore();
    if (!isFront(armK.R)) drawArm(armK.R);
    if (!isFront(armK.L)) drawArm(armK.L);
    drawTorso(p);
    headT(); drawHead(p, lx, ly); ctx.restore();
    if (isFront(armK.R)) drawArm(armK.R);
    if (isFront(armK.L)) drawArm(armK.L);
  }

  function render(src, dt) {
    if (disposed) return;
    readPose(src, pose);
    const d = num(dt);
    if (d > 0) spring.step(pose.head.roll * 70 + pose.head.yaw * 40 + pose.body.yaw * 20, -pose.body.bounce * 6 + pose.head.pitch * 20, d);
    else if (!spring.ready) spring.step(0, 0, 1);
    drawn = true;
    draw();
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    if (root.parentNode) root.parentNode.removeChild(root);
  }

  resize();
  return { render, resize, dispose, capabilities: { kind: '2d', style: 'mascot', expressions: EXPRESSIONS.slice(), gestures: true } };
}
