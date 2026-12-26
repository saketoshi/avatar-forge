#!/usr/bin/env node
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { audioChecks } from "./lib/audio.mjs";
import * as browserChecks from "./lib/browser.mjs";
import { lighthouseRun } from "./lib/lighthouse.mjs";
import { compare } from "./lib/metrics.mjs";
import { pictures, writeReport } from "./lib/report.mjs";
import { staticChecks } from "./lib/static.mjs";
import { resolveTarget, voiceCache } from "./lib/targets.mjs";

const USAGE = `使い方:
  node run.mjs [--new <対象>] [--old <対象>] [--out <フォルダ>] [--only <キャラ>] [--quick] [--views <見た目>]
               [--audio-new <フォルダ>] [--audio-old <フォルダ>] [--asr-model <ファイル>]

  対象はHTMLファイル、HTMLの入ったフォルダ、avatar-forgeのフォルダ、gitの版(ブランチ名やコミット)のどれか。
  --new を省くと、いま手元にあるコードを調べます。--old を省くと、比較なしで調べます。
  --asr-model は聞き取りに使う chibi-asr の .gguf です。省くと .cache の中を探し、なければ読み誤りは調べません。
  --views は、最初の表示のほかに調べる見た目です。例: --views 2d,doll,3d (3dは先に npm run setup:3d)。
  速度は1キャラだけで計ります。--quick は速度の計測とLighthouseを省きます。

終了コード: 0 新しい問題なし / 1 新しい問題あり / 2 検査を動かせない`;

const { values: opt } = parseArgs({ options: {
  new: { type: "string", default: resolve(import.meta.dirname, "..") }, old: { type: "string" }, out: { type: "string", default: "out/latest" }, only: { type: "string" },
  quick: { type: "boolean" }, views: { type: "string" }, "audio-new": { type: "string" }, "audio-old": { type: "string" }, "asr-model": { type: "string" }, help: { type: "boolean", short: "h" },
} });

// chibi-asr's file under the name chibi-runtime 0.6.0 pins it by, where the build keeps the voice files too.
const cachedAsr = join(voiceCache, "bdf20f38572f970f72bda717acc3f0024db5cf0cf1217483dd848fe472cd50f1");
const asrModel = opt["asr-model"] ?? (existsSync(cachedAsr) ? cachedAsr : null);

const views = opt.views?.split(",") ?? [];

const say = (text) => console.error(text);

/** Runs a check; when the tool itself breaks, that is recorded instead of passing for a clean result. */
async function guard(result, name, fn) {
  try { Object.assign(result, await fn()); } catch (error) { if (error.notOffered) say(`${name}: ${error.message}。飛ばします`); else result.tool_failures.push(`${name}: ${error.message.split("\n")[0]}`); }
}

async function each(jobs, limit) {
  const queue = [...jobs];
  await Promise.all(Array.from({ length: limit }, async () => { while (queue.length) await queue.shift()(); }));
}

