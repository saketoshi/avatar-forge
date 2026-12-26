// How far into a text its listener got when the voice was stopped, so that a conversation can go on from what was heard and
// not from what was written. Whole sentences are exact; the place inside a sentence is an estimate from the time.
import { sentences, speakable } from "./text.mjs";

const ENDS = /[。!?！？\n]+[」』）)"”]*|[\p{Extended_Pictographic}\u{FE0F}\u{200D}\u{1F3FB}-\u{1F3FF}♪♫★☆♡♥]+/gu;
const BREAK = /(?:(?<!\d)[,，]|[,，](?!\d)|[、…‥—―]|\.{2,})+/;

/** Where in `text` each sentence of the plan ends. A sentence whose end cannot be told ends with the next that can. */
export function sentenceEnds(text, english) {
  const total = sentences(speakable(text, english)).length;
  const ends = [];
  for (const { 0: mark, index } of text.matchAll(ENDS)) {
    const at = index + mark.length;
    const done = Math.min(total, sentences(speakable(text.slice(0, at), english)).length);
    while (ends.length < done) ends.push(at);
  }
  while (ends.length < total) ends.push(text.length);
  if (total) ends[total - 1] = text.length;
  return ends;
}

/** The stretches of speech between the pauses of a sentence, as [from, to] in seconds. */
export function stretches(symbols, frames, seconds) {
  const out = [];
  let at = 0, open = null;
  symbols.forEach((symbol, i) => {
    const silent = symbol === "_" || symbol === "?" || symbol === "!" || (symbol.startsWith("<") && symbol !== "<sp>");
    if (silent && open !== null) { out.push([open, at]); open = null; }
    if (!silent && open === null) open = at;
    at += frames[i] * seconds;
  });
  if (open !== null) out.push([open, at]);
  return out;
}

/** About how many beats a character takes to say. */
function beats(char) {
  if (/[ゃゅょぁぃぅぇぉャュョァィゥェォ]/.test(char)) return 0;
  if (/[ぁ-ヿ]/.test(char)) return 1;
  if (/[\p{Script=Han}々]/u.test(char)) return 1.8;
  if (/[\dA-Z０-９Ａ-Ｚ]/.test(char)) return 2;
  return /\p{L}/u.test(char) ? 0.7 : 0;
}

/** How many code units of `piece` are said once `share` (0 to 1) of its time has passed. */
function within(piece, share) {
  // A number or a word in Latin letters is heard whole or not at all.
  const units = (piece.match(/[\d０-９]+(?:[,.，．][\d０-９]+)*|[\p{Script=Latin}]+|[^]/gu) ?? []).map((unit) => [unit, [...unit].reduce((sum, c) => sum + beats(c), 0)]);
  const total = units.reduce((sum, [, n]) => sum + n, 0);
  let said = 0, at = 0, end = 0;
  for (const [unit, n] of units) {
    said += n;
    if (said > share * total + 1e-6) break;
    at += unit.length;
    if (n || /[ゃゅょぁぃぅぇぉャュョァィゥェォ]/.test(unit)) end = at;    // not the marks after the last word
  }
  return end;
}

/** The end in `text` of what was said `t` seconds into the sentence text[start, end) with these `stretches`. */
export function heardTo(text, { start, end, stretches: spoken }, t) {
  if (!spoken?.length || t >= spoken.at(-1)[1]) return end;
  const pieces = [];
  let at = start;
  for (const piece of text.slice(start, end).split(new RegExp(`(${BREAK.source})`))) {
    if ([...piece].some(beats)) pieces.push([at, piece]);
    at += piece.length;
  }
  if (pieces.length === spoken.length) {                // every pause is where a comma is
    const i = spoken.findIndex(([, to]) => t < to), [from, to] = spoken[i], [offset, piece] = pieces[i];
    if (t > from) return offset + within(piece, (t - from) / (to - from)) || start;
    return i ? pieces[i - 1][0] + pieces[i - 1][1].length : start;
  }
  const passed = spoken.reduce((sum, [from, to]) => sum + Math.max(0, Math.min(t, to) - from), 0);
  return start + within(text.slice(start, end), passed / spoken.reduce((sum, [from, to]) => sum + to - from, 0));
}
