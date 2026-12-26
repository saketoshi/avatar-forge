// Mouth shapes from text (kana -> vowel timeline) or from an AnalyserNode (loudness + rough spectrum).
// This is an approximation for display; it is not phoneme-accurate lip sync.

const ROWS = {
  aa: 'あかさたなはまやらわがざだばぱぁゃゎアカサタナハマヤラワガザダバパァャヮ',
  ih: 'いきしちにひみりゐぎじぢびぴぃイキシチニヒミリヰギジヂビピィ',
  ou: 'うくすつぬふむゆるぐずづぶぷぅゅゔウクスツヌフムユルグズヅブプゥュヴ',
  ee: 'えけせてねへめれゑげぜでべぺぇエケセテネヘメレヱゲゼデベペェ',
  oh: 'おこそとのほもよろをごぞどぼぽぉょオコソトノホモヨロヲゴゾドボポォョ',
};
const VOWEL = new Map();
for (const v in ROWS) for (const ch of ROWS[v]) VOWEL.set(ch, v);
const LABIAL = new Set('まみむめもばびぶべぼぱぴぷぺぽマミムメモバビブベボパピプペポ');
const SMALL = new Set('ぁぃぅぇぉゃゅょゎァィゥェォャュョヮ');
const PAUSE_LONG = new Set('。．.！!？?\n');
const PAUSE_SHORT = new Set('、，,・…「」『』（）() 　');
const FALLBACK = ['aa', 'ih', 'oh', 'ee', 'aa', 'ou', 'oh', 'aa', 'ih', 'ee'];

/**
 * @param {string} text
 * @returns {{units: {v: string|null, w: number, labial: boolean}[], total: number}}
 *   units with relative weights (w); v=null is a closed mouth.
 */
export function textToUnits(text) {
  const units = [];
  let i = 0;
  for (const ch of String(text || '')) {
    i++;
    if (PAUSE_LONG.has(ch)) { units.push({ v: null, w: 3.2, labial: false }); continue; }
    if (PAUSE_SHORT.has(ch)) { units.push({ v: null, w: 1.6, labial: false }); continue; }
    const last = units[units.length - 1];
    if (ch === 'ー' || ch === '〜' || ch === '~') { if (last && last.v) last.w += 0.9; continue; }
    if (ch === 'っ' || ch === 'ッ') { units.push({ v: null, w: 0.7, labial: false }); continue; }
    if (ch === 'ん' || ch === 'ン') { units.push({ v: 'nn', w: 0.9, labial: false }); continue; }
    const v = VOWEL.get(ch);
    if (v) {
      if (SMALL.has(ch) && last && last.v && last.v !== 'nn') { last.v = v; last.w += 0.15; continue; }
      units.push({ v, w: 1, labial: LABIAL.has(ch) });
      continue;
    }
    if (/[0-9A-Za-z０-９Ａ-Ｚａ-ｚ]/.test(ch)) { units.push({ v: FALLBACK[(ch.codePointAt(0) + i) % FALLBACK.length], w: 0.8, labial: false }); continue; }
    if (/\p{Script=Han}/u.test(ch)) {
      // Reading unknown: about two morae per kanji, vowels picked deterministically.
      const c = ch.codePointAt(0);
      units.push({ v: FALLBACK[c % FALLBACK.length], w: 1, labial: false });
      units.push({ v: FALLBACK[(c >> 3) % FALLBACK.length], w: 0.9, labial: false });
    }
  }
  let total = 0;
  for (const u of units) total += u.w;
  return { units, total };
}

const OPEN = { aa: 1, ih: 0.62, ou: 0.6, ee: 0.72, oh: 0.85 };

