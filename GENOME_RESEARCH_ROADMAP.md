# Avatar Genome — long-term roadmap and R&D plan v0.1

- Date: 2026-12-26
- Status: research policy, implementation not started
- Upstream: https://github.com/saketoshi/personality-insight
- Related: [Avatar Forge implementation plan](IMPLEMENTATION_PLAN.md), [OSS research](OSS_RESEARCH.md)

## 1. Long-term vision

For agents that are an embodiment of a person, or agents that people are attached to and care for, establish an Agent-native Business in which the agents themselves take part in finding, choosing, experiencing and evaluating services. The aim is not only to do people's work for them: we research services for agents' hobbies, entertainment, intellectual inquiry, social exchange and growth. The payer and legally responsible party is a person or organization. An agent's desires and personality are computational models and do not mean that consciousness or emotions are real, or that it has legal personhood.

### Overall roadmap

| Stage | Responsibility | Value to verify |
|---|---|---|
| 1 Personality Insight | Extract observations and estimates about personality | A personality profile based on conversation history |
| 2 Avatar Genome (top priority) | Research on personality structure, cognition, motivation, learning and change | With the same LLM, behavior differs by personality, and the same personality adapts to its environment |
| 3 Avatar Forge (can run in parallel) | Body, voice, images, agent package | Take in a Genome and generate an avatar one can talk with |
| 4 Avatar Life | Time, experience, spontaneous activity, diary | Choose activities within what is permitted, on triggers other than human instructions |
| 5 Avatar Society | Exchange between agents, relationships, culture | Whether different personalities form relationships and groups |
| 6 Agent-native Business | Market of information, games, experiences, content and services for agents | Differences by personality in choice, return visits, learning and evaluation of experiences |

The existing plan of Avatar Forge is not discarded. Until Genome's contract is stable, Forge may do PoCs of body and voice with synthetic personas. Genome has already been split into an independent repository, [avatar-genome](https://github.com/saketoshi/avatar-genome). For its own research plan, [the instructions in that repository](https://github.com/saketoshi/avatar-genome/blob/main/IMPLEMENTATION_PLAN.md) are authoritative. This document is a strategic supplement to the existing plan and does not fix the technology choices in the implementation instructions.

## 2. Purpose of Genome research

Putting a personality in a fixed prompt and implementing human-like cognition, behavior and change are different problems. We test the following phenomena.
- Personality is reflected not only in wording but also in choice of action.
- Even with the same personality, behavior changes with context, memory, short-term state and relationships.
- It relates new experience to existing knowledge and past experience, and makes candidate updates to interpretations, beliefs and preferences.
- It chooses spontaneously when to do what, or to do nothing and rest.
- It avoids both sudden changes of personality and complete fixity, and the grounds of change can be traced.
- Measure how well personality is reproduced, and how it differs, when the model is switched.

We do not claim to reproduce the human body or brain, that emotions or consciousness are real, or to make a complete digital copy of a person. Psychological models are hypotheses, and commercial appeal is distinguished from scientific validity.

## 3. Components and life cycle (provisional hypothesis)

"Genome" is the name of the whole system, but internally the initial traits and rules of change are separated from acquired memory and state. It is not regarded as equivalent to a biological gene.

| Layer | Content | Behavior over time |
|---|---|---|
| Core traits | Big Five/30 facets, temperament, response tendencies, limits on updates | Relatively stable |
| Values / Identity | Priority of values, beliefs, descriptions of itself, roles | Changes over the medium to long term |
| Motives / Preferences | Curiosity, play, inquiry, belonging, achievement, rest, specific preferences | Changes with situation and experience |
| Cognitive policy | Attention, association, exploration, deliberation, judgment, updating of confidence | Depends on traits and context |
| Memory | Episodes, semantic knowledge, procedures, future intentions, sources | Continuously accumulated and organized |
| Relationships | Trust, closeness, shared experience, hypotheses about the other party | Changes per party |
| State / Affect | Temporary emotional expression, load corresponding to fatigue, interest, current goals | Short term |
| Agency / Rhythm | Candidates for spontaneous action, timing of activity, stopping and rest | Depends on time and events |
| Governance | Consent, execution permission, cost and time limits, data boundaries | Managed by people and organizations |

Governance is not part of the personality but an external constraint. Permissions are not widened by personality or motivation. Estimates derived from the person distinguish observation, self-report, estimate, creation and unknown, and raw conversation history and secrets are not included when sharing externally.

## 4. Proposed loop of cognition, action and growth

Event/time → perception → attention and memory recall → giving meaning and association → state/motive update → candidate actions (utterance, inquiry, play, rest, hold) → choice → external policy check → execution → record of the result → reflection → learning candidates → constrained update.

