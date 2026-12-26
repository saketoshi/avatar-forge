// personality-insight's JSON -> voice.json. Which voice a character has is made up, not found in the personality, so the
// result says `origin: "ai_proposal"` unless a person chose it. Unknown facets change nothing.
import { VOICES } from "./voices.mjs";

const LEVEL = { high: 1, somewhat_high: 0.6, mixed: 0, somewhat_low: -0.6, low: -1 };
const round = (x) => Math.round(x * 100) / 100;
const RULES = [   // [what it moves, by how much at "high", from which facets]
  ["speed", 0.09, ["E4"]], ["speed", 0.04, ["E3"]], ["speed", -0.05, ["C6"]],
  ["pitch", 0.04, ["E6"]], ["range", 0.14, ["E6"]], ["range", 0.08, ["O3"]], ["range", -0.08, ["N4"]],
  ["pause", 0.12, ["C6"]], ["pause", 0.14, ["N1"]], ["pause", -0.12, ["E4"]], ["gain", 0.04, ["E3"]], ["gain", -0.03, ["N4"]],
  ["expressiveness", 0.22, ["E6"]], ["expressiveness", 0.2, ["O3"]],
];

export function dialectOf(personality) {
  const style = personality.avatar?.speech_style;
  const text = JSON.stringify([personality.subject?.description, style?.observations]);
  return /関西|大阪|京都|神戸/.test(text ?? "") ? "kansai" : "standard";
}

/** `choice`: {voice_id, speed, dialect, origin, note}, whatever the design decided. */
export function buildVoice(personality, choice = {}) {
  const level = new Map((personality.facets ?? []).map((f) => [f.id, LEVEL[f.tendency]]));
  const delivery = { pitch: 0, range: 1, pause: 1, gain: 1, expressiveness: 1 };
  let speed = 1;
  const basis = new Set();
  for (const [key, amount, facets] of RULES) for (const id of facets) {
    const value = level.get(id);
    if (!value) continue;
    basis.add(id);
    if (key === "speed") speed += amount * value; else delivery[key] += amount * value;
  }
  // The voice whose manner is nearest, when nobody chose one.
  const lively = ["E1", "E4", "E6"].reduce((sum, id) => sum + (level.get(id) ?? 0), 0) / 3;
  const gentle = ["A3", "A6", "N1"].reduce((sum, id) => sum + (level.get(id) ?? 0), 0) / 3;
  const near = (v) => (v.lively - lively) ** 2 + (v.gentle - gentle) ** 2;
  const chosen = VOICES.find((v) => v.id === choice.voice_id) ?? [...VOICES].sort((a, b) => near(a) - near(b))[0];
  return {
    schema_version: "0.1.0", origin: choice.origin ?? "ai_proposal", provider: "chibi-tts", voice_id: chosen.id,
    speed: round(choice.speed ?? speed), dialect: choice.dialect ?? dialectOf(personality),
    delivery: Object.fromEntries(Object.entries(delivery).map(([key, value]) => [key, round(value)])),
    basis_facet_ids: [...basis].sort(), note: choice.note ?? chosen.description, license: chosen.license, credit: chosen.credit, cloned_from_recording: false,
  };
}
