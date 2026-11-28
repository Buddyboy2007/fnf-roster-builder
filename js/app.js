// Wires the pure modules (stats, roster, share, storage, filters, assistant) to the page.
import { enrich, teamSummary, ROSTER_SIZE } from './stats.js';
import * as R from './roster.js';
import { encodeRoster, decodeRoster, shareUrl } from './share.js';
import { makeStore } from './storage.js';
import { applyFilters, SORTS } from './filters.js';
import { THEMES, parseRequest, generateTeam, ask } from './assistant.js';
import { initDrag } from './drag.js';
import { card, slot, teamSheet, sheet, pickRow, portrait, esc } from './ui/components.js';

const $ = s => document.querySelector(s);
const store = makeStore();
const CUR_KEY = 'fnfrb.current.v1';
const narrow = () => matchMedia('(max-width:860px)').matches;

const S = { lib: [], byId: new Map(), known: new Set(), styles: {}, roster: R.emptyRoster(), savedId: null, spot: null,
            f: { q: '', division: '', style: '', tier: '', team: '', sort: 'ovr' }, seed: 1, lastAsk: null, log: [] };

/* ---------- boot ---------- */
async function boot() {
  let data;
  try { data = await (await fetch('data/boxers.json')).json(); }
  catch { $('#grid').innerHTML = '<div class="emptystate">Could not load the fighter library (data/boxers.json).</div>'; return; }
  S.styles = data.styles || {};
  S.lib = data.boxers.map(b => enrich(b, S.styles));
  S.byId = new Map(S.lib.map(b => [b.id, b]));
  S.known = new Set(S.byId.keys());
  fillSelects(data);
  $('#genAt').textContent = data.generated_at ? 'Data ' + String(data.generated_at).slice(0, 10) : '';
  $('#themes').innerHTML = Object.entries(THEMES).map(([k, t]) => `<button type="button" data-act="theme" data-theme="${k}" title="${esc(t.blurb)}">${t.icon} ${esc(t.label)}</button>`).join('');

  const fromLink = loadFromHash();
  if (!fromLink) { try { const c = JSON.parse(localStorage.getItem(CUR_KEY) || 'null'); if (c?.slots) { S.roster = R.fromIdsAt(c.slots, S.known, c.name || ''); S.savedId = c.savedId || null; } } catch { /* fresh start */ } }
  initDrag(document.body, { onDrop, ghost: id => { const b = S.byId.get(id); return b ? `${portrait(b)}<b>${esc(b.surname)}</b>` : ''; } });
  bind();
  route();
  renderAll();
  S.log.push({ who: 'ai', html: `Hi! Tap a theme above, or tell me what you want: <i>“knockout artists”</i>, <i>“mexican legends”</i>, <i>“balanced team under 380”</i>, or <i>“who should I add?”</i>` });
  renderLog();
  document.body.dataset.ready = '1';
}

function fillSelects(data) {
  const opt = (v, l) => `<option value="${esc(v)}">${esc(l)}</option>`;
  const present = new Set(S.lib.map(b => b.division));
  $('#fDiv').insertAdjacentHTML('beforeend', [...(data.divisions || [])].reverse().filter(d => present.has(d.code)).map(d => opt(d.code, `${d.label} (${d.weight})`)).join(''));
  $('#fStyle').insertAdjacentHTML('beforeend', Object.entries(S.styles).map(([k, v]) => opt(k, `${k} · ${v.rpg}`)).join(''));
  $('#fTier').insertAdjacentHTML('beforeend', ['S', 'A', 'B', 'C', 'D'].filter(t => S.lib.some(b => b.tier === t)).map(t => opt(t, `Tier ${t}`)).join(''));
  $('#fTeam').insertAdjacentHTML('beforeend', Object.entries(data.teams || {}).map(([k, t]) => opt(k, t.name || k)).join(''));
  $('#fSort').innerHTML = Object.entries(SORTS).map(([k, s]) => opt(k, 'Sort: ' + s.label)).join('');
}

/* ---------- state changes ---------- */
function setRoster(r, { flashSlot = null } = {}) {
  S.roster = r;
  persistCurrent();
  renderStage(flashSlot); renderGridMarks(); renderSpot();
}
function persistCurrent() {
  try { localStorage.setItem(CUR_KEY, JSON.stringify({ name: S.roster.name, slots: S.roster.slots, savedId: S.savedId })); } catch { /* private mode: fine */ }
  if (!$('#viewBuild').classList.contains('hidden')) history.replaceState(null, '', location.pathname + location.search + encodeRoster(S.roster));
}

