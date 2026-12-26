// AvatarController: turns high-level requests (state, expression, gesture, speech) into a Pose every frame.
// It owns all timing: breathing, sway, blinking, eye saccades, expression blending, lip sync and gestures.
// No DOM access here, so it runs under Node for tests.
import { neutralPose } from './pose.js';
import { TextLipSync, AnalyserLipSync } from './lipsync.js';

export const STATES = ['idle', 'listening', 'thinking', 'speaking'];
export const EXPRESSION_NAMES = ['neutral', 'happy', 'angry', 'sad', 'surprised', 'relaxed', 'worried'];
export const GESTURE_NAMES = ['nod', 'shake', 'tilt', 'bow', 'wave', 'think', 'shrug', 'cheer'];

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Smooth 1D value noise in -1..1 (non-periodic for practical purposes). */
function makeNoise(rand) {
  const table = new Float32Array(256);
  for (let i = 0; i < 256; i++) table[i] = rand() * 2 - 1;
  return (x) => {
    const i = Math.floor(x);
    const f = x - i;
    const u = f * f * f * (f * (f * 6 - 15) + 10);
    const a = table[i & 255];
    const b = table[(i + 1) & 255];
    return a + (b - a) * u;
  };
}

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const clamp01 = (v) => clamp(v, 0, 1);
const smooth = (p) => { p = clamp01(p); return p * p * (3 - 2 * p); };
const approach = (cur, target, dt, tau) => cur + (target - cur) * (1 - Math.exp(-dt / tau));
/** 0 → 1 over the first `a` of the gesture, hold, → 0 over the last `b`. */
const plateau = (p, a = 0.25, b = 0.3) => Math.min(smooth(p / a), smooth((1 - p) / b));

// Sustained expression targets. `pulse` is an extra, short peak right after the expression is set.
const EXPRESSION_PRESETS = {
  neutral: {},
  happy: { happy: 0.46, blush: 0.35, pulse: { happy: 0.5, sparkle: 0.5, bounce: 0.6 }, headPitch: -0.03 },
  angry: { angry: 0.95, headPitch: 0.05, lean: 0.03, pulse: { angry: 0.05, lean: 0.03 } },
  sad: { sad: 1, headPitch: 0.075, gazeY: -0.45, lean: 0.02, sway: 0.6, lid: 0.22 },
  surprised: { surprised: 0.62, headPitch: -0.05, lean: -0.035, pulse: { surprised: 0.38, bounce: 0.5, lean: -0.03 } },
  relaxed: { relaxed: 0.8, headRoll: 0.045, sway: 1.2 },
  worried: { sad: 0.45, surprised: 0.12, sweat: 0.85, headRoll: -0.04, headPitch: 0.04 },
};
const EXPR_KEYS = ['happy', 'angry', 'sad', 'surprised', 'relaxed', 'blush', 'sweat', 'sparkle', 'headPitch', 'headRoll', 'lean', 'gazeY', 'lid'];

