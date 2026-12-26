# Avatar Forge — development plan and instructions for implementers

- Version: 0.1 / 2026-12-26
- Status: design proposal, not implemented. Implementers survey and verify, then decide on adoption in ADRs.
- Recommended public repository: `saketoshi/avatar-forge` (name is provisional)
- Upstream: https://github.com/saketoshi/personality-insight

## 1. Purpose and non-goals

Build an OSS foundation that takes as input a personality analysis obtained from the AI a user normally uses, generates a character's setting, images, body, voice and a runnable avatar agent, and carries it to different execution environments. The first value is "seeing yourself, as an AI sees you, made concrete as a character, and being able to talk with it". Later, verify that agents branched from the same initial personality change through experience, reflection and exchange with others.

Extraction of personality, creation, execution and growth are separated. The classification of IPIP-NEO-120 is part of a personality, and estimates from conversation are not a psychological test. We do not claim that looks and voice can be derived scientifically from personality. A complete copy of the person, reproduction of consciousness, clinical diagnosis, profiling others without permission and automatically acquiring power of representation are out of scope. At this stage, a full implementation of social simulation is out of scope too.

## 2. Design principles

1. **Skill-first / MCP-optional:** If the user's AI has access to the history, extraction is done inside that AI. The parent SKILL defines procedures, deliverables and criteria. MCP provides execution functions such as images, voice, 3D and storage. Automatic calling of child SKILLs is not guaranteed in every client, so consider relative references from the parent SKILL, explicit loading and single-file distribution.
2. **Portable:** Separate personality from execution environment, and exchange them through versioned JSON, standard assets and adapters. Do not bring dependence on a particular LLM or image generation service into the core.
3. **Local-first:** The first demo centers on the browser. For voice, verify local execution of the chibi series first. The LLM is selectable (mock, external API, local). Fully offline can be claimed only after models and so on have been fetched in advance.
4. **Provenance:** Distinguish observation, the person's self-report, estimate and creation. Do not fill in unknowns on your own. State creative additions to the personality explicitly and get approval.
5. **Security:** The generated agent is not the person, and having no permissions is the default. External actions are kept independent of personality expression. External operations require explicit delegation and a policy check at run time.
6. **Reuse first:** Compare small PoCs of candidate OSS and avoid reimplementing equivalent functions. Check the terms of code, models and assets separately.

## 3. Assumed architecture

```mermaid
flowchart TD
  A[Conversation history inside the user's AI] --> B[personality-insight / extraction SKILL]
  B --> C[Persona Profile of observations and estimates]
  C --> D[avatar-builder parent SKILL]
  D --> E[Creative setting, confirmation by the person]
  E --> F[Avatar package]
  D --> G[Generation tools / optional MCP]
  G --> F
  F --> H[Web Viewer / Agent Runtime]
  H --> I[Experience, reflection, state update]
  I --> H
  F --> J[Export to another runtime]
```

The parent SKILL detects capabilities. If there is no image generation tool, it outputs prompts and instructions for a design sheet. If there is no 3D generation, it selects an existing VRM whose rights have been checked, or leaves it ungenerated. Without MCP and without a GPU, it must still be possible to complete generation of a text conversation agent package. If there is no execution environment and assets, do not report that "it ran".

### 3.1 Composition and responsibilities

| Layer | Responsibility | First implementation |
|---|---|---|
| Extraction | Extract personality, values, thinking, language expression and interests | Link to the upstream SKILL, synthetic fixtures |
| Authoring | Creative setting, confirmation, instructions for generating material, agent definition | Parent SKILL, templates |
| Format | Schema, manifest, asset references, version management | JSON Schema + validator |
| Generation | Images, voice, models, skeletons | Provider interface, existing tools, MCP later |
| Runtime | Dialogue, state, expressions, voice, memory | Small web demo, CLI |
| Evolution | Change from experience, branching, reproducibility | From Phase 5 |

### 3.2 Proposed repository layout (implementers may adjust)

```text
avatar-forge/
  README.md / README.ja.md
  docs/{IMPLEMENTATION_PLAN.md,OSS_RESEARCH.md,adr/}
  skills/avatar-builder/{SKILL.md,references/}
  skills/{values-insight,cognitive-insight,expression-insight,avatar-designer,avatar-agent-builder}/
  schemas/{manifest,persona,appearance,voice,agent,state,event}.schema.json
  packages/{core,validator,compiler,adapters}/
  apps/{web,cli}/
  mcp-server/                         # from Phase 3
  runtime/{memory,cognition,evolution}/ # from Phase 5
  examples/synthetic-avatar/
  tests/{contract,integration,security,evaluation}/
```

