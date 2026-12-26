// avatar-view-doll: doll avatar three heads tall (no material; all shapes are made in code)
// createDollAvatarView(container, opts) returns the same operations as avatar-view / avatar-view-vrm.
import * as THREE from 'three';
import { outlineMaterial, addOutline } from './outline.js';
import { toonMaterial } from './toon-shade.js';
import { createTextVisemes, textToMorae } from './kana.js';

export const DOLL_VARIANTS = {
  // A: felt soft toy. Dress, dot eyes, stitched mouth.
  felt: {
    label: 'フェルト人形',
    surface: 'felt',
    bg: ['#fff3ea', '#ffd9cf'],
    skin: '#ffe2cf', hair: '#8a5a3c', outfit: '#ff8f7d', accent: '#fff6e8', shoes: '#b5654f',
    head: [1.08, 0.96, 1.0], body: 'dress', torsoH: 2.2, legLen: 1.25, legGap: 0.3,
    limbR: 0.185, armLen: 0.9, eye: { w: 0.12, h: 0.15, yaw: 0.37, pitch: -0.1, glint: 0.3 },
    hairStyle: 'bob', cheek: '#ff9d9d', mouthPitch: -0.36,
  },
  // B: smooth toy like clay or soft vinyl. Hoodie and shorts.
  clay: {
    label: 'ねんどトイ',
    surface: 'clay',
    bg: ['#eefaf5', '#cdeee4'],
    skin: '#ffd9bd', hair: '#3f3a44', outfit: '#ffd15c', accent: '#4fb8a5', shoes: '#ffffff',
    head: [1.12, 1.0, 1.04], body: 'capsule', torsoH: 1.9, legLen: 1.35, legGap: 0.34,
    limbR: 0.22, armLen: 0.95, eye: { w: 0.14, h: 0.2, yaw: 0.4, pitch: -0.12, glint: 0.42 },
    hairStyle: 'short', cheek: '#ff8f8f', mouthPitch: -0.4,
  },
  // D: Japanese anime style. Two-step shading, outlines, eyes with irises, hair in locks.
  anime: {
    label: 'アニメ調',
    surface: 'toon',
    bg: ['#eaf6ff', '#fff1e6'],
    skin: '#ffe9da', hair: '#6b4636', outfit: '#3f7fc4', accent: '#ffd966', shoes: '#7a4b3a',
    head: [1.14, 1.02, 1.04], body: 'dress', torsoH: 1.55, legLen: 1.05, legGap: 0.3,
    limbR: 0.17, armLen: 0.8, eye: { w: 0.105, h: 0.21, yaw: 0.3, pitch: -0.1, glint: 0.34 }, simpleEye: true,
    hairStyle: 'bob', cheek: '#ff8a8a', mouthPitch: -0.46,
  },
  // E: heartwarming family manga style. Black pen lines, marker-like coloring, a clerk with buns and a visor.
  manga: {
    label: 'すっきり線の人形', surface: 'toon', look: 'B', simpleEye: true,
    shades: 'auto', outline: { screen: true, width: 0.0035 }, // shadow per color, thin lines of constant width on screen
    bg: ['#fffdf8', '#fffaf0'],
    skin: '#ffeadb', hair: '#f08a3c', outfit: '#fff6e6', accent: '#ff9a3d', shoes: '#3a3540',
    head: [1.16, 1.04, 1.06], body: 'dress', torsoH: 1.5, legLen: 1.3, legGap: 0.3,
    limbR: 0.18, armLen: 0.8, eye: { w: 0.135, h: 0.24, yaw: 0.32, pitch: -0.13, glint: 0.42 },
    hairStyle: 'bob', cheek: '#ffb0b0', mouthPitch: -0.46,
  },
  // F: modern style ("thin lines and two-step shading", chosen by the owner). Cap, bob with straight bangs and buns, white long sleeves, fresh green apron, beige trousers.
  modern: {
    label: '細い線と2段の影', surface: 'toon', look: 'M', simpleEye: true, eyeColor: '#4a2e26',
    shades: 'auto', outline: { screen: true, width: 0.0042, color: '#2a2228' },
    bg: ['#ffffff', '#fffdfa'],
    skin: '#fff3ea', hair: '#f29a5e', outfit: '#ffffff', accent: '#9bb88c', shoes: '#ffffff',
    head: [1.12, 1.02, 1.04], body: 'dress', dr: [0.8, 0.2], hem: 0.15, torsoH: 2.1, legLen: 2.15, legGap: 0.36,
    limbR: 0.27, armLen: 1.25, eye: { w: 0.125, h: 0.215, yaw: 0.34, pitch: -0.12, glint: 0.3 },
    hairStyle: 'bob', cheek: '#ffb3a6', mouthPitch: -0.5,
  },
  // C: round body like a crocheted toy. Knit hat, short arms and legs.
  knit: {
    label: 'まるいニット',
    surface: 'knit',
    bg: ['#f1f4ff', '#d5dcfa'],
    skin: '#ffe6d6', hair: '#c98b4a', outfit: '#8fb5f5', accent: '#fff2c9', shoes: '#6c86c9',
    head: [1.16, 1.0, 1.06], body: 'bean', torsoH: 2.0, legLen: 0.75, legGap: 0.42,
    limbR: 0.24, armLen: 0.72, eye: { w: 0.11, h: 0.125, yaw: 0.44, pitch: -0.16, glint: 0.34 },
    hairStyle: 'hat', cheek: '#ffb0a6', mouthPitch: -0.38,
  },
};

const EXPRESSIONS = {
  neutral:   { eyeY: 1, arc: 0, brow: 0, browY: 0, smile: 0.6, open: 0, cheek: 0.55, tear: 0, droop: 0, puff: 0 },
  happy:     { eyeY: 1, arc: 1, brow: 0.1, browY: 0.04, smile: 1, open: 0, cheek: 0.9 },
  sad:       { eyeY: 0.75, arc: 0, brow: -0.55, browY: 0.02, smile: -0.9, open: 0, cheek: 0.25, tear: 1, droop: 1 },
  surprised: { eyeY: 1.3, arc: 0, brow: 0.05, browY: 0.12, smile: 0, open: 0.7, cheek: 0.5 },
  angry:     { eyeY: 0.75, arc: 0, brow: 0.85, browY: -0.1, smile: -1.4, open: 0, cheek: 1.3, puff: 1 },
  thinking:  { eyeY: 0.9, arc: 0, brow: -0.15, browY: 0.06, smile: 0.1, open: 0, cheek: 0.5 },
  relaxed:   { eyeY: 0.12, arc: 0, brow: 0, browY: 0, smile: 0.8, open: 0, cheek: 0.7 },
};
for (const k in EXPRESSIONS) EXPRESSIONS[k] = { ...EXPRESSIONS.neutral, tear: 0, droop: 0, puff: 0, ...EXPRESSIONS[k] };
const EXPR_ALIAS = { joy: 'happy', fun: 'happy', smile: 'happy', sorrow: 'sad', surprise: 'surprised', think: 'thinking', calm: 'relaxed' };
const VISEMES = { aa: [0.17, 0.2], ih: [0.2, 0.07], ou: [0.09, 0.11], ee: [0.18, 0.11], oh: [0.13, 0.18], sil: [0.1, 0] };
/** The strongest mouth shape and its value */
const strongest = (mouth) => Object.entries(mouth).reduce((best, entry) => (entry[1] > best[1] ? entry : best), ['sil', 0]);

function noiseTexture(kind) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#808080'; g.fillRect(0, 0, 128, 128);
  if (kind === 'knit') {
    for (let y = 0; y < 128; y += 8) for (let x = 0; x < 128; x += 8) {
      g.strokeStyle = '#d0d0d0'; g.lineWidth = 2.4; g.lineCap = 'round';
      g.beginPath(); g.moveTo(x + 1, y + 1); g.lineTo(x + 4, y + 7); g.lineTo(x + 7, y + 1); g.stroke();
    }
  } else {
    const d = g.getImageData(0, 0, 128, 128);
    let s = 7;
    for (let i = 0; i < d.data.length; i += 4) {
      s = (s * 1103515245 + 12345) & 0x7fffffff;
      const v = 96 + (s >> 16) % 64; d.data[i] = d.data[i + 1] = d.data[i + 2] = v;
    }
    g.putImageData(d, 0, 0);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(kind === 'knit' ? 7 : 5, kind === 'knit' ? 7 : 5);
  return t;
}

