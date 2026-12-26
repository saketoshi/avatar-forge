#!/usr/bin/env node
// What is said in each text, as chibi-tts's symbols, for aligning a recording of it: symbols.mjs voice.json < texts.json
import { readFileSync } from "node:fs";
import { nodeEngine } from "./node-engine.mjs";

const voice = JSON.parse(readFileSync(process.argv[2], "utf8"));
const engine = await nodeEngine();
engine.speaker.reader = engine.readers[voice.dialect] ?? engine.readers.standard;
const texts = JSON.parse(readFileSync(0, "utf8"));
console.log(JSON.stringify(texts.map((text) => {
  const inner = engine.plan(text, voice).parts.flatMap((part) => engine.speaker.utterances(part)).flatMap((u) => u.ids.map((id) => engine.speaker.symbols[id]).slice(1, -1));
  return ["<bos>", ...inner, "<eos>"];
})));
