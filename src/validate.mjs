// Checks a package from anywhere, as untrusted data: shape, integrity, permissions, and what must not leave the machine.
import { packageId, sha256 } from "./build.mjs";
import { PACKAGE_SCHEMAS, schemaErrors } from "./schemas.mjs";

const SECRETS = [
  [/\bsk-[A-Za-z0-9_-]{16,}/, "APIキーらしい文字列"], [/\bgh[pousr]_[A-Za-z0-9]{20,}/, "GitHubトークンらしい文字列"],
  [/\bAKIA[0-9A-Z]{16}\b/, "AWSキーらしい文字列"], [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, "秘密鍵"],
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z]{2,}/, "メールアドレス"], [/(?<![\w-])0\d{1,4}-\d{1,4}-\d{4}(?![\w-])/, "電話番号らしい文字列"],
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
    if (!files.has(path)) { errors.push(`${path} がありません`); continue; }
    try { docs[name] = JSON.parse(textOf(path)); } catch { errors.push(`${path} がJSONとして読めません`); continue; }
    errors.push(...schemaErrors(name, docs[name]));
  }
  if (errors.length) return { errors, warnings };

  const listed = new Set(docs.manifest.assets.map((a) => a.path));
  if (listed.size !== docs.manifest.assets.length) errors.push("manifest: 同じファイルが2回載っています");
  for (const asset of docs.manifest.assets) {
    if (!files.has(asset.path)) { errors.push(`${asset.path} がありません`); continue; }
    const bytes = files.get(asset.path);
    if (sha256(bytes) !== asset.sha256 || Buffer.byteLength(bytes) !== asset.size) errors.push(`${asset.path} の内容がmanifestと一致しません`);
  }
  for (const path of files.keys()) {
    if (path !== "manifest.json" && !listed.has(path)) errors.push(`${path} はmanifestに載っていません`);
    if (PRIVATE_FILES.test(path)) errors.push(`${path} は非公開データなので、パッケージに入れられません`);
  }
  if (packageId(docs.manifest.assets) !== docs.manifest.package_id) errors.push("manifest: package_idが内容と一致しません");

  const { persona, dialogue } = docs;
  const unknown = new Set(persona.personality.facets.filter((f) => f.tendency === "unknown").map((f) => f.id));
  for (const f of persona.personality.facets) {
    if ((f.tendency === "unknown") !== (f.provenance === "unknown")) errors.push(`persona: ${f.id} の「不明」と由来が一致しません`);
  }
  for (const [where, ids] of [...persona.core.map((c) => [`persona「${c.trait}」`, c.facet_ids]), ...persona.behaviors.map((b) => [`persona「${b.situation}」`, b.facet_ids]), ...dialogue.topics.map((t) => [`dialogue「${t.id}」`, t.facet_ids])]) {
    for (const id of ids) if (unknown.has(id)) errors.push(`${where}: 不明の特性 ${id} を使っています`);
  }
  for (const [path] of files) {
    for (const [pattern, what] of SECRETS) if (pattern.test(textOf(path))) errors.push(`${path}: ${what}が含まれています`);
  }

  if (files.has(ILLUSTRATION)) {
    // Pictures must be carried inside the pack: an address would make the page fetch it.
    const picture = (v) => typeof v === "string" && /^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/]+=*$/.test(v);
    const outside = (v) => (typeof v === "string" ? !picture(v) && /:|[\\/]{2}/.test(v) : v && typeof v === "object" ? Object.values(v).some(outside) : false);
    let pack = null;
    try { pack = JSON.parse(textOf(ILLUSTRATION)); } catch { errors.push(`${ILLUSTRATION} がJSONとして読めません`); }
    const size = (v) => Number.isInteger(v) && v > 0 && v <= 4096;
    const flat = pack?.layers && typeof pack.layers === "object";
    if (pack !== null && !(size(pack?.width) && size(pack.height) && picture(pack.base) && pack.landmarks && typeof pack.landmarks === "object" && (pack.kind === "photo3d" ? photoMesh(pack) : flat))) errors.push(`${ILLUSTRATION}: 絵のパックの形ではありません(width、height、base、landmarksと、layersかphoto3dのmeshが必要です)`);
    if (pack && outside({ ...pack, meta: null })) errors.push(`${ILLUSTRATION}: 外部の画像や、画像でないデータを指しています`);
  }

  if (persona.consent.status === "pending") {
    const message = `確認待ちの項目: ${persona.consent.pending_items.join("、")}`;
    (visibility === "public" ? errors : warnings).push(message);
  }
  return { errors, warnings };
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
