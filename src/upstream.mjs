// The input contract with personality-insight: accepts only the version lines tested here, and rejects a profile whose
// evidence links or unknowns do not hold together, before anything is built from it.
import { DOMAINS, FACETS } from "./facets.mjs";
import { schemaErrors } from "./schemas.mjs";

export const SUPPORTED_UPSTREAM = ["0.3", "0.4"];

export function checkUpstream(profile) {
  if (!SUPPORTED_UPSTREAM.some((v) => new RegExp(`^${v.replace(".", "\\.")}\\.\\d+$`).test(profile?.schema_version))) {
    return [`version ${profile?.schema_version ?? "(none)"} of personality-insight is not supported. Supported: ${SUPPORTED_UPSTREAM.map((v) => `${v}.x`).join(", ")}`];
  }
  const errors = schemaErrors("upstream-personality-insight", profile);
  if (errors.length) return errors;

  const missing = (all, list) => Object.keys(all).filter((id) => list.filter((x) => x.id === id).length !== 1);
  for (const id of missing(FACETS, profile.facets)) errors.push(`facets: ${id} does not appear exactly once`);
  for (const id of missing(DOMAINS, profile.domains)) errors.push(`domains: ${id} does not appear exactly once`);

  const evidence = new Set(profile.evidence.map((e) => e.id));
  const known = (ids, where) => {
    for (const id of ids) if (!evidence.has(id)) errors.push(`${where}: evidence ${id} is missing`);
  };
  for (const f of profile.facets) {
    known([...f.support_ids, ...f.counter_ids], f.id);
    if ((f.tendency === "unknown") !== (f.evidence_level === "none")) errors.push(`${f.id}: \"unknown\" and the evidence level none do not go together`);
    if (f.tendency !== "unknown" && !f.support_ids.length) errors.push(`${f.id}: has a judgment but no evidence`);
  }
  if (profile.facets.find((f) => f.id === "O6")?.tendency !== "unknown") errors.push("O6: must always be unknown, because it includes political content");

  const unknown = new Set(profile.facets.filter((f) => f.tendency === "unknown").map((f) => f.id));
  for (const part of ["core", "tensions", "behaviors"]) {
    for (const [i, b] of (profile.avatar?.[part] ?? []).entries()) {
      known(b.evidence_ids, `${part}[${i}]`);
      for (const id of b.facet_ids ?? []) if (unknown.has(id)) errors.push(`${part}[${i}]: uses the unknown trait ${id}`);
    }
  }
  if (!profile.avatar) errors.push("avatar: the output for avatars is missing. Run personality-insight for an avatar");
  if (profile.subject.kind === "self") {
    for (const e of profile.evidence) {
      if (["assumed", "setting", "depicted"].includes(e.origin)) errors.push(`${e.id}: guesses or fiction (${e.origin}) are mixed into the person's own personality`);
    }
  }
  return errors;
}