function addFighter(id, at = null) {
  const b = S.byId.get(id); if (!b) return;
  if (R.has(S.roster, id) && at == null) return toast(`${b.name} is already in your corner`);
  if (R.isFull(S.roster) && at == null) return toast('Your corner is full: remove someone or drop onto a slot to swap');
  const r = R.add(S.roster, id, at);
  setRoster(r, { flashSlot: r.slots.indexOf(id) });
  toast(`${b.name} joins your corner`);
}
function onDrop({ id, fromSlot, toSlot, outside }) {
  if (fromSlot != null && toSlot == null) { if (outside) { const b = S.byId.get(id); setRoster(R.remove(S.roster, fromSlot)); toast(`${b?.name || 'Fighter'} removed`); } return; }
  if (fromSlot != null) { if (fromSlot !== toSlot) setRoster(R.move(S.roster, fromSlot, toSlot), { flashSlot: toSlot }); return; }
  addFighter(id, toSlot);
}

/* ---------- rendering ---------- */
const team = () => S.roster.slots.map(id => id && S.byId.get(id));
function renderAll() { renderStage(); renderGrid(); renderSpot(); renderSavedCount(); }

function renderStage(flash = null) {
  const rn = $('#rname'); if (document.activeElement !== rn) rn.value = S.roster.name;
  const focusedSlot = document.activeElement?.closest?.('#lineup [data-slot]')?.dataset.slot;
  $('#lineup').innerHTML = team().map((b, i) => slot(b, i)).join('');
  if (flash != null && flash >= 0) $(`#lineup [data-slot="${flash}"]`)?.classList.add('flash');
  if (focusedSlot != null) $(`#lineup [data-slot="${flash ?? focusedSlot}"]`)?.focus();
  $('#teambar').innerHTML = teamSheet(teamSummary(team()));
  const n = R.ids(S.roster).length;
  $('#saveBtn').textContent = S.savedId && store.get(S.savedId) ? 'Save changes' : 'Save';
  $('#stage').dataset.count = n;
}

function renderGrid() {
  const list = applyFilters(S.lib, S.f);
  $('#grid').innerHTML = list.map(b => card(b, { inRoster: R.has(S.roster, b.id), spot: b.id === S.spot })).join('');
  const filtered = S.f.q || S.f.division || S.f.style || S.f.tier || S.f.team;
  $('#cnt').textContent = filtered ? `${list.length} of ${S.lib.length}` : `${S.lib.length} boxers`;
  $('#resetF').classList.toggle('hidden', !filtered);
  $('#noHits').classList.toggle('hidden', list.length > 0);
}
function renderGridMarks() {
  for (const el of $('#grid').children) {
    const inR = R.has(S.roster, el.dataset.id);
    el.classList.toggle('in', inR);
    el.classList.toggle('spot', el.dataset.id === S.spot);
  }
}

function renderSpot() {
  const id = S.spot || R.ids(S.roster)[0] || applyFilters(S.lib, S.f)[0]?.id;
  const b = S.byId.get(id);
  $('#spot').innerHTML = b ? sheet(b, S.styles, { inRoster: R.has(S.roster, b.id), full: R.isFull(S.roster) }) : '';
  if (!$('#modal').classList.contains('hidden') && $('#modal').dataset.kind === 'sheet') openSheetModal($('#modal').dataset.id);
}

function showSpot(id) {
  S.spot = id;
  renderGridMarks(); renderSpot();
  if (narrow()) openSheetModal(id);
}

/* ---------- modal + toast ---------- */
let lastFocus = null;
function openModal(html, kind, id = '') {
  const m = $('#modal');
  if (m.classList.contains('hidden')) lastFocus = document.activeElement;
  $('#modalBody').innerHTML = html;
  m.dataset.kind = kind; m.dataset.id = id;
  m.classList.remove('hidden');
  m.querySelector('.close').focus({ preventScroll: true });
}
function closeModal() { $('#modal').classList.add('hidden'); lastFocus?.focus?.({ preventScroll: true }); }
function openSheetModal(id) { const b = S.byId.get(id); if (b) openModal(sheet(b, S.styles, { inRoster: R.has(S.roster, id), full: R.isFull(S.roster) }), 'sheet', id); }

let toastT;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2600); }

