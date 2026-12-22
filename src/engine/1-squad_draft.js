// Squad Draft engine (Build Q): pack-based drafting of REAL pros from one real event ("period"),
// plus loadout packs, synergy, role fit, rerolls, landing spot, simulate / play-it, grade and share codes.
// Pure and seeded: same seed + same choices = same draft and same result on every device. No DOM here.
//
// Data rules: players are the real pros from data/players.json (api.getPros()). A "period" is one real event
// those pros actually played (their sourced results), so a period's pool is exactly that event's real field.
// Event dates come only from the sourced tournament archive; if an event has no sourced date, it simply has
// no map season and no landing spots (nothing is guessed). Landing spots are the real POIs of the map season
// that was live on that date (data/maps.json). Weapons and heals are standard Fortnite item names used as
// simple game modifiers; DropZone does not claim any item was in a specific season's loot pool.
import { makeRng, hashSeed } from '../sim/rng.js';
import { matchPoints } from '../sim/scoring.js';
import { linkEventDates } from '../data/pros_bridge.js';

export const SQUAD_SIZES = [{ size: 2, label: 'Duo' }, { size: 3, label: 'Trio' }, { size: 4, label: 'Squad' }];
export const PACK_SIZE = 4;
export const LAB_REROLLS = 2;
export const DAILY_REROLLS = 1;
export const SERIES_GAMES = 6;
export const PLAY_GAMES = 3;
export const FIELD_TEAMS = 20;

const num = (v) => (typeof v === 'number' && isFinite(v) ? v : null);
const rv = (p, k) => num(p && p.ratings && p.ratings[k] && p.ratings[k].value);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const round1 = (x) => Math.round(x * 10) / 10;

// ---------- roles (derived from each pro's sourced ratings, never assigned by hand) ----------
export const ROLES = [
  { id: 'fragger', label: 'Fragger', stat: 'mechanical', hint: 'highest mechanical rating' },
  { id: 'igl', label: 'IGL', stat: 'gameSense', hint: 'highest game sense rating' },
  { id: 'anchor', label: 'Anchor', stat: 'consistency', hint: 'highest consistency rating' },
  { id: 'closer', label: 'Closer', stat: 'clutch', hint: 'highest clutch rating' },
];
export function roleOf(p) {
  let best = null, bv = -1;
  for (const r of ROLES) { const v = rv(p, r.stat); if (v != null && v > bv) { bv = v; best = r.id; } }
  return best;
}
export const roleLabel = (id) => (ROLES.find((r) => r.id === id) || {}).label || 'Flex';

// ---------- periods: one per real event found in the pros' sourced results ----------
// history: api.getHistory() result; maps: api.getMaps() result. Both optional.
export function buildPeriods(players, history, maps) {
  const by = new Map();
  for (const p of players || []) for (const r of p.results || []) {
    if (!r || !r.code || !r.event) continue;
    let e = by.get(r.code);
    if (!e) { e = { id: r.code, name: r.event, year: r.year, mode: r.mode || null, tournamentId: r.tournamentId || null, entries: new Map() }; by.set(r.code, e); }
    if (!e.tournamentId && r.tournamentId) e.tournamentId = r.tournamentId;
    if (!e.mode && r.mode) e.mode = r.mode;
    const place = num(r.low) != null ? r.low : num(Number(r.placement));
    e.entries.set(p.id, { place: place != null && place > 0 ? place : null });
  }
  const find = linkEventDates(history);
  const seasons = (maps && maps.seasons) || [];
  const out = [];
  for (const e of by.values()) {
    const t = find({ tournamentId: e.tournamentId, event: e.name, year: e.year });
    const date = t && t.startDate ? t.startDate : null;
    const season = date ? seasons.find((s) => s.start && s.start <= date && (!s.end || s.end >= date)) || null : null;
    const spots = season ? [...new Set((season.pois || []).filter((x) => x && x.name && x.change !== 'removed').map((x) => x.name))] : [];
    const fieldSize = Math.max(...[...e.entries.values()].map((x) => x.place || 0), e.entries.size);
    out.push({
      id: e.id, name: e.name, year: e.year, mode: e.mode, date, tournamentId: e.tournamentId,
      season: season ? { id: season.id, label: season.label || season.id, name: season.name || null } : null,
      spots, fieldSize, entries: Object.fromEntries(e.entries), count: e.entries.size,
    });
  }
  return out.filter((p) => p.count >= 24).sort((a, b) => (a.year - b.year) || String(a.date || '').localeCompare(String(b.date || '')) || a.name.localeCompare(b.name));
}

