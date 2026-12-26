# ADR: the avatar's voice is spoken by chibi-tts inside the browser

Date: 2026-12-26

## Decision

- Synthesis is chibi-tts (int4, 3.1 MB). Readings and accents are made with chibi-yomi (6.8 MB). Numbers, dates, English and readings that change with context are fixed first in `voice/text.mjs`.
- The 3 sample characters get voices of their own, made without any recording and trained in.
- There is a mechanism to record fixed lines beforehand (`voice/tools/record-lines.py`), but the samples do not use it. One person has 240 lines, which adds about 13 MB per person, and the quality would mix with that of the voice made on the spot.
- How a line is said is decided by multiplying "the usual way of speaking, decided by personality" and "the emotion of each line" (`voice/profile.mjs`, `voice/delivery.mjs`).
- Speech is in standard Japanese. The Osaka accent is made from rules only when `dialect: "kansai"` is given (`voice/kansai.mjs`). The user looked at the Kansai dialect proposals and found all of them slightly unnatural.

## What was compared

The same 12 sentences were synthesized and transcribed by 2 speech recognizers (parakeet-ja, SenseVoice), and the error rate in kana was computed. Speed is the multiple of real time on a 4-core CPU.

| Engine | Transcription errors | Speed | Terms of use | Why not used |
|---|---|---|---|---|
| chibi-tts yamato / mio | 1.1% / 1.7% | About 25–30x | Apache-2.0 | Adopted |
| VOICEVOX (4 characters) | 0.6–3.1% | About 3x | Commercial use allowed. The character name must be shown, and some characters have separate terms | Needs an app or server and does not fit into a one-file page |
| Supertonic 3 (2 voices) | 3.1–3.7% | About 4x | OpenRAIL-M (limits on use) | Some sentences lost words |
| Irodori-TTS v5 | 0–1.7% over 12 candidate voices | About 8–10x | MIT. Forbids imitating a person's voice without their consent | Heavy, so it was used as the teacher of new voices rather than when speaking |

Readings were also compared with Open JTalk. In 115 hard sentences with numbers, place names and words that change with context, readings differed in 9 places. In standard Japanese chibi-yomi divides phrases more naturally (it splits 「何を／お探しですか」 and does not split 「心配するな」), and its files are smaller. Open JTalk and its dictionary (13 MB) are used only for the Osaka accent, which needs information per word, and are not put into the page unless asked for.

## What was checked and what was not

- The instructions for the Osaka accent show in the actual pitch of the voice. On moras whose pitch differs from standard Japanese, about three quarters moved in the instructed direction (median 1.6–2.0 semitones).
- Whether it sounds natural to people from Osaka has not been checked. The rules are based on 「京阪式アクセント（基礎）」 (Keihan-type accent, basics; Wikibooks) and 角道正佳「『聞いておぼえる関西(大阪)弁入門』のアクセント」 (on the accents in an introductory listening book for the Kansai (Osaka) dialect).
- Naturalness of the voices has not been rated by human ears.
