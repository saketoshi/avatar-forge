#!/usr/bin/env node
// Opens the built demo in headless Chromium and checks that the avatar really moves:
// it loads, blinks, changes expression, moves its mouth and plays gestures, with no console errors.
//   node tools/check-demo.mjs [dist/avatar-view-vrm-demo.html] [--shots dir]
import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
let chromium;
for (const name of ["playwright", "playwright-core"]) {
  try { ({ chromium } = require(name)); break; } catch {}
  try { ({ chromium } = createRequire("/")(name)); break; } catch {}
}
if (!chromium) { console.error("playwright is not installed"); process.exit(2); }

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const shots = args.includes("--shots") ? resolve(args[args.indexOf("--shots") + 1]) : null;
const file = resolve(args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--shots") ?? join(root, "dist/avatar-view-vrm-demo.html"));
if (shots) await mkdir(shots, { recursive: true });

const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const results = [];
let failed = 0;
const check = (name, ok, detail = "") => { results.push({ name, ok, detail }); if (!ok) failed++; console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` (${detail})` : ""}`); };

for (const [label, viewport] of [["pc", { width: 1280, height: 800 }], ["phone", { width: 390, height: 844 }]]) {
  for (const character of ["bright-clerk", "quiet-researcher", "caring-worrier"]) {
    const page = await browser.newPage({ viewport });
    const errors = [];
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    page.on("pageerror", (e) => errors.push(e.message));
    const started = Date.now();
    await page.goto(`file://${file}?manual&character=${character}`);
    await page.waitForFunction("window.avatarReady", null, { timeout: 120000 });
    const loadMs = Date.now() - started;
    const id = `${label}/${character}`;
    const run = (js) => page.evaluate(`(() => { const v = avatarView; ${js} })()`);
    const stage = await page.$("#afv3-stage");
    const shot = async (name) => { if (shots) await stage.screenshot({ path: join(shots, `${label}-${character}-${name}.jpg`), quality: 80 }); };

    check(`${id} loads`, true, `${loadMs} ms`);
    const box = await stage.boundingBox();
    check(`${id} fits the viewport`, box.width <= viewport.width && box.x >= 0, `${Math.round(box.width)}x${Math.round(box.height)}`);
    check(`${id} licence is recorded`, await run("return v.license.license === 'CC0'"));
    await shot("idle");

    const blinks = await run("let n = 0, was = false; v.debug.simulate(20, 30, () => { const b = v.debug.snapshot().blink > 0.5; if (b && !was) n++; was = b; }); return n;");
    check(`${id} blinks in 20 s`, blinks >= 2 && blinks <= 16, `${blinks} blinks`);

    for (const expression of ["happy", "sad", "angry", "surprised", "relaxed", "worried"]) {
      await run(`v.setExpression('${expression}', 1); v.debug.advance(1);`);
      const snap = await run("return v.debug.snapshot().emotion");
      check(`${id} expression ${expression}`, Object.values(snap).some((w) => w > 0.1), JSON.stringify(Object.fromEntries(Object.entries(snap).map(([k, w]) => [k, +w.toFixed(2)]))));
      await shot(expression);
    }
    await run("v.setExpression('neutral'); v.debug.advance(1);");

    const mouths = await run("v.setState('speaking'); v.speak({ text: 'あいうえお、こんにちは', durationMs: 2400 }); const seen = new Set(); v.debug.simulate(2.4, 30, () => { const m = v.debug.snapshot().mouth; for (const k in m) if (m[k] > 0.3) seen.add(k); }); v.stopSpeaking(); v.setState('idle'); return [...seen];");
    check(`${id} mouth shapes from text`, mouths.length >= 4, mouths.join(","));
    const fed = await run("v.setViseme({ aa: 0, ih: 0, ou: 0, ee: 0, oh: 1 }); v.debug.advance(0.2); const m = v.debug.snapshot().mouth; v.setViseme({ aa: 0, ih: 0, ou: 0, ee: 0, oh: 0 }); return m.oh;");
    check(`${id} setViseme drives the mouth`, fed > 0.8, fed.toFixed(2));

    for (const gesture of ["nod", "shake", "wave", "bow", "think"]) {
      await run(`v.debug.advance(1.5); v.playGesture('${gesture}'); v.debug.advance(0.4);`);
      check(`${id} gesture ${gesture}`, await run("return v.debug.snapshot().gesture"));
      await run("v.debug.advance(0.4)");
      await shot(gesture);
      await run("v.debug.advance(3)");
    }
    const motion = await run("return v.motion");
    check(`${id} moves in its own way`, motion.energy !== 1 || motion.talk !== 0.6, JSON.stringify(motion));
    check(`${id} wears its accessory`, Boolean(await run("return v.accessory")), await run("return v.accessory"));
    const sway = await run("v.setExpression('neutral'); let lo = 9, hi = -9; v.debug.simulate(12, 30, () => { const h = v.debug.snapshot().headPitch; lo = Math.min(lo, h); hi = Math.max(hi, h); }); return hi - lo;");
    check(`${id} idle head movement`, sway > 0.01, `${sway.toFixed(3)} rad over 12 s`);
    check(`${id} no console errors`, errors.length === 0, errors.slice(0, 2).join(" | "));
    await page.close();
  }
}

// frame rate with the real clock (software rendering here, so this is a floor, not what a GPU gives)
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
await page.goto(`file://${file}?character=bright-clerk`);
await page.waitForFunction("window.avatarReady", null, { timeout: 120000 });
await page.waitForTimeout(6000); // let the drawing resolution settle for this machine
const fps = await page.evaluate(() => new Promise((done) => { const a = avatarView.debug.snapshot().frames, t = performance.now(); setTimeout(() => done(((avatarView.debug.snapshot().frames - a) * 1000) / (performance.now() - t)), 4000); }));
const info = await page.evaluate(() => ({ ...avatarView.debug.snapshot(), heap: performance.memory?.usedJSHeapSize }));
console.log(`fps (software rendering, 1280x800): ${fps.toFixed(1)}; draw ${info.lastFrameMs.toFixed(1)} ms; ${info.triangles} triangles; ${info.calls} draw calls; drawing resolution x${info.quality.toFixed(2)}; JS heap ${Math.round((info.heap ?? 0) / 1e6)} MB`);
await browser.close();
console.log(`${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
