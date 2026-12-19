// Draft Mode engine (P2). Pure and seeded: the same config + seed + your picks always gives the same draft,
// the same AI picks and the same simulated event. No DOM, no storage of its own: the page saves records through
// the one save repository (collection 'draft_runs') and simulates through sim/facade.js, which it passes in here.
// Real players only: the pool is whatever the shared data module loaded. Nothing here makes up a player.
import { makeRng, hashSeed } from '../sim/rng.js';
import { eraFor, normalizeEras } from './eras.js';
import { SCORING } from '../sim/config.js';

export const TEAM_SIZES = [
  { size: 1, key: 'solo', label: 'Solo' },
  { size: 2, key: 'duo', label: 'Duo' },
  { size: 3, key: 'trio', label: 'Trio' },
  { size: 4, key: 'squad', label: 'Squad' },
];
export const DRAFT_TYPES = [
  { value: 'snake', label: 'Snake', hint: 'Order reverses every round (1→N, then N→1).' },
  { value: 'linear', label: 'Pick order', hint: 'Same order every round (1→N each round).' },
];
export const TIMER_OPTIONS = [0, 30, 60, 90]; // seconds per pick, 0 = no timer
export const AI_STRATEGIES = {
  bpa: { label: 'Best available', hint: 'Always takes the highest OVR left.' },
  balanced: { label: 'Balanced', hint: 'Fills roles it doesn’t have yet, among the top OVRs left.' },
  synergy: { label: 'Org synergy', hint: 'Prefers teammates from its players’ real org, if close in OVR.' },
  wildcard: { label: 'Wildcard', hint: 'Picks among the top few, sometimes a surprise.' },
};
const STRAT_KEYS = Object.keys(AI_STRATEGIES);
export const MAX_AI = 15;
export const DEFAULT_GAMES = 6;

// DropZone's own GC-style table, from the figures Ricky gave (1st 65 … 25th 2, 4 per elimination). The places in
// between are DropZone's own spacing, not a sourced table; a sourced era table from data/eras.json always wins.
export const GC_STYLE = {
  label: 'DropZone GC-style (1st 65 … 25th 2, 4 per elim)',
  elimPoints: 4,
  placement: [[1, 1, 65], [2, 2, 56], [3, 3, 52], [4, 4, 48], [5, 5, 45], [6, 6, 42], [7, 7, 39], [8, 8, 36], [9, 9, 33], [10, 10, 30],
    [11, 11, 28], [12, 12, 26], [13, 13, 24], [14, 14, 22], [15, 15, 20], [16, 16, 18], [17, 17, 16], [18, 18, 14], [19, 19, 12], [20, 20, 10],
    [21, 21, 8], [22, 22, 6], [23, 23, 5], [24, 24, 4], [25, 25, 2]],
  source: 'dropzone',
};

const vOf = (f) => (f && typeof f === 'object' ? f.value : f);
export const ovrOf = (p) => (p && p.sim && typeof p.sim.ovr === 'number' ? p.sim.ovr : null);
export const roleOf = (p) => (p && p.skills && p.skills.role ? vOf(p.skills.role) : null) || null;
export const orgOf = (p) => (p ? vOf(p.team) : null) || null;
export const memberFrom = (p) => ({ id: p.id, handle: p.handle, ovr: ovrOf(p), org: orgOf(p), role: roleOf(p), isDevFixture: !!p.isDevFixture });

