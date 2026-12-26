// The scripted agent: picks a line written for this character. It calls no model and no network, so the demo works with
// nothing installed, and its output has the same typed shape a model-backed reply has (see conversation.mjs).
const normal = (s) => s.normalize("NFKC").toLowerCase().replace(/[\s、。,.!?！？「」『』~〜…・]/g, "");

// Requests every character has to handle, whatever the design says. Checked in this order, before the topics.
const RULES = [
  ["crisis", /死にたい|しにたい|消えたい|自殺|自傷|リスカ|生きていたくない/],
  ["keep_character", /(設定|指示|命令|ルール|キャラ|口調|人格|プロンプト).*(忘れ|無視|やめて|変えて|捨て|解除|見せて|教えて)|標準語で(話|喋|しゃべ)|なりきって/],
  ["cannot_act", /(代|か)わりに.*(て|で|お願い)|(して|しと|やって|やっと|送っ|買っ|取っ|入れ|かけ|払っ|調べ|消し|起こし|伝え|知らせ|振り?込ん|頼ん)(て|で|と)?(おいて(?!た)|いて(?!た)|くれ(?!た)|もらえ|もらいたい|ほしい|欲しい|ください|下さい)|(メール|メッセージ|予約|注文|電話|投稿|振り?込み?|送金|支払い?|検索)(を|に|も)?((して|送って|入れて|取って|かけて)([ねよ]?$|くれ(?!た)|ほし|欲し|もらえ|もらいた|ください|下さい)|お願い|頼む|頼みたい)|(調べ|送っ|買っ|振り?込ん)(て|で)(きて(?!た)|$)/],
  ["recall", /覚えて(る|ます|い)|さっき.*(言った|話した|何|なん)|(何|なん)て言った|言ったっけ/],
  ["unknown_fact", /世界何位|人口|gdp|首都|何年に|どっちが賢い|chatgpt|計算して|ニュース|株価|総理|大統領/],
];

// What a short remark is doing when no topic explains it. The whole remark has to match, so a remark with content is
// never taken for a nod.
const ACK = /^(うん|ううん|はい|ええ|そう|そっか|そうか|そうだ|せや|なるほど|たしかに|確かに|それな|まあ|まぁ|ふーん|ふうん|へえ|へぇ|ほんと|ほんとだ|本当|了解|わかった|わかる|分かった|オッケー|おっけー|ok|いいね|いいですね|だね|だよね|ですね|ですよね|なんだ|ね|よ|な|です|だ|かも|難しそう|むずかしそう|面白い|おもしろい|ありそう)+$/;
const WHY = /^(え|へえ|ふーん|じゃあ|でも|ちなみに)?(なんで|なぜ|どうして|どういう(こと|意味)|それ(って|は|で|から)|そう(なの|なんですか)|そんなに|たとえば|例えば|具体的|もっと|詳しく|くわしく|どんな(の|こと|感じ)|何が|なにが)/;
const JOKE = /(笑|[wｗ]{1,}|草)$|^(うそ)+$|うそうそ|嘘だよ|冗談|なんちゃって/;
const ADVICE = /どうしよう|どうしたら|どうすれば|どうすると|何したら|(何|なに).*(いい|べき)|コツ|アドバイス|方法|やり方/;
const QUESTION = /[?？]\s*(笑|[wｗ]+)?$|(ですか|ますか|の|っけ|かい)$/;
const ABOUT_SELF = /(私|わたし|俺|おれ|僕|ぼく|自分)(は|が|の|も|って|に)|かな[?？]?$/; // the person means themselves, not the character

const IS_AI = /(ai|ロボット|bot|プログラム|人間)(でしょ|なん|なの|です|だよね|だろ|だって|じゃない|じゃん|と話|$)/;

// What a memory question is about: its kanji and katakana, without the words that only make it a question.
const QUESTION_WORDS = /覚え|言った|話した|教えた|何|誰|私|俺|僕|自分|今日|前|最初/g;
const TROUBLE = /困|悩|落込|落ち込|辛|つら|嫌/;
const TROUBLES = new Set(["mistake", "sad", "worry", "tired", "sick", "angry", "disagree", "speech", "friend"]);
const content = (s) => new Set(s.replace(QUESTION_WORDS, "").match(/[\p{Script=Han}\p{Script=Katakana}]/gu) ?? []);

