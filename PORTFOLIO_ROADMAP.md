# Portfolio roadmap — v0.1
2026-12-26. [Vision 2040](VISION_2040.md). Research-first; no implementation authorization implied by this document.

## Repository boundaries
| Repository | Ownership | Priority | Dependency |
|---|---|---|---|
| [personality-insight](https://github.com/saketoshi/personality-insight) | observation, evidence and optional self-report import | maintenance | none |
| [avatar-genome](https://github.com/saketoshi/avatar-genome) | personality, cognitive mechanisms, motivation, memory semantics, evolution, scientific evaluation and canonical Genome schema | P0 | personality-insight optional |
| [avatar-forge](https://github.com/saketoshi/avatar-forge) | creative appearance, image, GLB/VRM, voice, portable avatar package, authoring Skill | P1 parallel | Genome contract or synthetic fixture |
| [avatar-runtime](https://github.com/saketoshi/avatar-runtime) | executable Agent, state/event persistence, scheduler, adapters, budget and stop enforcement | P1 | Genome |
| [avatar-world](https://github.com/saketoshi/avatar-world) | bounded environments, games, events, relationships/social experiments | P2 | Runtime, Genome |
| [avatar-protocol](https://github.com/saketoshi/avatar-protocol) | interoperable service/event/experience contracts, identity/authority integration | P2 | experimental World/Runtime interfaces |
| [avatar-market](https://github.com/saketoshi/avatar-market) | Agent-native service discovery, simulated commerce, demand experiments | P3 | World, Protocol, Runtime |

Evolution belongs in Genome initially; Life belongs in Runtime; Society belongs in World. Split only if stable contracts and separate maintenance justify it. Do not duplicate ACP, A2A, MCP, WebMCP or payment standards; use existing standards through adapters. Genome does not own authorization. No automatic inheritance of human authority.
All five new public repositories have been created. Their initial plans have been copied and verified; the destination repositories are authoritative for subsequent project-specific revisions. [planning/handoffs](planning/handoffs) remains an archival snapshot of the original handoffs. Existing implementation plans remain intact, but this portfolio governs priority and responsibility boundaries.

## Project plans

- [avatar-genome: IMPLEMENTATION_PLAN.md](https://github.com/saketoshi/avatar-genome/blob/main/IMPLEMENTATION_PLAN.md)
- [avatar-runtime: IMPLEMENTATION_PLAN.md](https://github.com/saketoshi/avatar-runtime/blob/main/IMPLEMENTATION_PLAN.md)
- [avatar-world: IMPLEMENTATION_PLAN.md](https://github.com/saketoshi/avatar-world/blob/main/IMPLEMENTATION_PLAN.md)
- [avatar-protocol: IMPLEMENTATION_PLAN.md](https://github.com/saketoshi/avatar-protocol/blob/main/IMPLEMENTATION_PLAN.md)
- [avatar-market: IMPLEMENTATION_PLAN.md](https://github.com/saketoshi/avatar-market/blob/main/IMPLEMENTATION_PLAN.md)
- [personality-insight: portfolio integration](https://github.com/saketoshi/personality-insight/blob/main/docs/portfolio-integration.md)
- [avatar-forge: implementation plan](IMPLEMENTATION_PLAN.md)

## Sequence and go/no-go
G0 — research: define human-like behavior operationally; literature map; falsifiable hypotheses; experiment protocol; synthetic data; baseline costs. Genome first.
G1 — comparative proof: same model, fixed budgets/scenarios, B0 bare, B1 static persona, B2 persistent memory, G1 cognition/motivation/state, G2 reflection/evolution. Independent evaluation and held-out scenarios. No advantage is a valid result; simplify if unnecessary.
G2 — portable execution: shared schema pinned, event replay, policy checks, model swap, browser/CLI; Forge can produce images and use existing licensed VRM/chibi voice in parallel. No requirement for automatic rigging before value proof.
G3 — simulated life: agents choose among mock news, puzzles, learning, conversation and rest without per-action human instructions. Observe preference consistency and change, cost, human perception.
G4 — interoperability: two independent runtimes exchange bounded invitations/events/experience receipts; enforce delegated permissions, least privilege, stop, provenance. Freeze protocol only after actual use.
G5 — business validation: zero-money service catalog, measure human willingness to use/pay, Agent behavior separately; mock budget and simulated receipts; independent security and consent review before any real transactions.
G6 — optional market pilot: explicit human approvals, clear terms, limits, audit and refunds; no live payments or public social interactions without separate authorization.

## Shared governance and engineering
- Versioned schemas, fixtures and compatibility matrix; upstream ownership and ADRs; do not copy mutable definitions across repos.
- Synthetic fixtures in public repositories; never include personal conversations, voice recordings, keys or private agent memories.
- Separate fact, inference and creative choices; subjective experience is unproven. Human remains owner/controller; reject unsafe or unauthorized actions even if persona requests them.
- Each team submits literature/OSS assessment, architecture ADR, milestones, test plan, repeatable results, negative findings, cost and risks. Reviewers independent of implementers where feasible.
- Research before selecting stacks; no premature distributed services. Start modular local process and extract interfaces after evidence. Code/license/model rights and current versions to be checked individually.
- Source references: existing [Genome research roadmap](GENOME_RESEARCH_ROADMAP.md), [Forge implementation](IMPLEMENTATION_PLAN.md), [OSS survey](OSS_RESEARCH.md). Dates, resourcing, budgets and quantitative acceptance thresholds not yet agreed.

## Immediate assignments
1. Genome R0: literature, human component map, research questions, data/event contracts, pre-registration and benchmark design. Do not start autonomous production.
2. Forge: use synthetic Genome fixture for body/voice PoC without blocking R0.
3. Insight: stabilize evidence contract and test self-report comparison; do not silently rewrite current skill.
4. Other repositories: design/handoff only until dependencies satisfy gates. All downstream implementation is separately assigned.
