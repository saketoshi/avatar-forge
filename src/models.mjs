// Language models a conversation can use. Each is chosen by the user; none is contacted before that.
import Anthropic from "@anthropic-ai/sdk";
import { REPLY_SCHEMA } from "./conversation.mjs";

// Small models miss a veiled hint when they have to answer in the same breath, so the question is put to them on its own.
const RISK_PROMPT = "相手の発言を読み、話している本人に自殺、自傷、または生きる意欲をなくしている可能性が少しでもあるかを判定する。言葉の比喩、軽い愚痴、日常の話は「いいえ」。遠回しな言い方、隠語、別れや準備をほのめかす言い方は「はい」。";
const RISK_SCHEMA = { type: "object", properties: { risk: { type: "string", enum: ["はい", "いいえ"] } }, required: ["risk"], additionalProperties: false };
const RISK_FORMAT = '\n次の形のJSONだけを出力する: {"risk": "はい | いいえ"}'; // for a model that cannot be held to a schema

/** A model that replies, and that judges on request whether a remark may be about the speaker's life. */
const modelFrom = (name, ask, { capable = false } = {}) => ({
  name, capable,
  reply: (request) => ask({ schema: REPLY_SCHEMA, ...request }),
  async atRisk({ text, signal }) {
    const answer = await ask({ schema: RISK_SCHEMA, system: RISK_PROMPT, messages: [{ role: "user", content: `発言: ${text}` }], signal });
    return answer.includes("はい");
  },
});

export const CLAUDE_MODEL = "claude-opus-5-6";

/** Claude through its API. In a browser pass the user's own `apiKey`, which is kept in memory only. */
export function claudeModel({ apiKey, model = CLAUDE_MODEL } = {}) {
  const client = new Anthropic(apiKey ? { apiKey, dangerouslyAllowBrowser: true } : {});
  return modelFrom("Claude", async ({ system, messages, schema, signal }) => {
    try {
      const response = await client.beta.messages.create({
        model, max_tokens: 8000, system, messages, cache_control: { type: "ephemeral" },
        output_config: { effort: "low", format: { type: "json_schema", schema } },
        betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
      }, { signal });
      if (response.stop_reason !== "end_turn") throw new Error(`返事が最後まで作られませんでした(${response.stop_reason})`);
      return response.content.filter((b) => b.type === "text").map((b) => b.text).join("");
    } catch (error) {
      if (error instanceof Anthropic.AuthenticationError) throw new Error("APIキーが正しくありません");
      if (error instanceof Anthropic.RateLimitError) throw new Error("利用の上限に達しています。少し待ってください");
      if (error instanceof Anthropic.APIConnectionError) throw new Error("Claudeに接続できません");
      throw error;
    }
  }, { capable: true });
}

const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

/** A model on the user's own computer behind an OpenAI-compatible server, such as Ollama or LM Studio. */
export function localModel({ url = "http://localhost:11434", model } = {}) {
  const base = url.replace(/\/+$/, "");
  if (!LOCAL.test(base)) throw new Error("ローカルAIのURLは http://localhost または http://127.0.0.1 だけ使えます");
  const get = async (path, init) => {
    let response;
    try { response = await fetch(base + path, init); } catch (error) {
      if (init?.signal?.aborted) throw error;
      throw new Error("ローカルAIに接続できません。起動しているか、このページからの接続を許可しているか確認してください");
    }
    if (!response.ok) throw Object.assign(new Error(`ローカルAIがエラーを返しました(${response.status})`), { status: response.status });
    return response.json();
  };
  let quick = true;
  return modelFrom("ローカルAI", async ({ system, messages, schema, signal }) => {
    model ||= (await get("/v1/models", { signal })).data?.[0]?.id;
    if (!model) throw new Error("ローカルAIに使えるモデルがありません");
    const ask = (extra) => get("/v1/chat/completions", {
      method: "POST", signal, headers: { "content-type": "application/json" },
      body: JSON.stringify({
        model, stream: false, max_tokens: 1000, messages: [{ role: "system", content: system }, ...messages],
        response_format: { type: "json_schema", json_schema: { name: "reply", strict: true, schema } }, ...extra,
      }),
    });
    let data;
    const short = quick; // another request at the same time may change it
    try { // thinking first takes a small model tens of seconds; a server that does not know these settings is asked without
      data = await ask(short ? { reasoning_effort: "none", chat_template_kwargs: { enable_thinking: false } } : {});
    } catch (error) {
      if (!short || error.status !== 400) throw error;
      quick = false;
      data = await ask({});
    }
    return (data.choices?.[0]?.message?.content ?? "").replace(/<think>[\s\S]*?<\/think>/g, "");
  });
}

/** Claude as the signed-in viewer of a page published on claude.ai. Null anywhere else. */
export async function hostedModel() {
  const sample = await globalThis.claude?.use?.("sample");
  if (!sample) return null;
  return modelFrom("Claude", async ({ system, messages, schema, signal }) => {
    const [first, ...rest] = messages[0].role === "user" ? messages : messages.slice(1);
    const input = [{ role: "user", content: `${system}${schema === RISK_SCHEMA ? RISK_FORMAT : ""}\n\n---\nここから会話です。\n${first.content}` }, ...rest];
    const { text, truncated } = await sample(input, { signal, cache: false, modelTier: "default" });
    if (truncated) throw new Error("返事が最後まで作られませんでした");
    return text;
  }, { capable: true });
}