/* ---------- share ---------- */
function openShare() {
  if (!R.ids(S.roster).length) return toast('Add at least one fighter to share');
  const url = shareUrl(S.roster, location.href);
  openModal(`<div class="sheet"><div class="ph">Share your corner</div>
    <p class="mute small" style="margin-top:6px">Anyone with this link sees the same five, in the same order.</p>
    <div class="sharebox"><input class="field" id="shareUrl" readonly value="${esc(url)}" aria-label="Share link"><button class="pill sky" data-act="copy">Copy</button></div>
    ${navigator.share ? '<div class="cta"><button class="pill" data-act="native-share">Share…</button></div>' : ''}</div>`, 'share');
  $('#shareUrl').select();
}
async function copyShare() {
  const inp = $('#shareUrl');
  try { await navigator.clipboard.writeText(inp.value); toast('Link copied'); }
  catch { inp.select(); try { document.execCommand('copy'); toast('Link copied'); } catch { toast('Select the link and copy it'); } }
}

function loadFromHash() {
  const d = decodeRoster(location.hash, S.known, ROSTER_SIZE);
  if (!d) return false;
  S.roster = { name: d.name, slots: d.slots };
  S.savedId = null;
  if (d.missing.length) setTimeout(() => toast(`${d.missing.length} fighter${d.missing.length > 1 ? 's' : ''} in this link are no longer in the library`), 300);
  return true;
}

/* ---------- saved rosters ---------- */
function saveRoster() {
  if (!R.ids(S.roster).length) return toast('Add a fighter before saving');
  const name = S.roster.name.trim() || autoName();
  const rec = store.save({ id: S.savedId && store.get(S.savedId) ? S.savedId : null, name, slots: S.roster.slots });
  S.savedId = rec.id;
  S.roster = R.rename(S.roster, rec.name);
  persistCurrent(); renderStage(); renderSavedCount();
  toast(rec.persisted ? `Saved “${rec.name}”` : `Saved for this visit only (this browser blocks storage)`);
}
function autoName() { const t = team().filter(Boolean); return t.length ? `${t[0].surname}'s Corner` : 'Untitled roster'; }
function renderSavedCount() { const n = store.list().length; $('#savedCount').textContent = n ? `(${n})` : ''; }

function renderSaved() {
  const list = store.list();
  $('#savedList').innerHTML = list.length ? list.map(rec => {
    const fs = rec.slots.map(id => id && S.byId.get(id));
    const sum = teamSummary(fs);
    return `<div class="panel sv" data-rid="${esc(rec.id)}">
      <h3>${esc(rec.name)}</h3>
      <div class="mute small">${new Date(rec.updated).toLocaleString()} · OVR ${sum.count ? sum.ovr : '–'} · Power ${sum.count ? sum.power : '–'}</div>
      <div class="faces">${fs.map(b => b ? `<span style="--tierColor:${b.tierColor}" title="${esc(b.name)}">${portrait(b)}</span>` : '<span>—</span>').join('')}</div>
      <div class="row">
        <button class="pill" data-act="load" data-rid="${esc(rec.id)}">Edit</button>
        <button class="pill sky" data-act="share-saved" data-rid="${esc(rec.id)}">Share</button>
        <button class="pill gold" data-act="dupe" data-rid="${esc(rec.id)}">Duplicate</button>
        <button class="pill red" data-act="del" data-rid="${esc(rec.id)}">Delete</button>
      </div></div>`;
  }).join('') : `<div class="panel emptystate">No saved corners yet. Build one and press <b>Save</b>. <div style="margin-top:12px"><button class="pill" data-act="view-build">Start building</button></div></div>`;
}
function loadSaved(id) {
  const rec = store.get(id); if (!rec) return;
  S.roster = R.fromIdsAt(rec.slots, S.known, rec.name);
  S.savedId = rec.id;
  go('build');
  persistCurrent(); renderAll();
  toast(`Editing “${rec.name}”`);
}

/* ---------- views ---------- */
function go(view) {
  if (view === 'saved') { history.pushState(null, '', '#saved'); } else if (location.hash === '#saved') { history.pushState(null, '', location.pathname + location.search + encodeRoster(S.roster)); }
  route();
}
function route() {
  const saved = location.hash === '#saved';
  $('#viewBuild').classList.toggle('hidden', saved);
  $('#viewSaved').classList.toggle('hidden', !saved);
  $('#navBuild').classList.toggle('on', !saved);
  $('#navSaved').classList.toggle('on', saved);
  if (saved) renderSaved();
  window.scrollTo(0, 0);
}