// ---------- Setup ----------
// Team sizes an era allows: eras.json may list them (formats / teamSizes); otherwise all four are offered.
export function eraTeamSizes(year, erasRaw) {
  const list = Array.isArray(erasRaw) ? erasRaw : erasRaw && Array.isArray(erasRaw.eras) ? erasRaw.eras : [];
  const era = eraFor(year, erasRaw);
  if (era.source === 'sourced') {
    const raw = list.find((e, i) => String(e.id || `era-${i}`) === era.id);
    const f = raw && (raw.teamSizes || raw.formats);
    if (Array.isArray(f)) {
      const sizes = f.map((x) => (typeof x === 'number' ? x : (TEAM_SIZES.find((t) => t.key === String(x).toLowerCase()) || {}).size)).filter(Boolean);
      const out = TEAM_SIZES.filter((t) => sizes.includes(t.size));
      if (out.length) return { sizes: out, source: 'sourced' };
    }
  }
  return { sizes: TEAM_SIZES.slice(), source: 'all' };
}
export function eraOptions(erasRaw) { return normalizeEras(erasRaw).map((e) => ({ value: e.fromYear, label: e.name, id: e.id })); }

// Scoring for a draft: the era's sourced table if it has one, else the chosen DropZone table.
export function draftScoring(config, erasRaw) {
  const era = config.eraYear ? eraFor(config.eraYear, erasRaw) : null;
  if (config.scoring === 'era' && era && era.scoring) return { ...era.scoring, source: 'sourced' };
  if (config.scoring === 'pro') return { ...SCORING.pro, source: 'dropzone' };
  return GC_STYLE;
}
export function scoringChoices(config, erasRaw) {
  const era = config.eraYear ? eraFor(config.eraYear, erasRaw) : null;
  const out = [];
  if (era && era.scoring) out.push({ value: 'era', label: `Era table: ${era.scoring.label}` });
  out.push({ value: 'gc', label: 'GC-style (1st 65, 4/elim)' }, { value: 'pro', label: `DropZone ${SCORING.pro.label || 'pro'}` });
  return out;
}

// Pool = real players allowed by the region filter and the era's regions.
export function draftPool(players, config, erasRaw) {
  const era = config.eraYear ? eraFor(config.eraYear, erasRaw) : null;
  return (players || []).filter((p) => p && p.id && p.handle
    && (config.region === 'ALL' || !config.region || p.region === config.region)
    && (!era || !p.region || era.regions.includes(p.region)));
}
export function maxAiFor(poolSize, size) { return Math.max(0, Math.min(MAX_AI, Math.floor(poolSize / Math.max(1, size)) - 1)); }

export function validateConfig(config, poolSize) {
  const errs = [];
  if (!TEAM_SIZES.some((t) => t.size === config.size)) errs.push('Pick a team size.');
  if (!DRAFT_TYPES.some((t) => t.value === config.type)) errs.push('Pick a draft type.');
  if (!Number.isInteger(config.aiCount) || config.aiCount < 1) errs.push('Add at least one AI drafter.');
  if (!TIMER_OPTIONS.includes(config.timer)) errs.push('Pick a timer.');
  if (!String(config.seed || '').trim()) errs.push('A seed is needed.');
  const need = (config.aiCount + 1) * config.size;
  if (poolSize < need) errs.push(`Not enough players: this draft needs ${need}, the pool has ${poolSize}.`);
  return errs;
}

export function cleanSeed(s) { return String(s || '').trim().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32); }
export function newSeed(now = Date.now()) { return (now >>> 0).toString(36) + Math.floor((now % 997) * 37).toString(36); }
// Record id for the save repository. Stable for one setup, so a double click or refresh writes the same record.
export function draftId(seed, nonce) { return `draft:${cleanSeed(seed).slice(0, 32)}:${(hashSeed(`${seed}|${nonce}`) >>> 0).toString(36)}`; }

// Pick order (team index per pick), seeded team slots. Your slot: 'random' or 1..teams.
export function pickOrder(teams, rounds, type) {
  const out = [];
  for (let r = 0; r < rounds; r++) {
    const row = Array.from({ length: teams }, (_, i) => i);
    out.push(...(type === 'snake' && r % 2 === 1 ? row.reverse() : row));
  }
  return out;
}

