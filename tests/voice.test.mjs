import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { delivery, EMOTION_NAMES } from "../voice/delivery.mjs";
import { mouthAt } from "../voice/player.mjs";
import { buildVoice } from "../voice/profile.mjs";
import { sentences, speakable } from "../voice/text.mjs";
import { nodeEngine, whole } from "../voice/tools/node-engine.mjs";

const engine = await nodeEngine();
const profile = (name) => JSON.parse(readFileSync(new URL(`../examples/${name}/personality.json`, import.meta.url), "utf8"));
const read = (text, dialect = "standard") => {
  const reader = engine.readers.kansai;
  reader.dialect = dialect;
  return sentences(speakable(text, engine.english)).map((s) => reader.read(s).map((p) => p.kana).join("")).join("。");
};

test("numbers, dates, units and English are read as a person would", () => {
  for (const [text, kana] of [
    ["東京都の人口は約1400万人、GDPは世界何位？", "トーキョートノジンコーワヤクセンヨンヒャクマンニンジーディーピーワセカイナンイ"],
    ["15:30に1,500円", "ジューゴジサンジップンニセンゴヒャクエン"],
    ["JavaScriptとWi-Fi", "ジャバスクリプトトワイファイ"],
    ["気温は-3℃", "キオンワマイナスサンド"],
    ["ChatGPTやClaudeのAI", "チャットジーピーティーヤクロードノエーアイ"],
    ["やったー🎉(笑)", "ヤッター"],
    ["危ないときは119か110へ。#8008か189へ。", "アブナイトキワヒャクジューキューバンカヒャクトーバンエ。シャープハチゼロゼロハチカイチハチキューバンエ"],
    ["0120-279-338です", "ゼロイチニーゼロニーナナキューサンサンハチデス"],
  ]) assert.equal(read(text).replace(/ジュッ/g, "ジッ").replace(/ヲ/g, "オ"), kana, text);
});

test("both readers read the same", () => {
  const phones = (reader, text) => { const l = reader.read_layer1(text.normalize("NFKC")); return (typeof l === "string" ? JSON.parse(l) : l).symbols.filter((s) => /^[a-zN]+$/.test(s)).join(""); };
  engine.readers.kansai.dialect = "standard";
  for (const text of ["東京都の人口は約1400万人、GDPは世界何位？", "12/26の15:30に集合！ 会費は¥3,500です。", "危ないときは119か110へ。#8008か189へ。", "お問い合わせは0120-279-338まで。", "辛いカレーと、約1/3の水。"])
    for (const s of sentences(speakable(text, engine.english))) assert.equal(phones(engine.readers.standard, s), phones(engine.readers.kansai, s), s);
});

test("words that a reader easily gets wrong are read right", () => {
  const words = "大人気の:だいにんきの 大人気ない:おとなげない 大人が:おとなが 生憎の:あいにくの 生ビール:なまびいる 一日中:いちにちじゅう 明日:あした 一ぴきだけ:いっぴきだけ 二割引き:にわりびき 玩具です:おもちゃです 紅葉です:こうようです 紅葉狩りに:もみじがりに 青紅葉です:あおもみじです 店員です:てんいんです 辛い時:つらいとき 辛いカレー:からいかれえ お祖父さん:おじいさん GDPは:ジーディーピーは ChatGPTと:チャットジーピーティーと AIの:エーアイの URLは:ユーアールエルは iPhoneを:アイフォーンを Wi-Fiを:ワイファイを";
  const said = (text) => { const l = engine.readers.standard.read_layer1(speakable(text, engine.english).normalize("NFKC")); return (typeof l === "string" ? JSON.parse(l) : l).symbols.filter((s) => /^[a-zN]+$/.test(s)).join("").replace(/ou/g, "oo").replace(/ei/g, "ee"); };
  for (const [word, kana] of words.split(" ").map((w) => w.split(":"))) assert.equal(said(`${word}。`), said(`${kana}。`), word);
});

test("what is written for the eye is not read aloud", () => {
  assert.equal(speakable("**大事**なのは[これ](https://example.com/a)です♪"), "大事なのはこれです。");
  assert.deepEqual(sentences(speakable("え…!? そうなの！\n本当？")), ["え!", "そうなの!", "本当?"].map((s, i) => (i ? s : "え?")));
});

test("Kansai speech has its own accent", () => {
  const pattern = (text, dialect) => { engine.readers.kansai.dialect = dialect; return engine.readers.kansai.read(text)[0].pattern; };
  assert.notEqual(pattern("ありがとう。", "standard"), pattern("ありがとう。", "kansai"));
  assert.match(pattern("おおきに。", "kansai"), /^[HL]+!?$/);
});

test("the personality moves the delivery, and says which facets did", () => {
  const [lively, quiet] = [buildVoice(profile("bright-clerk")), buildVoice(profile("quiet-researcher"))];
  assert.equal(lively.dialect, "standard");
  assert.equal(quiet.dialect, "standard");
  assert.ok(lively.speed > quiet.speed && lively.delivery.range > quiet.delivery.range && lively.delivery.pause < quiet.delivery.pause);
  assert.notEqual(lively.voice_id, quiet.voice_id);
  assert.ok(lively.basis_facet_ids.includes("E4"));
  assert.equal(buildVoice(profile("bright-clerk"), { dialect: "kansai" }).dialect, "kansai");
  const unknown = buildVoice({ facets: [] }, { voice_id: "haru" });
  assert.deepEqual([unknown.speed, unknown.delivery.range, unknown.basis_facet_ids], [1, 1, []]);
});

test("every emotion is spoken, and sounds different from the others", () => {
  const voice = buildVoice(profile("worrying-helper"), { voice_id: "haru" });
  const lengths = EMOTION_NAMES.map((emotion) => whole(engine, "今日はここまでにしておきますね。", voice, { emotion, intensity: 1 }).audio.length);
  assert.ok(lengths[EMOTION_NAMES.indexOf("sad")] > lengths[0] && lengths[EMOTION_NAMES.indexOf("angry")] < lengths[0]);
  assert.deepEqual(delivery(voice, "happy", 0), delivery(voice, "neutral"));
});

test("a hesitation is no longer than a second, even for one who worries", () => {
  const voice = { ...buildVoice({ facets: [{ id: "N1", tendency: "high" }, { id: "C6", tendency: "high" }] }, { voice_id: "nagomi", speed: 0.92 }) };
  const { parts, how } = engine.plan("ええと……ごめんね、それはできないの。", voice, { emotion: "worried", intensity: 1 });
  const { audio, sampleRate } = engine.sentence(parts[0], voice, how);
  let silent = 0, longest = 0;
  for (const v of audio) { silent = Math.abs(v) < 0.004 ? silent + 1 : 0; longest = Math.max(longest, silent); }
  assert.ok(longest / sampleRate > 0.5 && longest / sampleRate < 1.15, `${longest / sampleRate} s`);
});

test("the mouth follows the words and closes at the end and for m, b and p", () => {
  const { parts, how } = engine.plan("ママ。", { voice_id: "haru" });
  const { mouth, audio, sampleRate } = engine.sentence(parts[0], { voice_id: "haru" }, how);
  const opening = Array.from({ length: 200 }, (_, i) => mouthAt(mouth, (i / 200) * audio.length / sampleRate).aa);
  const turns = opening.filter((v, i) => i && v > 0.5 !== opening[i - 1] > 0.5).length;
  assert.equal(turns, 4);
  assert.equal(opening[0], 0);
  assert.ok(opening.at(-1) < 0.1);
});
