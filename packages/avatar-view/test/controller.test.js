import test from 'node:test';
import assert from 'node:assert/strict';
import { AvatarController, GESTURE_NAMES, EXPRESSION_NAMES } from '../src/core/controller.js';
import { textToUnits, TextLipSync } from '../src/core/lipsync.js';
import { adaptAppearance } from '../src/core/adapt.js';

function walk(o, fn, path = '') { for (const k in o) { if (typeof o[k] === 'object') walk(o[k], fn, path + k + '.'); else fn(path + k, o[k]); } }

test('pose stays finite and in range through every expression, gesture and state', () => {
  const c = new AvatarController({ seed: 3 });
  let i = 0;
  for (const e of EXPRESSION_NAMES) for (const g of GESTURE_NAMES) {
    c.setExpression(e, 1); c.playGesture(g); c.setState(['idle', 'listening', 'thinking', 'speaking'][i++ % 4]);
    c.speak({ text: 'こんにちは、テストです。' });
    for (let f = 0; f < 150; f++) {
      const p = c.step(1 / 60);
      walk(p, (k, v) => { assert.ok(Number.isFinite(v), k); });
      for (const k of ['happy', 'angry', 'sad', 'surprised', 'relaxed']) assert.ok(p.expr[k] >= 0 && p.expr[k] <= 1);
      for (const k of ['aa', 'ih', 'ou', 'ee', 'oh']) assert.ok(p.mouth[k] >= 0 && p.mouth[k] <= 1);
      assert.ok(Math.abs(p.head.yaw) <= 0.6 && Math.abs(p.head.pitch) <= 0.5);
    }
  }
});

test('blinks happen at a human-like, irregular rate', () => {
  const c = new AvatarController({ seed: 11 });
  const times = [];
  let prev = 0;
  for (let f = 0; f < 60 * 120; f++) { const p = c.step(1 / 60); if (p.blinkL > 0.5 && prev <= 0.5) times.push(f / 60); prev = p.blinkL; }
  const perMin = times.length / 2;
  assert.ok(perMin >= 10 && perMin <= 32, `blinks per minute ${perMin}`);
  const gaps = times.slice(1).map((t, i) => t - times[i]);
  const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
  const sd = Math.sqrt(gaps.reduce((a, b) => a + (b - mean) ** 2, 0) / gaps.length);
  assert.ok(sd / mean > 0.3, 'intervals must not be regular');
});

test('mouth closes after speech and on punctuation', () => {
  const c = new AvatarController({ seed: 1 });
  let ended = false;
  c.onSpeechEnd = () => { ended = true; };
  const ms = c.speak({ text: 'あいうえお。' });
  let peak = 0;
  for (let f = 0; f < (ms / 1000) * 60 + 30; f++) { const p = c.step(1 / 60); peak = Math.max(peak, p.mouth.aa); }
  assert.ok(peak > 0.5);
  assert.ok(ended);
  const p = c.step(1 / 60);
  assert.ok(p.mouth.aa + p.mouth.ih + p.mouth.ou + p.mouth.ee + p.mouth.oh < 0.02);
});

test('setViseme wins over text while values keep arriving, then releases', () => {
  const c = new AvatarController({ seed: 1 });
  c.speak({ text: 'あああああああああああ' });
  for (let f = 0; f < 20; f++) { c.setViseme({ ou: 1 }); c.step(1 / 60); }
  assert.ok(c.pose.mouth.ou > 0.9 && c.pose.mouth.aa < 0.1);
  for (let f = 0; f < 30; f++) c.step(1 / 60);
  assert.ok(c.pose.mouth.ou < 0.1);
});

test('kana map to vowels', () => {
  const { units } = textToUnits('かきくけこ、ん');
  assert.deepEqual(units.map((u) => u.v), ['aa', 'ih', 'ou', 'ee', 'oh', null, 'nn']);
  assert.ok(new TextLipSync('こんにちは').duration > 0.4);
});

test('accepts the avatar-forge appearance schema', () => {
  const a = adaptAppearance({ style: { hair: { shape: 'ponytail', color: '#5A3A2C' }, eyes: { color: '#8a5a2b' }, skin: '#f8dcc8', outfit: { kind: 'jacket', color: '#27365c', inner: '#ffffff', accent: '#b8324a' }, accessory: { kind: 'hairclip', color: '#000000' }, scene: { kind: 'shop', color: '#ffd9ae', accent: '#ffb36b' } } }, 'テスト');
  assert.equal(a.hair.style, 'ponytail');
  assert.equal(a.outfit.type, 'blazer');
  assert.deepEqual(a.accessories, ['hairpin']);
  assert.equal(a.background.bottom, '#ffd9ae');
  assert.equal(a.name, 'テスト');
});

test('personality changes how much the character moves', async () => {
  const { motionFromPersonality } = await import('../src/core/controller.js');
  const measure = (domains) => {
    const c = new AvatarController({ seed: 5, motion: motionFromPersonality(domains) });
    let sum = 0;
    for (let f = 0; f < 60 * 60; f++) { const p = c.step(1 / 60); sum += Math.abs(p.head.yaw) + Math.abs(p.head.roll); }
    return sum;
  };
  const lively = measure([{ id: 'E', tendency: 'high' }]);
  const quiet = measure([{ id: 'E', tendency: 'low' }]);
  assert.ok(lively > quiet * 1.4, `${lively} vs ${quiet}`);
  assert.deepEqual(motionFromPersonality([{ id: 'E', tendency: 'unknown' }]).amplitude, 1);
});
