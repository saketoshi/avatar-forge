// 3D (VRM) avatar view. Same interface as the 2D view (createAvatarView), so the host can swap them.
//
//   const view = await createVrmAvatarView(container, { appearance, name, vrmData | vrmUrl })
//   view.setState("idle" | "listening" | "thinking" | "speaking")
//   view.setExpression("neutral" | "happy" | "angry" | "sad" | "surprised" | "relaxed" | "worried", intensity)
//   view.playGesture("nod" | "shake" | "wave" | "bow" | "think")
//   view.speak({ text, analyser, durationMs }); view.setViseme({ aa, ih, ou, ee, oh }); view.stopSpeaking()
//   view.dispose()
//
// Options: framing ("face" | "bust" | "upper" | "full"), motion (see style.js: how big and fast this character moves),
// animations ({ idle, talking } as .vrma bytes: authored loops under the procedural layer), tint, background.
//
// Throws when WebGL is missing or the model cannot be read, so the host can fall back to the 2D view.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { VRMLoaderPlugin, VRMUtils } from "@pixiv/three-vrm";
import { VRMAnimationLoaderPlugin, VRMLookAtQuaternionProxy, createVRMAnimationClip } from "@pixiv/three-vrm-animation";
import { addAccessory, addEmotionMarks, addLabCoatProps } from "./accessories.js";
import { NEUTRAL_MOTION } from "./style.js";
import { createTextVisemes } from "./kana.js";
import { tintVrm } from "./tint.js";

