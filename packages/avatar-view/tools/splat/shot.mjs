// Draw a pack without a screen: node shot.mjs pack.json out.png '[{"orbit":0,"pose":{}} , ...]' [size]
// A view may also have "wear": names from outfit-guide.js or items of your own.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const [, , packFile, out, listText = '[{}]', size = '512'] = process.argv;
const entry = new URL('../../src/renderer-splat/index.js', import.meta.url).pathname;
const code = createRequire(import.meta.url)('esbuild').buildSync({ stdin: { contents: `import { createRenderer } from ${JSON.stringify(entry)}; import { EXAMPLES, guide } from ${JSON.stringify(entry.replace('index.js', 'outfit-guide.js'))}; Object.assign(window, { make: createRenderer, EXAMPLES, guide });`, resolveDir: '/' }, bundle: true, write: false, format: 'iife' }).outputFiles[0].text;
const list = JSON.parse(listText), S = +size, cols = Math.min(4, list.length);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: S * cols, height: S * Math.ceil(list.length / cols) } });
page.on('console', (m) => m.text().includes('GL Driver') || console.log(m.text())); page.on('pageerror', (e) => console.log('error', e.message));
await page.setContent(`<body style="margin:0;background:#d9d6d0;display:grid;grid-template-columns:repeat(${cols},${S}px);grid-auto-rows:${S}px"></body>`);
await page.addScriptTag({ content: code });
await page.evaluate(async ({ pack, list, S }) => {
  for (const it of list) {
    const d = document.createElement('div'); d.style.cssText = `width:${S}px;height:${S}px`; document.body.append(d);
    const r = await make(d, { pack, preserveDrawingBuffer: true, pixelRatio: 1, orbitPitch: it.pitch ?? 0, orbit: it.orbit || 0, zoom: it.zoom || 1, framing: it.face ? 'face' : undefined });
    const t = performance.now(), worn = it.wear?.map((w) => (typeof w === 'string' ? EXAMPLES[w] : w)); if (worn) console.log(Math.round((r.setOutfit({ items: worn }).forEach((x) => console.log(x)), performance.now() - t)), 'ms to dress');
    r.render(it.pose || {}, 0);
  }
}, { pack: JSON.parse(readFileSync(packFile, 'utf8')), list, S });
writeFileSync(out, await page.screenshot());
await browser.close();
