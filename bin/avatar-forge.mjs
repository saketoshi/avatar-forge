#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import { createAgent } from "../src/agent.mjs";
import { readPackage, writeZip } from "../src/archive.mjs";
import { buildPackage } from "../src/build.mjs";
import { leakedEvidence, validatePackage } from "../src/validate.mjs";

const USAGE = `使い方:
  avatar-forge build <性格.json> <design.json> --out <フォルダ> [--approved]
  avatar-forge validate <フォルダまたはzip> [--public]
  avatar-forge chat <フォルダまたはzip> [--say <文>]
  avatar-forge demo <フォルダまたはzip> --out <ファイル.html>
  avatar-forge export <フォルダまたはzip> --out <ファイル.zip> [--public]

  --approved  AIが補った名前・外見・性格などを、利用者が確認して了承したときだけ付ける
  --public    ほかの人に渡す前提で検査する`;

const { values: opt, positionals } = parseArgs({
  allowPositionals: true,
  options: { out: { type: "string" }, say: { type: "string", multiple: true }, approved: { type: "boolean" }, public: { type: "boolean" }, help: { type: "boolean", short: "h" } },
});
const [command, ...args] = positionals;
const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));
const need = (value, what) => { if (!value) throw new Error(`${what}を指定してください\n\n${USAGE}`); return value; };
const write = (path, data) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, data); };

function load(path) {
  const files = readPackage(need(path, "パッケージ"));
  const { errors, warnings } = validatePackage(files, { visibility: opt.public ? "public" : "private" });
  for (const w of warnings) console.error(`注意: ${w}`);
  if (errors.length) throw new Error(`検査で問題が見つかりました\n- ${errors.join("\n- ")}`);
  const doc = (name) => JSON.parse(new TextDecoder().decode(files.get(`${name}.json`)));
  return { files, docs: Object.fromEntries(["manifest", "persona", "appearance", "voice", "agent", "dialogue"].map((n) => [n, doc(n)])) };
}

const commands = {
  build() {
    const [profilePath, designPath] = args;
    const out = need(opt.out, "--out");
    const previous = join(out, "manifest.json");
    // Rebuilding the same avatar keeps its identity and counts up the revision.
    const old = existsSync(previous) ? readJson(previous) : null;
    if (!old && existsSync(out)) throw new Error(`${out} はすでにあり、アバターのパッケージではありません`);
    const profile = readJson(need(profilePath, "性格のJSON"));
    const { files, evidence } = buildPackage(profile, readJson(need(designPath, "design.json")), {
      approved: opt.approved, ...(old ? { avatarId: old.avatar_id, revision: old.revision + 1 } : {}),
    });
    const { errors, warnings } = validatePackage(files);
    if (profile.subject.kind === "self") {
      for (const id of leakedEvidence(files, profile.evidence)) errors.push(`根拠 ${id} の原文がパッケージに残っています`);
    }
    if (errors.length) throw new Error(`検査で問題が見つかりました\n- ${errors.join("\n- ")}`);
    if (old) for (const a of old.assets) rmSync(join(out, a.path), { force: true });
    for (const [path, content] of files) write(join(out, path), content);
    write(join(`${out}.private`, "evidence.json"), evidence);
    for (const w of warnings) console.error(`注意: ${w}`);
    console.log(`作成しました: ${out} (${files.size}ファイル)\n根拠は別に保存しました: ${out}.private (人に渡さないでください)`);
  },
  validate() { load(args[0]); console.log("問題はありません"); },
  async chat() {
    const { docs } = load(args[0]);
    const agent = createAgent(docs);
    const name = docs.persona.character_name ?? "名前未定";
    const show = (r) => console.log(`${name}: ${r.utterance}  [${r.expression}/${r.gesture}]`);
    show(agent.greet());
    if (opt.say) { for (const s of opt.say) { console.log(`あなた: ${s}`); show(agent.respond(s)); } return; }
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    rl.setPrompt("あなた: "); rl.prompt();
    for await (const text of rl) { if (text.trim()) show(agent.respond(text)); rl.prompt(); }
  },
  async demo() {
    const { demoPage } = await import("../src/demo.mjs");
    const { docs, files } = load(args[0]);
    write(need(opt.out, "--out"), await demoPage(docs, new TextDecoder().decode(files.get("generated/system-prompt.md"))));
    console.log(`作成しました: ${opt.out}`);
  },
  export() {
    const { files } = load(args[0]);
    write(need(opt.out, "--out"), writeZip(files));
    console.log(`作成しました: ${opt.out}`);
  },
};

try {
  if (opt.help || !command) console.log(USAGE);
  else if (!Object.hasOwn(commands, command)) throw new Error(`不明なコマンドです: ${command}\n\n${USAGE}`);
  else await commands[command]();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
