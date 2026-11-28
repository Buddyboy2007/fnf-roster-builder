import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { data, lib } from './_lib.mjs';
const root = new URL('../../', import.meta.url);

test('library holds 100 boxers with unique slug ids', () => {
  assert.equal(data.boxers.length, 100);
  assert.equal(new Set(data.boxers.map(b => b.id)).size, 100);
  for (const b of data.boxers) assert.match(b.id, /^[a-z0-9]+(-[a-z0-9]+)*$/, b.id);
});

test('every boxer has the fields a card needs', () => {
  const divs = new Set(data.divisions.map(d => d.code));
  for (const b of data.boxers) {
    for (const k of ['name', 'division', 'divisionLabel', 'style', 'country']) assert.ok(b[k], `${b.id} missing ${k}`);
    assert.ok(divs.has(b.division), `${b.id} division ${b.division}`);
    assert.ok(data.styles[b.style], `${b.id} style ${b.style}`);
    for (const k of ['pow', 'dfn', 'tec']) assert.ok(b.ratings[k] >= 1 && b.ratings[k] <= 10, `${b.id} ${k}`);
  }
});

test('referenced art files exist on disk', () => {
  for (const b of data.boxers) {
    for (const p of [b.image, b.flag, b.league?.teamLogo]) if (p) assert.ok(existsSync(new URL(p, root)), `${b.id}: ${p}`);
  }
});

test('non-league boxers are flagged as estimated', () => {
  for (const b of data.boxers) if (!b.league) assert.equal(b.estimated, true, b.id);
});

test('photo credits file ships with the portraits', () => {
  assert.ok(existsSync(new URL('assets/portraits/CREDITS.txt', root)));
});

test('enriched boxers have level, ovr and a tier colour', () => {
  for (const b of lib) {
    assert.ok(b.level >= 1 && b.level <= 99);
    assert.ok(b.ovr >= 1 && b.ovr <= 99);
    assert.match(b.tierColor, /^#[0-9a-f]{6}$/);
    assert.ok(b.rpgClass);
  }
});