The upstream personality-insight is run independently. To avoid divergence through copying, fix the compatible version and input contract, and check for regressions with fixtures when updating. The choice among automatic download, submodule and vendoring is decided in an ADR. Git operations are not required of users of the SKILL alone.

## 4. Proposed common format (highest-priority deliverable)

An Avatar Package is a directory or ZIP. The first version adopts JSON Schema 2020-12 as a candidate. Example:

```text
my-avatar/
  manifest.json
  persona.json                 # personality expression needed to run (minimized for publication)
  appearance.json              # creative setting, colors, style
  voice.json                   # provider, voice ID, permission to use (no raw recordings)
  agent.yaml                   # rules of behavior, model to run, tool permission settings
  assets/portrait.webp
  assets/avatar.vrm            # optional
  generated/system-prompt.md
  generated/character-card.json # optional
  generated/run.mjs            # optional, run after approval
```

The private area is a separate package: `evidence.json`, `memory.json`, `state.json`, `events.jsonl`, voice recordings and so on. It must not get into a public export. As a rule, do not keep raw logs, secrets, authentication tokens or evidence that identifies an individual. The user explicitly approves what is exported.

Requirements for `manifest.json`: schema_version, package_id, avatar_id, revision, created_at, generator_version, upstream_version, locale, asset entries (relative path, MIME, size, SHA-256, source/license/rights), required/optional capabilities, visibility. Forbid or limit path traversal, ZIP bombs and automatic fetching of external URIs.

Requirements for `persona.json`: character_name, fictional_or_derived, personality (keeping the upstream 5 factors and 30 traits, unknown and evidence_level), values, cognition, expression, interests, goals, boundaries, source_scope, field provenance, consent status. Give each claim `observed | self_reported | inferred | creative | unknown` and, where needed, a private reference ID for its evidence. The evidence level of an estimate is not statistical confidence. Do not invent psychological meaning for numbers. Handle personality separately from knowledge, long-term goals and temporary state.

`agent.yaml`: model, conversation template, references to knowledge and memory, available tools, permissions and network, budget, stopping conditions. The default is no tools and no external operations. The content of a generated prompt cannot widen permissions.

`state.json`: runtime_id, persona_revision, current_goals, temporary_affect (a state for performance), short_term_context, memory_refs, updated_at. `events.jsonl`: event_id, parent_revision, type, timestamp, source, delta, rationale, policy_version, model_version, result. The initial package is immutable, and branches, updates and rollbacks are handled as separate revisions.

## 5. Agent generation and runtime

Flow of the parent SKILL: detect capabilities → load the output of personality-insight (extract if missing) → extract additional elements of personality → state unobserved areas → propose a creative setting → user approval → generate the package → check schema/rights/safety → optionally run a demo.

First products: a structured persona, image generation prompts, actual images (if available), a system prompt, output compatible with Character Card V3, and settings to run in the CLI/browser. Rather than having the LLM write arbitrary code each time, give priority to generating settings for a reviewed common runtime. Treat script generation as a thin wrapper around it, and pin dependencies. Candidate implementation languages: TypeScript + Vite, JSON Schema validation, and Python limited to adapters for generation. The adoption decision is in Phase 0.

Input to the agent is personality, conversation, environment events and memory. Output is typed `utterance`, `expression`, `gesture`, `action_proposal` and so on. Do not connect the model's free text directly to external operations. On an error, keep the state and retry or stop. The first demo must have a mock conversation with a synthetic persona and no external API. Do not embed an LLM API key in static distributions.

## 6. Voice and avatar display (chibi as candidate)

### 6.1 Main PoC for Japanese voice

Developer's article of 2026-12-19: https://nyosegawa.com/posts/chibi-tts-and-chibi-yomi/ . It combines chibi-tts (int4 3.1 MB) and chibi-yomi (6.8 MB) in WASM. Output is 24kHz, with RTFx 57–61 in the developer's single-thread measurement in Chrome on an Apple M5. The article states that code and weights are both Apache-2.0. These are reference values and have not been measured in this project. The first fetch of the models uses the network. Even if processing of the text is local, conversation data goes to the LLM if an external LLM is used.

