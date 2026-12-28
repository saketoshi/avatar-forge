// personality-insight output + design.json -> avatar package files. No model is called here: everything creative is in
// design.json, written by the calling AI and shown to the user.
import { createHash, randomUUID } from "node:crypto";
import { characterCard } from "./card.mjs";
import { DOMAINS, FACETS } from "./facets.mjs";
import { renderPortrait } from "./portrait.mjs";
import { portraitPrompt, systemPrompt } from "./prompt.mjs";
import { schemaErrors } from "./schemas.mjs";
import { checkUpstream } from "./upstream.mjs";
import { buildVoice } from "../voice/profile.mjs";

const ILLUSTRATION = "assets/illustration.json";
export const VERSION = "0.1.0";
const LIMITS = { max_input_chars: 500, max_turns: 200 };
const MIME = { json: "application/json", md: "text/markdown", svg: "image/svg+xml" };

export const sha256 = (data) => createHash("sha256").update(data).digest("hex");
export const packageId = (assets) =>
  sha256([...assets].sort((a, b) => (a.path < b.path ? -1 : 1)).map((a) => `${a.path}\0${a.sha256}\n`).join(""));

/** What a claim rests on, from the origins of its evidence. The weakest origin decides, so a guess is never hidden. */
function claim(ids, evidence, subjectKind) {
  const origins = new Set(ids.map((id) => evidence.get(id).origin));
  if (!origins.size) return { provenance: "unknown", basis: "unknown" };
  if (subjectKind === "fictional") {
    const basis = origins.has("assumed") ? "ai_assumed" : origins.has("depicted") ? "source_work" : "user_setting";
    return { provenance: "creative", basis };
  }
  // A judged trait of a real person is always an inference, whatever it was inferred from.
  return { provenance: "inferred", basis: [...origins].every((o) => o === "self_report") ? "self_reported" : "observed" };
}

export function checkDesign(design, profile) {
  const errors = schemaErrors("design", design);
  if (errors.length) return errors;
  if (design.memories && profile.subject.kind !== "fictional") errors.push("memories: a past may be made up only for a fictional character");
  const unknown = new Set(profile.facets.filter((f) => f.tendency === "unknown").map((f) => f.id));
  const ids = new Set();
  for (const topic of design.dialogue.topics) {
    if (ids.has(topic.id)) errors.push(`dialogue.topics: ${topic.id} is used twice`);
    ids.add(topic.id);
    for (const id of topic.facet_ids) {
      if (unknown.has(id)) errors.push(`dialogue.topics.${topic.id}: uses the unknown trait ${id} as personality`);
    }
  }
  return errors;
}

function pendingItems(profile, design) {
  const items = [];
  if (design.name.origin === "ai_proposal") items.push(`名前「${design.name.value ?? "未定"}」`);
  if (design.scenario.origin === "ai_proposal") items.push("場面設定");
  if (design.speech?.origin === "ai_proposal") items.push("話し方の補足");
  if (design.memories?.origin === "ai_proposal") items.push(`この人物の思い出 ${design.memories.items.length}件`);
  if (design.appearance.origin === "ai_proposal") items.push("外見");
  if (design.voice.origin === "ai_proposal") items.push("声");
  if (design.dialogue.origin === "ai_proposal") items.push("会話のセリフ");
  const assumed = profile.evidence.filter((e) => e.origin === "assumed").length;
  if (assumed) items.push(`AIが補った性格の設定 ${assumed}件`);
  return items;
}

/**
 * Returns {files: Map(path -> text), evidence}: the package, and the evidence kept outside of it.
 * Throws with every problem found.
 */
