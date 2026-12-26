import { BASIS, TENDENCY } from "../src/facets.mjs";
import { createConversation } from "../src/conversation.mjs";
import { claudeModel, hostedModel, localModel } from "../src/models.mjs";
import { createAvatarView } from "../packages/avatar-view/src/index.js";
import { createVoice } from "./voice.mjs";

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...children) => { const n = Object.assign(document.createElement(tag), props); n.append(...children); return n; };
const cast = JSON.parse($("data").textContent);
const nameOf = (pkg) => pkg.persona.character_name ?? "名前未定";
const canSpeak = Boolean($("voice-worker").textContent);

let pkg, talk, view, voice, model = null;
let voiceOn = false, showTraits = false, turn = 0, abort = null;
let unshown = false; // a reply was made that the page has not shown yet
let viewMode = null; // until the visitor picks a look, each avatar opens with its own

// Every look other than the illustration is a second script kept as text in the page; it runs the first time it is asked for.
const LOOKS = {
  mascot: { label: "まるい絵", fits: () => true }, // what an avatar opens with unless its own pictures name a look
  "2d": { get label() { return pkg.illustration?.meta?.look ?? "アニメ調の絵"; }, fits: () => true },
  "3d": { label: "アニメ調の3D", script: "view-3d", kit: "avatarForge3d", fits: () => pkg.appearance.style.age !== "elder" }, // no base model looks old
  doll: { label: "立体の人形", script: "view-doll", kit: "avatarForgeDoll", fits: () => true },
};
const looks = () => Object.keys(LOOKS).filter((id) => (!LOOKS[id].script || $(LOOKS[id].script).textContent) && LOOKS[id].fits());

async function loadLook({ script, kit }) {
  if (!globalThis[kit]) {
    const url = URL.createObjectURL(new Blob([$(script).textContent], { type: "text/javascript" }));
    await new Promise((done, fail) => document.head.append(el("script", { src: url, onload: done, onerror: () => fail(new Error("表示の部品を読み込めませんでした")) })));
    URL.revokeObjectURL(url);
  }
  return globalThis[kit];
}

async function makeView() {
  const options = { appearance: pkg.appearance, name: nameOf(pkg), persona: pkg.persona };
  const own = pkg.illustration?.meta?.look ? "2d" : "mascot";
  let look = looks().includes(viewMode) ? viewMode : own;
  if (LOOKS[look].script) {
    try {
      const kit = await loadLook(LOOKS[look]);
      const made = await kit.createAvatarView($("figure"), { ...options, models: look === "3d" ? JSON.parse($("view-3d-models").textContent) : undefined });
      $("figure").dataset.view = look;
      return made;
    } catch (error) {
      console.warn(`${look}:`, error);
      notice(`${LOOKS[look].label}で表示できなかったので、絵に戻しました。`);
      viewMode = null;
      look = own;
    }
  }
  const draw = (id) => {
    $("figure").dataset.view = id;
    return createAvatarView($("figure"), { ...options, personality: pkg.persona.personality.domains, ...(id === "2d" ? { pack: pkg.illustration ?? undefined } : { look: "mascot" }) });
  };
  try { return await draw(look); } catch (error) {
    if (look === "mascot") throw error;
    console.warn(`${look}:`, error); // a photo3d picture needs WebGL
    $("figure").replaceChildren();
    notice(`${LOOKS[look].label}で表示できなかったので、${LOOKS.mascot.label}にしました。`);
    return draw("mascot");
  }
}

function labelView() {
  $("view-mode").hidden = looks().length < 2;
  $("view-mode").replaceChildren(...looks().map((id) => el("option", { value: id, textContent: LOOKS[id].label })));
  $("view-mode").value = $("figure").dataset.view;
  $("fictional").hidden = $("figure").dataset.view !== "2d" || pkg.illustration?.meta?.style !== "photoreal"; // could pass for a real person
}

function notice(text) { $("notice").textContent = text; $("notice").hidden = !text; }