const GESTURES = {
  nod: { dur: 0.95, apply(p, g) { g.headPitch += 0.2 * (0.5 - 0.5 * Math.cos(p * Math.PI * 4)) * Math.sin(p * Math.PI) ** 0.6 * (1 - 0.35 * p); g.lean += 0.02 * plateau(p); } },
  shake: { dur: 1.15, apply(p, g) { g.headYaw += 0.24 * Math.sin(p * Math.PI * 5) * Math.sin(p * Math.PI) ** 0.7; g.blink = Math.max(g.blink, 0.35 * plateau(p, 0.2, 0.2)); } },
  tilt: { dur: 1.5, apply(p, g) { const e = plateau(p, 0.22, 0.3); g.headRoll += 0.2 * e; g.headYaw += 0.05 * e; g.bodyRoll += 0.025 * e; } },
  bow: { dur: 1.9, apply(p, g) { const e = plateau(p, 0.3, 0.32); g.lean += 0.36 * e; g.headPitch += 0.24 * e; g.blink = Math.max(g.blink, smooth((e - 0.45) / 0.3)); g.gazeY -= 0.5 * e; } },
  wave: { dur: 2.4, apply(p, g) { const e = plateau(p, 0.18, 0.22); g.armL.raise += 0.75 * e; g.armL.bend += 0.55 * e; g.armL.swing += Math.sin(p * Math.PI * 2 * 3.5) * 0.9 * smooth((e - 0.5) * 2); g.headRoll += 0.07 * e; g.bodyRoll += 0.02 * e; g.happy += 0.25 * e; } },
  think: { dur: 2.8, apply(p, g) { const e = plateau(p, 0.2, 0.22); g.armR.front += e; g.armR.bend += 0.86 * e; g.armR.raise += 0.35 * e; g.headRoll -= 0.09 * e; g.headPitch -= 0.03 * e; g.gazeX += 0.45 * e; g.gazeY += 0.45 * e; g.gazeHold = Math.max(g.gazeHold, e); } },
  shrug: { dur: 1.6, apply(p, g) { const e = plateau(p, 0.25, 0.3); for (const a of [g.armL, g.armR]) { a.raise += 0.22 * e; a.bend += 0.72 * e; a.front += 0.08 * e; } g.headRoll += 0.09 * e; g.bounce += 0.5 * e; g.blink = Math.max(g.blink, 0.3 * e); } },
  cheer: { dur: 1.9, apply(p, g) { const e = plateau(p, 0.18, 0.25); for (const a of [g.armL, g.armR]) { a.raise += 0.9 * e; a.bend += 0.18 * e + 0.12 * e * Math.abs(Math.sin(p * Math.PI * 3)); } g.bounce += Math.abs(Math.sin(p * Math.PI * 3)) * e; g.happy += 0.5 * e; g.headPitch -= 0.06 * e; g.sparkle += 0.6 * e; } },
};

/**
 * Motion profile: how large, fast and expressive the character moves. All values are multipliers around 1.
 * amplitude: size of sway and gestures / tempo: speed of gestures and sway / expressiveness: strength of facial expression
 * gazeContact: share of time looking at the viewer / fidget: gaze shifts, blink rate, small restless motion
 * smile: resting smile 0..0.3 / nodding: how often it nods while listening
 */
export const DEFAULT_MOTION = Object.freeze({ amplitude: 1, tempo: 1, expressiveness: 1, gazeContact: 1, fidget: 1, smile: 0, nodding: 1, mouth: 1 });

const LEVEL = { low: -1, somewhat_low: -0.5, mixed: 0, somewhat_high: 0.5, high: 1 };

/**
 * Derives a motion profile from personality-insight domains ([{id:'E', tendency:'somewhat_high'}, ...]).
 * Unknown or missing domains leave the neutral value; this is staging, not a psychological claim.
 */
export function motionFromPersonality(domains) {
  const lv = { N: 0, E: 0, O: 0, A: 0, C: 0 };
  if (Array.isArray(domains)) for (const d of domains) if (d && d.id in lv && d.tendency in LEVEL) lv[d.id] = LEVEL[d.tendency];
  return {
    amplitude: 1 + 0.7 * lv.E - 0.12 * lv.C,
    tempo: 1 + 0.35 * lv.E + 0.12 * lv.N,
    expressiveness: 1 + 0.3 * lv.E + 0.1 * lv.A,
    gazeContact: 1 + 0.25 * lv.E + 0.15 * lv.A - 0.3 * lv.N,
    fidget: 1 + 0.5 * lv.N - 0.3 * lv.C,
    smile: Math.max(0, 0.1 + 0.12 * lv.A + 0.08 * lv.E - 0.06 * lv.N),
    nodding: 1 + 0.5 * lv.A,
    mouth: 1 + 0.8 * Math.min(0, lv.E) + 0.15 * Math.max(0, lv.E), // quiet people open the mouth less
  };
}

