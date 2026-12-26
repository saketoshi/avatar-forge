import { createVoice } from "../../web/voice.mjs";

const $ = (id) => document.getElementById(id);
const { cast, shared } = JSON.parse($("data").textContent);
const FEELINGS = { neutral: "ふつう", happy: "うれしい", sad: "かなしい", angry: "怒り", surprised: "おどろき", relaxed: "おだやか", worried: "心配" };
const WAYS = {
  recorded: ["前もって録音", "決まったせりふは、同じ声の重いエンジンで先に作った音声を流します。好きな文はその場で作ります。"],
  live: ["その場で作る", "どの文も、この端末の中で今作ります。AIとの自由な会話はこちらの声になります。"],
};
const recorded = Object.values(JSON.parse($("voice-lines").textContent || "{}")).some((lines) => Object.keys(lines).length);
let who = cast[0], feeling = "neutral", way = recorded ? "recorded" : "live";
const voice = createVoice(who.voice);

const buttons = (box, items, press) => $(box).replaceChildren(...items.map(([label, value, on]) => {
  const b = document.createElement("button");
  Object.assign(b, { type: "button", textContent: label, onclick: () => press(value) });
  if (on !== undefined) b.setAttribute("aria-pressed", on);
  return b;
}));

function show() {
  buttons("cast", cast.map((c) => [c.name, c, c === who]), (c) => { who = c; voice.as(c.voice); $("text").value = c.lines[0].text; show(); });
  $("about").textContent = who.about;
  buttons("feelings", Object.entries(FEELINGS).map(([key, label]) => [label, key, key === feeling]), (key) => { feeling = key; show(); });
  $("ways").hidden = !recorded;
  buttons("way", Object.entries(WAYS).map(([key, [label]]) => [label, key, key === way]), (key) => { way = key; show(); });
  $("way-about").textContent = WAYS[way][1];
  buttons("samples", [...who.lines, ...shared].map((line) => [line.text, line]), (line) => {
    $("text").value = line.text;
    $("intensity").value = line.intensity;
    feeling = line.expression;
    show();
    say();
  });
}

function mouth({ aa, ih, ou, ee, oh }) {
  const wide = 11 + ih * 7 + ee * 6 + aa * 3 - ou * 6 - oh * 3, high = 1 + aa * 13 + oh * 10 + ee * 6 + ih * 3 + ou * 4;
  $("mouth").setAttribute("d", `M${50 - wide} 68Q50 ${68 - high * 0.5} ${50 + wide} 68Q50 ${68 + high * 1.5} ${50 - wide} 68Z`);
}

async function say() {
  const from = performance.now();
  $("status").textContent = "準備しています";
  try {
    const sound = await voice.speak($("text").value, { expression: feeling, intensity: Number($("intensity").value), live: way === "live" });
    if (!sound) return;
    $("status").textContent = `押してから${((performance.now() - from) / 1000).toFixed(2)}秒で話し始めました。`;
  } catch (error) { $("status").textContent = `声を出せませんでした: ${error.message}`; }
}

voice.on("viseme", mouth);
mouth({ aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 });
$("say").onclick = say;
$("stop").onclick = () => voice.stop();
$("text").value = who.lines[0].text;
show();
globalThis.voice = voice;
