// Splat renderer: a furry animal made of 3D Gaussians, visible from every side.
// The Gaussians come from one picture (tools/splat/). The rig is a handful of landmarks: the shader turns the head,
// opens the mouth, closes the eyes and moves the ears by bending the Gaussians themselves.
// Same contract as the other renderers: render(pose, dt), no own rAF loop, no fetch. WebGL 2, no dependencies.

import { measure, dress } from './outfit.js';

const num = (v, d = 0) => (typeof v === 'number' && v === v ? v : d);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const c01 = (v) => clamp(num(v), 0, 1);
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** How far the mouth opens and how round it is, 0..1. Pure, so that it can be tested without WebGL. */
export function mouthOf(pose = {}) {
  const m = pose.mouth || {}, e = pose.expr || {};
  const open = c01(m.aa) + 0.62 * c01(m.oh) + 0.5 * c01(m.ee) + 0.28 * c01(m.ih) + 0.26 * c01(m.ou) + 0.22 * c01(e.surprised);
  return { open: Math.min(1, open), round: Math.min(1, c01(m.ou) + 0.7 * c01(m.oh)), smile: clamp(c01(e.happy) + 0.45 * c01(e.relaxed) - 0.6 * c01(e.sad) - 0.5 * c01(e.angry), -1, 1) };
}

/** base64 -> typed array */
function decode(text, Type) {
  const s = atob(text), bytes = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
  return new Type(bytes.buffer);
}

