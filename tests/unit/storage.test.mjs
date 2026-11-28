import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeStore } from '../../js/storage.js';

const memBackend = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };

test('save, list newest first, update in place, remove', async () => {
  const s = makeStore(memBackend());
  const a = s.save({ name: 'A', slots: ['x', null, null, null, null] });
  await new Promise(r => setTimeout(r, 3));
  const b = s.save({ name: 'B', slots: [null, null, null, null, null] });
  assert.deepEqual(s.list().map(x => x.name), ['B', 'A']);
  assert.ok(a.persisted);
  s.save({ ...a, name: 'A2' });
  assert.equal(s.list().length, 2);
  assert.equal(s.get(a.id).name, 'A2');
  s.remove(b.id);
  assert.deepEqual(s.list().map(x => x.name), ['A2']);
});

test('a throwing backend degrades to memory and reports not persisted', () => {
  const bad = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  const s = makeStore(bad);
  const r = s.save({ name: 'Q', slots: [] });
  assert.equal(r.persisted, false);
  assert.equal(s.list().length, 1);
});

test('corrupt stored JSON reads as empty', () => {
  const be = memBackend(); be.setItem('fnfrb.rosters.v1', '{oops');
  assert.deepEqual(makeStore(be).list(), []);
});

test('name defaults and is capped', () => {
  const s = makeStore(memBackend());
  assert.equal(s.save({ slots: [] }).name, 'Untitled roster');
  assert.equal(s.save({ name: 'n'.repeat(99), slots: [] }).name.length, 40);
});
