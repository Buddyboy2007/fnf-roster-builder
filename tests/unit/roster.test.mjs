import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyRoster, add, remove, move, clear, rename, isFull, ids, fromIds } from '../../js/roster.js';

test('add fills the first free slot and never duplicates', () => {
  let r = add(emptyRoster(), 'a');
  r = add(r, 'b'); r = add(r, 'a');
  assert.deepEqual(r.slots, ['a', 'b', null, null, null]);
});

test('adding to a full roster without a slot does nothing', () => {
  let r = emptyRoster();
  for (const id of 'abcde') r = add(r, id);
  assert.ok(isFull(r));
  assert.equal(add(r, 'f'), r);
});

test('add at a slot replaces; adding an existing id to a slot moves it', () => {
  let r = fromIds(['a', 'b', 'c'], new Set('abcdef'));
  r = add(r, 'f', 1);
  assert.deepEqual(r.slots, ['a', 'f', 'c', null, null]);
  r = add(r, 'a', 4);
  assert.deepEqual(r.slots, [null, 'f', 'c', null, 'a']);
});

test('remove by id or index; out of range is a no-op', () => {
  let r = fromIds(['a', 'b'], new Set('ab'));
  assert.deepEqual(remove(r, 'a').slots, [null, 'b', null, null, null]);
  assert.deepEqual(remove(r, 1).slots, ['a', null, null, null, null]);
  assert.equal(remove(r, 9), r);
  assert.equal(remove(r, 'zz'), r);
});

test('move swaps two slots', () => {
  const r = fromIds(['a', 'b', 'c'], new Set('abc'));
  assert.deepEqual(move(r, 0, 2).slots, ['c', 'b', 'a', null, null]);
  assert.deepEqual(move(r, 0, 4).slots, [null, 'b', 'c', null, 'a']);
  assert.equal(move(r, 0, 7), r);
});

test('operations are immutable', () => {
  const r = emptyRoster('x'); add(r, 'a');
  assert.deepEqual(r.slots, [null, null, null, null, null]);
});

test('clear, rename and fromIds', () => {
  const r = fromIds(['a', 'zz', 'a', 'b'], new Set('ab'), 'Team');
  assert.deepEqual(ids(r), ['a', 'b']);
  assert.deepEqual(ids(clear(r)), []);
  assert.equal(clear(r).name, 'Team');
  assert.equal(rename(r, 'x'.repeat(60)).name.length, 40);
});

import { fromIdsAt } from '../../js/roster.js';
test('fromIdsAt keeps positions and drops unknown or repeated ids', () => {
  const r = fromIdsAt([null, 'a', 'zz', 'a', 'b', 'c'], new Set('abc'), 'N');
  assert.deepEqual(r.slots, [null, 'a', null, null, 'b']);
  assert.equal(r.name, 'N');
  assert.deepEqual(fromIdsAt(undefined, new Set()).slots, [null, null, null, null, null]);
});
