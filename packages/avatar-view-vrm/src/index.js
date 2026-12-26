// 3D (VRM) avatar view. Same interface as the 2D view (createAvatarView), so the host can swap them.
//
//   const view = await createVrmAvatarView(container, { appearance, name, vrmData | vrmUrl })
//   view.setState("idle" | "listening" | "thinking" | "speaking")
//   view.setExpression("neutral" | "happy" | "angry" | "sad" | "surprised" | "relaxed" | "worried", intensity)
//   view.playGesture("nod" | "shake" | "wave" | "bow" | "think")
//   view.speak({ text, analyser, durationMs }); view.setViseme({ aa, ih, ou, ee, oh }); view.stopSpeaking()
//   view.dispose()
//
// Throws when WebGL is missing or the model cannot be read, so the host can fall back to the 2D view.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { VRMLoaderPlugin, VRMUtils } from "@pixiv/three-vrm";
import { createTextVisemes } from "./kana.js";
import { tintVrm } from "./tint.js";

const VISEMES = ["aa", "ih", "ou", "ee", "oh"];
const EMOTIONS = ["happy", "angry", "sad", "relaxed", "surprised"];
// expression name -> emotion weights at intensity 1
const EXPRESSIONS = {
  neutral: {},
  happy: { happy: 1 },
  angry: { angry: 1 },
  sad: { sad: 1 },
  surprised: { surprised: 1 },
  relaxed: { relaxed: 0.8 },
  worried: { sad: 0.55, surprised: 0.15 },
};
const FRAMING = {
  face: { height: 0.42, drop: 0.03 },
  bust: { height: 0.66, drop: 0.1 },
  upper: { height: 0.98, drop: 0.24 },
  full: { height: 1.9, drop: 0.72 },
};
const STYLE_ID = "afv3-style";
const CSS = `.afv3-root{position:relative;overflow:hidden}.afv3-canvas{display:block;width:100%;height:100%;touch-action:pan-y}`;

const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const smooth = (t) => t * t * (3 - 2 * t);
const bump = (t) => Math.sin(Math.PI * clamp(t)); // 0 -> 1 -> 0
const hold = (t, rise = 0.25, fall = 0.25) => (t < rise ? smooth(t / rise) : t > 1 - fall ? smooth((1 - t) / fall) : 1);
// layered sines with unrelated periods: smooth, and does not visibly repeat
const drift = (t, seed) => (Math.sin(t * 0.61 + seed) + Math.sin(t * 1.13 + seed * 2.3) * 0.6 + Math.sin(t * 2.71 + seed * 5.1) * 0.25) / 1.85;
const damp = (current, target, rate, dt) => current + (target - current) * (1 - Math.exp(-rate * dt));

// Gestures add rotations (radians, VRM 1.0 axes: +x bends forward, +y turns to the avatar's left) on top of the idle pose.
const GESTURES = {
  nod: { ms: 900, pose: (t) => ({ head: [0.22 * bump(t * 2 % 1) * (t < 0.5 ? 1 : 0.7), 0, 0], neck: [0.06 * bump(t), 0, 0] }) },
  shake: { ms: 1000, pose: (t) => ({ head: [0, 0.3 * Math.sin(t * Math.PI * 4) * bump(t), 0] }) },
  bow: {
    ms: 1700,
    pose: (t) => { const k = hold(t, 0.3, 0.35); return { spine: [0.2 * k, 0, 0], chest: [0.1 * k, 0, 0], neck: [0.08 * k, 0, 0], head: [0.1 * k, 0, 0], hips: [0.06 * k, 0, 0] }; },
  },
  // the right arm starts from zero for these two (see armTakeover), so the values are whole-arm poses
  wave: {
    ms: 2000,
    pose: (t) => {
      const k = hold(t, 0.2, 0.24), swing = Math.sin(t * Math.PI * 7) * 0.3 * k;
      return { rightUpperArm: [-0.35 * k, (-0.62 + swing) * k, 1.22 - 0.17 * k], rightLowerArm: [0, 0.22 + 2.08 * k, 0.06 * (1 - k)], rightHand: [0, 0, 0.08 + swing * 0.3], head: [0, 0, 0.07 * k], spine: [0, 0, 0.03 * k] };
    },
  },
  think: {
    ms: 2600,
    pose: (t) => {
      const k = hold(t, 0.2, 0.22);
      return { rightUpperArm: [-0.45 * k, 0.42 * k, 1.22 - 0.17 * k], rightLowerArm: [0, 0.22 + 1.9 * k, 0.06 * (1 - k)], rightHand: [0, 0, 0.08], head: [-0.05 * k, -0.1 * k, 0.09 * k], neck: [0, -0.05 * k, 0.04 * k] };
    },
  },
};