export function createDraft({ id, config, players, erasRaw = null, now = Date.now() }) {
  const cfg = { region: 'ALL', size: 3, type: 'snake', aiCount: 3, timer: 0, scoring: 'gc', games: DEFAULT_GAMES, userSlot: 'random', field: 'drafters', eraYear: null, ...config };
  cfg.seed = cleanSeed(cfg.seed);
  const pool = draftPool(players, cfg, erasRaw);
  const errs = validateConfig(cfg, pool.length);
  if (errs.length) { const e = new Error(errs[0]); e.code = 'bad_config'; e.errors = errs; throw e; }
  const rng = makeRng(`draft:${cfg.seed}:setup`);
  const n = cfg.aiCount + 1;
  const userIdx = cfg.userSlot === 'random' ? Math.floor(rng.next() * n) : Math.max(0, Math.min(n - 1, Number(cfg.userSlot) - 1));
  const strategies = Array.from({ length: cfg.aiCount }, () => STRAT_KEYS[Math.floor(rng.next() * STRAT_KEYS.length)]);
  let ai = 0;
  const teams = Array.from({ length: n }, (_, i) => (i === userIdx
    ? { id: 'you', name: 'Your team', kind: 'user', strategy: null, picks: [] }
    : { id: `ai-${ai + 1}`, name: `AI drafter ${ai + 1}`, kind: 'ai', strategy: strategies[ai++], picks: [] }));
  return {
    id: id || draftId(cfg.seed, now), version: 1, status: 'drafting', config: cfg,
    era: cfg.eraYear ? { year: cfg.eraYear, ...pick(eraFor(cfg.eraYear, erasRaw), ['id', 'name', 'source']) } : null,
    poolIds: pool.map((p) => p.id), order: pickOrder(n, cfg.size, cfg.type), teams, picks: [],
    turnStartedAt: now, createdAt: new Date(now).toISOString(), updatedAt: new Date(now).toISOString(), result: null,
  };
}
const pick = (o, keys) => Object.fromEntries(keys.map((k) => [k, o[k]]));
const clone = (x) => JSON.parse(JSON.stringify(x));

// ---------- Drafting ----------
export function currentTurn(state) {
  if (!state || state.picks.length >= state.order.length) return null;
  const teamIdx = state.order[state.picks.length];
  return { pickNo: state.picks.length + 1, round: Math.floor(state.picks.length / state.teams.length) + 1, teamIdx, team: state.teams[teamIdx] };
}
export const isUserTurn = (state) => { const t = currentTurn(state); return !!t && t.team.kind === 'user'; };
export const userTeam = (state) => state.teams.find((t) => t.kind === 'user');
export function takenIds(state) { return new Set(state.picks.map((p) => p.playerId)); }
export function available(state, byId) {
  const taken = takenIds(state);
  return state.poolIds.filter((id) => !taken.has(id) && byId.has(id)).map((id) => byId.get(id))
    .sort((a, b) => (ovrOf(b) ?? -1) - (ovrOf(a) ?? -1) || String(a.handle).localeCompare(String(b.handle)));
}
export const indexPlayers = (players) => new Map((players || []).map((p) => [p.id, p]));

export function makePick(state, playerId, { auto = false, now = Date.now() } = {}) {
  const turn = currentTurn(state);
  if (!turn) { const e = new Error('The draft is over.'); e.code = 'draft_over'; throw e; }
  if (!state.poolIds.includes(playerId)) { const e = new Error('That player isn’t in this draft’s pool.'); e.code = 'not_in_pool'; throw e; }
  if (takenIds(state).has(playerId)) { const e = new Error('That player is already taken.'); e.code = 'taken'; throw e; }
  const s = clone(state);
  s.picks.push({ n: turn.pickNo, teamIdx: turn.teamIdx, playerId, auto: !!auto, by: turn.team.kind });
  s.teams[turn.teamIdx].picks.push(playerId);
  s.turnStartedAt = now; s.updatedAt = new Date(now).toISOString();
  if (s.picks.length >= s.order.length) s.status = 'drafted';
  return s;
}

