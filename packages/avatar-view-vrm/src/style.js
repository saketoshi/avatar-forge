// Turns a persona's facets into how the body moves. No three.js here, so build scripts and tests can import it.
// Unknown facets count as the middle: nothing is read into what nobody decided.
const SCORE = { high: 1, somewhat_high: 0.5, somewhat_low: -0.5, low: -1 };
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export const NEUTRAL_MOTION = { energy: 1, tempo: 1, talk: 0.6, gazeDown: 0, blinkRate: 1, expressiveness: 0.9 };

/**
 * @param {{personality?: {facets?: {id: string, tendency: string}[]}}} persona
 * @returns {{energy:number, tempo:number, talk:number, gazeDown:number, blinkRate:number}}
 *   energy: size of idle and speech movement; tempo: speed; talk: hand movement while speaking;
 *   gazeDown: how often the eyes drop away; blinkRate: blinks per unit time;
 *   expressiveness: how far the face goes for the same feeling (a reserved character smiles with a closed mouth)
 */
export function motionFromPersona(persona) {
  const facets = new Map((persona?.personality?.facets ?? []).map((f) => [f.id, SCORE[f.tendency] ?? 0]));
  const mean = (...ids) => ids.reduce((sum, id) => sum + (facets.get(id) ?? 0), 0) / ids.length;
  return {
    energy: clamp(1 + 0.45 * mean("E4", "E6", "E1"), 0.5, 1.45),
    tempo: clamp(1 + 0.22 * mean("E4", "E5"), 0.78, 1.22),
    talk: clamp(0.6 + 0.5 * mean("E3", "E6", "E1"), 0.1, 1),
    gazeDown: clamp(0.45 * mean("N1", "N4") - 0.25 * mean("E3"), 0, 0.6),
    blinkRate: clamp(1 + 0.35 * mean("N1", "N6"), 0.7, 1.4),
    expressiveness: clamp(0.9 + 0.4 * mean("E6", "E1", "E2"), 0.5, 1),
  };
}
