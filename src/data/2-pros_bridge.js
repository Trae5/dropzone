// Bridge (Build Q): when the older data/players_real.json file is not present, the shared "world" screens
// (Competitive, Players, Leaderboards, Tournaments) read the researched Pro Player Database (data/players.json)
// and the real tournament archive (data/tournaments.json) instead, so they are no longer empty.
// Same honesty rule as schema.js: a fact is only shown with a working source link; nothing is invented.
// Regions are only the sourced primary region (most pros have none on record, so they show under "All").
import { CONFIG } from './config.js';
import { hostOf } from './schema.js';

const isUrl = (x) => typeof x === 'string' && /^https?:\/\//.test(x);

function srcFor(p, code) {
  const s = (p.sources || []).find((x) => x && x.code === code && x.verified && isUrl(x.url));
  return s ? s.url : null;
}
const fact = (value, source, asOf) => (value === null || value === undefined || value === '' || !isUrl(source) ? null : { value, source, sourceName: hostOf(source), asOf: asOf || null });

export function linkEventDates(history) {
  const byId = new Map(((history && history.tournaments) || []).map((t) => [t.id, t]));
  const key = (name, year) => [...new Set(String(name || '').toLowerCase().replace(/\(.*?\)/g, ' ').split(/[^a-z0-9]+/).filter(Boolean).concat(year ? [String(year)] : []))].sort().join(' ');
  const byKey = new Map();
  for (const t of byId.values()) if (t.startDate) byKey.set(key(t.name, String(t.startDate).slice(0, 4)), t);
  // Resolve a player result to its archive tournament: by sourced id, else by identical name + year words.
  return (r) => (r.tournamentId && byId.get(r.tournamentId)) || byKey.get(key(String(r.event || '').replace(/\(.*?\)/g, ''), r.year)) || null;
}

export function bridgeDataset(pros, history) {
  const find = linkEventDates(history);
  const players = [];
  for (const p of (pros && pros.players) || []) {
    if (!p || !p.id || !p.alias) continue;
    const ee = srcFor(p, 'EE-top') || ((p.sources || []).find((s) => s && s.verified && /esportsearnings/.test(String(s.url))) || {}).url || null;
    const lastOrg = (p.orgs || []).filter((o) => o && o.name && !o.tagOnly).slice(-1)[0];
    const placements = [];
    for (const r of p.results || []) {
      const src = srcFor(p, r.code);
      const place = typeof r.low === 'number' ? r.low : Number(r.placement);
      if (!src || !Number.isFinite(place) || place <= 0) continue;
      const t = find(r);
      placements.push({ event: r.event, placement: place, date: t && t.startDate ? t.startDate : null, mode: r.mode || null, source: src, sourceName: hostOf(src), asOf: null });
    }
    placements.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    const overall = p.ratings && p.ratings.overall && typeof p.ratings.overall.value === 'number' ? p.ratings.overall.value : null;
    players.push({
      id: p.id, handle: p.alias,
      region: CONFIG.REGIONS.includes(String(p.primaryRegion || '').toUpperCase()) ? String(p.primaryRegion).toUpperCase() : null,
      avatarUrl: null,
      team: lastOrg ? fact(lastOrg.name, srcFor(p, lastOrg.eventCode)) : null,
      country: fact(p.country, ee),
      earnings: typeof p.earnings === 'number' ? fact(p.earnings, ee, p.eeAsOf) : null,
      pr: null,
      placements, history: [],
      skills: { role: null, playstyle: null, input: null, strengths: [], weaknesses: [], stats: { eventFinishes: [] } },
      source: ee, sourceName: ee ? hostOf(ee) : null, asOf: p.eeAsOf || null, isDevFixture: false,
      proDb: true, dbOverall: overall,
    });
  }
  const tournaments = [];
  for (const t of (history && history.tournaments) || []) {
    const src = ((t.sources || []).find((s) => s && isUrl(s.url)) || {}).url;
    if (!t.name || !t.startDate || !src) continue;
    tournaments.push({
      id: t.id, name: t.name, date: t.startDate, region: Array.isArray(t.regions) && t.regions.length === 1 ? t.regions[0] : null,
      mode: t.mode || null, kind: 'Official', source: src, sourceName: hostOf(src), asOf: null, resultSource: 'historical',
      results: (t.results || []).filter((r) => r && typeof r.placement === 'number').map((r) => ({
        rank: r.placement, team: r.team || (Array.isArray(r.players) ? r.players.join(' / ') : null), points: typeof r.points === 'number' ? r.points : undefined,
        prize: typeof r.earnings === 'number' ? r.earnings : undefined, region: r.region || null, stage: r.stage || null,
      })),
    });
  }
  return { players, tournaments, events: [], errors: [], warnings: [], generatedAt: (pros && pros.asOf) || null };
}