function pick(a, keys, fallback) {
  if (!a) return fallback;
  for (const k of keys) {
    const v = k.split('.').reduce((o, p) => (o == null ? o : o[p]), a);
    if (typeof v === 'string' && /^#[0-9a-f]{3,8}$/i.test(v)) return v;
  }
  return fallback;
}

export function createDollAvatarView(container, opts = {}) {
  const V = { ...(DOLL_VARIANTS[opts.variant] || DOLL_VARIANTS.felt) };
  const ap = opts.appearance || {};
  const st = ap.style || ap;
  // takes style of the main program's appearance.schema.json (skin, hair.color, outfit.color) as it is
  V.skin = pick(st, ['skin', 'skinColor'], V.skin);
  V.hair = pick(st, ['hair.color', 'hairColor'], V.hair);
  // tells characters apart by their setting (hair, clothes, accessories, colors) when there is one
  const char = !!(st && (st.hair || st.outfit));
  const kind = char ? (st.outfit?.type || st.outfit?.kind || 'shirt') : null;
  const acc = char ? st.accessory?.kind : null;
  let cInner = V.accent;
  if (char) {
    V.outfit = pick(st, ['outfit.color'], V.outfit); cInner = pick(st, ['outfit.inner'], '#fffaf2'); V.accent = pick(st, ['outfit.accent'], V.accent);
    V.hairStyle = { bob: 'bob', short: 'short', long: 'long', ponytail: 'pony', buzz: 'buzz', balding: 'bald' }[st.hair?.shape] || V.hairStyle;
    V.buns = false;
    if ((st.presentation === 'masculine' || (st.presentation !== 'feminine' && ['short', 'buzz', 'balding'].includes(st.hair?.shape))) && V.body === 'dress') Object.assign(V, { body: 'capsule', torsoH: 1.95, legGap: 0.32, legLen: 1.3 });
    if (V.body !== 'dress') V.shoes = '#6b5a52';
    V.slim = st.build === 'slim' ? 0.86 : st.build === 'sturdy' ? 1.12 : 1; V.stoop = st.age === 'elder' ? 0.16 : 0;
    if (st.age === 'elder') { V.legLen *= 0.86; V.torsoH *= 0.94; } if (st.build === 'slim') V.torsoH *= 1.06;
  }

  const canvas = document.createElement('canvas');
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: opts.background === false, preserveDrawingBuffer: !!opts.preserveDrawingBuffer }); }
  catch (e) { throw new Error('WebGL is not available: ' + e.message); }
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  canvas.style.cssText = 'width:100%;height:100%;display:block';
  container.appendChild(canvas);

  const scene = new THREE.Scene();
  const bgC = document.createElement('canvas'); bgC.width = 4; bgC.height = 256;
  const bg = bgC.getContext('2d'); const gr = bg.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, V.bg[0]); gr.addColorStop(1, V.bg[1]); bg.fillStyle = gr; bg.fillRect(0, 0, 4, 256);
  const bgT = new THREE.CanvasTexture(bgC); bgT.colorSpace = THREE.SRGBColorSpace; if (opts.background === false) renderer.setClearColor(0x000000, 0); else scene.background = bgT;

  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 100);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xffe9df, 1.7));
  const sun = new THREE.DirectionalLight(0xfff4e6, 1.7);
  sun.position.set(3.5, 9, 7); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 8, bottom: -2, near: 1, far: 25 });
  sun.shadow.radius = 6; sun.shadow.bias = -0.0015; scene.add(sun);
  const rim = new THREE.DirectionalLight(0xffffff, 0.5); rim.position.set(-5, 4, -4); scene.add(rim);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(9, 48), new THREE.ShadowMaterial({ opacity: 0.16 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);

  // ---- materials ----
  const toon = V.surface === 'toon';
  const bump = V.surface === 'clay' || toon ? null : noiseTexture(V.surface);
  const grad = new THREE.DataTexture(new Uint8Array([150, 150, 150, 255, 255, 255, 255, 255]), 2, 1, THREE.RGBAFormat); grad.minFilter = grad.magFilter = THREE.NearestFilter; grad.needsUpdate = true;
  const lookB = V.look === 'B', lookM = V.look === 'M';
  const mOutline = outlineMaterial({ ...(lookB ? { color: '#4a3540', width: 0.02 } : { color: '#5a3a44', width: 0.032 }), ...(V.outline || {}) }); // V.outline: { screen: true, width: 0.004 } keeps the width constant on screen
  let marker = null;
  if (lookB && opts.marker) { // marker unevenness and hatching (old manga style; not used by default)
    const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 256, 256);
    let sd = 11; const rnd = () => ((sd = (sd * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    for (let i = 0; i < 90; i++) { g.strokeStyle = `rgba(0,0,0,${0.008 + rnd() * 0.022})`; g.lineWidth = 6 + rnd() * 14; const y = rnd() * 256; g.beginPath(); g.moveTo(0, y); g.lineTo(256, y + (rnd() - 0.5) * 30); g.stroke(); }
    for (let k = 0; k < 3; k++) { const cx = rnd() * 256, cy = rnd() * 256; g.strokeStyle = 'rgba(0,0,0,0.22)'; g.lineWidth = 1.3; for (let j = 0; j < 7; j++) { g.beginPath(); g.moveTo(cx + j * 6, cy); g.lineTo(cx + j * 6 - 16, cy + 26 + rnd() * 8); g.stroke(); } }
    marker = new THREE.CanvasTexture(c); marker.wrapS = marker.wrapT = THREE.RepeatWrapping; marker.repeat.set(1, 1); marker.colorSpace = THREE.SRGBColorSpace; }
  const mat = (color, o = {}) => {
    if (toon) return toonMaterial(color, { gradientMap: grad, map: marker, shade: V.shades === 'auto' ? 'auto' : undefined, ...o }); // o.shade: shadow color per part, V.shades: 'auto': shadow color per color
    if (V.surface === 'clay') return new THREE.MeshPhysicalMaterial({ color, roughness: 0.6, clearcoat: 0.22, clearcoatRoughness: 0.5, ...o });
    return new THREE.MeshStandardMaterial({ color, roughness: 1, bumpMap: bump, bumpScale: V.surface === 'knit' ? 1.6 : 0.9, ...o });
  };
  const mSkin = lookB ? new THREE.MeshToonMaterial({ color: V.skin, gradientMap: grad }) : mat(V.skin), mHair = mat(V.hair), mOutfit = mat(V.outfit), mAccent = mat(V.accent), mShoes = mat(V.shoes);
  const mInner = mat(cInner), mPants = mat(!char ? V.accent : ['labcoat', 'jacket', 'blazer', 'cardigan'].includes(kind) ? new THREE.Color(cInner).multiplyScalar(0.85) : new THREE.Color(V.outfit).multiplyScalar(0.55));
  const mEye = V.simpleEye ? new THREE.MeshBasicMaterial({ color: V.eyeColor || '#2a1c20' }) : new THREE.MeshPhysicalMaterial({ color: char && st.eyes?.color ? new THREE.Color(st.eyes.color).lerp(new THREE.Color('#1c1418'), 0.62) : '#2b2026', roughness: 0.15, clearcoat: 1 });
  const mLine = new THREE.MeshStandardMaterial({ color: '#cf5f58', roughness: 0.8 });
  const mBrow = new THREE.MeshStandardMaterial({ color: new THREE.Color(V.hair).lerp(new THREE.Color('#5a3d33'), 0.4), roughness: 0.9 });
  const mMouthIn = new THREE.MeshStandardMaterial({ color: '#b0514f', roughness: 0.7 });
  const mWhite = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const mesh = (geo, m, shadow = true) => { const x = new THREE.Mesh(geo, m); x.castShadow = shadow; x.receiveShadow = shadow && !toon; if (toon && shadow) addOutline(x, mOutline); return x; };

  // ---- body ----
  const root = new THREE.Group(); scene.add(root);
  const hips = new THREE.Group(); hips.position.y = V.legLen; root.add(hips);
  const H = V.torsoH;
  const prof = [];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24; let r;
    if (V.body === 'dress') r = ((V.dr ? V.dr[0] : 0.98) - (V.dr ? V.dr[1] : 0.56) * Math.pow(t, 0.9)) * Math.min(1, Math.sin(Math.min(t * 14, Math.PI / 2)) ) * (t > 0.93 ? Math.cos((t - 0.93) / 0.07 * 1.2) : 1);
    else if (V.body === 'capsule') r = 0.66 * Math.pow(Math.sin(Math.PI * Math.min(Math.max(t * 0.9 + 0.05, 0), 1)), 0.38) * (1 - 0.12 * t);
    else r = 0.98 * Math.pow(Math.sin(Math.PI * Math.min(t * 0.94 + 0.03, 1)), 0.55) * (1 - 0.22 * t);
    r *= V.slim || 1; if (toon && !lookM && V.body === 'dress') r *= 1 - 0.2 * Math.exp(-Math.pow((t - 0.66) / 0.13, 2));
    prof.push(new THREE.Vector2(Math.max(r, 0.001), (V.body === 'dress' ? -(V.hem || 0.35) : -0.15) + t * (H + (V.body === 'dress' ? (V.hem || 0.35) : 0.15))));
  }
  const apron = kind === 'apron', coat = ['labcoat', 'jacket', 'blazer', 'cardigan'].includes(kind);
  const torso = mesh(new THREE.LatheGeometry(prof, 40), apron ? mInner : mOutfit); hips.add(torso);
  const panel = (m, half, from, to, grow) => { const pts = prof.slice(Math.round(from * 24), Math.round(to * 24) + 1).map((q) => new THREE.Vector2(q.x * grow + 0.012, q.y)); const g = mesh(new THREE.LatheGeometry(pts, 20, -half, half * 2), m); hips.add(g); return g; };
  if (apron) { panel(mOutfit, 1.05, 0.02, 0.8, 1.035); const strap = mesh(new THREE.TorusGeometry(0.43, 0.07, 10, 28), mOutfit); strap.rotation.x = Math.PI / 2 - 0.35; strap.position.set(0, H - 0.22, 0.05); hips.add(strap);
    const pk = mesh(new THREE.SphereGeometry(0.2, 16, 10), mAccent); pk.scale.set(1.3, 0.8, 0.3); pk.position.set(0, H * 0.3, prof[Math.round(0.3 * 24)].x * 1.04); hips.add(pk); }
  if (apron && toon) for (const sg of [1, -1]) { const st2 = mesh(new THREE.CapsuleGeometry(0.06, 0.5, 4, 8), mOutfit); st2.position.set(sg * 0.27, H - 0.3, prof[21].x * 0.9 + 0.05); st2.rotation.set(-0.35, 0, sg * -0.12); hips.add(st2); }
  if (coat) { panel(mInner, 0.2, 0.3, 0.97, 1.02); for (const s of [1, -1]) { const lap = mesh(new THREE.CapsuleGeometry(0.05, 0.42, 4, 8), mOutfit); lap.position.set(s * 0.15, H - 0.45, prof[20].x + 0.07); lap.rotation.z = s * 0.38; hips.add(lap); }
    if (kind === 'labcoat') { const pen = mesh(new THREE.CapsuleGeometry(0.025, 0.14, 4, 6), mAccent); pen.position.set(0.3, H - 0.75, prof[17].x * 0.93); hips.add(pen); } }
  const shoulderR = V.body === 'dress' ? 0.46 : V.body === 'capsule' ? 0.6 : 0.8;
  const shoulderY = H - (V.body === 'bean' ? 0.75 : 0.42);
  if (lookM && (!char || apron)) {
    const top = H - 0.5, bottom = -0.7, ah = top - bottom;
    const ap = mesh(new THREE.CylinderGeometry(0.84, 1.2, ah, 24, 1, true, -1.0, 2.0), mAccent); ap.position.y = bottom + ah / 2; hips.add(ap);
    const apLine = new THREE.Mesh(new THREE.CylinderGeometry(0.83, 1.19, ah + 0.07, 24, 1, true, -1.032, 2.064), new THREE.MeshBasicMaterial({ color: V.outline.color, side: THREE.DoubleSide })); apLine.position.y = ap.position.y; hips.add(apLine);
    for (const sg of [1, -1]) { const st2 = mesh(new THREE.CapsuleGeometry(0.05, 0.5, 4, 8), mAccent); st2.position.set(sg * 0.42, H - 0.25, 0.52); st2.rotation.set(-0.4, 0, sg * -0.12); hips.add(st2); }
    const neckband = mesh(new THREE.TorusGeometry(0.42, 0.08, 10, 24), mOutfit); neckband.rotation.x = Math.PI / 2; neckband.position.y = H - 0.1; hips.add(neckband);
  } else if (lookB) {
    const mNavy = mat('#2b3a7a'), mApron = mAccent;
    const skirt = mesh(new THREE.CylinderGeometry(0.74, 1.12, 0.85, 28, 1, true), mNavy); skirt.position.y = 0.0; hips.add(skirt);
    for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2; const pl = new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.6, 3, 4), new THREE.MeshBasicMaterial({ color: '#141a3a' })); pl.position.set(Math.sin(a) * 0.95, 0.0, Math.cos(a) * 0.95); pl.rotation.set(Math.cos(a) * -0.42, 0, Math.sin(a) * 0.42); hips.add(pl); }
    const bib = mesh(new THREE.CylinderGeometry(0.5, 0.8, 0.85, 20, 1, true, -0.8, 1.6), mApron); bib.position.y = 0.82; hips.add(bib);
    const lap = mesh(new THREE.CylinderGeometry(0.8, 1.08, 0.62, 20, 1, true, -1.0, 2.0), mApron); lap.position.y = 0.2; hips.add(lap);
    const pk = mesh(new THREE.SphereGeometry(0.2, 14, 10), mat('#f07a12')); pk.scale.set(1.2, 0.9, 0.25); pk.position.set(0.3, 0.22, 0.96); hips.add(pk);
    const fish = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), new THREE.MeshBasicMaterial({ color: '#ffd23e' })); fish.scale.set(1.5, 0.9, 0.5); fish.position.set(0.3, 0.22, 1.02); hips.add(fish);
    for (const sg of [1, -1]) { const st2 = mesh(new THREE.CapsuleGeometry(0.06, 0.45, 4, 8), mApron); st2.position.set(sg * 0.3, H - 0.22, 0.42); st2.rotation.set(-0.5, 0, sg * -0.15); hips.add(st2); }
    const neckband = mesh(new THREE.TorusGeometry(0.4, 0.1, 10, 24), mOutfit); neckband.rotation.x = Math.PI / 2; neckband.position.y = H - 0.12; hips.add(neckband);
  } else if (V.body === 'dress' && !apron) { // collar
    const collar = mesh(new THREE.TorusGeometry(0.4, 0.11, 12, 32), mAccent); collar.rotation.x = Math.PI / 2; collar.position.y = H - 0.14; collar.scale.set(1, 1, 0.7); hips.add(collar);
    for (const y of [H - 0.75, H - 1.2]) { const b = mesh(new THREE.SphereGeometry(0.07, 12, 12), mAccent); b.position.set(0, y, 0.98 - 0.56 * Math.pow(y / H + 0.14, 0.9) + 0.04); hips.add(b); }
  } else if (V.body === 'dress') {
  } else if (V.body === 'capsule' && char && kind !== 'hoodie') {
  } else if (V.body === 'capsule') { // pocket and hood of the hoodie
    const hood = mesh(new THREE.TorusGeometry(0.5, 0.17, 12, 32), mOutfit); hood.rotation.x = Math.PI / 2 - 0.25; hood.position.set(0, H - 0.2, -0.1); hips.add(hood);
    const pocket = mesh(new THREE.SphereGeometry(0.34, 20, 12), mAccent); pocket.scale.set(1.15, 0.55, 0.25); pocket.position.set(0, 0.6, 0.62); hips.add(pocket);
  } else { // scarf
    const scarf = mesh(new THREE.TorusGeometry(0.62, 0.2, 12, 32), mAccent); scarf.rotation.x = Math.PI / 2; scarf.position.y = H - 0.38; hips.add(scarf);
    const tail = mesh(new THREE.CapsuleGeometry(0.16, 0.5, 6, 12), mAccent); tail.position.set(0.42, H - 0.8, 0.6); tail.rotation.z = 0.2; hips.add(tail);
  }
  const makeLimb = (len, r, m, endM, endScale) => {
    const g = new THREE.Group();
    const seg = mesh(new THREE.CapsuleGeometry(r, len, 6, 14), m); seg.position.y = -len / 2; g.add(seg);
    const end = mesh(new THREE.SphereGeometry(r * (lookM ? 0.8 : toon ? 1.5 : 1.22), 18, 14), endM); end.position.y = -len - r * 0.2; end.scale.set(...endScale); g.add(end);
    return g;
  };
  const arms = [], legs = []; const mPantsM = lookM ? mat('#dcc8a0') : null;
  for (const s of [1, -1]) {
    const arm = makeLimb(V.armLen, V.limbR, (V.body === 'dress' && !char && !lookB) ? mSkin : apron ? mInner : mOutfit, mSkin, [1, 1, 1]);
    arm.position.set(s * (shoulderR + V.limbR * 0.4), shoulderY, 0); hips.add(arm); arms.push(arm);
    const leg = makeLimb(V.legLen - V.limbR * 0.9, V.limbR * 1.08, V.body === 'bean' ? mOutfit : V.body === 'capsule' ? mPants : mSkin, mShoes, [1.1, 0.8, 1.5]);
    leg.children[1].position.z = V.limbR * 0.45;
    if (lookM) { const cuff = mesh(new THREE.TorusGeometry(V.limbR * 0.86, 0.075, 8, 18), mOutfit); cuff.rotation.x = Math.PI / 2; cuff.position.y = -V.armLen + 0.02; cuff.scale.set(1.25, 1.25, 1); arm.add(cuff); { const hand = arm.children[1]; hand.scale.set(1, 1.25, 0.85); hand.position.y -= 0.12; const wrist = mesh(new THREE.CylinderGeometry(V.limbR * 0.5, V.limbR * 0.55, 0.2, 12), mSkin); wrist.position.y = -V.armLen - 0.08; arm.add(wrist); const th = mesh(new THREE.SphereGeometry(V.limbR * 0.3, 10, 8), mSkin); th.scale.set(0.8, 1.5, 0.8); th.position.set(-s * V.limbR * 0.55, -V.armLen - V.limbR * 0.2 - 0.1, V.limbR * 0.35); th.rotation.z = -s * 0.5; arm.add(th); for (const k of [-1, 1]) { const fl = new THREE.Mesh(new THREE.CapsuleGeometry(0.008, 0.09, 2, 4), new THREE.MeshBasicMaterial({ color: '#7a5a50' })); fl.position.set(k * 0.06, -V.armLen - V.limbR * 0.2 - 0.3, V.limbR * 0.68); arm.add(fl); } } arm.children[0].scale.set(1.35, 1, 1.3); leg.children[0].material = leg.children[0].material === mSkin ? mPantsM : leg.children[0].material; leg.children[1].scale.set(1.75, 1.0, 2.5); leg.children[1].position.y += 0.02; leg.children[0].visible = false; const L = V.legLen - V.limbR * 0.9; const tr = mesh(new THREE.CylinderGeometry(V.limbR * 1.3, V.limbR * 1.62, L + 0.35, 20, 1), mPantsM); tr.position.y = -L / 2 + 0.1; tr.scale.z = 0.95; leg.add(tr); const sole = mesh(new THREE.CylinderGeometry(V.limbR * 0.92, V.limbR * 0.95, 0.07, 18), mat('#e9e9ee')); sole.scale.set(1.35, 1, 2.25); sole.position.set(0, -L - V.limbR * 0.2 - 0.16, V.limbR * 0.45); leg.add(sole); }
    if (lookB) { const sock = mesh(new THREE.CylinderGeometry(V.limbR * 1.25, V.limbR * 1.3, 0.2, 14), mat('#ffffff')); sock.position.y = -(V.legLen - V.limbR * 0.9) + 0.18; leg.add(sock); leg.children[1].scale.set(1.25, 0.95, 1.75); }
    leg.position.set(s * V.legGap, 0.1, 0); hips.add(leg); legs.push(leg);
  }

  // ---- head ----
  const [hx, hy, hz] = V.head;
  const neck = new THREE.Group(); neck.position.y = H - 0.12; hips.add(neck);
  const head = new THREE.Group(); head.position.y = hy * 0.92; neck.add(head);
  const skullGeo = new THREE.SphereGeometry(1, 48, 36);
  if (lookM) { const P = skullGeo.attributes.position; for (let i = 0; i < P.count; i++) { const y = P.getY(i); if (y < 0.1) { const d = 0.1 - y; const k = 1 - 0.3 * Math.pow(d / 1.1, 1.6) + 0.05 * Math.exp(-Math.pow((y + 0.25) / 0.22, 2)); const wz = Math.min(1, Math.max(0, (P.getZ(i) + 0.15) / 0.45)); P.setX(i, P.getX(i) * (1 + (k - 1) * wz)); if (P.getZ(i) > 0) P.setZ(i, P.getZ(i) * (1 + 0.04 * Math.exp(-Math.pow((y + 0.3) / 0.25, 2)))); } } }
  const skull = mesh(skullGeo, mSkin); skull.scale.set(hx, hy, hz); head.add(skull);
  const onFace = (yaw, pitch, lift = 0.005) => {
    const p = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch) * hx, Math.sin(pitch) * hy, Math.cos(yaw) * Math.cos(pitch) * hz);
    const n = new THREE.Vector3(p.x / (hx * hx), p.y / (hy * hy), p.z / (hz * hz)).normalize();
    const g = new THREE.Group(); g.position.copy(p).addScaledVector(n, lift);
    g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n); head.add(g); return g;
  };
  for (const s of [1, -1]) { const ear = mesh(new THREE.SphereGeometry(0.17, 14, 12), mSkin); ear.scale.set(0.6, 1, 0.8); ear.position.set(s * hx * 0.99, -0.12, 0); head.add(ear); }

  const eyes = [], arcs = [], brows = [], cheeks = [];
  for (const s of [1, -1]) {
    const e = onFace(s * V.eye.yaw, V.eye.pitch);
    let ball;
    if (toon && !V.simpleEye) { // white, iris, pupil, upper lashes
      ball = new THREE.Group(); const unit = new THREE.SphereGeometry(1, 24, 18); const part = (c, sx, sy, z, y = 0) => { const m = new THREE.Mesh(unit, new THREE.MeshBasicMaterial({ color: c })); m.scale.set(sx, sy, 0.3); m.position.set(0, y, z); ball.add(m); return m; };
      const iris = new THREE.Color(char && st.eyes?.color ? st.eyes.color : V.iris || '#c8742a');
      part('#ffffff', 1.0, 1.0, 0); part(iris.clone().multiplyScalar(0.55), 0.8, 0.9, 0.3, -0.04); part(iris, 0.68, 0.6, 0.6, -0.3); part('#2a1a1e', 0.36, 0.45, 0.9, 0.0); part('#ffffff', 0.2, 0.14, 1.3, -0.5).material.opacity = 0.6;
      const lash = new THREE.Mesh(new THREE.TorusGeometry(V.eye.w * 1.02, 0.036, 8, 24, Math.PI * 0.86), new THREE.MeshBasicMaterial({ color: '#3a2428' })); lash.rotation.z = Math.PI * 0.07 + (s > 0 ? 0 : 0); lash.scale.set(1, V.eye.h / V.eye.w * 0.98, 1); lash.position.set(0, 0.0, 0.03); e.add(lash); ball.userData.lash = lash;
    } else ball = mesh(new THREE.SphereGeometry(1, 24, 18), mEye, false);
    ball.scale.set(V.eye.w, V.eye.h, 0.045); e.add(ball);
    const gl = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), mWhite); gl.scale.set(V.eye.w * V.eye.glint, V.eye.w * V.eye.glint, 0.01); gl.position.set(V.eye.w * 0.3, V.eye.h * 0.36, 0.045); ball.userData.gl = gl; e.add(gl);
    if (lookM) { const lash = new THREE.Mesh(new THREE.TorusGeometry(V.eye.w * 1.02, 0.02, 6, 20, Math.PI * 0.9), new THREE.MeshBasicMaterial({ color: '#2a2228' })); lash.scale.set(1, V.eye.h / V.eye.w, 1); lash.rotation.z = Math.PI * 0.05; lash.position.z = 0.03; e.add(lash); ball.userData.lash = lash;
      const fl = new THREE.Mesh(new THREE.CapsuleGeometry(0.014, 0.07, 3, 5), lash.material); fl.position.set(s * V.eye.w * 1.12, V.eye.h * 0.62, 0.03); fl.rotation.z = -s * 1.0; lash.add(fl); fl.position.set(s * 1.12 * V.eye.w, 0.62 * V.eye.w, 0); fl.scale.y = V.eye.w / V.eye.h; }
    if (lookB || lookM) { const g2 = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), mWhite); g2.scale.set(V.eye.w * 0.2, V.eye.w * 0.2, 0.01); g2.position.set(-V.eye.w * 0.3, -V.eye.h * 0.42, 0.045); gl.add(g2); g2.scale.multiplyScalar(1 / (V.eye.w * V.eye.glint)); g2.position.set(-1.6, -3.6, 0.1); }
    const arc = mesh(new THREE.TorusGeometry(V.eye.w * 1.05, 0.026, 8, 20, Math.PI), mEye, false); arc.position.y = -V.eye.h * 0.25; arc.visible = false; e.add(arc);
    eyes.push(ball); arcs.push(arc);
    const b = onFace(s * V.eye.yaw * 1.02, V.eye.pitch + (toon ? 0.36 : 0.27));
    const brow = mesh(new THREE.CapsuleGeometry(toon ? 0.032 : 0.022, toon ? 0.17 : 0.11, 4, 8), toon ? new THREE.MeshBasicMaterial({ color: lookM ? '#b5693f' : '#3a2620', depthTest: false }) : mBrow, false); if (toon) brow.renderOrder = 5; if (lookM) brow.scale.set(0.6, 0.62, 0.6); brow.rotation.z = Math.PI / 2; b.add(brow); b.userData.s = s; b.userData.y0 = b.position.y; brows.push(b);
    const c = onFace(s * (V.eye.yaw + 0.3), V.eye.pitch - 0.2, 0.004);
    const ck = new THREE.Mesh(new THREE.CircleGeometry(toon ? 0.15 : 0.185, 24), new THREE.MeshBasicMaterial({ color: V.cheek, transparent: true, opacity: 0.55, depthWrite: false })); ck.scale.set(1.15, 0.8, 1); if (lookM) { ck.position.z = 0.06; ck.position.x = -s * 0.1; } c.add(ck); cheeks.push(ck);
  }
  const tears = [];
  const mTear = new THREE.MeshPhysicalMaterial({ color: '#7cc4f5', roughness: 0.1, clearcoat: 1, transparent: true, opacity: 0.9 });
  for (const s of [1, -1]) { const g = onFace(s * (V.eye.yaw + 0.1), V.eye.pitch - 0.2, 0.01); const d = mesh(new THREE.SphereGeometry(0.06, 12, 10), mTear, false); d.scale.set(0.8, 1.25, 0.5); g.add(d); d.visible = false; tears.push(d); }
  const angerG = onFace(0.55, 0.3, 0.3); const mAnger = new THREE.MeshBasicMaterial({ color: '#f2564b', depthTest: false });
  for (let i = 0; i < 4; i++) { const b = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.18, 4, 8), mAnger); const a = i * Math.PI / 2 + Math.PI / 4; b.position.set(Math.cos(a) * 0.17, Math.sin(a) * 0.17, 0); b.rotation.z = a - Math.PI / 2; angerG.add(b); }
  angerG.visible = false;
  const mouthG = onFace(0, V.mouthPitch, 0.006);
  const smile = mesh(new THREE.TorusGeometry(0.095, 0.021, 8, 24, Math.PI), mLine, false); mouthG.add(smile);
  const mouthIn = mesh(toon ? new THREE.SphereGeometry(1, 24, 14, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2) : new THREE.SphereGeometry(1, 20, 14), toon ? new THREE.MeshBasicMaterial({ color: '#8f2f3a' }) : mMouthIn, false);
  if (toon) { const tongue = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), new THREE.MeshBasicMaterial({ color: '#ff8f8f' })); tongue.scale.set(0.6, 0.38, 0.5); tongue.position.set(0, -0.72, 0.6); mouthIn.add(tongue); } mouthIn.scale.set(0.1, 0.001, 0.03); mouthG.add(mouthIn);

  // hair and hat
  const cap = (m, grow, theta, tilt) => { const c = mesh(new THREE.SphereGeometry(1, 48, 28, 0, Math.PI * 2, 0, theta), m); c.scale.set(hx * grow, hy * grow, hz * grow); c.rotation.x = tilt; head.add(c); return c; };
  if (V.hairStyle === 'buzz') { cap(mHair, 1.02, 1.5, -0.78); }
  else if (V.hairStyle === 'bald') { cap(mHair, 1.02, 1.15, -1.5); }
  else if (['bob', 'long', 'pony'].includes(V.hairStyle)) {
    cap(mHair, 1.05, lookB ? 1.62 : 1.9, -0.62);
    if (V.hairStyle === 'long') { const back = mesh(new THREE.SphereGeometry(1, 24, 18), mHair); back.scale.set(hx * 0.95, 1.25, 0.5); back.position.set(0, -0.75, -0.55); head.add(back); }
    if (V.hairStyle === 'pony') { const tail = mesh(new THREE.SphereGeometry(0.36, 18, 14), mHair); tail.scale.set(0.8, 1.7, 0.8); tail.position.set(0, 0.05, -hz * 1.12); tail.rotation.x = 0.35; head.add(tail); }
    // anime-style bangs are a row of pointed locks
    if (toon) { const fy = hy * (lookB ? 0.46 : acc === 'bandana' ? 0.53 : 0.6);
      const slab = mesh(new THREE.SphereGeometry(1, 40, 20, 0, Math.PI * 2, 0, lookB ? 0.62 : lookM ? 0.66 : 0.52), mHair); slab.scale.set(hx * 1.075, hy * 1.075, hz * 1.075); slab.rotation.x = lookB ? 0.6 : lookM ? 0.62 : 0.52; head.add(slab); // bangs that follow the curve of the head
      for (let i = -2; i <= (lookM ? -3 : 2); i++) { const f = mesh(new THREE.ConeGeometry(0.23, 0.3, 4), mHair); f.scale.set(1, 1, 0.4); f.rotation.set(0.35, Math.PI / 4, Math.PI + i * 0.09); f.position.set(i * 0.37, fy - 0.1 + (i % 2 ? 0.04 : 0) - Math.abs(i) * 0.02, hz * (0.9 - Math.abs(i) * 0.085)); head.add(f); }
      for (const s2 of lookM ? [] : [1, -1]) { const l = mesh(new THREE.SphereGeometry(0.62, 20, 16), mHair); l.scale.set(lookB ? 0.5 : 0.62, lookB ? 1.1 : 1.25, lookB ? 0.85 : 1.0); l.position.set(s2 * hx * (lookB ? 1.04 : 1.0), lookB ? -0.22 : -0.3, lookB ? -0.28 : 0.05); head.add(l);
        const tip = mesh(new THREE.ConeGeometry(0.3, 0.6, 4), mHair); tip.rotation.set(0, Math.PI / 4, Math.PI + s2 * 0.5); tip.scale.set(1, 1, 0.8); tip.position.set(s2 * hx * 1.12, lookB ? -0.8 : -0.95, lookB ? -0.25 : 0.1); head.add(tip); }
      if (lookB) { const mPen = new THREE.MeshBasicMaterial({ color: '#7a3d0c' });
        for (let i = -2; i <= 2; i++) { const f = mesh(new THREE.SphereGeometry(0.27, 18, 14), mHair); f.scale.set(1.05, 0.95, 0.42); f.position.set(i * 0.33, hy * 0.42 - Math.abs(i) * 0.03 + (i % 2 ? 0.03 : 0), hz * (0.99 - Math.abs(i) * 0.06)); head.add(f); }
        const band = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.035, 5, 24, 1.5), new THREE.MeshBasicMaterial({ color: '#ffc98a' })); band.position.set(0, hy * 0.08, hz * 0.58); band.rotation.set(-0.55, 0, Math.PI / 2 - 0.75); head.add(band); }
      const gl2 = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.55 })); gl2.scale.set(0.3, 0.1, 0.05); gl2.position.set(-0.5, hy * 0.98, hz * 0.78); gl2.rotation.set(-0.9, 0, 0.35); head.add(gl2); }
    else { const f = mesh(new THREE.SphereGeometry(1, 28, 18), mHair); f.scale.set(hx * 0.78, acc === 'bandana' ? 0.26 : 0.4, acc === 'bandana' ? 0.4 : 0.5); f.position.set(-0.22, hy * (acc === 'bandana' ? 0.5 : 0.6), hz * (acc === 'bandana' ? 0.7 : 0.62)); f.rotation.z = 0.32; head.add(f);
      const f2 = mesh(new THREE.SphereGeometry(1, 20, 14), mHair); f2.scale.set(hx * 0.4, acc === 'bandana' ? 0.24 : 0.36, acc === 'bandana' ? 0.34 : 0.42); f2.position.set(0.62, hy * 0.56, hz * 0.52); f2.rotation.z = -0.5; head.add(f2); }
    for (const s of toon ? [] : [1, -1]) { const side = mesh(new THREE.SphereGeometry(0.42, 16, 12), mHair); side.scale.set(0.55, V.hairStyle === 'long' ? 1.9 : V.hairStyle === 'pony' ? 0.8 : 1.25, 0.9); side.position.set(s * hx * 0.96, V.hairStyle === 'long' ? -0.5 : -0.28, 0.12); head.add(side);
      if (V.buns === false) continue;
      const bun = mesh(new THREE.SphereGeometry(0.33, 18, 14), mHair); bun.position.set(s * hx * 0.78, hy * 0.92, -0.1); head.add(bun);
      const tie = mesh(new THREE.TorusGeometry(0.2, 0.06, 8, 18), mOutfit); tie.position.set(s * hx * 0.66, hy * 0.78, -0.08); tie.rotation.set(Math.PI / 2, s * -0.6, 0); head.add(tie); }
  } else if (V.hairStyle === 'short') {
    cap(mHair, 1.045, 1.78, -0.66);
    for (let i = -1; i <= 1; i++) { const f = mesh(new THREE.SphereGeometry(0.4, 16, 12), mHair); f.scale.set(1.1, 0.5, 0.42); f.position.set(i * 0.4 + 0.06, hy * 0.66, hz * (0.72 - Math.abs(i) * 0.1)); f.rotation.z = -0.12; head.add(f); }
    const tuft = mesh(new THREE.ConeGeometry(0.16, 0.42, 12), mHair); tuft.position.set(0.1, hy * 1.13, 0); tuft.rotation.z = -0.5; head.add(tuft);
  } else {
    cap(mOutfit, 1.06, 1.08, -0.3);
    const brim = mesh(new THREE.TorusGeometry(1, 0.15, 12, 48), mAccent); brim.scale.set(hx * 0.87, hz * 0.87, 1); brim.rotation.x = Math.PI / 2 - 0.3; brim.position.set(0, hy * 0.62, -0.2); head.add(brim);
    const pom = mesh(new THREE.SphereGeometry(0.34, 18, 14), mAccent); pom.position.set(0, hy * 1.2, -0.32); head.add(pom);
    const fr = mesh(new THREE.SphereGeometry(0.5, 16, 12), mHair); fr.scale.set(1.3, 0.4, 0.4); fr.position.set(0, hy * 0.58, hz * 0.74); head.add(fr);
  }

  if (acc === 'glasses') { const mG = new THREE.MeshStandardMaterial({ color: pick(st, ['accessory.color'], '#4a4a55'), roughness: 0.4 });
    for (const s of [1, -1]) { const g = onFace(s * V.eye.yaw, V.eye.pitch, 0.06); g.add(mesh(new THREE.TorusGeometry(0.2, 0.022, 8, 28), mG, false)); }
    const br = onFace(0, V.eye.pitch, 0.07); const bar = mesh(new THREE.CapsuleGeometry(0.02, 0.1, 4, 6), mG, false); bar.rotation.z = Math.PI / 2; br.add(bar); }
  if (acc === 'bandana' && !lookM) { const mB = mat(pick(st, ['accessory.color'], '#e0483c')); const b = mesh(new THREE.SphereGeometry(1, 40, 20, 0, Math.PI * 2, 0, 1.22), mB); b.scale.set(hx * (toon ? 1.16 : 1.13), hy * (toon ? 1.16 : 1.13), hz * (toon ? 1.16 : 1.13)); b.rotation.x = -0.2; head.add(b);
    const mDot = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    for (let i = 0; i < 14; i++) { const a = i * 2.4, th = 0.35 + (i % 4) * 0.22; const d = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), mDot); d.position.set(Math.sin(th) * Math.cos(a) * 1.005, Math.cos(th) * 1.005, Math.sin(th) * Math.sin(a) * 1.005); b.add(d); }
    { const k = mesh(new THREE.SphereGeometry(0.2, 12, 10), mB); k.position.set(hx * 1.02, hy * 0.5, 0.2); head.add(k); for (const r of [0.5, -0.9]) { const e = mesh(new THREE.ConeGeometry(0.16, 0.42, 10), mB); e.position.set(hx * 1.02 + 0.2, hy * 0.5 + (r > 0 ? 0.14 : -0.2), 0.2); e.rotation.z = r > 0 ? 1.0 : 2.3; head.add(e); } }
     }
  if (acc === 'hairclip') { const c = mesh(new THREE.CapsuleGeometry(0.045, 0.2, 4, 8), mat(pick(st, ['accessory.color'], '#ffd15c'))); c.position.set(0.62, hy * 0.52, hz * 0.72); c.rotation.z = 0.9; head.add(c); }
  // hat, buns and side hair depend on the character's hair and belongings
  const capM = lookM && (!char || ['cap', 'hat', 'bandana'].includes(acc));
  const sidesM = lookM && ['bob', 'long', 'pony'].includes(V.hairStyle);
  const bunsM = lookM && (!char || st.hair?.buns === true || (st.hair?.buns !== false && V.hairStyle === 'bob' && capM));
  if (lookM) {
    for (const sg of [1, -1]) { const bun = mesh(new THREE.SphereGeometry(0.44, 24, 18), mHair); bun.visible = bunsM; bun.position.set(sg * hx * 1.24, hy * 0.34, -0.2); head.add(bun);
      const shn = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.4 })); shn.scale.set(0.16, 0.08, 0.02); shn.position.set(sg * hx * 1.22 - 0.14, hy * 0.3 + 0.2, 0.26); shn.rotation.z = 0.5; shn.visible = bunsM; head.add(shn);
      const sideGeo = new THREE.SphereGeometry(1, 20, 16); { const P = sideGeo.attributes.position; for (let i = 0; i < P.count; i++) { const y = P.getY(i); if (y < 0) { const k = 1 - 0.75 * Math.pow(-y, 2); P.setX(i, P.getX(i) * k - sg * 0.2 * y * y); P.setZ(i, P.getZ(i) * (1 - 0.45 * y * y)); } } }
      const side = mesh(sideGeo, mHair); side.scale.set(0.27, 0.74, 0.56); side.position.set(sg * hx * 0.99, -0.22, 0.2); side.rotation.z = sg * 0.04; side.visible = sidesM; head.add(side);
    }
    const mCap = mat(char ? pick(st, ['accessory.color'], '#5fb3e6') : '#5fb3e6'); const dome = mesh(new THREE.SphereGeometry(1, 40, 24), mCap); dome.visible = capM; dome.scale.set(hx * 0.99, hy * 0.6, hz * 0.97); dome.position.set(0, hy * 0.8, -0.08); dome.rotation.x = -0.1; head.add(dome);
    const brim = mesh(new THREE.SphereGeometry(1, 24, 12), mCap); brim.scale.set(0.62, 0.04, 0.44); brim.position.set(0, hy * 0.62, hz * 1.1); brim.rotation.x = 0.22;
    for (const sg of [1, -1]) { const g = onFace(sg * 0.42, 0.42, 0.09); const nl = new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.2, 3, 4), new THREE.MeshBasicMaterial({ color: '#b5551c' })); g.add(nl); } brim.visible = capM; head.add(brim);
    const btn = mesh(new THREE.SphereGeometry(0.07, 10, 8), mCap); btn.position.set(0, hy * 1.3, -0.2); btn.visible = false; head.add(btn);
  }
  if (lookB) {
    for (const sg of [1, -1]) { const bx = sg * hx * 1.2, by = hy * 0.34, bz = -0.12; const bun = mesh(new THREE.SphereGeometry(0.46, 24, 18), mHair); bun.position.set(bx, by, bz); head.add(bun);
      const mPen = new THREE.MeshBasicMaterial({ color: '#7a3d0c' });
      const shn = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.75 })); shn.scale.set(0.13, 0.07, 0.02); shn.position.set(bx - 0.14, by + 0.2, bz + 0.42); shn.rotation.z = 0.5; head.add(shn); }
    const mCap = mat('#7fd0f0'); const capB = mesh(new THREE.SphereGeometry(1, 40, 20, 0, Math.PI * 2, 0, 1.12), mCap); capB.scale.set(hx * 1.17, hy * 1.17, hz * 1.17); capB.rotation.x = -0.12; head.add(capB);
    const rimL = new THREE.Mesh(new THREE.TorusGeometry(Math.sin(1.12), 0.02, 5, 48), new THREE.MeshBasicMaterial({ color: '#3a8fb5' })); rimL.rotation.x = Math.PI / 2; rimL.position.y = Math.cos(1.12) * 1.0 + 0.03; capB.add(rimL);
  }
  const topY = V.legLen + H + hy * 1.9;
  const framing = opts.framing || 'full';
  function resize() {
    const w = container.clientWidth || 300, h = container.clientHeight || 400;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const span = framing === 'bust' ? hy * 3.3 : topY + 1.3;
    const cy = framing === 'bust' ? topY - hy * 1.25 : topY / 2 + 0.1;
    const dist = (span / 2) / Math.tan(THREE.MathUtils.degToRad(13)) * Math.max(1, (3.4 / span) * (1 / camera.aspect) * (span / 3.4) * 0.62);
    camera.position.set(0, cy + 0.5, dist); camera.lookAt(0, cy, 0); camera.updateProjectionMatrix();
  }
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null; ro && ro.observe(container); resize();

  // ---- movement ----
  const S = { state: 'idle', expr: { ...EXPRESSIONS.neutral }, target: EXPRESSIONS.neutral, exprName: 'neutral', vis: [0.1, 0], visT: [0.1, 0],
    gesture: null, gT: 0, blink: 0, nextBlink: 1.5, t: 0, speaking: null, energy: ((opts.motion && opts.motion.energy) ?? 1) * 0.6, tempo: (opts.motion && opts.motion.tempo) ?? 1, expressive: (opts.motion && opts.motion.expressiveness) ?? 1,
    // values from the personality: size of gestures, tendency to look down, how often it blinks (middle when missing)
    gaze: [0, 0], gazeTo: [0, 0], glanceT: 1.2,
    talk: (opts.motion && opts.motion.talk) ?? 0.6, gazeDown: (opts.motion && opts.motion.gazeDown) ?? 0, blinkRate: (opts.motion && opts.motion.blinkRate) ?? 1 };
  const GEST = { walk: 3.0, wave: 1.8, nod: 0.9, bow: 1.4, cheer: 1.3, shake: 1.0, tilt: 1.2 };
  const lerp = (a, b, k) => a + (b - a) * k;
  const ease = (x) => Math.sin(Math.min(Math.max(x, 0), 1) * Math.PI);

  function update(dt) {
    S.t += dt * S.tempo; const t = S.t, k = 1 - Math.exp(-dt * 10), E = S.energy;
    for (const key in S.expr) S.expr[key] = lerp(S.expr[key], S.target[key], k);
    S.vis[0] = lerp(S.vis[0], S.visT[0], 1 - Math.exp(-dt * 22)); S.vis[1] = lerp(S.vis[1], S.visT[1], 1 - Math.exp(-dt * 22));
    S.nextBlink -= dt; if (S.nextBlink < 0) { S.blink = 0.14; S.nextBlink = (2.2 + Math.random() * 3) / S.blinkRate; }
    S.blink = Math.max(0, S.blink - dt);
    const blinkK = S.blink > 0 ? 0.1 + 0.9 * Math.abs(S.blink - 0.07) / 0.07 : 1;
    const ex = S.expr, arcOn = ex.arc > 0.5 && !toon, eo = toon ? Math.max(ex.open, ex.arc) : ex.open;
    eyes.forEach((e, i) => { e.visible = !arcOn; if (e.userData.lash) e.userData.lash.visible = !arcOn && blinkK > 0.5; e.userData.gl.visible = !arcOn && blinkK > 0.5 && ex.eyeY > 0.4; e.scale.y = V.eye.h * ex.eyeY * blinkK; arcs[i].visible = arcOn; });
    // gaze: shifts iris and highlight slightly inside the eye (simple eyes only; the size is left alone, since blinking and expressions write it every frame)
    if (V.simpleEye) {
      S.glanceT -= dt;
      if (S.glanceT < 0) {
        // usually looks at the other person and sometimes to the side or down; up at an angle when thinking, more often down for a personality that looks down
        const away = Math.random() < (S.state === 'listening' ? 0.12 : 0.35 + S.gazeDown * 0.5);
        const down = Math.random() < 0.25 + S.gazeDown;
        S.gazeTo = S.state === 'thinking' ? [0.7, 0.8] : away ? [down ? (Math.random() - 0.5) * 0.6 : (Math.random() < 0.5 ? -1 : 1) * (0.5 + Math.random() * 0.5), down ? -0.9 : (Math.random() - 0.5) * 0.4] : [0, 0];
        S.glanceT = (away ? 0.5 + Math.random() * 0.9 : 1.6 + Math.random() * 2.6) / S.tempo;
      }
      const k = 1 - Math.exp(-14 * dt); S.gaze[0] += (S.gazeTo[0] - S.gaze[0]) * k; S.gaze[1] += (S.gazeTo[1] - S.gaze[1]) * k;
      const gx = S.gaze[0] * V.eye.w * 0.3, gy = S.gaze[1] * V.eye.w * 0.22;
      eyes.forEach((e) => { e.position.x = gx; e.position.y = gy; e.userData.gl.position.x = V.eye.w * 0.3 + gx; e.userData.gl.position.y = V.eye.h * 0.36 + gy; });
    }
    const facing = Math.cos(root.rotation.y) > 0.15;
    brows.forEach((b) => { b.visible = facing; b.children[0].rotation.z = Math.PI / 2 - b.userData.s * ex.brow; b.position.y = b.userData.y0 + ex.browY; });
    cheeks.forEach((c) => { c.material.opacity = toon ? 0.9 : Math.min(ex.cheek * 0.7, 0.95); c.scale.set(1.15 * (1 + ex.puff * 0.35), 0.8 * (1 + ex.puff * 0.35), 1); });
    tears.forEach((d) => { d.visible = ex.tear > 0.4; d.position.y = -((t * 0.35) % 0.22); });
    angerG.visible = ex.puff > 0.5; angerG.scale.setScalar(1 + Math.sin(t * 9) * 0.12);
    const talking = S.vis[1] > 0.012, open = talking ? S.vis[1] * (toon ? 1.5 : 1) : eo * (toon ? 0.3 : 0.12), wide = talking ? S.vis[0] * (toon ? 1.25 : 1) : 0.1 + eo * (toon ? 0.13 : 0.03);
    mouthIn.visible = open > 0.012; mouthIn.scale.set(wide, Math.max(open, 0.001), 0.03); mouthIn.position.y = toon ? open * 0.25 : -open * 0.5;
    smile.visible = !mouthIn.visible || ex.smile > 0.8; smile.rotation.z = ex.smile >= 0 ? Math.PI : 0;
    const sm = Math.max(Math.abs(ex.smile), 0.12); smile.scale.set(0.55 + sm * 0.5, sm, 1); smile.position.y = (ex.smile >= 0 ? 0.03 : -0.07) + (mouthIn.visible ? 0.02 : 0);
    if (mouthIn.visible && ex.smile > 0.8) smile.visible = false;

    // idle: breathing and sway
    const br = Math.sin(t * 1.7);
    // a personality that looks down lowers the head a little and sometimes drops the gaze further
    let headX = Math.sin(t * 0.7) * 0.03 + S.gazeDown * (0.1 + 0.12 * Math.max(0, Math.sin(t * 0.31 + 1.3))), headY = Math.sin(t * 0.43) * 0.08 * E, headZ = Math.sin(t * 0.55) * 0.04 * E;
    let bodyY = br * 0.025, bodyRz = Math.sin(t * 0.85) * 0.025 * E + (toon ? (lookM ? 0.02 : 0.07) : 0), bodyRx = V.stoop || 0, sqY = 1 + br * 0.012;
    let aZ = [0.22 + br * 0.03 + (lookM ? 0.12 : toon ? 0.35 : 0), -0.22 - br * 0.03 - (lookM ? 0.12 : toon ? 0.1 : 0)], aX = [0, toon && !lookM ? -0.3 : 0], jump = 0;
    if (toon && !lookM) headZ -= 0.08;
    headX += ex.droop * 0.2 - (V.stoop || 0) * 0.6; aZ[0] -= ex.droop * 0.14; aZ[1] += ex.droop * 0.14; bodyRx += ex.droop * 0.05;
    if (S.state === 'listening') { headX += 0.06 + Math.max(0, Math.sin(t * 2.2)) * 0.07; headZ += 0.1; bodyRx = 0.04; }
    if (S.state === 'thinking') { headZ -= 0.2; headY += 0.18; headX -= 0.08; aX[1] = -2.25; aZ[1] = 0.5; }
    const talkSize = 0.35 + S.talk / 0.6 * 0.65; // the middle (0.6) gives the same size as before
    if (S.state === 'speaking' || S.speaking) { bodyY += Math.abs(Math.sin(t * 5)) * 0.05 * (0.5 + E); headX += Math.sin(t * 5) * 0.05; headZ += Math.sin(t * 2.5) * 0.05; aX[0] = -0.35 + Math.sin(t * 2.6) * 0.25 * E * talkSize; aX[1] = -0.35 + Math.sin(t * 2.6 + 1.6) * 0.25 * E * talkSize; aZ[0] += 0.15; aZ[1] -= 0.15; }
    let walk = 0, turn = 0; const w3 = (x) => Math.min(1, Math.min(x, 1 - x) * 8);
    if (S.gesture) {
      S.gT += dt; const p = S.gT / GEST[S.gesture], w = ease(p);
      if (S.gesture === 'walk') { const ph = p * Math.PI * 8; walk = Math.sin(ph) * w3(p); aX[0] = lerp(aX[0], walk * 0.7, 0.9); aX[1] = lerp(aX[1], -walk * 0.7, 0.9); bodyY += Math.abs(Math.cos(ph)) * 0.07 * w3(p); turn = 0.55 * w3(p); headZ += walk * 0.04; }
      if (S.gesture === 'wave') { aZ[0] = lerp(aZ[0], 2.55 + Math.sin(t * 11) * 0.28, Math.min(w * 3, 1)); headZ += 0.12 * w; }
      if (S.gesture === 'nod') headX += Math.sin(p * Math.PI * 4) * 0.22 * w + 0.05 * w;
      if (S.gesture === 'shake') headY += Math.sin(p * Math.PI * 4) * 0.3 * w;
      if (S.gesture === 'tilt') headZ += 0.28 * w;
      if (S.gesture === 'bow') { bodyRx += 0.55 * w; headX += 0.25 * w; }
      if (S.gesture === 'cheer') { jump = Math.abs(Math.sin(p * Math.PI * 2)) * 0.7; aZ = [lerp(aZ[0], 2.7, w), lerp(aZ[1], -2.7, w)]; sqY = 1 + jump * 0.06; }
      if (p >= 1) S.gesture = null;
    }
    root.position.y = jump; hips.position.y = V.legLen + bodyY; hips.rotation.set(bodyRx, 0, bodyRz); torso.scale.y = sqY;
    root.rotation.y = lerp(root.rotation.y, turn + (S.turnBase || 0), k);
    legs.forEach((l, li) => { l.rotation.x = -bodyRx + (li === 0 ? -walk : walk) * 0.6; l.rotation.z = -bodyRz + (toon && !lookM ? (li === 0 ? 0.2 : -0.04) : 0); l.scale.y = 1 - bodyY / V.legLen; });
    neck.rotation.set(headX, headY, headZ);
    arms[0].rotation.x = lerp(arms[0].rotation.x, aX[0], k); arms[0].rotation.z = lerp(arms[0].rotation.z, aZ[0], k);
    arms[1].rotation.x = lerp(arms[1].rotation.x, aX[1], k); arms[1].rotation.z = lerp(arms[1].rotation.z, aZ[1], k);
  }

  let raf = 0, last = performance.now(), disposed = false;
  function frame(now) { if (disposed) return; const dt = Math.min((now - last) / 1000, 0.1); last = now; update(dt); renderer.render(scene, camera); raf = requestAnimationFrame(frame); }
  if (opts.autoStart !== false) raf = requestAnimationFrame(frame);

  function stopSpeaking() { if (S.speaking) { clearInterval(S.speaking.timer); S.speaking.done(); S.speaking = null; } S.visT = [0.1, 0]; }
  const api = {
    variant: opts.variant || 'felt', name: opts.name || '',
    setState(s) { S.state = ['idle', 'listening', 'thinking', 'speaking'].includes(s) ? s : 'idle'; if (S.state === 'thinking' && S.exprName === 'neutral') S.target = EXPRESSIONS.thinking; else if (S.exprName === 'neutral') S.target = EXPRESSIONS.neutral; },
    setExpression(name, intensity = 1) { intensity *= S.expressive; const n = EXPRESSIONS[name] ? name : EXPR_ALIAS[name] || 'neutral'; S.exprName = n; const a = EXPRESSIONS.neutral, b = EXPRESSIONS[n], o = {}; for (const key in a) o[key] = key === 'arc' ? (intensity > 0.5 ? b.arc : 0) : lerp(a[key], b[key], intensity); S.target = o; },
    playGesture(name) { if (!GEST[name]) return false; S.gesture = name; S.gT = 0; return true; },
    // takes the name of a mouth shape, or the { aa, ih, ou, ee, oh } (0 to 1) that the voice component gives
    setViseme(v, weight = 1) { if (v && typeof v === 'object') { const [name, value] = strongest(v); weight *= Math.min(1, value * 1.25); v = value < 0.06 ? 'sil' : name; } const s = VISEMES[v] || VISEMES.sil; S.visT = [s[0], s[1] * weight * (0.55 + 0.45 * S.expressive)]; },
    // can be called as speak('text') or, like the main program, as speak({ text, analyser, durationMs })
    speak(arg, o = {}) {
      stopSpeaking(); const q = typeof arg === 'object' && arg ? arg : { text: arg, durationMs: o.duration ? o.duration * 1000 : undefined };
      // turns the text into beats and mouth shapes (kana.js also handles contracted sounds, long vowels, double consonants and text with kanji)
      const text = String(q.text || ''), count = Math.max(textToMorae(text).length, 1); const total = q.durationMs ?? count * 115; const shapes = createTextVisemes(text);
      const buf = q.analyser ? new Uint8Array(q.analyser.fftSize) : null; const t0 = performance.now();
      return new Promise((done) => {
        const timer = setInterval(() => {
          const progress = (performance.now() - t0) / total;
          if (progress >= 1) { stopSpeaking(); return; }
          let weight = 1;
          if (buf) { q.analyser.getByteTimeDomainData(buf); let sum = 0; for (const v of buf) sum += (v - 128) * (v - 128); weight = Math.min(1, Math.sqrt(sum / buf.length) / 18); }
          const [name, value] = strongest(shapes(progress));
          api.setViseme(weight < 0.08 || value < 0.06 ? 'sil' : name, (0.35 + 0.65 * weight) * Math.min(1, value / 0.7));
        }, 33);
        S.speaking = { timer, done };
      });
    },
    stopSpeaking,
    dispose() { disposed = true; cancelAnimationFrame(raf); stopSpeaking(); ro && ro.disconnect(); renderer.dispose(); canvas.remove(); },
    debug: { step(dt) { update(dt); renderer.render(scene, camera); }, turn(a) { S.turnBase = a; root.rotation.y = a; renderer.render(scene, camera); }, snapshot: () => ({ gaze: [...S.gaze], state: S.state, expression: S.exprName, viseme: [...S.vis], gesture: S.gesture, heads: +(topY / (hy * 2)).toFixed(2) }) },
  };
  return api;
}
export const EXPRESSION_NAMES = Object.keys(EXPRESSIONS);
export const GESTURE_NAMES = ['walk', 'wave', 'nod', 'bow', 'cheer', 'shake', 'tilt'];
