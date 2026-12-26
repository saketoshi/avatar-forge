// Text -> speech with the shape of the mouth, sentence by sentence. Runs in a worker of the page and in Node.
import { limitPeak, load } from "chibi-runtime/tts";
import { load as loadYomi } from "chibi-runtime/yomi";
import { delivery } from "./delivery.mjs";
import { loadOpenJTalk } from "./openjtalk.mjs";
import { Reader } from "./reading.mjs";
import { sentenceEnds, stretches } from "./heard.mjs";
import { englishWords, sentences, speakable } from "./text.mjs";

const VOWELS = { a: "aa", i: "ih", u: "ou", e: "ee", o: "oh" };
const LIPS = new Set(["m", "b", "p", "my", "by", "py"]);
const LOUDNESS = 0.085;     // the root mean square every voice is brought to where it speaks

/**
 * The shapes of the mouth over time: [[seconds, shape, how open 0 to 1], ...] in order, `shape` being aa ih ou ee oh or
 * null for closed. Between two of them the mouth moves from one to the other.
 */
export function mouthShapes(symbols, frames, frameSeconds) {
  const out = [[0, null, 0]];
  let at = 0;
  symbols.forEach((symbol, i) => {
    const length = frames[i] * frameSeconds, middle = at + length / 2;
    at += length;
    if (!length) return;
    const vowel = VOWELS[symbol.toLowerCase()];
    if (vowel) {
      const devoiced = symbol !== symbol.toLowerCase();
      out.push([middle, vowel, devoiced ? 0.35 : Math.min(1, 0.72 + length * 2)]);
      if (length > 0.12) out.push([at - 0.03, vowel, devoiced ? 0.3 : 0.75]);
    } else if (LIPS.has(symbol) || symbol === "N" || symbol === "cl") {
      out.push([middle, symbol === "N" ? "ou" : null, symbol === "N" ? 0.12 : 0]);
    } else if (symbol === "_" || symbol.startsWith("<") || /[?!]/.test(symbol)) {
      if (length > 0.06) out.push([at - length + 0.05, null, 0], [Math.max(at - 0.04, at - length + 0.05), null, 0]);
    }
  });
  out.push([at, null, 0]);
  return out;
}

/** Longer or shorter pauses, longer still for … (、、 in `sentence`), and a last ン or vowel long enough to be heard (〜やねん。). */
function timing({ sentence, symbols, frames }, pause) {
  const commas = sentence.match(/、+/g) ?? [], breaks = symbols.flatMap((s, i) => (s === "_" ? [i] : []));
  const out = frames.map((n, i) => {
    if (symbols[i] !== "_") return n;
    const hesitates = commas.length >= breaks.length - 1 && commas[breaks.indexOf(i)]?.length > 1;
    return Math.min(Math.round((hesitates ? Math.max(n * 1.6, 30) : n) * pause), hesitates ? 90 : 56);   // about 1 s and 0.6 s, or it sounds broken off
  });
  let last = symbols.length - 1;
  while (last > 0 && !/^[a-zA-Z]+$/.test(symbols[last])) last -= 1;
  if (symbols[last] === "N") out[last] = Math.max(out[last], 12);
  return out;
}

function level(audio, gain) {
  let sum = 0, count = 0;
  for (const v of audio) if (Math.abs(v) > 0.01) { sum += v * v; count += 1; }
  const scale = Math.min(4, count ? LOUDNESS / Math.sqrt(sum / count) : 1) * gain;
  for (let i = 0; i < audio.length; i++) audio[i] *= scale;
  limitPeak(audio);
}

export class VoiceEngine {
  /**
   * The bytes of `tts`, `yomi` and `english`, and for the Kansai accent also of `openjtalk`, `dictionary` and
   * `placeholder` (src/demo.mjs names the files).
   */
  static async load({ tts, yomi, english, openjtalk, dictionary, placeholder }) {
    const words = new TextDecoder().decode(english);
    const engine = new VoiceEngine();
    const [standard, kansai] = await Promise.all([loadYomi(yomi, { words }), dictionary && loadOpenJTalk({ wasm: openjtalk, dictionary, voice: placeholder })]);
    engine.readers = { standard, ...(kansai && { kansai: new Reader(kansai) }) };
    engine.speaker = await load(tts, { reader: standard });
    engine.english = englishWords(words);
    return engine;
  }

  get voices() { return this.speaker.voices; }

  /** What will be said: the sentences as they are read, where each ends in `text`, and about how long it takes in seconds. */
  plan(text, voice, { emotion, intensity } = {}) {
    const how = delivery(voice, emotion, intensity);
    const parts = sentences(speakable(text, this.english));
    const letters = parts.join("").replace(/[ゃゅょャュョ、。!?「」]/g, "").length;
    return { parts, ends: sentenceEnds(text, this.english), how, seconds: (letters * 0.165) / how.speed + parts.length * 0.35 * how.pause };
  }

  /** One sentence of a plan: {audio, sampleRate, mouth, stretches (when it speaks between its pauses), pause}, or null when there is nothing to read in it. */
  sentence(part, voice, how) {
    const { speaker } = this;
    const index = speaker.voices.indexOf(voice.voice_id);
    if (index < 0) throw new Error(`no voice ${voice.voice_id}; the voices are ${speaker.voices.join(", ")}`);
    speaker.reader = this.readers[voice.dialect] ?? this.readers.standard;
    const chunks = [], mouth = [], spoken = [];
    let samples = 0;
    for (const utterance of speaker.utterances(part)) {
      const symbols = utterance.ids.map((id) => speaker.symbols[id]);
      let frames;
      const chunk = speaker.synthesizer.synthesize(Uint32Array.from(utterance.ids), Uint32Array.from(utterance.stress), index, how.speed, how.pitch, how.range, 0,
        new Float32Array(0), new Float32Array(0), (chosen) => (frames = Uint32Array.from(timing({ sentence: utterance.sentence, symbols, frames: Array.from(chosen) }, how.pause))));
      const from = samples / speaker.sampleRate;
      for (const [t, shape, open] of mouthShapes(symbols, frames, speaker.frameMs / 1000)) mouth.push([from + t, shape, open]);
      for (const [a, b] of stretches(symbols, frames, speaker.frameMs / 1000)) spoken.push([from + a, from + b]);
      chunks.push(chunk);
      samples += chunk.length;
    }
    if (!samples) return null;
    const audio = new Float32Array(samples);
    let at = 0;
    for (const chunk of chunks) { audio.set(chunk, at); at += chunk.length; }
    level(audio, how.gain);
    return { audio, sampleRate: speaker.sampleRate, mouth, stretches: spoken, pause: (/[?!]/.test(part.at(-1)) ? 0.22 : 0.16) * how.pause };
  }
}
