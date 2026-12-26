// Photo-3D renderer: a photo-like picture mapped onto a shallow 3D relief of the face (MediaPipe face
// landmarks), morphed in geometry and texture towards other pictures of the same face (mouth shapes,
// closed eyes, expressions). Unlike renderer-illust nothing switches: the mouth opens continuously and the
// head turns with real parallax. Same contract as the other renderers: render(pose, dt), no own rAF loop,
// no fetch (the pack carries data: URIs). Packs come from tools/build_photo3d_pack.py. WebGL 1, no dependencies.

const TARGETS = ['happy', 'sad', 'aa', 'oh', 'ih', 'blink']; // texture units 1..6
const num = (v, d = 0) => (typeof v === 'number' && v === v ? v : d);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const c01 = (v) => clamp(num(v), 0, 1);

const VS = `
attribute vec4 aP;   // x, y, z (picture px, z towards the viewer), head weight
attribute vec4 aM;   // masks: mouth, eyeL, eyeR, face
attribute vec4 aD1;  // deltas happy.xy, sad.xy
attribute vec4 aD2;  // deltas aa.xy, oh.xy
attribute vec4 aD3;  // deltas ih.xy, blink.xy
attribute float aIn; // 1 = triangle inside the mouth
uniform vec4 uExpr;  // happy, sad, speak, -
uniform vec4 uVis;   // aa, oh, ih, -
uniform vec2 uBlink; // L, R (the person's own)
uniform vec3 uRot;   // yaw, pitch, roll
uniform vec3 uPivot;
uniform vec4 uView;  // scale, ox, oy, focal
uniform vec4 uSize;  // picture w, h, container w, h
uniform vec4 uCrop;  // x, y, w, h of the target textures
uniform vec3 uBody;  // dx, dy (px, head only), breath scale
uniform vec2 uFace;  // principal point
varying vec2 vUv0;
varying vec4 vUv12; varying vec4 vUv34; varying vec4 vUv56;
varying vec3 vA1; varying vec3 vA2; varying float vIn;
void main() {
  float ex = 1.0 - aM.x * uExpr.z * 0.75;
  float aH = uExpr.x * aM.w * ex, aS = uExpr.y * aM.w * ex;
  float aA = uVis.x * aM.x, aO = uVis.y * aM.x, aI = uVis.z * aM.x;
  float aB = clamp(uBlink.x * aM.y + uBlink.y * aM.z, 0.0, 1.0);
  vec2 p0 = aP.xy;
  vec2 p = p0 + aH * aD1.xy + aS * aD1.zw + aA * aD2.xy + aO * aD2.zw + aI * aD3.xy + aB * aD3.zw;
  vUv0 = p0 / uSize.xy;
  vUv12 = vec4((p0 + aD1.xy - uCrop.xy) / uCrop.zw, (p0 + aD1.zw - uCrop.xy) / uCrop.zw);
  vUv34 = vec4((p0 + aD2.xy - uCrop.xy) / uCrop.zw, (p0 + aD2.zw - uCrop.xy) / uCrop.zw);
  vUv56 = vec4((p0 + aD3.xy - uCrop.xy) / uCrop.zw, (p0 + aD3.zw - uCrop.xy) / uCrop.zw);
  vA1 = vec3(aH, aS, aA); vA2 = vec3(aO, aI, aB); vIn = aIn;
  // head turn about the neck pivot
  vec3 r = vec3(p, aP.z) - uPivot;
  float cy = cos(uRot.x), sy = sin(uRot.x), cp = cos(uRot.y), sp = sin(uRot.y), cr = cos(uRot.z), sr = sin(uRot.z);
  vec3 q = vec3(r.x * cr - r.y * sr, r.x * sr + r.y * cr, r.z);
  q = vec3(q.x, q.y * cp + q.z * sp, -q.y * sp + q.z * cp);
  q = vec3(q.x * cy + q.z * sy, q.y, -q.x * sy + q.z * cy);
  vec3 w = mix(vec3(p, aP.z), uPivot + q + vec3(uBody.xy, 0.0), aP.w);
  // perspective relative to the rest pose, so the untouched picture stays pixel-exact
  float k = (uView.w - aP.z) / (uView.w - w.z);
  vec2 s = uFace + (w.xy - uFace) * k;
  s = vec2(uSize.x * 0.5 + (s.x - uSize.x * 0.5) * uBody.z, uSize.y + (s.y - uSize.y) * uBody.z);
  vec2 px = vec2(uView.y, uView.z) + s * uView.x;
  gl_Position = vec4(px.x / uSize.z * 2.0 - 1.0, 1.0 - px.y / uSize.w * 2.0, -w.z / 4096.0, 1.0);
}`;

