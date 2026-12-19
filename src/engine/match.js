// Career match engine. Pure and deterministic: (input, seed, decision log) -> the same match, always.
// Finishing order keeps the calibrated Plackett-Luce model from sim/engine.js (perf = strength/T + Gumbel),
// so a 99/92/92 trio still wins ~60-75% of events. The phases (landing, loot, early fights, rotations,
// storm, surge, endgame) shape the player's team through decisions and attributes, decide when each
// team goes out, and write the timeline, kill feed, health/shield and teams-left counts.
import { SIM_CONFIG } from '../sim/config.js';
import { makeRng, hashSeed } from '../sim/rng.js';
import { teamStrength } from '../sim/engine.js';
import { matchPts } from './eras.js';

export const STAGES = [
  { id: 'landing', label: 'Landing & early fights', from: 0, to: 6, decision: 'landing' },
  { id: 'mid', label: 'Rotations & storm', from: 6, to: 14, decision: 'rotation' },
  { id: 'late', label: 'Surge & late game', from: 14, to: 19, decision: 'surge' },
  { id: 'endgame', label: 'Endgame', from: 19, to: 24, decision: 'endgame' },
];
export const DECISIONS = {
  landing: { prompt: 'Where do you land?', options: {
    hot: { label: 'Contested POI', hint: 'Best loot, early fight. Aim and mobility decide it.' },
    split: { label: 'Shared POI, split side', hint: 'Decent loot, some risk.' },
    quiet: { label: 'Quiet edge spot', hint: 'Safe, weaker loot.' } } },
  rotation: { prompt: 'How do you rotate?', options: {
    early: { label: 'Rotate early', hint: 'Claim zone first. Game sense matters.' },
    tarp: { label: 'Tarp with the pack', hint: 'Steady, middle of the road.' },
    edge: { label: 'Play the storm edge', hint: 'Third-party chances, storm risk. Clutch matters.' } } },
  surge: { prompt: 'Surge is live. What now?', options: {
    fight: { label: 'Tag teams for surge', hint: 'More elims, more exposure.' },
    safe: { label: 'Stay hidden', hint: 'Fewer elims, you may get surged.' } } },
  endgame: { prompt: 'Final circles. Your plan?', options: {
    height: { label: 'Hold height', hint: 'Aim and clutch.' },
    low: { label: 'Play low ground', hint: 'Survival and consistency.' },
    fight: { label: 'Force fights', hint: 'Mobility; big elims or an early exit.' } } },
};
// The option a quick sim picks for each playstyle.
const AUTO = {
  aggressive: { landing: 'hot', rotation: 'edge', surge: 'fight', endgame: 'fight' },
  balanced: { landing: 'split', rotation: 'tarp', surge: 'fight', endgame: 'height' },
  passive: { landing: 'quiet', rotation: 'early', surge: 'safe', endgame: 'low' },
  support: { landing: 'split', rotation: 'early', surge: 'safe', endgame: 'low' },
};
export function autoDecision(kind, playstyle) { return (AUTO[playstyle] || AUTO.balanced)[kind]; }

// Decisions nudge perf; small enough that a quick-simmed elite trio stays near the calibrated win rate.
export const DECISION_WEIGHT = 0.35;
const sig = (x) => 1 / (1 + Math.exp(-x));
const STORM = [3, 5, 7, 9, 11, 13, 15, 17, 18.5, 20, 21.5, 23];

// Effective OVR for a career player on match day: form, readiness and fatigue move it a little.
export function effectiveOVR(p) {
  // Endurance softens the fatigue hit (END 50 = neutral); morale is a small +/-1 swing (50 = neutral).
  const end = (p.attributes && Number(p.attributes.end)) || 50; const morale = p.morale == null ? 50 : p.morale;
  const base = p.currentSkill + (p.form || 0) * 0.4 + (p.readiness || 0) * 0.25 - (p.fatigue || 0) * 0.05 * (1.25 - end / 200)
    - (p.energy < 30 ? 2 : 0) + (morale - 50) * 0.02;
  return Math.round(Math.max(1, Math.min(99, base + ((p.gear && p.gear.ovrBonus) || 0))) * 10) / 10;
}

