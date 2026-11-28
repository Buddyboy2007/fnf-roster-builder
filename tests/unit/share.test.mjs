import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeRoster, decodeRoster, shareUrl } from '../../js/share.js';
import { known, lib } from './_lib.mjs';

const ids5 = lib.slice(0, 5).map(b => b.id);

test('round trip keeps name, order and empty slots', () => {
  const r = { name: 'Murderers’ Row & Co', slots: [ids5[0], null, ids5[2], null, ids5[4]] };
  const d = decodeRoster(encodeRoster(r), known);
  assert.equal(d.name, r.name);
  assert.deepEqual(d.slots, r.slots);
  assert.deepEqual(d.missing, []);
});

test('unknown and duplicate ids are dropped and reported', () => {
  const d = decodeRoster(`#f=${ids5[0]},ghost-boxer,${ids5[0]},-,${ids5[1]}`, known);
  assert.deepEqual(d.slots, [ids5[0], null, null, null, ids5[1]]);
  assert.deepEqual(d.missing, ['ghost-boxer']);
});

test('no roster in the hash gives null', () => {
  assert.equal(decodeRoster('', known), null);
  assert.equal(decodeRoster('#saved', known), null);
});

test('extra slots and long names are trimmed', () => {
  const d = decodeRoster('#r=' + 'x'.repeat(80) + '&f=' + lib.slice(0, 8).map(b => b.id).join(','), known);
  assert.equal(d.slots.length, 5);
  assert.equal(d.name.length, 40);
});

test('shareUrl replaces any existing hash on the base', () => {
  const u = shareUrl({ name: 'A', slots: [ids5[0], null, null, null, null] }, 'https://example.test/app/#old');
  assert.ok(u.startsWith('https://example.test/app/#'));
  assert.ok(!u.includes('old'));
  assert.deepEqual(decodeRoster(new URL(u).hash, known).slots[0], ids5[0]);
});