const VISEMES = ["aa", "ih", "ou", "ee", "oh"];
const EMOTIONS = ["happy", "angry", "sad", "relaxed", "surprised", "worried"];
// VRoid models carry separate brow, eye and mouth shapes besides the whole-face presets. Driving the parts gives
// expressions the presets cannot: a worried face that is not a sad one, anger without bared teeth, and brows and eyes
// that keep their feeling while the mouth is busy talking.
const FACE_PARTS = {
  happy: { BRW_Joy: 1, EYE_Joy: 1, MTH_Joy: 1 },
  relaxed: { BRW_Fun: 1, EYE_Joy: 0.2, MTH_Fun: 1 },
  sad: { BRW_Sorrow: 1, EYE_Sorrow: 0.75, MTH_Sorrow: 0.35, MTH_Down: 0.65 },
  angry: { BRW_Angry: 1.7, EYE_Angry: 1.1, MTH_Down: 1.1, MTH_Angry: 0.3 },
  surprised: { BRW_Surprised: 1, EYE_Surprised: 1, MTH_Surprised: 0.85 },
  worried: { BRW_Sorrow: 0.85, EYE_Surprised: 0.3, MTH_Down: 0.5, MTH_Sorrow: 0.15 },
};
// without those parts, "worried" is mixed from the presets
const PRESET_MIX = { worried: { sad: 0.55, surprised: 0.15 } };
// expression name -> emotion weights at intensity 1
const EXPRESSIONS = {
  neutral: {},
  happy: { happy: 1 },
  angry: { angry: 1 },
  sad: { sad: 1 },
  surprised: { surprised: 1 },
  relaxed: { relaxed: 0.8 },
  worried: { worried: 1 },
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
/** A white or near-white jacket is read as a lab coat. */
const isLabCoat = (outfit) => {
  if (outfit?.kind !== "jacket" || !/^#[0-9a-f]{6}$/i.test(outfit.color ?? "")) return false;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(outfit.color.slice(i, i + 2), 16));
  return Math.min(r, g, b) >= 215 && Math.max(r, g, b) - Math.min(r, g, b) <= 24;
};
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
  // "arm" is a whole pose for the right arm (from the T pose), blended in by "weight" over whatever the arm was doing
  wave: {
    ms: 2000,
    pose: (t) => {
      const k = hold(t, 0.2, 0.24), swing = Math.sin(t * Math.PI * 7) * 0.3;
      return { weight: k, arm: { rightUpperArm: [-0.35, -0.62 + swing, 1.05], rightLowerArm: [0, 2.3, 0], rightHand: [0, 0, 0.08 + swing * 0.3] }, head: [0, 0, 0.07 * k], spine: [0, 0, 0.03 * k] };
    },
  },
  think: {
    ms: 2600,
    pose: (t) => {
      const k = hold(t, 0.2, 0.22);
      return { weight: k, arm: { rightUpperArm: [-0.45, 0.42, 1.05], rightLowerArm: [0, 2.12, 0], rightHand: [0, 0, 0.08] }, head: [-0.05 * k, -0.1 * k, 0.09 * k], neck: [0, -0.05 * k, 0.04 * k] };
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
  // VRM 0.x keeps the names of its face shapes on the primitives, where three.js does not look for them
  for (const mesh of gltf.parser.json.meshes ?? []) {
    const names = mesh.extras?.targetNames ?? mesh.primitives?.[0]?.extras?.targetNames;
    if (!names?.length) continue;
    const base = THREE.PropertyBinding.sanitizeNodeName(mesh.name ?? "");
    gltf.scene.traverse((object) => {
      if (!object.isMesh || object.morphTargetInfluences?.length !== names.length) return;
      if (object.name !== base && !object.name.startsWith(`${base}_`)) return;
      object.morphTargetDictionary = Object.fromEntries(names.map((name, index) => [name, index]));
    });
  }
  VRMUtils.removeUnnecessaryVertices(gltf.scene);
  VRMUtils.combineSkeletons(gltf.scene);
  VRMUtils.rotateVRM0(vrm);
  vrm.scene.traverse((object) => {
    object.frustumCulled = false;
    // a skirt's waistband sits just under the hem of the top and pokes through when the body bends,
    // so the top is drawn as if a few millimetres nearer
    for (const material of object.isMesh ? [object.material].flat() : []) {
      if (/Tops/i.test(material.name) && !material.isOutline) { material.polygonOffset = true; material.polygonOffsetFactor = -2; material.polygonOffsetUnits = -2500; }
    }
  });
  return vrm;
}

const FINGERS = ["left", "right"].flatMap((side) => ["Thumb", "Index", "Middle", "Ring", "Little"].flatMap((finger) =>
  ["Metacarpal", "Proximal", "Intermediate", "Distal"].map((part) => `${side}${finger}${part}`)));

async function loadClips(vrm, animations = {}) {
  const clips = {};
  if (vrm.lookAt && Object.values(animations).some(Boolean)) {
    const proxy = new VRMLookAtQuaternionProxy(vrm.lookAt);
    proxy.name = "lookAtQuaternionProxy";
    vrm.scene.add(proxy);
  }
  for (const [name, data] of Object.entries(animations)) {
    if (!data) continue;
    const loader = new GLTFLoader();
    loader.register((parser) => new VRMAnimationLoaderPlugin(parser));
    const gltf = await loader.parseAsync(toArrayBuffer(data), "");
    const animation = gltf.userData.vrmAnimations?.[0];
    if (!animation) continue;
    const clip = createVRMAnimationClip(animation, vrm);
    // the face and the eyes are driven here, not by the clip
    // and the fingers stay relaxed and open, so a wave is not a fist
    const fingers = new Set(FINGERS.map((name) => vrm.humanoid.getNormalizedBoneNode(name)?.name).filter(Boolean));
    clip.tracks = clip.tracks.filter((track) => /\.(quaternion|position)$/.test(track.name) && !fingers.has(track.name.split(".")[0]));
    clips[name] = clip;
  }
  return clips;
}

/** Reads the licence fields a host should record and show. */
export function vrmLicense(vrm) {
  const meta = vrm.meta ?? {};
  if (meta.metaVersion === "0") return { title: meta.title, author: meta.author, license: meta.licenseName, commercial: meta.commercialUssageName, url: meta.otherLicenseUrl || meta.otherPermissionUrl || null };
  return { title: meta.name, author: (meta.authors ?? []).join(", "), license: meta.licenseUrl, commercial: meta.commercialUsage, credit: meta.creditNotation, url: meta.licenseUrl ?? null };
}

export async function createVrmAvatarView(container, options = {}) {
  const { appearance, framing = "bust", tint = true, background = true, pixelRatio, manualClock = false } = options;
  const style = appearance?.style ?? {};
  const motion = { ...NEUTRAL_MOTION, ...options.motion };

  const probe = document.createElement("canvas");
  if (!(probe.getContext("webgl2") || probe.getContext("webgl"))) throw new Error("WebGL is not available");

  const vrm = await loadVrm(options);
  const accessory = addAccessory(vrm, style.accessory);
  const props = options.props !== false && isLabCoat(style.outfit) ? addLabCoatProps(vrm) : null;
  const marks = options.marks === false ? null : addEmotionMarks(vrm);
  const clips = await loadClips(vrm, options.animations);
  const tinted = tint ? tintVrm(vrm, {
    hair: style.hair?.color, brow: style.hair?.color, eyes: style.eyes?.color, skin: style.skin,
    outfit: style.outfit?.color, inner: style.outfit?.inner, accent: style.outfit?.accent,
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
  const ARM = ["rightUpperArm", "rightLowerArm", "rightHand"];
  const mixer = clips.idle ? new THREE.AnimationMixer(vrm.scene) : null;
  const idleAction = mixer?.clipAction(clips.idle), talkAction = clips.talking ? mixer.clipAction(clips.talking) : null;
  idleAction?.play();
  if (talkAction) { talkAction.play(); talkAction.setEffectiveWeight(0); }
  const expressions = vrm.expressionManager;
  const has = (name) => Boolean(expressions?.getExpression(name));
  const surprisedName = has("surprised") ? "surprised" : has("Surprised") ? "Surprised" : null;
  const expressionName = (emotion) => (emotion === "surprised" ? surprisedName : has(emotion) ? emotion : null);

  const faceParts = new Map();
  vrm.scene.traverse((object) => {
    for (const [key, index] of Object.entries(object.morphTargetDictionary ?? {})) {
      const part = key.match(/_(BRW|EYE|MTH)_(\w+)$/);
      if (!part) continue;
      const name = `${part[1]}_${part[2]}`;
      if (!faceParts.has(name)) faceParts.set(name, []);
      faceParts.get(name).push([object, index]);
    }
  });
  const fineFace = options.fineFace !== false && ["BRW_Angry", "BRW_Sorrow", "EYE_Joy", "MTH_Down"].every((name) => faceParts.has(name));
  const partNames = [...new Set(Object.values(FACE_PARTS).flatMap(Object.keys))].filter((name) => faceParts.has(name));

  vrm.update(0);
  const headRest = new THREE.Vector3();
  (bone("head") ?? vrm.scene).getWorldPosition(headRest);
  const eyeHeight = headRest.y + 0.07;

  let width = 0, height = 0, quality = 1, shotDistance = 1.5, shotY = 1.3, pull = 0;
  const frame = (force) => {
    const w = container.clientWidth || 320, h = container.clientHeight || 400;
    if (w === width && h === height && force !== true) return;
    width = w; height = h;
    renderer.setPixelRatio((pixelRatio ?? Math.min(window.devicePixelRatio || 1, 2)) * quality);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const shot = FRAMING[framing] ?? FRAMING.upper;
    const tall = Math.max(shot.height, 0.56 / camera.aspect); // keep both shoulders in a narrow container
    shotDistance = tall / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    shotY = eyeHeight - shot.drop - (tall - shot.height) * 0.3;
    camera.updateProjectionMatrix();
    aim();
  };
  // the camera eases back while an arm gesture plays, so the hand stays in the picture
  const aim = () => {
    const y = shotY - 0.05 * pull, x = -0.07 * pull; // towards the avatar's right hand, the one that gestures
    camera.position.set(x, y + 0.02, shotDistance * (1 + 0.38 * pull));
    camera.lookAt(x, y, 0);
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
  let blink = { next: 1.2 + Math.random() * 2, start: -1, double: false }, blinkValue = 0, lids = 0;
  let glance = { x: 0, y: 0, until: 0, next: 2 + Math.random() * 3 };
  const gaze = new THREE.Vector2(), pointer = new THREE.Vector2(), pointerSeen = { at: -10 };
  let gesture = null, poseOverride = null, talkWeight = 0, pullTarget = 0;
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
      else { blink.double = false; blink.next = t + (1.6 + Math.random() * Math.random() * 6.5 + (state === "thinking" ? 0.8 : 0)) / motion.blinkRate; }
      return 0;
    }
    return p < 0.4 ? smooth(p / 0.4) : smooth((1 - p) / 0.6);
  }

  function updateGaze(t, dt) {
    // look at the viewer; now and then glance away, more often while thinking
    if (t >= glance.next) {
      const away = clamp((state === "thinking" ? 0.9 : state === "listening" ? 0.15 : 0.4) + motion.gazeDown * 0.5 + emotion.sad * 0.3);
      const far = Math.random() < away;
      const down = far && state !== "thinking" && Math.random() < motion.gazeDown + emotion.sad * 0.6;
      glance.x = far ? (Math.random() < 0.5 ? -1 : 1) * (down ? 0.1 + Math.random() * 0.25 : 0.25 + Math.random() * 0.5) : (Math.random() - 0.5) * 0.12;
      glance.y = down ? -0.18 - Math.random() * 0.14 : far ? (state === "thinking" ? 0.25 + Math.random() * 0.3 : (Math.random() - 0.6) * 0.3) : (Math.random() - 0.5) * 0.06;
      glance.until = t + (far ? 0.5 + Math.random() * 1.3 : 1.2 + Math.random() * 2.4);
      glance.next = glance.until + (far ? 0.3 : 0);
      if (far && Math.random() < 0.5 && blink.start < 0) blink.next = Math.min(blink.next, t + 0.05); // people blink when the eyes jump
    }
    const follow = t - pointerSeen.at < 4 ? 0.45 : 0;
    const tx = glance.x + pointer.x * follow, ty = glance.y + pointer.y * follow * 0.6 - 0.1 * emotion.sad - 0.04 * emotion.worried + 0.05 * emotion.angry;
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
  const authoredPose = Object.fromEntries(BONES.map((name) => [name, bone(name).quaternion.clone()]));
  const euler = new THREE.Euler(), offset = new THREE.Quaternion(), armTarget = new THREE.Quaternion();
  const toQuaternion = (target, [x, y, z]) => target.setFromEuler(euler.set(x * flip, y, z * flip));

  function updatePose(t, dt) {
    for (const name of BONES) pose[name] = [0, 0, 0];
    const calm = still.matches ? 0.25 : 1;
    const e = motion.energy * calm;
    for (const key of Object.keys(stateBlend)) stateBlend[key] = damp(stateBlend[key], state === key ? 1 : 0, 5, dt);
    const { listening, thinking, speaking } = stateBlend;
    const authored = Boolean(mixer);
    const own = authored ? 0.45 : 1; // the authored loop already breathes and shifts weight
    const ts = t * motion.tempo;

    if (authored) {
      const talk = talkAction ? clamp(speaking * motion.talk * (0.35 + 0.65 * clamp(speechEnergy * 2.5))) * calm : 0;
      talkWeight = damp(talkWeight, talk, 3, dt);
      talkAction?.setEffectiveWeight(talkWeight);
      idleAction.setEffectiveWeight(1 - talkWeight);
      // an uneven clock keeps the short loop from looking like a metronome
      // the mixer only writes a bone when its own value changed, so start each frame from what it last wrote
      for (const name of BONES) bone(name).quaternion.copy(authoredPose[name]);
      mixer.update(dt * motion.tempo * (0.8 + 0.25 * drift(t * 0.13, seed + 11)) * calm);
      for (const name of BONES) authoredPose[name].copy(bone(name).quaternion);
    } else {
      // arms down from the T pose, with a little life in them
      const armSway = drift(ts * 0.5, seed + 9) * 0.025 * e;
      add("leftUpperArm", 0.08, 0, -1.3 + armSway); add("rightUpperArm", 0.08, 0, 1.3 - armSway);
      add("leftLowerArm", 0, -0.3, -0.04); add("rightLowerArm", 0, 0.3, 0.04);
      add("leftHand", 0, 0, -0.1); add("rightHand", 0, 0, 0.1);
    }

    // breathing
    const breath = Math.sin(t * (1.45 + 0.25 * speaking) + drift(t * 0.2, seed) * 0.8);
    add("chest", -0.018 * breath * own, 0, 0); add("spine", 0.008 * breath * own, 0, 0);
    add("leftShoulder", 0, 0, -0.012 * breath * own); add("rightShoulder", 0, 0, 0.012 * breath * own);

    // weight shifting and small head movement
    add("hips", 0, drift(ts * 0.21, seed + 1) * 0.06 * e * own, drift(ts * 0.17, seed + 2) * 0.025 * e * own);
    add("spine", drift(ts * 0.26, seed + 3) * 0.018 * e, drift(ts * 0.23, seed + 4) * 0.035 * e, -drift(ts * 0.17, seed + 2) * 0.02 * e * own);
    add("neck", drift(ts * 0.43, seed + 5) * 0.025 * e, 0, 0);
    add("head", drift(ts * 0.37, seed + 6) * 0.035 * e, drift(ts * 0.31, seed + 7) * 0.06 * e, drift(ts * 0.29, seed + 8) * 0.04 * e);

    // the head follows the eyes part of the way
    add("neck", -gaze.y * 0.1, -gaze.x * 0.12, 0); add("head", -gaze.y * 0.16, -gaze.x * 0.22, 0);

    // states
    add("spine", 0.05 * listening, 0, 0); add("head", 0.03 * listening, 0, 0.07 * listening);
    add("head", -0.05 * thinking, 0, -0.09 * thinking); add("neck", 0, 0.04 * thinking, 0);
    const beat = speechEnergy * speaking * e;
    add("head", (0.04 * Math.sin(ts * 5.3 + seed) + 0.03) * beat, 0.035 * Math.sin(ts * 2.9 + seed) * beat, 0.025 * Math.sin(ts * 3.7) * beat);
    add("chest", 0.012 * beat, 0, 0);

    // emotions show in the whole upper body, not only the face
    const { happy, sad, angry, surprised, worried } = emotion;
    add("head", 0.06 * sad - 0.07 * surprised - 0.03 * happy + 0.1 * angry + 0.02 * worried, 0, 0.08 * sad + 0.07 * worried + 0.05 * happy * Math.sin(t * 1.9));
    add("neck", 0.03 * sad + 0.03 * angry, 0, 0.03 * sad + 0.02 * worried);
    add("spine", 0.03 * sad - 0.04 * surprised + 0.04 * angry + 0.02 * worried, 0, 0);
    add("chest", 0.03 * sad - 0.03 * surprised - 0.02 * happy, 0, 0);
    const shrug = 0.07 * sad - 0.1 * surprised - 0.07 * angry - 0.06 * worried;
    add("leftShoulder", 0, 0, shrug); add("rightShoulder", 0, 0, -shrug);
    if (!authored) { add("leftUpperArm", 0, 0, 0.05 * angry - 0.05 * sad); add("rightUpperArm", 0, 0, -0.05 * angry + 0.05 * sad); }
    // the face must stay readable: never bow the head past where the eyes can be seen
    pose.head[0] = clamp(pose.head[0], -0.3, 0.17); pose.neck[0] = clamp(pose.neck[0], -0.15, 0.08);

    let arm = null, armWeight = 0;
    if (gesture) {
      const p = (t - gesture.start) / gesture.seconds;
      if (p >= 1) { gesture = null; pullTarget = 0; }
      else {
        const { weight = 0, arm: armPose, ...offsets } = gesture.pose(p);
        arm = armPose; armWeight = weight;
        pullTarget = armPose ? weight : 0;
        for (const [name, [x, y, z]] of Object.entries(offsets)) add(name, x, y, z);
      }
    }
    for (const name of BONES) {
      const node = bone(name);
      if (poseOverride?.[name]) { toQuaternion(node.quaternion, poseOverride[name]); continue; }
      toQuaternion(offset, pose[name]);
      if (authored) node.quaternion.multiply(offset); else node.quaternion.copy(offset);
      if (arm?.[name]) node.quaternion.slerp(toQuaternion(armTarget, arm[name]), armWeight);
    }
  }

  function updateFace(t, dt) {
    const talking = VISEMES.reduce((sum, v) => sum + mouth[v], 0);
    for (const name of EMOTIONS) emotion[name] = damp(emotion[name], emotionTarget[name] ?? 0, 7, dt);
    // the feeling's mouth gives way while the mouth is talking; brows and eyes keep it
    const giveWay = 1 - 0.7 * clamp(talking * 1.5);
    let eyesClosed = 0;
    // a reserved character shows the same feeling with a smaller face, and smiles with the mouth closed
    const show = clamp(motion.expressiveness, 0.3, 1), openSmile = clamp((show - 0.6) / 0.35);
    if (fineFace) {
      const totals = Object.fromEntries(partNames.map((name) => [name, 0]));
      for (const name of EMOTIONS) {
        const amount = emotion[name] * (name === "angry" || name === "sad" ? 0.5 + 0.5 * show : show);
        for (const [part, weight] of Object.entries(FACE_PARTS[name])) if (part in totals) totals[part] += weight * amount * (part.startsWith("MTH") ? giveWay : 1);
      }
      if ("MTH_Joy" in totals && "MTH_Fun" in totals) { const joy = totals.MTH_Joy; totals.MTH_Joy = joy * openSmile; totals.MTH_Fun += joy * (1 - openSmile); }
      // eyes smiled shut for a whole sentence look asleep: while talking they open part of the way
      if ("EYE_Joy" in totals) totals.EYE_Joy *= 1 - 0.45 * clamp(talking * 1.5);
      // brows may go past the sculpted shape; anger needs it to read at a glance
      for (const name of partNames) for (const [mesh, index] of faceParts.get(name)) mesh.morphTargetInfluences[index] = clamp(totals[name], 0, name.startsWith("BRW") ? 1.7 : 1.1);
      eyesClosed = clamp(totals.EYE_Joy ?? 0) * 0.95;
      lids = 0.2 * emotion.angry; // narrowed eyes
    } else {
      const presets = Object.fromEntries(EMOTIONS.map((name) => [name, emotion[name]]));
      for (const [name, mix] of Object.entries(PRESET_MIX)) for (const [to, weight] of Object.entries(mix)) presets[to] += weight * emotion[name];
      for (const name of EMOTIONS) {
        const target = expressionName(name);
        if (target) expressions.setValue(target, clamp(presets[name]) * (0.45 + 0.55 * giveWay) * show);
      }
      eyesClosed = presets.happy * 0.9 + presets.relaxed * 0.4;
      lids = clamp(0.12 * presets.sad + 0.18 * presets.angry);
    }
    // the sculpted "i" is the subtlest of the five shapes, so it is pushed a little further to read
    for (const v of VISEMES) if (has(v)) expressions.setValue(v, clamp(mouth[v] * (v === "ih" ? 1.35 : 1) * (1 - 0.3 * emotion.happy)));
    marks?.update({ angry: emotion.angry * show, worried: emotion.worried * show, size: 0.5 + 0.5 * show }, t);
    blinkValue = updateBlink(t);
    if (has("blink")) expressions.setValue("blink", Math.max(blinkValue, lids) * clamp(1 - eyesClosed));
  }

  function step(dt) {
    dt = Math.min(dt, 0.1);
    now.t += dt;
    updateGaze(now.t, dt);
    updateSpeech(now.t, dt);
    updatePose(now.t, dt);
    updateFace(now.t, dt);
    if (Math.abs(pull - pullTarget) > 0.001) { pull = damp(pull, pullTarget, 6, dt); aim(); }
    vrm.update(dt);
  }
  function draw() {
    const started = performance.now();
    renderer.render(scene, camera);
    lastFrameMs = performance.now() - started;
    frames++;
  }

  // On a slow device (no GPU, an old phone) a sharp picture at a few frames a second looks worse than a softer one
  // that moves, so the drawing resolution steps down until the frame rate holds, and back up when there is room.
  let last = performance.now(), slowFrames = 0, fastFrames = 0;
  const adapt = (dt) => {
    if (dt > 1 / 24) { slowFrames++; fastFrames = 0; } else if (dt < 1 / 50) { fastFrames++; slowFrames = 0; } else slowFrames = fastFrames = 0;
    if (slowFrames > 12 && quality > 0.5) { quality = Math.max(0.5, quality * 0.75); slowFrames = 0; frame(true); }
    else if (fastFrames > 240 && quality < 1) { quality = Math.min(1, quality / 0.75); fastFrames = 0; frame(true); }
  };
  const loop = (time) => {
    if (!alive) return;
    raf = requestAnimationFrame(loop);
    const dt = (time - last) / 1000;
    last = time;
    if (!visible || document.hidden) return;
    if (options.adaptive !== false && dt < 1) adapt(dt);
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
    tinted, accessory, props, motion, fineFace,
    setState(next) { state = next; container.dataset.state = next; },
    setExpression(name, intensity = 1) {
      const weights = EXPRESSIONS[name] ?? {};
      emotionTarget = Object.fromEntries(Object.entries(weights).map(([k, v]) => [k, v * clamp(intensity)]));
      container.dataset.expression = name;
    },
    playGesture(name) {
      const g = GESTURES[name];
      if (!g || still.matches) return;
      gesture = { start: now.t, seconds: g.ms / 1000 / (0.85 + 0.15 * motion.tempo), pose: g.pose };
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
      snapshot: () => ({ t: now.t, state, frames, lastFrameMs, quality, blink: blinkValue, lids, talkWeight, motion, headPitch: pose.head?.[0] ?? 0, mouth: { ...mouth }, emotion: { ...emotion }, gaze: { x: gaze.x, y: gaze.y }, gesture: Boolean(gesture), triangles: renderer.info.render.triangles, calls: renderer.info.render.calls }),
      expressions: () => Object.keys(expressions?.expressionMap ?? {}),
    },
  };
}

export { tintVrm } from "./tint.js";
export { motionFromPersona, NEUTRAL_MOTION } from "./style.js";
export { pickModel, BASE_MODELS } from "./models.js";
export { textToMorae, createTextVisemes } from "./kana.js";
