// A head of Gaussian splats (LAM) drawn by gsplat-flame-avatar-renderer. Its files are not in this repository: see README.md.
import { loadJson } from "./files.mjs";
import { morphHere } from "./splat-morphs.mjs";
import { paintLighter } from "./splat-paint.mjs";

const both = (name, v) => ({ [`${name}Left`]: v, [`${name}Right`]: v });
const SHAPES = {
  aa: { jawOpen: 0.46, ...both("mouthLowerDown", 0.25), ...both("mouthUpperUp", 0.12) },
  ih: { jawOpen: 0.12, ...both("mouthStretch", 0.4), ...both("mouthLowerDown", 0.2) },
  ou: { jawOpen: 0.12, mouthPucker: 0.55, mouthFunnel: 0.25 },
  ee: { jawOpen: 0.24, ...both("mouthStretch", 0.3), ...both("mouthLowerDown", 0.2) },
  oh: { jawOpen: 0.3, mouthFunnel: 0.5, mouthPucker: 0.25 },
};
const MOODS = {
  neutral: both("mouthSmile", 0.08),
  happy: { ...both("mouthSmile", 0.62), ...both("cheekSquint", 0.45), ...both("eyeSquint", 0.3) },
  worried: { browInnerUp: 0.75, ...both("mouthFrown", 0.35), ...both("eyeSquint", 0.12) },
};
const KEYS = [...new Set([...Object.values(SHAPES), ...Object.values(MOODS)].flatMap(Object.keys))];
const bytes = (base64) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));

export async function create(container, { folder, light, pixelRatio }) {
  const { GaussianSplatRenderer, JSZip } = await import(new URL(`${folder}/renderer.js`, document.baseURI).href);
  const zip = new JSZip();
  zip.folder("head");
  for (const part of ["skin", "animation", "gaussians"]) {
    for (const [name, data] of Object.entries((await loadJson(`${folder}/${part}.json`)).files)) zip.file(`head/${name}`, bytes(data));
  }
  const packed = await zip.generateAsync({ type: "blob", compression: "STORE" });

  let mood = MOODS.neutral, mouth = {}, talking = false, last = performance.now(), nextBlink = last + 2000, blinkFrom = -1e9, frames = 0;
  const face = Object.fromEntries(KEYS.map((k) => [k, 0]));
  const getExpressionData = () => {
    const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (now > nextBlink) { blinkFrom = now; nextBlink = now + 2200 + Math.random() * 3000; }
    const b = (now - blinkFrom) / 240, blink = b > 1 ? 0 : Math.sin(Math.PI * b);
    const target = {};
    for (const [k, v] of Object.entries(mood)) target[k] = v * (talking && k.startsWith("mouth") ? 0.5 : 1);
    for (const [shape, open] of Object.entries(mouth)) for (const [k, v] of Object.entries(SHAPES[shape])) target[k] = (target[k] ?? 0) + v * open;
    for (const k of KEYS) face[k] += ((target[k] ?? 0) - face[k]) * (1 - Math.exp(-dt * (talking ? 28 : 7)));
    return { ...face, eyeBlinkLeft: blink, eyeBlinkRight: blink };
  };
  const getNeckPose = () => { const t = performance.now() / 1000; return { neck: [Math.sin(t * 1.7) * 0.022, Math.sin(t * 0.8) * 0.045, Math.sin(t * 0.6 + 1) * 0.025] }; };

  // The renderer reads its parts from URLs, and the page has them in memory: hand them over while it loads.
  const ownFetch = window.fetch, ownCreate = URL.createObjectURL, blobs = new Map();
  URL.createObjectURL = (blob) => { const url = ownCreate.call(URL, blob); if (blob instanceof Blob) blobs.set(url, blob); return url; };
  window.fetch = (input, init) => {
    const url = typeof input === "string" ? input : input.url;
    if (url.endsWith("/head.zip")) return Promise.resolve(new Response(packed));
    return blobs.has(url) ? Promise.resolve(new Response(blobs.get(url))) : ownFetch.call(window, input, init);
  };
  const box = container.appendChild(document.createElement("div"));
  box.style.cssText = "position:absolute;inset:0";
  // It takes the screen's own sharpness and has no option for less, so for that the page says that the screen is less sharp.
  const ownRatio = Object.getOwnPropertyDescriptor(window, "devicePixelRatio");
  if (pixelRatio) Object.defineProperty(window, "devicePixelRatio", { value: Math.min(pixelRatio, devicePixelRatio), configurable: true });
  let r;
  try {
    r = await GaussianSplatRenderer.create(box, new URL("head.zip", document.baseURI).href, { backgroundColor: "0xbdb9a9", getChatState: () => "Idle", getExpressionData, getNeckPose });
  } finally { window.fetch = ownFetch; URL.createObjectURL = ownCreate; blobs.clear(); if (pixelRatio) { delete window.devicePixelRatio; if (ownRatio) Object.defineProperty(window, "devicePixelRatio", ownRatio); } }

  const { viewer } = r, { splatMesh, camera } = viewer;
  // It fades in over a count of frames, which takes most of a minute on a slow device: show all of it at once.
  splatMesh.updateVisibleRegionFadeDistance = () => { splatMesh.material.uniforms.fadeInComplete.value = 1; splatMesh.material.uniformsNeedUpdate = true; splatMesh.visibleRegionChanging = false; };
  camera.zoom = 5.1 * Math.min(1, Math.max(0.8, container.clientWidth / container.clientHeight / 0.66));
  camera.updateProjectionMatrix();
  camera.position.set(0, 1.69, 2);
  camera.lookAt(0, 1.64, 0);
  const draw = viewer.render.bind(viewer);
  viewer.render = () => { frames += 1; draw(); };
  if (light) {
    // Not before it has drawn: until then it still fills the texture that is given back here.
    for (let i = 0; frames < 3; i++) { if (i > 600) throw new Error("the head was not drawn"); await new Promise(requestAnimationFrame); }
    morphHere(r);
    paintLighter(r);
  }
  return {
    renderer: r,
    setState(state) { talking = state === "speaking"; },
    setExpression(name) { mood = MOODS[name] ?? MOODS.neutral; },
    setViseme(v) { mouth = v; },
    playGesture() {}, speak() {}, stopSpeaking() { mouth = {}; },
    draws: () => frames, notes: () => ({ splats: splatMesh.getSplatCount?.() ?? null }),
    dispose() {
      // It takes its canvas away twice; the second time throws, and its WebGL context would be left behind.
      viewer.rootElement.removeChild = (node) => { node.remove(); return node; };
      r.dispose();
      box.remove();
    },
  };
}
