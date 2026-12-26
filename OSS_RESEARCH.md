# Candidate open-source software and prior research (2026-12-26)

Priority A = PoC in Phase 0, B = later or design comparison, C = research stage. Adoption is undecided. These are candidates based on the descriptions of public repositories and developers' material; the implementer checks redistribution rights of dependencies/models, the latest release, compatibility and operation on real devices. The number of stars is not a ground for adoption.

| Priority | Candidate | URL | What to examine |
|---|---|---|---|
| A | personality-insight | https://github.com/saketoshi/personality-insight | Upstream contract, 30 traits, unknown, output JSON |
| A | AIRI | https://github.com/moeru-ai/airi | Conversation, body and voice on web/desktop, adapter or fork, extension of providers |
| A | chibi-runtime | https://github.com/simulacra-inc/chibi-runtime | WASM Worker, model cache, iOS, fully local operation |
| A | chibi-tts | https://github.com/simulacra-inc/chibi-tts | 24kHz, int4 3.1MB, Japanese sound quality, conditions for additional voice training |
| A | chibi-yomi | https://github.com/simulacra-inc/chibi-yomi | int4 6.8MB, Japanese readings and accents, proper nouns |
| A | chibi-asr | https://github.com/simulacra-inc/chibi-asr | Microphone/VAD, recognition accuracy, whether streaming is possible |
| B | chibi-llm | https://github.com/simulacra-inc/chibi-llm | Small character conversation, limits of memory, judgment and long text |
| A | three-vrm | https://github.com/pixiv/three-vrm | VRM rendering in Three.js, expressions, gaze, lip sync |
| A | VRM specification | https://github.com/vrm-c/vrm-specification | VRM 1.0, humanoid, expressions, license metadata |
| A | Character Card V3 | https://github.com/kwaroran/character-card-spec-v3 | Compatibility of conversational characters, missing information, difference from the authoritative form |
| B | TalkingHead | https://github.com/met4citizen/TalkingHead | 3D lip sync and expressions, input format and whether chibi can be connected |
| B | Open-LLM-VTuber | https://github.com/Open-LLM-VTuber/Open-LLM-VTuber | Voice/Live2D, runtime comparison |
| B | AITuber OnAir | https://github.com/shinshin86/aituber-onair | Comparison of embedding Japanese conversation, voice and avatar |
| B | SillyTavern | https://github.com/SillyTavern/SillyTavern | Character Card, conversation settings, linking expressions |
| B | TRELLIS.2 | https://github.com/microsoft/TRELLIS.2 | Image → 3D, 4B model, GPU of 24GB or more required by the official README, rig is separate |
| B | Hunyuan3D 2.1 | https://github.com/Tencent-Hunyuan/Hunyuan3D-2.1 | Mesh/material generation, comparison of model terms and VRAM |
| B | MCP for Blender | https://github.com/ahujasid/mcp-for-blender | Automating 3D editing and conversion, isolating arbitrary code execution, rig needs testing |
| B | Letta | https://github.com/letta-ai/letta | Persistent agents, memory management, reflection and history, portability of state |
| C | Generative Agents | https://github.com/joonspk-research/generative_agents | Research implementation of observation, memory, reflection and planning |
| C | AI Town | https://github.com/a16z-infra/ai-town | Simulation of life and society of several agents, MIT starter kit |

## Deciding on chibi

See the developer's articles https://nyosegawa.com/posts/chibi-tts-and-chibi-yomi/ (2026-12-19) and https://nyosegawa.com/posts/chibi-asr/, and the runtime README. TTS and yomi total about 10MB the first time, and according to the article both code and weights are Apache-2.0. If the models are fetched in advance, no external inference API is needed for voice processing. Check the terms of the ASR/LLM models individually. Measure richness of vocal expression, reading of technical terms, mobile compatibility, long text, cancelling of utterances and behavior after the network is cut. Adding a voice from a 10–30 second recording needs a training step and differs from inference only. Use the standard voices first.

## Specifications and research literature

- Agent Skills: https://agentskills.io/specification (parent SKILL and step-by-step references)
- MCP: https://modelcontextprotocol.io/ (tool execution, checking the capabilities of supporting clients)
- IPIP: https://ipip.ori.org/ / https://doi.org/10.1016/j.jrp.2014.05.003
- Generative Agents: https://arxiv.org/abs/2304.03442
- Character Card and VRM are targets for compatible output and do not replace the whole of a common specification of personality, permissions and memory.

## Template for survey records

For each candidate record `repo / checked_at / commit / release / license_code / license_weights / license_assets / dependencies / platforms / measured_latency / measured_memory / capabilities / gaps / security / decision / rationale`. Without a measurement, write `not_tested`. OSS research does not end with an introduction; verify with a minimal PoC using a synthetic persona.
