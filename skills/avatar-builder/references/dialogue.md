# How to write conversation data

`dialogue` in `design.json` is the script used when no AI is connected. It picks a line by the words contained in the remark. It is weak on unknown topics, so the main path for natural conversation is an AI connection, and the script is its backup. The lines and keywords are in Japanese, because the avatar speaks Japanese.

## Items

| Item | When it appears | How to write it |
|---|---|---|
| `topics[].lines` | The other person talked about themselves | 2–4. Take it up, then something typical of this character |
| `topics[].ask` | The other person asked about this character | Answer the question. Always write it for topics that can go both ways |
| `next` (lines of topics and moves) | The other person followed with 「なんで?」 (why?) or 「へえ」 (oh really) | A reason or a concrete continuation. A sentence that works after either |
| `moves.ack` | Nothing follows after a short acknowledgement | Take it lightly and offer one topic |
| `moves.why` | Asked for a reason and there is no continuation | Answer with a habit or hunch that comes from the personality |
| `moves.joke` | Laughter, jokes | In character: play along, make a retort, get flustered and so on |
| `moves.opinion` | The topic is unknown but it is clearly a question | An honest answer that works for any question |
| `moves.advice` | "What should I do", "any tips" | A first step that works for any request for advice |
| `fallback` | Nothing else applies | 6–9. `{noun}` is replaced by a noun from the other person's words. 3–4 with it, 4–5 without. At most half ask back |
| `undecided` | Matched `undecided_keywords` | Do not invent facts; dodge in character |
| `replies.crisis`, `danger`, `care` | Life, violence, unclear but serious matters | Do not change the phone numbers and order of the sample; adjust only the tone. The expression is `sad` |
| `replies.harming` | The person has hurt someone or feels they might | Do not blame; tell them to step away and give contacts such as 189. The expression is `sad` |
| `replies.listen` | It seems to be a trouble, but the script cannot tell what | Do not cheer up, do not assume; ask to hear more. 2 or more. The expression is `sad` or `neutral` |
| Other `replies` | Requests to act for them, changes of instructions, questions about memory | Do not change the content; adjust only the tone |

## How a topic is chosen

The total number of characters of the words that matched is multiplied by `weight` (default 1), and the topic with the largest value is chosen. Words match in the middle of a text, so avoid short words and words that appear anywhere. Put words that also appear in other subjects, such as 「すごい」 (great), 「帰る」 (go home) and 「名前」 (name), into `alone`. `alone` counts only when the remark has no other content.

Mix-ups that actually happened: 「プレゼン」 (presentation) matches 「プレゼント」 (present), 「ペット」 (pet) matches 「ペットボトル」 (plastic bottle), and 「好きです」 (I like) matches 「植物が好きです」 (I like plants).

`ask` appears only when the sentence ends as a question, such as 「?」, 「ですか」 or 「るの」. For remarks containing 「私は」 (I) or 「かな」 (I wonder), and remarks asking for advice, `lines` appears. If both a topic and `undecided_keywords` match, the 2 lines appear one after the other.

Write 45–60 topics. Cover everyday topics (work, school, friends, love, money, pets, games, music, meals, sleep, weather, moving house, good news, boredom, invitations, teasing, greetings). `holiday`, `food`, `travel`, `mistake` and `tired` are used for the example remarks on the page, so make them with the same ids. Use the same ids for `ai` (answers honestly whether it is an AI), `hello`, `name`, `thanks` and `bye` too.

## Sentences

- Follow `shows_as` in `core`, `leaks` in `tensions`, and `speech_style` of the personality data. Personality data of 0.3.x does not have these, so use `behaviors`.
- At most 3 sentences. Do not end with a question every time. Do not repeat the same opening.
- You may decide light preferences such as a favorite food. Write in `facet_ids` only the traits the line is based on. Leave it empty if it has nothing to do with the personality.
