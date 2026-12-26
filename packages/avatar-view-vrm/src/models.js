// Which CC0 base model stands in for an appearance. No three.js here, so build scripts can import it.
// The base models fix the hair and clothes shapes; colours come from appearance.json at load time.
const BY_HAIR = { bob: "Vivi", short: "Sakurada_Fumiriya", long: "Sendagaya_Shino", ponytail: "Sendagaya_Shino" };

export const BASE_MODELS = ["Vivi", "Sakurada_Fumiriya", "Sendagaya_Shino"];

/** @param {{hair?: {shape?: string}, vrm?: {model?: string}}} style appearance.style */
export function pickModel(style = {}) {
  return style.vrm?.model ?? BY_HAIR[style.hair?.shape] ?? "Vivi";
}
