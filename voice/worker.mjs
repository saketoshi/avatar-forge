// The engine off the page's thread. One file after bundling, so that a page can start it from a Blob.
//   {id, type: "load", models} -> {id, voices}
//   {id, type: "speak", text, voice, emotion, intensity} -> {id, seconds} {id, part, audio, sampleRate, mouth, pause}... {id, end}
//   {type: "cancel", id}: nothing more of that one is made
import { VoiceEngine } from "./engine.mjs";

let loading, busy = Promise.resolve();
const cancelled = new Set();
const turn = () => new Promise((resolve) => setTimeout(resolve));      // lets a "cancel" in

async function speak({ id, text, voice, emotion, intensity }) {
  const engine = await loading;
  const { parts, how, seconds } = engine.plan(text, voice, { emotion, intensity });
  self.postMessage({ id, seconds });
  for (const part of parts) {
    await turn();
    if (cancelled.has(id)) break;
    const said = engine.sentence(part, voice, how);
    if (said) self.postMessage({ id, part, ...said }, [said.audio.buffer]);
  }
  cancelled.delete(id);
  self.postMessage({ id, end: true });
}

self.onmessage = async ({ data }) => {
  if (data.type === "cancel") return cancelled.add(data.id);
  const failed = (error) => self.postMessage({ id: data.id, error: String(error?.message ?? error) });
  if (data.type === "load") {
    loading ??= VoiceEngine.load(data.models);
    try { self.postMessage({ id: data.id, voices: (await loading).voices }); } catch (error) { loading = null; failed(error); }
  } else {
    busy = busy.then(() => speak(data)).catch(failed);
  }
};
