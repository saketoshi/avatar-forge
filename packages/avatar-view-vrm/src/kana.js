// Text -> mouth shapes, used when no audio analyser and no phoneme stream is available.
// Each kana becomes one mora with a vowel; kanji and Latin letters are guessed; punctuation is a pause.

const ROWS = {
  aa: "あかさたなはまやらわがざだばぱぁゃゎ",
  ih: "いきしちにひみりぎじぢびぴぃ",
  ou: "うくすつぬふむゆるぐずづぶぷぅゅっゔ",
  ee: "えけせてねへめれげぜでべぺぇ",
  oh: "おこそとのほもよろをごぞどぼぽぉょ",
};
const VOWEL = new Map();
for (const [vowel, chars] of Object.entries(ROWS)) for (const c of chars) VOWEL.set(c, vowel);
const LATIN = { a: "aa", i: "ih", u: "ou", e: "ee", o: "oh", y: "ih" };
const GUESS = ["aa", "ih", "oh", "ee", "ou", "aa", "oh"];
const PAUSE = /[、。,.!?！？…・\s「」『』（）()\n]/;

const toHiragana = (c) => {
  const code = c.charCodeAt(0);
  return code >= 0x30a1 && code <= 0x30f6 ? String.fromCharCode(code - 0x60) : c;
};

/** @returns {{vowel: string|null, weight: number}[]} one entry per mora; vowel null means closed mouth */
export function textToMorae(text) {
  const morae = [];
  let last = "aa";
  for (const raw of text) {
    const c = toHiragana(raw);
    if (PAUSE.test(c)) { morae.push({ vowel: null, weight: /[。.!?！？…\n]/.test(c) ? 2.2 : 1.2 }); continue; }
    if (c === "ー" || c === "〜" || c === "~") { morae.push({ vowel: last, weight: 1 }); continue; }
    if (c === "ん") { morae.push({ vowel: null, weight: 0.8 }); continue; }
    if (c === "っ") { morae.push({ vowel: null, weight: 0.6 }); continue; }
    let vowel = VOWEL.get(c);
    if (vowel) {
      // small ya/yu/yo and small vowels merge into the mora before them
      if ("ゃゅょぁぃぅぇぉゎ".includes(c) && morae.length && morae.at(-1).vowel) morae.at(-1).vowel = vowel;
      else morae.push({ vowel, weight: 1 });
    } else if (/[a-zA-Z]/.test(c)) {
      vowel = LATIN[c.toLowerCase()];
      if (vowel) morae.push({ vowel, weight: 0.8 });
      else continue;
    } else if (/[0-9０-９]/.test(c)) {
      vowel = GUESS[c.charCodeAt(0) % GUESS.length];
      morae.push({ vowel, weight: 1 }, { vowel: "ih", weight: 0.8 });
    } else {
      // kanji and anything else: about two morae each, vowels picked from the character code so it is stable
      const code = c.codePointAt(0);
      vowel = GUESS[code % GUESS.length];
      morae.push({ vowel, weight: 1 }, { vowel: GUESS[(code >> 3) % GUESS.length], weight: 0.9 });
    }
    last = vowel;
  }
  return morae;
}

/** Builds a sampler: (progress 0..1) -> {aa,ih,ou,ee,oh} */
export function createTextVisemes(text) {
  const morae = textToMorae(text);
  if (!morae.length) return () => ({ aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 });
  const total = morae.reduce((sum, m) => sum + m.weight, 0);
  const starts = [];
  let at = 0;
  for (const m of morae) { starts.push(at / total); at += m.weight; }
  starts.push(1);
  return (progress) => {
    const out = { aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 };
    if (progress < 0 || progress >= 1) return out;
    let i = 0;
    while (i < morae.length - 1 && starts[i + 1] <= progress) i++;
    const m = morae[i];
    if (!m.vowel) return out;
    const local = (progress - starts[i]) / (starts[i + 1] - starts[i]);
    // open quickly, hold, close a little before the next mora
    const envelope = Math.min(1, local * 4) * (0.72 + 0.28 * Math.cos(local * Math.PI * 0.9));
    out[m.vowel] = envelope * (m.vowel === "aa" ? 0.85 : 0.75);
    return out;
  };
}
