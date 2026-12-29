// Photo-face renderer: finished pictures of one face, drawn beforehand by a neural painter, blended in the browser.
// No mesh and no cut-outs, so hair, ears, teeth and eyes stay as photographic as the source picture. The mouth is
// a grid (how open x how wide) per mood, the eyelids are a row per expression, the gaze is a small grid. The head is
// drawn from several directions; between two of them both pictures are bent along measured movement fields to the
// same angle, and one fades into the other. Packs come from tools/photoface.
// Same contract as the other renderers: render(pose, dt), no own rAF loop, no fetch. WebGL 2, no dependencies.

const num = (v, d = 0) => (typeof v === 'number' && v === v ? v : d);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const c01 = (v) => clamp(num(v), 0, 1);

// how far each vowel opens the mouth, and how rounded (-) or spread (+) the lips are; close to drawn pictures, so that
// a held vowel is one picture and not a blend of four
const VOWELS = { aa: [0.72, 0], ih: [0.3, 0.8], ou: [0.3, -0.9], ee: [0.45, 0.5], oh: [0.6, -0.9] };
const MAX_TILES = 16;

const VS = 'in vec2 a;out vec2 v;void main(){v=a;gl_Position=vec4(a,0.,1.);}';
const FS = `precision highp float;precision highp sampler2D;
in vec2 v;out vec4 o;
uniform sampler2D base,rest,lower,upper,look,yaw,pitch,roll;
uniform vec4 view;   // canvas w, h, scale, breath
uniform vec4 place;  // offset x, y, picture w, h
uniform vec3 turn;
uniform vec4 boxL,boxU,boxG; // x0, y0, w, h in picture pixels
uniform vec4 gridL,gridU,gridG; // columns, rows
uniform vec2 L[${MAX_TILES}],U[${MAX_TILES}],G[4]; // tile, weight
uniform float seed,front,share;uniform vec2 split; // from the eyes' pictures to the mouth's, top to bottom
vec3 tile(sampler2D t,vec4 b,vec2 g,float i,vec2 p){
  vec2 q=clamp(p-b.xy,vec2(.5),b.zw-.5);
  return texture(t,(vec2(mod(i,g.x),floor(i/g.x+.001))*b.zw+q)/(g*b.zw)).rgb;}
float within(vec4 b,vec2 p){vec2 e=min(p-b.xy,b.xy+b.zw-p);return smoothstep(0.,14.,min(e.x,e.y));}
vec3 sharp(sampler2D t,vec2 p,vec2 s){ // Catmull-Rom: keeps skin and hair crisp when the picture is enlarged
  vec2 c=floor(p-.5)+.5,f=p-c,w0=f*(-.5+f*(1.-.5*f)),w1=1.+f*f*(-2.5+1.5*f),w2=f*(.5+f*(2.-1.5*f)),w3=f*f*(-.5+.5*f),w=w1+w2,m=c+w2/w,a=c-1.,z=c+2.;
  vec3 r=texture(t,vec2(m.x,a.y)/s).rgb*w.x*w0.y+texture(t,vec2(a.x,m.y)/s).rgb*w0.x*w.y+texture(t,m/s).rgb*w.x*w.y+texture(t,vec2(z.x,m.y)/s).rgb*w3.x*w.y+texture(t,vec2(m.x,z.y)/s).rgb*w.x*w3.y;
  return r/(w.x*w0.y+w0.x*w.y+w.x*w.y+w3.x*w.y+w.x*w3.y);}
vec2 field(sampler2D t,vec2 u,float a){vec4 f=texture(t,u);return f.xy*a+f.zw*a*a;}
void main(){
  vec2 s=vec2(v.x*.5+.5,.5-v.y*.5)*view.xy,p=(s-place.xy)/view.z;
  p=vec2(place.z*.5,place.w)+(p-vec2(place.z*.5,place.w))/view.w;
  vec2 u=p/place.zw;
  p+=field(yaw,u,turn.x)+field(pitch,u,turn.y)+field(roll,u,turn.z);
  vec3 n=texture(rest,p/place.zw).rgb,d=vec3(0.);
  float m=smoothstep(split.x,split.y,p.y),k=within(boxL,p)*m;
  if(k>0.){vec3 c=vec3(0.);for(int i=0;i<${MAX_TILES};i++)if(L[i].y>0.)c+=(tile(lower,boxL,gridL.xy,L[i].x,p)-n)*L[i].y;d+=c*k;}
  k=within(boxU,p)*(1.-m);
  if(k>0.){vec3 c=vec3(0.);for(int i=0;i<${MAX_TILES};i++)if(U[i].y>0.)c+=(tile(upper,boxU,gridU.xy,U[i].x,p)-n)*U[i].y;d+=c*k;}
  k=within(boxG,p)*(1.-m);
  if(k>0.){vec3 c=vec3(0.);for(int i=0;i<4;i++)if(G[i].y>0.)c+=(tile(look,boxG,gridG.xy,G[i].x,p)-n)*G[i].y;d+=c*k;}
  // the painter's own pictures inside the face, the source picture around it, joined by a wide soft edge:
  // switching pixel by pixel between the two leaves dashed lines along brows and hair
  vec3 c=sharp(rest,p,place.zw)+d;
  if(front>0.){
  vec2 a=min(boxL.xy,boxU.xy),b=max(boxL.xy+boxL.zw,boxU.xy+boxU.zw),e=min(p-a,b-p);
  float inside=smoothstep(0.,28.,min(e.x,e.y));
  c=mix(sharp(base,p,place.zw),c,inside);}
  c+=(fract(sin(dot(gl_FragCoord.xy+seed,vec2(12.9898,78.233)))*43758.5453)-.5)*.004; // hides banding
  o=vec4(c,share);}`;

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error('renderer-photoface: could not decode a pack image'));
    im.src = src;
  });
}

