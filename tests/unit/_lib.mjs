// Shared fixture: the real generated library, enriched exactly as the app does it.
import { readFileSync } from 'node:fs';
import { enrich } from '../../js/stats.js';
export const data = JSON.parse(readFileSync(new URL('../../data/boxers.json', import.meta.url)));
export const lib = data.boxers.map(b => enrich(b, data.styles));
export const byId = new Map(lib.map(b => [b.id, b]));
export const known = new Set(lib.map(b => b.id));