// ---------- player power within a period ----------
// 60% the pro's sourced overall rating + 40% how they actually placed at that event. Missing parts fall back
// to the other; a pro with neither is not draftable.
export function powerIn(p, period) {
  const ovr = rv(p, 'overall');
  const ent = period && period.entries ? period.entries[p.id] : null;
  const pl = ent && ent.place ? clamp(100 * (1 - (ent.place - 1) / Math.max(2, period.fieldSize)), 0, 100) : null;
  if (ovr == null && pl == null) return null;
  if (ovr == null) return round1(pl);
  if (pl == null) return round1(ovr);
  return round1(0.6 * ovr + 0.4 * pl);
}
export function periodPool(players, period) {
  if (!period) return [];
  return (players || []).filter((p) => period.entries[p.id] && powerIn(p, period) != null);
}
export const placeIn = (p, period) => (period && period.entries[p.id] ? period.entries[p.id].place : null);

// ---------- loadout packs ----------
export const WEAPONS = [
  { id: 'pump', name: 'Pump Shotgun', power: 4, style: 'fragger', note: 'Big close-range edge for mechanical players.' },
  { id: 'ar', name: 'Assault Rifle', power: 3, style: 'anchor', note: 'Steady mid-range damage every game.' },
  { id: 'smg', name: 'SMG', power: 3, style: 'closer', note: 'Fast box fights in the endgame.' },
  { id: 'sniper', name: 'Bolt-Action Sniper Rifle', power: 2, style: 'igl', note: 'Picks during rotations; rewards game sense.' },
  { id: 'tac', name: 'Tactical Shotgun', power: 3, style: 'fragger', note: 'Forgiving close-range option.' },
  { id: 'rocket', name: 'Rocket Launcher', power: 2, style: 'closer', note: 'Breaks builds when the zone closes.' },
];
export const HEALS = [
  { id: 'shields', name: 'Shield Potion', power: 3, style: 'anchor', note: 'Full shields before every rotation.' },
  { id: 'minis', name: 'Small Shield Potion', power: 2, style: 'fragger', note: 'Quick shields between fights.' },
  { id: 'medkit', name: 'Medkit', power: 2, style: 'igl', note: 'Full heal when you play the long game.' },
  { id: 'chug', name: 'Chug Jug', power: 4, style: 'closer', note: 'One full reset for the final circles.' },
  { id: 'slurp', name: 'Slurp Juice', power: 3, style: 'anchor', note: 'Heals and shields over time.' },
  { id: 'bandages', name: 'Bandages', power: 1, style: 'igl', note: 'Cheap, light healing.' },
];
const itemById = (list, id) => list.find((x) => x.id === id) || null;

// ---------- state ----------
// config: { mode: 'lab'|'daily', seed, periodId, size, rerolls, date? }
export function createSquadDraft({ seed, period, size = 3, mode = 'lab', date = null, rerolls }) {
  return {
    v: 1, id: `squad:${mode}:${String(seed).slice(0, 40)}`, mode, seed: String(seed), date,
    periodId: period.id, size, rerollsLeft: rerolls != null ? rerolls : (mode === 'daily' ? DAILY_REROLLS : LAB_REROLLS),
    rerollsUsed: 0, picks: [], weapon: null, heal: null, spot: null, step: 'players', pack: null, result: null, decisions: [],
  };
}

function packRng(state, kind) { return makeRng(`${state.seed}|${state.periodId}|${kind}|${state.picks.length}|r${state.rerollsUsed}`); }

