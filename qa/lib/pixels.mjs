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
