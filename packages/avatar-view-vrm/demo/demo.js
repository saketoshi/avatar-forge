import { createVrmAvatarView } from "../src/index.js";
import { MODELS, CHARACTERS, MOTIONS } from "virtual:models";

const $ = (s) => document.querySelector(s);
const params = new URLSearchParams(location.search);
const manual = params.has("manual");
let view, current;

async function show(id) {
  const character = CHARACTERS[id] ?? CHARACTERS[Object.keys(CHARACTERS)[0]];
  current = character;
  $("#afv3-status").textContent = "読み込み中…";
  view?.dispose();
  const started = performance.now();
  try {
    view = await createVrmAvatarView($("#afv3-stage"), {
      appearance: character.appearance, name: character.name, vrmData: MODELS[params.get("model") ?? character.model],
      framing: params.get("framing") ?? "bust", manualClock: manual, tint: params.get("tint") !== "0",
      motion: character.motion, animations: params.get("motions") === "0" ? undefined : MOTIONS,
    });
  } catch (error) {
    $("#afv3-status").textContent = `3D表示を開始できませんでした: ${error.message}`;
    throw error;
  }
  const license = view.license;
  $("#afv3-status").textContent = `${character.name}（${Math.round(performance.now() - started)} msで表示）`;
  $("#afv3-credit").textContent = `モデル: ${license.title} / ライセンス: ${license.license} / 色替え: ${view.tinted.length}素材 / 待機と会話の動き: Quaternius（CC0）`;
  window.avatarView = view;
  window.avatarReady = true;
}

// ?compare: the three characters side by side, saying the same line, to see how personality changes the movement
if (params.has("compare")) {
  document.body.classList.add("afv3-compare");
  const row = document.createElement("div");
  row.className = "afv3-row3";
  $("#afv3-stage").replaceWith(row);
  const views = [];
  window.avatarViews = views;
  const made = Object.values(CHARACTERS).map(async (character) => {
    const cell = document.createElement("figure");
    const stage = document.createElement("div");
    stage.className = "afv3-stage3";
    const m = character.motion;
    cell.append(stage, Object.assign(document.createElement("figcaption"), { textContent: `${character.name}　動きの大きさ ${m.energy} / 速さ ${m.tempo} / 手ぶり ${m.talk} / 視線を落とす ${m.gazeDown}` }));
    row.append(cell);
    views.push(await createVrmAvatarView(stage, { appearance: character.appearance, name: character.name, vrmData: MODELS[character.model], manualClock: manual, motion: character.motion, animations: MOTIONS }));
  });
  const all = (act) => () => views.forEach(act);
  for (const button of document.querySelectorAll("[data-expression]")) button.onclick = all((v) => v.setExpression(button.dataset.expression, 1));
  for (const button of document.querySelectorAll("[data-gesture]")) button.onclick = all((v) => v.playGesture(button.dataset.gesture));
  for (const button of document.querySelectorAll("[data-state]")) button.onclick = all((v) => v.setState(button.dataset.state));
  $("#afv3-character").parentElement.hidden = true;
  window.speakAll = (text = $("#afv3-text").value || "こんにちは。今日はいい天気ですね、どこかへ出かけましたか?") => {
    const durationMs = Math.max(600, text.length * 110);
    views.forEach((v) => { v.setState("speaking"); v.speak({ text, durationMs }); });
    setTimeout(all((v) => v.setState("idle")), durationMs);
    return durationMs;
  };
  $("#afv3-speak").onclick = () => window.speakAll();
  await Promise.all(made);
  $("#afv3-status").textContent = "3体が同じ台詞を同時に話します。「話す」を押してください。";
  window.avatarReady = true;
  await new Promise(() => {});
}

const select = $("#afv3-character");
for (const [id, c] of Object.entries(CHARACTERS)) select.add(new Option(c.name, id));
select.value = params.get("character") ?? Object.keys(CHARACTERS)[0];
select.onchange = () => show(select.value);
for (const button of document.querySelectorAll("[data-expression]")) button.onclick = () => view.setExpression(button.dataset.expression, 1);
for (const button of document.querySelectorAll("[data-gesture]")) button.onclick = () => view.playGesture(button.dataset.gesture);
for (const button of document.querySelectorAll("[data-state]")) button.onclick = () => view.setState(button.dataset.state);
$("#afv3-speak").onclick = () => {
  const text = $("#afv3-text").value || current.line;
  view.setState("speaking");
  view.speak({ text });
  setTimeout(() => view.setState("idle"), Math.max(600, text.length * 110));
};
let fpsFrames = 0, fpsAt = performance.now();
(function meter(now) {
  requestAnimationFrame(meter);
  if (!view) return;
  const snap = view.debug.snapshot();
  if (now - fpsAt > 1000) { $("#afv3-fps").textContent = `${Math.round(((snap.frames - fpsFrames) * 1000) / (now - fpsAt))} fps / ${Math.round(snap.triangles / 1000)}k 三角形`; fpsFrames = snap.frames; fpsAt = now; }
})(performance.now());
show(select.value);
