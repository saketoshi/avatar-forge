#!/usr/bin/env node
// Downloads the CC0 base models listed in assets/models.json, checks their SHA-256, and writes
// texture-shrunk copies to assets/models/. The models are not committed to git.
//   node tools/fetch-models.mjs [Vivi Sakurada_Fumiriya ...]   (default: the models the demo uses)
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { optimizeVrm } from "./optimize-vrm.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const { source, models } = JSON.parse(await readFile(join(root, "assets/models.json"), "utf8"));
const characters = JSON.parse(await readFile(join(root, "demo/characters.json"), "utf8"));
const wanted = process.argv.length > 2 ? process.argv.slice(2) : [...new Set(Object.values(characters).map((c) => c.model))];
await mkdir(join(root, "assets/models"), { recursive: true });
for (const name of wanted) {
  const entry = models[name];
  if (!entry) throw new Error(`${name} is not listed in assets/models.json`);
  const out = join(root, "assets/models", `${name}.vrm`);
  if (existsSync(out)) { console.log(`${name}: already there`); continue; }
  const url = `${source.repository.replace("github.com", "raw.githubusercontent.com")}/${source.commit}/${source.path}/${name}.vrm`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  const digest = createHash("sha256").update(bytes).digest("hex");
  if (digest !== entry.sha256) throw new Error(`${name}: checksum mismatch (${digest})`);
  const small = await optimizeVrm(bytes, { max: 1024, format: "webp" });
  await writeFile(out, small);
  console.log(`${name}: ${(bytes.length / 1e6).toFixed(1)} MB -> ${(small.length / 1e6).toFixed(1)} MB`);
}
