import { createAgent } from "../src/agent.mjs";
import { BASIS, TENDENCY } from "../src/facets.mjs";
import { createAvatarView } from "./view-svg.mjs";
import { createVoice } from "./voice.mjs";

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...children) => { const n = Object.assign(document.createElement(tag), props); n.append(...children); return n; };
const pkg = JSON.parse($("data").textContent);
const { persona, appearance, dialogue, voice: voiceSpec } = pkg;
const name = persona.character_name ?? "名前未定";
const SPARE = { greeting: 1, crisis: 1, ai: 1 };

const { scene } = appearance.style;
document.body.dataset.scene = scene.kind;
document.body.style.setProperty("--scene", scene.color);
document.body.style.setProperty("--accent", scene.accent);
$("plate").textContent = name;

const agent = createAgent(pkg);
let view;
const voice = voiceSpec.provider === "chibi-tts" && $("voice-worker").textContent ? createVoice(voiceSpec) : null;
let voiceOn = false;
let turn = 0;

function notice(text) { $("notice").textContent = text; $("notice").hidden = !text; }

function bubble(who, text, traits = []) {
  const item = el("div", { className: `line ${who}` }, el("p", { textContent: text }));
  if (traits.length) {
    item.append(el("small", { textContent: traits.map((t) => `${t.label}: ${TENDENCY[t.tendency]}${t.basis === "ai_assumed" ? "(仮)" : ""}`).join(" / ") }));
  }
  $("log").append(item);
  $("log").scrollTop = $("log").scrollHeight;
}

async function act(reply, mine) {
  view.stopSpeaking();
  voice?.stop();
  let sound = null;
  if (voiceOn) {
    view.setState("thinking");
    try { sound = await voice.speak(reply.utterance, reply); } catch { voiceOn = false; labelVoice(); notice("声を作れなかったので、文字だけで続けます。"); }
    if (mine !== turn) return;
  }
  bubble("them", reply.utterance, reply.traits);
  view.setState("speaking");
  view.setExpression(reply.expression, reply.intensity);
  view.playGesture(reply.gesture);
  const durationMs = sound?.durationMs ?? Math.min(6000, 400 + reply.utterance.length * 95);
  view.speak({ text: reply.utterance, analyser: sound?.analyser, durationMs });
  setTimeout(() => {
    if (mine !== turn) return;
    view.stopSpeaking(); view.setState("idle");
    setTimeout(() => { if (mine === turn) view.setExpression("relaxed", 0.5); }, 2500);
  }, durationMs);
}

function say(text) {
  if (!text.trim()) return;
  bubble("you", text);
  const mine = ++turn;
  view.setState("thinking");
  let reply;
  try { reply = agent.respond(text); } catch (error) { notice(`${error.message}。「最初から」で続けられます。`); return; }
  setTimeout(() => mine === turn && act(reply, mine), 350);
}

function chips() {
  const topics = dialogue.topics.filter((t) => !SPARE[t.id]);
  const start = Math.floor(Math.random() * topics.length);
  $("chips").replaceChildren(...Array.from({ length: Math.min(4, topics.length) }, (_, i) => topics[(start + i * 7) % topics.length])
    .filter((t, i, all) => all.indexOf(t) === i)
    .map((t) => el("button", { type: "button", textContent: t.keywords[0], onclick: () => { say(t.keywords[0]); chips(); } })));
}

function labelVoice() { $("voice").textContent = voiceOn ? "声を止める" : "声を出す"; $("voice").setAttribute("aria-pressed", voiceOn); }
if (voice) {
  $("voice").hidden = false;
  labelVoice();
  $("voice").onclick = async () => {
    if (voiceOn) { voiceOn = false; voice.stop(); return labelVoice(); }
    $("voice").disabled = true;
    notice("声のデータを読み込んでいます(初回は約10MB)。会話の内容は送信しません。");
    try { await voice.prepare(); voiceOn = true; notice(""); } catch (error) {
      console.warn("voice:", error);
      notice("声のデータを読み込めませんでした。文字だけで続けられます。");
    }
    $("voice").disabled = false;
    labelVoice();
  };
}

function sheet() {
  const rows = persona.personality.facets.map((f) => el("tr", { className: f.basis },
    el("th", { scope: "row", textContent: f.label }), el("td", { textContent: TENDENCY[f.tendency] }), el("td", { textContent: BASIS[f.basis] })));
  const pending = persona.consent.pending_items;
  const copy = el("button", { type: "button", textContent: "ほかのAI用の設定文をコピー" });
  copy.onclick = async () => {
    try { await navigator.clipboard.writeText(pkg.systemPrompt); copy.textContent = "コピーしました"; } catch { copy.replaceWith(el("textarea", { value: pkg.systemPrompt, readOnly: true, rows: 8 })); }
  };
  const close = el("button", { type: "button", textContent: "閉じる" });
  close.onclick = () => $("sheet").close();
  $("sheet-body").replaceChildren(
    el("h2", { id: "sheet-title", tabIndex: -1, autofocus: true, textContent: `${name}の設定` }), el("p", { textContent: persona.summary }),
    ...(pending.length ? [el("h3", { textContent: "まだ確認していただいていない項目" }), el("ul", {}, ...pending.map((p) => el("li", { textContent: p })))] : []),
    el("h3", { textContent: "性格" }), el("table", {}, el("tbody", {}, ...rows)), el("div", { className: "actions" }, copy, close));
  $("sheet").showModal();
}

$("open-sheet").onclick = sheet;
$("form").onsubmit = (e) => { e.preventDefault(); say($("input").value); $("input").value = ""; };
function start() { agent.reset(); $("log").replaceChildren(); notice(""); chips(); act(agent.greet(), ++turn); }
$("reset").onclick = start;
createAvatarView($("figure"), { appearance, name }).then((v) => { view = v; start(); });
