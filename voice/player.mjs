// The avatar's voice in a page.
//   const voice = createVoice(voiceJson, {models, lines, createWorker});
//   await voice.prepare()                                        from a click; rejects when there can be no voice
//   await voice.speak(text, {expression, intensity, queue, live, id}) ->  once it is heard: {analyser, durationMs, done}, null if it was stopped before
//   voice.stop(why = "user_stop") -> a report for each text it stopped, the one being said first; [] when silent
//   voice.as(otherVoiceJson); voice.close()
//   voice.on("start" | "sentence" | "viseme" | "end" | "report" | "error", callback) -> a function that takes it off
// A report: {id, text, heard, played_chars, total_chars, precision, ended_by, played_ms}. "report" gives it once for every text,
// also for one that nobody heard; "end" and `done` give it for one that began. See README.md.
import { heardTo } from "./heard.mjs";

const SHAPES = ["aa", "ih", "ou", "ee", "oh"];
const closed = () => ({ aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 });

const EARLY = 0.05; // seconds: a mouth takes its shape a little before the sound, and drawing it takes time too

/** The mouth at `t` seconds, between the shapes of `mouth` (see engine.mjs) around it. */
export function mouthAt(mouth, t) {
  const out = closed();
  const next = mouth.findIndex(([at]) => at > t);
  if (next <= 0) return out;
  const [from, shape, open] = mouth[next - 1], [to, shape2, open2] = mouth[next];
  const x = to > from ? (t - from) / (to - from) : 1, part = x * x * (3 - 2 * x);
  if (shape) out[shape] += open * (1 - part);
  if (shape2) out[shape2] += open2 * part;
  return out;
}

const workerOnPage = () => {
  const url = URL.createObjectURL(new Blob([document.getElementById("voice-worker").textContent], { type: "text/javascript" }));
  const worker = new Worker(url);
  URL.revokeObjectURL(url);
  return worker;
};

const bytes = (base64) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)).buffer;

/**
 * `models`: the bytes the engine loads, or a function (onProgress) => them.
 * `lines`: {voice id: {text: {audio (base64 of an MP3), mouth, volume}}}, what was spoken beforehand with a better, slower
 * engine in the same voice. Every other text is made here.
 */
