// Builds the demo: one HTML file with the avatar, the conversation and the voice runtime, which opens from disk.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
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
    loader: { ".wasm": "binary", ".vrma": "binary" }, logLevel: "error", logOverride: { "empty-import-meta": "silent" }, plugins: [inlineWasm], ...extra,
  });
  return result.outputFiles[0].text;
}

const script = (s) => s.replace(/<\/(script)/gi, "<\\/$1").replace(/<!--/g, "<\\!--");
const data = (value) => JSON.stringify(value).replace(/</g, "\\u003c");
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

// The 3D view reads its textures through blob: URLs, so a page with 3D may also connect to blob:.
const csp = (with3d) => `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval' blob:; worker-src blob:; style-src 'unsafe-inline'; img-src data: blob:; connect-src ${with3d ? "blob: " : ""}https://huggingface.co https://*.hf.co https://api.anthropic.com http://localhost:* http://127.0.0.1:*">`;

/** The CC0 base models the cast needs, read from packages/avatar-view-vrm/assets/models (see its README). */
async function baseModels(cast) {
  const { pickModel } = await import("../packages/avatar-view-vrm/src/models.js");
  const out = {};
  for (const { docs } of cast) {
    const name = pickModel(docs.appearance.style);
    const path = resolve(root, "packages/avatar-view-vrm/assets/models", `${name}.vrm`);
    if (!existsSync(path)) throw new Error(`3Dモデル ${name} がありません。先に「npm run setup:3d」を実行してください`);
    out[name] = readFileSync(path);
  }
  return out;
}

/** chibi-tts's files from Hugging Face, kept in `cacheDir` and checked against the hashes chibi-runtime pins. */
async function voiceModels(cacheDir) {
  const { fetchModel, resolve: find } = await import(new URL("../node_modules/chibi-runtime/js/fetch.mjs", import.meta.url));
  const out = {};
  for (const [key, name] of [["tts", "chibi-tts"], ["yomi", "chibi-yomi"], ["words", "chibi-yomi:words"]]) {
    const { file } = find(name);
    const path = resolve(cacheDir, file.sha256);
    let data = existsSync(path) ? readFileSync(path) : null;
    if (!data || createHash("sha256").update(data).digest("hex") !== file.sha256) {
      data = Buffer.from(await fetchModel(name));
      mkdirSync(cacheDir, { recursive: true });
      writeFileSync(path, data);
    }
    out[key] = data;
  }
  return out;
}

/**
 * Returns {html, files}; `files` are what the page loads from beside it, only when `hosted`.
 * `cast` is [{docs, systemPrompt}], one or more avatars to talk to. `withVoice` puts the voice files (about 10 MB) in
 * the page, so that it speaks without a network. `with3d` adds the 3D view and its base models (about 4.5 MB each); the
 * page still opens as an illustration and switches on request. `hosted` leaves out what claude.ai provides itself.
 */
export async function demoPage(cast, { withVoice = false, with3d = false, hosted = false, cacheDir = resolve(root, ".cache") } = {}) {
  const speaks = cast.some(({ docs }) => docs.voice.provider === "chibi-tts");
  const names = cast.map(({ docs }) => docs.persona.character_name ?? "名前未定");
  const models = speaks && withVoice ? await voiceModels(cacheDir) : null;
  const files = new Map(hosted && models ? Object.entries(models).map(([key, bytes]) => [`voice-${key}.bin`, bytes]) : []);
  const carried = models && Object.fromEntries(Object.entries(models).map(([key, bytes]) => [key, hosted ? `./voice-${key}.bin` : bytes.toString("base64")]));
  const vrms = with3d ? await baseModels(cast) : null;
  if (hosted && vrms) for (const [name, bytes] of Object.entries(vrms)) files.set(`view-3d-${name}.vrm`, bytes);
  const fill = {
    CSP: hosted ? "" : csp(with3d),
    VRMMODELS: vrms ? data(Object.fromEntries(Object.entries(vrms).map(([name, bytes]) => [name, hosted ? `./view-3d-${name}.vrm` : bytes.toString("base64")]))) : "",
    VRMVIEW: with3d ? script(await bundle("view-vrm.mjs")) : "",
    TITLE: esc(names.join("・")),
    ABOUT: esc(`性格の違うアバター(${names.join("、")})と日本語で会話するページ。イラストのアバターが、表情と口の動きを付けて返事をする。`),
    CSS: readFileSync(resolve(web, "style.css"), "utf8"),
    DATA: data(cast.map(({ docs, systemPrompt }) => ({ ...docs, systemPrompt, hosted }))),
    MODELS: carried ? data(carried) : "",
    WORKER: speaks ? script(await bundle("voice.worker.mjs")) : "",
    APP: script(await bundle("app.mjs")),
  };
  const html = readFileSync(resolve(web, "index.html"), "utf8").replace(/\{\{([A-Z]+)\}\}/g, (_, key) => fill[key]);
  return { html, files };
}