// Effect of one decision for the player's team: perf delta, elim weight bonus, hp hit. u = pre-drawn uniforms.
function effect(kind, opt, a, u) {
  const z = (x) => (x - 76) / 15; // pivot = the calibrated field average
  if (kind === 'landing') {
    if (opt === 'hot') { const contest = u[0] < 0.6; const win = u[1] < sig(z(a.aim * 0.6 + a.mob * 0.4) * 1.4);
      return contest ? (win ? { d: 0.45, elim: 2, hp: 45, text: 'won the fight for the POI and looted up' } : { d: -1.1, elim: 0, hp: 85, text: 'lost the early fight for the POI' }) : { d: 0.3, elim: 0, hp: 10, text: 'got the POI uncontested with full loot' }; }
    if (opt === 'split') { const contest = u[0] < 0.3; const win = u[1] < sig(z(a.aim) * 1.2);
      return contest ? (win ? { d: 0.15, elim: 1, hp: 35, text: 'cleaned up the other team at the split POI' } : { d: -0.6, elim: 0, hp: 70, text: 'got caught off guard at the split POI' }) : { d: 0.05, elim: 0, hp: 5, text: 'looted the split side in peace' }; }
    return { d: -0.15, elim: 0, hp: 0, text: 'landed quiet with weaker loot' };
  }
  if (kind === 'rotation') {
    if (opt === 'early') { const good = u[0] < sig(z(a.sur * 0.7 + a.exp * 0.3) * 1.5 + 0.4); return good ? { d: 0.3, elim: 0, hp: 5, text: 'claimed a strong spot in zone early' } : { d: -0.25, elim: 0, hp: 40, text: 'rotated early into a team already holding zone' }; }
    if (opt === 'edge') { const good = u[0] < sig(z(a.clu) * 1.4); return good ? { d: 0.25, elim: 1.5, hp: 30, text: 'third-partied a fight on the storm edge' } : { d: -0.5, elim: 0, hp: 60, text: 'got pinched on the storm edge and took storm damage' }; }
    return { d: u[0] < sig(z(a.con)) ? 0.08 : -0.08, elim: 0.5, hp: 20, text: 'tarped through with the pack' };
  }
  if (kind === 'surge') {
    if (opt === 'fight') { const good = u[0] < sig(z(a.aim * 0.5 + a.exp * 0.5) * 1.3); return good ? { d: 0.1, elim: 2, hp: 40, text: 'tagged enough teams to stay above surge' } : { d: -0.4, elim: 0.5, hp: 65, text: 'overextended for surge damage' }; }
    const surged = u[0] < 0.35; return surged ? { d: -0.35, elim: 0, hp: 50, text: 'fell below surge and got surged' } : { d: 0.1, elim: 0, hp: 5, text: 'stayed hidden and kept materials' };
  }
  if (opt === 'height') { const good = u[0] < sig(z(a.aim * 0.5 + a.clu * 0.5) * 1.3); return good ? { d: 0.35, elim: 1.5, hp: 30, text: 'held height into the final circles' } : { d: -0.4, elim: 0.5, hp: 70, text: 'lost height and got pushed off' }; }
  if (opt === 'low') { const good = u[0] < sig(z(a.sur * 0.5 + a.con * 0.5) * 1.3); return good ? { d: 0.3, elim: 0.5, hp: 20, text: 'stayed alive on low ground with smart layers' } : { d: -0.35, elim: 0, hp: 60, text: 'got sandwiched on low ground' }; }
  const good = u[0] < sig(z(a.mob * 0.5 + a.aim * 0.5) * 1.2); return good ? { d: 0.2, elim: 3, hp: 50, text: 'forced fights and racked up elims' } : { d: -0.6, elim: 1, hp: 90, text: 'forced a fight too early' };
}

