import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { buildPackage, checkDesign } from "../src/build.mjs";
import { FACETS } from "../src/facets.mjs";
import { domainsOf, expandSeed } from "../src/seed.mjs";
import { validatePackage } from "../src/validate.mjs";
import { follow, mouthTiles, nearViews, settleOn } from "../packages/avatar-view/src/renderer-photoface/index.js";
import { weightsOf } from "../packages/avatar-view/src/renderer-head3d/index.js";

const seed = () => JSON.parse(readFileSync(new URL("../examples/cheerful-baker/seed.json", import.meta.url), "utf8"));
const errors = (illustration) => { const { profile, design } = expandSeed(seed()); return validatePackage(buildPackage(profile, design, { illustration }).files).errors.join(); };

test("a one-page seed becomes a whole avatar that passes the same checks", () => assert.equal(errors(null), ""));

test("what the seed does not say stays unknown, and a guess of the AI's is never strong", () => {
  const s = seed();
  s.traits[2].facets = [{ id: "C4", tendency: "high" }, { id: "O6", tendency: "high" }];
  const { profile } = expandSeed(s), facet = (id) => profile.facets.find((f) => f.id === id);
  assert.deepEqual(profile.facets.map((f) => f.id), Object.keys(FACETS));
  assert.equal(facet("N1").tendency, "unknown");
  assert.equal(facet("O6").tendency, "unknown");
  assert.deepEqual([facet("C4").tendency, facet("C4").evidence_level], ["somewhat_high", "low"]);
  assert.deepEqual([facet("E6").tendency, facet("E6").evidence_level], ["high", "defined"]);
});

test("a domain needs four known facets and a clear side", () => {
  const facets = (...t) => t.map((tendency, i) => ({ id: `E${i + 1}`, tendency, evidence_level: "low" }));
  const e = (...t) => domainsOf(facets(...t)).find((d) => d.id === "E").tendency;
  assert.equal(e("high", "high", "high"), "unknown");
  assert.equal(e("high", "high", "high", "low"), "high");
  assert.equal(e("somewhat_high", "somewhat_high", "high", "low"), "somewhat_high");
  assert.equal(e("high", "high", "low", "low"), "mixed");
});

test("the seed cannot change the safety replies, and unknown fields are refused", () => {
  const { design } = expandSeed(seed());
  assert.match(design.dialogue.replies.crisis[0].text, /0120-279-338/);
  const s = seed();
  s.lines.crisis = s.lines.ack;
  assert.throws(() => expandSeed(s), /seed/);
});

test("the character's own past reaches the instructions of the AI and the script, and waits for the user's agreement", () => {
  const { profile, design } = expandSeed(seed());
  const { files } = buildPackage(profile, design);
  assert.match(files.get("generated/system-prompt.md"), /この人物の思い出[^]*六十斤余った/);
  assert.ok(JSON.parse(files.get("persona.json")).consent.pending_items.includes("この人物の思い出 3件"));
  assert.ok(design.dialogue.topics.some((t) => t.keywords.includes("親方")));
  assert.match(checkDesign(design, { ...profile, subject: { kind: "self" } }).join(), /only for a fictional character/);
});

test("a line may be written in one string", () => {
  const s = seed();
  s.lines.joke = "happy/shake: 冗談: ですよ";
  assert.deepEqual(expandSeed(s).design.dialogue.moves.joke, [{ text: "冗談: ですよ", expression: "happy", intensity: 0.6, gesture: "shake" }]);
  s.lines.joke = "smug: だめ";
  assert.throws(() => expandSeed(s), /seed/);
});

test("a head3d pack is accepted, and refused when its arrays do not add up", () => {
  const b = (Type, ...v) => Buffer.from(new Type(v).buffer).toString("base64"), zeros = (n) => Array(n).fill(0);
  const png = "data:image/png;base64,iVBORw0KGgo=";
  const cut = { pos: b(Float32Array, ...zeros(9)), uv: b(Float32Array, ...zeros(6)), w: b(Float32Array, 0, 0, 0), tri: b(Uint32Array, 0, 1, 2), image: png };
  const head = {
    pos: b(Float32Array, ...zeros(9)), normal: b(Float32Array, ...zeros(9)), uv: b(Float32Array, ...zeros(6)), eyeuv: b(Float32Array, ...zeros(6)), skin: b(Float32Array, ...zeros(12)), seen: b(Float32Array, 0, 0, 0),
    fill: b(Uint8Array, ...zeros(9)), part: b(Uint8Array, 0, 0, 0), tri: b(Uint16Array, 0, 1, 2), joints: [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]], lipz: 0, morphs: [{ name: "jaw_drop", s: 1, i: b(Uint16Array, 2), d: b(Int16Array, 1, 2, 3) }],
  };
  const pack = { kind: "head3d", name: "x", width: 8, height: 8, base: png, backdrop: png, eyes: [png, png], landmarks: { faceCenter: [4, 4] }, camera: { f: [8, 8], c: [4, 4] }, head, relief: cut, plate: null };
  assert.equal(errors(pack), "");
  for (const bad of [
    { head: { ...head, tri: b(Uint16Array, 0, 1, 3) } }, { head: { ...head, uv: b(Float32Array, 0) } }, { head: { ...head, pos: b(Float32Array, NaN, ...zeros(8)) } }, { head: null },
    { head: { ...head, morphs: [{ ...head.morphs[0], i: b(Uint16Array, 9) }] } }, { relief: { ...cut, image: "https://example.com/a.png" } }, { eyes: [png] },
  ]) assert.match(errors({ ...pack, ...bad }), /form of an illustration pack/);
  assert.match(errors({ ...pack, extra: "https://example.com/a.png" }), /external image/);
});

