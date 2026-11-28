import { test } from 'node:test';
import assert from 'node:assert/strict';
import { statsOf, ovrOf, gradeOf, bandOf, levelOf, floorFor, teamSummary, enrich, r99, UNKNOWN_STAT } from '../../js/stats.js';

const mk = (o = {}) => enrich({ id: 'x', name: 'Test Boxer', division: 'HW', divisionLabel: 'Heavyweight', style: 'Slugger', country: 'us', ratings: { pow: 8, dfn: 6, tec: 7 }, league: null, ...o }, { Slugger: { rpg: 'Juggernaut' } });

test('game ratings scale x10, league stats are null without fights', () => {
  const s = statsOf({ name: 'a', ratings: { pow: 9, dfn: 5, tec: 7 } });
  assert.deepEqual(s, { pow: 90, dfn: 50, tec: 70, off: null, dur: null, frm: null });
});

test('league-derived stats', () => {
  const s = statsOf({ name: 'a', ratings: { pow: 5, dfn: 5, tec: 5 }, league: { fights: 10, ko_pct: 60, kod: 2, form: ['W', 'W', 'L', 'W', 'L'] } });
  assert.equal(s.off, 60); assert.equal(s.dur, 80); assert.equal(s.frm, 60);
});

test('a stat that bottoms out gets a stable floor value', () => {
  const s = statsOf({ name: 'Glass Jaw', ratings: { pow: 5, dfn: 5, tec: 5 }, league: { fights: 4, ko_pct: 0, kod: 4, form: ['L'] } });
  assert.equal(s.off, floorFor('Glass Jaw', 'Offense'));
  assert.ok(s.off >= 1 && s.off <= 50);
  assert.equal(floorFor('Glass Jaw', 'Offense'), floorFor('Glass Jaw', 'Offense'));
});

test('OVR counts unknown stats as average', () => {
  assert.equal(ovrOf({ pow: 90, dfn: 90, tec: 90, off: null, dur: null, frm: null }), r99((270 + 3 * UNKNOWN_STAT) / 6));
  assert.equal(ovrOf({ pow: null, dfn: null, tec: null, off: null, dur: null, frm: null }), null);
});

test('grades and colour bands follow the league site', () => {
  assert.deepEqual([95, 80, 60, 30, 10, null].map(gradeOf), ['S', 'A', 'B', 'C', 'D', '–']);
  assert.deepEqual([90, 75, 50, 26, 25, null].map(bandOf), ['rb-blue', 'rb-green', 'rb-yellow', 'rb-orange', 'rb-red', 'rb-none']);
});

test('level blends game ratings and ELO and stays in 1-99', () => {
  assert.equal(levelOf({ ratings: { pow: 7, dfn: 7, tec: 7 } }).level, 70);
  const strong = levelOf({ ratings: { pow: 10, dfn: 10, tec: 10 }, league: { fights: 5, elo: 9999 } });
  assert.equal(strong.level, 99);
  const lv = levelOf({ ratings: { pow: 7, dfn: 7, tec: 7 }, league: { fights: 5, elo: 1300 + 5.5 * 50 } });
  assert.equal(lv.level, 62); // 0.6*70 + 0.4*50
});

test('unranked boxers get a tier from OVR', () => {
  const b = mk();
  assert.equal(b.tierName, 'Unranked');
  assert.ok(['S', 'A', 'B', 'C', 'D'].includes(b.tier));
  assert.equal(b.rpgClass, 'Juggernaut');
});

test('surname drops Jr./Sr. suffixes', () => {
  assert.equal(mk({ name: 'Floyd Mayweather Jr.' }).surname, 'Mayweather');
});

test('team summary: empty, synergies and balance', () => {
  assert.equal(teamSummary([]).count, 0);
  const styles = ['Slugger', 'Swarmer', 'Out-Boxer', 'Boxer-Puncher', 'Counter-Puncher'];
  const divs = ['HW', 'MW', 'WW', 'LW', 'FW'];
  const team = styles.map((s, i) => mk({ id: 'b' + i, name: 'B ' + i, style: s, division: divs[i], country: i < 3 ? 'mx' : 'us', ratings: { pow: 8, dfn: 8, tec: 8 } }));
  const t = teamSummary(team);
  const keys = t.synergy.map(s => s.key);
  assert.ok(keys.includes('variety'));
  assert.ok(keys.includes('nation-mx'));
  assert.ok(keys.includes('divisions'));
  assert.ok(keys.includes('balanced'));
  assert.equal(t.balance, 100);
  assert.equal(t.power, t.ovr + t.synergy.reduce((a, s) => a + s.bonus, 0));
  assert.ok(t.synergy.find(s => s.key === 'nation-mx').label.includes('Mexico'));
});

test('team summary ignores empty slots', () => {
  const t = teamSummary([mk(), null, null]);
  assert.equal(t.count, 1);
  assert.equal(t.avg.pow, 80);
});