function zeroArm(a) { a.raise = 0; a.front = 0; a.bend = 0; a.swing = 0; }

export class AvatarController {
  /**
   * @param {{seed?: number, reducedMotion?: boolean, thinkingPose?: boolean}} [options]
   */
  constructor(options = {}) {
    this.rand = mulberry32(options.seed ?? (Date.now() & 0xffffffff));
    this.noise = makeNoise(this.rand);
    this.profile = { ...DEFAULT_MOTION };
    this.reduced = options.reducedMotion ? 0.2 : 1;
    this.motion = this.reduced;
    this.setMotionProfile(options.motion);
    this.thinkingPose = options.thinkingPose !== false;
    this.pose = neutralPose();
    this.time = 0;
    this.state = 'idle';
    this.stateTime = 0;

    // expression
    this.exprName = 'neutral';
    this.exprTarget = Object.fromEntries(EXPR_KEYS.map((k) => [k, 0]));
    this.exprNow = { ...this.exprTarget };
    this.exprPulse = null; // {preset, t, dur, k}
    this.swayScale = 1;
    this.swayNow = 1;

    // blink
    this.blinkT = -1; // time inside the current blink, -1 = none
    this.blinkDur = 0.24;
    this.nextBlink = 1 + this.rand() * 2;
    this.blinkAgain = false;

    // gaze
    this.gazeTarget = { x: 0, y: 0 };
    this.gaze = { x: 0, y: 0 };
    this.nextSaccade = 1.2;
    this.pointer = null; // {x, y, until}
    this.headFollow = { x: 0, y: 0 };

    // breath
    this.breathPhase = this.rand() * Math.PI * 2;

    // speech
    this.lip = null;
    this.lipTime = 0;
    this.extViseme = { aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 };
    this.extUntil = -1;
    this.mouthTarget = { aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 };
    this.energy = 0;
    this.energySlow = 0;
    this.beat = 0; // decaying head impulse on syllable onsets
    this.beatSide = 1;

    // state extras
    this.nextListenNod = 2.5;
    this.thinkSide = 1;
    this.thinkAmt = 0;
    this.stateBlend = { listening: 0, thinking: 0, speaking: 0 };

    // gestures
    this.gestures = []; // {def, t}
    this.g = { headYaw: 0, headPitch: 0, headRoll: 0, bodyRoll: 0, lean: 0, bounce: 0, blink: 0, happy: 0, sparkle: 0, gazeX: 0, gazeY: 0, gazeHold: 0, armL: { raise: 0, front: 0, bend: 0, swing: 0 }, armR: { raise: 0, front: 0, bend: 0, swing: 0 } };
    this.onSpeechEnd = null;
  }

  /** @param {Partial<typeof DEFAULT_MOTION>} [profile] */
  setMotionProfile(profile) {
    const p = this.profile;
    if (profile && typeof profile === 'object') {
      for (const k in DEFAULT_MOTION) if (Number.isFinite(profile[k])) p[k] = clamp(profile[k], k === 'smile' ? 0 : 0.3, k === 'smile' ? 0.3 : 2);
    }
    this.motion = this.reduced * p.amplitude;
  }

  setState(state) {
    if (!STATES.includes(state) || state === this.state) return;
    this.state = state;
    this.stateTime = 0;
    if (state === 'thinking') { this.thinkSide = this.rand() < 0.5 ? -1 : 1; this.nextSaccade = 0; }
    if (state === 'listening') { this.nextListenNod = 1.6 + this.rand() * 2; this.gazeTarget.x = 0; this.gazeTarget.y = 0; }
    if (state === 'speaking' && this.blinkT < 0 && this.rand() < 0.6) this.nextBlink = Math.min(this.nextBlink, 0.08);
  }