/* ---------- assistant ---------- */
function renderLog() {
  const log = $('#log');
  log.innerHTML = S.log.slice(-8).map(m => `<div class="msg ${m.who === 'me' ? 'me' : ''}">${m.html}</div>`).join('');
  log.scrollTop = log.scrollHeight;
}
function runAsk(text, { theme = null, reroll = false } = {}) {
  if (!reroll) S.seed = 1 + (S.seed % 9973);
  let res;
  if (theme) {
    const req = { ...parseRequest('', S.lib), theme };
    res = { kind: 'team', ...generateTeam(S.lib, req, { seed: S.seed }) };
  } else res = ask(S.lib, text, { rosterIds: S.roster.slots, seed: S.seed });
  S.lastAsk = { text, theme, res };
  if (!reroll) S.log.push({ who: 'me', html: esc(theme ? THEMES[theme].icon + ' ' + THEMES[theme].label : text) });
  S.log.push({ who: 'ai', html: answerHtml(res) });
  renderLog();
}
function answerHtml(res) {
  const inR = id => R.has(S.roster, id);
  if (res.kind === 'recommend') {
    const rows = res.recs.map(r => pickRow(S.byId.get(r.id), r.reasons.join(' · '), { inRoster: inR(r.id) })).join('');
    const open = ROSTER_SIZE - R.ids(S.roster).length;
    return `${esc(res.message)}${rows ? `<div class="picks">${rows}</div>` : ''}
      <div class="row">${open > 0 ? `<button class="pill" data-act="ai-fill">Fill ${open} open slot${open > 1 ? 's' : ''}</button>` : ''}<button class="pill violet" data-act="ai-reroll">Ask again</button></div>`;
  }
  const rows = res.picks.map(p => pickRow(S.byId.get(p.id), p.why, { inRoster: inR(p.id) })).join('');
  return `${esc(res.message)}<div class="picks">${rows}</div>
    <div class="row"><button class="pill" data-act="ai-use">Use this team</button><button class="pill violet" data-act="ai-reroll">Reroll</button></div>`;
}
function aiUse() {
  const res = S.lastAsk?.res; if (!res?.slots) return;
  const theme = THEMES[res.req?.theme];
  const name = S.roster.name || (theme ? theme.label : 'Corner-man’s pick');
  S.savedId = null;
  setRoster({ name, slots: [...res.slots] });
  toast('Team loaded into your corner');
  if (narrow()) window.scrollTo({ top: 0, behavior: 'smooth' });
}
function aiFill() {
  const req = S.lastAsk?.res?.req || parseRequest('', S.lib);
  const before = R.ids(S.roster).length;
  const res = generateTeam(S.lib, { ...req, mode: 'team' }, { seed: S.seed, locked: S.roster.slots });
  setRoster({ ...S.roster, slots: res.slots });
  toast(`Filled ${R.ids(S.roster).length - before} slot${R.ids(S.roster).length - before === 1 ? '' : 's'}`);
  S.log.push({ who: 'ai', html: esc(res.message) });
  renderLog();
}

