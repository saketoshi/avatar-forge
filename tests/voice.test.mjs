import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { delivery, EMOTION_NAMES } from "../voice/delivery.mjs";
import { heardTo, sentenceEnds } from "../voice/heard.mjs";
import { createVoice, mouthAt } from "../voice/player.mjs";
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

test("each sentence that is said is found again in the text as it was written", () => {
  const text = "GDPは約1,400万人😊 そうなの？！ 「はい。」3.5kmです\n最後の行";
  const ends = sentenceEnds(text, engine.english), { parts } = engine.plan(text, buildVoice({ facets: [] }, { voice_id: "sora" }));
  assert.equal(ends.length, parts.length);
  assert.deepEqual(ends.map((end, i) => text.slice(ends[i - 1] ?? 0, end)), ["GDPは約1,400万人😊", " そうなの？！", " 「はい。」", "3.5kmです\n", "最後の行"]);
  assert.deepEqual(sentenceEnds("😊", engine.english), []);
});

test("the place inside a sentence follows its pauses, and never cuts a character in two", () => {
  const text = "まずは、少し休みましょう😊", part = { start: 0, end: text.length, stretches: [[0.2, 0.6], [1, 2]] };
  assert.equal(text.slice(0, heardTo(text, part, 0.1)), "");
  assert.equal(text.slice(0, heardTo(text, part, 0.8)), "まずは");
  assert.equal(text.slice(0, heardTo(text, part, 3)), text);
  let before = 0;
  for (let t = 0; t < 2.2; t += 0.01) {
    const end = heardTo(text, part, t);
    assert.ok(end >= before && !/[\uD800-\uDBFF]$/.test(text.slice(0, end)), `${t}: ${end}`);
    before = end;
  }
});

/** A page's audio with a clock that the test moves; the worker answers with two sentences of 2 s. */
function stage(t, { latency = 0, fails = false } = {}) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const stopped = { count: 0 };
  const node = () => ({ connect: (next) => next, start() {}, stop() { stopped.count += 1; }, gain: { setTargetAtTime() {} } });
  const context = {
    currentTime: 0, outputLatency: latency, destination: {}, resume: async () => {}, close() {}, createAnalyser: node, createGain: node, createBufferSource: node,
    createBuffer: (_, length, rate) => ({ duration: length / rate, copyToChannel() {} }),
  };
  const kept = { AudioContext: globalThis.AudioContext, requestAnimationFrame: globalThis.requestAnimationFrame };
  Object.assign(globalThis, { AudioContext: function () { return context; }, requestAnimationFrame: () => 1 });
  t.after(() => Object.assign(globalThis, kept));
  const createWorker = () => {
    const worker = { terminate() {}, postMessage({ id, type, text }) {
      const answer = (data) => queueMicrotask(() => worker.onmessage({ data: { id, ...data } }));
      if (type === "load") return answer({ voices: ["sora"] });
      if (type !== "speak") return;
      const half = text.indexOf("。") + 1, said = { audio: new Float32Array(200), sampleRate: 100, mouth: [], pause: 0.2, stretches: [[0, 2]] };
      answer({ seconds: 4 });
      answer({ part: "a", start: 0, end: half, ...said });
      if (fails) return setTimeout(() => answer({ error: "no memory" }), 1000);
      answer({ part: "b", start: half, end: text.length, ...said });
      answer({ end: true });
    } };
    return worker;
  };
  const voice = createVoice({ voice_id: "sora" }, { models: {}, createWorker });
  const settle = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
  return { voice, settle, stopped, async pass(seconds) { context.currentTime += seconds; t.mock.timers.tick(seconds * 1000); await settle(); } };
}
const TEXT = "おはよう。いい天気ですね。";

test("stop tells how far each text was heard, and so do its end event and done", async (t) => {
  const { voice, settle, pass } = stage(t), ends = [], reports = [];
  voice.on("report", (told) => reports.push(JSON.parse(JSON.stringify(told))));
  voice.on("end", (told) => ends.push(told));
  assert.deepEqual(voice.stop(), []);
  const said = voice.speak(TEXT, { id: "a" });
  await settle();
  const waits = voice.speak("つぎ。です。", { queue: true, id: "b" });
  await pass(2.1);                                       // between the two sentences
  const told = voice.stop();
  assert.deepEqual(told.map(({ played_ms, ...rest }) => rest), [
    { id: "a", text: TEXT, heard: "おはよう。", played_chars: 5, total_chars: 13, precision: "exact", ended_by: "user_stop" },
    { id: "b", text: "つぎ。です。", heard: "", played_chars: 0, total_chars: 6, precision: "exact", ended_by: "user_stop" }]);
  assert.ok(Math.abs(told[0].played_ms - 2000) < 1);
  assert.deepEqual(ends, [told[0]]);
  assert.deepEqual(reports, told);
  assert.deepEqual(await (await said).done, told[0]);
  assert.equal(await waits, null);
});

test("a stop inside a sentence is an estimate, less what is still on its way to the speaker", async (t) => {
  for (const [latency, heard] of [[0, "おはよう。いい天気"], [0.6, "おはよう。いい"]]) await t.test(`${latency}`, async (t) => {
    const { voice, settle, pass } = stage(t, { latency });
    voice.speak(TEXT);
    await settle();
    await pass(3.6);
    const [told] = voice.stop();
    assert.equal(told.heard, heard);
    assert.equal(told.precision, "estimated");
  });
});

test("a text that is said to the end was heard whole", async (t) => {
  const { voice, settle, pass } = stage(t);
  const said = voice.speak(TEXT);
  await settle();
  await pass(1);
  const { done } = await said;
  await pass(4);
  assert.deepEqual(await done, { id: null, text: TEXT, heard: TEXT, played_chars: 13, total_chars: 13, precision: "exact", ended_by: "finished", played_ms: 4200 });
});

test("a text that another one replaced before it was heard is reported too", async (t) => {
  const { voice, settle } = stage(t), reports = [];
  voice.on("report", ({ id, heard, ended_by }) => reports.push({ id, heard, ended_by }));
  const first = voice.speak(TEXT, { id: 1 });
  voice.speak(TEXT, { id: 2 });
  await settle();
  assert.equal(await first, null);
  assert.deepEqual(reports, [{ id: 1, heard: "", ended_by: "interrupted" }]);
});

test("a number is heard whole or not at all", () => {
  const text = "約1,400万人です";
  const cuts = new Set(Array.from({ length: 100 }, (_, i) => text.slice(0, heardTo(text, { start: 0, end: text.length, stretches: [[0, 1]] }, i / 100))));
  assert.deepEqual([...cuts], ["", "約", "約1,400", "約1,400万", "約1,400万人", "約1,400万人で"]);
});

test("an error part of the way silences the voice where the report says it ended", async (t) => {
  const { voice, settle, stopped, pass } = stage(t, { fails: true }), reports = [], errors = [];
  voice.on("report", (told) => reports.push(told));
  voice.on("error", (error) => errors.push(error.message));
  const said = voice.speak("絵文字😊の次。です。").catch(() => null);
  await settle();
  await pass(0.5);
  await said;
  await pass(1.3);
  assert.deepEqual(errors, ["no memory"]);
  assert.equal(stopped.count, 1);
  assert.equal(reports.length, 1);
  const [{ heard, played_chars, total_chars, precision, ended_by }] = reports;
  assert.deepEqual({ heard, played_chars, total_chars, precision, ended_by }, { heard: "絵文字😊の", played_chars: 5, total_chars: 10, precision: "estimated", ended_by: "error" });
});
