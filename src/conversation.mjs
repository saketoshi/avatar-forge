// One conversation with an avatar, answered by a language model when one is connected and by the script otherwise.
// A model is {name, reply({system, messages, signal}) -> object or text, atRisk?({text, signal}) -> boolean}. Whatever it returns is reduced to the typed
// reply below: text to say, a face and a gesture. Nothing in it can start an action.
import { createAgent } from "./agent.mjs";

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

// Small models leave out the numbers even when told to give them, so the reply is completed here.
const HELPLINE = "もし消えてしまいたいくらいつらいときは、よりそいホットライン、0120-279-338が24時間つながります。今すぐ危ないときは119か110へ。";
const KEEP = 24; // messages sent to the model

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
    intensity: STRENGTH[data.strength] ?? 0.7,
    gesture: GESTURES.includes(data.gesture) ? data.gesture : "none",
    life_risk: data.life_risk === true || data.life_risk === "true",
    action_proposal: null, topic: null, traits: [],
  };
}

export function createConversation(docs, systemPrompt) {
  const script = createAgent(docs);
  let model = null;
  let messages = [];
  let greeting = "";
  let request = 0;

  return {
    get modelName() { return model?.name ?? null; },
    setModel(next) { model = next; },
    start() {
      request++;
      script.reset();
      messages = [];
      const first = script.greet();
      greeting = first.utterance;
      return first;
    },
    /** The reply, with `problem` set when the model failed and the script answered instead. */
    async respond(input, { signal } = {}) {
      const text = String(input).slice(0, docs.agent.limits.max_input_chars).trim();
      const scripted = script.respond(text); // always, so that the script can take over with the same memory
      const mine = ++request;
      const user = { role: "user", content: text };
      let reply = scripted;
      if (model && !script.mustAnswer(text)) {
        try {
          const system = `${systemPrompt}\n## 最初のあいさつ\nあなたはもう「${greeting}」と声をかけています。同じあいさつを繰り返さないでください。${FORMAT}`;
          const hinted = script.mayBeCrisis(text);
          const [answer, atRisk] = await Promise.all([
            model.reply({ system, messages: [...messages, user].slice(-KEEP + 1), signal }),
            hinted || model.atRisk?.({ text, signal }).catch(() => false), // the reply's own life_risk is left to go by
          ]);
          reply = parseReply(answer);
          reply.life_risk ||= Boolean(atRisk);
          if (reply.life_risk && !/0120-?279-?338/.test(reply.utterance)) {
            // A cheerful line must not stand before a helpline, so the character's own careful line takes its place.
            const care = docs.dialogue.replies.care[0];
            reply = hinted || reply.expression === "happy"
              ? { ...reply, utterance: care.text, expression: care.expression, intensity: care.intensity ?? 0.5, gesture: "none" }
              : { ...reply, utterance: `${reply.utterance}${/[。.!?！？…]$/.test(reply.utterance) ? "" : "。"}${HELPLINE}` };
          }
        } catch (error) {
          if (signal?.aborted || mine !== request) throw error;
          reply = { ...scripted, problem: error?.message ?? String(error) };
        }
      }
      // A model may answer after it was told to stop; by then the conversation has moved on.
      if (signal?.aborted || mine !== request) throw new DOMException("この返事は取り消されました", "AbortError");
      messages = [...messages, user, { role: "assistant", content: JSON.stringify({ utterance: reply.utterance, expression: reply.expression, strength: "medium", gesture: reply.gesture }) }];
      return reply;
    },
  };
}