export function buildPackage(profile, design, { approved = false, illustration = null, avatarId = randomUUID(), revision = 1, createdAt = new Date().toISOString() } = {}) {
  const errors = checkUpstream(profile);
  if (!errors.length) errors.push(...checkDesign(design, profile));
  if (errors.length) throw Object.assign(new Error(`The input has problems\n- ${errors.join("\n- ")}`), { errors });

  const evidence = new Map(profile.evidence.map((e) => [e.id, e]));
  const kind = profile.subject.kind;
  const { avatar } = profile;
  const sourced = (items) => items.map(({ evidence_ids, ...item }) => ({ ...item, ...claim(evidence_ids, evidence, kind) }));
  const V = { schema_version: VERSION };
  const persona = {
    ...V,
    character_name: design.name.value,
    name_origin: design.name.origin,
    fictional_or_derived: kind === "self" ? "derived" : "fictional",
    request: kind === "fictional" ? profile.subject.description || null : null,
    summary: profile.summary,
    personality: {
      instrument_reference: profile.instrument_reference,
      method: profile.method,
      domains: Object.entries(DOMAINS).map(([id, label]) => {
        const { tendency, evidence_level } = profile.domains.find((d) => d.id === id);
        return { id, label, tendency, evidence_level };
      }),
      facets: Object.entries(FACETS).map(([id, label]) => {
        const f = profile.facets.find((x) => x.id === id);
        return { id, label, tendency: f.tendency, evidence_level: f.evidence_level, ...claim(f.support_ids, evidence, kind) };
      }),
    },
    core: sourced(avatar.core ?? []),
    tensions: sourced(avatar.tensions ?? []),
    behaviors: sourced(avatar.behaviors),
    expression: avatar.speech_style,
    speech_notes: design.speech?.notes ?? [],
    ...(design.memories && { memories: design.memories.items }),
    not_assessed: ["values", "cognition", "interests", "goals"],
    boundaries: { do_not_portray: avatar.do_not_portray, undecided_facets: avatar.undecided.facet_ids, undecided_other: avatar.undecided.other },
    source_scope: { description: profile.source.description, missing: profile.source.missing },
    limitations: profile.limitations,
    consent: { status: approved ? "approved" : "pending", pending_items: approved ? [] : pendingItems(profile, design) },
  };
  const appearance = { ...V, ...design.appearance };
  const voice = design.voice.provider === "none" ? { ...V, ...design.voice, license: "none", cloned_from_recording: false } : buildVoice(profile, design.voice);
  const dialogue = { ...V, ...design.dialogue };
  const agent = {
    ...V, model: { kind: "scripted", may_use_llm: true }, system_prompt: "generated/system-prompt.md", dialogue: "dialogue.json",
    permissions: { tools: [], network: "none", external_actions: "deny" }, limits: LIMITS,
  };
  const prompt = systemPrompt(persona, design.scenario.text);
  const json = (data) => JSON.stringify(data, null, 2) + "\n";
  const files = new Map([
    ["persona.json", json(persona)],
    ["appearance.json", json(appearance)],
    ["voice.json", json(voice)],
    ["agent.json", json(agent)],
    ["dialogue.json", json(dialogue)],
    ["assets/portrait.svg", renderPortrait(appearance.style, persona.character_name)],
    ["generated/system-prompt.md", prompt],
    ["generated/portrait-prompt.md", portraitPrompt(persona, appearance)],
    ["generated/character-card.json", json(characterCard({ persona, dialogue, scenario: design.scenario.text, prompt, createdAt }))],
  ]);
  if (illustration) files.set(ILLUSTRATION, JSON.stringify(illustration));
  const assets = [...files].map(([path, content]) => ({
    path, mime: MIME[path.split(".").pop()], size: Buffer.byteLength(content), sha256: sha256(content),
    source: `generated by avatar-forge ${VERSION}`, license: path === ILLUSTRATION ? illustration.meta?.license ?? "unknown" : "generated-no-third-party-material",
  }));
  files.set("manifest.json", json({
    ...V, package_id: packageId(assets), avatar_id: avatarId, revision, created_at: createdAt, generator_version: VERSION,
    upstream_version: `personality-insight ${profile.schema_version}`, locale: design.locale, visibility: "private",
    required_capabilities: ["text"], optional_capabilities: voice.provider === "none" ? ["svg"] : ["svg", voice.provider], assets,
  }));
  return { files, evidence: json({ upstream_version: profile.schema_version, subject: profile.subject, evidence: profile.evidence, rejected: profile.rejected, facets: profile.facets }) };
}
