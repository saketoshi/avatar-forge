#!/usr/bin/env node
// Shrinks the textures inside a VRM (GLB) so the model is small enough to embed in a single HTML file.
// Geometry, bones, expressions, spring bones and the licence metadata are copied untouched.
//   node tools/optimize-vrm.mjs in.vrm out.vrm [--max 1024] [--format webp|png] [--quality 82]
// "webp" is smaller but stores WebP without the EXT_texture_webp extension, which browsers decode
// and three.js loads, yet other VRM apps may reject. Use "png" when the file must stay portable.
import { readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";

const GLB = 0x46546c67, JSON_CHUNK = 0x4e4f534a, BIN_CHUNK = 0x004e4942;
const pad4 = (n) => (n + 3) & ~3;

export function parseGlb(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0, true) !== GLB) throw new Error("not a GLB/VRM file");
  let offset = 12, json, bin = new Uint8Array(0);
  while (offset < view.getUint32(8, true)) {
    const length = view.getUint32(offset, true), type = view.getUint32(offset + 4, true);
    const chunk = bytes.subarray(offset + 8, offset + 8 + length);
    if (type === JSON_CHUNK) json = JSON.parse(new TextDecoder().decode(chunk));
    else if (type === BIN_CHUNK) bin = chunk;
    offset += 8 + length;
  }
  return { json, bin };
}

export function writeGlb(json, bin) {
  const text = new TextEncoder().encode(JSON.stringify(json));
  const jsonLength = pad4(text.length), binLength = pad4(bin.length);
  const out = new Uint8Array(12 + 8 + jsonLength + 8 + binLength);
  const view = new DataView(out.buffer);
  view.setUint32(0, GLB, true); view.setUint32(4, 2, true); view.setUint32(8, out.length, true);
  view.setUint32(12, jsonLength, true); view.setUint32(16, JSON_CHUNK, true);
  out.fill(0x20, 20, 20 + jsonLength); out.set(text, 20);
  view.setUint32(20 + jsonLength, binLength, true); view.setUint32(24 + jsonLength, BIN_CHUNK, true);
  out.set(bin, 28 + jsonLength);
  return out;
}

export async function optimizeVrm(bytes, { max = 1024, format = "webp", quality = 82 } = {}) {
  const { json, bin } = parseGlb(bytes);
  const replaced = new Map();
  const thumbnail = json.extensions?.VRM?.meta?.texture;
  const thumbnailImage = thumbnail == null ? json.extensions?.VRMC_vrm?.meta?.thumbnailImage : json.textures?.[thumbnail]?.source;
  await Promise.all((json.images ?? []).map(async (image, index) => {
    if (image.bufferView == null) return;
    const bufferView = json.bufferViews[image.bufferView];
    const source = bin.subarray(bufferView.byteOffset ?? 0, (bufferView.byteOffset ?? 0) + bufferView.byteLength);
    const limit = index === thumbnailImage ? Math.min(max, 256) : max;
    let pipeline = sharp(source).resize({ width: limit, height: limit, fit: "inside", withoutEnlargement: true });
    pipeline = format === "png" ? pipeline.png({ compressionLevel: 9, palette: false }) : pipeline.webp({ quality, alphaQuality: 90, effort: 5 });
    const data = await pipeline.toBuffer();
    if (data.length >= source.length) return;
    replaced.set(image.bufferView, data);
    image.mimeType = format === "png" ? "image/png" : "image/webp";
  }));
  const parts = [];
  let length = 0;
  for (const [index, bufferView] of json.bufferViews.entries()) {
    const start = bufferView.byteOffset ?? 0;
    const data = replaced.get(index) ?? bin.subarray(start, start + bufferView.byteLength);
    bufferView.byteOffset = length;
    bufferView.byteLength = data.length;
    parts.push([length, data]);
    length = pad4(length + data.length);
  }
  const out = new Uint8Array(length);
  for (const [at, data] of parts) out.set(data, at);
  json.buffers = [{ byteLength: length }];
  return writeGlb(json, out);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [input, output, ...rest] = process.argv.slice(2);
  const option = (name, fallback) => (rest.includes(`--${name}`) ? rest[rest.indexOf(`--${name}`) + 1] : fallback);
  if (!input || !output) { console.error("usage: optimize-vrm.mjs in.vrm out.vrm [--max 1024] [--format webp|png] [--quality 82]"); process.exit(2); }
  const source = await readFile(input);
  const result = await optimizeVrm(new Uint8Array(source), { max: Number(option("max", 1024)), format: option("format", "webp"), quality: Number(option("quality", 82)) });
  await writeFile(output, result);
  console.log(`${input}: ${(source.length / 1e6).toFixed(1)} MB -> ${(result.length / 1e6).toFixed(1)} MB`);
}
