// Saved rosters, per browser. Storage can be missing or throw (private windows, blocked site data):
// every call is guarded and the app keeps working in memory.
const KEY = 'fnfrb.rosters.v1';

export function makeStore(backend = safeLocal()) {
  let mem = [];
  const read = () => { try { const v = JSON.parse(backend.getItem(KEY) || '[]'); return Array.isArray(v) ? v : []; } catch { return mem; } };
  const write = list => { mem = list; try { backend.setItem(KEY, JSON.stringify(list)); return true; } catch { return false; } };
  return {
    list: () => read().sort((a, b) => (b.updated || 0) - (a.updated || 0)),
    get: id => read().find(x => x.id === id) || null,
    /** Insert or update. Returns the saved record. */
    save(rec) {
      const list = read();
      const now = Date.now();
      const out = { id: rec.id || ('r' + now.toString(36) + Math.random().toString(36).slice(2, 6)), name: (rec.name || 'Untitled roster').slice(0, 40), slots: [...rec.slots], updated: now };
      const i = list.findIndex(x => x.id === out.id);
      if (i >= 0) list[i] = out; else list.push(out);
      out.persisted = write(list);
      return out;
    },
    remove(id) { write(read().filter(x => x.id !== id)); },
  };
}

function safeLocal() {
  try { const s = globalThis.localStorage; s.getItem('x'); return s; }
  catch { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; }
}
