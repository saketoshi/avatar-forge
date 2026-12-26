// Open JTalk's words -> what chibi-tts reads: phones with a pitch value each, in the Kansai accent. The standard one
// is read by chibi-yomi, which chibi-tts learned from; `dialect: "standard"` here is for comparing.
import { layer1 } from "chibi-runtime/tts";
import { kansaiPhrase } from "./kansai.mjs";

const MORA_ENDS = new Set(["a", "i", "u", "e", "o", "N", "cl"]);
const PHONE = /^[a-zN]+$/;
const LOW = 1, HIGH = 2, FALL = 3;
// テェ in 手ぇ is two moras: a small vowel after a kana that ends in the same vowel is a full one.
const FULL = { ァ: [/([アカサタナハマヤラワガザダバパャ])ァ/g, "$1ア"], ィ: [/([イキシチニヒミリギジビピ])ィ/g, "$1イ"], ゥ: [/([ウクスツヌフムユルグズブプュ])ゥ/g, "$1ウ"], ェ: [/([エケセテネヘメレゲゼデベペ])ェ/g, "$1エ"], ォ: [/([オコソトノホモヨロゴゾドボポョ])ォ/g, "$1オ"] };
const kana = (word) => Object.entries(FULL).reduce((text, [small, [from, to]]) => text.includes(small) ? text.replace(from, to) : text, word.pron.replace(/[^ァ-ヺー]/g, ""));
export const moraCount = (text) => [...text].filter((c) => !"ァィゥェォャュョヮ".includes(c)).length;

/** The accent of a loanword the dictionary does not have: it falls after the third mora from the end, or one earlier where that is ン, ッ or ー. */
function loanwordAccent(text) {
  const moras = text.match(/[ァ-ヺー][ァィゥェォャュョヮ]?/g) ?? [];
  let at = Math.max(1, moras.length - 2);
  while (at > 1 && /[ンッー]/.test(moras[at - 1])) at -= 1;
  return at;
}

/** Open JTalk cuts a katakana word it does not know into pieces (ジャ|バ|スクリプト), and two that stand
 * together (スマートフォン|アプリ) are said as one: one word again. */
export function joinKatakana(words) {
  const out = [];
  for (let i = 0; i < words.length;) {
    let end = i;
    while (end < words.length && /^[ァ-ヺー]+$/.test(words[end].string)) end += 1;
    const run = words.slice(i, end);
    if (run.length && run.length + (run[0].pos === "フィラー") > 1 && run.some((w, j) => w.pos === "フィラー" || w.pos.startsWith("助") || (j > 0 && w.chain_flag !== 1)) && run.map((w) => w.string).join("") !== "ー") {
      const string = run.map((w) => w.string).join("");
      out.push({ ...run[0], string, orig: string, pron: string, pos: "名詞", pos_group1: "一般", acc: loanwordAccent(string), mora_size: moraCount(string), chain_flag: 0 });
      i = end;
    } else {
      out.push(...(run.length ? run : [words[i]]));
      i = Math.max(end, i + 1);
    }
  }
  return out;
}

/** The accent phrases of a sentence: {words, kana, pause}, `pause` where punctuation follows. */
export function phrases(words) {
  const out = [];
  for (const word of joinKatakana(words)) {
    // 字ぃ: a small vowel that is a word of its own is a full mora.
    const text = kana(word).replace(/^[ァィゥェォ]/, (c) => String.fromCharCode(c.charCodeAt(0) + 1));
    if (!text) {
      if (/[「」『』（）()]/.test(word.string)) continue;     // quotation marks are not heard
      if (out.length) out[out.length - 1].pause = true;
      continue;
    }
    // A phrase does not start with ン, ッ or ー, which the dictionary does to 〜してはるん.
    const chain = (word.chain_flag === 1 || /^[ンッー]/.test(text) || /^[ぁぃぅぇぉ]/.test(word.string) || word.pos === "助詞" || word.pos === "助動詞") && out.length > 0 && !out[out.length - 1].pause;
    if (!chain) out.push({ words: [], kana: "", pause: false });
    const phrase = out[out.length - 1];
    phrase.words.push({ ...word, moras: moraCount(text), chain });
    phrase.kana += text;
  }
  return out;
}

/** One letter per mora of a phrase, H or L, with "!" where the pitch falls after the last mora. */
export function pattern(phrase, dialect) {
  const n = moraCount(phrase.kana), nucleus = phrase.words[0].acc;
  if (dialect === "kansai") return kansaiPhrase(phrase.words, nucleus);
  if (nucleus === 1) return n === 1 ? "H!" : "H" + "L".repeat(n - 1);
  if (nucleus <= 0 || nucleus > n) return n === 1 ? "L" : "L" + "H".repeat(n - 1);
  return "L" + "H".repeat(nucleus - 1) + (nucleus === n ? "!" : "L".repeat(n - nucleus));
}

/** A reader for chibi-runtime's Speaker. `dialect` is "standard" or "kansai". */
export class Reader {
  constructor(openjtalk) {
    this.openjtalk = openjtalk;
    this.dialect = "kansai";
  }

  /** [{kana, pattern, pause}], for showing and testing what is read. */
  read(sentence) {
    return phrases(this.openjtalk.words(sentence)).map((phrase) => ({ kana: phrase.kana, pattern: pattern(phrase, this.dialect), pause: phrase.pause }));
  }

  read_layer1(sentence) {
    const parts = this.read(sentence);
    if (!parts.length) return { symbols: [], pitch: [] };
    const text = parts.map((p, i) => p.kana + (i + 1 === parts.length ? "" : p.pause ? "_" : "/")).join("");
    const { symbols, pitch } = layer1(text, { sentence });
    const marks = parts.flatMap((p) => {
      const letters = [...p.pattern.replace("!", "")];
      return letters.map((c, i) => c === "L" ? LOW : (letters[i + 1] ?? (p.pattern.endsWith("!") ? "L" : "H")) === "L" ? FALL : HIGH);
    });
    let mora = 0;
    symbols.forEach((symbol, i) => {
      if (!PHONE.test(symbol)) return;
      pitch[i] = marks[mora] ?? LOW;     // a spelling the rules do not foresee is still spoken
      if (MORA_ENDS.has(symbol)) mora += 1;
    });
    return { symbols, pitch };
  }
}