const FS = `
precision mediump float;
uniform sampler2D t0, t1, t2, t3, t4, t5, t6;
varying vec2 vUv0;
varying vec4 vUv12; varying vec4 vUv34; varying vec4 vUv56;
varying vec3 vA1; varying vec3 vA2; varying float vIn;
void main() {
  vec3 c = texture2D(t0, vUv0).rgb;
  vec3 h = texture2D(t1, vUv12.xy).rgb, s = texture2D(t2, vUv12.zw).rgb;
  vec3 a = texture2D(t3, vUv34.xy).rgb, o = texture2D(t4, vUv34.zw).rgb;
  vec3 i = texture2D(t5, vUv56.xy).rgb, b = texture2D(t6, vUv56.zw).rgb;
  vec3 m = mix(c, h, vA1.x); m = mix(m, s, vA1.y);
  m = mix(m, a, vA1.z); m = mix(m, o, vA2.x); m = mix(m, i, vA2.y);
  m = mix(m, b, vA2.z);
  if (vIn > 0.5) {
    // inside the mouth only the open-mouth pictures know what is there (teeth, dark)
    // and averaging two sets of teeth turns them grey, so the strongest picture wins almost alone
    vec4 w = vec4(vA1.x, vA1.z, vA2.x, vA2.y);
    float ws = w.x + w.y + w.z + w.w;
    if (ws > 0.02) { w = w / ws; w = w * w * w * w; m = (h * w.x + a * w.y + o * w.z + i * w.w) / (w.x + w.y + w.z + w.w); }
  }
  gl_FragColor = vec4(m, 1.0);
}`;

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error('renderer-photo3d: could not decode a pack image'));
    im.src = src;
  });
}

/**
 * Creates the photo-3D renderer.
 * @param {HTMLElement} container element the canvas is appended to (its size drives the canvas size)
 * @param {{pack: object, pixelRatio?: number, framing?: 'bust'|'face', zoom?: number}} options
 *   pack = default export of a tools/build_photo3d_pack.py pack ({ kind: 'photo3d', ... })
 * @returns {Promise<{render:(pose:object, dt:number)=>void, resize:()=>void, dispose:()=>void,
 *   setFraming:(f:{zoom?:number, faceY?:number})=>void,
 *   capabilities:{kind:'photo3d', expressions:string[], visemes:string[], gestures:false}}>}
 */
