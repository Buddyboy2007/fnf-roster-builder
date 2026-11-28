// The "Corner-man" assistant. It runs entirely in the browser (no API key, works offline and on GitHub Pages):
// it reads a plain-English request, turns it into a theme + constraints, then searches the library for a team
// and explains every pick. Deterministic for a given seed, so "reroll" just bumps the seed.
import { teamSummary, ROSTER_SIZE, STAT_LABEL } from './stats.js';
import { fold } from './filters.js';

export const THEMES = {
  balanced:  { label: 'Balanced',        icon: '⚖️', blurb: 'Even power, defence and technique, mixed styles', score: b => b.ovr || 0 },
  knockout:  { label: 'Knockout Artists', icon: '💥', blurb: 'Heaviest hands in the library',               score: b => 0.7 * (b.stats.pow || 0) + 0.3 * (b.stats.off ?? b.stats.pow ?? 0) },
  defence:   { label: 'Iron Wall',        icon: '🛡️', blurb: 'Hard to hit, harder to stop',                  score: b => 0.6 * (b.stats.dfn || 0) + 0.4 * (b.stats.dur ?? b.stats.dfn ?? 0) },
  technique: { label: 'Technicians',      icon: '🎯', blurb: 'Ring IQ, footwork and timing',                score: b => b.stats.tec || 0 },
  legends:   { label: 'Dream Team',       icon: '👑', blurb: 'Highest overall, no compromises',             score: b => b.ovr || 0 },
  underdogs: { label: 'Underdogs',        icon: '🐺', blurb: 'Low tier, live form: the upset squad',        only: b => !['S', 'A'].includes(b.tier), score: b => 0.5 * (100 - (b.ovr || 50)) + 0.5 * (b.stats.frm ?? 40) },
  hot:       { label: 'On Fire',          icon: '🔥', blurb: 'Best recent form in the league',              score: b => (b.stats.frm ?? 0) + 2 * Math.max(0, b.league?.streak || 0) },
  random:    { label: 'Surprise Me',      icon: '🎲', blurb: 'Anything goes',                               score: () => 50 },
};

const WORDS = {
  knockout: /\b(ko|kos|knock ?outs?|power(ful)?|punchers?|hard[- ]hitting|heavy hands|bangers?|sluggers?)\b/,
  defence: /\b(defen[cs]e|defensive|iron|chin|durable|wall|tank)\b/,
  technique: /\b(techni(que|cal|cians?)|skill(ed|ful)?|slick|ring iq|boxers? boxers?)\b/,
  legends: /\b(best|strongest|dream|legends?|goats?|elite|top|stacked|super ?team|all[- ]stars?)\b/,
  underdogs: /\b(underdogs?|upsets?|low tier|cheap|budget picks?|sleepers?)\b/,
  hot: /\b(hot|form|streak|on fire|in form|momentum)\b/,
  random: /\b(random|surprise|chaos|anything)\b/,
  balanced: /\b(balanced?|even|all[- ]round(er)?s?|well[- ]rounded)\b/,
};
const COUNTRY_NAMES = { us: 'usa united states america american americans', gb: 'uk britain british england english', mx: 'mexico mexican mexicans', ua: 'ukraine ukrainian', ru: 'russia russian', kz: 'kazakhstan kazakh', cl: 'chile chilean', cn: 'china chinese', jp: 'japan japanese', ie: 'ireland irish', au: 'australia australian', pa: 'panama panamanian', cm: 'cameroon cameroonian', kg: 'kyrgyzstan', cu: 'cuba cuban', ph: 'philippines filipino', pr: 'puerto rico puerto rican' };

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Turn free text into { mode, theme, division[], style[], country[], team[], exclude[], cap, avgCap }. Vocabulary comes from the data. */
export function parseRequest(text, lib) {
  const t = ' ' + fold(text) + ' ';
  const req = { mode: 'team', theme: null, division: [], style: [], country: [], team: [], excludeDivision: [], cap: null, avgCap: null, text };
  if (/\b(recommend|suggest|who should|add next|fill|complete|finish|missing)\b/.test(t)) req.mode = 'recommend';
  for (const [k, re] of Object.entries(WORDS)) if (!req.theme && re.test(t)) req.theme = k;
  const divs = uniq(lib.map(b => [b.division, b.divisionLabel]));
  for (const [code, label] of divs) {
    const l = fold(label), stem = l.replace(/weight$/, '');
    const re = new RegExp(`\\b(${code.toLowerCase()}|${l}s?|${stem}s?|${stem} ?weights?)\\b`);
    const m = re.exec(t);
    if (m) {
      const before = t.slice(Math.max(0, m.index - 12), m.index);
      (/\b(no|not|without|except|exclude|minus)\b/.test(before) ? req.excludeDivision : req.division).push(code);
    }
  }
  if (/\bheavies\b/.test(t) && !req.division.includes('HW')) req.division.push('HW');
  if (/\b(little|small|lighter|lightweights? only|smaller) (guys|men|fighters|boxers)\b/.test(t)) req.excludeDivision.push('HW', 'LHW', 'CW');
  const styles = uniq(lib.map(b => [b.style, b.rpgClass]));
  for (const [s, rpg] of styles) {
    const re = new RegExp(`\\b(${fold(s).replace('-', '[- ]?')}s?|${fold(rpg)}s?)\\b`);
    if (re.test(t)) req.style.push(s);
  }
  if (req.style.includes('Slugger') && req.theme === 'knockout' && !/\bslugger/.test(t)) req.style = req.style.filter(s => s !== 'Slugger');
  for (const c of uniq(lib.map(b => b.country)).filter(Boolean)) {
    const names = (COUNTRY_NAMES[c] || '').split(' ').filter(Boolean);
    if (names.some(n => t.includes(' ' + n + ' ')) || new RegExp(`\\bfrom ${c}\\b`).test(t)) req.country.push(c);
  }
  for (const [team, name] of uniq(lib.filter(b => b.league?.team).map(b => [b.league.team, b.league.teamName || b.league.team]))) {
    if (new RegExp(`\\b(team )?${fold(name)}\\b`).test(t)) req.team.push(team);
  }
  const cap = /\b(?:cap|budget|under|below|max(?:imum)?|less than|total)\s*(?:of\s*)?(\d{2,3})\b/.exec(t);
  if (cap) { const n = +cap[1]; if (n > 99) req.cap = n; else req.avgCap = n; }
  if (!req.theme) req.theme = req.mode === 'recommend' ? 'balanced' : (req.style.length || req.country.length || req.division.length || req.team.length ? 'legends' : 'balanced');
  return req;
}

