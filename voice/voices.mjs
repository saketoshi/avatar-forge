// The voices to choose from. `lively` and `gentle` (-1 to 1) are how they were designed to sound, for matching only.
const BASE = "Apache-2.0 (code and weights: simulacra-inc/chibi-tts)";
const ADDED = "Apache-2.0 (chibi-tts, fine-tuned here); teacher speech by Irodori-TTS v5 (MIT)";
export const VOICES = [
  { id: "haru", description: "明るく元気で、よく通る高めの声。", lively: 0.8, gentle: 0.1, license: ADDED, credit: "chibi-tts / Irodori-TTS" },
  { id: "shizu", description: "落ち着いた低めの、やや乾いた声。", lively: -0.8, gentle: -0.4, license: ADDED, credit: "chibi-tts / Irodori-TTS" },
  { id: "nagomi", description: "やわらかく控えめで、少し息の混じった声。", lively: -0.3, gentle: 0.8, license: ADDED, credit: "chibi-tts / Irodori-TTS" },
  { id: "mofu", description: "人形やマスコットに合う、高く丸い、やさしくかわいい声。", lively: 0.6, gentle: 0.7, license: ADDED, credit: "chibi-tts / Irodori-TTS" },
  { id: "sora", description: "リアルな人間に合う、落ち着いて聞き取りやすい、自然な大人の女性の声。", lively: 0.1, gentle: 0.4, license: ADDED, credit: "chibi-tts / Irodori-TTS" },
  { id: "yamato", description: "標準の低い声。", lively: 0, gentle: 0, license: BASE, credit: "chibi-tts" },
  { id: "mio", description: "標準の高い声。", lively: 0.3, gentle: 0.3, license: BASE, credit: "chibi-tts" },
];
