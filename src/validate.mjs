// Checks a package from anywhere, as untrusted data: shape, integrity, permissions, and what must not leave the machine.
import { packageId, sha256 } from "./build.mjs";
import { PACKAGE_SCHEMAS, schemaErrors } from "./schemas.mjs";

const SECRETS = [
  [/\bsk-[A-Za-z0-9_-]{16,}/, "what looks like an API key"], [/\bgh[pousr]_[A-Za-z0-9]{20,}/, "what looks like a GitHub token"],
  [/\bAKIA[0-9A-Z]{16}\b/, "what looks like an AWS key"], [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, "a private key"],
  [/(?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z]{2,}/, "an email address"], [/(?<![\w-])0\d{1,4}-\d{1,4}-\d{4}(?![\w-])/, "what looks like a phone number"],
];
export const ILLUSTRATION = "assets/illustration.json";
const PRIVATE_FILES = /(^|\/)(evidence|memory|state|events)\.jsonl?$|\.(wav|mp3|m4a|ogg|flac|webm)$/;

/**
 * `files` is a Map of path -> Uint8Array or string. Returns {errors, warnings}.
 * `visibility: "public"` adds what a shared copy needs.
 */
export function validatePackage(files, { visibility = "private" } = {}) {
  const errors = [];
  const warnings = [];
  const textOf = (path) => (typeof files.get(path) === "string" ? files.get(path) : new TextDecoder().decode(files.get(path)));
  const docs = {};
  for (const name of PACKAGE_SCHEMAS) {
    const path = `${name}.json`;
    if (!files.has(path)) { errors.push(`${path} is missing`); continue; }
    try { docs[name] = JSON.parse(textOf(path)); } catch { errors.push(`${path} is not readable as JSON`); continue; }
    errors.push(...schemaErrors(name, docs[name]));
  }
  if (errors.length) return { errors, warnings };

  const listed = new Set(docs.manifest.assets.map((a) => a.path));
  if (listed.size !== docs.manifest.assets.length) errors.push("manifest: the same file is listed twice");
  for (const asset of docs.manifest.assets) {
    if (!files.has(asset.path)) { errors.push(`${asset.path} is missing`); continue; }
    const bytes = files.get(asset.path);
    if (sha256(bytes) !== asset.sha256 || Buffer.byteLength(bytes) !== asset.size) errors.push(`${asset.path} does not match the manifest`);
  }
  for (const path of files.keys()) {
    if (path !== "manifest.json" && !listed.has(path)) errors.push(`${path} is not listed in the manifest`);
    if (PRIVATE_FILES.test(path)) errors.push(`${path} is private data and cannot go into a package`);
  }
  if (packageId(docs.manifest.assets) !== docs.manifest.package_id) errors.push("manifest: package_id does not match the content");

  const { persona, dialogue } = docs;
  const unknown = new Set(persona.personality.facets.filter((f) => f.tendency === "unknown").map((f) => f.id));
  for (const f of persona.personality.facets) {
    if ((f.tendency === "unknown") !== (f.provenance === "unknown")) errors.push(`persona: "unknown" and the provenance of ${f.id} do not match`);
  }
  for (const [where, ids] of [...persona.core.map((c) => [`persona「${c.trait}」`, c.facet_ids]), ...persona.behaviors.map((b) => [`persona「${b.situation}」`, b.facet_ids]), ...dialogue.topics.map((t) => [`dialogue「${t.id}」`, t.facet_ids])]) {
    for (const id of ids) if (unknown.has(id)) errors.push(`${where}: uses the unknown trait ${id}`);
  }
  for (const [path] of files) {
    for (const [pattern, what] of SECRETS) if (pattern.test(textOf(path))) errors.push(`${path}: contains ${what}`);
  }

  if (files.has(ILLUSTRATION)) {
    // Pictures must be carried inside the pack: an address would make the page fetch it.
    const picture = (v) => typeof v === "string" && /^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/]+=*$/.test(v);
    const outside = (v) => (typeof v === "string" ? !picture(v) && /:|[\\/]{2}/.test(v) : v && typeof v === "object" ? Object.values(v).some(outside) : false);
    let pack = null;
    try { pack = JSON.parse(textOf(ILLUSTRATION)); } catch { errors.push(`${ILLUSTRATION} is not readable as JSON`); }
    const size = (v) => Number.isInteger(v) && v > 0 && v <= 4096;
    const flat = pack?.layers && typeof pack.layers === "object";
    if (pack !== null && !(size(pack?.width) && size(pack.height) && picture(pack.base) && pack.landmarks && typeof pack.landmarks === "object" && (pack.kind === "photoface" ? facePictures(pack, picture) : pack.kind === "head3d" ? headMesh(pack, picture) : pack.kind === "photo3d" ? photoMesh(pack) : flat))) errors.push(`${ILLUSTRATION}: not in the form of an illustration pack (needs width, height, base, landmarks, and layers, a photo3d mesh, a head3d head or photoface pictures)`);
    if (pack && outside({ ...pack, meta: null, ...(pack.kind === "head3d" && { head: null, relief: null, plate: null }), ...(pack.kind === "photoface" && { views: (Array.isArray(pack.views) ? pack.views : []).map((v) => ({ ...v, turn: null })) }) })) errors.push(`${ILLUSTRATION}: points to an external image or to data that is not an image`);
  }

  if (persona.consent.status === "pending") {
    const message = `items awaiting confirmation: ${persona.consent.pending_items.join(", ")}`;
    (visibility === "public" ? errors : warnings).push(message);
  }
  return { errors, warnings };
}

