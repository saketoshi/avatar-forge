// chibi-tts off the page's thread. The model files are the page's own when it carries them, and otherwise come from
// Hugging Face, checked against the hash chibi-runtime pins.
import { load as loadTts } from "chibi-runtime/tts";
import { load as loadYomi } from "chibi-runtime/yomi";

let speaker;
self.onmessage = async ({ data }) => {
  const { id, type } = data;
  try {
    if (type === "load") {
      const progress = (p) => self.postMessage({ id, progress: p });
      const { tts, yomi, words } = data.models ?? {};
      speaker ??= tts
        ? await loadTts(tts, { reader: await loadYomi(yomi, { words: new TextDecoder().decode(words) }) })
        : await loadTts("chibi-tts", { cache: data.cache, reader: await loadYomi("chibi-yomi", { cache: data.cache, progress }) });
      self.postMessage({ id, voices: speaker.voices });
    } else {
      const { audio, sampleRate } = speaker.speak(data.text, { voice: data.voice, speed: data.speed });
      self.postMessage({ id, audio, sampleRate }, [audio.buffer]);
    }
  } catch (error) {
    self.postMessage({ id, error: String(error?.message ?? error) });
  }
};
