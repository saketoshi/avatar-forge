// What is counted while an avatar moves, and what it is held against. No DOM here, so that Node can test it.

/** The targets of a run. They are provisional: change them here and in README.md together. */
export const TARGETS = { fps: 30, firstSoundMs: 1000, stopMs: 200, longSeconds: 600 };

export const median = (values) => {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const round = (n, digits = 0) => (n === null || !Number.isFinite(n) ? null : Number(n.toFixed(digits)));

/** Counts the page's animation frames. Time during which the page was hidden is left out. */
export class FrameMeter {
  constructor() { this.last = null; this.ms = 0; this.frames = 0; this.longest = 0; this.long = 0; this.seconds = []; this.phases = {}; }
  /** Call when the page is hidden or shown: the gap until the next frame is not a slow frame. */
  pause() { this.last = null; }
  tick(now, phase = "idle") {
    if (this.last === null) { this.last = now; return; }
    const gap = now - this.last;
    this.last = now;
    this.ms += gap;
    this.frames += 1;
    if (gap > this.longest) this.longest = gap;
    if (gap > 50) this.long += 1;
    const p = (this.phases[phase] ??= { ms: 0, frames: 0 });
    p.ms += gap; p.frames += 1;
    const second = Math.floor(this.ms / 1000);
    while (this.seconds.length <= second) this.seconds.push(0);
    this.seconds[second] += 1;
  }
  summary() {
    const rate = ({ ms, frames }) => (ms ? round((frames * 1000) / ms, 1) : null);
    const whole = this.seconds.slice(0, Math.floor(this.ms / 1000)); // the last second is not over
    const sorted = [...whole].sort((a, b) => a - b);
    const timeline = [];
    for (let i = 0; i + 10 <= whole.length; i += 10) timeline.push(round(whole.slice(i, i + 10).reduce((a, b) => a + b, 0) / 10, 1));
    return {
      seconds: round(this.ms / 1000, 1), frames: this.frames, fps: rate(this),
      fpsIdle: this.phases.idle ? rate(this.phases.idle) : null, fpsTalking: this.phases.talking ? rate(this.phases.talking) : null,
      slowSecondFps: sorted.length ? sorted[Math.floor(sorted.length * 0.05)] : null, // 19 seconds of 20 are at least this
      longFrames: this.long, longestFrameMs: round(this.longest), fpsEvery10s: timeline,
    };
  }
}

/** Times what the voice worker makes, from the messages that pass between it and the page (voice/worker.mjs). */
export class VoiceMeter {
  constructor() { this.lines = new Map(); this.firstSound = []; this.stops = []; this.errors = []; }
  asked(id, now) { this.lines.set(id, { asked: now, parts: 0, audioMs: 0, readyUntil: null, gaps: 0, done: null }); }
  made({ id, audio, sampleRate, pause = 0, end }, now) {
    const line = this.lines.get(id);
    if (!line) return;
    if (audio) {
      const ms = (audio.length / sampleRate) * 1000;
      // The part before has been heard to its end, and the pause after it is over: the listener waits.
      if (line.readyUntil !== null && now > line.readyUntil) line.gaps += 1;
      line.readyUntil = Math.max(line.readyUntil ?? 0, now) + ms + pause * 1000;
      line.parts += 1; line.audioMs += ms;
      line.lastPart = now;
    } else if (end) line.done = now;
  }
  summary() {
    const lines = [...this.lines.values()].filter((l) => l.parts);
    const made = lines.reduce((n, l) => n + l.audioMs, 0), took = lines.reduce((n, l) => n + l.lastPart - l.asked, 0);
    return {
      lines: this.firstSound.length,
      firstSoundMs: round(median(this.firstSound)), firstSoundWorstMs: this.firstSound.length ? round(Math.max(...this.firstSound)) : null,
      stopMs: round(median(this.stops)), stopWorstMs: this.stops.length ? round(Math.max(...this.stops)) : null, stops: this.stops.length,
      timesRealtime: took ? round(made / took, 1) : null, gaps: lines.reduce((n, l) => n + l.gaps, 0),
      errors: this.errors.slice(0, 5),
    };
  }
}

/** What the eye gets: the page's rate, or the avatar's own when it drew less often, as one that has stopped does. */
export const shownFps = ({ frames, drawn }) => (frames?.fps ? (drawn === undefined ? frames.fps : round(Math.min(1, drawn / frames.frames) * frames.fps, 1)) : null);

/** true, false, or null when it was not measured. */
export function verdict(stage) {
  const { voice, outcome } = stage, fps = shownFps(stage);
  const within = (value, limit) => (value === null || value === undefined ? null : value <= limit);
  return {
    survived: outcome === "died" || outcome === "failed" ? false : outcome === "done" ? true : null,
    fps: fps === null ? null : Math.round(fps) >= TARGETS.fps,
    firstSound: within(voice?.firstSoundWorstMs, TARGETS.firstSoundMs),
    stop: within(voice?.stopWorstMs, TARGETS.stopMs),
  };
}

/**
 * What became of a run that this browser still has as unfinished when the page opens. Only a page that was in front and never
 * said goodbye was ended by the system: for want of memory, most likely, but the page cannot see the reason.
 */
export const endedHow = (state) => ({ running: "died", hidden: "closed-in-background", closed: "stopped" })[state] ?? null;
