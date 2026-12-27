#!/usr/bin/env node
// Builds the page that measures avatars on a phone: node research/device-bench/build.mjs [--splats <folder>] [--looks <names>] [--out <folder>]
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { build } from "esbuild";
import { buildPackage } from "../../src/build.mjs";
import { bundle, voiceModels } from "../../src/demo.mjs";

const { values: opt } = parseArgs({ options: { out: { type: "string" }, splats: { type: "string" }, looks: { type: "string" } } });
const here = fileURLToPath(new URL(".", import.meta.url)), root = resolve(here, "../..");
const out = resolve(opt.out ?? join(root, "dist/device-bench"));
if (existsSync(out)) {
  if (!existsSync(join(out, "looks.json"))) throw new Error(`${out} exists and was not made by this script`);
  rmSync(out, { recursive: true });
}
mkdirSync(out, { recursive: true });

const writeBytes = (name, bytes) => writeFileSync(join(out, name), JSON.stringify(bytes.toString("base64"))); // see loadBytes in src/looks/files.mjs
const json = (path) => JSON.parse(readFileSync(path, "utf8"));
function character(name) {
  const { files } = buildPackage(json(join(root, `examples/${name}/personality.json`)), json(join(root, `examples/${name}/design.json`)));
  const doc = (n) => JSON.parse(typeof files.get(n) === "string" ? files.get(n) : new TextDecoder().decode(files.get(n)));
  const persona = doc("persona.json");
  return { docs: { name: persona.character_name ?? name, appearance: doc("appearance.json"), persona: { personality: persona.personality } }, voice: doc("voice.json") };
}
const clerk = character("bright-clerk"), listener = character("photo-listener");
const looks = {
  voice: listener.voice, // one voice for all looks, so that they can be compared
  drawing: { file: "drawing.json", docs: clerk.docs },
  photo: { file: "photo.json", docs: listener.docs, photoreal: true },
};
copyFileSync(join(root, "examples/bright-clerk/illustration.json"), join(out, "drawing.json"));
copyFileSync(join(root, "examples/photo-listener/illustration.json"), join(out, "photo.json"));

const model = join(root, "packages/avatar-view-vrm/assets/models/Vivi.vrm");
if (existsSync(model)) { writeBytes("model3d.json", readFileSync(model)); looks.model3d = { file: "model3d.json", docs: clerk.docs }; }
else console.warn("without the 3D anime model: run `npm run setup:3d` first to measure it");

if (opt.splats) {
  mkdirSync(join(out, "splats"));
  for (const file of ["renderer.js", "skin.json", "animation.json", "gaussians.json"]) cpSync(join(opt.splats, file), join(out, "splats", file));
  looks.splats = { folder: "splats", photoreal: true };
  looks.splatsLight = { ...looks.splats, faceHere: true };
  looks.splatsLight2 = { ...looks.splatsLight, pixelRatio: 2 };
  looks.splatsLight1 = { ...looks.splatsLight, pixelRatio: 1 };
}

if (opt.looks) for (const name of Object.keys(looks)) if (name !== "voice" && !opt.looks.split(",").includes(name)) { if (looks[name].file) rmSync(join(out, looks[name].file)); delete looks[name]; }

for (const [name, bytes] of Object.entries(voiceModels([]))) writeBytes(`voice-${name}.json`, bytes);
writeFileSync(join(out, "voice-worker.js"), `${readFileSync(join(here, "src/worker-prelude.js"), "utf8")}\n${await bundle("../voice/worker.mjs")}`);
await build({
  entryPoints: [join(here, "src/bench.mjs")], bundle: true, splitting: true, format: "esm", outdir: out, target: "es2022", minify: true, logLevel: "warning",
  loader: { ".vrma": "binary" }, nodePaths: [join(root, "packages/avatar-view-vrm/node_modules")],
});
copyFileSync(join(here, "src/index.html"), join(out, "index.html"));
writeFileSync(join(out, "looks.json"), JSON.stringify(looks));
console.log(`${out}: ${Object.keys(looks).filter((k) => k !== "voice").join(", ")}`);
