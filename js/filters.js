// Library search/filter/sort. Works on enriched boxers.
export const fold = s => String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();

export const SORTS = {
  ovr: { label: 'Overall', fn: (a, b) => (b.ovr || 0) - (a.ovr || 0) },
  level: { label: 'Level', fn: (a, b) => b.level - a.level || (b.ovr || 0) - (a.ovr || 0) },
  rank: { label: 'League rank', fn: (a, b) => (a.league?.rank ?? 999) - (b.league?.rank ?? 999) },
  name: { label: 'Name', fn: (a, b) => a.surname.localeCompare(b.surname) },
  weight: { label: 'Weight', fn: (a, b) => b.divisionOrder - a.divisionOrder || (b.ovr || 0) - (a.ovr || 0) },
  pow: { label: 'Power', fn: (a, b) => (b.stats.pow || 0) - (a.stats.pow || 0) },
  dfn: { label: 'Defence', fn: (a, b) => (b.stats.dfn || 0) - (a.stats.dfn || 0) },
  tec: { label: 'Technique', fn: (a, b) => (b.stats.tec || 0) - (a.stats.tec || 0) },
};

/** f = { q, division, style, tier, team, sort } ; any empty field means "all". */
export function applyFilters(list, f = {}) {
  const terms = fold(f.q).split(/\s+/).filter(Boolean);
  const out = list.filter(b => {
    if (f.division && b.division !== f.division) return false;
    if (f.style && b.style !== f.style) return false;
    if (f.tier && b.tier !== f.tier) return false;
    if (f.team && (b.league?.team || '') !== f.team) return false;
    if (terms.length) {
      const hay = fold([b.name, b.divisionLabel, b.division, b.style, b.rpgClass, b.country, b.league?.teamName, b.tierName, 'tier ' + b.tier].join(' '));
      if (!terms.every(t => hay.includes(t))) return false;
    }
    return true;
  });
  return out.sort((SORTS[f.sort] || SORTS.ovr).fn);
}