// Run one match. input: { teams, seed, scoring (table), size, player?: { teamId, handle, attributes, playstyle },
// decisions?: [{kind, option}], mode: 'quick'|'interactive', names? }. Interactive mode stops at the first decision
// not yet in the log and returns { pending }. Feeding the same log back replays the match exactly.
export function runMatch(input, cfg = SIM_CONFIG) {
  const { teams, seed, scoring, player = null, mode = 'quick' } = input;
  const log = (input.decisions || []).slice();
  const rng = makeRng(hashSeed(seed));
  const n = teams.length;
  // 1) all randomness is drawn up front in a fixed order, so decisions never shift the stream.
  const base = teams.map((t) => {
    const strength = typeof t.strength === 'number' ? t.strength : teamStrength(t.members, cfg);
    return { t, strength, perf: strength / cfg.temperature + rng.gumbel() };
  });
  const U = STAGES.map(() => [rng.next(), rng.next(), rng.next()]);
  const killerU = Array.from({ length: n }, () => [rng.next(), rng.next(), rng.next()]);
  const pTeam = player ? base.find((b) => b.t.id === player.teamId) : null;
  const ai = base.filter((b) => b !== pTeam).sort((x, y) => y.perf - x.perf);
  const bounds = [Math.ceil(n * 0.72), Math.ceil(n * 0.4), Math.max(3, Math.ceil(n * 0.15)), 1]; // place > bound[i] => out in stage i
  const placeFor = (perf) => 1 + ai.filter((b) => b.perf > perf).length;
  // 2) the player's team walks the stages; a stage it doesn't survive ends its decisions.
  const steps = []; let delta = 0, elimBonus = 0, outStage = -1, playerPlace = null, maxPlace = n;
  if (pTeam) {
    for (let i = 0; i < STAGES.length; i++) {
      const kind = STAGES[i].decision;
      let opt;
      if (log[i]) opt = log[i].option;
      else if (mode === 'interactive') return { pending: { index: i, stage: STAGES[i], kind, ...DECISIONS[kind] }, decisions: log, seed };
      else opt = autoDecision(kind, player.playstyle);
      if (!DECISIONS[kind].options[opt]) throw new Error(`Bad decision ${kind}:${opt}`);
      if (!log[i]) log[i] = { kind, option: opt };
      const fx = effect(kind, opt, player.attributes, U[i]);
      delta += fx.d * DECISION_WEIGHT; elimBonus += fx.elim;
      steps.push({ stage: i, kind, option: opt, label: DECISIONS[kind].options[opt].label, text: fx.text, hp: fx.hp });
      const place = Math.min(maxPlace, placeFor(pTeam.perf + delta));
      if (i < STAGES.length - 1 && place > bounds[i]) { outStage = i; playerPlace = place; break; }
      maxPlace = Math.min(maxPlace, bounds[i]);
      if (i === STAGES.length - 1) playerPlace = place;
    }
  }
  // 3) final order: AI teams by perf with the player's team inserted at its place.
  const order = ai.map((b) => b.t);
  if (pTeam) order.splice(playerPlace - 1, 0, pTeam.t);
  const stageOf = (place) => (place > bounds[0] ? 0 : place > bounds[1] ? 1 : place > bounds[2] ? 2 : 3);
  const strengthOf = new Map(base.map((b) => [b.t.id, b.strength]));
  const res = new Map(order.map((t, i) => [t.id, { teamId: t.id, name: t.name, place: i + 1, elims: 0, perf: 0 }]));
  // 4) kill feed: each team (last place first) goes out to the storm or to a team still alive.
  const timeline = []; const size = order[0] ? order[0].members.length : 1;
  STORM.forEach((m, i) => timeline.push({ min: m, kind: 'storm', text: i === STORM.length - 1 ? 'Final circle closes' : `Storm circle ${i + 1} closes` }));
  timeline.push({ min: 14, kind: 'surge', text: 'Surge is live: teams below the elim threshold take storm damage' });
  for (let p = n; p >= 2; p--) {
    const dead = order[p - 1]; const st = stageOf(p); const u = killerU[p - 1];
    const min = STAGES[st].from + (STAGES[st].to - STAGES[st].from) * ((n - p) % 7 + u[2] * 0.9) / 7.9;
    if (u[0] < (st === 1 ? 0.1 : st === 3 ? 0.04 : 0.03)) { timeline.push({ min, kind: 'elim', victim: dead.id, killer: null, text: `${dead.name} went down to the storm` }); continue; }
    const alive = order.slice(0, p - 1);
    // Killer odds follow the calibrated elim model of sim/engine.js: survival time x strength.
    const e = cfg.elims;
    const w = alive.map((t, j) => (e.base + e.survivalScale * (n - j - 1) / Math.max(1, n - 1)) * Math.exp(((strengthOf.get(t.id) || 60) - e.strengthPivot) / e.strengthScale) * (pTeam && t.id === pTeam.t.id ? 1 + elimBonus * 0.03 : 1));
    let r = u[1] * w.reduce((a, b) => a + b, 0), k = 0; while (k < alive.length - 1 && r > w[k]) { r -= w[k]; k++; }
    const killer = alive[k]; res.get(killer.id).elims += Math.max(1, Math.round(size * 0.8 + u[2] - 0.5));
    timeline.push({ min, kind: 'elim', victim: dead.id, killer: killer.id, text: `${killer.name} eliminated ${dead.name}` });
  }
  timeline.sort((a, b) => a.min - b.min || (a.kind === 'elim') - (b.kind === 'elim'));
  let left = n; for (const e of timeline) { if (e.kind === 'elim') left--; e.teamsLeft = left; e.min = Math.round(e.min * 10) / 10; }
  const placements = [...res.values()].map((r) => ({ ...r, points: matchPts(scoring, r.place, r.elims) }));
  const out = { seed, decisions: log, n, placements, timeline };
  if (pTeam) {
    const me = res.get(pTeam.t.id);
    // Individual share of the team's elims: aim + mobility + fights the player chose.
    const share = Math.min(0.8, Math.max(0.15, 1 / size + (player.attributes.aim + player.attributes.mob - 140) / 400 + elimBonus * 0.02));
    const myElims = size === 1 ? me.elims : Math.round(me.elims * share);
    let hp = 100, sh = 100; const health = [];
    steps.forEach((s, i) => { const hit = Math.round(s.hp * (0.6 + U[i][2] * 0.8)); sh = Math.max(0, sh - hit); hp = Math.max(1, hp - Math.max(0, hit - 100 + sh)); health.push({ stage: i, health: hp, shield: sh }); sh = Math.min(100, sh + 50); hp = Math.min(100, hp + 25); });
    steps.forEach((s) => timeline.push({ min: STAGES[s.stage].from + 0.5, kind: 'decision', text: `You chose "${s.label}" and ${s.text}`, teamsLeft: null }));
    timeline.sort((a, b) => a.min - b.min);
    out.player = { teamId: pTeam.t.id, place: me.place, teamElims: me.elims, elims: myElims, points: matchPts(scoring, me.place, me.elims), outStage, steps, health, won: me.place === 1 };
  }
  return out;
}