/** The two neighbours of v in a rising list, with their shares: [[index, share], [index, share]]. */
export function between(list, v) {
  const x = clamp(v, list[0], list[list.length - 1]);
  let i = 0;
  while (i < list.length - 2 && list[i + 1] < x) i++;
  const f = (x - list[i]) / (list[i + 1] - list[i]);
  return [[i, 1 - f], [i + 1, f]];
}

/** The step of the list nearest to v, staying where it was until v is clearly closer to another. */
export function settleOn(list, v, now) {
  let best = 0;
  list.forEach((x, i) => { if (Math.abs(x - v) < Math.abs(list[best] - v)) best = i; });
  if (now === undefined || best === now) return best;
  return Math.abs(list[now] - v) - Math.abs(list[best] - v) > 0.2 * Math.abs(list[best] - list[now]) ? best : now;
}

/** Tiles and weights of the mouth sheet: every mood has the closed mouth first, then one row per opening. */
export function mouthTiles(lower, open, wide, moods) {
  const out = [], per = 1 + (lower.open.length - 1) * lower.wide.length;
  moods.forEach((share, m) => {
    if (share <= 0.004) return;
    for (const [i, a] of between(lower.open, open)) {
      if (i === 0) { if (a > 0) out.push([m * per, a * share]); continue; }
      for (const [j, b] of between(lower.wide, wide)) if (a * b > 0) out.push([m * per + 1 + (i - 1) * lower.wide.length + j, a * b * share]);
    }
  });
  return out;
}

/**
 * The two drawn directions around an angle, [[index, share], [index, share]]. The share changes evenly from one to the
 * other: a quick change shows, because each drawing is a slightly different likeness of the person.
 */
export function nearViews(views, yaw) {
  if (views.length === 1) return [[0, 1], [0, 0]];
  return between(views.map((v) => v.yaw), yaw);
}

