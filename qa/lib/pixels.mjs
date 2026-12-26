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

const differs = (x, y, i, least = 12) => Math.abs(x.data[i] - y.data[i]) + Math.abs(x.data[i + 1] - y.data[i + 1]) + Math.abs(x.data[i + 2] - y.data[i + 2]) > least;

/**
 * How much of the avatar's upper half something else hides, 0..1, and whether its head is cut off at the top.
 * `alone` is the avatar without its surroundings at several moments, `empty` the same place with nothing in it, and
 * `shown` the place as people see it, at the last of those moments.
 */
export function hidden({ alone, empty, shown }) {
  const frames = alone.map((b) => PNG.sync.read(b));
  const a = frames.at(-1), e = PNG.sync.read(empty), s = PNG.sync.read(shown);
  const { width, height } = a;
  let mask = new Uint8Array(width * height), filled = 0;
  for (let p = 0; p < mask.length; p++) { mask[p] = differs(a, e, 4 * p) ? 1 : 0; filled += differs(a, e, 4 * p, 0) ? 1 : 0; }
  // A view that paints its own backdrop fills its box; there, what moves sharply is the person. A backdrop
  // may drift too, but it is pale, and its edges change little:
  // enough to be taken for a head at the very top, so that is not judged there.
  const backdrop = filled > mask.length * 0.75;
  if (backdrop) mask = mask.map((_, p) => (frames.some((f) => differs(a, f, 4 * p, 90)) ? 1 : 0));
  const rows = Array.from({ length: height }, (_, y) => mask.subarray(y * width, (y + 1) * width).reduce((n, v) => n + v, 0));
  const top = rows.findIndex((n) => n > 1), bottom = rows.findLastIndex((n) => n > 1);
  if (top < 0) return { share: 0, cut: false };
  let drawn = 0, lost = 0;
  for (let p = top * width; p < Math.floor((top + bottom) / 2) * width; p++) if (mask[p]) { drawn++; if (differs(s, a, 4 * p)) lost++; }
  return { share: drawn ? lost / drawn : 0, cut: !backdrop && top <= 1 && rows[top] > width * 0.02 };
}

/** How far the picture changed, as the mean change of a colour channel in percent: a small sway counts less than a big one. */
export function change(a, b) {
  const x = PNG.sync.read(a), y = PNG.sync.read(b);
  let sum = 0;
  for (let i = 0; i < x.data.length; i++) sum += Math.abs(x.data[i] - y.data[i]);
  return (100 * sum) / (x.width * x.height * 3 * 255);
}
