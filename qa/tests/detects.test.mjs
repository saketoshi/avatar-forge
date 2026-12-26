// The checks are only worth something if they notice damage. Each test breaks the example page one way and names the
// check that has to see it; the untouched page has to stay clean.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { audioChecks } from "../lib/audio.mjs";
import * as browserChecks from "../lib/browser.mjs";
import { distance, sounds } from "../lib/hear.mjs";
import { compare, judge, METRICS } from "../lib/metrics.mjs";
import { diff } from "../lib/pixels.mjs";
import { staticChecks } from "../lib/static.mjs";
import { pairOf, resolveTarget } from "../lib/targets.mjs";

const root = new URL("../../", import.meta.url).pathname;
const work = mkdtempSync(join(tmpdir(), "avatar-qa-test-"));
let page, plain, browser, serial = 0;

before(async () => {
  [page] = resolveTarget(root, join(work, "t")).pages;
  assert.equal(page.buildError, undefined);
  plain = readFileSync(page.html, "utf8");
  browser = await browserChecks.launch();
});
after(async () => { await browser?.close(); rmSync(work, { recursive: true, force: true }); });

/** The example page with one thing changed. A change that no longer applies fails here, not silently. */
function broken(from, to, html = plain) {
  const text = html.replace(from, () => to);
  assert.notEqual(text, html, `${from} がページにありません`);
  const file = join(work, `broken${++serial}.html`);
  writeFileSync(file, text);
  return { html: file, index: 0 };
}
const addScript = (code) => broken("</body>", `<script>${code}</script></body>`);
const addStyle = (css) => broken("</head>", `<style>${css}</style></head>`);
/** The avatar draws nothing new from three seconds after the page opens. */
const stopped = () => broken("</head>", "<style>#figure *{animation:none!important}</style><script>{const next=requestAnimationFrame;window.requestAnimationFrame=(f)=>performance.now()>3000?0:next(f)}</script></head>");
const has = (list, pattern) => assert.ok(list.some((x) => pattern.test(x)), `${pattern} が見つかりません: ${JSON.stringify(list)}`);

describe("the page as it is", { concurrency: 4 }, () => {
  test("has no gate failures, and looks the same twice, give or take a blink", async () => {
    const one = {}, two = {};
    const [b, l] = await Promise.all([browserChecks.behaviour(browser, page, {}), browserChecks.looks(browser, page, one), browserChecks.looks(browser, page, two)]);
    // The example's own faults on small screens are for run.mjs to report. On a roomy one it has none to find.
    const roomy = l.layout_problems.filter((p) => p.startsWith("768x1024"));
    assert.deepEqual([b.behaviour_failures, b.console_errors, roomy, l.same_faces], [[], [], [], []]);
    for (const name of Object.keys(one)) assert.ok(diff(one[name], two[name]).ratio < 0.005, name);
  });
  test("keeps quiet, passes axe, and is well-formed", async () => {
    const [q, a, s] = await Promise.all([browserChecks.quiet(browser, page), browserChecks.accessibility(browser, page), staticChecks(page)]);
    assert.deepEqual([q.outside_requests, a.a11y_serious, s.secrets, s.package_errors, s.data_missing], [[], [], [], [], []]);
  });
});

describe("damage is noticed", { concurrency: 4 }, () => {
  test("an exception", async () => has((await browserChecks.behaviour(browser, addScript("setTimeout(()=>{throw new Error('planted')},50)"), {})).console_errors, /planted/));
  test("input treated as HTML", async () => {
    const file = addScript("new MutationObserver(()=>{for(const p of document.querySelectorAll('.you p:not([x])')){p.setAttribute('x','');p.innerHTML=p.textContent}}).observe(document.getElementById('log'),{childList:true})");
    has((await browserChecks.behaviour(browser, file, {})).behaviour_failures, /HTMLとして解釈/);
  });
  test("a page that never answers", async () => {
    const file = addScript("document.getElementById('form').onsubmit=e=>e.preventDefault()");
    has((await browserChecks.behaviour(browser, file, {})).behaviour_failures, /会話1.*返事がありません/);
  });
  test("a request nobody allowed", async () => has((await browserChecks.quiet(browser, broken(/<meta http-equiv="Content-Security-Policy"[^>]*>/, "<script>fetch('https://tracker.example/x').catch(()=>{})</script>"))).outside_requests, /tracker/));
  test("a layout too wide, and faces that never change", async () => {
    const wide = await browserChecks.looks(browser, addStyle("main{min-width:900px}"), {});
    has(wide.layout_problems, /390x844: 横スクロール/);
    const still = await browserChecks.looks(browser, stopped(), {});
    has(still.same_faces, /同じ絵/);
  });
  test("an avatar that is not there", async () => {
    const { avatar_drawn } = await browserChecks.looks(browser, addStyle("#figure>*{opacity:0!important}"), {});
    const metric = METRICS.find((m) => m.id === "avatar_drawn");
    assert.equal(judge(metric, avatar_drawn, null).verdict, "fail", `${avatar_drawn}%`);
  });
  test("a head behind the decoration, and one above the edge", async () => {
    const [behind, above] = await Promise.all([addStyle(".awning{display:block!important;height:45%!important;z-index:9!important}"), addStyle("#figure{transform:translateY(-35%)}")].map((f) => browserChecks.looks(browser, f, {})));
    has(behind.layout_problems, /飾りに隠れ/);
    has(above.layout_problems, /上端で切れ/);
  });
  test("a frozen avatar", async () => {
    const { idle_moving } = await browserChecks.motion(browser, stopped());
    assert.match(judge(METRICS.find((m) => m.id === "idle_moving"), idle_moving, 80).verdict, /worse|fail/, `${idle_moving}%`);
  });
  test("a voice that plays silence", async (t) => {
    if (!page.voiceHtml) return t.skip("この版は声のデータを持っていません");
    const file = broken("</head>", "<script>AudioBuffer.prototype.copyToChannel=()=>{}</script></head>", readFileSync(page.voiceHtml, "utf8"));
    const folder = mkdtempSync(join(work, "voice-"));
    await browserChecks.voice(browser, file, folder, { script: browserChecks.SCRIPT.slice(0, 1) });
    has((await audioChecks(folder)).audio_problems, /音が入っていません/);
  });
  test("text too pale to read", async () => has((await browserChecks.accessibility(browser, addStyle(".line p{color:#ccc!important}"))).a11y_serious, /color-contrast/));
  test("a key, and a real person's words", async () => {
    const file = join(work, "leak.html");
    const words = "昨日は母と三時間も電話してしまった";
    writeFileSync(file, plain.replace('"persona":{', () => `"persona":{"note":"sk-abcdefghijklmnopqrstuvwx ${words}",`));
    const evidence = join(work, "evidence.json");
    writeFileSync(evidence, JSON.stringify({ subject: { kind: "self" }, evidence: [{ id: "EV01", text: words }] }));
    const r = await staticChecks({ html: file, evidence });
    assert.equal(r.secrets.length, 1);
    assert.deepEqual(r.evidence_quotes, ["EV01"]);
  });
});