function toArrayBuffer(data) {
  if (data instanceof ArrayBuffer) return data;
  if (ArrayBuffer.isView(data)) return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
  throw new TypeError("vrmData must be an ArrayBuffer or a typed array");
}

async function loadVrm({ vrmData, vrmUrl }) {
  if (!vrmData && !vrmUrl) throw new Error("createVrmAvatarView needs vrmData or vrmUrl");
  const buffer = vrmData ? toArrayBuffer(vrmData) : await (await fetch(vrmUrl)).arrayBuffer();
  const loader = new GLTFLoader();
  loader.register((parser) => new VRMLoaderPlugin(parser));
  const gltf = await loader.parseAsync(buffer, "");
  const vrm = gltf.userData.vrm;
  if (!vrm) throw new Error("the file has no VRM data");
  VRMUtils.removeUnnecessaryVertices(gltf.scene);
  VRMUtils.combineSkeletons(gltf.scene);
  VRMUtils.rotateVRM0(vrm);
  vrm.scene.traverse((object) => { object.frustumCulled = false; });
  return vrm;
}

/** Reads the licence fields a host should record and show. */
export function vrmLicense(vrm) {
  const meta = vrm.meta ?? {};
  if (meta.metaVersion === "0") return { title: meta.title, author: meta.author, license: meta.licenseName, commercial: meta.commercialUssageName, url: meta.otherLicenseUrl || meta.otherPermissionUrl || null };
  return { title: meta.name, author: (meta.authors ?? []).join(", "), license: meta.licenseUrl, commercial: meta.commercialUsage, credit: meta.creditNotation, url: meta.licenseUrl ?? null };
}