// A player pack: PACK_SIZE real pros from the period not already picked. Spread across the power curve so every
// pack has a real decision (one strong, some mid, one wildcard), not just the top names.
export function openPlayerPack(state, players, period) {
  const pool = periodPool(players, period).filter((p) => !state.picks.includes(p.id));
  const rng = packRng(state, 'players');
  const sorted = pool.slice().sort((a, b) => powerIn(b, period) - powerIn(a, period));
  const n = sorted.length; if (!n) return [];
  const bands = [[0, 0.15], [0.15, 0.45], [0.45, 0.8], [0, 1]];
  const chosen = [];
  for (let i = 0; i < Math.min(PACK_SIZE, n); i++) {
    const [a, b] = bands[i % bands.length];
    for (let tries = 0; tries < 12; tries++) {
      const idx = Math.min(n - 1, Math.floor((a + rng.next() * (b - a)) * n));
      const id = sorted[idx].id;
      if (!chosen.includes(id)) { chosen.push(id); break; }
    }
  }
  for (const p of sorted) { if (chosen.length >= Math.min(PACK_SIZE, n)) break; if (!chosen.includes(p.id)) chosen.push(p.id); }
  return rng.shuffle(chosen);
}
export function openItemPack(state, kind) {
  const list = kind === 'weapon' ? WEAPONS : HEALS;
  return makeRng(`${state.seed}|${state.periodId}|${kind}|r${state.rerollsUsed}`).shuffle(list.map((x) => x.id)).slice(0, 3);
}
export function spotChoices(state, period) {
  if (!period || !period.spots.length) return [];
  return makeRng(`${state.seed}|${state.periodId}|spots|r${state.rerollsUsed}`).shuffle(period.spots).slice(0, Math.min(5, period.spots.length));
}
// Simulated contest level for a landing spot (0 quiet .. 1 hot). A game mechanic seeded from the spot name and
// the draft seed; not a claim about how contested the real POI was.
export const spotHeat = (state, name) => (hashSeed(`${state.seed}|${name}|heat`) >>> 0) % 100 / 100;

// Advance: fill state.pack for the current step.
export function refreshPack(state, players, period) {
  const s = { ...state };
  if (s.step === 'players') s.pack = openPlayerPack(s, players, period);
  else if (s.step === 'weapon') s.pack = openItemPack(s, 'weapon');
  else if (s.step === 'heal') s.pack = openItemPack(s, 'heal');
  else if (s.step === 'spot') s.pack = spotChoices(s, period);
  else s.pack = null;
  return s;
}
export function nextStep(state, period) {
  if (state.picks.length < state.size) return 'players';
  if (!state.weapon) return 'weapon';
  if (!state.heal) return 'heal';
  if (!state.spot && period && period.spots.length) return 'spot';
  return state.result ? 'done' : 'play';
}
export function choose(state, value, players, period) {
  const s = { ...state, picks: state.picks.slice() };
  if (!s.pack || !s.pack.includes(value)) throw new Error('That option is not in this pack.');
  if (s.step === 'players') s.picks.push(value);
  else if (s.step === 'weapon') s.weapon = value;
  else if (s.step === 'heal') s.heal = value;
  else if (s.step === 'spot') s.spot = value;
  else throw new Error('Nothing to choose right now.');
  s.step = nextStep(s, period);
  return refreshPack(s, players, period);
}
export function reroll(state, players, period) {
  if (state.rerollsLeft <= 0) throw new Error('No rerolls left.');
  if (!['players', 'weapon', 'heal', 'spot'].includes(state.step)) throw new Error('Nothing to reroll.');
  return refreshPack({ ...state, rerollsLeft: state.rerollsLeft - 1, rerollsUsed: state.rerollsUsed + 1 }, players, period);
}

