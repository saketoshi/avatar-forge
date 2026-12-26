// Character Card V3 (https://github.com/kwaroran/character-card-spec-v3). The card is an export: it cannot hold
// provenance, unknowns or permissions, so the package stays the original and the loss is written in the card itself.
export function characterCard({ persona, dialogue, scenario, prompt, createdAt }) {
  const name = persona.character_name ?? "名前未定";
  const example = dialogue.topics.slice(0, 4).map((t) => `<START>\n{{user}}: ${t.keywords[0]}\n{{char}}: ${t.lines[0].text}`).join("\n");
  const time = Math.floor(Date.parse(createdAt) / 1000);
  return {
    spec: "chara_card_v3",
    spec_version: "3.0",
    data: {
      name, description: persona.summary, tags: [persona.fictional_or_derived], creator: "", character_version: persona.schema_version,
      mes_example: example, extensions: {}, system_prompt: prompt, post_history_instructions: "",
      first_mes: dialogue.greeting[0].text, alternate_greetings: dialogue.greeting.slice(1).map((l) => l.text),
      personality: persona.behaviors.map((b) => `${b.situation}: ${b.behavior}`).join("\n"), scenario,
      creator_notes: "avatar-forgeの書き出し。根拠の種類、不明の特性、権限の設定はこの形式では保持されません。",
      group_only_greetings: [], creation_date: time, modification_date: time,
    },
  };
}