async function main() {
  const startedAt = new Date().toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" }) + " JST";
  const work = mkdtempSync(join(tmpdir(), "avatar-qa-"));
  const targets = [];
  try {
    const now = resolveTarget(opt.new, join(work, "new"), { views }); targets.push(now);
    const before = opt.old ? resolveTarget(opt.old, join(work, "old"), { views }) : null; if (before) targets.push(before);
    // A single file against a single file is compared whatever the two are called.
    const pair = (page) => before?.pages.find((p) => (now.single && before.single ? p.index === page.index && p.view === page.view : p.name === page.name)) ?? null;
    const wanted = now.pages.filter((p) => !opt.only || p.name === opt.only || views.some((v) => p.name === `${opt.only}-${v}`));
    if (!wanted.length) throw new Error("調べるキャラがありません");

    const sides = wanted.flatMap((page) => [{ page }, ...(pair(page) ? [{ page: pair(page) }] : [])]);
    for (const s of sides) { s.result = { tool_failures: [], build_errors: s.page.buildError ? [s.page.buildError] : [] }; s.shots = {}; }
    const live = sides.filter((s) => s.page.html);

    say(`${wanted.length}キャラ、${sides.length}ページを調べます`);
    await each(live.map((s) => () => guard(s.result, "ファイルの検査", () => staticChecks(s.page))), 4);
    // Speed belongs to the code, not to the character, so one of them stands for all.
    const model = wanted.find((p) => p.html && !p.view && pair(p)?.html) ?? wanted[0];
    const timed = live.filter((s) => s.page === model || s.page === pair(model));
    if (!opt.quick) {
      say("速度を計測中(ほかの検査は止めています)");
      const runs = new Map(timed.map((s) => [s, []]));
      // Alternating the versions spreads any slow spell of the machine over both.
      for (let i = 0; i < 3; i++) for (const s of timed) await guard(s.result, "速度の計測", async () => { runs.get(s).push(await browserChecks.perfRun(s.page)); });
      for (const s of timed) if (runs.get(s).length) Object.assign(s.result, browserChecks.mergePerf(runs.get(s)));
      for (const s of live.filter((x) => x.page.view && x.page.name.startsWith(`${model.name}-`))) await guard(s.result, "速度の計測", async () => {
        const { fps_idle, fps_speaking } = await browserChecks.perfRun(s.page);
        return { fps_idle, fps_speaking };
      });
      for (const s of timed) await guard(s.result, "Lighthouse", () => lighthouseRun(s.page.html));
    }
    say("操作、見た目、動き、アクセシビリティを確認中");
    const browser = await browserChecks.launch();
    try {
      const { behaviour, looks, accessibility, quiet, motion } = browserChecks;
      await each(live.flatMap((s) => (s.page.view ? [
        () => guard(s.result, "見た目", () => looks(browser, s.page, s.shots)),
      ] : [
        () => guard(s.result, "操作", () => behaviour(browser, s.page, s.shots)),
        () => guard(s.result, "見た目", () => looks(browser, s.page, s.shots)),
        () => guard(s.result, "アクセシビリティ", () => accessibility(browser, s.page)),
        () => guard(s.result, "外部通信", () => quiet(browser, s.page)),
        () => guard(s.result, "動き", () => motion(browser, s.page)),
      ])), Math.max(2, Math.min(4, availableParallelism())));
      say("声を録って確認中");
      const record = (s) => guard(s.result, "声", async () => {
        const folder = join(work, `voice${live.indexOf(s)}`);
        mkdirSync(folder);
        const { lines, voice_ready_ms, voice_first_ms, ...r } = await browserChecks.voice(browser, s.page, folder);
        if (lines) s.recordings = folder;
        // Waiting times count only where nothing else was running.
        return timed.includes(s) && !opt.quick ? { ...r, voice_ready_ms, voice_first_ms } : r;
      });
      await each(timed.map((s) => () => record(s)), 1);
      await each(live.filter((s) => !timed.includes(s) && !s.page.view).map((s) => () => record(s)), 4);
      await each(live.filter((s) => s.recordings).map((s) => () => guard(s.result, "声の検査", () => audioChecks(s.recordings, asrModel))), 4);
    } finally { await browser.close(); }

    const byPage = new Map(sides.map((s) => [s.page, s]));
    const characters = wanted.map((page) => {
      const a = byPage.get(page), b = byPage.get(pair(page));
      const inShots = Object.entries(a.shots).filter(([k]) => k.startsWith("会話"));
      return { name: page.name, rows: compare(a.result, b?.result), pictures: pictures(a.shots, b?.shots), talkShots: Object.fromEntries(inShots), talk: a.result.talk, audio: a.result.audio, recordings: a.recordings };
    });
    if (opt["audio-new"]) {
      const listen = async (folder) => { const r = { tool_failures: [] }; await guard(r, "音声", () => audioChecks(folder, asrModel)); return r; };
      const a = await listen(opt["audio-new"]), b = opt["audio-old"] ? await listen(opt["audio-old"]) : null;
      characters.push({ name: "音声", rows: compare(a, b), pictures: [], talkShots: {}, audio: a.audio });
    }
    const out = resolve(opt.out);
    const { fresh, old } = writeReport(out, { labels: { now: now.label, before: before?.label ?? null }, characters, startedAt, environment: `${process.platform} ${availableParallelism()}コア、ヘッドレスChromium` });
    console.log(`新しい問題 ${fresh}件、前からの問題 ${old}件\n${join(out, "report.html")}`);
    process.exitCode = fresh ? 1 : 0;
  } finally {
    for (const t of targets) t.cleanup();
    rmSync(work, { recursive: true, force: true });
  }
}

if (opt.help) console.log(USAGE);
else await main().catch((error) => { console.error(error.message); process.exitCode = 2; });