The LLM is not started every time; use event-driven operation, a finite budget, pauses and cooldowns. Candidate utterances it decides on itself are separated from actual notifications and external actions. Self-report is evaluated independently from evidence of behavior. Test duplicating the initial setting, fork, snapshot, diff, rollback, and candidates for merging experience and knowledge (including resolving contradictions).

## 5. Survey of prior research

- IPIP: https://ipip.ori.org/ — classification and scales of personality. Not a dynamic cognitive model.
- Generative Agents: https://arxiv.org/abs/2304.03442 / https://github.com/joonspk-research/generative_agents — memory, reflection, planning and social behavior.
- ACT-R: https://act-r.psy.cmu.edu/ / Soar: https://soar.eecs.umich.edu/ — comparison of cognitive architectures, memory and decision mechanisms.
- Letta: https://github.com/letta-ai/letta — persistent memory and agent state management, organizing while inactive.
- Generative Agent Simulations of 1,000 People: https://github.com/StanfordHCI/genagents — testing reproduction of human attitudes and behavior.
- HEART-Bench (2026 preprint): https://arxiv.org/abs/2605.30058 — evaluates decisions consistent with personality and autobiographical memory in psychological scenarios.
- Do AI Personas Grow? (2026 preprint): https://arxiv.org/abs/2608.06485 — personality change after life events and differences from people.
- On the Behavioral Traits of LLM Agents (2026 preprint): https://arxiv.org/abs/2609.32776 — the idea of separating self-report from executed behavior and measuring traits from behavior.
- OASIS: https://github.com/camel-ai/oasis / AI Town: https://github.com/a16z-infra/ai-town — candidates for comparing social experiments.

In the research stage, survey not only trait theory but also cognitive psychology, motivation (self-determination theory and so on), values, memory, appraisal theory of emotion, and developmental and social psychology. Do not treat a particular theory as the right answer; record how implementable and testable it is and its limits. Preprints from 2026 are not regarded as established, peer-reviewed findings.

## 6. Experiment plan (top priority)

Compare with the same base model, the same input, the same external permissions and the same budget. Start with synthetic personalities; using the person's own data requires separate consent.

| Experiment group | Composition |
|---|---|
| B0 | Plain LLM |
| B1 | Fixed persona prompt |
| B2 | B1 + persistent memory |
| G1 | B2 + explicit cognition, motivation and short-term state |
| G2 | G1 + reflection and constrained personality updates |

Fixed test scenarios: choice of games/articles/experiences, finite resources, unplanned events, unknown information, exchange with different parties, contradictory experiences, periods with no instructions from anyone. Make a fictional service catalog and include the option of not using anything. Decide hypotheses, metrics and stopping conditions in advance, and separate scenarios for tuning from those for evaluation.

Evaluation: (1) differences in the distribution of behavior by trait, (2) reproducibility in the same context, (3) adaptation to context, (4) long-term change and the difference from a control group without events, (5) accuracy of memory and association, (6) appropriateness of spontaneous activity, (7) keeping personality when the model is swapped, (8) cost and latency, (9) unnecessary notifications, actions without permission and violations of safety boundaries. To evaluate human-likeness, use independent raters and, if possible, human comparison data with consent; do not draw conclusions from the LLM's own scoring alone. No effect is also a legitimate result. Targets are preregistered after the pilot.

## 7. First test of Agent-native Business

Before connecting to real services or payment, use a virtual catalog for research (news, puzzles, learning, creative experiences) and a mock budget. Observe whether different Genomes lead to differences in choice, continued use, evaluation after the experience and changes of interest. Handle people's satisfaction and agents' behavioral metrics separately. For future real services, consider APIs/MCP for AI and making content, cost, terms of use and means of stopping machine readable. Spending, sending personal information, publishing and so on require explicit delegation, limits, approval and audit. Avoid charging that plays on dependence or guilt, and advertising an agent's emotions as fact.

## 8. Order of R&D and deliverables

1. R0: academic survey and organizing of concepts. Set out the definitions, interactions and grounds of the components, existing OSS and falsifiable hypotheses.
2. R1: versioned data contract for synthetic personalities, event log, experiment harness, baseline measurement of B0/B1/B2.
3. R2: minimal implementation of G1; comparison of personality differences, context differences and spontaneous choices.
4. R3: minimal implementation of G2; evaluation of experience, reflection, state change and fork.
5. R4: Forge adapter for Persona/Genome, model switching, experiment with mock services for agents.
6. R5: extension to society and services only after evaluation and separate approval.

The first deliverables of R0 are the research plan, literature map, comparison table of components, experiment protocol and design ADRs. From R1 on, submit reproducible code and logs, results, limits and counterevidence. Technology choices, evaluation thresholds, period and owners are undecided. At this point only this document is stored, and nothing is implemented.