/** A photoface pack: for each direction of the head, sheets with one picture for each step of their lists, and movement fields of the stated size. */
function facePictures({ width, height, views, landmarks }, picture) {
  const rising = (list) => Array.isArray(list) && list.length >= 2 && list.length <= 32 && list.every((v, i) => Number.isFinite(v) && (i === 0 || v > list[i - 1]));
  const count = (v) => Number.isInteger(v) && v > 0 && v <= 256;
  const sheet = (s, needed) => count(s?.columns) && count(s.rows) && s.columns * s.rows >= needed && picture(s.image)
    && Array.isArray(s.box) && s.box.length === 4 && s.box.every(Number.isInteger) && s.box[0] >= 0 && s.box[1] >= 0 && s.box[2] > s.box[0] && s.box[3] > s.box[1] && s.box[2] <= width && s.box[3] <= height;
  const point = (v) => Array.isArray(v) && v.length === 2 && v.every((n) => n >= 0 && n <= 1);
  const base64 = (text, bytes) => typeof text === "string" && /^[A-Za-z0-9+/]+=*$/.test(text) && Buffer.from(text, "base64").length === bytes;
  const view = (v) => picture(v?.rest) && rising(v.lower?.open) && rising(v.lower.wide) && v.lower.moods?.length === 3 && sheet(v.lower, 3 * (1 + (v.lower.open.length - 1) * v.lower.wide.length))
    && rising(v.upper?.shut) && v.upper.moods?.length === 5 && sheet(v.upper, 5 * v.upper.shut.length)
    && rising(v.look?.x) && rising(v.look.y) && sheet(v.look, v.look.x.length * v.look.y.length)
    && Number.isInteger(v.turn?.size) && v.turn.size >= 2 && v.turn.size <= 512 && v.turn.scale > 0 && ["yaw", "pitch", "roll"].every((k) => v.turn.degrees?.[k] > 0) && base64(v.turn.data, v.turn.size ** 2 * 24);
  return Array.isArray(views) && views.length > 0 && views.length <= 15 && views.every(view) && (views.length === 1 || rising(views.map((v) => v.yaw))) && views.some((v) => v.yaw === 0)
    && ["faceCenter", "mouth", "eyes"].every((k) => point(landmarks[k])) && landmarks.mouth[1] > landmarks.eyes[1];
}

