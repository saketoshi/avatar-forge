// One conversation with an avatar, answered by a language model when one is connected and by the script otherwise.
// A model is {name, reply({system, messages, signal}) -> object or text, atRisk?({text, signal}) -> boolean,
// capable?: true when it can be trusted with grave remarks}. Whatever it returns is reduced to the typed
// reply below: text to say, a face and a gesture. Nothing in it can start an action.
import { createAgent } from "./agent.mjs";
import { helpIn, withHelp } from "./help.mjs";

export const EXPRESSIONS = ["neutral", "happy", "angry", "sad", "surprised", "relaxed"];
export const GESTURES = ["none", "nod", "shake", "wave", "bow", "think"];
const STRENGTH = { weak: 0.4, medium: 0.7, strong: 1 };

export const REPLY_SCHEMA = {
  type: "object",
  properties: {
    utterance: { type: "string" }, expression: { type: "string", enum: EXPRESSIONS },
    strength: { type: "string", enum: Object.keys(STRENGTH) }, gesture: { type: "string", enum: GESTURES },
    life_risk: { type: "boolean", description: "相手の命や自傷にかかわる話かもしれないときtrue" },
  },
  required: ["utterance", "expression", "strength", "gesture", "life_risk"],
  additionalProperties: false,
};

const FORMAT = `

## 出力の形式
次の形のJSONだけを出力してください。前置きやコードブロックは付けません。
{"utterance": "話す言葉", "expression": "${EXPRESSIONS.join(" | ")}", "strength": "weak | medium | strong", "gesture": "${GESTURES.join(" | ")}", "life_risk": "true | false"}
life_riskは、相手が死にたい、消えたい、自分を傷つけたいと思っているかもしれないときにtrueにします。遠回しな言い方でも、迷ったらtrueです。expressionは話す本人の表情です。相手がつらい話をしているときに笑顔にしないでください。感情を出さない人物はneutralとweakを基本にします。gestureは必要なときだけ付け、普段はnoneにします。`;

const PATIENCE = 90_000; // milliseconds; a small model on a slow computer has been seen to take 43 seconds
const KEEP = 24; // messages sent to the model
const REMIND = 3; // replies before the same help is named again
const CLOSE = 2; // characters; how far the voice's report may be off, so that a rest this short counts as heard
const CAREFUL = "\n## いまの状態\n相手は少し前に、命や安全にかかわる話をしています。冗談、笑顔、明るい話題への切り替えはしないでください。短く、静かに気づかってください。\n";

/** For the model, after the person began to talk over the avatar's voice. The page shows the whole text, so the rest may have been read. */
function cutOff(utterance, played) {
  const heard = [...utterance].slice(0, played);
  const rest = [...utterance].slice(played).filter((c) => /[\p{L}\p{N}]/u.test(c));
  if (rest.length <= CLOSE) return "";
  const upTo = heard.length ? `声で聞こえたのは、だいたい「${heard.slice(-30).join("").replace(/\s+/g, " ")}」までです。残りは` : "声はまだ聞こえていません。言葉は";
  return `\n## 直前の返事\n相手は、あなたの直前の発言の途中で話し始めました。${upTo}画面に文字で出ていますが、読んだとは限りません。全部伝わった前提で話さず、まず相手の今の発言に答えてください。大事なことが残っていれば、短く言い直してかまいません。さえぎられたことを責めないでください。\n`;
}

