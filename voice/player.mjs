// The avatar's voice in a page.
//   const voice = createVoice(voiceJson, {models, createWorker});
//   await voice.prepare()                                        from a click; rejects when there can be no voice
//   await voice.speak(text, {expression, intensity, queue}) ->  once it is heard: {analyser, durationMs, done}, null if it was stopped before
//   voice.stop(); voice.as(otherVoiceJson); voice.close()
//   voice.on("start" | "sentence" | "viseme" | "end" | "error", callback) -> a function that takes it off
const SHAPES = ["aa", "ih", "ou", "ee", "oh"];
const closed = () => ({ aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 });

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

/** `models`: the bytes the engine loads, or a function (onProgress) => them. */
export function createVoice(voice, { models, createWorker = workerOnPage } = {}) {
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
    emit("viseme", heard ? mouthAt(heard.mouth, now - heard.from) : closed());
    frame = requestAnimationFrame(watch);
  }

  function leave(item) {
    speaking = speaking.filter((s) => s !== item);
    waiting.delete(item.id);
    clearTimeout(item.timer);
    if (!speaking.length) emit("viseme", closed());
  }

  function finish(item, stopped) {
    if (item.finished) return;
    item.finished = true;
    leave(item);
    item.resolve(null);                                 // when nothing was heard yet; later calls do nothing
    if (item.started) emit("end", { text: item.text, stopped });
    item.done();
  }

  const stop = () => {
    for (const item of speaking) {
      worker?.postMessage({ type: "cancel", id: item.id });
      for (const { source, gain } of item.parts) {      // 15 ms down, without a click
        gain.gain.setTargetAtTime(0, context.currentTime, 0.004);
        source.stop(context.currentTime + 0.015);
      }
      finish(item, true);
    }
  };

  function play(item, { audio, sampleRate, mouth, pause, part }) {
    const buffer = context.createBuffer(1, audio.length, sampleRate);
    buffer.copyToChannel(audio, 0);
    const source = context.createBufferSource(), gain = context.createGain();
    source.buffer = buffer;
    source.connect(gain).connect(analyser);
    const before = speaking.flatMap((s) => s.parts).at(-1);
    const from = Math.max(context.currentTime + 0.02, before ? before.to + before.pause : 0);
    source.start(from);
    item.parts.push({ source, gain, from, to: from + buffer.duration, mouth, pause });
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
    as(next) { stop(); voice = next; return this; },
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
    async speak(text, { expression = "neutral", intensity, queue = false } = {}) {
      if (!queue) stop();
      const item = { id: ++seq, text, parts: [], seconds: 0, complete: false, started: false, finished: false };
      item.end = new Promise((resolve) => { item.done = resolve; });
      speaking.push(item);
      return new Promise((resolve, reject) => {
        item.resolve = resolve;
        const failed = (error) => {
          reject(error);
          finish(item, true);
          emit("error", error);
        };
        this.prepare().then(() => !item.finished && ask(), failed);
        const ask = () => {
          waiting.set(item.id, (m) => {
            if (m.error) failed(new Error(m.error));
            else if (m.audio) play(item, m);
            else if (m.seconds !== undefined) item.seconds = m.seconds;
            else if (m.end) {
              item.complete = true;
              const last = item.parts.at(-1);
              if (last) item.timer = setTimeout(() => finish(item, false), Math.max(0, (last.to - context.currentTime) * 1000 + 20));
              else finish(item, false);
            }
          });
          worker.postMessage({ id: item.id, type: "speak", text, voice, emotion: expression, intensity });
        };
      });
    },
    stop,
    close() { stop(); worker?.terminate(); worker = ready = null; context?.close(); context = analyser = null; },
  };
}
