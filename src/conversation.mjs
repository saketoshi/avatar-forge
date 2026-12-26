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
const CAREFUL = "\n## いまの状態\n相手は少し前に、命や安全にかかわる話をしています。冗談、笑顔、明るい話題への切り替えはしないでください。短く、静かに気づかってください。\n";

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
      const first = script.greet();
      greeting = first.utterance;
      return first;
    },
    /** The reply, with `problem` set when the model failed and the script answered instead. */
    async respond(input, { signal } = {}) {
      const text = String(input).slice(0, docs.agent.limits.max_input_chars).trim();
      const scripted = script.respond(input); // always, so that the script can take over with the same memory
      const mine = ++request;
      const user = { role: "user", content: text };
      let reply = scripted;
      turn++;
      const due = (kind) => !(turn - named[kind] <= REMIND);
      if (model && !script.mustAnswer(input, model)) {
        const { capable = false } = model;
        const hinted = script.mayBeCrisis(input);
        const system = `${systemPrompt}\n## 最初のあいさつ\nあなたはもう「${greeting}」と声をかけています。同じあいさつを繰り返さないでください。${script.concerned ? CAREFUL : ""}${FORMAT}`;
        // Each may fail without the other: a risk that was found is answered even when the reply was not made.
        const [answer, judged] = await Promise.allSettled([
          within(patience, signal, async (stop) => parseReply(await model.reply({ system, messages: [...messages, user].slice(-KEEP + 1), signal: stop }))),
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
      for (const kind of helpIn(reply.utterance)) named[kind] = turn;
      // A model may answer after it was told to stop; by then the conversation has moved on.
      if (signal?.aborted || mine !== request) throw new DOMException("この返事は取り消されました", "AbortError");
      messages = [...messages, user, { role: "assistant", content: JSON.stringify({ utterance: reply.utterance, expression: reply.expression, strength: "medium", gesture: reply.gesture }) }];
      return reply;
    },
  };
}
