# voice/: the avatar's voice

Speaks in the page itself, without a network or a key. `player.mjs` is for the page, `worker.mjs` runs the engine beside it,
`engine.mjs` also runs in Node.

| Step | File |
|---|---|
| personality → `voice.json` (voice, accent, speed, pitch, pauses) | `profile.mjs`, `voices.mjs` |
| emotion and intensity of a line → how it is said | `delivery.mjs` |
| emoji, numbers, dates, English → words that can be read | `text.mjs` |
| words → readings and standard accents | chibi-yomi, in `engine.mjs` |
| the same in the Osaka accent, only for `dialect: "kansai"` | `openjtalk.mjs`, `reading.mjs`, `kansai.mjs` |
| speech and the shape of the mouth, a sentence at a time | `engine.mjs` (chibi-tts) |
| how far a stopped text was heard | `heard.mjs` |

```js
const voice = createVoice(voiceJson, { models });          // models: the bytes of the files in src/demo.mjs, or a function
voice.on("viseme", ({ aa, ih, ou, ee, oh }) => {});        // 0 to 1, each frame while it speaks
await voice.prepare();                                      // from a click
const sound = await voice.speak("ほな、また来てな!", { expression: "happy", intensity: 0.8 });
await sound?.done;                                          // null when it was stopped before it was heard
```

Lines that never change can be spoken beforehand by a better, slower engine in the same voice
(`tools/record-lines.py` → `lines/<voice>.json`); `speak` plays those and makes every other text on the spot. `{live: true}`
always makes it.

`speak` stops what is being said; `{queue: true}` waits for it instead. `voice.as(other)` changes the character.

### What was heard before a stop

A conversation should go on from what its listener heard, not from all that was written. `voice.stop()` returns one report for
each text that was being said or waited, in order; the `"end"` event and `sound.done` give the same report.

To keep it in a record of the conversation, listen to `"report"`: it comes exactly once for every text given to `speak`, also for
one that was replaced before anybody heard it. A report is plain JSON, and `id` is whatever the caller gave.

```js
voice.on("report", (report) => {});
voice.speak("そうですね。まずは、少し休みましょう。", { id: "turn-12" });
const [last] = voice.stop();
// {id: "turn-12", text: "そうですね。まずは、少し休みましょう。", heard: "そうですね。まずは",
//  played_chars: 9, total_chars: 19, precision: "estimated", ended_by: "user_stop", played_ms: 1840}
```

| Field | Meaning |
|---|---|
| `id` | the `id` given to `speak`, or `null` |
| `heard` | the beginning of `text` that came out of the speaker; `""` when it was still waiting |
| `played_chars`, `total_chars` | the length of `heard` and of `text` in Unicode code points, so an emoji of one code point counts as one; both count the text as it was given, not as it is read |
| `precision` | `"exact"` when `heard` is nothing, everything, or ends where a sentence ends; `"estimated"` when it ends inside one |
| `ended_by` | `"finished"`; `"user_stop"` for `stop()`; `"interrupted"` when another text, another character or `close()` ended it, or for `stop("interrupted")`; `"error"` |
| `played_ms` | how long it was heard |

Inside a sentence the place is worked out from the time and the pauses (`heard.mjs`). Against the times the engine gave to 409
phrase boundaries in 90 sentences it was within one character for 98% and never more than two away. The time that the browser
reports for its way to the speaker (`outputLatency`) is taken off; Bluetooth headphones may add more than it reports. Lines
spoken beforehand have no pauses to go by, so their places are rougher.

```
node voice/tools/say.mjs dist/bright-clerk/voice.json out.wav "まいど!" happy 0.8
node voice/tools/build-demo.mjs voice-demo.html             # one page to listen, opens from disk
```

What others made and its terms: [LICENSES.md](LICENSES.md).