// ---------- squad power ----------
export function synergy(members) {
  // Pairs: shared org +4, same country +2, same listed region +1, also shared another sourced event +1. 0..100.
  let raw = 0, pairs = 0; const reasons = [];
  for (let i = 0; i < members.length; i++) for (let j = i + 1; j < members.length; j++) {
    const a = members[i], b = members[j]; pairs++;
    const orgsA = new Set((a.orgs || []).map((o) => (typeof o === 'string' ? o : o && o.name)).filter(Boolean));
    const sharedOrg = (b.orgs || []).map((o) => (typeof o === 'string' ? o : o && o.name)).find((o) => o && orgsA.has(o));
    if (sharedOrg) { raw += 4; reasons.push(`${a.alias} and ${b.alias}: both played for ${sharedOrg}`); }
    if (a.country && a.country === b.country) { raw += 2; reasons.push(`${a.alias} and ${b.alias}: same country (${a.country})`); }
    if (a.primaryRegion && a.primaryRegion === b.primaryRegion) { raw += 1; reasons.push(`${a.alias} and ${b.alias}: same region`); }
    const codesA = new Set((a.results || []).map((r) => r.code));
    const both = (b.results || []).filter((r) => codesA.has(r.code)).length;
    if (both >= 2) { raw += 1; reasons.push(`${a.alias} and ${b.alias}: ${both} events in common`); }
  }
  const score = pairs ? Math.round(clamp((raw / (pairs * 5)) * 100, 0, 100)) : 0;
  return { score, bonus: round1(score * 0.06), reasons };
}
export function roleFit(members) {
  const roles = members.map((m) => roleOf(m)).filter(Boolean);
  const distinct = new Set(roles).size;
  const bonus = round1(distinct * 1.5 + (members.length >= 3 && roles.includes('igl') ? 1 : 0));
  return { roles, distinct, bonus };
}
function loadoutBonus(state, roles) {
  let b = 0; const items = [itemById(WEAPONS, state.weapon), itemById(HEALS, state.heal)].filter(Boolean);
  for (const it of items) b += it.power + (roles.includes(it.style) ? 1.5 : 0);
  return round1(b);
}
export function squadPower(state, players, period) {
  const byId = new Map((players || []).map((p) => [p.id, p]));
  const members = state.picks.map((id) => byId.get(id)).filter(Boolean);
  if (!members.length) return { base: 0, synergy: synergy([]), role: roleFit([]), loadout: 0, spot: 0, total: 0, members };
  const base = round1(members.reduce((s, p) => s + powerIn(p, period), 0) / members.length);
  const syn = synergy(members), role = roleFit(members), loadout = loadoutBonus(state, role.roles);
  const spot = state.spot ? round1(1.5 - spotHeat(state, state.spot) * 2) : 0; // quiet spot = safer loot
  return { base, synergy: syn, role, loadout, spot, total: round1(base + syn.bonus + role.bonus + loadout + spot), members };
}

// ---------- the field: AI teams built from the same period's real pros (the ones you didn't take) ----------
export function buildField(state, players, period, teams = FIELD_TEAMS) {
  const rng = makeRng(`${state.seed}|${state.periodId}|field`);
  const pool = rng.shuffle(periodPool(players, period).filter((p) => !state.picks.includes(p.id)));
  const out = [];
  for (let t = 0; t < teams - 1 && pool.length >= state.size; t++) {
    const ms = pool.splice(0, state.size);
    const base = ms.reduce((s, p) => s + powerIn(p, period), 0) / ms.length;
    out.push({ name: ms.map((m) => m.alias).join(' / '), ids: ms.map((m) => m.id), power: round1(base + synergy(ms).bonus + roleFit(ms).bonus + 6) });
  }
  return out;
}

function playGame(rng, teams, mods = {}) {
  // Gumbel-max ranking on power: stronger teams place higher more often, upsets still happen.
  const ranked = teams.map((t) => ({ t, k: (t.power + (mods[t.key] || 0)) / 6 + rng.gumbel() })).sort((a, b) => b.k - a.k);
  return ranked.map((r, i) => {
    const place = i + 1;
    const elims = Math.max(0, Math.round((r.t.power / 25) * (1 - i / ranked.length) * 2 + rng.next() * 2 - 0.6));
    return { key: r.t.key, name: r.t.name, place, elims, points: matchPoints(place, elims) };
  });
}
function tally(games, teams) {
  const tot = new Map(teams.map((t) => [t.key, { key: t.key, name: t.name, power: t.power, points: 0, elims: 0, wins: 0, best: 99 }]));
  for (const g of games) for (const r of g) { const x = tot.get(r.key); x.points += r.points; x.elims += r.elims; if (r.place === 1) x.wins++; x.best = Math.min(x.best, r.place); }
  return [...tot.values()].sort((a, b) => b.points - a.points || b.wins - a.wins || b.elims - a.elims).map((x, i) => ({ ...x, rank: i + 1 }));
}

