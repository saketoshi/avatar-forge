// How a sentence is said: the character's own manner, moved by the emotion of the line.
//   speed   times faster; pitch: added to the logarithm of the pitch (0.06 is a semitone); range: how far the pitch moves; pause: times longer; gain: loudness
const NEUTRAL = { speed: 1, pitch: 0, range: 1, pause: 1, gain: 1 };
const EMOTIONS = {
  neutral: {},
  happy: { speed: 1.05, pitch: 0.09, range: 1.22, pause: 0.85, gain: 1.05 },
  sad: { speed: 0.88, pitch: -0.08, range: 0.72, pause: 1.45, gain: 0.93 },
  angry: { speed: 1.12, pitch: -0.02, range: 1.25, pause: 0.65, gain: 1.12 },
  surprised: { speed: 1.05, pitch: 0.15, range: 1.35, pause: 0.9, gain: 1.05 },
  relaxed: { speed: 0.95, pitch: -0.02, range: 0.94, pause: 1.15, gain: 0.98 },
  worried: { speed: 0.96, pitch: 0.03, range: 0.88, pause: 1.35, gain: 0.95 },
};
export const EMOTION_NAMES = Object.keys(EMOTIONS);
const clamp = (x, low, high) => Math.min(high, Math.max(low, x));

/** The delivery of `voice` (a voice.json) for an emotion at an intensity of 0 to 1. */
export function delivery(voice, emotion = "neutral", intensity = 0.7) {
  const base = { ...NEUTRAL, speed: voice.speed ?? 1, ...voice.delivery };
  const amount = clamp(Number.isFinite(intensity) ? intensity : 0.7, 0, 1) * (voice.delivery?.expressiveness ?? 1);
  const move = { ...NEUTRAL, ...EMOTIONS[emotion] };
  const by = (key) => 1 + (move[key] - 1) * amount;
  return {
    speed: clamp(base.speed * by("speed"), 0.7, 1.4), pitch: clamp(base.pitch + move.pitch * amount, -0.4, 0.4),
    range: clamp(base.range * by("range"), 0.4, 1.8), pause: clamp(base.pause * by("pause"), 0.5, 2.5), gain: clamp(base.gain * by("gain"), 0.4, 1.3),
  };
}