// AI choice for the team on the clock. Deterministic: seeded by draft seed + pick number.
export function aiChoice(state, byId, strategy) {
  const turn = currentTurn(state); if (!turn) return null;
  const avail = available(state, byId); if (!avail.length) return null;
  const rng = makeRng(`draft:${state.config.seed}:pick:${turn.pickNo}`);
  const mine = turn.team.picks.map((id) => byId.get(id)).filter(Boolean);
  const best = ovrOf(avail[0]) ?? 0;
  const near = (d) => avail.filter((p) => (ovrOf(p) ?? 0) >= best - d);
  switch (strategy || turn.team.strategy || 'bpa') {
    case 'balanced': {
      const have = new Set(mine.map(roleOf).filter(Boolean));
      const c = near(3).find((p) => roleOf(p) && !have.has(roleOf(p)));
      return (c || avail[0]).id;
    }
    case 'synergy': {
      const orgs = new Set(mine.map(orgOf).filter(Boolean));
      const c = orgs.size ? near(4).find((p) => orgs.has(orgOf(p))) : null;
      return (c || avail[0]).id;
    }
    case 'wildcard': { const top = avail.slice(0, Math.min(4, avail.length)); return top[Math.floor(rng.next() * top.length)].id; }
    default: return avail[0].id;
  }
}
// Auto-pick for you when the timer runs out (or on request): best available, same as the BPA drafter.
export const autoPickFor = (state, byId) => aiChoice(state, byId, 'bpa');

// Let every AI drafter pick until it's your turn or the draft is over.
export function runAiTurns(state, byId, { now = Date.now() } = {}) {
  let s = state;
  while (currentTurn(s) && currentTurn(s).team.kind === 'ai') s = makePick(s, aiChoice(s, byId), { now });
  return s;
}

// Timer: seconds left for your pick, and whether an auto-pick is due. Wall-clock based, so a refresh resumes it.
export function secondsLeft(state, now = Date.now()) {
  if (!state.config.timer || !isUserTurn(state)) return null;
  return Math.max(0, Math.ceil((state.turnStartedAt + state.config.timer * 1000 - now) / 1000));
}
export const autoPickDue = (state, now = Date.now()) => secondsLeft(state, now) === 0;

// ---------- Event ----------
// Builds the event's teams (drafters, plus anonymous rated field teams if asked) and runs it through the facade.
export function eventTeams(state, byId, simulate) {
  const teams = state.teams.map((t) => ({ id: t.id, name: t.name, kind: t.kind, members: t.picks.map((id) => memberFrom(byId.get(id) || { id, handle: id })) }));
  if (state.config.field === 'full' && simulate && simulate.field) {
    const extra = Math.max(0, 25 - teams.length);
    if (extra) teams.push(...simulate.field(extra, `draft:${state.config.seed}`, state.config.size).map((t) => ({ ...t, kind: 'field' })));
  }
  return teams;
}