export function simulateSeries(state, players, period) {
  const sp = squadPower(state, players, period);
  const teams = [{ key: 'you', name: 'Your squad', power: sp.total }, ...buildField(state, players, period).map((t, i) => ({ key: 'ai' + i, name: t.name, power: t.power }))];
  const rng = makeRng(`${state.seed}|${state.periodId}|series|${state.picks.join(',')}|${state.weapon}|${state.heal}|${state.spot}`);
  const games = Array.from({ length: SERIES_GAMES }, () => playGame(rng, teams));
  return finishResult(state, sp, teams, games, 'simulate');
}

// ---------- play it: three calls per game ----------
export const DECISIONS = [
  { phase: 'Off spawn', options: [
    { id: 'fight', label: 'Fight for the loot', stat: 'mechanical', risk: 0.35 },
    { id: 'loot', label: 'Loot quietly and heal up', stat: 'consistency', risk: 0.1 },
    { id: 'rotate', label: 'Rotate early to zone', stat: 'gameSense', risk: 0.15 },
  ] },
  { phase: 'Mid game', options: [
    { id: 'high', label: 'Take high ground', stat: 'mechanical', risk: 0.3 },
    { id: 'edge', label: 'Hold the zone edge', stat: 'consistency', risk: 0.1 },
    { id: 'third', label: 'Third-party a fight', stat: 'clutch', risk: 0.25 },
  ] },
  { phase: 'Endgame', options: [
    { id: 'tarp', label: 'Tarp up and move with zone', stat: 'gameSense', risk: 0.15 },
    { id: 'box', label: 'Box up and wait it out', stat: 'consistency', risk: 0.1 },
    { id: 'push', label: 'Push the last team', stat: 'clutch', risk: 0.35 },
  ] },
];
// Outcome of one call: squad's average in the matching stat vs. a seeded roll. Returns a power swing.
export function resolveDecision(state, players, game, phaseIdx, optionId) {
  const opt = DECISIONS[phaseIdx].options.find((o) => o.id === optionId);
  if (!opt) throw new Error('Unknown call.');
  const byId = new Map((players || []).map((p) => [p.id, p]));
  const ms = state.picks.map((id) => byId.get(id)).filter(Boolean);
  const vals = ms.map((m) => rv(m, opt.stat)).filter((v) => v != null);
  const stat = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 50;
  const rng = makeRng(`${state.seed}|${state.periodId}|play|${game}|${phaseIdx}|${optionId}|${state.picks.join(',')}`);
  const roll = rng.next();
  const success = roll < clamp(stat / 100 + 0.25 - opt.risk, 0.1, 0.95);
  const swing = success ? round1(2 + opt.risk * 14) : round1(-(1 + opt.risk * 12));
  return { game, phase: DECISIONS[phaseIdx].phase, option: opt.id, label: opt.label, stat: opt.stat, statValue: Math.round(stat), success, swing };
}
export function playSeries(state, players, period) {
  const sp = squadPower(state, players, period);
  const teams = [{ key: 'you', name: 'Your squad', power: sp.total }, ...buildField(state, players, period).map((t, i) => ({ key: 'ai' + i, name: t.name, power: t.power }))];
  const rng = makeRng(`${state.seed}|${state.periodId}|played|${state.picks.join(',')}|${state.decisions.map((d) => d.option).join('')}`);
  const games = [];
  for (let g = 0; g < PLAY_GAMES; g++) {
    const swing = state.decisions.filter((d) => d.game === g).reduce((s, d) => s + d.swing, 0);
    games.push(playGame(rng, teams, { you: swing }));
  }
  return finishResult(state, sp, teams, games, 'play');
}