/* ---------- events ---------- */
function bind() {
  const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
  $('#q').addEventListener('input', debounce(e => { S.f.q = e.target.value; renderGrid(); }, 120));
  for (const [sel, key] of [['#fDiv', 'division'], ['#fStyle', 'style'], ['#fTier', 'tier'], ['#fTeam', 'team'], ['#fSort', 'sort']])
    $(sel).addEventListener('change', e => { S.f[key] = e.target.value; renderGrid(); });
  $('#rname').addEventListener('input', e => { S.roster = R.rename(S.roster, e.target.value); persistCurrent(); });
  $('#rname').addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur(); });
  $('#askForm').addEventListener('submit', e => { e.preventDefault(); const v = $('#askIn').value.trim(); if (v) { runAsk(v); $('#askIn').value = ''; } });
  window.addEventListener('hashchange', () => { if (location.hash !== '#saved' && loadFromHash()) { persistCurrent(); renderAll(); } route(); });
  window.addEventListener('popstate', route);

  document.addEventListener('click', e => {
    const a = e.target.closest('[data-act]'); if (!a) { if (e.target.id === 'modal') closeModal(); return; }
    const id = a.dataset.id, act = a.dataset.act;
    const acts = {
      'add': () => { addFighter(id); if (a.closest('#modal')) closeModal(); },
      'spot': () => showSpot(id),
      'remove': () => { const b = team()[+a.dataset.slot]; setRoster(R.remove(S.roster, +a.dataset.slot)); toast(`${b?.name || 'Fighter'} removed`); },
      'remove-id': () => { setRoster(R.remove(S.roster, id)); if (a.closest('#modal')) closeModal(); },
      'left': () => { const i = +a.dataset.slot; setRoster(R.move(S.roster, i, i - 1), { flashSlot: i - 1 }); },
      'right': () => { const i = +a.dataset.slot; setRoster(R.move(S.roster, i, i + 1), { flashSlot: i + 1 }); },
      'clear': () => { if (!R.ids(S.roster).length) return; const prev = S.roster; setRoster(R.clear(S.roster)); undoToast('Corner cleared', () => setRoster(prev)); },
      'save': saveRoster,
      'share': openShare,
      'copy': copyShare,
      'native-share': () => navigator.share?.({ title: S.roster.name || 'My Fight Night corner', url: $('#shareUrl').value }).catch(() => {}),
      'close': closeModal,
      'focus-ai': () => { $('#ai').scrollIntoView({ behavior: 'smooth', block: 'start' }); $('#askIn').focus({ preventScroll: true }); },
      'toggle-sheet': () => { const o = $('#stage').classList.toggle('open'); a.setAttribute('aria-expanded', o); a.textContent = o ? 'Team ▴' : 'Team ▾'; },
      'theme': () => runAsk('', { theme: a.dataset.theme }),
      'ai-use': aiUse,
      'ai-fill': aiFill,
      'ai-reroll': () => { if (!S.lastAsk) return; S.seed++; runAsk(S.lastAsk.text, { theme: S.lastAsk.theme, reroll: true }); },
      'reset-filters': () => { S.f = { q: '', division: '', style: '', tier: '', team: '', sort: S.f.sort }; for (const s of ['#q', '#fDiv', '#fStyle', '#fTier', '#fTeam']) $(s).value = ''; renderGrid(); },
      'view-build': () => go('build'),
      'view-saved': () => go('saved'),
      'load': () => loadSaved(a.dataset.rid),
      'dupe': () => { const r = store.get(a.dataset.rid); if (r) { store.save({ name: (r.name + ' (copy)').slice(0, 40), slots: r.slots }); renderSaved(); renderSavedCount(); toast('Duplicated'); } },
      'del': () => { const r = store.get(a.dataset.rid); if (!r) return; store.remove(r.id); if (S.savedId === r.id) S.savedId = null; renderSaved(); renderSavedCount(); renderStage(); undoToast(`Deleted “${r.name}”`, () => { store.save(r); renderSaved(); renderSavedCount(); }); },
      'share-saved': () => { const r = store.get(a.dataset.rid); if (r) { const url = shareUrl({ name: r.name, slots: r.slots }, location.href.split('#')[0]); openModal(`<div class="sheet"><div class="ph">Share “${esc(r.name)}”</div><div class="sharebox"><input class="field" id="shareUrl" readonly value="${esc(url)}" aria-label="Share link"><button class="pill sky" data-act="copy">Copy</button></div></div>`, 'share'); } },
      'undo': () => { undoFn?.(); undoFn = null; $('#toast').classList.remove('on'); },
    };
    if (acts[act]) { if (a.tagName === 'A') e.preventDefault(); e.stopPropagation(); acts[act](); }
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !$('#modal').classList.contains('hidden')) return closeModal();
    const c = e.target.closest?.('#grid .fc');
    if (c && (e.key === 'Enter' || e.key === ' ') && e.target === c) { e.preventDefault(); showSpot(c.dataset.id); return; }
    if (c && e.key === '+' ) { addFighter(c.dataset.id); return; }
    const s = e.target.closest?.('#lineup .slot.filled');
    if (s && e.target === s) {
      const i = +s.dataset.slot;
      if (e.key === 'ArrowLeft' && i > 0) { e.preventDefault(); setRoster(R.move(S.roster, i, i - 1), { flashSlot: i - 1 }); }
      else if (e.key === 'ArrowRight' && i < ROSTER_SIZE - 1) { e.preventDefault(); setRoster(R.move(S.roster, i, i + 1), { flashSlot: i + 1 }); }
      else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); setRoster(R.remove(S.roster, i)); $('#lineup [data-slot]')?.focus(); }
      else if (e.key === 'Enter') { e.preventDefault(); showSpot(s.dataset.id); }
    }
  });
}

let undoFn = null;
function undoToast(msg, fn) {
  undoFn = fn;
  const t = $('#toast');
  t.innerHTML = `${esc(msg)} <button class="pill" data-act="undo" style="margin-left:8px;padding:4px 10px;pointer-events:auto">Undo</button>`;
  t.classList.add('on'); t.style.pointerEvents = 'auto';
  clearTimeout(toastT); toastT = setTimeout(() => { t.classList.remove('on'); t.style.pointerEvents = ''; undoFn = null; }, 5000);
}

boot();
