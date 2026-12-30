// Clothes for splat animals: any description an AI writes gives finite shapes in the right place, or a note, never a crash.
import test from 'node:test';
import assert from 'node:assert/strict';
import { measure, dress, LIMITS } from '../packages/avatar-view/src/renderer-splat/outfit.js';
import { EXAMPLES, guide } from '../packages/avatar-view/src/renderer-splat/outfit-guide.js';

/** A snowman: a body and a head made of points, in the pack's own layout. */
function snowman() {
  const pts = [];
  for (const [y, r, n] of [[0.32, 0.32, 9000], [0.78, 0.2, 5000]]) for (let i = 0; i < n; i++) { const v = 1 - 2 * (i + 0.5) / n, q = Math.sqrt(1 - v * v), h = i * 2.399963; pts.push([Math.cos(h) * q * r, y + v * r, Math.sin(h) * q * r]); }
  const data = new Uint32Array(pts.length * 8), f = new Float32Array(data.buffer);
  pts.forEach((p, i) => { f.set(p, i * 8); data[i * 8 + 3] = 0xffffffff; });
  const rig = { neck: [0, 0.6, 0.1], neckRange: [0.5, 0.68, 0.35, 0.02], eyeL: [-0.08, 0.82, 0.18], eyeR: [0.08, 0.82, 0.18], eyeSize: [0.02, 0.02, 0.05], mouth: [0, 0.72, 0.19], mouthSize: [0.04, 0.03, 0.1], earL: [-0.12, 0.95, 0], earR: [0.12, 0.95, 0], earSize: 0.05 };
  return [{ count: pts.length, rig }, data];
}
const [pack, data] = snowman(), body = measure(pack, data);
const points = (d) => { const f = new Float32Array(d.data.buffer); return Array.from({ length: d.count }, (_, i) => [f[i * 8], f[i * 8 + 1], f[i * 8 + 2]]); };

test('the animal is measured in head widths', () => {
  assert.ok(Math.abs(body.unit - 0.4) < 0.08, `unit ${body.unit}`);
  assert.ok(Math.abs(body.spots.headTop[1] - 0.98) < 0.04);
  for (const v of Object.values(body.size)) assert.ok(Number.isFinite(v));
});

test('every ready-made thing is drawn, finite and near the animal', () => {
  for (const [name, item] of Object.entries(EXAMPLES)) {
    const d = dress(pack, data, body, { items: [item] });
    assert.deepEqual(d.notes, [], name); assert.ok(d.count > 150, `${name}: ${d.count}`); assert.ok(d.count < LIMITS.points, name);
    for (const p of points(d)) assert.ok(p.every((v) => Number.isFinite(v) && Math.abs(v) < 1.6), name);
  }
});

test('hats sit on the head, and cloth lies outside the body and hides the fur under it', () => {
  const hat = points(dress(pack, data, body, { items: [EXAMPLES.strawHat] })); assert.ok(Math.min(...hat.map((p) => p[1])) > 0.85);
  const d = dress(pack, data, body, { items: [EXAMPLES.sweater] }), shirt = points(d).filter((p) => p[1] > 0.25 && p[1] < 0.4);
  assert.ok(shirt.length > 1000); assert.ok(shirt.every((p) => Math.hypot(p[0], p[1] - 0.32, p[2]) > 0.31));
  assert.ok(d.hide.reduce((a, b) => a + b) > 2000);
});

test('a belt lies on top of a coat', () => {
  const belt = { shape: 'wrap', on: 'belly', r: 0.03 }, coat = { shape: 'cloth', on: 'chest', from: 0.2, to: 1, thick: 0.1 };
  const wide = (parts) => Math.max(...points(dress(pack, data, body, { items: [{ parts }] })).slice(-500).map((p) => Math.hypot(p[0], p[2])));
  assert.ok(wide([coat, belt]) > wide([belt]) + 0.02);
});

test('broken or hostile descriptions give notes, not errors', () => {
  for (const bad of [null, {}, { items: 'x' }, { items: [null, 3, { parts: [null, 7, {}] }] }, { items: [{ parts: [{ shape: 'constructor', on: '__proto__' }] }] }, { items: [{ parts: [{ shape: 'tube', on: 'hands', points: [[NaN, 'a'], null] }] }] },
    { items: [{ parts: [{ shape: 'lathe', on: 'headTop', profile: [[1e99, -1e99], [Infinity, NaN]], color: 'url(x)' }] }] }, { items: [{ parts: [{ shape: 'ball', on: 'toString', size: [-1, 0, 1e9], turn: ['a'] }] }] }, { items: [{ parts: [{ shape: 'plate', on: 'chest', hug: true, points: [[0, 0], [0, 0], [0, 0]] }] }] }]) {
    const d = dress(pack, data, body, bad); assert.ok(Array.isArray(d.notes)); for (const p of points(d)) assert.ok(p.every(Number.isFinite));
  }
  const many = dress(pack, data, body, { items: Array(50).fill({ parts: Array(200).fill({ shape: 'ball', on: 'face', r: 1.5 }) }) });
  assert.ok(many.count <= LIMITS.points); assert.ok(many.notes.some((n) => n.startsWith('too many')));
});

test('the guide tells an AI the sizes, what is worn and valid examples', () => {
  const text = guide({ animal: 'owl', sizes: body.size, wearing: { items: [EXAMPLES.mug] } });
  assert.ok(text.includes('"eyeApart"') && text.includes('Worn now') && text.length < 9000);
  assert.doesNotThrow(() => JSON.parse(text.slice(text.indexOf('Examples: ') + 10)));
});
