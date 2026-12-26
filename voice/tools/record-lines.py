"""決まったせりふを、同じ声のまま高品質のエンジン（Irodori-TTS v5）で前もって話させ、口の動きを付けて1ファイルにする。

python3 record-lines.py <voice.json> <design.json> <声の.voice.gguf> <話し方の説明> <出力.json>
要: irodori-cpu、ffmpeg、chibi-tts（音素の位置合わせ）、node。{} の入ったせりふは会話のたびに変わるので作らない。
"""
import base64, json, pathlib, re, subprocess, sys, tempfile

import numpy as np
import soundfile as sf
from scipy.signal import resample_poly
from chibi_tts.config import Config
from chibi_tts.prepare.align import AlignmentSettings, PhoneRecognizer, align_utterance

FEELING = {"neutral": "落ち着いて", "happy": "明るくうれしそうに", "sad": "少し悲しそうに", "angry": "怒りをにじませて", "surprised": "驚いた様子で", "relaxed": "おだやかにやさしく"}
LOUDNESS = 0.085    # voice/engine.mjs と同じ
HERE = pathlib.Path(__file__).parent


def lines_of(value, found):
    if isinstance(value, list):
        for v in value: lines_of(v, found)
    elif isinstance(value, dict):
        if isinstance(value.get("text"), str) and "expression" in value:
            # 電話番号の入ったせりふは、読みを確実に決められるその場の合成に任せる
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
                print("左右の音素が合わず、その場で作るせりふに回す:", text, error)
                continue
            sf.write(wav, audio, config.sample_rate)
            subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", wav, "-b:a", "48k", mp3], check=True)
            out[text] = {"audio": base64.b64encode(pathlib.Path(mp3).read_bytes()).decode(), "symbols": said, "frames": frames}
    raw = json.dumps(out, ensure_ascii=False)
    done = subprocess.run(["node", HERE / "mouths.mjs"], input=raw, capture_output=True, text=True, check=True).stdout
    pathlib.Path(target).write_text(done, encoding="utf-8")
    print(f"{len(out)}/{len(texts)} lines, {len(done) / 1e6:.1f} MB")


main(*sys.argv[1:])
