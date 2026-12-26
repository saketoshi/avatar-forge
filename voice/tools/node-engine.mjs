// The engine in Node, with the files of this folder.
import { readFileSync } from "node:fs";
import { VoiceEngine } from "../engine.mjs";

const file = (path) => new Uint8Array(readFileSync(new URL(`../${path}`, import.meta.url)));
export const ASSETS = { tts: "assets/chibi-tts-cast-int4.gguf", yomi: "assets/chibi-yomi-int4.gguf", openjtalk: "vendor/openjtalk.wasm", dictionary: "assets/dictionary.bin.gz", placeholder: "vendor/placeholder.htsvoice", english: "assets/english.tsv" };
export const nodeEngine = (tts) => VoiceEngine.load({ ...Object.fromEntries(Object.entries(ASSETS).map(([key, path]) => [key, file(path)])), ...(tts && { tts }) });

/** All of a text as one clip: {audio, sampleRate, mouth}. */
export function whole(engine, text, voice, feeling) {
  const { parts, how } = engine.plan(text, voice, feeling);
  const said = parts.map((part) => engine.sentence(part, voice, how)).filter(Boolean);
  const sampleRate = engine.speaker.sampleRate;
  const audio = new Float32Array(said.reduce((n, s) => n + s.audio.length + Math.round(s.pause * sampleRate), 0));
  const mouth = [];
  let at = 0;
  for (const s of said) {
    audio.set(s.audio, at);
    for (const [t, shape, open] of s.mouth) mouth.push([at / sampleRate + t, shape, open]);
    at += s.audio.length + Math.round(s.pause * sampleRate);
  }
  return { audio, sampleRate, mouth };
}

export function wav({ audio, sampleRate }) {
  const b = Buffer.alloc(44 + audio.length * 2);
  b.write("RIFF", 0); b.writeUInt32LE(36 + audio.length * 2, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sampleRate, 24); b.writeUInt32LE(sampleRate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(audio.length * 2, 40);
  audio.forEach((v, i) => b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + 2 * i));
  return b;
}
