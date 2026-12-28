// The avatar's voice (voice/player.mjs) with the files this page carries.
import { createVoice as create } from "../voice/player.mjs";

const bytes = (base64) => {
  const text = atob(base64);
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i);
  return out;
};

/** The voice files this page carries, inside it or beside it. */
async function ownModels(onProgress) {
  const text = document.getElementById("voice-models")?.textContent;
  if (!text) throw new Error("このページには声のデータがありません");
  const entries = Object.entries(JSON.parse(text));
  const out = {};
  for (const [i, [key, value]] of entries.entries()) {
    if (!value.startsWith("./")) { out[key] = bytes(value); continue; }
    const response = await fetch(value);
    if (!response.ok) throw new Error(`${value}: ${response.status}`);
    out[key] = bytes(await response.json()); // claude.ai does not serve every kind of binary file
    onProgress?.((i + 1) / entries.length);
  }
  return out;
}

const lines = JSON.parse(document.getElementById("voice-lines")?.textContent || "{}");
export const createVoice = (voice) => create(voice, { models: ownModels, lines });
