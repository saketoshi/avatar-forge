#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import { shortlist } from "../src/animal.mjs";
import { readPackage, writeZip } from "../src/archive.mjs";
import { buildPackage } from "../src/build.mjs";
import { createConversation } from "../src/conversation.mjs";
import { systemPrompt } from "../src/prompt.mjs";
import { expandSeed } from "../src/seed.mjs";
import { ILLUSTRATION, leakedEvidence, validatePackage } from "../src/validate.mjs";

const USAGE = `Usage:
  avatar-forge build <personality.json> <design.json> --out <folder> [--illustration <pack.json>] [--approved]
  avatar-forge seed <seed.json> --out <folder> [--illustration <pack.json>]
  avatar-forge animal <seed.json or personality.json>
  avatar-forge validate <folder or zip> [--public]
  avatar-forge chat <folder or zip> [--say <text>] [--claude | --local <URL> [--model <name>]]
  avatar-forge demo <folder or zip>... --out <file.html> [--with-voice] [--with-3d] [--hosted]
  avatar-forge export <folder or zip> --out <file.zip> [--public]

  --approved      add only after the user has checked and agreed to the name, looks, personality and so on that AI filled in
  --illustration  picture for the 2D appearance (made with packages/avatar-view/tools/build_illust_pack.py)
  --with-voice    put the voice data (about 13MB) into the HTML, so that it speaks without a network
  --with-3d       also put the 3D appearance (about 4.5MB each) into the HTML, to switch with the illustration on the page
  --hosted        build for a page published on claude.ai
  --claude        Claude writes the replies (uses credentials such as ANTHROPIC_API_KEY)
  --local         an OpenAI-compatible server on this computer (such as Ollama) writes the replies
  --public        check as something to be given to other people`;

const { values: opt, positionals } = parseArgs({
  allowPositionals: true,
  options: { out: { type: "string" }, say: { type: "string", multiple: true }, approved: { type: "boolean" }, illustration: { type: "string" }, public: { type: "boolean" }, "with-voice": { type: "boolean" }, "with-3d": { type: "boolean" }, hosted: { type: "boolean" }, claude: { type: "boolean" }, local: { type: "string" }, model: { type: "string" }, help: { type: "boolean", short: "h" } },
});
const [command, ...args] = positionals;
const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));
const need = (value, what) => { if (!value) throw new Error(`${what} is required\n\n${USAGE}`); return value; };
const write = (path, data) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, data); };

function load(path) {
  const files = readPackage(need(path, "a package"));
  const { errors, warnings } = validatePackage(files, { visibility: opt.public ? "public" : "private" });
  for (const w of warnings) console.error(`Note: ${w}`);
  if (errors.length) throw new Error(`The check found problems\n- ${errors.join("\n- ")}`);
  const doc = (name) => JSON.parse(new TextDecoder().decode(files.get(`${name}.json`)));
  const docs = Object.fromEntries(["manifest", "persona", "appearance", "voice", "agent", "dialogue"].map((n) => [n, doc(n)]));
  // Written anew from the checked persona: the copy in the package could have been changed by whoever sent it.
  const prompt = systemPrompt(docs.persona, files.has("generated/character-card.json") ? doc("generated/character-card").data?.scenario ?? "" : "");
  return { files, prompt, docs, illustration: files.has(ILLUSTRATION) ? JSON.parse(new TextDecoder().decode(files.get(ILLUSTRATION))) : null };
}

function build(profile, design) {
  const out = need(opt.out, "--out").replace(/(?<=.)[\\/]+$/, ""); // the evidence goes beside the package, never into it
  const previous = join(out, "manifest.json");
  // Rebuilding the same avatar keeps its identity and counts up the revision.
  const old = existsSync(previous) ? readJson(previous) : null;
  if (!old && existsSync(out)) throw new Error(`${out} already exists and is not an avatar package`);
  const { files, evidence } = buildPackage(profile, design, {
    approved: opt.approved, illustration: opt.illustration ? readJson(opt.illustration) : null, ...(old ? { avatarId: old.avatar_id, revision: old.revision + 1 } : {}),
  });
  const { errors, warnings } = validatePackage(files);
  if (profile.subject.kind === "self") {
    for (const id of leakedEvidence(files, profile.evidence)) errors.push(`the original text of evidence ${id} is still in the package`);
  }
  if (errors.length) throw new Error(`The check found problems\n- ${errors.join("\n- ")}`);
  if (old) { // only files that are really in the old package go, whatever paths its manifest names
    const present = readPackage(out);
    for (const { path } of old.assets ?? []) if (present.has(path)) rmSync(join(out, path));
  }
  for (const [path, content] of files) write(join(out, path), content);
  write(join(`${out}.private`, "evidence.json"), evidence);
  for (const w of warnings) console.error(`Note: ${w}`);
  console.log(`Created: ${out} (${files.size} files)\nThe evidence was saved separately: ${out}.private (do not give it to anyone)`);
}

const commands = {
  build() { build(readJson(need(args[0], "the personality JSON")), readJson(need(args[1], "design.json"))); },
  animal() {
    const { person, from, animals, note } = shortlist(readJson(need(args[0], "a seed or personality JSON")), 8);
    if (note) return console.log(note);
    console.log(`Compared: ${from.map((a) => `${a} ${person[a].toFixed(1)}`).join(", ")}`);
    for (const a of animals) console.log(`${a.distance.toFixed(2)}  ${a.id} (${a.ja}): ${a.known_for}`);
    console.log("A start for choosing, not a diagnosis: the values of the animals are guesses about popular images.");
  },
  seed() {
    const { profile, design } = expandSeed(readJson(need(args[0], "seed.json")));
    build(profile, design);
  },
  validate() { load(args[0]); console.log("No problems"); },
  async chat() {
    const { docs, prompt } = load(args[0]);
    const talk = createConversation(docs, prompt);
    if (opt.claude || opt.local) {
      const { claudeModel, localModel } = await import("../src/models.mjs");
      talk.setModel(opt.claude ? claudeModel({ model: opt.model }) : localModel({ url: opt.local, model: opt.model }));
    }
    const name = docs.persona.character_name ?? "(no name)";
    const show = (r) => {
      if (r.problem) console.error(`Note: ${r.problem} (continuing with the prepared lines)`);
      console.log(`${name}: ${r.utterance}  [${r.expression}/${r.gesture}]`);
    };
    const first = talk.start();
    if (opt.say) { for (const s of opt.say) { console.log(`You: ${s}`); show(await talk.respond(s)); } return; }
    show(first);
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    rl.setPrompt("You: "); rl.prompt();
    for await (const text of rl) { if (text.trim()) show(await talk.respond(text)); rl.prompt(); }
  },
  async demo() {
    const { demoPage } = await import("../src/demo.mjs");
    need(args[0], "a package");
    const cast = args.map(load).map(({ docs, prompt, illustration }) => ({ docs, illustration, systemPrompt: prompt }));
    const { html, files } = await demoPage(cast, { withVoice: opt["with-voice"], with3d: opt["with-3d"], hosted: opt.hosted });
    write(need(opt.out, "--out"), html);
    for (const [name, bytes] of files) write(join(dirname(opt.out), name), bytes);
    console.log(`Created: ${opt.out}`);
  },
  export() {
    const { files } = load(args[0]);
    write(need(opt.out, "--out"), writeZip(files));
    console.log(`Created: ${opt.out}`);
  },
};

try {
  if (opt.help || !command) console.log(USAGE);
  else if (!Object.hasOwn(commands, command)) throw new Error(`Unknown command: ${command}\n\n${USAGE}`);
  else await commands[command]();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
