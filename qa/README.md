# Automatic quality checks

Puts an old and a new version of the avatar page side by side, runs them through several free tools in one go, and reports what got better and what got worse. The report itself is in Japanese.

```sh
cd qa
npm ci
node run.mjs --old main            # compare the code you have now with main
node run.mjs --old before.html --new after.html
node run.mjs --views 2d,doll       # also examine appearances other than the first one shown
```

Results go to `out/latest/report.html` (with screenshots), `summary.md`, `result.json` and `replies.md` (replies of all characters to the same script).
The exit code is 0 if there are no new problems, 1 if there are, and 2 if the checks could not run.

| What is examined | Tool |
|---|---|
| Differences between old and new in 5 screens and the expressions, whether the head is hidden, whether expressions can be told apart, whether it moves | Playwright, pixelmatch |
| Conversation script, interruption, long text, tag input, limits, keyboard operation, external communication, errors | Playwright |
| Startup time, fps, memory, display speed on a slow phone | Playwright, Lighthouse |
| Accessibility | axe-core, Lighthouse |
| HTML syntax, package validation, leaks of keys or original evidence text | html-validate, avatar-forge validate |
| Silence, clipping, loudness, speed and misreadings of the voice | ffmpeg, chibi-asr, pyopenjtalk-plus |

## Checking the voice

Whether the voice comes out, and whether there is clipping or silence, is always examined.

To examine misreadings you need `chibi-asr-int8.gguf` of chibi-asr (30MB, `simulacra-inc/chibi-asr` on Hugging Face) and `pip install pyopenjtalk-plus`. Pass the location of the file with `--asr-model`, or put it in `.cache/` named by its SHA-256. Without it, the result is "未確認" (not checked).

Voices already recorded can be put in a folder with a `lines.json` of `[{"file","text"}]` and passed with `--audio-new`.

The rate of misreadings is a guide. It also counts mistakes in listening and mistakes in the reference reading (for example 「急がんで」 as 「キュウガンデ」; common in dialect). Use it to compare versions, and do not judge by the absolute value.

## Verdicts

"不合格" (fail) is something to fix on its own, and "悪化" (worse) is something worse than the previous version. Variation in measurement is absorbed by the tolerances in `lib/metrics.mjs`. A failure that was also in the previous version is shown as "前から" (from before) and does not count toward the exit code.

It does not judge naturalness, whether it fits the personality, or how good the pictures are.

`npm test` breaks a sample page on purpose and confirms that each check notices.
