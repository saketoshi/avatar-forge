// The 30 facets and five domains of personality-insight, with the Japanese labels its SKILL.md uses.
export const FACETS = {
  N1: "不安", N2: "怒り", N3: "抑うつ", N4: "自意識", N5: "衝動の抑えにくさ", N6: "ストレスへの弱さ",
  E1: "親しみやすさ", E2: "群居性", E3: "自己主張", E4: "活動性", E5: "刺激希求", E6: "陽気さ",
  O1: "想像力", O2: "芸術的関心", O3: "感情への気づき", O4: "新しさへの志向", O5: "知的関心", O6: "価値観の柔軟さ",
  A1: "信頼", A2: "率直さ", A3: "利他性", A4: "協力", A5: "謙虚さ", A6: "思いやり",
  C1: "自己効力感", C2: "整頓", C3: "義務感", C4: "達成志向", C5: "自己統制", C6: "慎重さ",
};
export const DOMAINS = { N: "神経症傾向", E: "外向性", O: "開放性", A: "協調性", C: "誠実性" };
export const TENDENCY = {
  high: "高い", somewhat_high: "やや高い", mixed: "混在", somewhat_low: "やや低い", low: "低い", unknown: "不明",
};
// Where a claim comes from, in words a reader can act on.
export const BASIS = {
  user_setting: "指定された設定", source_work: "原作の描写", ai_assumed: "AIが補った仮の設定",
  self_reported: "本人の申告", observed: "本人の言葉からの観察", unknown: "不明",
};