- https://github.com/simulacra-inc/chibi-runtime (Rust/WASM, npm)
- https://github.com/simulacra-inc/chibi-tts / https://github.com/simulacra-inc/chibi-yomi
- https://github.com/simulacra-inc/chibi-asr / https://github.com/simulacra-inc/chibi-llm
- Developer's article on ASR: https://nyosegawa.com/posts/chibi-asr/
- Demo for comparison: https://animyu.app/demo/ (another company's product, design reference only)

```mermaid
flowchart LR
  A[Mic] --> B[VAD / chibi-asr]
  B --> C[Agent Runtime / LLM Adapter]
  C --> D[chibi-yomi + chibi-tts Worker]
  D --> E[Web Audio]
  E --> F[VRM lip sync / 2D animation]
  C --> F
```

Phase 1 may be reading aloud only. In Phase 2 implement push-to-talk and cancel, order of utterances, stopping on interruption, microphone permission and text fallback. Run models in a Web Worker, separate from the UI thread. Pin the revision/hash of models and check the licenses of what is distributed. Measure support, memory, battery and startup time on iOS Safari/Android Chrome/PC Chrome. Verify offline with models already fetched and external communication cut off. If phoneme timestamps are not available, use simple lip sync from volume, and distinguish it from accurate mouth-shape sync.

chibi-llm is a small model (derived from llm-jp-3-150m-instruct3), so do not expect advanced reasoning or tool selection; compare it for light conversation and as a replacement for the mock. Keep switching between cloud and local LLMs. If expressiveness of the voice becomes a problem, compare irodori-cpu and others in the same article. Adding a voice from a 10–30 second recording needs separate training. Verify it only after preparing explicit consent from the person or a legitimate rights holder, the scope of use and a deletion policy. Imitating a voice without permission is forbidden. Use the standard voices at first.

### 6.2 Step-by-step implementation of images and 3D

1. Images: style, clothes, colors, prompts for standing pose, expression variants and three-view sheets, existing image generation tools. Check consistency between results and the setting.
2. 2D: image + blinking and simple lip movement. First achieve being enjoyable in a minimal display environment.
3. 3D: load a VRM 1.0 model whose rights have been checked, and implement camera, gaze, expressions, lip movement and idle motion. Compare with three-vrm as first candidate.
4. Automatic generation: image → 3D such as TRELLIS.2 / Hunyuan3D generates shape and texture. Humanoid rig, weights, expression blendshapes, VRM conversion and validation are separate steps. Not a mandatory condition of the MVP. GPU-dependent processing is assumed to go through MCP/jobs.

## 7. MCP design (later; a PoC decides whether it is needed)

MCP is a wrapper for processing used by the parent SKILL. Distribution of the SKILL and MCP execution are separate contracts, and the same deliverables must be possible with or without MCP.

| Proposed tool | Input | Output |
|---|---|---|
| validate_package | package ref, schema version | errors, warnings, coverage |
| generate_portrait | approved creative brief, provider | asset ref, metadata, provenance |
| generate_mesh | image ref, settings | job_id |
| get_job | job_id | status, progress, result/error |
| cancel_job | job_id | status |
| rig_and_export_vrm | mesh ref, rig config | job_id / VRM ref |
| synthesize_voice | text, approved voice_id | audio ref, sample rate |
| export_package | avatar_id, revision, visibility | artifact ref, manifest |

Jobs have an idempotency key, timeout, cancel, limits and an audit ID. Show the rights and cost of material and what is sent outside before running. Do not embed large binaries directly in prompts; return artifact references with permissions. Add create/update/run/stop when a registry/execution management becomes necessary. Normal playback of chibi in the browser need not go through MCP. Avoid duplicate wrapper implementations if existing tools can be reused safely.

## 8. Growth of personality, Parallel Self (research phase)

Separate initial personality and long-term values, short-term state, memory of experience and knowledge updates. Environment event → perception → emotion/thought → candidate actions → evaluation of constraints → action → memory of the result → reflection. It does not only react: starting from environment events and plans it makes candidates for its own utterances, but these are limited by cost, frequency and consent.

Record for update candidates the event IDs they are based on, the reason for the change, alternative interpretations, before and after, and the review result. Do not rewrite the base personality from a single conversation. Define thresholds, update frequency and rollback for changes, and do not mix up the profile derived from the person with growth on the side of the created agent. Fork the initial personality and play fixed scenarios in different synthetic environments. Compare differences in personality, behavior and memory quantitatively and qualitatively. For reproducibility, save model settings, seed (where supported) and the environment event log, and report nondeterminism. Do not claim consciousness or equivalence to humans.

