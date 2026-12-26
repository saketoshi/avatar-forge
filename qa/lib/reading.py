"""Reads the script aloud on paper: a JSON list of sentences in, a JSON list of katakana out.

Needs `pip install pyopenjtalk-plus`. The avatar's own voice decides readings with chibi-yomi, so the right answer has
to come from somewhere else, or its mistakes would agree with themselves.
"""
import json
import sys
import unicodedata

import pyopenjtalk

json.dump([pyopenjtalk.g2p(unicodedata.normalize("NFKC", t), kana=True) for t in json.load(sys.stdin)], sys.stdout, ensure_ascii=False)
