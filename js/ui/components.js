// Reusable view pieces. Each returns an HTML string from enriched boxer data; the app wires events by
// delegation (data-act / data-id attributes), so these stay pure and render the same in the mockup.
import { STAT_KEYS, STAT_SHORT, STAT_LABEL, gradeOf, bandOf, countryName, ROSTER_SIZE } from '../stats.js';

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const initials = n => esc(String(n).split(/\s+/).filter(w => /^[A-Za-zÀ-ž]/.test(w)).slice(0, 2).map(w => w[0]).join('').toUpperCase());

const SIL = `<svg viewBox="0 0 100 110" aria-hidden="true"><path fill="currentColor" d="M50 8c11 0 19 9 19 21s-8 22-19 22-19-10-19-22S39 8 50 8zM14 110c0-24 14-44 36-44s36 20 36 44z"/></svg>`;
export const silhouette = (b, cls = '') => `<div class="sil ${cls}">${SIL}<span class="mono">${initials(b.name)}</span></div>`;

/** Portrait with a silhouette fallback for missing art or a file that fails to load. */
export function portrait(b, cls = '') {
  if (!b.image) return silhouette(b, cls);
  return `<img class="${cls}" src="${esc(b.image)}" alt="" loading="lazy" decoding="async" onerror="this.replaceWith(Object.assign(document.createElement('div'),{className:'sil ${cls}',innerHTML:this.dataset.sil}))" data-sil="${esc(SIL)}">`;
}

export const flag = b => b.flag
  ? `<img class="fl" src="${esc(b.flag)}" alt="${esc(countryName(b.country))}" title="${esc(countryName(b.country))}" onerror="this.outerHTML='<span class=flt>${esc(String(b.country || '').toUpperCase())}</span>'">`
  : (b.country ? `<span class="flt" title="${esc(countryName(b.country))}">${esc(b.country.toUpperCase())}</span>` : '');

export const ovrBubble = b => `<div class="ovr ${bandOf(b.ovr)}" title="Overall"><div><b>${b.ovr ?? '–'}</b><small>OVR</small></div></div>`;

/** Library character card. */
export function card(b, { inRoster = false, spot = false } = {}) {
  return `<article class="fc${inRoster ? ' in' : ''}${spot ? ' spot' : ''}" style="--tierColor:${b.tierColor}" data-id="${esc(b.id)}"  data-drag-id="${esc(b.id)}" data-act="spot" tabindex="0" role="button"
    aria-label="${esc(b.name)}, ${esc(b.divisionLabel)}, ${esc(b.style)}, level ${b.level}, overall ${b.ovr ?? 'unknown'}${inRoster ? ', in your corner' : ''}">
    <div class="art">${portrait(b)}
      <span class="lv">LV <b>${b.level}</b></span>${flag(b)}
      <span class="cls">${esc(b.rpgClass)}</span>${ovrBubble(b)}
    </div>
    <button class="add" data-act="add" data-id="${esc(b.id)}" aria-label="Add ${esc(b.name)} to your corner" title="Add to corner">+</button>
    <div class="body">
      <div class="nm">${esc(b.name)}<small>${esc(b.divisionLabel)} · ${esc(b.style)}</small></div>
      ${miniBars(b.stats)}
    </div>
  </article>`;
}

const bar = (label, v, big) => big
  ? `<div class="bar big ${bandOf(v)}"><span><i class="lt">${gradeOf(v)}</i>${esc(label)}</span><span class="tr"><i style="width:${v ?? 0}%"></i></span><span class="v">${v ?? '—'}</span></div>`
  : `<div class="bar ${bandOf(v)}"><span>${esc(label)}</span><span class="tr"><i style="width:${v ?? 0}%"></i></span><span class="v">${v ?? '—'}</span></div>`;

export const miniBars = stats => ['pow', 'dfn', 'tec'].map(k => bar(STAT_SHORT[k], stats[k])).join('');
export const statBars = (stats, big = false) => STAT_KEYS.map(k => bar(big ? STAT_LABEL[k] : STAT_SHORT[k], stats[k], big)).join('');

/** One lineup slot (filled or empty). */
export function slot(b, i) {
  if (!b) return `<div class="slot" data-slot="${i}" role="listitem" aria-label="Slot ${i + 1}, empty"><span class="pn">P${i + 1}</span><div class="empty"><b>+</b>Pick a fighter</div></div>`;
  return `<div class="slot filled" data-slot="${i}" data-id="${esc(b.id)}" style="--tierColor:${b.tierColor}" role="listitem" tabindex="0" aria-label="Slot ${i + 1}: ${esc(b.name)}">
    <span class="pn">P${i + 1}</span>${portrait(b, 'pi')}
    <button class="x" data-act="remove" data-slot="${i}" aria-label="Remove ${esc(b.name)}" title="Remove">✕</button>
    <div class="mv"><button data-act="left" data-slot="${i}" aria-label="Move ${esc(b.name)} left" ${i === 0 ? 'disabled' : ''}>◀</button><button data-act="right" data-slot="${i}" aria-label="Move ${esc(b.name)} right" ${i === ROSTER_SIZE - 1 ? 'disabled' : ''}>▶</button></div>
    <div class="ovb">${ovrBubble(b)}</div>
    <div class="info"><b>${esc(b.surname)}</b><small>LV ${b.level} ${esc(b.rpgClass)} · ${esc(b.division)}</small></div>
  </div>`;
}

