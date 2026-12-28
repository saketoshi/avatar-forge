// Head-3D renderer: one photo-like picture on a parametric 3D head (GNM), with real eyeballs, teeth and tongue.
// The face opens its mouth, blinks and smiles by moving the geometry, so no picture other than the first is needed.
// Hair and clothes are a relief cut from the same picture. Same contract as the other renderers: render(pose, dt),
// no own rAF loop, no fetch. Packs come from tools/head3d/make_head.py. WebGL 2, no dependencies.

const num = (v, d = 0) => (typeof v === 'number' && v === v ? v : d);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const c01 = (v) => clamp(num(v), 0, 1);

const both = (n, v) => ({ [n + '_l']: v, [n + '_r']: v });
const lips = (n, v) => ({ [n + '_lb']: v, [n + '_lt']: v, [n + '_rb']: v, [n + '_rt']: v });
/** Pose key -> weights of the head's own blendshapes (OpenXR names). */
export const VISEME_SHAPES = {
  aa: { jaw_drop: 0.46, ...both('upper_lip_raiser', 0.12), ...both('lip_corner_puller', 0.1) },
  ih: { jaw_drop: 0.16, ...both('lip_stretcher', 0.3), ...both('lower_lip_depressor', 0.08), ...both('upper_lip_raiser', 0.16) },
  ou: { jaw_drop: 0.14, ...both('lip_pucker', 0.6), ...lips('lip_funneler', 0.2) },
  ee: { jaw_drop: 0.34, ...both('lip_stretcher', 0.25), ...both('lower_lip_depressor', 0.05), ...both('upper_lip_raiser', 0.16) },
  oh: { jaw_drop: 0.42, ...both('lip_pucker', 0.35), ...lips('lip_funneler', 0.35) },
};
export const EXPRESSION_SHAPES = {
  happy: { ...both('lip_corner_puller', 0.6), ...both('cheek_raiser', 0.45), ...both('lid_tightener', 0.12) },
  relaxed: { ...both('lip_corner_puller', 0.28), ...both('cheek_raiser', 0.15) },
  sad: { ...both('inner_brow_raiser', 0.5), ...both('lip_corner_depressor', 0.25), ...both('brow_lowerer', 0.12) },
  angry: { ...both('brow_lowerer', 0.6), ...both('lid_tightener', 0.3), ...both('lip_pressor', 0.3) },
  surprised: { ...both('inner_brow_raiser', 0.6), ...both('outer_brow_raiser', 0.6), ...both('upper_lid_raiser', 0.5), jaw_drop: 0.1 },
};

/** Blendshape weights for a pose. Pure, so that it can be tested without WebGL. */
export function weightsOf(pose = {}) {
  const w = {};
  const add = (shapes, k) => { if (k > 0) for (const n in shapes) w[n] = (w[n] || 0) + shapes[n] * k; };
  const m = pose.mouth || {}, e = pose.expr || {};
  const sum = Object.keys(VISEME_SHAPES).reduce((s, k) => s + c01(m[k]), 0), over = sum > 1 ? 1 / sum : 1;
  for (const k in VISEME_SHAPES) add(VISEME_SHAPES[k], c01(m[k]) * over);
  for (const k in EXPRESSION_SHAPES) add(EXPRESSION_SHAPES[k], c01(e[k]) * (k === 'surprised' || k === 'happy' ? 1 - 0.3 * Math.min(1, sum) : 1));
  const narrow = 1 - 0.2 * c01(e.happy);
  add({ eyes_closed_l: 1 }, c01(pose.blinkL) * narrow);
  add({ eyes_closed_r: 1 }, c01(pose.blinkR) * narrow);
  for (const n in w) w[n] = Math.min(1, w[n]);
  return w;
}