function bubble(who, text, traits = []) {
  const item = el("div", { className: `line ${who}` }, el("p", { textContent: text }));
  if (traits.length) item.append(el("small", { textContent: traits.map((t) => `${t.label}: ${TENDENCY[t.tendency]}${t.basis === "ai_assumed" ? "(仮)" : ""}`).join(" / ") }));
  $("log").append(item);
  $("log").scrollTop = $("log").scrollHeight;
  return item;
}

function hush(why) { view?.stopSpeaking(); voice?.stop(why); }

async function act(reply, mine) {
  let sound = null;
  if (voiceOn) {
    try { sound = await voice.speak(reply.utterance, reply); } catch (error) {
      console.warn("voice:", error);
      voiceOn = false; labelVoice(); notice("声を作れなかったので、文字だけで続けます。");
    }
    if (mine !== turn) return;
  }
  unshown = false;
  bubble("them", reply.utterance, reply.traits);
  view.setState("speaking");
  view.setExpression(reply.expression, reply.intensity);
  if (reply.gesture !== "none") view.playGesture(reply.gesture);
  const durationMs = sound?.durationMs ?? Math.min(9000, 400 + reply.utterance.length * 95);
  view.speak({ text: reply.utterance, analyser: sound?.analyser, durationMs });
  const over = sound ? sound.done : new Promise((resolve) => setTimeout(resolve, durationMs));
  over.then(() => {
    if (mine !== turn) return;
    view.stopSpeaking(); view.setState("idle");
    // The face lingers after the last word, then settles to this character's resting face.
    setTimeout(() => { if (mine === turn) view.setExpression(restingFace(), 0.5); }, 2500);
  });
}

const restingFace = () => {
  const cheer = pkg.persona.personality.facets.find((f) => f.id === "E6").tendency;
  return cheer.endsWith("low") ? "neutral" : "relaxed";
};

async function say(text) {
  if (!text.trim()) return;
  abort?.abort();
  abort = new AbortController();
  const mine = ++turn;
  hush("interrupted");
  if (unshown) talk.unsaid();
  unshown = false;
  bubble("you", text);
  view.setState("thinking");
  const waiting = el("div", { className: "line them wait" }, el("p", { textContent: "……" }));
  const timer = setTimeout(() => { $("log").append(waiting); $("log").scrollTop = $("log").scrollHeight; }, 500);
  try {
    const [reply] = await Promise.all([talk.respond(text, { signal: abort.signal }).then((r) => { unshown = true; return r; }), new Promise((r) => setTimeout(r, 300))]);
    if (mine !== turn) return;
    if (reply.problem) notice(`${reply.problem}。用意したセリフで続けます。`); else if (talk.modelName) notice("");
    waiting.remove();
    $("help").hidden = !talk.concerned;
    await act(reply, mine);
  } catch (error) {
    if (mine === turn) { view.setState("idle"); notice(`${error.message}。「最初から」で続けられます。`); }
  } finally { clearTimeout(timer); waiting.remove(); }
}

const OPENERS = [
  ["holiday", "休みの日は何してる?"], ["food", "好きな食べ物は?"], ["travel", "旅行は好き?"], ["mistake", "今日、失敗しちゃって"],
  ["tired", "今日は疲れた"], ["music", "どんな音楽が好き?"], ["worry", "明日のことが不安で"], ["sleep", "最近、眠れなくて"],
  ["pets", "犬と猫、どっち派?"], ["pet", "犬と猫、どっち派?"], ["recommend", "何かおすすめある?"], ["angry", "ちょっとむかつくことがあった"],
];
function labelScript() { $("scripted").hidden = Boolean(model); }

function chips() {
  const known = new Set(pkg.dialogue.topics.map((t) => t.id));
  const picked = OPENERS.filter(([id]) => known.has(id)).map(([, text]) => [Math.random(), text]).sort().slice(0, 4);
  $("chips").replaceChildren(...picked.map(([, text]) => el("button", { type: "button", textContent: text, onclick: () => { say(text); chips(); } })));
}

function labelVoice() {
  const available = canSpeak && pkg.voice.provider === "chibi-tts";
  $("voice").hidden = !available;
  $("voice").textContent = voiceOn ? "声を切る" : "声を出す";
  $("voice").setAttribute("aria-pressed", voiceOn);
}