test("recordings: silence, clipping and a missing file are noticed, a clean one is not", async () => {
  const dir = mkdtempSync(join(work, "audio-"));
  const make = (name, source, filter) => execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", source, "-af", filter, join(dir, name)]);
  make("ok.wav", "sine=300:duration=2", "volume=2,tremolo=f=5:d=0.6");
  make("silent.wav", "anullsrc=r=24000:cl=mono:d=2", "anull");
  make("loud.wav", "sine=300:duration=2", "volume=30");
  const text = "いらっしゃいませ、こんにちは";
  writeFileSync(join(dir, "lines.json"), JSON.stringify(["ok.wav", "silent.wav", "loud.wav", "gone.wav"].map((file) => ({ file, text }))));
  const { audio_problems } = await audioChecks(dir);
  has(audio_problems, /silent\.wav: 音が入っていません/);
  has(audio_problems, /loud\.wav: 音割れ/);
  has(audio_problems, /gone\.wav: ファイルがありません/);
  assert.ok(!audio_problems.some((p) => p.startsWith("ok.wav")), audio_problems.join());
});

test("old problems are told apart from new ones, and noise is not a change", () => {
  const verdicts = (now, old) => Object.fromEntries(compare(now, old).map((r) => [r.metric.id, [r.verdict, r.known]]));
  const v = verdicts(
    { console_errors: ["a"], layout_problems: ["x", "y"], ready_ms: 260, fps_idle: 30, heap_mb: 40, html_problems: [], cls: null },
    { console_errors: ["a"], layout_problems: ["x"], ready_ms: 200, fps_idle: 60, heap_mb: 10, html_problems: ["h"], cls: 0 });
  assert.deepEqual(v, { console_errors: ["fail", true], layout_problems: ["fail", false], ready_ms: ["same", false], fps_idle: ["worse", false], heap_mb: ["worse", false], html_problems: ["better", false], cls: ["unknown", false] });
});

test("readings that sound the same are the same, and a wrong one is counted", () => {
  assert.equal(sounds("トウキョウト"), sounds("トーキョート"));
  assert.equal(sounds("センセイ、ツヅク"), sounds("センセー ツズク"));
  assert.equal(distance(sounds("イチニチ"), sounds("ツイタチ")), 3);
});

test("a page is checked once more for each look asked for", () => {
  const file = join(work, "one.html");
  writeFileSync(file, '<script id="data" type="application/json">[{"persona":{"character_name":"甲"}},{"persona":{"character_name":"乙"}}]</script>');
  const { pages } = resolveTarget(file, work, { views: ["2d"] });
  assert.deepEqual(pages.map((p) => [p.name, p.index, p.view]), [["甲", 0, undefined], ["甲-2d", 0, "2d"], ["乙", 1, undefined], ["乙-2d", 1, "2d"]]);
});

test("characters are compared by name when a file has several, and by file when it has one", () => {
  const file = (name, ...names) => {
    writeFileSync(join(work, name), `<script id="data" type="application/json">${JSON.stringify(names.map((n) => ({ persona: { character_name: n } })))}</script>`);
    return resolveTarget(join(work, name), work, { views: ["2d"] });
  };
  const names = (now, old) => now.pages.map((p) => pairOf(p, now, old)?.name);
  assert.deepEqual(names(file("new.html", "乙", "甲"), file("old.html", "甲", "乙")), ["乙", "乙-2d", "甲", "甲-2d"]);
  assert.deepEqual(names(file("after.html", "甲"), file("before.html", "甲")), ["before", "before-2d"]);
});