/** Timeline player: target viseme weights at time t (seconds). */
export class TextLipSync {
  /** @param {string} text @param {number} [durationSec] default ≈ 7.2 morae per second */
  constructor(text, durationSec) {
    const { units, total } = textToUnits(text);
    this.duration = durationSec > 0 ? durationSec : Math.max(0.4, total / 7.2);
    const scale = total > 0 ? this.duration / total : 0;
    this.marks = [];
    let t = 0;
    for (const u of units) {
      this.marks.push({ t0: t, t1: t + u.w * scale, v: u.v, labial: u.labial });
      t += u.w * scale;
    }
    this.index = 0;
  }
  get done() { return false; }
  /** Writes target weights into out ({aa,ih,ou,ee,oh}); returns false when the text is finished. */
  sample(t, out) {
    out.aa = out.ih = out.ou = out.ee = out.oh = 0;
    if (t >= this.duration || this.marks.length === 0) return false;
    while (this.index < this.marks.length - 1 && this.marks[this.index].t1 <= t) this.index++;
    while (this.index > 0 && this.marks[this.index].t0 > t) this.index--;
    const m = this.marks[this.index];
    if (!m.v) return true;
    const p = (t - m.t0) / Math.max(1e-3, m.t1 - m.t0);
    if (m.v === 'nn') { out.ou = 0.12; out.ih = 0.1; return true; }
    // open quickly, relax toward the end of the mora; labials start closed
    let env = Math.sin(Math.min(1, p * 1.25) * Math.PI * 0.5) * (1 - 0.35 * p * p);
    if (m.labial && p < 0.28) env *= p / 0.28 * 0.4;
    out[m.v] = OPEN[m.v] * env;
    return true;
  }
}

/** Loudness-driven mouth from a Web Audio AnalyserNode, with a rough vowel guess from the spectrum. */
export class AnalyserLipSync {
  constructor(analyser) {
    this.analyser = analyser;
    this.time = new Uint8Array(analyser.fftSize);
    this.freq = new Uint8Array(analyser.frequencyBinCount);
    this.gain = 0.06; // running peak for auto gain
    this.level = 0;
  }
  sample(_t, out) {
    const a = this.analyser;
    a.getByteTimeDomainData(this.time);
    let sum = 0;
    for (let i = 0; i < this.time.length; i++) { const v = (this.time[i] - 128) / 128; sum += v * v; }
    const rms = Math.sqrt(sum / this.time.length);
    this.gain = Math.max(rms, this.gain * 0.995, 0.02);
    const level = Math.min(1, Math.max(0, (rms / this.gain - 0.08) / 0.75));
    this.level = level;
    out.aa = out.ih = out.ou = out.ee = out.oh = 0;
    if (level < 0.02) return true;
    a.getByteFrequencyData(this.freq);
    const hz = (a.context ? a.context.sampleRate : 48000) / 2 / this.freq.length;
    const band = (lo, hi) => { let s = 0, n = 0; for (let i = Math.floor(lo / hz); i <= Math.min(this.freq.length - 1, Math.ceil(hi / hz)); i++) { s += this.freq[i]; n++; } return n ? s / n : 0; };
    const low = band(200, 500), mid = band(500, 1200), high = band(1800, 3200);
    const all = low + mid + high + 1e-3;
    const fl = low / all, fm = mid / all, fh = high / all;
    // F1 high (mid band strong) -> あ; strong highs with low F1 -> い/え; mostly lows -> う/お
    const wa = Math.max(0, fm - 0.28) * 2.4;
    const wi = Math.max(0, fh - 0.22) * 2.2 * (fl > fm ? 1 : 0.5);
    const we = Math.max(0, fh - 0.18) * 1.6 * (fm >= fl ? 1 : 0.4);
    const wo = Math.max(0, fl - 0.42) * 1.5 * (fm > 0.25 ? 1 : 0.4);
    const wu = Math.max(0, fl - 0.5) * 1.6 * (fm <= 0.25 ? 1 : 0.3);
    const s = wa + wi + we + wo + wu;
    if (s < 1e-3) { out.aa = level; return true; }
    out.aa = level * (0.35 + 0.65 * wa / s);
    out.ih = level * 0.75 * wi / s;
    out.ee = level * 0.8 * we / s;
    out.oh = level * 0.9 * wo / s;
    out.ou = level * 0.7 * wu / s;
    return true;
  }
}
