// Era rules: which regions, formats and scoring apply in a starting year. Pure, absent-data safe.
// Sourced era data comes from data/eras.json (researchers). When it isn't on disk yet we use only
// the few rules we were given, and say so (era.source = 'builtin').
import { REGIONS } from './config.js';
import { SCORING } from '../sim/config.js';

export const YEAR_RANGE = [2018, 2026];
// The only built-in fact: Ricky confirmed real 2026 events ran NA Central and NA West, no NA East.
const BUILTIN = [{ id: 'builtin-2026', fromYear: 2026, toYear: 2026, excludeRegions: ['NAE'], note: 'Real 2026 events had NA Central and NA West, no NA East.' }];

// Accept a few plausible shapes from eras.json and normalise them. Unknown fields are ignored.
export function normalizeEras(raw) {
  const list = Array.isArray(raw) ? raw : raw && Array.isArray(raw.eras) ? raw.eras : [];
  return list.map((e, i) => {
    const from = num(e.fromYear ?? e.startYear ?? e.year ?? (e.start && String(e.start).slice(0, 4)));
    const to = num(e.toYear ?? e.endYear ?? e.year ?? (e.end && String(e.end).slice(0, 4))) || from;
    if (!from) return null;
    const regions = Array.isArray(e.regions) ? e.regions.map(regionCode).filter(Boolean) : null;
    const sc = e.scoring && Array.isArray(e.scoring.placement) ? {
      label: String(e.scoring.label || e.name || 'Era scoring'), elimPoints: num(e.scoring.elimPoints) || 0,
      placement: e.scoring.placement.filter((r) => Array.isArray(r) && r.length === 3).map((r) => r.map(Number)),
      sourceUrl: e.scoring.sourceUrl || e.sourceUrl || null,
    } : null;
    return { id: String(e.id || `era-${i}`), name: String(e.name || `Era ${from}`), fromYear: from, toYear: to, regions, scoring: sc && sc.placement.length ? sc : null, sourceUrl: e.sourceUrl || null };
  }).filter(Boolean);
}
const num = (v) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : null);
const regionCode = (r) => { const s = String(r).toUpperCase().replace(/[^A-Z]/g, ''); const map = { NAEAST: 'NAE', NACENTRAL: 'NAC', NAWEST: 'NAW', EUROPE: 'EU', BRAZIL: 'BR', MIDDLEEAST: 'ME', OCEANIA: 'OCE' }; return REGIONS[s] ? s : map[s] || null; };

export function eraFor(year, erasData) {
  const y = Number(year) || YEAR_RANGE[1];
  const eras = normalizeEras(erasData);
  const sourced = eras.find((e) => y >= e.fromYear && y <= e.toYear);
  if (sourced) {
    return { id: sourced.id, name: sourced.name, year: y, source: 'sourced', sourceUrl: sourced.sourceUrl,
      regions: sourced.regions && sourced.regions.length ? sourced.regions : regionsBuiltin(y),
      scoringKey: sourced.scoring ? `era:${sourced.id}` : 'pro', scoring: sourced.scoring };
  }
  return { id: `builtin-${y}`, name: `${y} (era data not loaded)`, year: y, source: 'builtin', regions: regionsBuiltin(y), scoringKey: 'pro', scoring: null };
}
function regionsBuiltin(y) {
  const ex = new Set(BUILTIN.filter((b) => y >= b.fromYear && y <= b.toYear).flatMap((b) => b.excludeRegions));
  return Object.keys(REGIONS).filter((r) => !ex.has(r));
}
export function regionAllowed(region, year, erasData) { return eraFor(year, erasData).regions.includes(region); }

// Scoring table lookup used by the match engine: an era table (from eras.json) or a DropZone preset.
export function scoringTable(key, era) {
  if (key && key.startsWith('era:') && era && era.scoring) return era.scoring;
  return SCORING[key] || SCORING.pro;
}
export function placementPts(table, place) { for (const [a, b, p] of table.placement) if (place >= a && place <= b) return p; return 0; }
export function matchPts(table, place, elims) { return placementPts(table, place) + elims * (table.elimPoints || 0); }