const HEAD_VS = `in vec3 pos;in vec2 uv;in vec4 sw;in float w;in vec3 fill;in float kind;in vec2 euv;in vec3 nrm;
uniform mat4 B[4],PV;out vec2 vuv,ve;out float vw,vk,vz;out vec3 vf,vn;
void main(){mat4 m=B[0]*sw.x+B[1]*sw.y+B[2]*sw.z+B[3]*sw.w;vec4 p=m*vec4(pos,1);vn=mat3(m)*nrm;vuv=uv;ve=euv;vw=w;vk=kind;vf=fill;vz=pos.z;gl_Position=PV*p;
// keep teeth and tongue behind the lips where the two surfaces touch
if(kind>.5&&kind<1.5)gl_Position.z+=.004*gl_Position.w;}`;
const HEAD_FS = `in vec2 vuv,ve;in float vw,vk,vz;in vec3 vf,vn;uniform sampler2D tex,e0,e1;uniform float lipz;out vec4 o;
void main(){vec3 c;
if(vk>1.5)c=(vk>2.5?texture(e1,ve):texture(e0,ve)).rgb;
else if(vk>.5){float deep=clamp((lipz-vz)/.045,0.,1.),l=.55+.45*abs(normalize(vn).z),tooth=step(.62,vf.g);l=mix(l,.86+.14*l,tooth);c=vf*l*mix(mix(.75,.12,pow(deep,.7)),mix(1.,.45,deep),tooth);c*=mix(vec3(1),vec3(1.,.95,.88),tooth);}
else c=mix(vf,texture(tex,vuv).rgb,smoothstep(0.,1.,vw));
o=vec4(c,1);}`;
const CUT_VS = 'in vec3 pos;in vec2 uv;in float w;uniform mat4 B[4],PV;out vec2 vuv;void main(){vuv=uv;gl_Position=PV*mix(vec4(pos,1),B[1]*vec4(pos,1),w);}';
const CUT_FS = 'in vec2 vuv;uniform sampler2D tex;uniform float solid;out vec4 o;void main(){vec4 c=texture(tex,vuv);if(solid>0.?c.a<.9:(c.a<.02||c.a>=.9))discard;o=c;}';
const BACK_VS = 'in vec2 pos;out vec2 v;void main(){v=pos*.5+.5;gl_Position=vec4(pos,.9999,1);}';
const BACK_FS = 'in vec2 v;uniform sampler2D tex;uniform vec4 r;out vec4 o;void main(){o=vec4(texture(tex,clamp(r.xy+vec2(v.x,1.-v.y)*r.zw,0.,1.)).rgb,1);}';

function decode(text, Type) {
  const s = atob(text), bytes = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
  return new Type(bytes.buffer);
}

const multiply = (a, b) => {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
};
/** Rotation by x, y, z about the point j. */
function about(j, x, y, z) {
  const a = Math.cos(x), b = Math.sin(x), c = Math.cos(y), d = Math.sin(y), e = Math.cos(z), f = Math.sin(z);
  const m = [c * e, a * f + b * d * e, b * f - a * d * e, 0, -c * f, a * e - b * d * f, b * e + a * d * f, 0, d, -b * c, a * c, 0, 0, 0, 0, 1];
  for (let r = 0; r < 3; r++) m[12 + r] = j[r] - (m[r] * j[0] + m[4 + r] * j[1] + m[8 + r] * j[2]);
  return new Float32Array(m);
}

/**
 * @param {HTMLElement} container
 * @param {{pack: object, pixelRatio?: number, framing?: 'bust'|'face', zoom?: number}} options pack from tools/head3d/make_head.py
 */
