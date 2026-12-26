#!/usr/bin/env node
// Builds the stand-alone demo as one HTML file that opens from file:// (models embedded, no fetch).
//   node tools/build-demo.mjs [--out dist/avatar-view-vrm-demo.html] [--models A,B,C]
import { build } from "esbuild";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const option = (name, fallback) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : fallback);
const out = resolve(option("out", join(root, "dist/avatar-view-vrm-demo.html")));
const characters = JSON.parse(await readFile(join(root, "demo/characters.json"), "utf8"));
const models = option("models", [...new Set(Object.values(characters).map((c) => c.model))].join(",")).split(",");

const virtualModels = {
  name: "virtual-models",
  setup(b) {
    b.onResolve({ filter: /^virtual:models$/ }, () => ({ path: "models", namespace: "virtual" }));
    b.onLoad({ filter: /.*/, namespace: "virtual" }, () => ({
      resolveDir: root,
      contents: `${models.map((m, i) => `import m${i} from "./assets/models/${m}.vrm";`).join("\n")}
import idle from "./assets/motions/Idle_Loop.vrma";
import talking from "./assets/motions/Idle_Talking_Loop.vrma";
export const MOTIONS = { idle, talking };
export const MODELS = {${models.map((m, i) => `${JSON.stringify(m)}: m${i}`).join(",")}};
export const CHARACTERS = ${JSON.stringify(characters)};`,
    }));
  },
};
const result = await build({
  entryPoints: [join(root, "demo/demo.js")], bundle: true, format: "esm", minify: true, write: false,
  loader: { ".vrm": "binary", ".vrma": "binary" }, plugins: [virtualModels], legalComments: "none", target: "es2022",
});
const script = result.outputFiles[0].text.replaceAll("</script", "<\\/script");
const html = (await readFile(join(root, "demo/index.html"), "utf8")).replace("/*BUNDLE*/", () => script);
await mkdir(dirname(out), { recursive: true });
await writeFile(out, html);
console.log(`${out}: ${(html.length / 1e6).toFixed(1)} MB (${models.join(", ")})`);
