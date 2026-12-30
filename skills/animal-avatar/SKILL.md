---
name: animal-avatar
description: Use when someone wants a person or a character (personality, knowledge, pet phrases) turned into an animal character that still feels like them.
---

# animal-avatar

Turn how someone thinks, what they know and how they talk into one animal. Code narrows the field, you choose, the person decides.

## Steps

1. **Collect what makes them recognisable.** From a personality-insight profile or a `seed.json`, plus the person's own text if they gave it:
   - personality: facets with evidence. Leave unknown ones out.
   - knowledge: 2–4 subjects they can talk about for a long time, with one concrete detail each.
   - way of talking: pet phrases, sentence endings, how they start and stop. Quote them; do not improve them.
   - contradictions: the place where they are not what they seem (strict, but listens for the smallest progress).
   Only the person themselves or a fictional person. Never a real third party.
2. **Shortlist.** `node bin/avatar-forge.mjs animal seed.json` prints the closest animals and which axes were compared. The animals' values are guesses about popular images, so treat the list as a start, not a result.
3. **Choose three, for different reasons.** One that fits the first impression, one that fits the contradiction, one the person would not expect. You may leave the shortlist if knowledge or a pet phrase points to a better animal. Drop an animal whose popular image would insult them (for example, pest, slow-witted, greedy): the wish is to be loved as this animal.
4. **Give it one thing nobody else has.** One belonging, marking or habit that comes from knowledge or a pet phrase, not from the species: flour on the nose, a ruler behind the ear. One is enough; three make a costume.
5. **Write `picture`.** English instructions for an image generator: the species, realistic fur, the proportions of a small character (big head, eyes slightly larger than nature), bare (no clothes, no belongings), whole body, facing the front, mouth closed, plain background. No names or looks of existing characters.
   Learned by looking at results: name the species' own marks, or the generator slips to a better known relative (a tanuki became a raccoon until the text said "canid, no white eyebrows, black legs"). Things drawn into the picture can never be taken off again, and thin ones such as glasses fall apart in 3D. Say "gentle eyes" for owls and bears, whose resting faces look stern. Ask for soft even light.
6. **Dress it with data.** Write the one thing, and whatever the user asks for later, as an outfit: read `packages/avatar-view/src/renderer-splat/outfit-guide.js`, write the JSON, draw it with `node packages/avatar-view/tools/splat/shot.mjs pack.json out.png '[{"wear":[ITEM]},{"wear":[ITEM],"orbit":0.8}]'`, look, correct, and give it to `view.setOutfit()`. Check that eyes and mouth stay free and that a stranger would recognise the thing at 160 pixels.
7. **Keep the voice human.** The animal says exactly what the person would say. No "nyan", no puns on the species unless the person makes such puns. The animal shows in movement: how ears, head and pauses react.
8. **Let the person pick.** Show the three with one line of reason each, in their own words. Say that it is a play of images, not a diagnosis.

## Rules to keep

- Do not use the twelve characters, names, birth-date tables or pictures of 動物占い or 個性心理学. Both names are registered trademarks. An animal is not owned by anyone; their set, texts and drawings are.
- Do not claim that science links these animals to human types. What is studied is how warm and how capable people think animals are (Sevillano & Fiske 2016).
- For a real person, the shortlist and the reasons are personal data. Keep them on their device.
