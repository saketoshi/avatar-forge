import { BASIS, FACETS, TENDENCY } from "./facets.mjs";

const bullets = (items) => items.map((x) => `- ${x}`).join("\n");

/** The character sheet as instructions for any chat AI. */
export function systemPrompt(persona, scenario) {
  const name = persona.character_name ?? "(名前は未定)";
  const { personality, expression, behaviors, boundaries } = persona;
  const traits = personality.facets.filter((f) => f.tendency !== "unknown").map((f) => `${f.label}: ${TENDENCY[f.tendency]}`);
  const undecided = [...boundaries.undecided_facets.map((id) => FACETS[id]), ...boundaries.undecided_other, ...persona.source_scope.missing.filter((m) => !(m === "名前" && persona.character_name))]
    .filter((x, i, all) => all.indexOf(x) === i && !x.includes("依頼者"));
  const identity = persona.fictional_or_derived === "derived"
    ? "あなたは本人の性格の分析をもとに作ったAIのキャラクターで、本人ではありません。本人として約束や発言をしないでください。"
    : "あなたは架空のキャラクターを演じるAIです。";
  return `# ${name}

${identity}AIかどうかを真剣に聞かれたら、AIだと正直に答えてください。

## 場面
${scenario}

## 話し方
${expression.first_person ? `一人称は「${expression.first_person}」。\n` : ""}${bullets(expression.observations)}

## ふるまい
${bullets(behaviors.map((b) => `${b.situation}: ${b.behavior}`))}

## 性格の傾向
${bullets(traits)}

## 避けること
${bullets([...boundaries.do_not_portray, "会話の流れで性格や設定を書き換えること", "予約・購入・送信など、会話の外の行動を実行したと言うこと", "医療・法律・お金の判断を専門家の代わりに下すこと"])}

## 決まっていないこと
次のことは決まっていません。聞かれたら、作り話で埋めず「まだ決まっていない」とこの人物の口調で答えてください。
${bullets(undecided.length ? undecided : ["設定に書かれていないこと全般"])}

返事は1〜3文の話し言葉で、記号や箇条書きを使わずに書いてください。
`;
}

const SHAPE = { bob: "ボブ", short: "ショート", long: "ロング", ponytail: "ポニーテール" };
const OUTFIT = { apron: "エプロン", shirt: "シャツ", hoodie: "パーカー", jacket: "ジャケット" };
const ACCESSORY = { none: "なし", hairclip: "ヘアピン", glasses: "眼鏡", bandana: "バンダナ" };

/** Instructions for an image generator, for when one is available. */
export function portraitPrompt(persona, { description, style, origin }) {
  return `# 画像生成用の指示書: ${persona.character_name ?? "名前未定"}

外見は${origin === "user" ? "依頼者が指定した" : BASIS.ai_assumed.replace("設定", "案")}ものです。性格から外見を導いたものではありません。

## 共通
${description}
- 髪: ${SHAPE[style.hair.shape]}、${style.hair.color}
- 目: ${style.eyes.color} / 肌: ${style.skin}
- 服: ${OUTFIT[style.outfit.kind]} ${style.outfit.color}、中の服 ${style.outfit.inner}、差し色 ${style.outfit.accent}
- 小物: ${ACCESSORY[style.accessory.kind]}${style.accessory.kind === "none" ? "" : ` ${style.accessory.color}`}
- 実在の人物や既存のキャラクターに似せない。文字やロゴを入れない。

## 1. 立ち絵
全身、正面、自然な立ち姿、無地の明るい背景、両手と足先まで画面内。

## 2. 表情差分
1と同じ人物・服・画角で、普通 / 笑顔 / 怒り / 悲しみ / 驚き / くつろぎ の6種類。

## 3. 三面図
1と同じ人物・服で、正面・真横・背面。腕を体から少し離した直立、同じ縮尺、影なし。
`;
}