const VS = `precision highp float;precision highp int;precision highp usampler2D;
in vec2 q;in uint id;uniform usampler2D D;uniform mat4 V;uniform vec2 focal,view;uniform float near;
uniform vec3 neck,eyeL,eyeR,mouth,earL,earR;uniform vec4 neckR;uniform vec3 eyeS,mouthS;uniform float earS,curve;
uniform vec3 head;uniform vec3 body;uniform vec2 blink;uniform vec3 jaw;uniform vec2 ears;uniform vec3 mood;uniform float breath;
out vec2 v;out vec4 c;
float ss(float a,float b,float x){float t=clamp((x-a)/(b-a),0.,1.);return t*t*(3.-2.*t);}
float sq(float x){return x*x;}
mat3 rx(float a){float s=sin(a),k=cos(a);return mat3(1,0,0,0,k,s,0,-s,k);}
mat3 ry(float a){float s=sin(a),k=cos(a);return mat3(k,0,-s,0,1,0,s,0,k);}
mat3 rz(float a){float s=sin(a),k=cos(a);return mat3(k,s,0,-s,k,0,0,0,1);}
void lid(vec3 p,vec3 e,vec3 skin,float shut,inout vec3 col){
 vec2 d=(p.xy-e.xy)/eyeS.xy;float r=dot(d,d),edge=mix(1.3,-.55+.3*d.x*d.x,shut),cover=ss(edge-.1,edge+.1,d.y)*ss(1.75,1.1,r);
 float low=mix(-1.4,-.42-.55*d.x*d.x,mood.z);cover=max(cover,ss(low+.1,low-.1,d.y)*ss(1.75,1.1,r)*step(.01,mood.z)); // a happy eye is narrowed from below
 float line=exp(-sq((d.y-edge)/.16))*ss(.05,.3,shut)*ss(1.25,.7,abs(d.x));
 col=mix(mix(col,skin,cover),vec3(.07,.05,.045),line*.8);}
void main(){ivec2 t=ivec2(int(id&1023u)*2,int(id>>10u));uvec4 a=texelFetch(D,t,0),b=texelFetch(D,t+ivec2(1,0),0);
 vec3 p=uintBitsToFloat(a.xyz);c=vec4(uvec4(a.w,a.w>>8u,a.w>>16u,a.w>>24u)&255u)/255.;
 vec2 u=unpackHalf2x16(b.x),w=unpackHalf2x16(b.y),x=unpackHalf2x16(b.z);
 mat3 S=mat3(u.x,u.y,w.x,u.y,w.y,x.x,w.x,x.x,x.y)/1024.;
 // eyelids: each Gaussian of the eye carries the colour of the fur around it, and takes it from the top down
 uint part=b.w&255u;vec3 fur=vec3(uvec3(b.w>>8u,b.w>>16u,b.w>>24u)&255u)/255.;
 if(part==2u)lid(p,eyeL,fur,blink.x,c.rgb);if(part==3u)lid(p,eyeR,fur,blink.y,c.rgb);
 // mouth: what is below the lip line drops like a jaw, less and less towards its hinge; the corners follow the mood
 bool worn=part>3u;vec3 m=(p-mouth)/mouthS;float wide=ss(1.,.3,abs(m.x)),line=curve*m.x*m.x,hinge=ss(-1.,0.,m.z),drop=jaw.x*.9;
 if(part==1u){ // the inside fills exactly the gap that opens; it was stored as a unit square
  float o=ss(.05,.25,jaw.x);c.a*=o;p.y=mouth.y+mouthS.y*(line-m.y*drop*wide);
 }else if(!worn){
  float low=step(m.y,line)*ss(-3.2,-1.4,m.y)*wide*hinge,up=step(line,m.y)*ss(1.,.1,m.y)*wide*hinge;
  p.y-=mouthS.y*(low*drop-up*jaw.x*.06);
  p.x=mix(p.x,mouth.x+(p.x-mouth.x)*(1.-.2*jaw.y),max(low,up));
  float corner=exp(-sq((abs(m.x)-.8)/.35))*exp(-m.y*m.y*1.6)*hinge;p.y+=mouthS.y*.3*jaw.z*corner;
 }
 // brows and cheeks
 vec3 bl=(p-eyeL)/eyeS,br=(p-eyeR)/eyeS;float bw=exp(-dot(bl.xy-vec2(0,1.7),bl.xy-vec2(0,1.7)))+exp(-dot(br.xy-vec2(0,1.7),br.xy-vec2(0,1.7)));p.y+=eyeS.y*.4*mood.x*bw*step(neck.z-.5,p.z)*float(!worn);
 // ears
 float el=ss(earS,earS*.45,distance(p,earL)),er=ss(earS,earS*.45,distance(p,earR));
 mat3 R=mat3(1);if(el>0.&&!worn){vec3 o=earL-vec3(0,earS*.6,0);mat3 r=rz(ears.x*el);p=o+r*(p-o);R=r;}
 if(er>0.&&!worn){vec3 o=earR-vec3(0,earS*.6,0);mat3 r=rz(ears.y*er);p=o+r*(p-o);R=r;}
 // breathing, then the head on the neck, then the whole body
 float h=ss(neckR.x,neckR.y,p.y+neckR.z*(p.z-neck.z));if(part==5u)h=1.;if(part==6u)h=0.; // things on the head turn with it as one piece, things in the hands do not
 p.xz=neck.xz+(p.xz-neck.xz)*(1.+breath*.018*(1.-h)*ss(neckR.w,neckR.x,p.y));
 mat3 H=ry(head.x*h)*rx(head.y*h)*rz(-head.z*h);p=neck+H*(p-neck);R=H*R;
 float up2=clamp((p.y-neckR.w)/(neck.y-neckR.w),0.,1.2);mat3 B=ry(body.x*up2)*rx(body.y*up2)*rz(-body.z*up2);vec3 f=vec3(neck.x,neckR.w,neck.z);p=f+B*(p-f);R=B*R;p.y+=mood.y;
 mat3 VR=mat3(V)*R;S=VR*S*transpose(VR);vec3 e=(V*vec4(p,1)).xyz;
 if(-e.z<near||c.a<.004){gl_Position=vec4(0,0,2,1);return;}
 float iz=1./-e.z;mat3 J=mat3(focal.x*iz,0,0,0,focal.y*iz,0,focal.x*e.x*iz*iz,focal.y*e.y*iz*iz,0);
 mat3 K=J*S*transpose(J);float A=K[0][0]+.12,Bc=K[0][1],C=K[1][1]+.12;
 float mid=.5*(A+C),rad=length(vec2(.5*(A-C),Bc)),l1=mid+rad,l2=max(mid-rad,.05);
 vec2 dir=abs(Bc)<1e-6?(A>=C?vec2(1,0):vec2(0,1)):normalize(vec2(Bc,l1-A));
 vec2 ax=min(sqrt(2.*l1),600.)*dir,ay=min(sqrt(2.*l2),600.)*vec2(dir.y,-dir.x);
 vec2 ctr=vec2(focal.x*e.x,focal.y*e.y)*iz;v=q;gl_Position=vec4((ctr+q.x*ax+q.y*ay)*2./view,0,1);}`;