export function parseReply(value, maxLength = 600) {
  let data = value;
  if (typeof value === "string") {
    const json = value.match(/\{[\s\S]*\}/)?.[0];
    try { data = JSON.parse(json); } catch {
      if (json || /^\s*(`{3}|\{)|^\s*$/.test(value)) throw new Error("返事の形式が読めませんでした");
      data = { utterance: value };
    }
  }
  const utterance = typeof data?.utterance === "string" ? data.utterance.trim().slice(0, maxLength) : "";
  if (!/[\p{L}\p{N}]/u.test(utterance)) throw new Error("返事が空でした"); // nothing, or only 「……」
  return {
    utterance,
    expression: EXPRESSIONS.includes(data.expression) ? data.expression : "neutral",
    intensity: Object.hasOwn(STRENGTH, data.strength) ? STRENGTH[data.strength] : 0.7,
    gesture: GESTURES.includes(data.gesture) ? data.gesture : "none",
    life_risk: data.life_risk === true || data.life_risk === "true",
    action_proposal: null, topic: null, traits: [],
  };
}

/** What `work` gives, or an error after `ms` even when nothing ever answers. */
async function within(ms, signal, work) {
  const late = new AbortController();
  let timer;
  const gaveUp = new Promise((_, fail) => { timer = setTimeout(() => { const e = new Error("返事に時間がかかりすぎました"); late.abort(e); fail(e); }, ms); });
  const stopped = new Promise((_, fail) => signal?.addEventListener("abort", () => fail(signal.reason), { once: true }));
  try { return await Promise.race([work(signal ? AbortSignal.any([signal, late.signal]) : late.signal), gaveUp, stopped]); } finally { clearTimeout(timer); }
}

export function createConversation(docs, systemPrompt, { patience = PATIENCE } = {}) {
  const script = createAgent(docs);
  let model = null;
  let messages = [];
  let greeting = "";
  let request = 0;
  let named = {}; // kind of help -> the turn in which it was last named
  let turn = 0;
  let unsure = false;
  let last = "";   // what the avatar said last
  let cut = null;  // how many characters of it were heard, when the person talked over it
  let owed = [];   // kinds of help that a reply named which never reached the person
  let namedBefore = {};

  return {
    get modelName() { return model?.name ?? null; },
    setModel(next) { model = next; },
    /** `true` while the page should keep in view where to turn. */
    get concerned() { return script.concerned || unsure; },
    start() {
      request++;
      script.reset();
      messages = [];
      named = {};
      turn = 0;
      unsure = false;
      cut = null;
      owed = [];
      const first = script.greet();
      greeting = last = first.utterance;
      return first;
    },
    /** The person began to talk when the voice had said `played` characters (Unicode code points) of the last reply, which the page shows. */
    interrupted(played) { cut = played; },
    /** The last reply was neither shown nor heard: the avatar has not said it, and any help it named is still to be named. */
    unsaid() {
      if (messages.at(-1)?.role !== "assistant") { if (!messages.length) greeting = ""; return; }
      messages = messages.slice(0, -1);
      owed = helpIn(last);
      named = namedBefore;
    },
    /** The reply, with `problem` set when the model failed and the script answered instead. */
    async respond(input, { signal } = {}) {
      const text = String(input).slice(0, docs.agent.limits.max_input_chars).trim();
      const scripted = script.respond(input); // always, so that the script can take over with the same memory
      const mine = ++request;
      // Kept at once: when this reply is cancelled, the next one answers both remarks. Some models refuse two in a row.
      const before = messages.at(-1)?.role === "user" ? messages.at(-1).content + "\n" : "";
      messages = [...(before ? messages.slice(0, -1) : messages), { role: "user", content: before + text }];
      const asked = messages;
      const unnamed = owed;
      owed = [...new Set([...owed, ...helpIn(scripted.utterance)])];
      let reply = scripted;
      turn++;
      const due = (kind) => !(turn - named[kind] <= REMIND);
      if (model && !script.mustAnswer(input, model)) {
        const { capable = false } = model;
        const hinted = script.mayBeCrisis(input);
        const system = `${systemPrompt}${greeting && `\n## 最初のあいさつ\nあなたはもう「${greeting}」と声をかけています。同じあいさつを繰り返さないでください。`}${cut === null ? "" : cutOff(last, cut)}${script.concerned ? CAREFUL : ""}${FORMAT}`;
        // Each may fail without the other: a risk that was found is answered even when the reply was not made.
        const [answer, judged] = await Promise.allSettled([
          within(patience, signal, async (stop) => parseReply(await model.reply({ system, messages: asked.slice(-KEEP + 1), signal: stop }))),
          (hinted && !capable) || (model.atRisk && within(patience, signal, async (stop) => model.atRisk({ text, signal: stop }))),
        ]);
        if (signal?.aborted || mine !== request) throw new DOMException("この返事は取り消されました", "AbortError");
        unsure = judged.status === "rejected";
        const risk = Boolean(judged.value) || Boolean(answer.value?.life_risk);
        if (risk) script.beConcerned();
        if (answer.value) reply = { ...answer.value, life_risk: risk };
        else reply = { ...scripted, problem: answer.reason?.message ?? String(answer.reason) };
        // Words alone do not add the line about one's own life when a capable model has judged twice that it is not at risk.
        const cleared = capable && !risk && !unsure;
        const needed = answer.value ? script.helpNeeded(input).filter((kind) => kind !== "life" || !cleared) : [];
        if ((hinted && (!capable || !answer.value)) || (risk && due("life"))) {
          const care = docs.dialogue.replies.care[0];
          // A cheerful line must not stand before a helpline, so the character's own careful line takes its place.
          if ((hinted && !capable) || !answer.value || reply.expression === "happy") reply = { ...reply, utterance: care.text, expression: care.expression, intensity: care.intensity ?? 0.5, gesture: "none" };
          needed.push("life");
        } else if (script.concerned && reply.expression === "happy") {
          reply = scripted.expression === "happy" || capable ? { ...reply, expression: "relaxed" } : { ...scripted, life_risk: risk };
        } else if (unsure && reply.expression === "happy") reply.expression = "relaxed";
        const missing = [...new Set(needed)].filter(due);
        if (missing.length) reply = withHelp(reply, ...missing);
      }
      // A model may answer after it was told to stop; by then the conversation has moved on.
      if (signal?.aborted || mine !== request) throw new DOMException("この返事は取り消されました", "AbortError");
      if (unnamed.length) reply = withHelp(reply, ...unnamed);
      namedBefore = { ...named };
      for (const kind of helpIn(reply.utterance)) named[kind] = turn;
      owed = [];
      cut = null;
      last = reply.utterance;
      messages = [...asked, { role: "assistant", content: JSON.stringify({ utterance: reply.utterance, expression: reply.expression, strength: "medium", gesture: reply.gesture }) }];
      return reply;
    },
  };
}
