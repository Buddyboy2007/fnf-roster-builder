// Pure stat maths, shared by the UI, the assistant and the tests. No DOM here.
// The six stats mirror the Fight Night League profile page so a boxer reads the same on both sites.

export const ROSTER_SIZE = 5;
export const STAT_KEYS = ['pow', 'dfn', 'tec', 'off', 'dur', 'frm'];
export const STAT_LABEL = { pow: 'Power', dfn: 'Defence', tec: 'Technique', off: 'Offense', dur: 'Durability', frm: 'Form' };
export const STAT_SHORT = { pow: 'POW', dfn: 'DEF', tec: 'TEC', off: 'OFF', dur: 'DUR', frm: 'FRM' };
export const TIER_COLOR = { S: '#ffd24a', A: '#ff8a3d', B: '#5eead4', C: '#6aa7ff', D: '#a78bfa', '?': '#93a0b8' };

export const r99 = v => Math.max(1, Math.min(99, Math.round(v)));

// Same "floor" trick as the league site: a stat that bottoms out at 1 shows a stable 1-50 value instead.
export function floorFor(name, label) {
  let h = 2166136261;
  for (const c of String(name) + '|' + label) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  return 1 + ((h >>> 0) % 50);
}

/** Six stats on a 1-99 scale. League-derived stats are null for a boxer who has not fought. */
export function statsOf(b) {
  const r = b.ratings || {}, lg = b.league, out = {};
  const put = (k, v) => { if (v == null || Number.isNaN(v)) { out[k] = null; return; } let x = r99(v); if (x <= 1) x = floorFor(b.name, STAT_LABEL[k]); out[k] = x; };
  put('pow', r.pow != null ? r.pow * 10 : null);
  put('dfn', r.dfn != null ? r.dfn * 10 : null);
  put('tec', r.tec != null ? r.tec * 10 : null);
  if (lg && lg.fights) {
    put('off', lg.ko_pct || 0);
    put('dur', 100 * (1 - (lg.kod || 0) / lg.fights));
    put('frm', lg.form && lg.form.length ? 100 * lg.form.filter(x => x === 'W').length / lg.form.length : null);
  } else { out.off = out.dur = out.frm = null; }
  return out;
}

// A league stat nobody has measured yet (boxer has not fought) counts as an average 50 in OVR,
// so unfought legends are not rated on their three best numbers alone.
export const UNKNOWN_STAT = 50;
export function ovrOf(stats) {
  const v = STAT_KEYS.map(k => stats[k]);
  if (v.every(x => x == null)) return null;
  return r99(v.reduce((a, x) => a + (x ?? UNKNOWN_STAT), 0) / v.length);
}

// Letter grade + colour band per stat, same bands as the league site.
export const gradeOf = v => v == null ? '–' : v >= 90 ? 'S' : v >= 75 ? 'A' : v >= 50 ? 'B' : v >= 26 ? 'C' : 'D';
export const bandOf = v => v == null ? 'rb-none' : v >= 90 ? 'rb-blue' : v >= 75 ? 'rb-green' : v >= 50 ? 'rb-yellow' : v >= 26 ? 'rb-orange' : 'rb-red';

/** RPG level 1-99: 60% the game's own ratings, 40% league ELO (absolute scale, so new boxers never re-level the cast). */
export function levelOf(b) {
  const r = b.ratings || {};
  const game = ['pow', 'dfn', 'tec'].map(k => r[k]).filter(x => x != null);
  const gameLv = game.length ? game.reduce((a, x) => a + x, 0) / game.length * 10 : 50;
  const elo = b.league && b.league.fights ? b.league.elo : null;
  const raw = elo == null ? gameLv : 0.6 * gameLv + 0.4 * ((elo - 1300) / 5.5);
  const lv = Math.max(1, Math.min(99, raw));
  return { level: Math.floor(lv), xp: Math.round((lv - Math.floor(lv)) * 100) };
}

