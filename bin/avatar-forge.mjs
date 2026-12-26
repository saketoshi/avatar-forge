#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import { readPackage, writeZip } from "../src/archive.mjs";
import { buildPackage } from "../src/build.mjs";
import { createConversation } from "../src/conversation.mjs";
import { systemPrompt } from "../src/prompt.mjs";
import { ILLUSTRATION, leakedEvidence, validatePackage } from "../src/validate.mjs";

const USAGE = `使い方:
  avatar-forge build <性格.json> <design.json> --out <フォルダ> [--illustration <パック.json>] [--approved]
  avatar-forge validate <フォルダまたはzip> [--public]
  avatar-forge chat <フォルダまたはzip> [--say <文>] [--claude | --local <URL> [--model <名前>]]
  avatar-forge demo <フォルダまたはzip>... --out <ファイル.html> [--with-voice] [--with-3d] [--hosted]
  avatar-forge export <フォルダまたはzip> --out <ファイル.zip> [--public]

  --approved  AIが補った名前・外見・性格などを、利用者が確認して了承したときだけ付ける
  --illustration  2Dの姿に使う絵(packages/avatar-view/tools/build_illust_pack.py で作る)
  --with-voice 声のデータ(約13MB)をHTMLに入れ、通信なしで話せるようにする
  --with-3d   3Dの姿(1体 約4.5MB)もHTMLに入れ、ページ上でイラストと切り替えられるようにする
  --hosted    claude.aiで公開するページ用に作る
  --claude    Claudeが返事を考える(ANTHROPIC_API_KEYなどの認証情報を使う)
  --local     手元のOpenAI互換サーバー(Ollamaなど)が返事を考える
  --public    ほかの人に渡す前提で検査する`;

const { values: opt, positionals } = parseArgs({
  allowPositionals: true,
  options: { out: { type: "string" }, say: { type: "string", multiple: true }, approved: { type: "boolean" }, illustration: { type: "string" }, public: { type: "boolean" }, "with-voice": { type: "boolean" }, "with-3d": { type: "boolean" }, hosted: { type: "boolean" }, claude: { type: "boolean" }, local: { type: "string" }, model: { type: "string" }, help: { type: "boolean", short: "h" } },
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
  const docs = Object.fromEntries(["manifest", "persona", "appearance", "voice", "agent", "dialogue"].map((n) => [n, doc(n)]));
  // Written anew from the checked persona: the copy in the package could have been changed by whoever sent it.
  const prompt = systemPrompt(docs.persona, files.has("generated/character-card.json") ? doc("generated/character-card").data?.scenario ?? "" : "");
  return { files, prompt, docs, illustration: files.has(ILLUSTRATION) ? JSON.parse(new TextDecoder().decode(files.get(ILLUSTRATION))) : null };
}

const commands = {
  build() {
    const [profilePath, designPath] = args;
    const out = need(opt.out, "--out").replace(/(?<=.)[\\/]+$/, ""); // the evidence goes beside the package, never into it
    const previous = join(out, "manifest.json");
    // Rebuilding the same avatar keeps its identity and counts up the revision.
    const old = existsSync(previous) ? readJson(previous) : null;
    if (!old && existsSync(out)) throw new Error(`${out} はすでにあり、アバターのパッケージではありません`);
    const profile = readJson(need(profilePath, "性格のJSON"));
    const { files, evidence } = buildPackage(profile, readJson(need(designPath, "design.json")), {
      approved: opt.approved, illustration: opt.illustration ? readJson(opt.illustration) : null, ...(old ? { avatarId: old.avatar_id, revision: old.revision + 1 } : {}),
    });
    const { errors, warnings } = validatePackage(files);
    if (profile.subject.kind === "self") {
      for (const id of leakedEvidence(files, profile.evidence)) errors.push(`根拠 ${id} の原文がパッケージに残っています`);
    }
    if (errors.length) throw new Error(`検査で問題が見つかりました\n- ${errors.join("\n- ")}`);
    if (old) { // only files that are really in the old package go, whatever paths its manifest names
      const present = readPackage(out);
      for (const { path } of old.assets ?? []) if (present.has(path)) rmSync(join(out, path));
    }
    for (const [path, content] of files) write(join(out, path), content);
    write(join(`${out}.private`, "evidence.json"), evidence);
    for (const w of warnings) console.error(`注意: ${w}`);
    console.log(`作成しました: ${out} (${files.size}ファイル)\n根拠は別に保存しました: ${out}.private (人に渡さないでください)`);
  },
  validate() { load(args[0]); console.log("問題はありません"); },
  async chat() {
    const { docs, prompt } = load(args[0]);
    const talk = createConversation(docs, prompt);
    if (opt.claude || opt.local) {
      const { claudeModel, localModel } = await import("../src/models.mjs");
      talk.setModel(opt.claude ? claudeModel({ model: opt.model }) : localModel({ url: opt.local, model: opt.model }));
    }
    const name = docs.persona.character_name ?? "名前未定";
    const show = (r) => {
      if (r.problem) console.error(`注意: ${r.problem}。用意したセリフで続けます`);
      console.log(`${name}: ${r.utterance}  [${r.expression}/${r.gesture}]`);
    };
    const first = talk.start();
    if (opt.say) { for (const s of opt.say) { console.log(`あなた: ${s}`); show(await talk.respond(s)); } return; }
    show(first);
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    rl.setPrompt("あなた: "); rl.prompt();
    for await (const text of rl) { if (text.trim()) show(await talk.respond(text)); rl.prompt(); }
  },
  async demo() {
    const { demoPage } = await import("../src/demo.mjs");
    need(args[0], "パッケージ");
    const cast = args.map(load).map(({ docs, prompt, illustration }) => ({ docs, illustration, systemPrompt: prompt }));
    const { html, files } = await demoPage(cast, { withVoice: opt["with-voice"], with3d: opt["with-3d"], hosted: opt.hosted });
    write(need(opt.out, "--out"), html);
    for (const [name, bytes] of files) write(join(dirname(opt.out), name), bytes);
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
