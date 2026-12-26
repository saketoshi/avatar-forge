// Listens to recordings with chibi-asr and compares the readings, kana against kana.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";

const ROWS = { ア: "アカサタナハマヤラワガザダバパァャヮ", イ: "イキシチニヒミリギジヂビピィ", ウ: "ウクスツヌフムユルグズヅブプゥュヴ", エ: "エケセテネヘメレゲゼデベペェ", オ: "オコソトノホモヨロヲゴゾドボポォョ" };
const VOWEL = Object.fromEntries(Object.entries(ROWS).flatMap(([v, all]) => [...all].map((c) => [c, v])));

/** Kana as it sounds: トウキョウ and トーキョー are one reading, and so are ヅ and ズ. */
export function sounds(kana) {
  let out = "", vowel = "";
  for (const c of kana.replace(/[^ァ-ヴー]/g, "").replace(/ヅ/g, "ズ").replace(/ヂ/g, "ジ").replace(/ヲ/g, "オ")) {
    const long = c === "ー" || c === vowel || (c === "ウ" && vowel === "オ") || (c === "イ" && vowel === "エ");
    if (long) { if (!out.endsWith("ー")) out += "ー"; continue; }
    out += c;
    vowel = VOWEL[c] ?? "";
  }
  return out;
}

export function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] !== b[j - 1]));
    row = next;
  }
  return row[b.length];
}

export function readings(texts) {
  const r = spawnSync("python3", [fileURLToPath(new URL("reading.py", import.meta.url))], { input: JSON.stringify(texts), encoding: "utf8" });
  if (r.status !== 0) throw new Error(`正しい読みを作れません(pip install pyopenjtalk-plus): ${r.stderr.trim().split("\n").at(-1)}`);
  return JSON.parse(r.stdout);
}

async function listen(recordings, modelFile) {
  const { load } = await import("chibi-runtime/asr");
  const recognizer = await load(new Uint8Array(readFileSync(modelFile)));
  return recordings.map((samples) => {
    // One sentence at a time: given several at once, the recogniser can drop the first one whole.
    const listener = recognizer.listen(0.25);
    const quiet = 8000;
    const pcm = new Int16Array(samples.length + 2 * quiet);
    samples.forEach((v, i) => { pcm[i + quiet] = Math.max(-1, Math.min(1, v)) * 32767; });
    const parts = [...JSON.parse(listener.push(pcm)).utterances, ...JSON.parse(listener.finish()).utterances];
    listener.free();
    return { heard: parts.map((p) => p.text).join(" "), heard_kana: parts.map((p) => p.kana).join("") };
  });
}
if (!isMainThread && workerData?.recordings) parentPort.postMessage(await listen(workerData.recordings, workerData.modelFile));

/** `lines` is [{samples: Float32Array at 16 kHz, text}]; returns [{heard, heard_kana, want_kana, errors, length}]. Each call has a thread of its own. */
export async function hear(lines, modelFile) {
  const want = readings(lines.map((l) => l.text));
  const heard = await new Promise((resolve, reject) => {
    new Worker(new URL(import.meta.url), { workerData: { recordings: lines.map((l) => l.samples), modelFile } }).once("message", resolve).once("error", reject);
  });
  return heard.map((h, i) => {
    const a = sounds(want[i]), b = sounds(h.heard_kana);
    return { ...h, want_kana: want[i], errors: distance(a, b), length: a.length };
  });
}