## 9. Implementation roadmap and acceptance conditions

| Phase | Deliverables | Exit criteria |
|---|---|---|
| 0: survey/design | ADRs, verification of candidate OSS, dependency and license table, upstream input contract | Review of proposals to reuse existing implementations and comparison results, unverified items, reasons for adoption or rejection, threat model |
| 1: Skill + Package | Parent SKILL, schema, validator, synthetic fixtures, image prompts, agent settings, CLI/simple web, chibi TTS PoC | Upstream output → package → dialogue is reproducible. Unknown kept, mock without external API, explanations in Japanese and English. TTS verified in supported browsers, with fallback to text on failure |
| 2: Avatar web demo | 2D images, voice input and output, existing VRM, expressions, model selection | Images, text, voice and 3D display confirmed with synthetic samples. Microphone stop, interruption and local voice verified. Only material with checked rights |
| 3: Generation adapters/MCP | Tool contracts for generating images/3D/voice, jobs, asset management | At least one real provider connected. Tests of budget, consent, failure, cancel, retry and operations without permission |
| 4: Portability | Adapters for VRM / Character Card / AIRI and others, import/export | Export/import to 2 or more execution environments. State differences in function and missing items, and do not carry permissions over |
| 5: Evolution | Memory, reflection, long- and short-term state, fork, differences | Fork from the same initial personality to 2 environments, saving, comparing and rolling back history, no external operations without permission |
| 6: Society | Experiment of exchange between several synthetic personalities | Start after the research plan and constraints are approved |

The first release completes Phase 1 and aims as far as a small demo of Phase 2. Fully automatic 3D generation, individual voice training and always-on autonomous agents come later. Period, cost and number of people have not been specified and are not fixed.

### 9.1 Tests/evaluation (provisional targets, agreed in Phase 0)

- Schema: valid fixtures, unknown/null, missing, corrupted, unknown version, migration from old versions, hash mismatch.
- Privacy: check automatically that a public export contains no conversation text, evidence, secrets or raw recordings. Run CI with synthetic data only.
- Security: prevention of prompt injection, invalid MCP arguments, privilege escalation, path traversal, ZIP bombs, external communication and running generated code without approval.
- Runtime: mock with no API key, offline replay, provider error, timeout/cancel, concurrent execution, stop, resume, output that does not match the schema.
- Voice: startup time first/cached, RTFx, first audio latency, memory, misreadings, naturalness, interruption. Report values per supported device, and do not present the developer's measurements as this project's results.
- 3D: VRM validator, skeleton, expressions, lip movement, frame rate, memory, material licenses. Distinguish successful mesh generation from a finished avatar.
- Persona: evidence coverage, keeping unknown, refutation, separation of creation, reproducibility with the same input, differences between LLMs. Only if there are research participants who have consented, compare with a self-report IPIP as a separate study. Accuracy of guessing looks from personality is not measured.
- UX: can start from a file attachment, does not stop when a generation capability is missing, the person can correct it, and can consent to generation, external sending and publication.

## 10. Work instructions for implementers

1. Read the SKILL of the upstream personality-insight and check the actual output format and constraints. Do not change upstream on your own.
2. Compare priority A in the separate OSS_RESEARCH.md, and record for each candidate commit SHA/release/license (code, model, material)/dependencies/GPU/supported environments/results on real devices. Decide whether to fork existing OSS, write an adapter or build your own.
3. Write ADR-001 to 004 (package schema, Skill vs MCP, runtime reuse, voice stack). State privacy, scope of publication and permission design.
4. Settle implementation tasks per issue/PR and acceptance conditions for Phase 1. The smallest slice is synthetic input → manifest/persona → validate → mock chat → Japanese reading aloud with chibi.
5. In each PR write tests, how to run it, the reason for the change and unresolved items. Separate implementation/evaluation/review. Do not guarantee accuracy, licenses or safety without grounds.
6. On completion submit a demo, execution log, compatibility table, cost, issues and a proposal on adopting the next phase. Deploying autonomous execution to production, permitting external tools and publishing personal data need separate approval.

This document is a development plan, not a statement that anything was implemented or adopted. Verification on real devices has not been done for any of the existing OSS. File names, technology choices, versions and order in the plan are proposals.
