// chibi-tts off the page's thread. The model files come from Hugging Face once and are checked against their pinned hash.
import { load } from "chibi-runtime/tts";

let speaker;
self.onmessage = async ({ data }) => {
  const { id, type } = data;
  try {
    if (type === "load") {
      speaker ??= await load("chibi-tts", { cache: data.cache, progress: (p) => self.postMessage({ id, progress: p }) });
      self.postMessage({ id, voices: speaker.voices });
    } else {
      const { audio, sampleRate } = speaker.speak(data.text, { voice: data.voice, speed: data.speed });
      self.postMessage({ id, audio, sampleRate }, [audio.buffer]);
    }
  } catch (error) {
    self.postMessage({ id, error: String(error?.message ?? error) });
  }
};
