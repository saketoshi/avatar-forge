// The scripted agent: picks a line written for this character. It calls no model and no network, so the demo works with
// nothing installed, and its output has the same typed shape a model-backed agent would return.
const normal = (s) => s.normalize("NFKC").toLowerCase().replace(/[\s、。,.!?！？「」~〜ー-]/g, "");

export function createAgent({ dialogue, agent, persona }) {
  const used = new Map();
  let turns = 0;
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
  const topics = [
    ...dialogue.topics,
    { id: "undecided", keywords: dialogue.undecided_keywords, facet_ids: [], lines: dialogue.undecided },
  ].flatMap((topic) => topic.keywords.map((k) => ({ topic, key: normal(k) }))).filter((x) => x.key);

  return {
    greet: () => reply("greeting", dialogue.greeting),
    respond(input) {
      if (++turns > agent.limits.max_turns) throw new Error("会話の上限に達しました");
      const said = normal(String(input).slice(0, agent.limits.max_input_chars));
      let best = null;
      for (const c of topics) if (said.includes(c.key) && (!best || c.key.length > best.key.length)) best = c;
      return best ? reply(best.topic.id, best.topic.lines, best.topic.facet_ids) : reply("fallback", dialogue.fallback);
    },
    reset() { used.clear(); turns = 0; },
  };
}
