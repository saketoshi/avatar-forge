import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { buildPackage } from "../src/build.mjs";
import { demoPage } from "../src/demo.mjs";
import { pickModel } from "../packages/avatar-view-vrm/src/models.js";
import { createTextVisemes, textToMorae } from "../packages/avatar-view-vrm/src/kana.js";
import { readFileSync } from "node:fs";

const example = (file) => JSON.parse(readFileSync(new URL(`../examples/kansai-clerk/${file}`, import.meta.url), "utf8"));
const cast = () => {
  const { files } = buildPackage(example("personality.json"), example("design.json"));
  const text = (name) => new TextDecoder().decode(files.get(name));
  const docs = Object.fromEntries(["manifest", "persona", "appearance", "voice", "agent", "dialogue"].map((n) => [n, JSON.parse(text(`${n}.json`))]));
  return [{ docs, systemPrompt: text("generated/system-prompt.md") }];
};
const part = (html, id) => html.match(new RegExp(`<script id="${id}"[^>]*>([\\s\\S]*?)</script>`))[1];

test("a page built without 3D carries none of it", async () => {
  const { html } = await demoPage(cast());
  assert.equal(part(html, "view-3d"), "");
  assert.equal(part(html, "view-3d-models"), "");
  assert.ok(!/connect-src blob:/.test(html));
});

test("a page built with 3D carries the view and the base model its character needs", { skip: !existsSync(fileURLToPath(new URL("../packages/avatar-view-vrm/assets/models/Vivi.vrm", import.meta.url))) && "run npm run setup:3d first" }, async () => {
  const { html } = await demoPage(cast(), { with3d: true });
  assert.ok(part(html, "view-3d").includes("avatarForge3d"));
  assert.deepEqual(Object.keys(JSON.parse(part(html, "view-3d-models"))), ["Vivi"]);
  assert.ok(/connect-src blob:/.test(html));
  assert.ok(!/<(script|link|img)[^>]+(src|href)=/.test(html.replace(part(html, "view-3d"), "")));
});

test("every hair shape has a base model", () => {
  for (const shape of ["bob", "short", "long", "ponytail", undefined]) assert.ok(pickModel({ hair: { shape } }));
  assert.equal(pickModel({ vrm: { model: "Vita" } }), "Vita");
});

test("text becomes mouth shapes: kana by vowel, pauses closed", () => {
  assert.deepEqual(textToMorae("あきすてお").map((m) => m.vowel), ["aa", "ih", "ou", "ee", "oh"]);
  assert.deepEqual(textToMorae("きゃ、ん").map((m) => m.vowel), ["aa", null, null]);
  assert.deepEqual(textToMorae("カー").map((m) => m.vowel), ["aa", "aa"]);
  const at = createTextVisemes("あ。");
  assert.ok(at(0.15).aa > 0.4);
  assert.equal(Object.values(at(0.9)).reduce((a, b) => a + b), 0);
});