export async function createVrmAvatarView(container, options = {}) {
  const { appearance, framing = "upper", tint = true, background = true, pixelRatio, manualClock = false, energy = 1 } = options;
  const style = appearance?.style ?? {};

  const probe = document.createElement("canvas");
  if (!(probe.getContext("webgl2") || probe.getContext("webgl"))) throw new Error("WebGL is not available");

  const vrm = await loadVrm(options);
  const tinted = tint ? tintVrm(vrm, {
    hair: style.hair?.color, brow: style.hair?.color, eyes: style.eyes?.color, skin: style.skin,
    outfit: style.outfit?.color, accent: style.outfit?.accent,
    ...(typeof tint === "object" ? tint : {}),
  }) : [];

  if (!document.getElementById(STYLE_ID)) {
    const tag = document.createElement("style");
    tag.id = STYLE_ID; tag.textContent = CSS;
    document.head.append(tag);
  }
  container.classList.add("afv3-root");
  const previousBackground = container.style.background;
  if (background) {
    const base = style.scene?.color ?? "#dfe9f3", accent = style.scene?.accent ?? "#ffffff";
    container.style.background = typeof background === "string" ? background
      : `radial-gradient(120% 90% at 50% 18%, #ffffffcc 0%, ${base} 46%, color-mix(in srgb, ${base} 78%, ${accent}) 100%)`;
  }

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);
  const canvas = renderer.domElement;
  canvas.className = "afv3-canvas";
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", options.name ? `${options.name}のアバター` : "アバター");
  container.replaceChildren(canvas);

  const scene = new THREE.Scene();
  scene.add(vrm.scene);
  const key = new THREE.DirectionalLight(0xffffff, Math.PI * 0.82);
  key.position.set(0.6, 1.4, 2).normalize();
  scene.add(key, new THREE.AmbientLight(0xffffff, 0.55));
  const camera = new THREE.PerspectiveCamera(22, 1, 0.1, 20);
  const gazeTarget = new THREE.Object3D();
  scene.add(gazeTarget);
  if (vrm.lookAt) vrm.lookAt.target = gazeTarget;

  const humanoid = vrm.humanoid;
  const flip = vrm.meta?.metaVersion === "0" ? -1 : 1; // VRM 0.x faces the other way, so x and z turn the other way
  const bone = (name) => humanoid.getNormalizedBoneNode(name);
  const BONES = ["hips", "spine", "chest", "upperChest", "neck", "head", "leftShoulder", "rightShoulder", "leftUpperArm", "rightUpperArm", "leftLowerArm", "rightLowerArm", "leftHand", "rightHand"].filter(bone);
  const expressions = vrm.expressionManager;
  const has = (name) => Boolean(expressions?.getExpression(name));
  const surprisedName = has("surprised") ? "surprised" : has("Surprised") ? "Surprised" : null;
  const expressionName = (emotion) => (emotion === "surprised" ? surprisedName : has(emotion) ? emotion : null);

  vrm.update(0);
  const headRest = new THREE.Vector3();
  (bone("head") ?? vrm.scene).getWorldPosition(headRest);
  const eyeHeight = headRest.y + 0.07;

  let width = 0, height = 0;
  const frame = () => {
    const w = container.clientWidth || 320, h = container.clientHeight || 400;
    if (w === width && h === height) return;
    width = w; height = h;
    renderer.setPixelRatio(pixelRatio ?? Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const shot = FRAMING[framing] ?? FRAMING.upper;
    const tall = Math.max(shot.height, 0.56 / camera.aspect); // keep both shoulders in a narrow container
    const distance = tall / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const lookY = eyeHeight - shot.drop - (tall - shot.height) * 0.3;
    camera.position.set(0, lookY + 0.02, distance);
    camera.lookAt(0, lookY, 0);
    camera.updateProjectionMatrix();
  };
  const resizeObserver = new ResizeObserver(() => { frame(); if (manualClock) draw(); });
  resizeObserver.observe(container);
  frame();

  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const seed = Math.random() * 100;
  const now = { t: 0 };
  let state = "idle", stateBlend = { listening: 0, thinking: 0, speaking: 0 };
  const emotion = Object.fromEntries(EMOTIONS.map((e) => [e, 0]));
  let emotionTarget = { relaxed: 0.4 };
  const mouth = Object.fromEntries(VISEMES.map((v) => [v, 0]));
  let speech = null, speechId = 0, visemeInput = null, visemeAt = -1, speechEnergy = 0;
  let blink = { next: 1.2 + Math.random() * 2, start: -1, double: false }, blinkValue = 0;
  let glance = { x: 0, y: 0, until: 0, next: 2 + Math.random() * 3 };
  const gaze = new THREE.Vector2(), pointer = new THREE.Vector2(), pointerSeen = { at: -10 };
  let gesture = null, poseOverride = null;
  let alive = true, raf = 0, visible = true, frames = 0, lastFrameMs = 0;

  const onPointer = (event) => {
    const rect = container.getBoundingClientRect();
    pointer.set(clamp(((event.clientX - rect.left) / rect.width) * 2 - 1, -1.6, 1.6), clamp(-(((event.clientY - rect.top) / rect.height) * 2 - 1), -1.4, 1.4));
    pointerSeen.at = now.t;
  };
  window.addEventListener("pointermove", onPointer, { passive: true });

  function updateBlink(t) {
    if (blink.start < 0 && t >= blink.next) blink.start = t;
    if (blink.start < 0) return 0;
    const p = (t - blink.start) / 0.15;
    if (p >= 1) {
      blink.start = -1;
      if (!blink.double && Math.random() < 0.18) { blink.double = true; blink.next = t + 0.09; }
      else { blink.double = false; blink.next = t + 1.6 + Math.random() * Math.random() * 6.5 + (state === "thinking" ? 0.8 : 0); }
      return 0;
    }
    return p < 0.4 ? smooth(p / 0.4) : smooth((1 - p) / 0.6);
  }

  function updateGaze(t, dt) {
    // look at the viewer; now and then glance away, more often while thinking
    if (t >= glance.next) {
      const away = state === "thinking" ? 0.9 : state === "listening" ? 0.15 : 0.45;
      const far = Math.random() < away;
      glance.x = far ? (Math.random() < 0.5 ? -1 : 1) * (0.25 + Math.random() * 0.5) : (Math.random() - 0.5) * 0.12;
      glance.y = far ? (state === "thinking" ? 0.25 + Math.random() * 0.3 : (Math.random() - 0.6) * 0.3) : (Math.random() - 0.5) * 0.06;
      glance.until = t + (far ? 0.5 + Math.random() * 1.3 : 1.2 + Math.random() * 2.4);
      glance.next = glance.until + (far ? 0.3 : 0);
      if (far && Math.random() < 0.5 && blink.start < 0) blink.next = Math.min(blink.next, t + 0.05); // people blink when the eyes jump
    }
    const follow = t - pointerSeen.at < 4 ? 0.45 : 0;
    const tx = glance.x + pointer.x * follow, ty = glance.y + pointer.y * follow * 0.6;
    gaze.x = damp(gaze.x, tx, 14, dt); gaze.y = damp(gaze.y, ty, 14, dt);
    gazeTarget.position.set(camera.position.x + gaze.x * 1.1, eyeHeight + gaze.y * 0.8, camera.position.z);
  }

  function updateSpeech(t, dt) {
    let target = null;
    if (visemeInput && t - visemeAt < 0.25) target = visemeInput; // phoneme stream from the voice wins
    else if (speech) {
      const progress = (performance.now() - speech.start) / speech.durationMs;
      if (progress >= 1 && !manualClock) stopSpeaking();
      else if (speech.samples) {
        speech.analyser.getFloatTimeDomainData(speech.samples);
        let sum = 0;
        for (const v of speech.samples) sum += v * v;
        const volume = clamp(Math.sqrt(sum / speech.samples.length) * 6.5);
        const shape = speech.fromText(clamp(progress % 1));
        // loudness opens the mouth, the text picks its shape
        const total = VISEMES.reduce((s, v) => s + shape[v], 0) || 1;
        target = Object.fromEntries(VISEMES.map((v) => [v, volume * (0.35 * (v === "aa") + 0.65 * (shape[v] / total))]));
        if (!VISEMES.some((v) => shape[v] > 0)) target.aa = volume * 0.8;
      } else target = speech.fromText(manualClock ? (t - speech.startT) / (speech.durationMs / 1000) : progress);
    }
    let open = 0;
    for (const v of VISEMES) {
      mouth[v] = damp(mouth[v], clamp(target?.[v] ?? 0), target ? 26 : 18, dt);
      open += mouth[v];
    }
    speechEnergy = damp(speechEnergy, clamp(open * 1.4), 6, dt);
  }

  const pose = {};
  const add = (name, x, y, z) => { const p = pose[name]; if (p) { p[0] += x; p[1] += y; p[2] += z; } };

  function updatePose(t, dt) {
    for (const name of BONES) pose[name] = [0, 0, 0];
    const calm = still.matches ? 0.25 : 1;
    const e = energy * calm;
    for (const key of Object.keys(stateBlend)) stateBlend[key] = damp(stateBlend[key], state === key ? 1 : 0, 5, dt);
    const { listening, thinking, speaking } = stateBlend;

    // arms down from the T pose, with a little life in them
    const armSway = drift(t * 0.5, seed + 9) * 0.025 * e;
    add("leftUpperArm", 0.06, 0, -1.22 + armSway); add("rightUpperArm", 0.06, 0, 1.22 - armSway);
    add("leftLowerArm", 0, -0.22, -0.06); add("rightLowerArm", 0, 0.22, 0.06);
    add("leftHand", 0, 0, -0.08); add("rightHand", 0, 0, 0.08);

    // breathing
    const breath = Math.sin(t * (1.45 + 0.25 * speaking) + drift(t * 0.2, seed) * 0.8);
    add("chest", -0.018 * breath * e, 0, 0); add("spine", 0.008 * breath * e, 0, 0);
    add("leftShoulder", 0, 0, -0.012 * breath * e); add("rightShoulder", 0, 0, 0.012 * breath * e);

    // weight shifting and small head movement
    add("hips", 0, drift(t * 0.21, seed + 1) * 0.05 * e, drift(t * 0.17, seed + 2) * 0.018 * e);
    add("spine", drift(t * 0.26, seed + 3) * 0.015 * e, drift(t * 0.23, seed + 4) * 0.03 * e, -drift(t * 0.17, seed + 2) * 0.014 * e);
    add("neck", drift(t * 0.43, seed + 5) * 0.02 * e, 0, 0);
    add("head", drift(t * 0.37, seed + 6) * 0.03 * e, drift(t * 0.31, seed + 7) * 0.05 * e, drift(t * 0.29, seed + 8) * 0.03 * e);

    // the head follows the eyes part of the way
    add("neck", -gaze.y * 0.1, -gaze.x * 0.12, 0); add("head", -gaze.y * 0.16, -gaze.x * 0.22, 0);

    // states
    add("spine", 0.05 * listening, 0, 0); add("head", 0.03 * listening, 0, 0.07 * listening);
    add("head", -0.05 * thinking, 0, -0.09 * thinking); add("neck", 0, 0.04 * thinking, 0);
    const beat = speechEnergy * speaking;
    add("head", (0.035 * Math.sin(t * 5.3 + seed) + 0.03) * beat * e, 0.03 * Math.sin(t * 2.9 + seed) * beat * e, 0.02 * Math.sin(t * 3.7) * beat * e);
    add("chest", 0.012 * beat, 0, 0);

    // emotions lean the body a little
    add("head", 0.09 * emotion.sad - 0.05 * emotion.surprised - 0.02 * emotion.happy + 0.03 * emotion.angry, 0, 0.04 * emotion.happy * Math.sin(t * 1.9));
    add("spine", 0.035 * emotion.sad - 0.03 * emotion.surprised, 0, 0);
    add("leftShoulder", 0, 0, 0.05 * emotion.sad - 0.06 * emotion.surprised); add("rightShoulder", 0, 0, -0.05 * emotion.sad + 0.06 * emotion.surprised);

    if (gesture) {
      const p = (t - gesture.start) / gesture.seconds;
      if (p >= 1) gesture = null;
      else {
        const offsets = gesture.pose(p);
        if (gesture.armTakeover) for (const name of ["rightUpperArm", "rightLowerArm", "rightHand"]) pose[name] = [0, 0, 0];
        for (const [name, [x, y, z]] of Object.entries(offsets)) add(name, x, y, z);
      }
    }
    for (const name of BONES) {
      const [x, y, z] = poseOverride?.[name] ?? pose[name];
      bone(name).rotation.set(x * flip, y, z * flip);
    }
  }

  function updateFace(t, dt) {
    const talking = VISEMES.reduce((s, v) => s + mouth[v], 0);
    for (const name of EMOTIONS) emotion[name] = damp(emotion[name], emotionTarget[name] ?? 0, 7, dt);
    // emotion presets also move the mouth, so they give way while the mouth is talking
    const giveWay = 1 - 0.55 * clamp(talking * 1.5);
    let eyesClosedByEmotion = 0;
    for (const name of EMOTIONS) {
      const target = expressionName(name);
      if (!target) continue;
      expressions.setValue(target, emotion[name] * giveWay);
      if (name === "happy") eyesClosedByEmotion += emotion[name] * 0.9;
      if (name === "relaxed") eyesClosedByEmotion += emotion[name] * 0.4;
    }
    for (const v of VISEMES) if (has(v)) expressions.setValue(v, mouth[v] * (1 - 0.3 * emotion.happy));
    blinkValue = updateBlink(t);
    if (has("blink")) expressions.setValue("blink", blinkValue * clamp(1 - eyesClosedByEmotion));
  }

  function step(dt) {
    dt = Math.min(dt, 0.1);
    now.t += dt;
    updateGaze(now.t, dt);
    updateSpeech(now.t, dt);
    updatePose(now.t, dt);
    updateFace(now.t, dt);
    vrm.update(dt);
  }
  function draw() {
    const started = performance.now();
    renderer.render(scene, camera);
    lastFrameMs = performance.now() - started;
    frames++;
  }

  let last = performance.now();
  const loop = (time) => {
    if (!alive) return;
    raf = requestAnimationFrame(loop);
    const dt = (time - last) / 1000;
    last = time;
    if (!visible || document.hidden) return;
    step(dt);
    draw();
  };
  const intersection = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; });
  intersection.observe(container);
  // settle hair and clothes before the first visible frame
  for (let i = 0; i < 30; i++) step(1 / 30);
  draw();
  if (!manualClock) raf = requestAnimationFrame((time) => { last = time; loop(time); });

  function stopSpeaking() {
    speechId++;
    speech = null; visemeInput = null;
  }

  return {
    kind: "vrm",
    license: vrmLicense(vrm),
    tinted,
    setState(next) { state = next; container.dataset.state = next; },
    setExpression(name, intensity = 1) {
      const weights = EXPRESSIONS[name] ?? {};
      emotionTarget = Object.fromEntries(Object.entries(weights).map(([k, v]) => [k, v * clamp(intensity)]));
      container.dataset.expression = name;
    },
    playGesture(name) {
      const g = GESTURES[name];
      if (!g || still.matches) return;
      gesture = { start: now.t, seconds: g.ms / 1000, pose: g.pose, armTakeover: name === "wave" || name === "think" };
    },
    speak({ text = "", analyser, durationMs } = {}) {
      const id = ++speechId;
      speech = {
        id, analyser, start: performance.now(), startT: now.t, durationMs: durationMs ?? Math.max(600, text.length * 110),
        samples: analyser ? new Float32Array(analyser.fftSize) : null, fromText: createTextVisemes(text),
      };
    },
    setViseme(values) { visemeInput = values; visemeAt = now.t; },
    stopSpeaking,
    resize: frame,
    dispose() {
      alive = false;
      cancelAnimationFrame(raf);
      resizeObserver.disconnect(); intersection.disconnect();
      window.removeEventListener("pointermove", onPointer);
      VRMUtils.deepDispose(vrm.scene);
      renderer.dispose();
      container.classList.remove("afv3-root");
      container.style.background = previousBackground;
      container.replaceChildren();
    },
    // for tests, screenshots and reviews: drive the clock by hand and read what the face is doing
    debug: {
      vrm, renderer, camera,
      setPose(next) { poseOverride = next; },
      // advance draws one frame at the end; simulate does not draw at all
      advance(seconds, fps = 30) { const n = Math.max(1, Math.round(seconds * fps)); for (let i = 0; i < n; i++) step(seconds / n); draw(); },
      simulate(seconds, fps = 30, each) { const n = Math.max(1, Math.round(seconds * fps)); for (let i = 0; i < n; i++) { step(seconds / n); each?.(); } },
      snapshot: () => ({ t: now.t, state, frames, lastFrameMs, blink: blinkValue, mouth: { ...mouth }, emotion: { ...emotion }, gaze: { x: gaze.x, y: gaze.y }, gesture: Boolean(gesture), triangles: renderer.info.render.triangles, calls: renderer.info.render.calls }),
      expressions: () => Object.keys(expressions?.expressionMap ?? {}),
    },
  };
}

export { tintVrm } from "./tint.js";
export { textToMorae, createTextVisemes } from "./kana.js";
