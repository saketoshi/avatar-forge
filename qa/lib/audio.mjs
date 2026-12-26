// Checks recorded lines: a folder with lines.json ([{file, text}]) and the audio files it names.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { hear } from "./hear.mjs";

const RATE = 16000;
const db = (x) => 20 * Math.log10(Math.max(x, 1e-6));

/** One channel at 16 kHz, whatever the file is. */
function decode(file) {
  const raw = execFileSync("ffmpeg", ["-v", "error", "-i", file, "-f", "f32le", "-ac", "1", "-ar", String(RATE), "-"], { maxBuffer: 1 << 28 });
  return new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + (raw.byteLength & ~3)));
}

/** Samples stuck at full scale, four or more in a row: a normalised voice may touch the top, a clipped one stays there. */
function clipped(file) {
  const raw = execFileSync("ffmpeg", ["-v", "error", "-i", file, "-f", "s16le", "-"], { maxBuffer: 1 << 28 });
  let run = 0, total = 0;
  for (let i = 0; i + 1 < raw.length; i += 2) { run = Math.abs(raw.readInt16LE(i)) >= 32760 ? run + 1 : 0; if (run >= 4) total++; }
  return total;
}

function measure(file, x) {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-i", file, "-af", "ebur128=peak=true", "-f", "null", "-"], { encoding: "utf8" });
  const summary = r.stderr.slice(r.stderr.lastIndexOf("Summary:"));
  const pick = (re) => { const m = summary.match(re); return m ? Number(m[1]) : null; };
  const step = RATE / 50;
  const loud = [];
  for (let i = 0; i + step <= x.length; i += step) { let s = 0; for (let j = i; j < i + step; j++) s += x[j] * x[j]; loud.push(db(Math.sqrt(s / step)) > -45); }
  const first = loud.indexOf(true), last = loud.lastIndexOf(true);
  let gap = 0, longest = 0;
  for (let i = Math.max(first, 0); i <= last; i++) { gap = loud[i] ? 0 : gap + 1; longest = Math.max(longest, gap); }
  return { clipped: clipped(file), seconds: x.length / RATE, lufs: pick(/I:\s+(-?[\d.]+) LUFS/), peak: pick(/Peak:\s+(-?[\d.]+) dBFS/), head: first < 0 ? null : first / 50, tail: first < 0 ? null : (loud.length - 1 - last) / 50, longest_gap: longest / 50 };
}

export function faults(m, text) {
  if (m.head === null) return ["音が入っていません"];
  const out = [];
  if (m.clipped) out.push(`音割れ(${m.clipped}サンプル)`);
  if (m.lufs !== null && (m.lufs < -30 || m.lufs > -12)) out.push(`音量が範囲外(${m.lufs} LUFS)`);
  if (m.head > 0.6) out.push(`出だしの無音 ${m.head.toFixed(2)}秒`);
  if (m.tail > 1.2) out.push(`終わりの無音 ${m.tail.toFixed(2)}秒`);
  if (m.longest_gap > 1.5) out.push(`途中の無音 ${m.longest_gap.toFixed(2)}秒`);
  const speed = [...text.replace(/[\s、。,.!?！？「」…]/g, "")].length / (m.seconds - m.head - m.tail);
  if (speed < 2 || speed > 14) out.push(`話す速さが不自然(毎秒${speed.toFixed(1)}文字)`);
  return out;
}

/** `asrModel`: chibi-asr's model file. Without one, what was said is not checked. */
export async function audioChecks(folder, asrModel) {
  const lines = JSON.parse(readFileSync(join(folder, "lines.json"), "utf8"));
  const problems = [], details = [], spoken = [];
  for (const { file, text } of lines) {
    const path = join(folder, basename(file));
    if (!existsSync(path)) { problems.push(`${file}: ファイルがありません`); continue; }
    const samples = decode(path);
    const m = measure(path, samples);
    problems.push(...faults(m, text).map((f) => `${file}: ${f}`));
    details.push({ file, text, ...m });
    spoken.push({ samples, text });
  }
  if (!asrModel || !spoken.length) return { audio_problems: problems, audio_misread: null, audio: details };
  const heard = await hear(spoken, asrModel);
  heard.forEach((h, i) => Object.assign(details[i], h));
  const total = (key) => heard.reduce((s, h) => s + h[key], 0);
  return { audio_problems: problems, audio_misread: (100 * total("errors")) / Math.max(1, total("length")), audio: details };
}