/** Jaw and lips have weight: they start and stop softly and do not reach every vowel of fast speech. rate in 1/s. */
export function follow(state, goal, rate, dt) {
  for (let left = Math.min(dt, 0.1); left > 1e-6; left -= 1 / 120) {
    const h = Math.min(left, 1 / 120);
    state.v += (rate * rate * (goal - state.x) - 2 * rate * state.v) * h;
    state.x += state.v * h;
  }
  return state.x;
}

function decode(b64) {
  const s = atob(b64), bytes = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
  return new Int16Array(bytes.buffer);
}

/**
 * @param {HTMLElement} container element the canvas is appended to (its size drives the canvas size)
 * @param {{pack: object, pixelRatio?: number, framing?: 'bust'|'face', zoom?: number}} options pack = output of tools/photoface/make_photoface.py
 */
export async function createRenderer(container, options = {}) {
  const pack = options.pack;
  if (!pack || pack.kind !== 'photoface' || !(pack.views && pack.views.length)) throw new Error('renderer-photoface: options.pack must be a photoface pack');
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', (options.appearance && options.appearance.name) || pack.name || 'avatar');
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: !!options.preserveDrawingBuffer });
  if (!gl) throw new Error('renderer-photoface: WebGL 2 is not available');
  if (getComputedStyle(container).position === 'static') container.style.position = 'relative';
  container.appendChild(canvas);

  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, '#version 300 es\n' + src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('renderer-photoface: ' + gl.getShaderInfoLog(s)); return s; };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('renderer-photoface: ' + gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  const at = {};
  const U = (n) => at[n] || (at[n] = gl.getUniformLocation(prog, n));
  const vbo = gl.createBuffer(), a = gl.getAttribLocation(prog, 'a');
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);

  const NAMES = ['base', 'rest', 'lower', 'upper', 'look', 'yaw', 'pitch', 'roll'];
  NAMES.forEach((n, i) => gl.uniform1i(U(n), i));
  const textures = [];
  const texture = (fill) => {
    const t = gl.createTexture();
    textures.push(t);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); fill();
    for (const k of ['MIN_FILTER', 'MAG_FILTER']) gl.texParameteri(gl.TEXTURE_2D, gl['TEXTURE_' + k], gl.LINEAR);
    for (const k of ['WRAP_S', 'WRAP_T']) gl.texParameteri(gl.TEXTURE_2D, gl['TEXTURE_' + k], gl.CLAMP_TO_EDGE);
    return t;
  };
  const picture = async (src) => { const im = await loadImage(src); return texture(() => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, im)); };
  const base = await picture(pack.base);
  const views = await Promise.all(pack.views.map(async (v) => {
    const t = [base, ...await Promise.all([v.rest, v.lower.image, v.upper.image, v.look.image].map(picture))];
    const F = v.turn, raw = decode(F.data), cells = F.size * F.size;
    for (let axis = 0; axis < 3; axis++) {
      const data = new Float32Array(cells * 4);
      for (let i = 0; i < cells; i++) for (let c = 0; c < 4; c++) data[i * 4 + c] = raw[(axis * 2 + (c >> 1)) * cells * 2 + i * 2 + (c & 1)] / F.scale;
      t.push(texture(() => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, F.size, F.size, 0, gl.RGBA, gl.FLOAT, data)));
    }
    return { ...v, textures: t, eye: { t: 1 } };
  }));
  const first = views[0].yaw, last = views[views.length - 1].yaw;
  gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

  const PW = pack.width, PH = pack.height, eyesY = pack.landmarks.eyes[1] * PH, gap = pack.landmarks.mouth[1] * PH - eyesY;
  gl.uniform2f(U('split'), eyesY + gap * 0.25, eyesY + gap * 0.75);
  const centre = pack.landmarks.faceCenter;
  let W = 0, H = 0, disposed = false, zoom = num(options.zoom, 1), faceY = 0.42, frames = 0;
  const jaw = { x: 0, v: 0 }, lips = { x: 0, v: 0 };
  const view = { s: 1, ox: 0, oy: 0 };
  // Dragging sideways turns the head; it comes back to the front by itself.
  const hand = { x: null, turn: 0, goal: 0, wait: 0 };
  const grab = (e) => { hand.x = e.clientX + hand.goal * 5; };
  const drag = (e) => { if (hand.x !== null) { hand.goal = clamp((hand.x - e.clientX) / 5, first, last); hand.wait = 1.5; } };
  const drop = () => { hand.x = null; };
  if (views.length > 1) {
    canvas.style.touchAction = 'pan-y'; canvas.style.cursor = 'grab';
    canvas.addEventListener('pointerdown', grab);
    window.addEventListener('pointermove', drag, { passive: true });
    for (const n of ['pointerup', 'pointercancel']) window.addEventListener(n, drop);
  }
  function layout() {
    const dpr = Math.min(num(options.pixelRatio, (typeof devicePixelRatio === 'number' && devicePixelRatio) || 1), 2);
    const w = Math.max(1, Math.round(container.clientWidth * dpr)), h = Math.max(1, Math.round(container.clientHeight * dpr));
    if (w !== W || h !== H) { W = canvas.width = w; H = canvas.height = h; }
    gl.viewport(0, 0, W, H);
    // cover the container and keep the face at a fixed height; never show beyond the picture
    const s = view.s = Math.max(W / PW, H / PH) * zoom;
    view.ox = clamp(W / 2 - centre[0] * PW * s, W - PW * s, 0);
    view.oy = clamp(H * faceY - centre[1] * PH * s, H - PH * s, 0);
  }
  layout();

  const send = (name, tiles, size) => {
    const v = new Float32Array(size * 2);
    tiles.sort((x, y) => y[1] - x[1]).slice(0, size).forEach((t, i) => { v[i * 2] = t[0]; v[i * 2 + 1] = t[1]; });
    gl.uniform2fv(U(name + '[0]'), v);
  };

  function render(pose, dt = 1 / 60) {
    if (disposed) return;
    if (hand.x === null && (hand.wait -= dt) < 0) hand.goal = 0;
    hand.turn += (hand.goal - hand.turn) * (1 - Math.exp(-dt / (hand.x === null && !hand.goal ? 0.4 : 0.1)));
    const p = pose || {}, e = p.expr || {}, m = p.mouth || {}, hd = p.head || {}, bd = p.body || {};
    // mouth
    let sum = 0, open = 0, w = 0;
    for (const k in VOWELS) { const x = c01(m[k]); sum += x; open += x * VOWELS[k][0]; w += x * VOWELS[k][1]; }
    if (sum > 1) open /= sum;
    const wide = clamp(follow(lips, sum > 0.03 ? w / Math.max(sum, 0.3) : lips.x * 0.9, 14, dt), -1, 1);
    const happy = c01(num(e.happy) + 0.45 * num(e.relaxed)), sad = c01(e.sad), angry = c01(e.angry), surprised = c01(e.surprised);
    const smile = happy, down = clamp(0.8 * sad + 0.7 * angry, 0, 1 - smile);
    open = c01(follow(jaw, open, open < jaw.x ? 26 : 20, dt) + 0.16 * surprised);
    // eyes and brows; lids move fast, so one picture at a time mostly, which avoids double lashes
    const total = Math.max(1, happy + sad + angry + surprised), shares = [0, happy / total, sad / total, angry / total, surprised / total];
    shares[0] = 1 - shares[1] - shares[2] - shares[3] - shares[4];
    const shut = Math.max(c01(p.blinkL), c01(p.blinkR)) * 1.05;
    const settle = clamp(shut * 4, 0, 1), main = shares.indexOf(Math.max(...shares)); // half-closed lids of two moods would show double
    shares.forEach((q, i) => { shares[i] = q + ((i === main ? 1 : 0) - q) * settle; });
    const deg = 180 / Math.PI;
    const yaw = clamp(hand.turn - (num(hd.yaw) + 0.4 * num(bd.yaw)) * deg, first - 2, last + 2);
    const pitch = clamp((num(hd.pitch) + 0.3 * num(bd.lean)) * deg * 0.6, -7, 7), roll = clamp((num(hd.roll) + 0.5 * num(bd.roll)) * deg * 0.6, -6, 6);
    const gazeX = clamp(num(p.gazeX), -1, 1), gazeY = clamp(num(p.gazeY), -1, 1), seen = clamp((0.42 - shut) / 0.1, 0, 1); // all or nothing, as two irises would show

    gl.uniform4f(U('view'), W, H, view.s, 1 + c01(p.breath) * 0.004);
    gl.uniform4f(U('place'), view.ox, view.oy, PW, PH);
    gl.uniform1f(U('seed'), (frames++ % 61) * 1.37);
    const draw = (v, share) => {
      v.textures.forEach((t, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); });
      for (const [k, b] of [['L', v.lower], ['U', v.upper], ['G', v.look]]) {
        gl.uniform4f(U('box' + k), b.box[0], b.box[1], b.box[2] - b.box[0], b.box[3] - b.box[1]);
        gl.uniform4f(U('grid' + k), b.columns, b.rows, 0, 0);
      }
      send('L', mouthTiles(v.lower, open, wide, [1 - smile - down, smile, down]), MAX_TILES);
      const n = v.upper.shut.length, eyes = [], look = [];
      shares.forEach((q, i) => { if (q > 0.004) for (const [j, b] of between(v.upper.shut, shut)) if (b > 0.2) eyes.push([i * n + j, q * (b > 0.8 ? 1 : (b - 0.2) / 0.6)]); });
      send('U', eyes, MAX_TILES);
      // eyes jump from place to place; two irises on top of each other would look grey
      const eye = v.eye, x = settleOn(v.look.x, gazeX, eye.x), y = settleOn(v.look.y, gazeY, eye.y), at = y * v.look.x.length + x;
      if (at !== eye.at) { eye.from = eye.at ?? at; eye.at = at; eye.x = x; eye.y = y; eye.t = 0; }
      eye.t = Math.min(1, eye.t + dt / 0.05);
      look.push([eye.at, eye.t * seen]);
      if (eye.t < 1) look.push([eye.from, (1 - eye.t) * seen]);
      send('G', look, 4);
      const T = v.turn.degrees;
      gl.uniform3f(U('turn'), (yaw - v.yaw) / T.yaw, pitch / T.pitch, roll / T.roll);
      gl.uniform1f(U('front'), v.yaw === 0 ? 1 : 0);
      gl.uniform1f(U('share'), share);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const [from, to] = nearViews(views, yaw);
    if (to[1] < 1) draw(views[from[0]], 1);
    if (to[1] > 0) draw(views[to[0]], to[1]);
  }

  return {
    render,
    resize: () => { if (!disposed) layout(); },
    /** zoom 1 = the whole picture covers the view, faceY = height of the face centre (0 top .. 1 bottom). */
    setFraming(f = {}) { if (f.zoom) zoom = clamp(f.zoom, 1, 3); if (typeof f.faceY === 'number') faceY = clamp(f.faceY, 0.1, 0.9); layout(); },
    dispose() {
      if (disposed) return;
      disposed = true;
      window.removeEventListener('pointermove', drag);
      for (const n of ['pointerup', 'pointercancel']) window.removeEventListener(n, drop);
      for (const t of textures) gl.deleteTexture(t);
      gl.deleteBuffer(vbo); gl.deleteProgram(prog);
      const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
      canvas.remove();
    },
    canvas,
    capabilities: { kind: 'photoface', expressions: ['happy', 'angry', 'sad', 'surprised', 'relaxed'], visemes: Object.keys(VOWELS), gestures: false },
  };
}