// Tournament session: `games` matches with per-game seeds derived from the event seed.
// gameDecisions[g] is the saved decision log of game g (empty for quick games). Standings are by points.
export function gameSeed(eventSeed, g) { return `${eventSeed}:g${g}`; }
export function runEvent({ teams, seed, games, scoring, player, gameDecisions = [], interactiveGame = -1 }) {
  const tot = new Map(teams.map((t) => [t.id, { teamId: t.id, name: t.name, points: 0, elims: 0, wins: 0, best: 999, places: [] }]));
  const matches = []; let myElims = 0;
  for (let g = 0; g < games; g++) {
    const m = runMatch({ teams, seed: gameSeed(seed, g), scoring, player, decisions: gameDecisions[g] || [], mode: g === interactiveGame ? 'interactive' : 'quick' });
    if (m.pending) return { pending: { game: g, ...m.pending }, matchesSoFar: matches };
    for (const r of m.placements) { const row = tot.get(r.teamId); row.points += r.points; row.elims += r.elims; row.places.push(r.place); if (r.place === 1) row.wins++; row.best = Math.min(row.best, r.place); }
    if (m.player) myElims += m.player.elims;
    matches.push({ game: g, seed: m.seed, decisions: m.decisions, player: m.player || null, winner: m.placements.find((p) => p.place === 1).teamId });
  }
  const standings = [...tot.values()].sort((a, b) => b.points - a.points || b.wins - a.wins || a.best - b.best || b.elims - a.elims)
    .map((r, i) => ({ rank: i + 1, teamId: r.teamId, name: r.name, points: r.points, elims: r.elims, wins: r.wins, avgPlace: +(r.places.reduce((a, b) => a + b, 0) / r.places.length).toFixed(1) }));
  const me = player ? standings.find((s) => s.teamId === player.teamId) : null;
  return { seed, games, standings, matches, player: me ? { ...me, personalElims: myElims, teams: teams.length } : null };
}
