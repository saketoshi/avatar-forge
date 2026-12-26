#!/usr/bin/env node
// Builds dist/avatar-view.js (ES module bundle) and dist/avatar-view-demo.html (one file, opens from file://).
import { build } from 'esbuild';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
await mkdir(path.join(root, 'dist'), { recursive: true });
await build({ entryPoints: [path.join(root, 'src/index.js')], bundle: true, format: 'esm', minify: true, outfile: path.join(root, 'dist/avatar-view.js'), logLevel: 'warning' });
const demo = await build({ entryPoints: [path.join(root, 'demo/main.js')], bundle: true, format: 'esm', minify: true, write: false, logLevel: 'warning' });
const html = await readFile(path.join(root, 'demo/index.html'), 'utf8');
const js = demo.outputFiles[0].text.replace(/<\/script/g, '<\\/script');
const out = html.replace('<script type="module" src="./main.js"></script>', () => `<script type="module">\n${js}</script>`);
if (out === html) throw new Error('script tag not found in demo/index.html');
await writeFile(path.join(root, 'dist/avatar-view-demo.html'), out);
// the photo-3D demo is a page of its own (one person, larger pictures)
const p3 = await build({ entryPoints: [path.join(root, 'demo/photo3d-main.js')], bundle: true, format: 'esm', minify: true, write: false, logLevel: 'warning' });
const p3html = await readFile(path.join(root, 'demo/photo3d.html'), 'utf8');
const p3out = p3html.replace('<script type="module" src="./photo3d-main.js"></script>', () => `<script type="module">\n${p3.outputFiles[0].text.replace(/<\/script/g, '<\\/script')}</script>`);
if (p3out === p3html) throw new Error('script tag not found in demo/photo3d.html');
await writeFile(path.join(root, 'dist/avatar-view-photo3d.html'), p3out);
console.log('built dist/avatar-view.js, dist/avatar-view-demo.html and dist/avatar-view-photo3d.html');
