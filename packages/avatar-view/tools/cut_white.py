#!/usr/bin/env python3
"""Cuts a figure drawn with closed outlines out of a plain white background (flood fill from the picture edges).

  python3 tools/cut_white.py <in.png> <out_rgba.png>
White areas enclosed by outlines (shirts, shoes) are kept.
"""
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

src, dst = sys.argv[1:3]
im = Image.open(src).convert('RGB')
w, h = im.size
m = im.convert('L').point(lambda v: 255 if v > 236 else 0)
for xy in [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1), (w // 2, 5), (5, h // 2), (w - 6, h // 2)]:
    if m.getpixel(xy) == 255:
        ImageDraw.floodfill(m, xy, 128)
alpha = Image.fromarray(np.where(np.asarray(m) == 128, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.7))
out = im.convert('RGBA')
out.putalpha(alpha)
out.save(dst)