function uniq(arr) { const s = new Set(), out = []; for (const x of arr) { const k = JSON.stringify(x); if (!s.has(k)) { s.add(k); out.push(x); } } return out; }

/** Which boxers a request allows. */
export function candidates(lib, req) {
  const only = (THEMES[req.theme] || {}).only || (() => true);
  return lib.filter(b => only(b) &&
    (!req.division.length || req.division.includes(b.division)) &&
    !req.excludeDivision.includes(b.division) &&
    (!req.style.length || req.style.includes(b.style)) &&
    (!req.country.length || req.country.includes(b.country)) &&
    (!req.team.length || req.team.includes(b.league?.team)));
}

function fit(team, b, theme) {
  const before = teamSummary(team), after = teamSummary([...team, b]);
  let s = 0;
  if (!before.styles.includes(b.style)) s += theme === 'balanced' ? 10 : 3;
  if (!before.divisions.includes(b.division)) s += theme === 'balanced' ? 3 : 1;
  if (theme === 'balanced' && after.count >= 2) s += (after.balance - (before.count >= 2 ? before.balance : 70)) * 0.6;
  return s;
}

/**
 * Build a full team. `locked` ids stay (in place); the rest of the slots are filled.
 * Returns { slots, picks:[{id, why}], req, summary, message, short }.
 */
export function generateTeam(lib, req, { seed = 1, locked = [] } = {}) {
  const rnd = mulberry32(seed);
  const byId = new Map(lib.map(b => [b.id, b]));
  const theme = THEMES[req.theme] ? req.theme : 'balanced';
  const keep = (locked || []).map(id => byId.get(id) || null);
  while (keep.length < ROSTER_SIZE) keep.push(null);
  const team = keep.filter(Boolean);
  let pool = candidates(lib, req).filter(b => !team.includes(b));
  let relaxed = false;
  if (pool.length < ROSTER_SIZE - team.length) { pool = lib.filter(b => !team.includes(b)); relaxed = true; }
  const budget = req.cap ?? (req.avgCap != null ? req.avgCap * ROSTER_SIZE : null);
  const jitter = theme === 'random' ? 100 : 6;
  const picks = [];
  for (let slot = 0; slot < ROSTER_SIZE; slot++) {
    if (keep[slot]) continue;
    const need = keep.slice(slot + 1).filter(x => !x).length; // picks still to make after this one
    const spent = [...team].reduce((a, b) => a + (b.ovr || 0), 0);
    let best = null, bestScore = -Infinity;
    const cheapest = pool.map(b => b.ovr || 0).sort((a, b) => a - b);
    const sumFirst = k => cheapest.slice(0, k).reduce((a, x) => a + x, 0);
    for (const b of pool) {
      if (budget != null) {
        const o = b.ovr || 0;
        // cheapest way to fill the remaining `need` slots without b
        const restMin = need === 0 ? 0 : (o > cheapest[need - 1] ? sumFirst(need) : sumFirst(need + 1) - o);
        if (spent + o + restMin > budget) continue;
      }
      const sc = THEMES[theme].score(b) + fit(team, b, theme) + rnd() * jitter;
      if (sc > bestScore) { best = b; bestScore = sc; }
    }
    if (!best) break; // budget too tight: leave the slot open and say so
    keep[slot] = best; team.push(best); pool = pool.filter(x => x !== best);
    picks.push({ id: best.id, why: whyPick(best, theme, team.slice(0, -1)) });
  }
  const summary = teamSummary(keep);
  return { slots: keep.map(b => b ? b.id : null), picks, req: { ...req, theme }, summary, relaxed, message: describe(theme, req, summary, picks, byId, relaxed, budget) };
}

