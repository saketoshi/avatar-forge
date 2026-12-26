#!/usr/bin/env node
// Writes speech to WAVE files.
//   node voice/tools/say.mjs voice.json out.wav "文" [emotion] [intensity]
//   node voice/tools/say.mjs --jobs jobs.json outdir     jobs: [{name, voice (a voice.json), text, emotion, intensity}]
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { nodeEngine, wav, whole } from "./node-engine.mjs";

const args = process.argv.slice(2);
const model = args.includes("--model") ? new Uint8Array(readFileSync(args.splice(args.indexOf("--model"), 2)[1])) : null;
const read = (path) => JSON.parse(readFileSync(path, "utf8"));
const jobs = args[0] === "--jobs" ? read(args[1]).map((job) => ({ ...job, out: resolve(args[2], `${job.name}.wav`) }))
  : [{ voice: read(args[0]), out: args[1], text: args[2], emotion: args[3], intensity: args[4] && Number(args[4]) }];
if (args[0] === "--jobs") mkdirSync(args[2], { recursive: true });
const engine = await nodeEngine(model);
let spoken = 0, spent = 0;
for (const { voice, out, text, emotion, intensity } of jobs) {
  const from = performance.now();
  const clip = whole(engine, text, voice, { emotion, intensity });
  spent += performance.now() - from;
  spoken += clip.audio.length / clip.sampleRate;
  writeFileSync(out, wav(clip));
}
console.log(`${jobs.length} clips, ${spoken.toFixed(1)} s of speech, ${((spoken * 1000) / spent).toFixed(1)} times faster than real time`);