// ---------- grade ----------
export const GRADES = ['S', 'A+', 'A', 'B', 'C', 'D'];
export function gradeFor(rank, teams, powerPct) {
  const placeScore = 1 - (rank - 1) / Math.max(1, teams - 1); // 1 = won
  const x = 0.6 * placeScore + 0.4 * powerPct;
  return x >= 0.96 ? 'S' : x >= 0.88 ? 'A+' : x >= 0.76 ? 'A' : x >= 0.6 ? 'B' : x >= 0.42 ? 'C' : 'D';
}
function finishResult(state, sp, teams, games, how) {
  const table = tally(games, teams);
  const you = table.find((r) => r.key === 'you');
  const powers = teams.map((t) => t.power).sort((a, b) => a - b);
  const powerPct = powers.length > 1 ? powers.indexOf(sp.total) / (powers.length - 1) : 1;
  return {
    how, games: games.length, rank: you.rank, teams: teams.length, points: you.points, elims: you.elims, wins: you.wins,
    power: sp.total, synergy: sp.synergy.score, grade: gradeFor(you.rank, teams.length, powerPct), table: table.slice(0, 10),
  };
}

// ---------- share codes ----------
// Code = base64url JSON of the choices only. Anyone with the same data files rebuilds the same squad and result.
export function encodeShare(state) {
  const o = { v: 1, m: state.mode, s: state.seed, p: state.periodId, z: state.size, k: state.picks, w: state.weapon, h: state.heal, l: state.spot, d: state.date, x: state.decisions.map((d) => [d.game, DECISIONS.findIndex((q) => q.phase === d.phase), d.option]), r: state.result ? state.result.how : null };
  const json = JSON.stringify(o);
  const b64 = typeof btoa === 'function' ? btoa(unescape(encodeURIComponent(json))) : Buffer.from(json, 'utf8').toString('base64');
  return 'DZ1-' + b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function decodeShare(code) {
  const s = String(code || '').trim().replace(/^DZ1-/, '');
  if (!s || s.length > 4000) throw new Error('That code is empty or too long.');
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/');
  let json;
  try { json = typeof atob === 'function' ? decodeURIComponent(escape(atob(b64))) : Buffer.from(b64, 'base64').toString('utf8'); } catch { throw new Error('That is not a DropZone share code.'); }
  let o; try { o = JSON.parse(json); } catch { throw new Error('That is not a DropZone share code.'); }
  if (!o || o.v !== 1 || !Array.isArray(o.k)) throw new Error('That is not a DropZone share code.');
  return o;
}
// Rebuild a full result from a decoded code (validates every pick against the real period field).
export function replayShare(o, players, period) {
  if (!period || period.id !== o.p) throw new Error('That code is for an event this site does not have.');
  const byId = new Map(players.map((p) => [p.id, p]));
  if (!o.k.every((id) => byId.has(id) && period.entries[id])) throw new Error('That code has players who were not at this event.');
  if (o.w && !itemById(WEAPONS, o.w)) throw new Error('Unknown weapon in that code.');
  if (o.h && !itemById(HEALS, o.h)) throw new Error('Unknown heal in that code.');
  if (o.l && !period.spots.includes(o.l)) throw new Error('Unknown landing spot in that code.');
  let st = { ...createSquadDraft({ seed: o.s, period, size: o.z, mode: o.m, date: o.d || null }), picks: o.k.slice(), weapon: o.w || null, heal: o.h || null, spot: o.l || null };
  if (o.r === 'play') {
    const ds = (o.x || []).map(([g, pi, opt]) => resolveDecision(st, players, g, pi, opt));
    st = { ...st, decisions: ds, result: null };
    st.result = playSeries(st, players, period);
  } else st.result = simulateSeries(st, players, period);
  st.step = 'done';
  return st;
}

// ---------- daily ----------
export function localDate(d = new Date()) {
  const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, '0'), day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
export function dailyPeriod(periods, date) {
  if (!periods.length) return null;
  return periods[(hashSeed(`dropzone-daily|${date}`) >>> 0) % periods.length];
}
export const dailySeed = (date) => `daily-${date}`;
export const shareText = (state, period, sp) => {
  const r = state.result;
  const head = state.mode === 'daily' ? `DropZone Daily Draft ${state.date}` : 'DropZone Squad Draft';
  return `${head}: ${period.name}. Grade ${r.grade}, #${r.rank} of ${r.teams}, ${r.points} pts, squad power ${sp.total}.`;
};
