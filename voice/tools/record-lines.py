"""Has a better engine (Irodori-TTS v5) speak the fixed lines beforehand in the same voice, and puts them into one file with the mouth movement.

python3 record-lines.py <voice.json> <design.json> <the voice's .voice.gguf> <description of the way of speaking> <output.json>
Needs irodori-cpu, ffmpeg, chibi-tts (alignment of phonemes) and node. Lines with {} change in every conversation and are not made.
"""
import base64, json, pathlib, re, subprocess, sys, tempfile

import numpy as np
import soundfile as sf
from scipy.signal import resample_poly
from chibi_tts.config import Config
from chibi_tts.prepare.align import AlignmentSettings, PhoneRecognizer, align_utterance

FEELING = {"neutral": "落ち着いて", "happy": "明るくうれしそうに", "sad": "少し悲しそうに", "angry": "怒りをにじませて", "surprised": "驚いた様子で", "relaxed": "おだやかにやさしく"}
LOUDNESS = 0.085    # same as voice/engine.mjs
HERE = pathlib.Path(__file__).parent


def lines_of(value, found):
    if isinstance(value, list):
        for v in value: lines_of(v, found)
    elif isinstance(value, dict):
        if isinstance(value.get("text"), str) and "expression" in value:
            # lines with phone numbers are left to synthesis on the spot, where the reading can be fixed
            if "{" not in value["text"] and not re.search(r"\d{3}", value["text"]): found.setdefault(value["text"], value["expression"])
        else:
            for v in value.values(): lines_of(v, found)
    return found


def speak(text, expression, voice_file, manner, out):
    subprocess.run(["irodori-cpu", "say", "irodori-tts-v5-pdd4", "--voice", voice_file, "--instructions", f"{manner}{FEELING[expression]}。",
                    "--seed", "1", "--text", text, "-o", out], check=True, capture_output=True)


def main(voice_json, design, voice_file, manner, target):
    lines = lines_of(json.load(open(design, encoding="utf-8"))["dialogue"], {})
    texts = list(lines)
    symbols = json.loads(subprocess.run(["node", HERE / "symbols.mjs", voice_json], input=json.dumps(texts), capture_output=True, text=True, check=True).stdout)
    config, settings, recognizer, out = Config(voices=("any",)), AlignmentSettings(), PhoneRecognizer("cpu"), {}
    with tempfile.TemporaryDirectory() as tmp:
        for i, (text, said) in enumerate(zip(texts, symbols)):
            wav, mp3 = f"{tmp}/{i}.wav", f"{tmp}/{i}.mp3"
            speak(text, lines[text], voice_file, manner, wav)
            audio, rate = sf.read(wav, dtype="float32")
            audio = resample_poly(audio, config.sample_rate, rate).astype("float32")
            loud = np.abs(audio) > 0.01
            audio *= LOUDNESS / np.sqrt(np.mean(audio[loud] ** 2))
            audio *= min(1, 0.95 / np.abs(audio).max())
            audio = audio[:len(audio) // config.hop * config.hop]
            try:
                frames, _ = align_utterance(recognizer, said, audio, np.ones(len(audio) // config.hop), config, settings)
            except ValueError as error:
                print("the phonemes of both sides do not match, so this line is left to be made on the spot:", text, error)
                continue
            sf.write(wav, audio, config.sample_rate)
            subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", wav, "-b:a", "48k", mp3], check=True)
            out[text] = {"audio": base64.b64encode(pathlib.Path(mp3).read_bytes()).decode(), "symbols": said, "frames": frames}
    raw = json.dumps(out, ensure_ascii=False)
    done = subprocess.run(["node", HERE / "mouths.mjs"], input=raw, capture_output=True, text=True, check=True).stdout
    pathlib.Path(target).write_text(done, encoding="utf-8")
    print(f"{len(out)}/{len(texts)} lines, {len(done) / 1e6:.1f} MB")


main(*sys.argv[1:])
