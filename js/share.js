// Share links: the whole roster lives in the URL hash, so a link reproduces it on any device with no server.
//   #r=<name>&f=<id>,<id>,...   (ids are stable slugs; empty slots are written as "-" so positions survive)

export function encodeRoster(r) {
  const p = new URLSearchParams();
  if (r.name) p.set('r', r.name);
  p.set('f', r.slots.map(x => x || '-').join(','));
  return '#' + p.toString();
}

/** Returns { name, slots } or null if the hash holds no roster. Unknown ids become empty slots and are reported. */
export function decodeRoster(hash, known, size = 5) {
  const h = String(hash || '').replace(/^#/, '');
  if (!h) return null;
  const p = new URLSearchParams(h);
  if (!p.has('f')) return null;
  const raw = (p.get('f') || '').split(',').slice(0, size);
  const slots = Array(size).fill(null), missing = [], seen = new Set();
  raw.forEach((id, i) => {
    id = id.trim();
    if (!id || id === '-') return;
    if (known.has(id) && !seen.has(id)) { slots[i] = id; seen.add(id); } else if (!seen.has(id)) missing.push(id);
  });
  return { name: (p.get('r') || '').slice(0, 40), slots, missing };
}

export function shareUrl(r, base) {
  const u = new URL(base);
  u.hash = encodeRoster(r).slice(1);
  return u.toString();
}