$("voice").onclick = async () => {
  if (voiceOn) { voiceOn = false; voice.stop(); return labelVoice(); }
  $("voice").disabled = true;
  const show = (p) => notice(`声を準備しています${p === undefined ? "" : ` ${Math.round(p * 100)}%`}。声はこの端末の中で作ります。`);
  show();
  try { await voice.prepare(show); voiceOn = true; notice(""); } catch (error) {
    console.warn("voice:", error);
    notice("声のデータを読み込めませんでした。文字だけで続けられます。");
  }
  $("voice").disabled = false;
  labelVoice();
};

function modelSettings() {
  const box = el("div", { className: "models" });
  const status = el("p", { className: "hint" });
  const describe = () => { status.textContent = model ? `いまは${model.name}が返事を考えています。` : "いまは用意したセリフから選んで返しています。鍵も通信も要りません。"; };
  const use = (next) => { model = next; talk.setModel(model); describe(); labelScript(); };
  const attempt = (make) => { try { use(make()); $("sheet").close(); notice(`${model.name}につなぎました。`); } catch (error) { status.textContent = error.message; } };
  const key = el("input", { type: "password", id: "claude-key", autocomplete: "off", placeholder: "sk-ant-..." });
  const url = el("input", { id: "local-url", value: "http://localhost:11434", inputMode: "url" });
  const local = el("input", { id: "local-model", placeholder: "空欄なら最初のモデル" });
  const label = (text, input) => el("label", { htmlFor: input.id }, text, input);
  if (!pkg.hosted) {
    box.append(
      el("details", {}, el("summary", { textContent: "Claudeにつなぐ" }),
        el("p", { className: "hint", textContent: "Claude APIのキーを使います。料金はキーの持ち主にかかり、会話はClaudeへ送られます。キーは保存せず、ページを閉じると消えます。" }),
        label("APIキー", key), el("button", { type: "button", textContent: "つなぐ", onclick: () => { if (key.value.trim()) attempt(() => claudeModel({ apiKey: key.value.trim() })); key.value = ""; } })),
      el("details", {}, el("summary", { textContent: "このパソコンのAIにつなぐ" }),
        el("p", { className: "hint", textContent: "OllamaやLM Studioなど、OpenAI互換のサーバーに対応しています。会話はこのパソコンの外に出ません。" }),
        label("URL", url), label("モデル名", local), el("button", { type: "button", textContent: "つなぐ", onclick: () => attempt(() => localModel({ url: url.value.trim(), model: local.value.trim() })) })));
  }
  box.prepend(status);
  if (hosted) box.append(el("button", { type: "button", textContent: "Claudeと話す", onclick: () => { use(hosted); $("sheet").close(); } }));
  box.append(el("button", { type: "button", textContent: "用意したセリフに戻す", onclick: () => use(null) }));
  describe();
  return box;
}

