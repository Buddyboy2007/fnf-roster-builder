import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRequest, generateTeam, recommend, ask, THEMES } from '../../js/assistant.js';
import { ROSTER_SIZE } from '../../js/stats.js';
import { lib, byId } from './_lib.mjs';

const full = r => r.slots.filter(Boolean).length === ROSTER_SIZE;

test('parses themes, divisions, exclusions, styles, countries and budgets', () => {
  assert.equal(parseRequest('give me a knockout team', lib).theme, 'knockout');
  assert.deepEqual(parseRequest('heavyweights only', lib).division, ['HW']);
  assert.ok(parseRequest('no heavyweights', lib).excludeDivision.includes('HW'));
  assert.ok(parseRequest('a team of paladins', lib).style.includes('Boxer-Puncher'));
  assert.deepEqual(parseRequest('mexican legends', lib).country, ['mx']);
  assert.equal(parseRequest('best team under 350', lib).cap, 350);
  assert.equal(parseRequest('cheap team max 65', lib).avgCap, 65);
  assert.equal(parseRequest('who should I add?', lib).mode, 'recommend');
});

test('every theme builds a full team of distinct boxers', () => {
  for (const theme of Object.keys(THEMES)) {
    const r = generateTeam(lib, { ...parseRequest('', lib), theme }, { seed: 7 });
    assert.ok(full(r), theme);
    assert.equal(new Set(r.slots).size, ROSTER_SIZE, theme);
    assert.equal(r.picks.length, ROSTER_SIZE);
    for (const p of r.picks) assert.ok(p.why.length > 0);
  }
});

test('deterministic per seed; reroll can differ', () => {
  const req = parseRequest('surprise me', lib);
  assert.deepEqual(generateTeam(lib, req, { seed: 3 }).slots, generateTeam(lib, req, { seed: 3 }).slots);
  const seen = new Set([1, 2, 3, 4, 5, 6].map(s => generateTeam(lib, req, { seed: s }).slots.join()));
  assert.ok(seen.size > 1);
});

test('filters are respected', () => {
  const r = ask(lib, 'mexican legends');
  assert.ok(r.slots.every(id => byId.get(id).country === 'mx'));
  const n = ask(lib, 'balanced team no heavyweights');
  assert.ok(n.slots.every(id => byId.get(id).division !== 'HW'));
  const u = ask(lib, 'underdogs');
  assert.ok(u.slots.every(id => !['S', 'A'].includes(byId.get(id).tier)));
});

test('a budget is never exceeded', () => {
  for (const cap of [300, 350, 400]) {
    const r = ask(lib, `best team cap ${cap}`);
    const spent = r.slots.filter(Boolean).reduce((a, id) => a + byId.get(id).ovr, 0);
    assert.ok(spent <= cap, `${spent} > ${cap}`);
  }
});

test('impossible conditions widen the search and say so', () => {
  const r = ask(lib, 'mexican out-boxer heavyweights');
  assert.ok(full(r));
  if (r.relaxed) assert.match(r.message, /widened/);
});

test('locked slots stay in place when filling the rest', () => {
  const locked = [null, lib[10].id, null, lib[20].id, null];
  const r = generateTeam(lib, parseRequest('balanced', lib), { locked });
  assert.equal(r.slots[1], lib[10].id);
  assert.equal(r.slots[3], lib[20].id);
  assert.ok(full(r));
  assert.equal(r.picks.length, 3);
});

test('recommend: suggestions are new boxers with reasons; full roster gets none', () => {
  const roster = lib.slice(0, 3).map(b => b.id);
  const recs = recommend(lib, roster, { n: 3 });
  assert.equal(recs.length, 3);
  for (const r of recs) { assert.ok(!roster.includes(r.id)); assert.ok(r.reasons.length); }
  assert.deepEqual(recommend(lib, lib.slice(0, 5).map(b => b.id)), []);
  assert.equal(ask(lib, 'who should I add', { rosterIds: lib.slice(0, 5).map(b => b.id) }).recs.length, 0);
});
