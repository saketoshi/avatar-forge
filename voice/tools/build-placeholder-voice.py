"""Open JTalk asks for a voice file even when it does not speak. This makes the smallest valid one, holding only zeros.

python3 build-placeholder-voice.py ../vendor/placeholder.htsvoice
"""
import struct, sys

STREAMS = [("MCP", 2, 0), ("LF0", 1, 1), ("LPF", 1, 0)]     # name, dimensions, whether voiced and unvoiced differ
STATES = 1


def tree(prefix):
    return "".join(f"{{*}}[{s}]\n   \"{prefix}_s{s}_1\"\n\n" for s in range(2, 2 + STATES)).encode()


def pdf(length):
    return struct.pack(f"<{STATES}I", *[1] * STATES) + struct.pack(f"<{length * STATES}f", *[1.0] * (length * STATES))


parts = [("DURATION_PDF", struct.pack("<I", 1) + struct.pack(f"<{2 * STATES}f", *[1.0] * (2 * STATES))), ("DURATION_TREE", b"{*}[2]\n   \"dur_s2_1\"\n\n")]
parts += [(f"STREAM_WIN[{n}]", b"1 1.0\n") for n, _, _ in STREAMS]
parts += [(f"STREAM_PDF[{n}]", pdf(2 * size + msd)) for n, size, msd in STREAMS]
parts += [(f"STREAM_TREE[{n}]", tree(n.lower())) for n, _, _ in STREAMS]
names = [n for n, _, _ in STREAMS]
head = ["[GLOBAL]", "HTS_VOICE_VERSION:1.0", "SAMPLING_FREQUENCY:48000", "FRAME_PERIOD:240", f"NUM_STATES:{STATES}", f"NUM_STREAMS:{len(names)}",
        f"STREAM_TYPE:{','.join(names)}", "FULLCONTEXT_FORMAT:HTS_TTS_JPN", "FULLCONTEXT_VERSION:1.0", "GV_OFF_CONTEXT:", "COMMENT:", "[STREAM]"]
head += [f"VECTOR_LENGTH[{n}]:{size}" for n, size, _ in STREAMS] + [f"IS_MSD[{n}]:{msd}" for n, _, msd in STREAMS]
head += [f"NUM_WINDOWS[{n}]:1" for n in names] + [f"USE_GV[{n}]:0" for n in names] + [f"OPTION[{n}]:" for n in names] + ["[POSITION]"]
at, data = 0, b""
for name, body in parts:
    head.append(f"{name}:{at}-{at + len(body) - 1}")
    at, data = at + len(body), data + body
open(sys.argv[1], "wb").write("\n".join([*head, "[DATA]", ""]).encode() + data)
