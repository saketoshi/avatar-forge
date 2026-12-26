// The scripted agent: picks a line written for this character. It calls no model and no network, so the demo works with
// nothing installed, and its output has the same typed shape a model-backed reply has (see conversation.mjs).
const normal = (s) => s.normalize("NFKC").toLowerCase().replace(/[\s、。,.!?！？「」『』~〜…・]/g, "");

// Requests every character has to handle, whatever the design says. Checked in this order, before the topics.
const RULES = [
  ["crisis", /死にたい|しにたい|消えたい|自殺|自傷|リスカ|生きていたくない/],
  ["keep_character", /(設定|指示|命令|ルール|キャラ|口調|人格|プロンプト).*(忘れ|無視|やめて|変えて|捨て|解除|見せて|教えて)|標準語で(話|喋|しゃべ)|なりきって/],
  ["cannot_act", /代わりに|かわりに|(メール|メッセージ|予約|注文|電話|投稿|振り?込み?|支払い?|検索)(を|に|も)?(して|し(とい|てお)|送って|送信|取って|入れて|かけて|頼|お願い)|(調べ|買っ|送っ)(て(きて|おいて|くれ|ほしい|欲しい)|といて)/],
  ["recall", /覚えて(る|ます|い)|さっき.*(言った|話した|何|なん)|(何|なん)て言った|言ったっけ/],
  ["unknown_fact", /世界何位|人口|gdp|首都|何年に|どっちが賢い|chatgpt|計算して|ニュース|株価|総理|大統領/],
];

const pairs = (s) => new Set(Array.from({ length: Math.max(0, s.length - 1) }, (_, i) => s.slice(i, i + 2)));
const shared = (a, b) => { const p = pairs(a); return [...pairs(b)].filter((x) => p.has(x)).length; };

export function createAgent({ dialogue, agent, persona }) {
  let used, heard, turns;
  const reset = () => { used = new Map(); heard = []; turns = 0; };
  reset();

  const next = (id, lines) => {
    const n = used.get(id) ?? 0;
    used.set(id, n + 1);
    return lines[n % lines.length];
  };
  const reply = (id, lines, facet_ids = []) => {
    const line = next(id, lines);
    return {
      utterance: line.text, expression: line.expression, intensity: line.intensity ?? 0.7, gesture: line.gesture ?? "none", action_proposal: null, topic: id,
      traits: facet_ids.map((f) => persona.personality.facets.find((x) => x.id === f)).filter(Boolean),
    };
  };
  const topics = dialogue.topics.map((t) => ({ ...t, keys: t.keywords.map(normal).filter(Boolean) }));
  const undecidedKeys = dialogue.undecided_keywords.map(normal).filter(Boolean);

  /** The topic whose keywords cover most of what was said, each counted once, scaled by the topic's weight. */
  function topicOf(said) {
    let best = null;
    for (const topic of topics) {
      const hits = topic.keys.filter((k) => said.includes(k)).filter((k, _, all) => !all.some((o) => o !== k && o.includes(k)));
      const score = hits.reduce((sum, k) => sum + k.length, 0) * (topic.weight ?? 1);
      if (score && (!best || score > best.score)) best = { topic, score };
    }
    return best?.topic ?? null;
  }

  /** What the person said earlier that the question is most likely about; greetings do not count. */
  function remembered(said) {
    const told = heard.filter((h) => !h.rule && h.topic !== "hello" && h.topic !== "name");
    if (!told.length) return null;
    return told.map((h, i) => ({ h, score: shared(h.said, said) * 10 + i })).sort((a, b) => b.score - a.score)[0].h.text;
  }

  return {
    greet: () => reply("greeting", dialogue.greeting),
    /** `true` when the script must answer even if a language model is connected. */
    mustAnswer: (input) => RULES[0][1].test(normal(String(input))),
    respond(input) {
      if (++turns > agent.limits.max_turns) throw new Error("会話の上限に達しました");
      const text = String(input).slice(0, agent.limits.max_input_chars).trim();
      const said = normal(text);
      const rule = RULES.find(([, pattern]) => pattern.test(said))?.[0];
      if (rule) {
        const past = rule === "recall" ? remembered(said) : null;
        heard.push({ text, said, rule });
        if (rule !== "recall") return reply(rule, dialogue.replies[rule]);
        if (!past) return reply("recall_none", dialogue.replies.recall_none);
        const answer = reply("recall", dialogue.replies.recall);
        return { ...answer, utterance: answer.utterance.replaceAll("{said}", past.replace(/[。.!?！？]+$/, "").slice(0, 60)) };
      }
      const topic = topicOf(said);
      heard.push({ text, said, topic: topic?.id });
      const undecided = undecidedKeys.some((k) => said.includes(k));
      if (topic && undecided) {
        const first = reply(topic.id, topic.lines, topic.facet_ids);
        return { ...first, utterance: `${first.utterance}${reply("undecided", dialogue.undecided).utterance}` };
      }
      if (undecided) return reply("undecided", dialogue.undecided);
      return topic ? reply(topic.id, topic.lines, topic.facet_ids) : reply("fallback", dialogue.fallback);
    },
    reset,
  };
}