export async function createRenderer(container, options = {}) {
  const pack = options.pack;
  if (!pack || pack.kind !== 'head3d' || !pack.head) throw new Error('renderer-head3d: options.pack must be a head3d pack');
  const images = await Promise.all([pack.base, pack.relief.image, pack.backdrop, ...pack.eyes, ...(pack.plate ? [pack.plate.image] : [])].map((src) => new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error('renderer-head3d: could not decode a pack image'));
    im.src = src;
  })));
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', (options.appearance && options.appearance.name) || pack.name || 'avatar');
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, preserveDrawingBuffer: !!options.preserveDrawingBuffer });
  if (!gl) throw new Error('renderer-head3d: WebGL 2 is not available');
  if (getComputedStyle(container).position === 'static') container.style.position = 'relative';
  container.appendChild(canvas);

  const program = (vs, fs) => {
    const p = gl.createProgram(), u = {};
    for (const [type, source] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, `#version 300 es\nprecision highp float;\n${source}`); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('renderer-head3d: ' + gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('renderer-head3d: ' + gl.getProgramInfoLog(p));
    return { p, u: (n) => (n in u ? u[n] : (u[n] = gl.getUniformLocation(p, n))) };
  };
  const headP = program(HEAD_VS, HEAD_FS), cutP = program(CUT_VS, CUT_FS), backP = program(BACK_VS, BACK_FS);
  const buffer = (prog, name, array, size, type = gl.FLOAT, normalized = false, usage = gl.STATIC_DRAW) => {
    const b = gl.createBuffer(), l = gl.getAttribLocation(prog.p, name);
    gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, array, usage);
    if (l >= 0) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, size, type, normalized, 0, 0); }
    return b;
  };
  const indices = (array) => { gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, array, gl.STATIC_DRAW); return array.length; };
  const vao = (fill) => { const v = gl.createVertexArray(); gl.bindVertexArray(v); const r = fill(); return { v, ...r }; };

  const H = pack.head, rest = decode(H.pos, Float32Array), pos = rest.slice();
  const morphs = Object.fromEntries(H.morphs.map((m) => [m.name, { at: decode(m.i, Uint16Array), by: decode(m.d, Int16Array), s: m.s }]));
  const head = vao(() => {
    const live = buffer(headP, 'pos', pos, 3, gl.FLOAT, false, gl.DYNAMIC_DRAW);
    buffer(headP, 'uv', decode(H.uv, Float32Array), 2); buffer(headP, 'sw', decode(H.skin, Float32Array), 4); buffer(headP, 'w', decode(H.seen, Float32Array), 1);
    buffer(headP, 'fill', decode(H.fill, Uint8Array), 3, gl.UNSIGNED_BYTE, true); buffer(headP, 'kind', decode(H.part, Uint8Array), 1, gl.UNSIGNED_BYTE);
    buffer(headP, 'euv', decode(H.eyeuv, Float32Array), 2); buffer(headP, 'nrm', decode(H.normal, Float32Array), 3);
    return { live, n: indices(decode(H.tri, Uint16Array)) };
  });
  const cutout = (c) => vao(() => {
    buffer(cutP, 'pos', decode(c.pos, Float32Array), 3); buffer(cutP, 'uv', decode(c.uv, Float32Array), 2); buffer(cutP, 'w', decode(c.w, Float32Array), 1);
    return { n: indices(decode(c.tri, Uint32Array)) };
  });
  const layers = [...(pack.plate ? [cutout(pack.plate)] : []), cutout(pack.relief)];
  const back = vao(() => { buffer(backP, 'pos', new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), 2); return {}; });
  const texture = (im) => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  };
  const [photo, reliefT, backT, eye0, eye1, plateT] = images.map(texture);
  const layerT = pack.plate ? [plateT, reliefT] : [reliefT];

  let W = 0, HT = 0, disposed = false;
  let zoom = num(options.zoom, options.framing === 'face' ? 1.8 : 1), faceY = 0.42;
  function layout() {
    const dpr = Math.min(num(options.pixelRatio, (typeof devicePixelRatio === 'number' && devicePixelRatio) || 1), 3);
    W = canvas.width = Math.max(1, Math.round(container.clientWidth * dpr)); HT = canvas.height = Math.max(1, Math.round(container.clientHeight * dpr));
  }
  layout();

  const bind = (prog, name, unit, t) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(prog.u(name), unit); };
  function deform(weights) {
    pos.set(rest);
    for (const n in weights) {
      const m = morphs[n], s = m ? m.s * weights[n] : 0;
      if (!s) continue;
      for (let k = 0, d = 0; k < m.at.length; k++) { const i = m.at[k] * 3; pos[i] += m.by[d++] * s; pos[i + 1] += m.by[d++] * s; pos[i + 2] += m.by[d++] * s; }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, head.live); gl.bufferSubData(gl.ARRAY_BUFFER, 0, pos);
  }

  function render(pose) {
    if (disposed || gl.isContextLost()) return;
    const p = pose || {}, hd = p.head || {}, bd = p.body || {}, breath = c01(p.breath);
    deform(weightsOf(p));
    // one picture knows nothing of the back of the head, so the turn stays small
    const yaw = clamp((num(hd.yaw) + 0.4 * num(bd.yaw)) * 0.7, -0.12, 0.12), pitch = clamp((num(hd.pitch) + 0.3 * num(bd.lean)) * 0.6, -0.16, 0.16), roll = -clamp((num(hd.roll) + 0.5 * num(bd.roll)) * 0.7, -0.14, 0.14);
    const J = H.joints, neck = about(J[0], pitch * 0.35, yaw * 0.35, roll * 0.35), skull = multiply(neck, about(J[1], pitch * 0.65, yaw * 0.65, roll * 0.65));
    const gx = clamp(num(p.gazeX), -1, 1) * 0.2, gy = -clamp(num(p.gazeY), -1, 1) * 0.12;
    const bones = new Float32Array(64);
    [neck, skull, multiply(skull, about(J[2], gy, gx, 0)), multiply(skull, about(J[3], gy, gx, 0))].forEach((m, i) => bones.set(m, i * 16));

    // the camera that took the picture, cropped to cover the view
    const { f, c } = pack.camera, PW = pack.width, PH = pack.height, wide = W / HT, own = PW / PH;
    const sx = (wide > own ? 1 : wide / own) / zoom, sy = (wide > own ? own / wide : 1) / zoom, face = pack.landmarks.faceCenter;
    const left = clamp(face[0] / PW - sx / 2, 0, 1 - sx), top = clamp(face[1] / PH - sy * faceY, 0, 1 - sy);
    const x0 = (left * PW - c[0]) / f[0], x1 = ((left + sx) * PW - c[0]) / f[0], y0 = -(top * PH - c[1]) / f[1], y1 = -((top + sy) * PH - c[1]) / f[1], near = 0.05, far = 3;
    const eye = new Float32Array([2 / (x1 - x0), 0, 0, 0, 0, 2 / (y0 - y1), 0, 0, (x1 + x0) / (x1 - x0), (y0 + y1) / (y0 - y1), -(far + near) / (far - near), -1, 0, 0, (-2 * far * near) / (far - near), 0]);
    // breathing and bouncing move the whole person a few millimetres
    const rise = breath * 0.0012 + num(bd.bounce) * 0.002;
    const view = multiply(eye, new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, rise, 0, 1]));

    gl.viewport(0, 0, W, HT); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(backP.p); gl.bindVertexArray(back.v); bind(backP, 'tex', 0, backT); gl.uniform4f(backP.u('r'), left, top, sx, sy); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.enable(gl.DEPTH_TEST);
    gl.useProgram(headP.p); gl.bindVertexArray(head.v);
    gl.uniformMatrix4fv(headP.u('B'), false, bones); gl.uniformMatrix4fv(headP.u('PV'), false, view); gl.uniform1f(headP.u('lipz'), H.lipz);
    bind(headP, 'tex', 0, photo); bind(headP, 'e0', 1, eye0); bind(headP, 'e1', 2, eye1);
    gl.drawElements(gl.TRIANGLES, head.n, gl.UNSIGNED_SHORT, 0);
    gl.useProgram(cutP.p); gl.uniformMatrix4fv(cutP.u('B'), false, bones); gl.uniformMatrix4fv(cutP.u('PV'), false, view);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    for (const solid of [1, 0]) {
      gl.uniform1f(cutP.u('solid'), solid);
      if (!solid) { gl.enable(gl.BLEND); gl.depthMask(false); }
      layers.forEach((l, i) => { gl.bindVertexArray(l.v); bind(cutP, 'tex', 0, layerT[i]); gl.drawElements(gl.TRIANGLES, l.n, gl.UNSIGNED_INT, 0); });
    }
    gl.depthMask(true); gl.bindVertexArray(null);
  }

  return {
    render,
    resize: () => { if (!disposed) layout(); },
    setFraming(o = {}) { if (o.zoom) zoom = clamp(o.zoom, 1, 4); if (typeof o.faceY === 'number') faceY = clamp(o.faceY, 0.1, 0.9); },
    dispose() {
      if (disposed) return;
      disposed = true;
      const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
      canvas.remove();
    },
    canvas,
    capabilities: { kind: 'head3d', expressions: Object.keys(EXPRESSION_SHAPES), visemes: Object.keys(VISEME_SHAPES), gestures: false },
  };
}