  /** @param {string} name one of EXPRESSION_NAMES @param {number} [intensity] 0..1 */
  setExpression(name, intensity = 1) {
    const preset = EXPRESSION_PRESETS[name] || EXPRESSION_PRESETS.neutral;
    const k = clamp01(Number.isFinite(intensity) ? intensity : 1);
    const changed = name !== this.exprName;
    this.exprName = EXPRESSION_PRESETS[name] ? name : 'neutral';
    const xp = this.profile.expressiveness;
    for (const key of EXPR_KEYS) this.exprTarget[key] = clamp((preset[key] || 0) * k * (key === 'happy' ? Math.min(xp, 1.08) : xp), -1, 1);
    this.swayScale = preset.sway || 1;
    if (preset.pulse && (changed || k > 0.8)) this.exprPulse = { preset: preset.pulse, t: 0, dur: 1.1, k };
    else if (changed) this.exprPulse = null;
    if (changed && this.blinkT < 0 && name !== 'surprised') this.nextBlink = Math.min(this.nextBlink, 0.05);
  }

  playGesture(name) {
    const def = GESTURES[name];
    if (!def) return false;
    // one gesture per kind at a time; restarting keeps it from stacking
    this.gestures = this.gestures.filter((x) => x.def !== def);
    this.gestures.push({ def, t: 0 });
    return true;
  }

  /** @param {{text?: string, analyser?: AnalyserNode, durationMs?: number}} [req] */
  speak(req = {}) {
    if (req.analyser) this.lip = new AnalyserLipSync(req.analyser);
    else if (req.text) this.lip = new TextLipSync(req.text, req.durationMs > 0 ? req.durationMs / 1000 : undefined);
    else this.lip = null;
    this.lipTime = 0;
    this.lipLimit = req.durationMs > 0 ? req.durationMs / 1000 : (this.lip && this.lip.duration) || Infinity;
    return this.lip && this.lip.duration ? this.lip.duration * 1000 : req.durationMs || 0;
  }

  stopSpeaking() { this.lip = null; this.extUntil = -1; }

  /** Mouth shape from outside (e.g. the voice engine). Wins over analyser/text while values keep arriving. */
  setViseme(v) {
    if (!v) return;
    const e = this.extViseme;
    e.aa = clamp01(+v.aa || 0); e.ih = clamp01(+v.ih || 0); e.ou = clamp01(+v.ou || 0); e.ee = clamp01(+v.ee || 0); e.oh = clamp01(+v.oh || 0);
    this.extUntil = this.time + 0.25;
  }

  /** Eyes (and a little head) follow a point; x,y in -1..1, +x screen right, +y up. Pass null to release. */
  lookAt(x, y, holdSec = 2.5) {
    if (x == null) { this.pointer = null; return; }
    this.pointer = { x: clamp(x, -1, 1), y: clamp(y, -1, 1), until: this.time + holdSec };
  }

  wink(side = 'L') { this.winkReq = { side, t: 0 }; }

  get isSpeaking() { return !!this.lip || this.extUntil > this.time; }

