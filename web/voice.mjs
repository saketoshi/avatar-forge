// The avatar's voice. The interface the page uses, which any other voice can implement:
//   prepare(onProgress)  once, from a click; rejects when the voice cannot be used
//   speak(text, {expression, intensity}) -> {analyser, durationMs, done}   analyser: AnalyserNode or null
//   stop()
//   as(voice)            switches to another character's voice.json
const bytes = (base64) => {
  const text = atob(base64);
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i);
  return out;
};

/** The voice files this page carries, inside it or beside it, or null when they come from Hugging Face. */
async function ownModels(onProgress) {
  const text = document.getElementById("voice-models")?.textContent;
  if (!text) return null;
  const entries = Object.entries(JSON.parse(text));
  const out = {};
  for (const [i, [key, value]] of entries.entries()) {
    if (!value.startsWith("./")) { out[key] = bytes(value); continue; }
    const response = await fetch(value);
    if (!response.ok) throw new Error(`${value}: ${response.status}`);
    out[key] = new Uint8Array(await response.arrayBuffer());
    onProgress?.((i + 1) / entries.length);
  }
  return out;
}

export function createVoice(voice) {
  let context, worker, objectUrl, current, loaded = false, seq = 0;
  const waiting = new Map();

  const call = (message, onProgress) => new Promise((resolve, reject) => {
    const id = ++seq;
    waiting.set(id, { resolve, reject, onProgress });
    worker.postMessage({ id, ...message });
  });
  const stop = () => { current?.(); current = null; };

  return {
    /** The same engine with another character's voice. */
    as(next) { stop(); voice = next; return this; },
    async prepare(onProgress) {
      context ??= new AudioContext();
      await context.resume();
      if (!worker) {
        objectUrl = URL.createObjectURL(new Blob([document.getElementById("voice-worker").textContent], { type: "text/javascript" }));
        worker = new Worker(objectUrl);
        worker.onmessage = ({ data }) => {
          const w = waiting.get(data.id);
          if (!w) return;
          if (data.progress !== undefined) return w.onProgress?.(data.progress);
          waiting.delete(data.id);
          data.error ? w.reject(new Error(data.error)) : w.resolve(data);
        };
        worker.onerror = (e) => { for (const w of waiting.values()) w.reject(new Error(e.message || "worker")); waiting.clear(); };
      }
      // A page opened from disk has no Cache Storage.
      const { voices } = await call({ type: "load", cache: location.protocol !== "file:", models: loaded ? null : await ownModels(onProgress) }, onProgress);
      loaded = true;
      if (!voices.includes(voice.voice_id)) throw new Error(`声 ${voice.voice_id} がありません`);
    },
    async speak(text) {
      stop();
      let cancelled = false;
      current = () => { cancelled = true; };
      const { audio, sampleRate } = await call({ type: "speak", text, voice: voice.voice_id, speed: voice.speed });
      if (cancelled) return null;
      const buffer = context.createBuffer(1, audio.length, sampleRate);
      buffer.copyToChannel(audio, 0);
      const source = context.createBufferSource();
      const analyser = context.createAnalyser();
      analyser.fftSize = 1024;
      source.buffer = buffer;
      source.connect(analyser).connect(context.destination);
      const done = new Promise((resolve) => { source.onended = resolve; });
      source.start();
      current = () => source.stop();
      return { analyser, durationMs: buffer.duration * 1000, done };
    },
    stop,
  };
}
