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
  ["haru", "明るい店員", "bright-clerk", [line("いらっしゃいませ! 今日は何をお探しですか?", "happy"), line("それ、とってもお似合いですよ!", "happy"), line("えっ、もう売り切れたんですか?", "surprised")]],
  ["mofu", "かわいい人形", null, [line("こんにちは! きょうは、いっしょに何して遊ぶ?", "happy"), line("わあ、すごい! もう一回見せて!", "surprised"), line("ちょっとさみしいけど、また明日ね。", "sad")]],
  ["sora", "自然な大人", null, [line("こんにちは。今日はどうされましたか?", "relaxed"), line("それは大変でしたね。順番に、一緒に考えていきましょう。", "worried"), line("よかったです。うまくいきましたね。", "happy")]],
  ["nagomi", "気づかう友だち", "worrying-helper", [line("来てくれたんだ、よかった。今日はどうだった?", "happy"), line("無理しないでね。話したくなったら、いつでも聞くよ。", "worried"), line("そっか……それは、つらかったね。", "sad")]],
  ["shizu", "静かな研究者", "quiet-researcher", [line("こんにちは。用件を聞かせてください。"), line("仮説は支持されました。少し、うれしいです。", "happy"), line("その条件では、同じ結果にはなりません。", "angry")]],
  ["yamato", "町の自転車屋", "bike-shop", [line("おう、いらっしゃい。どこか調子が悪いのか?"), line("これなら直る。心配するな。", "relaxed"), line("よし、走るようになったぞ!", "happy")]],
  ["kota", "男の子", null, [line("ねえねえ、見て! カブトムシ、つかまえたよ!", "relaxed"), line("わあ、すごい! うれしいなあ。", "happy"), line("それは、つらかったですね。", "sad")]],
  ["nene", "女の子", null, [line("はい、学級委員です。何かお困りですか?", "relaxed"), line("わあ、すごい! うれしいなあ。", "happy"), line("それは、つらかったですね。", "sad")]],
  ["ren", "中学生の少年", null, [line("……うん。まあ、負けたくないだけ。", "relaxed"), line("わあ、すごい! うれしいなあ。", "happy"), line("それは、つらかったですね。", "sad")]],
  ["sou", "のんびりした若者", null, [line("あー、大丈夫っすよ。ゆっくりいきましょう。", "relaxed"), line("わあ、すごい! うれしいなあ。", "happy"), line("それは、つらかったですね。", "sad")]],
  ["takeru", "熱血な若者", null, [line("お疲れさまです! 今日も全力でいきましょう!", "relaxed"), line("わあ、すごい! うれしいなあ。", "happy"), line("それは、つらかったですね。", "sad")]],
  ["yuu", "やさしい先生", null, [line("そうかあ。よくがんばったねえ。", "relaxed"), line("わあ、すごい! うれしいなあ。", "happy"), line("それは、つらかったですね。", "sad")]],
  ["tatsu", "無愛想な店主", null, [line("おう、座れ。冷めないうちに食えよ。", "relaxed"), line("わあ、すごい! うれしいなあ。", "happy"), line("それは、つらかったですね。", "sad")]],
  ["kazuo", "腰の低い課長", null, [line("恐れ入ります。少々お時間をいただけますでしょうか。", "relaxed"), line("わあ、すごい! うれしいなあ。", "happy"), line("それは、つらかったですね。", "sad")]],
  ["genzo", "無口な棟梁", null, [line("……悪くない。その調子だ。", "relaxed"), line("わあ、すごい! うれしいなあ。", "happy"), line("それは、つらかったですね。", "sad")]],
  ["kaiji", "陽気なおじいさん", null, [line("よく来たな! 昔、こんなに大きな魚を釣ったんだぞ!", "relaxed"), line("わあ、すごい! うれしいなあ。", "happy"), line("それは、つらかったですね。", "sad")]],
  ["souji", "物知りなおじいさん", null, [line("今夜は星がよく見えるよ。どれが北極星か、わかるかね?", "relaxed"), line("わあ、すごい! うれしいなあ。", "happy"), line("それは、つらかったですね。", "sad")]],
  ["yoshi", "威勢のいいおかみさん", null, [line("はい、いらっしゃい! 今日は大根が安いよ!", "relaxed"), line("わあ、すごい! うれしいなあ。", "happy"), line("それは、つらかったですね。", "sad")]],
  ["rin", "きっぱりした職人", null, [line("焼きたてです。今が一番おいしいです。", "relaxed"), line("わあ、すごい! うれしいなあ。", "happy"), line("それは、つらかったですね。", "sad")]],
  ["toki", "気さくな運転手", null, [line("はい、どうも。どこまで行きましょうか?", "relaxed"), line("わあ、すごい! うれしいなあ。", "happy"), line("それは、つらかったですね。", "sad")]],
  ["aya", "上品なマスター", null, [line("いらっしゃいませ。どうぞ、お好きなお席へ。", "relaxed"), line("わあ、すごい! うれしいなあ。", "happy"), line("それは、つらかったですね。", "sad")]],
  ["kiku", "駄菓子屋のおばあちゃん", null, [line("なんだい、また来たのかい。ほら、これ持っていきな。", "relaxed"), line("わあ、すごい! うれしいなあ。", "happy"), line("それは、つらかったですね。", "sad")]],
  ["robo", "案内ロボット", null, [line("こんにちは。ご案内します。右に曲がってください。", "relaxed"), line("わあ、すごい! うれしいなあ。", "happy"), line("それは、つらかったですね。", "sad")]],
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
