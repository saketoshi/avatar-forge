// The voices to choose from. `lively` and `gentle` (-1 to 1) are how they were designed to sound, for matching only; a voice
// without them is used only when named. `range` is how far its pitch moves.
const BASE = "Apache-2.0 (code and weights: simulacra-inc/chibi-tts)";
const ADDED = "Apache-2.0 (chibi-tts, fine-tuned here); teacher speech by Irodori-TTS v5 (MIT)";
export const VOICES = [
  { id: "haru", description: "明るく元気で、よく通る高めの声。", lively: 0.8, gentle: 0.1, license: ADDED, credit: "chibi-tts / Irodori-TTS" },
  { id: "shizu", description: "落ち着いた低めの、やや乾いた声。", lively: -0.8, gentle: -0.4, license: ADDED, credit: "chibi-tts / Irodori-TTS" },
  { id: "nagomi", description: "やわらかく控えめで、少し息の混じった声。", lively: -0.3, gentle: 0.8, license: ADDED, credit: "chibi-tts / Irodori-TTS" },
  { id: "mofu", description: "人形やマスコットに合う、高く丸い、やさしくかわいい声。", lively: 0.6, gentle: 0.7, license: ADDED, credit: "chibi-tts / Irodori-TTS" },
  { id: "sora", description: "リアルな人間に合う、落ち着いて聞き取りやすい、自然な大人の女性の声。", lively: 0.1, gentle: 0.4, license: ADDED, credit: "chibi-tts / Irodori-TTS" },
  { id: "yamato", description: "ややしっかりした、標準の男性の声。", lively: 0, gentle: 0, license: BASE, credit: "chibi-tts" },
  { id: "mio", description: "とても高い、アニメ調の声。", license: BASE, credit: "chibi-tts" },
  // For a certain age or kind of character.
  { id: "kota", description: "元気な小学生の男の子の声。", license: ADDED, credit: "chibi-tts / Irodori-TTS" },
  { id: "nene", description: "しっかりした小学生の女の子の、澄んだ高い声。", license: ADDED, credit: "chibi-tts / Irodori-TTS" },
  { id: "ren", description: "声変わりしたばかりの少年の、少しこもった声。", license: ADDED, credit: "chibi-tts / Irodori-TTS" },
  { id: "sou", description: "力の抜けた、のんびりした若い男性の声。", license: ADDED, credit: "chibi-tts / Irodori-TTS" },
  { id: "takeru", description: "張りがあってよく通る、熱血な若い男性の声。", license: ADDED, credit: "chibi-tts / Irodori-TTS" },
  { id: "yuu", description: "穏やかでやさしい三十代の男性の声。", license: ADDED, credit: "chibi-tts / Irodori-TTS" },
  { id: "tatsu", description: "しゃがれて凄みのある、ぶっきらぼうな中年の男性の声。", license: ADDED, credit: "chibi-tts / Irodori-TTS" },
  { id: "kazuo", description: "腰の低い、落ち着いた中年の男性の声。", license: ADDED, credit: "chibi-tts / Irodori-TTS" },
  { id: "genzo", description: "とても低く太い、渋い男性の声。", license: ADDED, credit: "chibi-tts / Irodori-TTS" },
  { id: "kaiji", description: "陽気で豪快な、よく響く年配の男性の声。", license: ADDED, credit: "chibi-tts / Irodori-TTS" },
  { id: "souji", description: "しわがれた、穏やかなおじいさんの声。", license: ADDED, credit: "chibi-tts / Irodori-TTS" },
  { id: "yoshi", description: "威勢のいい、張りのある中年の女性の声。", license: ADDED, credit: "chibi-tts / Irodori-TTS" },
  { id: "rin", description: "きっぱりした、低めで落ち着いた三十代の女性の声。", license: ADDED, credit: "chibi-tts / Irodori-TTS" },
  { id: "toki", description: "少しハスキーで気取らない、低めの五十代の女性の声。", license: ADDED, credit: "chibi-tts / Irodori-TTS" },
  { id: "aya", description: "上品でやわらかい、六十代の女性の声。", license: ADDED, credit: "chibi-tts / Irodori-TTS" },
  { id: "kiku", description: "しわがれた、おばあさんの声。", license: ADDED, credit: "chibi-tts / Irodori-TTS" },
  { id: "robo", description: "抑揚が平らな、明るいロボットの声。", range: 0.4, license: ADDED, credit: "chibi-tts / Irodori-TTS" },
];