function whyPick(b, theme, before) {
  const bits = [];
  const top = ['pow', 'dfn', 'tec'].sort((x, y) => (b.stats[y] || 0) - (b.stats[x] || 0))[0];
  if (theme === 'knockout') bits.push(`${b.stats.pow} power${b.stats.off != null ? `, KOs ${b.stats.off}%` : ''}`);
  else if (theme === 'defence') bits.push(`${b.stats.dfn} defence${b.stats.dur != null ? `, durability ${b.stats.dur}` : ''}`);
  else if (theme === 'technique') bits.push(`${b.stats.tec} technique`);
  else if (theme === 'hot') bits.push(b.league?.form ? `form ${b.league.form.join('')}` : 'fresh legs');
  else if (theme === 'underdogs') bits.push(`tier ${b.tier} but form ${b.stats.frm ?? '?'}`);
  else bits.push(`OVR ${b.ovr}, best at ${STAT_LABEL[top].toLowerCase()}`);
  if (!before.some(f => f.style === b.style)) bits.push(`only ${b.rpgClass} (${b.style}) on the team`);
  return bits.join('; ');
}

function describe(theme, req, s, picks, byId, relaxed, budget) {
  const T = THEMES[theme];
  const filt = [req.division.length && req.division.join('/'), req.style.length && req.style.join('/'), req.country.length && req.country.map(c => c.toUpperCase()).join('/'), req.team.length && req.team.join('/')].filter(Boolean).join(' · ');
  let m = `${T.icon} ${T.label}${filt ? ' · ' + filt : ''}: team OVR ${s.ovr}, balance ${s.balance}/100, ${s.styles.length} styles.`;
  if (budget != null) m += ` Spent ${picks.reduce((a, p) => a + (byId.get(p.id).ovr || 0), 0)} of a ${budget} OVR budget.`;
  if (relaxed) m += ' Not enough boxers matched every condition, so I widened the search.';
  if (s.count < ROSTER_SIZE) m += ` I could only fill ${s.count} slots inside that budget.`;
  if (s.synergy.length) m += ' Synergy: ' + s.synergy.map(x => x.label).join(', ') + '.';
  return m;
}

/** Best n additions for the current roster, with reasons. */
export function recommend(lib, rosterIds, { n = 3, req = null } = {}) {
  const byId = new Map(lib.map(b => [b.id, b]));
  const team = rosterIds.filter(Boolean).map(id => byId.get(id)).filter(Boolean);
  if (team.length >= ROSTER_SIZE) return [];
  const before = teamSummary(team);
  const pool = (req ? candidates(lib, req) : lib).filter(b => !team.includes(b));
  const scored = pool.map(b => {
    const after = teamSummary([...team, b]);
    const reasons = [];
    let score = (b.ovr || 0) * 0.6;
    if (before.weakest && team.length) {
      const k = before.weakest, gain = (after.avg[k] || 0) - (before.avg[k] || 0);
      score += gain * 1.5;
      if (gain > 0) reasons.push(`lifts team ${STAT_LABEL[k].toLowerCase()} ${before.avg[k]}→${after.avg[k]}`);
    }
    if (!before.styles.includes(b.style)) { score += 8; reasons.push(`adds a ${b.rpgClass} (${b.style})`); }
    if (!before.divisions.includes(b.division)) { score += 2; if (team.length) reasons.push(`covers ${b.divisionLabel.toLowerCase()}`); }
    const newSyn = after.synergy.filter(x => !before.synergy.some(y => y.key === x.key));
    for (const x of newSyn) { score += x.bonus * 2; reasons.push(`unlocks “${x.label}”`); }
    if (!reasons.length) reasons.push(`OVR ${b.ovr}, Lv ${b.level}`);
    return { id: b.id, score, reasons };
  });
  return scored.sort((a, b) => b.score - a.score).slice(0, n);
}

/** One entry point for the chat box. */
export function ask(lib, text, { rosterIds = [], seed = 1 } = {}) {
  const req = parseRequest(text, lib);
  if (req.mode === 'recommend') {
    const recs = recommend(lib, rosterIds, { n: 3, req: req.division.length || req.style.length || req.country.length || req.team.length ? req : null });
    const byId = new Map(lib.map(b => [b.id, b]));
    const message = recs.length
      ? `Here's who I'd add next: ${recs.map(r => byId.get(r.id).name).join(', ')}.`
      : (rosterIds.filter(Boolean).length >= ROSTER_SIZE ? 'Your roster is full. Remove someone and ask again, or ask me for a whole new team.' : 'Nobody in the library matches that.');
    return { kind: 'recommend', req, recs, message };
  }
  return { kind: 'team', ...generateTeam(lib, req, { seed, locked: [] }) };
}