  /** Advances by dt seconds and returns the pose (the same object every call). */
  step(dt) {
    dt = Number.isFinite(dt) ? clamp(dt, 0, 0.1) : 0;
    const t = (this.time += dt);
    this.stateTime += dt;
    const p = this.pose;
    const m = this.motion;
    const n = this.noise;
    p.time = t;

    for (const s of ['listening', 'thinking', 'speaking']) this.stateBlend[s] = approach(this.stateBlend[s], this.state === s ? 1 : 0, dt, 0.25);
    const sb = this.stateBlend;

    // ---------- gestures (additive) ----------
    const g = this.g;
    g.headYaw = g.headPitch = g.headRoll = g.bodyRoll = g.lean = g.bounce = g.blink = g.happy = g.sparkle = g.gazeX = g.gazeY = g.gazeHold = 0;
    zeroArm(g.armL); zeroArm(g.armR);
    for (let i = this.gestures.length - 1; i >= 0; i--) {
      const it = this.gestures[i];
      it.t += dt * this.profile.tempo;
      const q = it.t / it.def.dur;
      if (q >= 1) { this.gestures.splice(i, 1); continue; }
      it.def.apply(q, g);
    }

    {
      // quiet characters make smaller gestures and do not grin along with them
      const ga = (0.35 + 0.65 * this.profile.amplitude) * (this.reduced < 1 ? 0.5 : 1);
      g.headYaw *= ga; g.headPitch *= ga; g.headRoll *= ga; g.bodyRoll *= ga; g.bounce *= ga;
      g.happy *= clamp01((this.profile.expressiveness - 0.8) / 0.3);
      g.sparkle *= clamp01((this.profile.expressiveness - 0.8) / 0.3);
    }

    // ---------- expression ----------
    this.swayNow = approach(this.swayNow, this.swayScale, dt, 0.6);
    let pulse = 0;
    let pulseSet = null;
    if (this.exprPulse) {
      const ep = this.exprPulse;
      ep.t += dt;
      const q = ep.t / ep.dur;
      if (q >= 1) this.exprPulse = null;
      else { pulse = Math.sin(Math.min(1, q * 3.2) * Math.PI * 0.5) * (1 - smooth((q - 0.45) / 0.55)) * ep.k; pulseSet = ep.preset; }
    }
    const speakingNow = this.isSpeaking;
    const ex = this.exprNow;
    for (const key of EXPR_KEYS) {
      let target = this.exprTarget[key];
      // a strong pulse would close the eyes / fight the mouth while talking, so soften it then
      if (pulseSet && pulseSet[key]) target += pulseSet[key] * pulse * (speakingNow ? 0.35 : 1) * clamp01((this.profile.expressiveness - 0.8) / 0.3);
      const tau = key === 'surprised' ? (target > ex[key] ? 0.05 : 0.22) : key === 'sweat' || key === 'blush' ? 0.35 : 0.16;
      ex[key] = approach(ex[key], target, dt, tau);
    }
    const pulseBounce = pulseSet && pulseSet.bounce ? pulseSet.bounce * pulse * Math.sin(Math.min(1, (this.exprPulse ? this.exprPulse.t : 0) / 0.45) * Math.PI) : 0;
    p.expr.happy = clamp01(ex.happy + (g.happy + this.profile.smile) * (1 - ex.angry) * (1 - ex.sad) * (1 - ex.surprised));
    // a reserved character smiles with the mouth only: keep the eyes from closing into arcs
    if (this.profile.expressiveness < 0.95) p.expr.happy = Math.min(p.expr.happy, 0.44);
    p.expr.angry = clamp01(ex.angry);
    p.expr.sad = clamp01(ex.sad);
    p.expr.surprised = clamp01(ex.surprised);
    p.expr.relaxed = clamp01(ex.relaxed);
    p.blush = clamp01(ex.blush);
    p.sweat = clamp01(ex.sweat);
    p.sparkle = clamp01(ex.sparkle + g.sparkle);

    // ---------- mouth ----------
    const mt = this.mouthTarget;
    let fast = false;
    if (this.extUntil > t) {
      Object.assign(mt, this.extViseme);
      fast = true;
    } else if (this.lip) {
      this.lipTime += dt;
      const alive = this.lip.sample(this.lipTime, mt);
      if (!alive || this.lipTime > this.lipLimit) {
        this.lip = null;
        mt.aa = mt.ih = mt.ou = mt.ee = mt.oh = 0;
        if (this.onSpeechEnd) this.onSpeechEnd();
      }
    } else {
      mt.aa = mt.ih = mt.ou = mt.ee = mt.oh = 0;
    }
    let energy = 0;
    for (const key of ['aa', 'ih', 'ou', 'ee', 'oh']) {
      const cur = p.mouth[key];
      const tau = fast ? 0.018 : mt[key] > cur ? 0.032 : 0.06;
      p.mouth[key] = approach(cur, Math.min(1, mt[key] * this.profile.mouth), dt, tau);
      if (p.mouth[key] < 0.003) p.mouth[key] = 0;
      energy = Math.max(energy, p.mouth[key]);
    }
    // syllable onsets give a tiny head impulse, so speech moves the head like a person talking
    const prevSlow = this.energySlow;
    this.energySlow = approach(this.energySlow, energy, dt, 0.35);
    if (energy - this.energy > 0.22 * (dt * 60) && this.beat < 0.25 && energy > 0.4) {
      this.beat = Math.min(1, this.beat + 0.5 + this.rand() * 0.4);
      if (this.rand() < 0.4) this.beatSide = -this.beatSide;
    }
    this.energy = energy;
    this.beat = approach(this.beat, 0, dt, 0.28);
    const talk = clamp01(Math.max(this.energySlow, prevSlow) * 1.6);

    // ---------- breath ----------
    const breathRate = (1 / 3.7) * (1 + 0.12 * n(t * 0.07 + 40)) * (1 + 0.25 * talk) * (this.exprName === 'sad' ? 0.85 : 1);
    this.breathPhase += dt * breathRate * Math.PI * 2;
    // inhale a little faster than exhale
    const bp = this.breathPhase + 0.35 * Math.sin(this.breathPhase);
    p.breath = 0.5 - 0.5 * Math.cos(bp) * this.reduced;

    // ---------- gaze ----------
    const gz = this.gaze;
    this.nextSaccade -= dt;
    const pointerOn = this.pointer && this.pointer.until > t;
    if (pointerOn && this.state !== 'thinking') {
      this.gazeTarget.x = this.pointer.x * 0.85;
      this.gazeTarget.y = this.pointer.y * 0.7;
    } else if (this.nextSaccade <= 0) {
      const r = this.rand();
      const gt = this.gazeTarget;
      if (this.state === 'thinking') {
        if (r < 0.75) { gt.x = this.thinkSide * (0.45 + this.rand() * 0.3); gt.y = 0.35 + this.rand() * 0.3; this.nextSaccade = 0.9 + this.rand() * 1.6; }
        else { gt.x = -this.thinkSide * (0.2 + this.rand() * 0.3); gt.y = 0.1 + this.rand() * 0.3; this.nextSaccade = 0.5 + this.rand() * 0.7; }
      } else {
        const away = clamp((this.state === 'listening' ? 0.1 : this.state === 'speaking' ? 0.24 : 0.3) * (2 - this.profile.gazeContact) * (0.6 + 0.4 * this.profile.fidget), 0.02, 0.7);
        const atViewer = Math.abs(gt.x) < 0.12 && Math.abs(gt.y) < 0.12;
        if (atViewer && r < away) {
          const ang = this.rand() * Math.PI * 2;
          gt.x = Math.cos(ang) * (0.3 + this.rand() * 0.35);
          gt.y = Math.sin(ang) * (0.12 + this.rand() * 0.22) + (this.exprName === 'sad' ? -0.15 : 0);
          this.nextSaccade = 0.45 + this.rand() * 1.1;
        } else {
          // back to (or small shift around) the viewer
          gt.x = (this.rand() - 0.5) * 0.1;
          gt.y = (this.rand() - 0.5) * 0.08;
          this.nextSaccade = ((this.state === 'listening' ? 1.8 : 1.1) + this.rand() * 2.6) / (0.5 + 0.5 * this.profile.fidget);
        }
      }
      // large eye movements are often accompanied by a blink
      if (Math.hypot(gt.x - gz.x, gt.y - gz.y) > 0.4 && this.blinkT < 0 && this.rand() < 0.45) this.nextBlink = Math.min(this.nextBlink, 0.02);
    }
    const hold = clamp01(g.gazeHold);
    // with reduced motion the eyes stay near the viewer
    const gr = this.reduced < 1 ? 0.35 : 1;
    const tx = (this.gazeTarget.x * (1 - hold) + g.gazeX) * gr;
    const ty = (this.gazeTarget.y * (1 - hold) + g.gazeY + ex.gazeY) * gr;
    gz.x = approach(gz.x, tx, dt, 0.038);
    gz.y = approach(gz.y, ty, dt, 0.038);
    // micro tremor keeps the eyes from looking frozen
    p.gazeX = clamp(gz.x + n(t * 1.9 + 300) * 0.012, -1, 1);
    p.gazeY = clamp(gz.y + n(t * 1.7 + 340) * 0.01, -1, 1);
    // the head follows the eyes late and only partly
    this.headFollow.x = approach(this.headFollow.x, gz.x, dt, 0.32);
    this.headFollow.y = approach(this.headFollow.y, gz.y, dt, 0.36);

    // ---------- blink ----------
    this.nextBlink -= dt;
    if (this.blinkT < 0 && this.nextBlink <= 0) {
      this.blinkT = 0;
      this.blinkDur = 0.2 + this.rand() * 0.09 + (this.exprName === 'relaxed' || this.exprName === 'sad' ? 0.08 : 0);
    }
    let blink = 0;
    if (this.blinkT >= 0) {
      this.blinkT += dt;
      const q = this.blinkT / this.blinkDur;
      if (q >= 1) {
        this.blinkT = -1;
        if (!this.blinkAgain && this.rand() < 0.16) { this.blinkAgain = true; this.nextBlink = 0.06 + this.rand() * 0.08; }
        else {
          this.blinkAgain = false;
          // log-normal-like interval, 1.2 s to ~8 s, people blink less while listening closely and more while talking
          const base = this.state === 'speaking' ? 2.3 : this.state === 'listening' ? 3.9 : 3.2;
          this.nextBlink = clamp(base / (0.6 + 0.4 * this.profile.fidget) * Math.exp((this.rand() + this.rand() + this.rand() - 1.5) * 0.75), 1.1, 8.5);
        }
      } else {
        // close fast (35%), open slower
        blink = q < 0.35 ? smooth(q / 0.35) : 1 - smooth((q - 0.35) / 0.65);
      }
    }
    blink = Math.max(blink, g.blink, ex.lid); // lowered lids (downcast eyes when sad)
    let bl = blink, br = blink;
    if (this.winkReq) {
      const w = this.winkReq; w.t += dt;
      const q = w.t / 0.55;
      if (q >= 1) this.winkReq = null;
      else { const e = plateau(q, 0.2, 0.35); if (w.side === 'R') br = Math.max(br, e); else bl = Math.max(bl, e); }
    }
    p.blinkL = clamp01(bl);
    p.blinkR = clamp01(br);

    // ---------- state extras ----------
    let listenNod = 0;
    if (this.state === 'listening') {
      this.nextListenNod -= dt;
      if (this.nextListenNod <= 0) { this.listenNodT = 0; this.nextListenNod = (2.6 + this.rand() * 3.4) / this.profile.nodding; }
    }
    if (this.listenNodT != null) {
      this.listenNodT += dt;
      const q = this.listenNodT / 0.55;
      if (q >= 1) this.listenNodT = null; else listenNod = Math.sin(q * Math.PI) ** 2 * 0.09;
    }
    const wantThink = this.thinkingPose && this.state === 'thinking' && this.stateTime > 0.45 ? 1 : 0;
    this.thinkAmt = approach(this.thinkAmt, wantThink, dt, wantThink ? 0.22 : 0.16);
    const th = smooth(this.thinkAmt);

    // ---------- head / body ----------
    const sw = m * this.swayNow * (1 + 0.5 * talk);
    const ts = t * (0.75 + 0.25 * this.profile.tempo) * (0.8 + 0.2 * this.profile.fidget);
    const idleYaw = (n(ts * 0.21) * 0.05 + n(ts * 0.63 + 10) * 0.014) * sw;
    const idlePitch = (n(ts * 0.17 + 50) * 0.03 + n(ts * 0.55 + 70) * 0.01) * sw;
    const idleRoll = (n(ts * 0.13 + 90) * 0.035 + n(ts * 0.47 + 110) * 0.009) * sw;
    const beat = this.beat * m * 1.3;
    p.head.yaw = clamp(idleYaw + this.headFollow.x * 0.13 + g.headYaw + beat * 0.018 * this.beatSide + sb.thinking * this.thinkSide * 0.06, -0.6, 0.6);
    p.head.pitch = clamp(idlePitch - this.headFollow.y * 0.1 + ex.headPitch + g.headPitch + beat * 0.035 + listenNod - (p.breath - 0.5) * 0.012 - sb.thinking * 0.04, -0.5, 0.5);
    p.head.roll = clamp(idleRoll + ex.headRoll + g.headRoll + sb.listening * 0.05 + sb.thinking * this.thinkSide * -0.07 + beat * 0.012 * this.beatSide - th * 0.03, -0.45, 0.45);
    p.body.yaw = clamp((n(ts * 0.11 + 130) * 0.035) * sw + this.headFollow.x * 0.035 + g.headYaw * 0.15, -0.4, 0.4);
    p.body.lean = clamp(ex.lean + g.lean + sb.listening * 0.035 + n(ts * 0.15 + 170) * 0.012 * sw + beat * 0.006, -0.3, 0.5);
    p.body.roll = clamp(n(ts * 0.09 + 210) * 0.022 * sw + g.bodyRoll + p.head.roll * 0.12, -0.3, 0.3);
    p.body.bounce = clamp(g.bounce + pulseBounce * m, -1, 1) * (this.reduced < 1 ? 0.4 : 1);

    // ---------- arms ----------
    const aL = p.armL, aR = p.armR;
    const armIdle = 0.012 * m;
    aL.raise = clamp01(0.01 + (n(t * 0.19 + 250) + 1) * armIdle + g.armL.raise + (p.breath - 0.5) * 0.006);
    aR.raise = clamp01(0.01 + (n(t * 0.19 + 280) + 1) * armIdle + g.armR.raise + (p.breath - 0.5) * 0.006);
    aL.front = clamp01(g.armL.front);
    aR.front = clamp01(g.armR.front);
    aL.bend = clamp01(0.06 + (n(t * 0.23 + 310) + 1) * 0.012 * m + g.armL.bend);
    aR.bend = clamp01(0.06 + (n(t * 0.23 + 330) + 1) * 0.012 * m + g.armR.bend);
    aL.swing = clamp(g.armL.swing * (this.reduced < 1 ? 0.4 : 1), -1, 1);
    aR.swing = clamp(g.armR.swing * (this.reduced < 1 ? 0.4 : 1), -1, 1);
    // An arm passing through mid height with a straight elbow looks like a T-pose; fold the elbow on the way up and down.
    for (const arm of [aL, aR]) {
      const tent = Math.max(0, 1 - Math.abs(arm.raise / 0.36 - 1)) * (1 - arm.front);
      if (arm.raise < 0.72 && tent > 0) { arm.bend = clamp01(Math.max(arm.bend, 0.72 * tent + arm.bend * (1 - tent))); arm.front = clamp01(arm.front + 0.25 * tent); }
    }
    if (th > 0.001) {
      // hand to chin while thinking, on the side opposite to where the eyes go
      const arm = this.thinkSide > 0 ? aR : aL;
      const tap = 0.02 * Math.sin(t * 2.1);
      arm.front = clamp01(arm.front + th);
      arm.bend = clamp01(arm.bend + 0.84 * th + tap * th);
      arm.raise = clamp01(arm.raise + 0.34 * th);
    }
    return p;
  }
}
