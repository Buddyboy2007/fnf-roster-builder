import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyFilters, fold, SORTS } from '../../js/filters.js';
import { lib } from './_lib.mjs';

test('fold strips accents and case', () => assert.equal(fold('Sánchez ÁLVAREZ'), 'sanchez alvarez'));

test('empty filter returns everyone sorted by OVR', () => {
  const out = applyFilters(lib, {});
  assert.equal(out.length, lib.length);
  for (let i = 1; i < out.length; i++) assert.ok((out[i - 1].ovr || 0) >= (out[i].ovr || 0));
});

test('search matches across fields, all terms required, accent-insensitive', () => {
  const sanchez = lib.find(b => /Sánchez/.test(b.name));
  if (sanchez) assert.ok(applyFilters(lib, { q: 'sanchez' }).includes(sanchez));
  const hw = applyFilters(lib, { q: 'heavyweight' });
  assert.ok(hw.length && hw.every(b => /heavyweight/i.test(b.divisionLabel)));
  const both = applyFilters(lib, { q: 'heavyweight paladin' });
  assert.ok(both.every(b => b.rpgClass === 'Paladin'));
  assert.equal(applyFilters(lib, { q: 'zzzznobody' }).length, 0);
});

test('dropdown filters combine', () => {
  const out = applyFilters(lib, { division: 'HW', style: 'Slugger' });
  assert.ok(out.length > 0);
  assert.ok(out.every(b => b.division === 'HW' && b.style === 'Slugger'));
  const s = applyFilters(lib, { tier: 'S' });
  assert.ok(s.every(b => b.tier === 'S'));
});

test('every sort runs and name sort is alphabetical by surname', () => {
  for (const k of Object.keys(SORTS)) assert.equal(applyFilters(lib, { sort: k }).length, lib.length);
  const n = applyFilters(lib, { sort: 'name' }).map(b => b.surname);
  assert.deepEqual(n, [...n].sort((a, b) => a.localeCompare(b)));
});