export async function createRenderer(container, options = {}) {
  const pack = options.pack;
  if (!pack || pack.kind !== 'photo3d' || !pack.mesh) throw new Error('renderer-photo3d: options.pack must be a photo3d pack');
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', (options.appearance && options.appearance.name) || pack.name || 'avatar');
  const gl = canvas.getContext('webgl', { antialias: true, alpha: false, premultipliedAlpha: false, preserveDrawingBuffer: !!options.preserveDrawingBuffer });
  if (!gl) throw new Error('renderer-photo3d: WebGL is not available');
  if (getComputedStyle(container).position === 'static') container.style.position = 'relative';
  container.appendChild(canvas);

  // ---- program
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('renderer-photo3d: ' + gl.getShaderInfoLog(s)); return s; };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('renderer-photo3d: ' + gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  const U = {}; for (const n of ['uExpr', 'uVis', 'uBlink', 'uRot', 'uPivot', 'uView', 'uSize', 'uCrop', 'uBody', 'uFace']) U[n] = gl.getUniformLocation(prog, n);

  // ---- geometry: expand the indexed mesh so "inside the mouth" can be a per-triangle flag
  const M = pack.mesh, nT = M.tris.length / 3, nV = nT * 3, STRIDE = 21;
  const zero = new Array(M.xy.length).fill(0);
  const D = TARGETS.map((k) => (M.deltas && M.deltas[k]) || zero);
  const buf = new Float32Array(nV * STRIDE);
  for (let t = 0, o = 0; t < nT; t++) {
    for (let c = 0; c < 3; c++, o += STRIDE) {
      const i = M.tris[t * 3 + c];
      buf[o] = M.xy[i * 2]; buf[o + 1] = M.xy[i * 2 + 1]; buf[o + 2] = M.z[i]; buf[o + 3] = M.masks.head[i];
      buf[o + 4] = M.masks.mouth[i]; buf[o + 5] = M.masks.eyeL[i]; buf[o + 6] = M.masks.eyeR[i]; buf[o + 7] = M.masks.face[i];
      for (let k = 0; k < 6; k++) { buf[o + 8 + k * 2] = D[k][i * 2]; buf[o + 9 + k * 2] = D[k][i * 2 + 1]; }
      buf[o + 20] = M.inner[t] ? 1 : 0;
    }
  }
  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, buf, gl.STATIC_DRAW);
  const attr = (name, size, off) => { const l = gl.getAttribLocation(prog, name); if (l < 0) return; gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, size, gl.FLOAT, false, STRIDE * 4, off * 4); };
  attr('aP', 4, 0); attr('aM', 4, 4); attr('aD1', 4, 8); attr('aD2', 4, 12); attr('aD3', 4, 16); attr('aIn', 1, 20);

  // ---- textures
  const has = TARGETS.map((k) => !!(pack.targets && pack.targets[k]));
  const images = await Promise.all([loadImage(pack.base), ...TARGETS.map((k, i) => (has[i] ? loadImage(pack.targets[k]) : null))]);
  const textures = images.map((im, i) => {
    const tx = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, tx);
    if (im) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, im);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, 1, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, new Uint8Array([128, 128, 128]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(gl.getUniformLocation(prog, 't' + i), i);
    return tx;
  });

  const PW = pack.width, PH = pack.height, LM = pack.landmarks;
  const FOCAL = PW * 4;
  gl.uniform3f(U.uPivot, LM.pivot[0], LM.pivot[1], LM.pivot[2]);
  gl.uniform4f(U.uCrop, pack.crop[0], pack.crop[1], pack.crop[2], pack.crop[3]);
  gl.uniform2f(U.uFace, LM.faceCenter[0], LM.faceCenter[1]);
  gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
  gl.clearColor(0.93, 0.91, 0.87, 1);

  let W = 0, H = 0, disposed = false;
  let zoom = num(options.zoom, options.framing === 'face' ? 2.1 : 1), faceY = options.framing === 'face' ? 0.47 : 0.36;
  const view = { s: 1, ox: 0, oy: 0 };
  function layout() {
    const dpr = Math.min(num(options.pixelRatio, (typeof devicePixelRatio === 'number' && devicePixelRatio) || 1), 3);
    const w = Math.max(1, Math.round(container.clientWidth * dpr)), h = Math.max(1, Math.round(container.clientHeight * dpr));
    if (w !== W || h !== H) { W = canvas.width = w; H = canvas.height = h; }
    gl.viewport(0, 0, W, H);
    // cover the container, then keep the face at a fixed height; never show beyond the picture
    const s = Math.max(W / PW, H / PH) * zoom;
    view.s = s;
    view.ox = clamp(W / 2 - LM.faceCenter[0] * s, W - PW * s, 0);
    view.oy = clamp(H * faceY - LM.faceCenter[1] * s, H - PH * s, 0);
  }
  layout();

  function render(pose) {
    if (disposed) return;
    const p = pose || {}, e = p.expr || {}, m = p.mouth || {}, hd = p.head || {}, bd = p.body || {};
    let aa = c01(m.aa), oh = c01(num(m.oh) + 0.85 * num(m.ou)), ih = c01(num(m.ih) + 0.8 * num(m.ee));
    const sum = aa + oh + ih;
    if (sum > 1) { aa /= sum; oh /= sum; ih /= sum; }
    const speak = Math.min(1, sum * 1.5);
    const happy = has[0] ? c01(num(e.happy) + 0.35 * num(e.relaxed)) : 0;
    const sad = has[1] ? c01(e.sad) * (1 - happy) : 0;
    const narrow = 1 - 0.45 * happy; // a smile already narrows the eyes
    gl.uniform4f(U.uExpr, happy, sad, speak, 0);
    gl.uniform4f(U.uVis, has[2] ? aa : 0, has[3] ? oh : 0, has[4] ? ih : 0, 0);
    gl.uniform2f(U.uBlink, has[5] ? c01(p.blinkL) * narrow : 0, has[5] ? c01(p.blinkR) * narrow : 0);
    // a photo tolerates only small turns before the flat hair and ears give the trick away
    const yaw = clamp((num(hd.yaw) + 0.4 * num(bd.yaw)) * 0.55, -0.17, 0.17);
    const pitch = clamp((num(hd.pitch) + 0.3 * num(bd.lean)) * 0.5, -0.12, 0.12);
    const roll = clamp((num(hd.roll) + 0.5 * num(bd.roll)) * 0.6, -0.1, 0.1);
    gl.uniform3f(U.uRot, yaw, pitch, roll);
    gl.uniform3f(U.uBody, 0, -(num(bd.bounce) * 0.004 + c01(p.breath) * 0.0022) * PH, 1 + c01(p.breath) * 0.0035);
    gl.uniform4f(U.uView, view.s, view.ox, view.oy, FOCAL);
    gl.uniform4f(U.uSize, PW, PH, W, H);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, nV);
  }

  return {
    render,
    resize: () => { if (!disposed) layout(); },
    /** Zoom in on the face: zoom 1 = the whole picture covers the view, faceY = height of the face centre (0 top .. 1 bottom). */
    setFraming(f = {}) { if (f.zoom) zoom = clamp(f.zoom, 1, 4); if (typeof f.faceY === 'number') faceY = clamp(f.faceY, 0.1, 0.9); layout(); },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const t of textures) gl.deleteTexture(t);
      gl.deleteBuffer(vbo); gl.deleteProgram(prog);
      const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
      canvas.remove();
    },
    canvas,
    capabilities: { kind: 'photo3d', expressions: ['happy', 'sad', 'relaxed'].filter((k, i) => (i === 2 ? has[0] : has[i])), visemes: ['aa', 'ih', 'ou', 'ee', 'oh'], gestures: false },
  };
}
