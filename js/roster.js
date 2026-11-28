// Roster state: an immutable value { name, slots: [id|null x5] }. Every operation returns a new roster.
import { ROSTER_SIZE } from './stats.js';

export const emptyRoster = (name = '') => ({ name, slots: Array(ROSTER_SIZE).fill(null) });

export const ids = r => r.slots.filter(Boolean);
export const isFull = r => ids(r).length >= ROSTER_SIZE;
export const has = (r, id) => r.slots.includes(id);

/** Put id in slot `at` (or the first free slot). If it is already on the roster it moves there. Full roster + no slot = unchanged. */
export function add(r, id, at = null) {
  if (!id) return r;
  if (has(r, id)) return at == null ? r : move(r, r.slots.indexOf(id), at);
  const slots = [...r.slots];
  if (at == null) {
    const free = slots.indexOf(null);
    if (free < 0) return r;
    slots[free] = id;
  } else {
    if (at < 0 || at >= ROSTER_SIZE) return r;
    slots[at] = id; // replaces whoever was there
  }
  return { ...r, slots };
}

export function remove(r, idOrIndex) {
  const i = typeof idOrIndex === 'number' ? idOrIndex : r.slots.indexOf(idOrIndex);
  if (i < 0 || i >= ROSTER_SIZE) return r;
  const slots = [...r.slots]; slots[i] = null;
  return { ...r, slots };
}

/** Swap two slots (drag one fighter onto another, or onto an empty slot). */
export function move(r, from, to) {
  if (from === to || from < 0 || to < 0 || from >= ROSTER_SIZE || to >= ROSTER_SIZE) return r;
  const slots = [...r.slots];
  [slots[from], slots[to]] = [slots[to], slots[from]];
  return { ...r, slots };
}

export const clear = r => ({ ...r, slots: Array(ROSTER_SIZE).fill(null) });
export const rename = (r, name) => ({ ...r, name: String(name || '').slice(0, 40) });

/** Fill from a list of ids, dropping unknown/duplicate ones. */
export function fromIds(list, known, name = '') {
  let r = emptyRoster(name);
  for (const id of list || []) if (known.has(id)) r = add(r, id);
  return r;
}

/** Restore a saved slot array position by position (empty slots kept); unknown or repeated ids become empty. */
export function fromIdsAt(slots, known, name = '') {
  const out = Array(ROSTER_SIZE).fill(null), seen = new Set();
  (slots || []).slice(0, ROSTER_SIZE).forEach((id, i) => { if (id && known.has(id) && !seen.has(id)) { out[i] = id; seen.add(id); } });
  return { name: String(name || '').slice(0, 40), slots: out };
}
