// Builds the demo: one HTML file with the avatar, the conversation and the voice runtime, which opens from disk.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const web = fileURLToPath(new URL("../web/", import.meta.url));
const root = fileURLToPath(new URL("../", import.meta.url));

// chibi-runtime fetches its .wasm next to itself, which a page opened from disk cannot do; the bytes go in the bundle.
const inlineWasm = {
  name: "inline-wasm",
  setup(b) {
    b.onLoad({ filter: /chibi-runtime[\\/]js[\\/](tts|yomi)\.mjs$/ }, ({ path }) => {
      const imports = [];
      const contents = readFileSync(path, "utf8").replace(/new URL\("([^"]+_bg\.wasm)", import\.meta\.url\)/g, (_, file) => {
        imports.push(`import wasm${imports.length} from ${JSON.stringify(resolve(dirname(path), file))};`);
        return `wasm${imports.length - 1}`;
      });
      if (imports.length !== 2) throw new Error(`chibi-runtime's ${path} has changed; check src/demo.mjs`);
      return { contents: imports.join("\n") + contents, loader: "js" };
    });
  },
};

async function bundle(entry, extra = {}) {
  const result = await build({
    entryPoints: [resolve(web, entry)], absWorkingDir: root, bundle: true, write: false, minify: true, format: "iife", target: "es2022",
    loader: { ".wasm": "binary" }, logLevel: "error", logOverride: { "empty-import-meta": "silent" }, plugins: [inlineWasm], ...extra,
  });
  return result.outputFiles[0].text;
}

const script = (s) => s.replace(/<\/(script)/gi, "<\\/$1").replace(/<!--/g, "<\\!--");
const data = (value) => JSON.stringify(value).replace(/</g, "\\u003c");
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

export async function demoPage(docs, systemPrompt) {
  const worker = docs.voice.provider === "chibi-tts" ? await bundle("voice.worker.mjs") : "";
  const app = await bundle("app.mjs");
  const fill = {
    TITLE: esc(docs.persona.character_name ?? "アバター"),
    CSS: readFileSync(resolve(web, "style.css"), "utf8"),
    DATA: data({ ...docs, systemPrompt }),
    WORKER: script(worker),
    APP: script(app),
  };
  return readFileSync(resolve(web, "index.html"), "utf8").replace(/\{\{([A-Z]+)\}\}/g, (_, key) => fill[key]);
}
