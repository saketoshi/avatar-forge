#!/usr/bin/env node
// One page to listen to the voices, which opens from disk: node voice/tools/build-demo.mjs out.html
import { readFileSync, writeFileSync } from "node:fs";
import { bundle, csp, data, script, voiceModels } from "../../src/demo.mjs";
import { buildVoice } from "../profile.mjs";
import { VOICES } from "../voices.mjs";

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const line = (text, expression = "neutral", intensity = 0.8) => ({ text, expression, intensity });
// A voice said by the personality it was made for; the others in their plain manner.
const CAST = [
  ["haru", "明るい店員", "kansai-clerk", [line("いらっしゃいませ! 今日は何をお探しですか?", "happy"), line("それ、とってもお似合いですよ!", "happy"), line("えっ、もう売り切れたんですか?", "surprised")]],
  ["mofu", "かわいい人形", null, [line("こんにちは! きょうは、いっしょに何して遊ぶ?", "happy"), line("わあ、すごい! もう一回見せて!", "surprised"), line("ちょっとさみしいけど、また明日ね。", "sad")]],
  ["sora", "自然な大人", null, [line("こんにちは。今日はどうされましたか?", "relaxed"), line("それは大変でしたね。順番に、一緒に考えていきましょう。", "worried"), line("よかったです。うまくいきましたね。", "happy")]],
  ["nagomi", "気づかう友だち", "worrying-helper", [line("来てくれたんだ、よかった。今日はどうだった?", "happy"), line("無理しないでね。話したくなったら、いつでも聞くよ。", "worried"), line("そっか……それは、つらかったね。", "sad")]],
  ["shizu", "静かな研究者", "quiet-researcher", [line("こんにちは。用件を聞かせてください。"), line("仮説は支持されました。少し、うれしいです。", "happy"), line("その条件では、同じ結果にはなりません。", "angry")]],
  ["yamato", "町の自転車屋", "bike-shop", [line("おう、いらっしゃい。どこか調子が悪いのか?"), line("これなら直る。心配するな。", "relaxed"), line("よし、走るようになったぞ!", "happy")]],
];
const cast = CAST.filter(([id]) => VOICES.some((v) => v.id === id)).map(([id, name, folder, lines]) => ({
  name, lines, about: VOICES.find((v) => v.id === id).description,
  voice: buildVoice(folder ? JSON.parse(read(`examples/${folder}/personality.json`)) : { facets: [] }, { voice_id: id }),
}));
const shared = [line("おはようございます。昨日はよく眠れましたか?"), line("東京都の人口は約1400万人、GDPは世界何位？ ChatGPTとどっちが賢い？"), line("12/26の15:30に渋谷駅で集合ね！ 会費は¥3,500だよ😊")];
const fill = {
  CSP: csp(false), CREDIT: [...new Set(cast.map((c) => c.voice.license))].join("、"), DATA: data({ cast, shared }),
  MODELS: data(Object.fromEntries(Object.entries(voiceModels(cast.map((c) => c.voice))).map(([key, bytes]) => [key, bytes.toString("base64")]))),
  WORKER: script(await bundle("../voice/worker.mjs")), APP: script(await bundle("../voice/demo/app.mjs")),
};
writeFileSync(process.argv[2] ?? "voice-demo.html", read("voice/demo/index.html").replace(/\{\{([A-Z]+)\}\}/g, (_, key) => fill[key]));