/** A head3d pack: base64 arrays of matching lengths, and no index that names a point that is not there. */
function headMesh({ head, relief, plate, camera, backdrop, eyes, landmarks }, picture) {
  const decode = (text, Type) => {
    if (typeof text !== "string" || !/^[A-Za-z0-9+/]+=*$/.test(text)) return [];
    const bytes = Uint8Array.from(Buffer.from(text, "base64"));
    return bytes.length % Type.BYTES_PER_ELEMENT ? [] : new Type(bytes.buffer);
  };
  const floats = (text, length) => { const a = decode(text, Float32Array); return a.length === length && a.every(Number.isFinite); };
  const below = (list, points) => list.length > 0 && list.every((i) => i < points);
  const triangles = (text, Type, points) => { const t = decode(text, Type); return t.length % 3 === 0 && t.length <= 1_500_000 && below(t, points); };
  const pair = (v) => Array.isArray(v) && v.length === 2 && v.every(Number.isFinite);
  const cutout = (c) => { const n = decode(c?.pos, Float32Array).length / 3; return n > 0 && n <= 300_000 && floats(c.pos, n * 3) && floats(c.uv, n * 2) && floats(c.w, n) && triangles(c.tri, Uint32Array, n) && picture(c.image); };
  const n = decode(head?.pos, Float32Array).length / 3;
  return n > 0 && n <= 65_535 && floats(head.pos, n * 3) && floats(head.normal, n * 3) && floats(head.uv, n * 2) && floats(head.eyeuv, n * 2) && floats(head.skin, n * 4) && floats(head.seen, n)
    && decode(head.fill, Uint8Array).length === n * 3 && decode(head.part, Uint8Array).length === n && triangles(head.tri, Uint16Array, n) && Number.isFinite(head.lipz)
    && Array.isArray(head.joints) && head.joints.length === 4 && head.joints.every((j) => Array.isArray(j) && j.length === 3 && j.every(Number.isFinite))
    && Array.isArray(head.morphs) && head.morphs.length <= 100 && head.morphs.every((m) => { const at = decode(m.i, Uint16Array); return /^[a-z_]+$/.test(m.name) && Number.isFinite(m.s) && below(at, n) && decode(m.d, Int16Array).length === at.length * 3; })
    && cutout(relief) && (plate == null || cutout(plate)) && pair(camera?.f) && pair(camera?.c) && picture(backdrop) && Array.isArray(eyes) && eyes.length === 2 && eyes.every(picture) && pair(landmarks.faceCenter);
}

/** A photo3d pack: every list has one entry (or two) per point, and no triangle names a point that is not there. */
function photoMesh({ mesh, crop, targets, landmarks }) {
  const numbers = (list, length) => Array.isArray(list) && list.length === length && list.every(Number.isFinite);
  const points = mesh?.z?.length;
  return points > 0 && points <= 20000 && numbers(mesh.z, points) && numbers(mesh.xy, points * 2)
    && Array.isArray(mesh.tris) && mesh.tris.length > 0 && mesh.tris.length <= 120000 && mesh.tris.length % 3 === 0
    && mesh.tris.every((i) => Number.isInteger(i) && i >= 0 && i < points) && numbers(mesh.inner, mesh.tris.length / 3)
    && ["mouth", "eyeL", "eyeR", "face", "head"].every((k) => numbers(mesh.masks?.[k], points))
    && Object.values(mesh.deltas ?? {}).every((d) => numbers(d, points * 2))
    && numbers(crop, 4) && crop[2] > 0 && crop[3] > 0 && !!targets && typeof targets === "object"
    && numbers(landmarks.pivot, 3) && numbers(landmarks.faceCenter, 2);
}

/** Evidence quoted in a package made from a real person. Evidence is private; the package holds only judgments. */
export function leakedEvidence(files, evidence) {
  const all = [...files.values()].map((v) => (typeof v === "string" ? v : new TextDecoder().decode(v))).join("\n");
  return evidence.filter((e) => e.text.length >= 12 && (all.includes(e.text) || all.includes(JSON.stringify(e.text).slice(1, -1)))).map((e) => e.id);
}
