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

```
node voice/tools/say.mjs dist/kansai-clerk/voice.json out.wav "まいど!" happy 0.8
node voice/tools/build-demo.mjs voice-demo.html             # one page to listen, opens from disk
```

What others made and its terms: [LICENSES.md](LICENSES.md).
