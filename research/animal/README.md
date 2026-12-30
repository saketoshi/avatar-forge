# From a person to an animal character

Question: can we take someone's personality, knowledge and way of talking and turn them into an animal that people recognise as that person and grow fond of, in minutes and without a GPU?

## What is known, and what is not

| Claim | Evidence |
|---|---|
| People judge animals by the same two questions they ask of people: how warm, how capable. | Sevillano & Fiske 2016 ([doi](https://doi.org/10.1111/jasp.12361)): 25 animals fell into four groups. US adults. |
| The groups: companions (dog, monkey, elephant, horse, cat), predators (tiger, bear, whale, leopard, lion), prey (duck, cow, rabbit, hamster, zebra, giraffe, bird, pig), pests (lizard, rat, chicken, snake, mouse, hippopotamus, fish). | Same study, as listed in a [follow-up paper](https://repositorio.uam.es/server/api/core/bitstreams/993bfb83-b9cc-468a-bb00-2ef0424a062a/content). |
| Groupings are not the same everywhere: 325 people in Singapore gave "Love, Save, Indifferent, Dislike". | [Patinadan & Dillon 2022](https://researchonline.jcu.edu.au/77347/) |
| People form attachment to animals they only see on a screen, more than to funny people in matched videos. | [Zhang et al. 2025](https://pmc.ncbi.nlm.nih.gov/articles/PMC12427423): 131 people, one short viewing, so not evidence of lasting fondness. |
| Baby-like cuteness suits a warm character, playful cuteness a capable one. | [Wang et al. 2026](https://pmc.ncbi.nlm.nih.gov/articles/PMC12982413/): brands in China, still pictures. Carrying it over to characters is our guess. |
| A given human personality "is" a given animal. | No study found. Our table is a guess about popular images in Japan. |

The first four rows were read as abstracts or summaries of the papers, not checked against the full texts.

## Rights

- 動物占い is stated to be a registered trademark of [Noracom](https://noracom.co.jp/), and 個性心理学 is [registered](https://www.noa-group.co.jp/assets/img/about/4993149.pdf) (no. 4993149) for, among others, software and services of fortune-telling with animal images. We use neither name, nor their twelve characters, birth-date method, texts or drawings. The idea of likening a person to an animal belongs to nobody. This is a reading of public pages, not legal advice; check again before release.
- Birth-date methods also do not fit our aim: they ignore everything the person says.

## Method

1. Facets with evidence → five plain axes (warm, lively, bold, orderly, curious). No evidence stays "no evidence".
2. Code lists the closest of 36 animals ([species.json](species.json), `avatar-forge animal seed.json`).
3. An AI picks three for different reasons, using knowledge and pet phrases, and gives each one unmistakable detail. The person chooses. See [the skill](../../skills/animal-avatar/SKILL.md).

## First measurement (20 fictional people)

- 14 different animals came first; 33 of 36 appeared in someone's top six. Two people share about 1 of 6 animals on average. So the list does tell people apart.
- Removing any one trait kept the first animal within the top six in 53 of 60 runs, but in first place in only 24 of 60. So the list is good for narrowing and not for deciding: do not show the first one as "your animal".
- Not measured: whether people see the person in the animal, and whether they like it. That needs human eyes.

## Four animals made this way (2026-12-29)

A baker (tanuki), a city clerk (meerkat), a ramen cook (brown bear) and a retired librarian (owl), all fictional, turn, talk and react in [the demo](../../packages/avatar-view/demo/animals.html).

- Time for one animal on 4 CPU cores with AMX: picture about 75 s, 3D about 8 min, sharpening 5 to 8 s, plus reading the marks off a picture. Pack: about 5 MB.
- Three of the seven pictures that were made 3D were thrown away after looking: a first test with a long snout and a dark back, an owl whose glasses broke up and whose face was stern, and a "tanuki" that was plainly a raccoon. The picture decides the result, so look at it before spending eight minutes.
- The front keeps the picture's fur. Sides and back are invented and smoother.
- Only Claude has judged the look so far. Voices were not checked by ear, and speed on phones is not measured.

## Dressing them later (2026-12-30)

The person asked that users can later have their own AI put clothes and belongings on the animal, and that it is shown at about a quarter of the size.

- The bodies were redrawn bare from the same pictures (about 115 s each), and everything worn is data: seven shapes fixed to places on the animal. Ten of the eleven ready-made things were put on at least two of the animals, the flower only on the first bodies. Santa clothes, a crown with a cape, a guitar and a shirt with tie and umbrella were written from the guide alone and tried on two or three animals.
- Mistakes found by looking and fixed: things sinking into clothes or fur, a head coming through a hat, a headphone band standing on the ears, glasses vanishing when a large sweater used up the point limit.
- At about 160 CSS pixels, drawn at double size, softness of the fur is hardly visible.
- Not done: paws do not grip, sleeves are not separate from the body (clothes look like ponchos on arms), dressing has not been timed on a phone. In the demo the request to the AI was tested with a stand-in answer, not with a live model.