function sheet() {
  const { persona } = pkg;
  const rows = persona.personality.facets.map((f) => el("tr", { className: f.basis },
    el("th", { scope: "row", textContent: f.label }), el("td", { textContent: TENDENCY[f.tendency] }), el("td", { textContent: BASIS[f.basis] })));
  const pending = persona.consent.pending_items;
  const copy = el("button", { type: "button", textContent: "ほかのAI用の設定文をコピー" });
  copy.onclick = async () => {
    try { await navigator.clipboard.writeText(pkg.systemPrompt); copy.textContent = "コピーしました"; } catch { copy.replaceWith(el("textarea", { value: pkg.systemPrompt, readOnly: true, rows: 8 })); }
  };
  const traits = el("input", { type: "checkbox", id: "show-traits", checked: showTraits });
  traits.onchange = () => { showTraits = traits.checked; document.body.dataset.traits = showTraits; };
  $("sheet-body").replaceChildren(
    el("div", { className: "sheet-head" }, el("h2", { id: "sheet-title", tabIndex: -1, autofocus: true, textContent: `${nameOf(pkg)}の設定` }), el("button", { type: "button", textContent: "閉じる", onclick: () => $("sheet").close() })),
    el("h3", { textContent: "返事のしかた" }), modelSettings(),
    ...(pending.length ? [el("h3", { textContent: "まだ確認していただいていない項目" }), el("ul", {}, ...pending.map((p) => el("li", { textContent: p })))] : []),
    el("h3", { id: "help-title", textContent: "つらいときの相談先" }),
    el("p", { className: "hint", textContent: "アバターは、つらい気持ちに気づけないことがあります。命の危険があるときは119か110へ。気持ちがつらいときは、よりそいホットライン 0120-279-338(24時間)。恋人や家族からの暴力は #8008か、DV相談プラス 0120-279-889(24時間)。子どものことは189です。" }),
    el("h3", { textContent: "性格" }), el("p", { textContent: persona.summary }),
    el("label", { className: "check", htmlFor: "show-traits" }, traits, "用意したセリフの下に、元になった性格を表示する"),
    el("table", {}, el("tbody", {}, ...rows)), el("div", { className: "actions" }, copy));
  $("sheet").showModal();
  $("sheet").scrollTop = 0;
}

async function start() {
  abort?.abort();
  const mine = ++turn;
  hush();
  $("log").replaceChildren();
  $("help").hidden = true;
  chips();
  const first = talk.start();
  unshown = true;
  await act(first, mine);
}

/** While a view is being made nothing else may start one: it would be left running with nobody to stop it. */
const busy = (on) => { for (const b of [...$("cast").children, $("view-mode")]) b.disabled = on; };

async function meet(index) {
  abort?.abort();
  hush();
  ++turn;
  busy(true);
  pkg = cast[index];
  const { scene } = pkg.appearance.style;
  document.body.dataset.scene = scene.kind;
  document.body.style.setProperty("--scene", scene.color);
  document.body.style.setProperty("--accent", scene.accent);
  $("plate").textContent = document.title = nameOf(pkg);
  for (const [i, b] of [...$("cast").children].entries()) b.setAttribute("aria-pressed", i === index);
  talk = createConversation(pkg, pkg.systemPrompt);
  talk.setModel(model);
  view?.dispose();
  try { view = await makeView(); } finally { busy(false); }
  view.setExpression(restingFace(), 0.5);
  labelView();
  if (canSpeak && voice) voice.as(pkg.voice);
  else if (canSpeak) {
    voice = createVoice(pkg.voice);
    voice.on("viseme", (mouth) => view.setViseme?.(mouth));
    // Turning the voice off is not talking over it: then the person goes on by reading.
    voice.on("report", ({ ended_by, played_chars }) => { if (ended_by === "interrupted" && !unshown) talk.interrupted(played_chars); });
  }
  labelVoice();
  labelScript();
  await start();
}

let hosted = null;
hostedModel().then((m) => {
  if (!m) return;
  hosted = model = m;
  talk?.setModel(m);
  labelScript();
}).catch(() => {});

$("connect").onclick = () => sheet();
$("turn-to").onclick = () => { sheet(); $("help-title").scrollIntoView(); };

$("view-mode").onchange = async () => {
  busy(true);
  viewMode = $("view-mode").value;
  const wanted = viewMode;
  notice(!LOOKS[wanted].script ? "" : `${LOOKS[wanted].label}の姿を準備しています。`);
  hush();
  view?.dispose();
  try { view = await makeView(); } finally { busy(false); }
  view.setExpression(restingFace(), 0.5);
  if (viewMode === wanted) notice("");
  labelView();
};
$("open-sheet").onclick = sheet;
$("sheet").onclick = (e) => { if (e.target === $("sheet")) $("sheet").close(); };
$("form").onsubmit = (e) => { e.preventDefault(); say($("input").value); $("input").value = ""; };
$("reset").onclick = () => { notice(""); start(); };
if (cast.length > 1) {
  $("cast").hidden = false;
  $("cast").append(...cast.map((p, i) => el("button", { type: "button", textContent: nameOf(p), onclick: () => meet(i) })));
}
meet(0);