test("a photoface pack is accepted, and refused when a sheet or a field is too small", () => {
  const png = "data:image/png;base64,iVBORw0KGgo=", sheet = (columns, rows) => ({ box: [0, 0, 4, 4], columns, rows, image: png });
  const front = {
    yaw: 0, rest: png,
    lower: { ...sheet(3, 3), open: [0, 1], wide: [-1, 1], moods: ["plain", "smile", "down"] }, upper: { ...sheet(5, 2), shut: [0, 1], moods: ["neutral", "happy", "sad", "angry", "surprised"] },
    look: { ...sheet(2, 2), x: [-1, 1], y: [-1, 1] }, turn: { degrees: { yaw: 9, pitch: 5, roll: 5 }, size: 2, scale: 64, data: Buffer.alloc(96).toString("base64") },
  };
  const pack = { kind: "photoface", name: "x", width: 8, height: 8, base: png, views: [front, { ...front, yaw: 18 }], landmarks: { faceCenter: [0.5, 0.4], mouth: [0.5, 0.6], eyes: [0.5, 0.35] } };
  assert.equal(errors(pack), "");
  assert.equal(errors({ ...pack, views: [front] }), "");
  for (const bad of [
    { lower: { ...front.lower, rows: 2 } }, { upper: { ...front.upper, shut: [1, 0] } }, { look: { ...front.look, box: [0, 0, 9, 4] } }, { rest: "https://example.com/a.png" },
    { turn: { ...front.turn, data: "AAAA" } }, { lower: null }, { yaw: 18 },
  ]) assert.match(errors({ ...pack, views: [{ ...front, ...bad }, pack.views[1]] }), /form of an illustration pack/);
  for (const bad of [{ views: [] }, { views: null }, { landmarks: { ...pack.landmarks, mouth: [0.5, 0.3] } }]) assert.match(errors({ ...pack, ...bad }), /form of an illustration pack/);
  assert.match(errors({ ...pack, extra: "https://example.com/a.png" }), /external image/);
});

test("photoface head turn: the share moves evenly between two drawn directions", () => {
  const views = [-10, 0, 10].map((yaw) => ({ yaw })), at = (yaw) => nearViews(views, yaw).filter((v) => v[1] > 0);
  assert.deepEqual(at(0), [[1, 1]]);
  assert.deepEqual(at(5), [[1, 0.5], [2, 0.5]]);
  assert.deepEqual(at(99), [[2, 1]]);
  for (let yaw = -10; yaw < 10; yaw += 0.5) {
    const shares = (y) => { const all = [0, 0, 0]; for (const [i, s] of nearViews(views, y)) all[i] += s; return all; };
    const a = shares(yaw), b = shares(yaw + 0.5);
    assert.ok(a.every((s, i) => Math.abs(s - b[i]) < 0.051));
  }
});

test("photoface mouth: a closed mouth takes about a tenth of a second to open, without overshoot", () => {
  const jaw = { x: 0, v: 0 }, steps = [];
  for (let i = 0; i < 60; i++) steps.push(follow(jaw, 1, 20, 1 / 60));
  assert.ok(steps[2] < 0.35 && steps[11] > 0.85 && Math.max(...steps) <= 1.0001);
});

test("photoface eyes settle on one drawn direction", () => {
  assert.equal(settleOn([-1, 0, 1], 0.45), 1);
  assert.equal(settleOn([-1, 0, 1], 0.55, 1), 1); // halfway: stay
  assert.equal(settleOn([-1, 0, 1], 0.8, 1), 2);
  assert.equal(settleOn([-1, 0, 1], 0.5, 2), 2);
});

test("photoface mouth: weights add up to one, and a closed mouth is one picture", () => {
  const lower = { open: [0, 0.5, 1], wide: [-1, 0, 1] };
  assert.deepEqual(mouthTiles(lower, 0, 0.3, [1, 0, 0]), [[0, 1]]);
  assert.deepEqual(mouthTiles(lower, 1, -1, [0, 1, 0]).filter((t) => t[1] > 0), [[7 + 4, 1]]);
  const all = mouthTiles(lower, 0.3, 0.4, [0.5, 0.3, 0.2]);
  assert.ok(Math.abs(all.reduce((sum, t) => sum + t[1], 0) - 1) < 1e-9);
  assert.ok(all.every(([i]) => i >= 0 && i < 21));
});

test("a long picture in the package does not slow the check down", () => {
  const { profile, design } = expandSeed(seed());
  const { files } = buildPackage(profile, design);
  files.set("generated/long.json", JSON.stringify("A".repeat(1_000_000)));
  const from = performance.now();
  validatePackage(files);
  assert.ok(performance.now() - from < 2000);
});

test("the head opens its mouth, blinks and keeps every weight between 0 and 1", () => {
  assert.deepEqual(weightsOf({}), {});
  assert.ok(weightsOf({ mouth: { aa: 1 } }).jaw_drop > weightsOf({ mouth: { ih: 1 } }).jaw_drop);
  assert.equal(weightsOf({ blinkL: 1 }).eyes_closed_l, 1);
  for (const v of Object.values(weightsOf({ mouth: { aa: 1, oh: 1, ee: 9 }, expr: { happy: 1, surprised: 1 }, blinkR: NaN }))) assert.ok(v >= 0 && v <= 1);
});
