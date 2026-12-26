# What voice/ carries from others

| File | From | License |
|---|---|---|
| `assets/chibi-yomi-int4.gguf`, `assets/english.tsv` | [chibi-yomi](https://github.com/simulacra-inc/chibi-yomi) and its word table | Apache-2.0 |
| `assets/dictionary.bin.gz` | mecab-naist-jdic as in Open JTalk 1.11, less rare words, plus `tools/words.csv` | BSD-3-Clause (NAIST, Nagoya Institute of Technology) |
| `vendor/openjtalk.mjs`, `vendor/openjtalk.wasm` | [openjtalkjs](https://github.com/keanu-thakalath/openjtalkjs) 0.1.0: Open JTalk, hts_engine API and MeCab in WebAssembly | BSD-3-Clause |
| `vendor/placeholder.htsvoice` | made here by `tools/build-placeholder-voice.py`; it holds zeros, no voice | same as this repository |
| `assets/chibi-tts-cast-int4.gguf` | made here: chibi-tts fine-tuned (yamato and mio are its own voices; the others are new) on speech that Irodori-TTS made | Apache-2.0 (chibi-tts), MIT ([Irodori-TTS v5](https://huggingface.co/Aratako)) |
| `chibi-runtime` (npm) | [chibi-runtime](https://github.com/simulacra-inc/chibi-runtime) 0.6.0 | Apache-2.0 |

No voice is a copy of a real person's: the new ones (haru, shizu, nagomi, mofu, sora, kota, nene, ren, sou, takeru, yuu, tatsu, kazuo, genzo, kaiji, souji, yoshi, rin, toki, aya, kiku, robo) were described in words, and none was made from a
recording. Irodori-TTS asks that nobody's voice is imitated without their consent, and that speech made with it is not passed off
as a real person's.

## Open JTalk, hts_engine API

Copyright (c) 2008-2016 Nagoya Institute of Technology, Department of Computer Science. All rights reserved.

## mecab-naist-jdic

Copyright (c) 2009, Nara Institute of Science and Technology, Japan. All rights reserved.

## BSD-3-Clause, for both

Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following
conditions are met:

- Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer.
- Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following
  disclaimer in the documentation and/or other materials provided with the distribution.
- Neither the name of the copyright holder nor the names of its contributors may be used to endorse or promote products
  derived from this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING,
BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT
SHALL THE COPYRIGHT OWNER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS
INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING
NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

## Apache-2.0

The full text, as shipped with chibi-runtime, is in [LICENSE-Apache-2.0.txt](LICENSE-Apache-2.0.txt).