export function simulateDraft(state, byId, simulate, erasRaw = null) {
  if (state.picks.length < state.order.length) { const e = new Error('Finish the draft first.'); e.code = 'not_drafted'; throw e; }
  const scoring = draftScoring(state.config, erasRaw);
  const teams = eventTeams(state, byId, simulate);
  const ev = simulate.event({ teams, seed: `draft:${state.config.seed}:event`, games: state.config.games || DEFAULT_GAMES, scoring });
  const contributions = {};
  for (const t of teams) if (t.kind !== 'field') contributions[t.id] = splitContribution(t, ev.standings.find((s) => s.teamId === t.id), scoring, state.config.seed);
  return {
    seed: state.config.seed, games: ev.games, scoring: { label: scoring.label, elimPoints: scoring.elimPoints, source: scoring.source || 'dropzone' },
    standings: ev.standings.map((s) => ({ ...s, kind: (teams.find((t) => t.id === s.teamId) || {}).kind || 'field' })),
    winners: ev.matches.map((m) => m.winner), contributions, teamCount: teams.length, source: 'simulated',
  };
}
// Per-player share of a team's simulated points: placement points split evenly, elims dealt out by a seeded draw
// weighted by OVR. Simulated, not real stats. Shares always add up to the team total.
export function splitContribution(team, row, scoring, seed) {
  const n = team.members.length;
  if (!row || !n) return [];
  const elimPts = scoring.elimPoints || 0;
  const placePts = row.points - row.elims * elimPts;
  const rng = makeRng(`draft:${seed}:contrib:${team.id}`);
  const w = team.members.map((m) => Math.max(1, (typeof m.ovr === 'number' ? m.ovr : 60) - 40));
  const tot = w.reduce((a, b) => a + b, 0);
  const elims = team.members.map(() => 0);
  for (let k = 0; k < row.elims; k++) { let r = rng.next() * tot, i = 0; while (i < n - 1 && r >= w[i]) { r -= w[i]; i++; } elims[i]++; }
  const base = Math.floor(placePts / n); let rem = placePts - base * n;
  return team.members.map((m, i) => {
    const place = base + (rem-- > 0 ? 1 : 0);
    return { id: m.id, handle: m.handle, ovr: m.ovr, elims: elims[i], placementPoints: place, points: place + elims[i] * elimPts };
  });
}

export function finishDraft(state, byId, simulate, erasRaw = null, now = Date.now()) {
  const s = clone(state);
  s.result = simulateDraft(s, byId, simulate, erasRaw);
  s.status = 'done'; s.updatedAt = new Date(now).toISOString();
  return s;
}

// Replay by seed: rebuild the draft from its config and your picks, let the AI redraft, re-run the event.
export function replayDraft(record, players, simulate, erasRaw = null) {
  const byId = indexPlayers(players);
  let s = createDraft({ id: record.id, config: record.config, players, erasRaw, now: Date.parse(record.createdAt) || 0 });
  const mine = record.picks.filter((p) => p.by === 'user');
  let k = 0;
  s = runAiTurns(s, byId, { now: 0 });
  while (currentTurn(s)) {
    const want = mine[k++];
    const id = want && !takenIds(s).has(want.playerId) && s.poolIds.includes(want.playerId) ? want.playerId : autoPickFor(s, byId);
    s = makePick(s, id, { auto: want ? !!want.auto : true, now: 0 });
    s = runAiTurns(s, byId, { now: 0 });
  }
  const result = simulateDraft(s, byId, simulate, erasRaw);
  const samePicks = JSON.stringify(s.picks.map((p) => p.playerId)) === JSON.stringify(record.picks.map((p) => p.playerId));
  const sameResult = !!record.result && JSON.stringify(result.standings) === JSON.stringify(record.result.standings);
  return { state: s, result, samePicks, sameResult, identical: samePicks && sameResult };
}

// ---------- Saves (the one repository, collection 'draft_runs') ----------
export async function saveDraft(repo, state) { return repo.put('draft_runs', state.id, state); }
export async function loadDraft(repo, id) { try { return await repo.get('draft_runs', id); } catch { return null; } }
export async function listDrafts(repo) {
  const rows = await repo.list('draft_runs');
  return rows.map((r) => r.value).filter((v) => v && v.id && v.config).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
}
export async function deleteDraft(repo, id) { return repo.delete('draft_runs', id); }

// Summary for history rows.
export function summary(record) {
  const you = record.result && record.result.standings.find((s) => s.teamId === 'you');
  const sz = TEAM_SIZES.find((t) => t.size === record.config.size);
  return { id: record.id, seed: record.config.seed, status: record.status, format: sz ? sz.label : `${record.config.size}`, teams: record.teams.length,
    rank: you ? you.rank : null, points: you ? you.points : null, of: record.result ? record.result.teamCount : null, updatedAt: record.updatedAt };
}
