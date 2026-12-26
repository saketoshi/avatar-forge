import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";

/** Share of pixels that differ, 0..1, and a picture of where. Different sizes count as fully different. */
export function diff(a, b, { picture = false } = {}) {
  const x = PNG.sync.read(a), y = PNG.sync.read(b);
  if (x.width !== y.width || x.height !== y.height) return { ratio: 1, png: null };
  const out = picture ? new PNG({ width: x.width, height: x.height }) : null;
  const changed = pixelmatch(x.data, y.data, out?.data, x.width, x.height, { threshold: 0.1 });
  return { ratio: changed / (x.width * x.height), png: out && PNG.sync.write(out) };
}

/**
 * How much of the avatar's upper half something else hides, 0..1, and whether it is cut off at the very top.
 * The pictures are of the same place: the avatar alone, the place without it, and everything as people see it with and
 * without the avatar.
 */
export function hidden({ alone, empty, shown, shownEmpty }) {
  const [a, e, s, t] = [alone, empty, shown, shownEmpty].map((b) => PNG.sync.read(b));
  const differs = (x, y, i) => Math.abs(x.data[i] - y.data[i]) + Math.abs(x.data[i + 1] - y.data[i + 1]) + Math.abs(x.data[i + 2] - y.data[i + 2]) > 12;
  let top = -1, bottom = -1, firstRow = 0;
  for (let y = 0; y < a.height; y++) for (let x = 0; x < a.width; x++) if (differs(a, e, 4 * (y * a.width + x))) { if (top < 0) top = y; bottom = y; if (!y) firstRow++; }
  if (top < 0) return { share: 0, cut: false };
  let drawn = 0, lost = 0;
  for (let y = top; y < (top + bottom) / 2; y++) for (let x = 0; x < a.width; x++) {
    const i = 4 * (y * a.width + x);
    if (differs(a, e, i)) { drawn++; if (!differs(s, t, i)) lost++; }
  }
  return { share: drawn ? lost / drawn : 0, cut: firstRow > a.width * 0.02 };
}