const FS = 'precision highp float;in vec2 v;in vec4 c;out vec4 o;void main(){float a=-dot(v,v);if(a<-4.)discard;float b=exp(a)*c.a;o=vec4(c.rgb*b,b);}';

function program(gl, vs, fs) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, '#version 300 es\n' + src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('splat shader: ' + gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('splat program: ' + gl.getProgramInfoLog(p));
  return p;
}

export async function createRenderer(container, options = {}) {
  const pack = options.pack, r = pack.rig, own = pack.count;
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:pan-y';
  container.appendChild(canvas);
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: !!options.preserveDrawingBuffer });
  if (!gl) { canvas.remove(); throw new Error('WebGL 2 is not available'); }

  const data = decode(pack.data, Uint32Array);
  let n = own, tall = 0, P, order, depth, key, body = null; const count = new Uint32Array(65537);
  /** Puts the animal and what it wears into the arrays and textures that are drawn. */
  function fill(worn) {
    n = own + (worn ? worn.count : 0);
    const rows = Math.ceil(n / 1024), texels = new Uint32Array(rows * 2048 * 4), at = new Float32Array(texels.buffer);
    texels.set(data); if (worn) { texels.set(worn.data, own * 8); for (let i = 0; i < own; i++) if (worn.hide[i]) texels[i * 8 + 3] &= 0xffffff; }
    tall = 0; for (let i = own; i < n; i++) tall = Math.max(tall, at[i * 8 + 1]);
    P = new Float32Array(n * 4); order = new Uint32Array(n); depth = new Float32Array(n); key = new Uint16Array(n); // position and head weight, for sorting
    for (let i = 0; i < n; i++) {
      const x = at[i * 8], y = at[i * 8 + 1], z = at[i * 8 + 2], part = texels[i * 8 + 7] & 255;
      P[i * 4] = x; P[i * 4 + 1] = y; P[i * 4 + 2] = z;
      P[i * 4 + 3] = part === 5 ? 1 : part === 6 ? 0 : smooth(r.neckRange[0], r.neckRange[1], y + r.neckRange[2] * (z - r.neck[2]));
    }
    gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32UI, 2048, rows, 0, gl.RGBA_INTEGER, gl.UNSIGNED_INT, texels);
    gl.bindBuffer(gl.ARRAY_BUFFER, ids); gl.bufferData(gl.ARRAY_BUFFER, order.byteLength, gl.DYNAMIC_DRAW);
  }
  const prog = program(gl, VS, FS), U = {};
  for (let i = 0, k = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS); i < k; i++) { const u = gl.getActiveUniform(prog, i); U[u.name] = gl.getUniformLocation(prog, u.name); }
  const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
  const quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-2, -2, 2, -2, -2, 2, 2, 2]), gl.STATIC_DRAW);
  let loc = gl.getAttribLocation(prog, 'q'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const ids = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, ids);
  loc = gl.getAttribLocation(prog, 'id'); gl.enableVertexAttribArray(loc); gl.vertexAttribIPointer(loc, 1, gl.UNSIGNED_INT, 0, 0); gl.vertexAttribDivisor(loc, 1);
  fill(null);

  function sort(zx, zy, zz, hx, hy, hz, ho) { // back to front along the view, head and body blended by weight
    let lo = Infinity, hi = -Infinity;
    for (let i = 0, j = 0; i < n; i++, j += 4) {
      const x = P[j], y = P[j + 1], z = P[j + 2], w = P[j + 3], a = zx * x + zy * y + zz * z;
      const d = depth[i] = w > 0 ? a + w * (hx * x + hy * y + hz * z + ho - a) : a;
      if (d < lo) lo = d; if (d > hi) hi = d;
    }
    const k = 65535 / Math.max(1e-6, hi - lo); count.fill(0);
    for (let i = 0; i < n; i++) { key[i] = (depth[i] - lo) * k; count[key[i] + 1]++; }
    for (let i = 0; i < 65536; i++) count[i + 1] += count[i];
    for (let i = 0; i < n; i++) order[count[key[i]]++] = i;
  }

  let W = 0, H = 0, disposed = false, orbit = num(options.orbit), pitch = num(options.orbitPitch, 0.04), drag = null, earPhase = 0, lift = 0;
  function layout() {
    const ratio = Math.min(options.pixelRatio || globalThis.devicePixelRatio || 1, 2);
    W = Math.max(1, Math.round((container.clientWidth || 1) * ratio)); H = Math.max(1, Math.round((container.clientHeight || 1) * ratio));
    canvas.width = W; canvas.height = H;
  }
  layout();
  // drag sideways to walk around the animal
  const down = (e) => { drag = { x: e.clientX, from: orbit }; canvas.setPointerCapture?.(e.pointerId); };
  const move = (e) => { if (drag) orbit = drag.from - (e.clientX - drag.x) * 0.011; };
  const up = () => { drag = null; };
  canvas.addEventListener('pointerdown', down); canvas.addEventListener('pointermove', move); canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);

  // framing 'face' comes close to the head; otherwise the whole animal is in view
  const face = options.framing === 'face', cam = { centre: face ? [r.neck[0], (r.eyeL[1] + r.mouth[1]) / 2, r.neck[2]] : r.centre || [0, 0.47, 0], size: face ? (r.earL[1] - r.neck[1]) * 1.9 : r.size || 1.3 };
  function render(pose = {}, dt = 0) {
    if (disposed || gl.isContextLost()) return;
    const hd = pose.head || {}, bd = pose.body || {}, e = pose.expr || {}, m = mouthOf(pose);
    const yaw = num(hd.yaw) + num(pose.gazeX) * 0.16, tilt = num(hd.pitch) - num(pose.gazeY) * 0.1, roll = num(hd.roll) * 1.3;
    const sy = Math.sin(orbit), cy = Math.cos(orbit), sp = Math.sin(pitch), cp = Math.cos(pitch);
    const zoom = num(options.zoom, 1), fov = 0.42, fit = Math.min(1, W / H * 1.15), half = cam.size / 2 / zoom / fit, over = face ? 0 : Math.max(0, tall + 0.04 - cam.centre[1] - half); // a tall hat or an umbrella: step back until it fits, feet in place
    const dist = (half + over / 2) / Math.tan(fov / 2), cx = cam.centre[0], cyy = cam.centre[1] + over / 2, cz = cam.centre[2];
    // view: orbit about y, then pitch, looking along -z
    const X = [cy, 0, -sy], Z = [sy * cp, sp, cy * cp], Y = [-sy * sp, cp, -cy * sp];
    const o = (a) => -(a[0] * cx + a[1] * cyy + a[2] * cz);
    const V = [X[0], Y[0], Z[0], 0, X[1], Y[1], Z[1], 0, X[2], Y[2], Z[2], 0, o(X), o(Y), o(Z) - dist, 1];
    // head turn seen from the view direction, for sorting only (roll left out)
    const a = Math.sin(yaw), b = Math.cos(yaw), s = Math.sin(tilt), c = Math.cos(tilt);
    const h1 = [Z[0] * b - Z[2] * a, Z[1], Z[0] * a + Z[2] * b], hh = [h1[0], h1[1] * c + h1[2] * s, -h1[1] * s + h1[2] * c], nk = r.neck;
    sort(Z[0], Z[1], Z[2], hh[0], hh[1], hh[2], Z[0] * nk[0] + Z[1] * nk[1] + Z[2] * nk[2] - (hh[0] * nk[0] + hh[1] * nk[1] + hh[2] * nk[2]));

    earPhase += dt; const flick = Math.max(0, Math.sin(earPhase * 1.7) - 0.96) * 6 * Math.sin(earPhase * 32);
    const droop = 0.3 * c01(e.sad) + 0.22 * c01(e.angry) - 0.12 * c01(e.surprised) - 0.05 * c01(e.happy);
    lift = num(bd.bounce) * 0.02;
    gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(prog); gl.bindVertexArray(vao); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.bindBuffer(gl.ARRAY_BUFFER, ids); gl.bufferSubData(gl.ARRAY_BUFFER, 0, order);
    gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const f = H / (2 * Math.tan(fov / 2)), squint = 0.08 * c01(e.happy);
    gl.uniformMatrix4fv(U.V, false, V); gl.uniform2f(U.focal, f, f); gl.uniform2f(U.view, W, H); gl.uniform1f(U.near, 0.05);
    for (const k of ['neck', 'eyeL', 'eyeR', 'mouth', 'earL', 'earR']) gl.uniform3fv(U[k], r[k]);
    gl.uniform4fv(U.neckR, r.neckRange); gl.uniform3fv(U.eyeS, r.eyeSize); gl.uniform3fv(U.mouthS, r.mouthSize); gl.uniform1f(U.earS, r.earSize); gl.uniform1f(U.curve, num(r.mouthCurve, 0.2));
    gl.uniform3f(U.head, yaw, tilt, roll); gl.uniform3f(U.body, num(bd.yaw) * 0.6, num(bd.lean) * 0.5, num(bd.roll));
    gl.uniform2f(U.blink, Math.max(c01(pose.blinkL), squint), Math.max(c01(pose.blinkR), squint));
    gl.uniform3f(U.jaw, m.open, m.round, m.smile); gl.uniform2f(U.ears, droop + flick, -droop - flick * 0.4);
    gl.uniform3f(U.mood, c01(e.surprised) + 0.5 * c01(e.happy) + 0.3 * c01(e.sad) - c01(e.angry), lift, c01(e.happy)); gl.uniform1f(U.breath, c01(pose.breath));
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
  }
  return {
    canvas, render,
    /** Sizes and places of this animal in head widths, for whoever writes an outfit. */
    measures: () => (body ||= measure(pack, data)).size,
    /** Dress the animal: {items: [{name, parts: [...]}]}, see outfit-guide.js. null takes everything off. @returns {string[]} what was not understood */
    setOutfit(outfit) {
      if (disposed) return [];
      const worn = outfit ? dress(pack, data, body ||= measure(pack, data), outfit) : null;
      fill(worn); return worn ? worn.notes : [];
    },
    resize: () => { if (!disposed) layout(); },
    /** Walk around: radians about the vertical axis. 0 = from the front. */
    setOrbit: (v, p) => { orbit = num(v); pitch = num(p, pitch); },
    dispose() {
      if (disposed) return;
      disposed = true;
      canvas.removeEventListener('pointerdown', down); canvas.removeEventListener('pointermove', move); canvas.removeEventListener('pointerup', up); canvas.removeEventListener('pointercancel', up);
      gl.getExtension('WEBGL_lose_context')?.loseContext(); canvas.remove();
    },
    capabilities: { kind: 'splat', expressions: ['happy', 'angry', 'sad', 'surprised', 'relaxed'], visemes: ['aa', 'ih', 'ou', 'ee', 'oh'], gestures: false },
  };
}