/** Party summary under the lineup. `all` is the possible synergy list so unmet ones show greyed out. */
export function teamSheet(sum) {
  const chips = sum.synergy.length
    ? sum.synergy.map(s => `<span class="chip syn-on" title="${esc(s.desc)}">★ ${esc(s.label)} +${s.bonus}</span>`).join('')
    : `<span class="chip syn-off">No synergies yet: mix styles, nations or weights</span>`;
  return `<div class="bigstat">
      <div><b>${sum.count ? sum.ovr : '–'}</b><small>Team OVR</small></div>
      <div><b>${sum.count ? sum.power : '–'}</b><small>Power</small></div>
      <div><b>${sum.count ? sum.balance : '–'}</b><small>Balance</small></div>
    </div>
    <div class="teambars">${statBars(sum.avg)}</div>
    <div class="syn">${chips}${sum.weakest && sum.count ? `<span class="chip" title="Lowest party average">Weak spot: ${esc(STAT_LABEL[sum.weakest])}</span>` : ''}</div>`;
}

/** RPG character sheet: the spotlight panel on desktop, a modal on phones. */
export function sheet(b, styles = {}, { inRoster = false, full = false } = {}) {
  const lg = b.league;
  const blurb = (styles[b.style] || {}).blurb || '';
  const record = lg && lg.fights ? `${lg.wins}-${lg.losses}` : b.pro && b.pro.total ? `${b.pro.wins}-${b.pro.losses}${b.pro.draws ? '-' + b.pro.draws : ''} pro` : '—';
  const fact = (k, v) => `<div><small>${k}</small><b title="${esc(String(v).replace(/<[^>]+>/g, ''))}">${v}</b></div>`;
  return `<div class="sheet" style="--tierColor:${b.tierColor}" data-id="${esc(b.id)}">
    <div class="top">
      <div class="pic">${portrait(b)}${flag(b)}</div>
      <div>
        <div class="name">${esc(b.name)}</div>
        <div class="subt">${esc(b.divisionLabel)} · ${esc(b.weight || '')}</div>
        <div class="badges">
          <span class="chip tierBadge">${esc(b.subtier)} ${esc(b.tierName)}</span>
          <span class="chip">${esc(b.rpgClass)}</span>
          ${b.estimated ? `<span class="chip" title="Not in the league yet: stats estimated from the game's ratings">Estimated</span>` : ''}
        </div>
        <div class="xp"><div class="lb"><span>Level <b>${b.level}</b></span><span class="mute">${b.xp}/100 XP</span></div><div class="tr"><i style="width:${b.xp}%"></i></div></div>
      </div>
    </div>
    <div class="facts">
      ${fact('Style', esc(b.style))}${fact('Record', record)}${fact('Rank', lg && lg.rank ? '#' + lg.rank : '—')}
      ${fact('Nation', esc(countryName(b.country)))}${fact('KOs', lg && lg.fights ? lg.kos : '—')}${fact('Faction', lg ? esc(lg.teamName || '—') : 'Free agent')}
    </div>
    ${blurb ? `<p class="blurb">${esc(blurb)}</p>` : ''}
    <div style="margin-top:12px">${statBars(b.stats, true)}</div>
    ${STAT_KEYS.some(k => b.stats[k] == null) ? `<p class="note">— = no league fights yet; counts as 50 in OVR.</p>` : ''}
    <div class="cta">
      ${inRoster ? `<button class="pill red" data-act="remove-id" data-id="${esc(b.id)}">Remove from corner</button>`
                 : `<button class="pill" data-act="add" data-id="${esc(b.id)}" ${full ? 'disabled title="Your corner is full"' : ''}>Add to corner</button>`}
    </div>
    ${b.credit && b.credit.text ? `<p class="note">Photo: ${b.credit.url ? `<a href="${esc(b.credit.url)}" target="_blank" rel="noopener">${esc(b.credit.text)}</a>` : esc(b.credit.text)}</p>` : ''}
  </div>`;
}

/** One assistant suggestion row. */
export const pickRow = (b, why, { inRoster = false } = {}) => `<div class="pick" style="--tierColor:${b.tierColor}">
  ${portrait(b)}<div><b>${esc(b.name)}</b><small>${esc(why)}</small></div>
  ${inRoster ? '<span class="mute small">in</span>' : `<button data-act="add" data-id="${esc(b.id)}" aria-label="Add ${esc(b.name)}" title="Add">+</button>`}
</div>`;
