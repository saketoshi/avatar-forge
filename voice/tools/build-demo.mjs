#!/usr/bin/env node
// One page to listen to the voices, which opens from disk: node voice/tools/build-demo.mjs out.html
import { readFileSync, writeFileSync } from "node:fs";
import { bundle, csp, data, script, textsOf, voiceLines, voiceModels } from "../../src/demo.mjs";
import { buildVoice } from "../profile.mjs";
import { VOICES } from "../voices.mjs";

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
/** The lines of a dialogue that are always the same, {text, expression, intensity}. */
const spoken = (value) => (typeof value?.text === "string" && value.expression ? (value.text.includes("{") ? [] : [{ text: value.text, expression: value.expression, intensity: value.intensity }])
  : value && typeof value === "object" ? Object.values(value).flatMap(spoken) : []);
const cast = [["bright-clerk", "ひなた"], ["quiet-researcher", "真木"], ["worrying-helper", "小春"]].map(([folder, name]) => {
  const design = JSON.parse(read(`examples/${folder}/design.json`));
  const voice = buildVoice(JSON.parse(read(`examples/${folder}/personality.json`)), design.voice);
  const all = spoken(design.dialogue);
  const lines = [all[0], ...["happy", "relaxed", "surprised", "sad", "neutral"].map((e) => all.slice(1).find((l) => l.expression === e && l.text.length > 14))].filter(Boolean);
  return { name, voice, lines, about: `${VOICES.find((v) => v.id === voice.voice_id).description}${voice.dialect === "kansai" ? "大阪のアクセントで話します。" : ""}` };
});
const shared = ["東京都の人口は約1400万人、GDPは世界何位？ ChatGPTとどっちが賢い？", "12/26の15:30に渋谷駅で集合ね！ 会費は¥3,500だよ😊"].map((text) => ({ text, expression: "neutral", intensity: 0.7 }));
const fill = {
  CSP: csp(false), CREDIT: [...new Set(cast.map((c) => c.voice.license))].join("、"), DATA: data({ cast, shared }),
  MODELS: data(Object.fromEntries(Object.entries(voiceModels()).map(([key, bytes]) => [key, bytes.toString("base64")]))),
  LINES: data(voiceLines(cast.map((c) => c.voice), textsOf(cast.map((c) => c.lines)))),
  WORKER: script(await bundle("../voice/worker.mjs")), APP: script(await bundle("../voice/demo/app.mjs")),
};
writeFileSync(process.argv[2] ?? "voice-demo.html", read("voice/demo/index.html").replace(/\{\{([A-Z]+)\}\}/g, (_, key) => fill[key]));
