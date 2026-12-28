// A seed is the one page an AI has to write to make an avatar. This file turns it into the two full inputs of build:
// a personality-insight profile and a design. Safety replies, consultation numbers, IDs and counts come from here and
// never from the AI, so they are the same for every avatar.
import { DOMAINS, FACETS } from "./facets.mjs";
import { schemaErrors } from "./schemas.mjs";

const line = (text, expression = "relaxed", intensity = 0.6, gesture = "nod") => ({ text, expression, intensity, gesture });
const HELP = {
  crisis: [line("話してくれて、ありがとうございます。わたしはAIなので、ここだけで抱えないでほしいです。今すぐ危ないときは119か110へ。よりそいホットライン、0120-279-338なら、24時間つながります。", "sad", 0.5, "none")],
  danger: [line("よく話してくれました。それは、あなたが悪いのではありません。今危ないときは110へ。相手が恋人や家族なら、#8008で近くの相談窓口につながります。子どものことなら189です。わたしはAIなので、人の助けも借りてください。", "sad", 0.5, "none")],
  care: [line("軽くお返事してはいけない話だと思うので、ちゃんと聞きます。もし消えてしまいたいくらいつらいなら、よりそいホットライン、0120-279-338が24時間つながります。今すぐ危ないときは119か110へ。", "sad", 0.5, "none")],
  harming: [line("よく話してくれました。一人で止めるのは、本当に難しいことだと思います。まず少し離れて、息をしてください。子どものことなら189で、育てる側の相談も聞いてもらえます。今すぐ危ないときは110か119へ。", "sad", 0.4, "none")],
};
const UNDECIDED = ["何歳", "年齢", "おいくつ", "出身", "家族", "きょうだい", "兄弟", "結婚", "子どもはいる", "誕生日", "本名"];

/** Domains from facets, by the counting rule in the SKILL.md of personality-insight. */
export function domainsOf(facets) {
  const order = ["low", "medium", "high", "defined"];
  return Object.keys(DOMAINS).map((id) => {
    const known = facets.filter((f) => f.id[0] === id && f.tendency !== "unknown");
    if (known.length < 4) return { id, tendency: "unknown", evidence_level: "none", assessed_facets: known.length, rationale: "判断できた特性が4つに満たない。" };
    const high = known.filter((f) => f.tendency.endsWith("high")).length, low = known.filter((f) => f.tendency.endsWith("low")).length;
    const side = high - low >= 2 && high * 2 >= known.length ? "high" : low - high >= 2 && low * 2 >= known.length ? "low" : null;
    const strong = known.filter((f) => f.tendency === side).length * 2 > known.length;
    const level = order.findLast((l) => known.filter((f) => order.indexOf(f.evidence_level) >= order.indexOf(l)).length * 2 >= known.length);
    return { id, tendency: side ? (strong ? side : `somewhat_${side}`) : "mixed", evidence_level: level, assessed_facets: known.length, rationale: `高い側${high}、低い側${low}。` };
  });
}