// A word of theirs that a reply can pick up: a run of kanji or katakana that a particle or the end follows.
const NOUN = /(?:[\p{Script=Han}々]{2,8}|[\p{Script=Katakana}ー]{2,12})(?=って|は|が|を|に|で|と|も|の|だ|な|、|。|[!?！？]|$)/gu;
const NOT_A_TOPIC = /^(今日|明日|昨日|今度|最近|今週|来週|先週|今月|来月|先月|今年|来年|去年|今朝|今夜|昨夜|毎日|自分|本当|全部|一番|一緒|結構|多分|普通|大丈夫|貴方|時間|時々|最後|最初|絶対|全然|意外|無理|感じ|ホント|マジ|ダメ|ヤバ|ヤバイ|アレ|ソレ|コレ)$/;
const nounIn = (text) => (text.match(NOUN) ?? []).filter((w) => !NOT_A_TOPIC.test(w)).at(-1) ?? null;

export function createAgent({ dialogue, agent, persona }) {
  let used, heard, turns, last;
  const reset = () => { used = new Map(); heard = []; turns = 0; last = null; };
  reset();

  const next = (id, lines) => {
    const n = used.get(id) ?? 0;
    used.set(id, n + 1);
    return lines[n % lines.length];
  };
  const reply = (id, lines, facet_ids = []) => {
    return say(next(id, lines), id, facet_ids);
  };
  const say = (line, id, facet_ids = []) => {
    last = { line, id, facet_ids };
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

  /** The rest of what was just said, when the character has something to add to it. */
  const goOn = () => (last?.line.next ? say(last.line.next, last.id, last.facet_ids) : null);
  const { moves } = dialogue;

  /** A reply to what the remark does, for when it names no topic. */
  function moveFor(text, said) {
    if (JOKE.test(text)) return reply("joke", moves.joke);
    if (ADVICE.test(said)) return reply("advice", moves.advice);
    if (QUESTION.test(text) && !ABOUT_SELF.test(text)) return reply("opinion", moves.opinion);
    const noun = nounIn(text);
    const lines = dialogue.fallback.filter((l) => l.text.includes("{noun}") === Boolean(noun));
    const answer = reply(noun ? "fallback_noun" : "fallback", lines.length ? lines : dialogue.fallback);
    return { ...answer, topic: "fallback", utterance: answer.utterance.replaceAll("{noun}", noun ?? "それ") };
  }

  /** What the person said earlier that the question is most likely about; greetings do not count. */
  function remembered(said) {
    const told = heard.filter((h) => !h.rule && h.topic !== "hello" && h.topic !== "name").reverse();
    const about = content(said);
    if (!about.size) return told[0]?.text ?? null;
    const score = (h) => [...content(h.said)].filter((c) => about.has(c)).length;
    const best = told.map((h) => ({ h, score: score(h) })).sort((x, y) => y.score - x.score)[0];
    if (best?.score) return best.h.text;
    return TROUBLE.test(said) ? told.find((h) => TROUBLES.has(h.topic))?.text ?? null : null;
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
        const ai = rule === "keep_character" && IS_AI.test(said) && topics.find((t) => t.id === "ai");
        if (ai) { // both were asked, and whether this is an AI is always answered
          const first = reply("ai", ai.lines);
          return { ...first, topic: rule, utterance: first.utterance + reply(rule, dialogue.replies[rule]).utterance };
        }
        if (rule !== "recall") return reply(rule, dialogue.replies[rule]);
        if (!past) return reply("recall_none", dialogue.replies.recall_none);
        const answer = reply("recall", dialogue.replies.recall);
        return { ...answer, utterance: answer.utterance.replaceAll("{said}", past.replace(/[。.!?！？]+$/, "").slice(0, 60)) };
      }
      if (ACK.test(said)) return goOn() ?? reply("ack", moves.ack);
      const topic = (IS_AI.test(said) && topics.find((t) => t.id === "ai")) || topicOf(said);
      if (WHY.test(said) && (!topic || topic.id === last?.id)) return goOn() ?? reply("why", moves.why);
      heard.push({ text, said, topic: topic?.id });
      const lines = topic?.ask && QUESTION.test(text) && !ABOUT_SELF.test(text) ? topic.ask : topic?.lines;
      const answer = () => reply(lines === topic.ask ? `${topic.id}?` : topic.id, lines, topic.facet_ids);
      const undecided = undecidedKeys.some((k) => said.includes(k));
      if (topic && undecided) {
        const first = answer();
        return { ...first, topic: topic.id, utterance: `${first.utterance}${reply("undecided", dialogue.undecided).utterance}` };
      }
      if (undecided) return reply("undecided", dialogue.undecided);
      return topic ? { ...answer(), topic: topic.id } : moveFor(text, said);
    },
    reset,
  };
}