export function tierOf(b) {
  if (b.league && b.league.tier && b.league.tier !== '?') return { tier: b.league.tier, sub: b.league.subtier || b.league.tier, name: b.league.tier_name || '' };
  // Not ranked in the league: grade off OVR so the card still has a colour.
  const o = ovrOf(statsOf(b)) || 0;
  const t = o >= 88 ? 'S' : o >= 80 ? 'A' : o >= 70 ? 'B' : o >= 60 ? 'C' : 'D';
  return { tier: t, sub: t, name: 'Unranked' };
}

/** Everything the UI shows about one boxer, computed once. */
export function enrich(b, styles = {}) {
  const stats = statsOf(b);
  const { level, xp } = levelOf(b);
  const t = tierOf(b);
  return {
    ...b, stats, ovr: ovrOf(stats), level, xp, tier: t.tier, subtier: t.sub, tierName: t.name,
    tierColor: TIER_COLOR[t.tier] || TIER_COLOR['?'], rpgClass: (styles[b.style] || {}).rpg || b.style,
    surname: b.name.split(' ').filter(w => !/^(jr\.?|sr\.?|ii|iii)$/i.test(w)).slice(-1)[0] || b.name,
  };
}

const mean = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0;
const sd = a => { const m = mean(a); return Math.sqrt(mean(a.map(x => (x - m) ** 2))); };

/** Party sheet for up to five enriched boxers. */
export function teamSummary(team) {
  const fs = team.filter(Boolean);
  const avg = {};
  for (const k of STAT_KEYS) { const v = fs.map(f => f.stats[k]).filter(x => x != null); avg[k] = v.length ? Math.round(mean(v)) : null; }
  const core = ['pow', 'dfn', 'tec'].map(k => avg[k]).filter(x => x != null);
  const styles = new Set(fs.map(f => f.style));
  const divs = new Set(fs.map(f => f.division));
  const ovr = fs.length ? Math.round(mean(fs.map(f => f.ovr || 0))) : 0;
  // Balance: 100 when power/defence/technique are level, minus spread; plus variety of styles.
  const balance = core.length === 3 ? Math.max(0, Math.round(100 - sd(core) * 4)) : 0;
  const synergy = [];
  if (styles.size >= 4) synergy.push({ key: 'variety', label: 'Mixed Martial Party', desc: `${styles.size} different styles: hard to game-plan against`, bonus: 3 });
  const countries = countBy(fs, f => f.country);
  for (const [c, n] of countries) if (c && n >= 3) synergy.push({ key: 'nation-' + c, label: `${countryName(c)} Pride`, desc: `${n} boxers from ${countryName(c)}`, bonus: 2 });
  const teams = countBy(fs, f => f.league && f.league.team);
  for (const [t, n] of teams) if (t && n >= 3) synergy.push({ key: 'faction-' + t, label: 'Stablemates', desc: `${n} from the same league faction`, bonus: 2 });
  if (divs.size >= 4) synergy.push({ key: 'divisions', label: 'Every Weight', desc: `${divs.size} weight classes covered`, bonus: 2 });
  if (fs.length === ROSTER_SIZE && balance >= 90) synergy.push({ key: 'balanced', label: 'Perfect Balance', desc: 'Power, defence and technique within a few points', bonus: 3 });
  const power = ovr + synergy.reduce((a, s) => a + s.bonus, 0);
  const weakest = core.length ? ['pow', 'dfn', 'tec'].reduce((w, k) => (avg[k] ?? 99) < (avg[w] ?? 99) ? k : w, 'pow') : null;
  return { count: fs.length, avg, ovr, balance, styles: [...styles], divisions: [...divs], synergy, power, weakest };
}

function countBy(a, fn) { const m = new Map(); for (const x of a) { const k = fn(x); m.set(k, (m.get(k) || 0) + 1); } return m; }

const COUNTRY = { us: 'USA', gb: 'Great Britain', mx: 'Mexico', ua: 'Ukraine', ru: 'Russia', kz: 'Kazakhstan', cl: 'Chile', cn: 'China', jp: 'Japan', ie: 'Ireland', au: 'Australia', pa: 'Panama', cm: 'Cameroon', kg: 'Kyrgyzstan', cu: 'Cuba', ph: 'Philippines', pr: 'Puerto Rico' };
export const countryName = c => COUNTRY[c] || String(c || '').toUpperCase();
