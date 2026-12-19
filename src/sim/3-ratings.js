// DropZone sim ratings: derived ONLY from sourced stats. They are game numbers for the simulator,
// not real-world stats, and the UI always labels them "DropZone sim rating".
// Any rating whose inputs are missing is null and shows as "No data".
import { RATING_CONFIG } from './config.js';

const clamp = (x, lo = 1, hi = 99) => Math.max(lo, Math.min(hi, Math.round(x)));
const val = (s, k) => (s && s[k] && typeof s[k].value === 'number' ? s[k].value : null);

export const RATING_DEFS = [
  { key: 'aim', label: 'Aim', how: 'From sourced eliminations per game: 40 + 14.5 x elims/game (4 elims/game = 98).',
    calc: (s) => { const e = val(s, 'elimsPerGame'); return e === null ? null : clamp(40 + 14.5 * e); } },
  { key: 'iq', label: 'Game IQ', how: 'From sourced average placement: 105 - 2.2 x avg placement (avg 5th = 94, avg 20th = 61).',
    calc: (s) => { const a = val(s, 'avgPlacement'); return a === null ? null : clamp(105 - 2.2 * a); } },
  { key: 'endgame', label: 'Endgame', how: 'From sourced wins / games: 45 + 400 x win rate (10% win rate = 85).',
    calc: (s) => { const w = val(s, 'wins'), g = val(s, 'games'); return w === null || !g ? null : clamp(45 + 400 * (w / g)); } },
  { key: 'consistency', label: 'Consistency', how: 'From sourced top-10 rate: 30 + 75 x top-10 rate (60% = 75).',
    calc: (s) => { const t = val(s, 'top10Rate'); return t === null ? null : clamp(30 + 75 * t); } },
  { key: 'building', label: 'Building (proxy)', how: 'No public stat measures building, so this is a proxy: the average of Aim and Consistency. Needs both.',
    calc: (s, r) => (r.aim === null || r.consistency === null ? null : clamp((r.aim + r.consistency) / 2)) },
  { key: 'pedigree', label: 'Big-event pedigree', how: 'From sourced event finishes: 40, +20 per win, +12 per top 3, +6 per top 10, +2 per top 25.',
    calc: (s, r, p) => {
      const fin = [...(p.placements || []), ...((s && s.eventFinishes) || [])];
      if (!fin.length) return null;
      const seen = new Set(); let pts = 40;
      for (const f of fin) {
        const k = `${f.event}|${f.date}`; if (seen.has(k)) continue; seen.add(k);
        const pl = Number(f.placement); if (!pl) continue;
        pts += pl === 1 ? 20 : pl <= 3 ? 12 : pl <= 10 ? 6 : pl <= 25 ? 2 : 0;
      }
      return clamp(pts);
    } },
];

// Returns { ratings: {aim, iq, ...}, ovr, coverage, basis } for a normalized player.
export function simRatings(player) {
  const s = (player && player.skills && player.skills.stats) || {};
  const r = {};
  for (const d of RATING_DEFS) r[d.key] = d.calc(s, r, player || {});
  const w = RATING_CONFIG.ovrWeights;
  let sum = 0, wsum = 0, n = 0;
  for (const k of Object.keys(w)) if (r[k] !== null && r[k] !== undefined) { sum += r[k] * w[k]; wsum += w[k]; n++; }
  const ovr = n >= RATING_CONFIG.minRatingsForOvr ? clamp(sum / wsum) : null;
  return { ratings: r, ovr, coverage: Math.round((wsum / Object.values(w).reduce((a, b) => a + b, 0)) * 100), rated: n };
}

export const OVR_HOW = 'OVR = weighted average of the sim ratings that have data (Aim 20%, Game IQ 20%, Consistency 20%, Endgame 15%, Pedigree 15%, Building 10%). Needs at least 3 ratings, otherwise "No data".';