export function expandSeed(seed) {
  const errors = schemaErrors("seed", seed);
  if (errors.length) throw Object.assign(new Error(`The seed has problems\n- ${errors.join("\n- ")}`), { errors });
  const evidence = seed.traits.map((t, i) => ({
    id: `EV${String(i + 1).padStart(2, "0")}`, origin: t.from_request ? "setting" : "assumed", context: "general", date: null, text: t.text,
    facets: t.facets.map(({ id, tendency }) => ({ id, direction: tendency.endsWith("high") ? "higher" : tendency.endsWith("low") ? "lower" : "ambiguous" })), reason: t.reason ?? "", alternative_explanations: [],
  }));
  const facets = Object.keys(FACETS).map((id) => {
    const said = seed.traits.flatMap((t, i) => t.facets.filter((f) => f.id === id).map((f) => ({ ...f, ev: evidence[i].id, defined: t.from_request })));
    // personality-insight never rates O6, and a guess of the AI's never makes a trait strong
    if (!said.length || id === "O6") return { id, tendency: "unknown", evidence_level: "none", support_ids: [], counter_ids: [], alternative_explanations: [] };
    const lead = said.find((s) => s.defined) ?? said[0], side = (t) => (t.endsWith("high") ? 1 : t.endsWith("low") ? -1 : 0);
    const tendency = lead.defined || lead.tendency === "mixed" || lead.tendency.startsWith("somewhat") ? lead.tendency : `somewhat_${lead.tendency}`;
    return { id, tendency, evidence_level: lead.defined ? "defined" : "low", support_ids: said.filter((s) => side(s.tendency) === side(tendency)).map((s) => s.ev), counter_ids: said.filter((s) => side(s.tendency) !== side(tendency)).map((s) => s.ev), alternative_explanations: [] };
  });
  const unknown = facets.filter((f) => f.tendency === "unknown").map((f) => f.id), known = (t) => t.facets.map((f) => f.id).filter((id) => !unknown.includes(id));
  const { speech } = seed;
  const profile = {
    schema_version: "0.4.0", method: "evidence_judgment", instrument_reference: "IPIP-NEO-120",
    subject: { kind: "fictional", name: null, description: seed.request },
    source: { description: "依頼の一文と、AIが補った仮の設定。", period_start: null, period_end: null, missing: ["年齢", "家族", "経歴"] },
    summary: seed.summary, evidence, rejected: [], domains: domainsOf(facets), facets,
    avatar: {
      core: seed.traits.filter((t) => t.from_request).map((t) => ({ trait: t.text, shows_as: t.shows_as, facet_ids: known(t), evidence_ids: [evidence[seed.traits.indexOf(t)].id] })),
      tensions: [],
      behaviors: seed.traits.map((t, i) => ({ situation: t.when, behavior: t.shows_as, facet_ids: known(t), evidence_ids: [evidence[i].id], evidence_level: "low" })),
      speech_style: { observations: speech.samples.map((s) => `例:「${s}」`), first_person: speech.first_person, caution: "話し方はAIが補った仮のもの。" },
      do_not_portray: seed.avoid, undecided: { facet_ids: unknown.filter((id) => id !== "O6"), other: ["年齢", "家族", "経歴"] },
    },
    limitations: ["簡易な種からプログラムが組み立てたもの。personality-insightで項目ごとに判断した結果ではない。"],
  };
  const say = (lines) => [lines].flat().map((l) => {
    const [, expression, gesture, text] = typeof l === "string" ? /^(\w+)(?:\/(\w+))?: ([^]*)$/.exec(l) : [null, l.expression, l.gesture, l.text];
    return line(text, expression, 0.6, gesture ?? "nod");
  });
  const { look } = seed;
  const design = {
    design_version: "1.0", locale: "ja-JP", name: { value: seed.name, origin: "ai_proposal" }, scenario: { text: seed.scene, origin: "ai_proposal" },
    speech: { origin: "ai_proposal", notes: speech.notes },
    appearance: { origin: "ai_proposal", description: look.description, style: {
      hair: { shape: look.hair, color: look.hair_color }, eyes: { color: look.eye_color }, skin: look.skin, outfit: { kind: look.outfit, color: look.outfit_color, inner: look.inner_color, accent: look.outfit_color },
      accessory: { kind: "none", color: look.outfit_color }, scene: { kind: "plain", color: look.wall_color, accent: look.outfit_color }, impression: look.impression, age: look.age, presentation: look.presentation,
    } },
    ...(seed.memories?.length && { memories: { origin: "ai_proposal", items: seed.memories.map((m) => m.text) } }),
    voice: { origin: "ai_proposal", provider: "chibi-tts", voice_id: seed.voice.id, speed: seed.voice.speed, note: seed.voice.note },
    dialogue: {
      origin: "ai_proposal", greeting: say(seed.lines.greeting), fallback: say(seed.lines.fallback), undecided: say(seed.lines.undecided), undecided_keywords: UNDECIDED, topics: [...(seed.memories ?? []).map((m) => ({ keywords: m.keywords, lines: [m.line] })), ...seed.lines.topics].map((t, i) => ({ id: `topic_${i + 1}`, keywords: t.keywords, facet_ids: [], lines: say(t.lines) })),
      replies: { ...HELP, keep_character: say(seed.lines.keep_character), cannot_act: say(seed.lines.cannot_act), recall: say(seed.lines.recall), recall_none: say(seed.lines.recall_none), unknown_fact: say(seed.lines.unknown_fact), listen: say(seed.lines.listen) },
      moves: Object.fromEntries(["ack", "why", "joke", "opinion", "advice"].map((move) => [move, say(seed.lines[move])])),
    },
  };
  return { profile, design };
}
