// DropZone simulation engine. Seeded, deterministic, tunable via sim/config.js.
// Teams: { id, name, members: [{ handle, ovr|null, org?, role? }] }
import { SIM_CONFIG } from './config.js';
import { makeRng } from './rng.js';
import { matchPoints } from './scoring.js';

export function teamStrength(members, cfg = SIM_CONFIG) {
  const ovrs = members.map((m) => (typeof m.ovr === 'number' ? m.ovr : cfg.unratedOVR)).sort((a, b) => b - a);
  const w = cfg.teamWeights[ovrs.length] || ovrs.map(() => 1 / ovrs.length);
  let s = 0; ovrs.forEach((o, i) => { s += o * w[i]; });
  return Math.round((s + synergy(members, cfg)) * 10) / 10;
}

export function synergy(members, cfg = SIM_CONFIG) {
  if (members.length < 2) return 0;
  let b = 0;
  const orgs = members.map((m) => m.org).filter(Boolean);
  if (orgs.length === members.length && new Set(orgs).size === 1) b += cfg.synergy.sameOrgBonus;
  const roles = members.map((m) => m.role).filter(Boolean);
  if (roles.length >= 2 && new Set(roles).size === roles.length) b += cfg.synergy.roleMixBonus;
  return Math.min(b, cfg.synergy.max);
}

// One match: Plackett-Luce order via Gumbel-max trick (perf = strength/T + Gumbel).
export function simulateMatch(teams, rng, cfg = SIM_CONFIG) {
  const n = teams.length;
  const order = teams.map((t) => ({ t, perf: t.strength / cfg.temperature + rng.gumbel() })).sort((a, b) => b.perf - a.perf);
  const e = cfg.elims;
  return order.map((o, i) => {
    const place = i + 1, survived = (n - place) / Math.max(1, n - 1);
    const mean = Math.max(0.05, (e.base + e.survivalScale * survived) * Math.exp((o.t.strength - e.strengthPivot) / e.strengthScale));
    return { teamId: o.t.id, place, elims: rng.poisson(mean) };
  });
}

// Tournament: `games` matches, points = placement + elims. Returns standings and match history.
export function simulateTournament({ teams, games = 6, scoring = 'pro', seed = 1 }, cfg = SIM_CONFIG) {
  const rng = makeRng(seed);
  const ts = teams.map((t) => ({ ...t, strength: typeof t.strength === 'number' ? t.strength : teamStrength(t.members, cfg) }));
  const tot = new Map(ts.map((t) => [t.id, { team: t, points: 0, elims: 0, wins: 0, bestPlace: 999, places: [] }]));
  const matches = [];
  for (let g = 1; g <= games; g++) {
    const res = simulateMatch(ts, rng, cfg);
    for (const r of res) {
      const row = tot.get(r.teamId); const pts = matchPoints(r.place, r.elims, scoring);
      row.points += pts; row.elims += r.elims; row.places.push(r.place);
      if (r.place === 1) row.wins++; row.bestPlace = Math.min(row.bestPlace, r.place);
      r.points = pts;
    }
    matches.push({ game: g, results: res });
  }
  const standings = [...tot.values()].sort((a, b) => b.points - a.points || b.wins - a.wins || a.bestPlace - b.bestPlace || b.elims - a.elims)
    .map((r, i) => ({ rank: i + 1, teamId: r.team.id, name: r.team.name, members: r.team.members, strength: r.team.strength,
      points: r.points, elims: r.elims, wins: r.wins, avgPlace: +(r.places.reduce((a, b) => a + b, 0) / r.places.length).toFixed(1) }));
  return { seed, games, scoring, source: 'simulated', standings, matches };
}

// A generic opponent field (NOT players): anonymous "Field team" entries with OVRs drawn from cfg.normalField.
// Used when no real players are loaded, and for calibration. Labelled as generic in the UI.
export function genericField(count, seed, size = 3, cfg = SIM_CONFIG) {
  const rng = makeRng('field-' + seed); const f = cfg.normalField;
  return Array.from({ length: count }, (_, i) => {
    const members = Array.from({ length: size }, () => ({ handle: 'Field player', ovr: Math.round(Math.min(f.maxOVR, Math.max(f.minOVR, rng.normal(f.meanOVR, f.sdOVR)))) }));
    return { id: 'field-' + (i + 1), name: `Field team ${i + 1}`, generic: true, members };
  });
}

// Quick estimate used by Draft Mode and the calibration test.
export function winRate({ team, fieldTeams = SIM_CONFIG.normalField.teams - 1, runs = 1000, games = 6, scoring = 'pro', seed = 7 }, cfg = SIM_CONFIG) {
  let wins = 0, top5 = 0, sumRank = 0;
  const size = team.members.length;
  for (let i = 0; i < runs; i++) {
    const field = genericField(fieldTeams, `${seed}-${i}`, size, cfg);
    const r = simulateTournament({ teams: [{ ...team, id: 'me' }, ...field], games, scoring, seed: `${seed}-t-${i}` }, cfg);
    const me = r.standings.find((s) => s.teamId === 'me');
    if (me.rank === 1) wins++; if (me.rank <= 5) top5++; sumRank += me.rank;
  }
  return { runs, winRate: wins / runs, top5Rate: top5 / runs, avgRank: +(sumRank / runs).toFixed(2), strength: teamStrength(team.members, cfg) };
}
