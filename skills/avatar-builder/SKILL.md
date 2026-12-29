---
name: avatar-builder
description: Use when someone wants a talking avatar or character made from a personality, a character description, or a personality-insight profile.
---

# avatar-builder

personality-insight judges the personality, and you write the name, looks, voice and conversation. Code checks them and puts them together into a package one can talk with.

## Steps

1. **Prepare the personality data.** If there is an output JSON of personality-insight (0.3.x or 0.4.x), use it. If you have only a request such as "a cheerful shop clerk", write that text and the settings you added in the input format of personality-insight, and let that skill judge. Set the origin of the settings you added to `assumed`.
2. **Check the subject.** Handle only the person themselves or a fictional person. Do not use real third parties, or the names, looks or lines of characters from existing works.
3. **Write `design.json`.** The form is [design.schema.json](../../schemas/design.schema.json) and the model is [bright-clerk](../../examples/bright-clerk/design.json). The kinds of voice are in [voice/voices.mjs](../../voice/voices.mjs). Read [references/dialogue.md](references/dialogue.md) first for how to write conversation. The avatar speaks Japanese, so write its lines and `speech.notes` in Japanese. The instructions passed to the AI contain only the user's request and the way of speaking, not a list of the personality. Write the tone of voice, how casual it is and how it develops a topic in `speech.notes` in 2–3 lines, so that the character comes through even with a weak AI. The origin of items the user decided is `user`, and of your proposals `ai_proposal`.
4. **Build and check.** Run at the top of the repository.

   ```sh
   node bin/avatar-forge.mjs build personality.json design.json --out dist/name
   node bin/avatar-forge.mjs validate dist/name
   ```

5. **Talk and fix.** First run 40–60 unrelated remarks together through `chat dist/name --say "..." --say "..."` and fix the topics that miss. Next, decide a whole 12-turn conversation first, then run it and measure. Count as hits only replies that answered the question or took up the remark.
6. **Make a page.** `demo dist/name --out dist/name.html`. `--with-voice` adds the voice and `--with-3d` adds 3D (for 3D, run `npm run setup:3d` first). Open it in a browser and check replies and expressions.
7. **Have it confirmed.** Show the user the "items awaiting confirmation" that build printed, and what you made. When they agree, rebuild with `--approved`. Do not add it without their agreement. When giving it to others, use `export --public`.

## Quick route: one sentence to an avatar in minutes

Use this when the user wants a fictional character quickly. Use the full steps above when the personality comes from a real person's own text.

1. Write one `seed.json` ([schema](../../schemas/seed.schema.json), model: [cheerful-baker](../../examples/cheerful-baker/seed.json)). `from_request: true` only for what the request says; everything you add is `false`. Write 1–2 lines per item: an AI is meant to write the real replies, and these are for when none is connected. Write a line as `"happy: words"` or `"happy/nod: words"`. `memories` holds 2–5 things that happened to the character, each concrete and small (a place, a number, one person): they are what makes it feel like someone, and they wait for the user's agreement like every other proposal. Never write memories for an avatar of a real person.
2. Make one picture from `look.portrait_prompt` with whatever image generator is available. It must show a fictional person facing the front with the mouth closed, both eyes clear of hair and a plain background. Look at it, and make `look` agree with what it shows.
3. `python packages/avatar-view/tools/photoface/make_photoface.py portrait.png -o face.json --name NAME --license LICENSE` (about 9 minutes on 4 CPU cores, or 2.5 with `--turn 0`, which keeps the head facing forward; setup: [README](../../packages/avatar-view/README.md)). Go on with other steps while it runs. Without a picture, skip this and the drawn look is used.
4. `node bin/avatar-forge.mjs seed seed.json --out dist/name --illustration face.json`, then steps 5–7 above. Open the page and put frames of it talking, blinking, smiling and turning next to the source picture, eyes and mouth enlarged. If anyone would notice at once that it is not a person (jagged hair, stuck-on eyes, plate-like teeth), it is not done. Drag the head to both ends as well: if the hair or neck shows something the person does not have, pack again with `--turn 20`.

## Rules to keep

- Do not use traits that are `unknown` in the personality data as grounds for conversation or looks. Do not invent age, family or a past.
- Draw older people and builds with `age`, `build`, `presentation` and `facialHair` in `style` ([bike-shop](../../examples/bike-shop/design.json) is the model). The 3D base bodies are all young people, so a character whose `age` is `elder` is 2D only. If you can provide a picture, pass it with `build --illustration`.
- Do not say that the looks were derived from the personality. Present them as a proposal.
- The original text of the evidence is split off into `<output>.private/`. Do not share it.
- Do not report something you did not run (3D, voice, AI connection) as done.

The work ends when it passes the checks, more than half of a new conversation hits, and you have told the user the items awaiting confirmation. A script levels off at about half. Beyond that, do not keep adding words; recommend connecting an AI.
