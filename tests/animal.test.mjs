import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AXES, TABLE, personVector, shortlist } from '../src/animal.mjs';
import { mouthOf } from '../packages/avatar-view/src/renderer-splat/index.js';

test('the table is complete and has no duplicates', () => {
  assert.equal(new Set(TABLE.species.map((s) => s.id)).size, TABLE.species.length);
  for (const s of TABLE.species) {
    assert.equal(s.v.length, AXES.length, s.id);
    assert.ok(s.v.every((v) => Number.isInteger(v) && Math.abs(v) <= 2), s.id);
    assert.ok(s.ja && s.known_for, s.id);
  }
});

test('missing evidence stays missing', () => {
  const v = personVector([{ id: 'E1', tendency: 'high' }, { id: 'O5', tendency: 'unknown' }]);
  assert.equal(v.warm, 2);
  assert.equal(v.curious, null);
  assert.deepEqual(shortlist({ facets: [{ id: 'O5', tendency: 'high' }] }).animals, []);
});

test('opposite people get different animals', () => {
  const first = (facets) => shortlist({ facets }, 3).animals.map((a) => a.id);
  const loud = first([{ id: 'E1', tendency: 'high' }, { id: 'E2', tendency: 'high' }, { id: 'C6', tendency: 'low' }]);
  const shy = first([{ id: 'E1', tendency: 'low' }, { id: 'E2', tendency: 'low' }, { id: 'N1', tendency: 'high' }, { id: 'C6', tendency: 'high' }]);
  assert.equal(loud.filter((x) => shy.includes(x)).length, 0);
});

test('a seed can be read directly', () => {
  const seed = JSON.parse(readFileSync(new URL('../examples/cheerful-baker/seed.json', import.meta.url), 'utf8'));
  const { animals, from } = shortlist(seed);
  assert.equal(animals.length, 6);
  assert.ok(from.includes('warm'));
  console.log(animals.map((a) => a.id).join(' '));
});

test('the mouth follows the visemes and stays in range', () => {
  assert.equal(mouthOf({}).open, 0);
  assert.ok(mouthOf({ mouth: { aa: 1 } }).open > mouthOf({ mouth: { ih: 1 } }).open);
  assert.equal(mouthOf({ mouth: { aa: 1, oh: 1, ee: 1 } }).open, 1);
  assert.ok(mouthOf({ expr: { sad: 1 } }).smile < 0);
});
