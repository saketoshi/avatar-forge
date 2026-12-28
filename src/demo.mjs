// Builds the demo: one HTML file with the avatar, the conversation and the voice runtime, which opens from disk.
import { gzipSync } from "node:zlib";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const web = fileURLToPath(new URL("../web/", import.meta.url));
const root = fileURLToPath(new URL("../", import.meta.url));

// chibi-runtime fetches its .wasm next to itself, which a page opened from disk cannot do; the bytes go in the bundle.
export const inlineWasm = {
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

export async function bundle(entry, extra = {}) {
  const result = await build({
    entryPoints: [resolve(web, entry)], absWorkingDir: root, bundle: true, write: false, minify: true, format: "iife", nodePaths: [resolve(root, "packages/avatar-view-vrm/node_modules")], target: "es2022",
    loader: { ".wasm": "binary", ".vrma": "binary" }, logLevel: "error", logOverride: { "empty-import-meta": "silent" }, plugins: [inlineWasm], ...extra,
  });
  return result.outputFiles[0].text;
}

export const script = (s) => s.replace(/<\/(script)/gi, "<\\/$1").replace(/<!--/g, "<\\!--");
export const data = (value) => JSON.stringify(value).replace(/</g, "\\u003c");
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

// The 3D view reads its textures through blob: URLs, so a page with 3D may also connect to blob:.
export const csp = (with3d) => `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval' blob:; worker-src blob:; style-src 'unsafe-inline'; img-src data: blob:; connect-src ${with3d ? "blob: " : ""}https://api.anthropic.com http://localhost:* http://127.0.0.1:*">`;

/** The CC0 base models the cast needs, read from packages/avatar-view-vrm/assets/models (see its README). */
async function baseModels(cast) {
  const { pickModel } = await import("../packages/avatar-view-vrm/src/models.js");
  const out = {};
  for (const { docs } of cast) {
    if (docs.appearance.style.age === "elder") continue; // the base models are all young; this one stays an illustration
    const name = pickModel(docs.appearance.style);
    const path = resolve(root, "packages/avatar-view-vrm/assets/models", `${name}.vrm`);
    if (!existsSync(path)) throw new Error(`the 3D model ${name} is missing. Run "npm run setup:3d" first`);
    out[name] = readFileSync(path);
  }
  return out;
}

/** The voice's files, which voice/ carries; those of the Kansai accent (13 MB) only for a voice that speaks it. */
const VOICE_FILES = { tts: "assets/chibi-tts-cast-int4.gguf", yomi: "assets/chibi-yomi-int4.gguf", english: "assets/english.tsv" };
const KANSAI_FILES = { openjtalk: "vendor/openjtalk.wasm", dictionary: "assets/dictionary.bin.gz", placeholder: "vendor/placeholder.htsvoice" };
export const voiceModels = (voices) => Object.fromEntries(Object.entries({ ...VOICE_FILES, ...(voices.some((v) => v.dialect === "kansai") && KANSAI_FILES) }).map(([key, file]) => [key, readFileSync(resolve(root, "voice", file))]));

/** What each of `voices` has spoken beforehand (voice/tools/record-lines.py), of the texts in `texts` only. */
export function voiceLines(voices, texts) {
  const out = {};
  for (const id of new Set(voices.map((v) => v.voice_id))) {
    const path = resolve(root, "voice/lines", `${id}.json`);
    if (!existsSync(path)) continue;
    out[id] = Object.fromEntries(Object.entries(JSON.parse(readFileSync(path, "utf8"))).filter(([text]) => texts.has(text)));
  }
  return out;
}

/** Every string anywhere in a value. */
export const textsOf = (value) => new Set(typeof value === "string" ? [value] : value && typeof value === "object" ? Object.values(value).flatMap((v) => [...textsOf(v)]) : []);

/**
 * Returns {html, files}; `files` are what the page loads from beside it, only when `hosted`.
 * `cast` is [{docs, illustration, systemPrompt}], one or more avatars to talk to. `withVoice` puts the voice files (about 10 MB) in
 * the page, so that it speaks without a network. `with3d` adds the 3D view, its base models (about 1.5 MB each, packed) and the doll; the
 * page still opens as an illustration and switches on request. `hosted` leaves out what claude.ai provides itself.
 */
export async function demoPage(cast, { withVoice = false, with3d = false, hosted = false } = {}) {
  const speaks = cast.some(({ docs }) => docs.voice.provider === "chibi-tts");
  const names = cast.map(({ docs }) => docs.persona.character_name ?? "名前未定");
  const models = speaks && withVoice ? voiceModels(cast.map(({ docs }) => docs.voice)) : null;
  const files = new Map(hosted && models ? Object.entries(models).map(([key, bytes]) => [`voice-${key}.json`, JSON.stringify(bytes.toString("base64"))]) : []);
  const carried = models && Object.fromEntries(Object.entries(models).map(([key, bytes]) => [key, hosted ? `./voice-${key}.json` : bytes.toString("base64")]));
  const vrms = with3d ? await baseModels(cast) : null;
  if (hosted && vrms) for (const [name, bytes] of Object.entries(vrms)) files.set(`view-3d-${name}.bin`, bytes);
  const fill = {
    CSP: hosted ? "" : csp(with3d),
    VRMMODELS: vrms ? data(Object.fromEntries(Object.entries(vrms).map(([name, bytes]) => [name, hosted ? `./view-3d-${name}.bin` : gzipSync(bytes, { level: 9 }).toString("base64")]))) : "",
    VRMVIEW: with3d ? script(await bundle("view-vrm.mjs")) : "",
    DOLLVIEW: with3d ? script(await bundle("view-doll.mjs")) : "",
    TITLE: esc(names.join("・")),
    ABOUT: esc(`性格の違うアバター(${names.join("、")})と日本語で会話するページ。イラストのアバターが、表情と口の動きを付けて返事をする。`),
    CSS: readFileSync(resolve(web, "style.css"), "utf8"),
    DATA: data(cast.map(({ docs, illustration, systemPrompt }) => ({ ...docs, illustration, systemPrompt, hosted }))),
    MODELS: carried ? data(carried) : "",
    LINES: models ? data(voiceLines(cast.map(({ docs }) => docs.voice), textsOf(cast.map(({ docs }) => docs.dialogue)))) : "",
    WORKER: models ? script(await bundle("../voice/worker.mjs")) : "",
    APP: script(await bundle("app.mjs")),
  };
  const html = readFileSync(resolve(web, "index.html"), "utf8").replace(/\{\{([A-Z]+)\}\}/g, (_, key) => fill[key]);
  return { html, files };
}