export function createVoice(voice, { models, lines = {}, createWorker = workerOnPage } = {}) {
  let context, analyser, worker, ready, seq = 0, frame = 0;
  let speaking = [];                                    // what is heard or waits to be, in order
  const waiting = new Map(), listeners = new Map();
  const emit = (name, value) => { for (const f of listeners.get(name) ?? []) f(value); };

  function start() {
    worker = createWorker();
    worker.onmessage = ({ data }) => waiting.get(data.id)?.(data);
    worker.onerror = (e) => {
      const error = e.message || "worker";
      for (const [id, take] of [...waiting]) take({ id, error });
      worker?.terminate();
      worker = ready = null;                            // the next prepare() starts anew
    };
  }

  const load = async (onProgress) => {
    start();
    const files = typeof models === "function" ? await models(onProgress) : models;
    return new Promise((resolve, reject) => {
      const id = ++seq;
      waiting.set(id, (m) => { waiting.delete(id); m.error ? reject(new Error(m.error)) : resolve(m.voices); });
      worker.postMessage({ id, type: "load", models: files });
    });
  };

  function watch() {
    frame = 0;
    if (!speaking.length) return;
    const now = context.currentTime;
    const heard = speaking.flatMap((s) => s.parts).find((p) => p.from <= now && now < p.to);
    emit("viseme", heard ? mouthAt(heard.mouth, now - heard.from + EARLY) : closed());
    frame = requestAnimationFrame(watch);
  }

  function leave(item) {
    speaking = speaking.filter((s) => s !== item);
    waiting.delete(item.id);
    clearTimeout(item.timer);
    if (!speaking.length) emit("viseme", closed());
  }

  /** What has come out of the speaker by now. Characters are Unicode code points of `text` as it was given. */
  function report({ label: id, text, parts }, endedBy) {
    const told = (end, precision, seconds) => ({
      id, text, heard: text.slice(0, end), played_chars: [...text.slice(0, end)].length, total_chars: [...text].length,
      precision, ended_by: endedBy, played_ms: Math.round(1000 * seconds),
    });
    if (endedBy === "finished") return told(text.length, "exact", parts.length ? parts.at(-1).to - parts[0].from : 0);
    const now = parts.length ? context.currentTime - (context.outputLatency || 0) : 0;     // still on its way to the speaker
    const last = parts.filter((p) => p.from < now).at(-1);
    if (!last) return told(0, "exact", 0);
    const end = heardTo(text, last, now - last.from);
    return told(end, end === last.end || end === last.start ? "exact" : "estimated", Math.min(now, last.to) - parts[0].from);
  }

  function finish(item, endedBy) {
    if (item.finished) return;
    const told = report(item, endedBy);
    item.finished = true;
    item.isReady();
    leave(item);
    item.resolve(null);                                 // when nothing was heard yet; later calls do nothing
    if (item.started) emit("end", told);
    emit("report", told);
    item.done(told);
    return told;
  }

  /** 15 ms down, without a click. */
  const silence = (item) => item.parts.forEach(({ source, gain }) => {
    gain.gain.setTargetAtTime(0, context.currentTime, 0.004);
    source.stop(context.currentTime + 0.015);
  });

  const stop = (why = "user_stop") => {
    const told = [];
    for (const item of speaking) {
      worker?.postMessage({ type: "cancel", id: item.id });
      silence(item);
      told.push(finish(item, why));
    }
    return told;
  };

  function made({ audio, sampleRate }) {
    const buffer = context.createBuffer(1, audio.length, sampleRate);
    buffer.copyToChannel(audio, 0);
    return buffer;
  }

  function complete(item) {
    item.complete = true;
    item.isReady();
    const last = item.parts.at(-1);
    if (last) item.timer = setTimeout(() => finish(item, "finished"), Math.max(0, (last.to - context.currentTime) * 1000 + 20));
    else finish(item, "finished");
  }

  function play(item, buffer, { mouth, pause, part, start, end, stretches }) {
    const source = context.createBufferSource(), gain = context.createGain();
    source.buffer = buffer;
    source.connect(gain).connect(analyser);
    const before = speaking.flatMap((s) => s.parts).at(-1);
    const from = Math.max(context.currentTime + 0.02, before ? before.to + before.pause : 0);
    source.start(from);
    item.parts.push({ source, gain, from, to: from + buffer.duration, mouth, pause, start, end, stretches });
    setTimeout(() => {
      if (item.finished) return;
      if (!item.started) {
        item.started = true;
        emit("start", { text: item.text });
        const first = item.parts[0].from;
        item.resolve({ analyser, done: item.end, get durationMs() { return 1000 * (item.complete ? item.parts.at(-1).to - first : Math.max(item.seconds, item.parts.at(-1).to - first)); } });
      }
      emit("sentence", { text: part });
    }, Math.max(0, (from - context.currentTime) * 1000));
    frame ||= requestAnimationFrame(watch);
  }

  return {
    get voices() { return ready; },
    as(next) { stop("interrupted"); voice = next; return this; },
    on(name, callback) {
      listeners.set(name, [...(listeners.get(name) ?? []), callback]);
      return () => listeners.set(name, listeners.get(name).filter((f) => f !== callback));
    },
    async prepare(onProgress) {
      context ??= new AudioContext();
      await context.resume();
      if (!analyser) {
        analyser = context.createAnalyser();
        analyser.fftSize = 1024;
        analyser.connect(context.destination);
      }
      ready ??= load(onProgress).catch((error) => { ready = null; worker?.terminate(); worker = null; throw error; });
      const voices = await ready;
      if (!voices.includes(voice.voice_id)) throw new Error(`声 ${voice.voice_id} がありません`);
    },
    async speak(text, { expression = "neutral", intensity, queue = false, live = false, id = null } = {}) {
      if (!queue) stop("interrupted");
      const item = { id: ++seq, label: id, text, parts: [], seconds: 0, complete: false, started: false, finished: false };
      item.end = new Promise((resolve) => { item.done = resolve; });
      item.ready = new Promise((resolve) => { item.isReady = resolve; });     // all of it is made
      const before = speaking.at(-1)?.ready;
      speaking.push(item);
      return new Promise((resolve, reject) => {
        item.resolve = resolve;
        const failed = (error) => {
          reject(error);
          silence(item);
          finish(item, "error");
          emit("error", error);
        };
        this.prepare().then(() => before).then(() => !item.finished && ask()).catch(failed);
        const ask = async () => {
          const line = live ? null : lines[voice.voice_id]?.[text];
          if (line) {
            try {
              const buffer = await context.decodeAudioData(bytes(line.audio));
              if (item.finished) return;
              play(item, buffer, { mouth: line.mouth, pause: 0.2, part: text, start: 0, end: text.length, stretches: [[0, buffer.duration]] });
              return complete(item);
            } catch (error) { console.warn("voice line:", error); }          // made here instead
            if (item.finished) return;
          }
          waiting.set(item.id, (m) => {
            if (m.error) failed(new Error(m.error));
            else if (m.audio) play(item, made(m), m);
            else if (m.seconds !== undefined) item.seconds = m.seconds;
            else if (m.end) complete(item);
          });
          worker.postMessage({ id: item.id, type: "speak", text, voice, emotion: expression, intensity });
        };
      });
    },
    stop: (why) => stop(typeof why === "string" ? why : undefined),      // also as a listener, which is given an event
    close() { stop("interrupted"); worker?.terminate(); worker = ready = null; context?.close(); context = analyser = null; },
  };
}
