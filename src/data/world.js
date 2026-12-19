// Shared data module (P1). One read of the real data for every screen: players, teams, events, tournaments, eras.
// It never invents anything: teams come only from real players' sourced team field, rankings only from sourced
// numbers, and every list is honestly empty until data/players_real.json (and data/eras.json) exist.

const EMPTY = { players: [], teams: [], events: [], tournaments: [], eras: null };

// status: 'ok' | 'dev' | 'missing' | 'error'
export async function loadWorld(api) {
  let ds;
  try {
    if (typeof api.dataset === 'function') ds = await api.dataset();
    else {
      const [pl, tr] = await Promise.all([api.getPlayers({}), api.getTournaments()]);
      ds = { status: pl.status || 'ok', message: pl.message, players: pl.players || [], tournaments: tr.official || [], events: tr.events || [], generatedAt: pl.generatedAt || null };
    }
  } catch (e) {
    return { ...EMPTY, status: 'error', message: (e && e.message) || 'Could not read player data', generatedAt: null };
  }
  let eras = null;
  try { eras = typeof api.getEras === 'function' ? await api.getEras() : null; } catch { eras = null; }
  const players = Array.isArray(ds.players) ? ds.players : [];
  return {
    status: ds.status || (players.length ? 'ok' : 'missing'),
    message: ds.message || '',
    generatedAt: ds.generatedAt || null,
    devFixtureOn: !!ds.devFixtureOn,
    players,
    teams: teamsFrom(players),
    events: sortByDate(Array.isArray(ds.events) ? ds.events : [], 1),
    tournaments: sortByDate(Array.isArray(ds.tournaments) ? ds.tournaments : [], -1),
    eras: eras && typeof eras === 'object' ? eras : null,
  };
}

const factVal = (f) => (f && typeof f === 'object' ? f.value : f);
function sortByDate(list, dir) { return [...list].sort((a, b) => dir * String(a.date || '').localeCompare(String(b.date || ''))); }

// Teams = orgs named in real players' sourced team field. No team exists without at least one real player.
export function teamsFrom(players) {
  const map = new Map();
  for (const p of players) {
    const name = factVal(p.team);
    if (!name || typeof name !== 'string') continue;
    if (!map.has(name)) map.set(name, { name, players: [], regions: new Set(), earnings: 0, earningsKnown: 0, prTotal: 0, prKnown: 0 });
    const t = map.get(name);
    t.players.push(p);
    if (p.region) t.regions.add(p.region);
    const e = factVal(p.earnings); if (typeof e === 'number') { t.earnings += e; t.earningsKnown++; }
    const pr = factVal(p.pr); if (typeof pr === 'number') { t.prTotal += pr; t.prKnown++; }
  }
  return [...map.values()].map((t) => ({ ...t, regions: [...t.regions] })).sort((a, b) => b.prTotal - a.prTotal || a.name.localeCompare(b.name));
}

// Rank real players by a sourced metric ('pr' | 'earnings') or by sim OVR ('ovr', labelled as a DropZone sim number).
export function rankPlayers(players, metric = 'pr', { region = 'ALL', limit = 100 } = {}) {
  const val = (p) => (metric === 'ovr' ? (p.sim && p.sim.ovr) : factVal(p[metric]));
  const pool = players.filter((p) => region === 'ALL' || p.region === region);
  const ranked = pool.filter((p) => typeof val(p) === 'number').sort((a, b) => val(b) - val(a) || String(a.handle).localeCompare(String(b.handle)));
  return { rows: ranked.slice(0, limit).map((p, i) => ({ rank: i + 1, player: p, value: val(p) })), missing: pool.length - ranked.length };
}

const evKey = (pl) => `${String(pl.event || '').toLowerCase()}|${pl.date || ''}`;
// Head-to-head between two real players: only events where both have a recorded placement.
export function headToHead(a, b, tournaments = []) {
  const rows = [];
  if (!a || !b || a.id === b.id) return { rows, aWins: 0, bWins: 0, ties: 0 };
  const bMap = new Map((b.placements || []).map((pl) => [evKey(pl), pl]));
  for (const pa of a.placements || []) {
    const pb = bMap.get(evKey(pa));
    if (pb && typeof pa.placement === 'number' && typeof pb.placement === 'number') rows.push({ event: pa.event, date: pa.date || null, a: pa.placement, b: pb.placement });
  }
  const seen = new Set(rows.map((r) => evKey(r)));
  for (const t of tournaments) {
    const ra = (t.results || []).find((r) => Array.isArray(r.playerIds) && r.playerIds.includes(a.id));
    const rb = (t.results || []).find((r) => Array.isArray(r.playerIds) && r.playerIds.includes(b.id));
    if (ra && rb && !seen.has(evKey({ event: t.name, date: t.date }))) rows.push({ event: t.name, date: t.date, a: ra.rank, b: rb.rank });
  }
  rows.sort((x, y) => String(y.date || '').localeCompare(String(x.date || '')));
  let aWins = 0, bWins = 0, ties = 0;
  for (const r of rows) { if (r.a < r.b) aWins++; else if (r.b < r.a) bWins++; else ties++; }
  return { rows, aWins, bWins, ties };
}

// Results feed: official tournaments' recorded winners, newest first.
export function resultsFrom(tournaments) {
  return tournaments.filter((t) => (t.results || []).length).map((t) => ({ id: t.id, name: t.name, date: t.date, region: t.region, mode: t.mode, winner: [...t.results].sort((x, y) => x.rank - y.rank)[0], entries: t.results.length, source: t.source, sourceName: t.sourceName }));
}

// Calendar: real scheduled events plus official tournaments, split around today (ISO date string).
export function calendarFrom(world, today = new Date().toISOString().slice(0, 10)) {
  const items = [
    ...world.events.map((e) => ({ kind: 'event', name: e.name, date: e.date || null, region: e.region || null, source: e.source, sourceName: e.sourceName })),
    ...world.tournaments.map((t) => ({ kind: 'tournament', id: t.id, name: t.name, date: t.date, region: t.region, source: t.source, sourceName: t.sourceName })),
  ].filter((x) => x.date);
  return {
    upcoming: items.filter((x) => x.date >= today).sort((a, b) => a.date.localeCompare(b.date)),
    past: items.filter((x) => x.date < today).sort((a, b) => b.date.localeCompare(a.date)),
  };
}
