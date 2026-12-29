# Avatar Forge

Builds avatars that talk and move from the personality data of [personality-insight](https://github.com/saketoshi/personality-insight). There are five sample characters: a cheerful shop clerk, a quiet researcher, a worrying helper, a gruff bicycle shop owner, and a photo-style listener.

The avatars speak Japanese, so their lines, the page, the prompts for the AI and the reports of the quality checks are in Japanese on purpose. Everything else in this repository is in English.

## Run it

You need Node.js 22 or later. No API key is needed.

```sh
npm ci
npm run example
```

Open the resulting `dist/avatars.html` in a browser to start a conversation.

| Option | What it adds | Page size |
|---|---|---|
| None | 2D appearance, scripted replies | About 2 MB |
| `-- --with-voice` | Voice. Speaks without a network | About 16 MB |
| `-- --with-voice --with-3d` | Voice, plus the 3D and doll appearances. Run `npm run setup:3d` first | About 23 MB |

The script picks from fixed lines, so it is weak on topics it does not know. If you connect Claude (with your own API key) or an AI on your computer (Ollama and so on) under "設定" (Settings) on the page, the AI writes the replies.

When you use `llama-server` from llama.cpp, start it with `--reasoning-budget 0`. This prevents replies from being delayed by long reasoning (in our measurement with Gemma 4 E2B, the slowest reply went from about 29 seconds to about 8 seconds).

## Make a new avatar

Have Claude Code or a similar tool read [skills/avatar-builder](skills/avatar-builder/SKILL.md) and ask, for example, "make an avatar of a quiet librarian". To make one by hand, pass personality data and a `design.json`.

```sh
node bin/avatar-forge.mjs build personality.json design.json --out dist/name
node bin/avatar-forge.mjs demo dist/name --out dist/name.html
```

### From one sentence, in minutes

The AI writes only one page, a [seed](schemas/seed.schema.json) of about 7 KB ([cheerful-baker](examples/cheerful-baker/seed.json) came from the sentence "a cheerful, slightly scatterbrained bakery manager in her 40s"). The program expands it into the personality data and the design, adds the safety replies, and checks the result. One front-facing picture becomes a [photo-like face that talks](packages/avatar-view/README.md#photo-like-face-from-one-picture-photoface).

```sh
python packages/avatar-view/tools/photoface/make_photoface.py examples/cheerful-baker/portrait.jpg -o out/face.json --name "小麦 ともえ" --license MIT
node bin/avatar-forge.mjs seed examples/cheerful-baker/seed.json --out dist/baker --illustration out/face.json
node bin/avatar-forge.mjs demo dist/baker --out dist/baker.html --with-voice
```

`memories` in the seed give the character a past of its own. All of them go into the instructions of the AI, since a dozen short ones fit, and each also has a line for when no AI is connected. What the user says in conversation is a different memory and is not kept here.

The seed route is a quick draft: traits are what the request says plus labelled guesses, not a judgement by personality-insight.

## Components

- [Voice](voice/README.md) and [its terms of use](voice/LICENSES.md)
- [2D appearance](packages/avatar-view/README.md)
- [3D appearance](packages/avatar-view-vrm/README.md)
- [Three-dimensional doll](packages/avatar-view-doll/README.md)
- [Automatic quality checks](qa/README.md)

## Plans

- [Long-term vision for 2040](VISION_2040.md)
- [Overall roadmap and repository responsibilities](PORTFOLIO_ROADMAP.md)
- [Research roadmap of Avatar Genome](GENOME_RESEARCH_ROADMAP.md)
- [Development plan and implementation instructions for Avatar Forge](IMPLEMENTATION_PLAN.md)
- [Candidate open-source software and prior research](OSS_RESEARCH.md)
- [Early handoff material (kept for the record)](planning/handoffs/)

### Related repositories

- [avatar-genome](https://github.com/saketoshi/avatar-genome) — [research and development instructions](https://github.com/saketoshi/avatar-genome/blob/main/IMPLEMENTATION_PLAN.md)
- [avatar-runtime](https://github.com/saketoshi/avatar-runtime) — [research and development instructions](https://github.com/saketoshi/avatar-runtime/blob/main/IMPLEMENTATION_PLAN.md)
- [avatar-world](https://github.com/saketoshi/avatar-world) — [research and development instructions](https://github.com/saketoshi/avatar-world/blob/main/IMPLEMENTATION_PLAN.md)
- [avatar-protocol](https://github.com/saketoshi/avatar-protocol) — [research and development instructions](https://github.com/saketoshi/avatar-protocol/blob/main/IMPLEMENTATION_PLAN.md)
- [avatar-market](https://github.com/saketoshi/avatar-market) — [research and development instructions](https://github.com/saketoshi/avatar-market/blob/main/IMPLEMENTATION_PLAN.md)

Use it only for self-understanding with the person's own consent, for fictional people, and with material you have permission to use.

## License

Original code and documentation: [MIT](LICENSE). Voice models and dictionaries, 3D models, motions and other material from third parties remain under their own licenses, listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
