// Draw a pack without a screen: node shot.mjs pack.json out.png '[{"orbit":0,"pose":{}} , ...]' [size]
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const [, , packFile, out, listText = '[{}]', size = '512'] = process.argv;
const code = readFileSync(new URL('../../src/renderer-splat/index.js', import.meta.url), 'utf8').replace(/^export /gm, '');
const list = JSON.parse(listText), S = +size, cols = Math.min(4, list.length);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: S * cols, height: S * Math.ceil(list.length / cols) } });
page.on('console', (m) => m.text().includes('GL Driver') || console.log(m.text())); page.on('pageerror', (e) => console.log('error', e.message));
await page.setContent(`<body style="margin:0;background:#d9d6d0;display:grid;grid-template-columns:repeat(${cols},${S}px);grid-auto-rows:${S}px"></body>`);
await page.addScriptTag({ content: code + ';window.make=createRenderer' });
await page.evaluate(async ({ pack, list, S }) => {
  for (const it of list) {
    const d = document.createElement('div'); d.style.cssText = `width:${S}px;height:${S}px`; document.body.append(d);
    const r = await make(d, { pack, preserveDrawingBuffer: true, pixelRatio: 1, orbitPitch: it.pitch ?? 0, orbit: it.orbit || 0, zoom: it.zoom || 1, framing: it.face ? 'face' : undefined });
    r.render(it.pose || {}, 0);
  }
}, { pack: JSON.parse(readFileSync(packFile, 'utf8')), list, S });
writeFileSync(out, await page.screenshot());
await browser.close();
