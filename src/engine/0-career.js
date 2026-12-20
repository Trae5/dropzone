// Career world: calendar, events, divisions, rewards, stats, the daily pipeline and season rollover.
// Pure and deterministic: no DOM, no clock, no Math.random. Every random draw comes from makeRng(seed + context),
// so the same state + the same actions always give the same next state.
import { DAY, ACTIVITIES, TRAINING, SEASON, DIVISIONS, PROTECTION_DAYS, SEASON_CR_CARRY, RANKS, XP, FORMATS } from './config.js';
import { lobbyOffset, pingAgeBonus } from './difficulty.js';
import { squadMates } from './squad.js';
import { eraFor, scoringTable, YEAR_RANGE } from './eras.js';
import { runSession, SESSION_IDS } from './training.js';
import { runEvent, effectiveOVR, autoDecision, DECISIONS } from './match.js';
import { genericField } from '../sim/engine.js';
import { SIM_CONFIG } from '../sim/config.js';
import { makeRng, hashSeed } from '../sim/rng.js';
import { ovrOf } from './creation.js';
import { ensureStore } from './store.js';
import { STATE_VERSION as LIFE_STATE_VERSION, migrateState, ensureLife, focusMultipliers, partnerBonus, PARTNERS, applyLifeActivity, dailyMorale, recordAttrHistory, pushNotification, checkFirstSteps } from './life.js';

export const STATE_VERSION = LIFE_STATE_VERSION;
const LOG_MAX = 80, NEWS_MAX = 40, HISTORY_DAYS = 14;
const DIV_PRIZE = { 5: 0.25, 4: 0.5, 3: 0.75, 2: 1, 1: 1.5 };

// The eight event types. tier: lobby strength offset (negative = stronger lobby). counts: Competitive Rating.
export const EVENT_TYPES = {
  rankedCup: { label: 'Ranked Cup', teams: 40, games: 3, scoring: 'cashcup', format: 'solo', tier: 0, cr: 1, prizes: [] },
  cashCup: { label: 'Cash Cup', teams: 40, games: 4, scoring: 'cashcup', format: 'player', tier: 0, cr: 1, prizes: [[1, 1, 1000], [2, 2, 600], [3, 3, 400], [4, 10, 150], [11, 20, 50]] },
  open: { label: 'Open', teams: 50, games: 6, scoring: 'pro', format: 'alt', tier: 0, cr: 1, prizes: [[1, 1, 500], [2, 5, 150]] },
  qualifier: { label: 'Qualifier', teams: 50, games: 6, scoring: 'era', format: 'player', tier: -1, cr: 1.2, prizes: [], qualifies: { top: 10, into: 'semifinal' }, req: { maxDivision: 3 } },
  semifinal: { label: 'Semifinal', teams: 40, games: 6, scoring: 'era', format: 'player', tier: -1, cr: 1.4, prizes: [[1, 10, 250]], qualifies: { top: 10, into: 'grandFinal' }, req: { qualification: 'semifinal' } },
  grandFinal: { label: 'Grand Final', teams: 30, games: 10, scoring: 'era', format: 'player', tier: -2, cr: 2, prizes: [[1, 1, 20000], [2, 2, 12000], [3, 3, 8000], [4, 10, 2500], [11, 30, 800]], fixedPrize: true, req: { qualification: 'grandFinal' } },
  lan: { label: 'LAN', teams: 24, games: 8, scoring: 'era', format: 'trio', tier: -2, cr: 1.5, prizes: [[1, 1, 50000], [2, 2, 25000], [3, 5, 10000], [6, 24, 2000]], fixedPrize: true, req: { maxDivision: 2, reputation: 40 } },
  invitational: { label: 'Invitational', teams: 20, games: 5, scoring: 'pro', format: 'duo', tier: -1, cr: 0, prizes: [[1, 1, 10000], [2, 5, 2000], [6, 20, 500]], fixedPrize: true, req: { inviteFollowers: 20000, inviteReputation: 60 } },
  custom: { label: 'Your Tournament', teams: 30, games: 4, scoring: 'pro', format: 'player', tier: 0, cr: 0, prizes: [], hosted: true },
};
export const EVENT_TYPE_IDS = Object.keys(EVENT_TYPES).filter((k) => !EVENT_TYPES[k].hosted);

// ---------- calendar ----------
export function seasonYear(startYear, season) { return Math.min(YEAR_RANGE[1], Number(startYear) + Math.floor((season - 1) / 6)); }

// One 56-day season: roughly four events a week, building to a Grand Final and a LAN in week 8.
export function buildCalendar(season, startDay) {
  const ev = [];
  const add = (type, d) => ev.push(makeEvent(type, season, startDay + d));
  for (let w = 0; w < SEASON.weeks; w++) {
    const b = w * 7;
    add('rankedCup', b + 1); add('cashCup', b + 3);
    if (w < 7) add(w % 2 === 0 ? 'open' : 'cashCup', b + 5);
    if (w === 1 || w === 3 || w === 5) add('qualifier', b + 6);
    if (w === 2 || w === 4 || w === 6) add('semifinal', b + 6);
    if (w === 3) add('invitational', b + 4);
    if (w === 7) { add('grandFinal', b + 5); add('lan', b + 6); }
  }
  return ev.sort((a, b) => a.day - b.day || a.id.localeCompare(b.id));
}
function makeEvent(type, season, day) {
  const T = EVENT_TYPES[type];
  const seasonStart = day - (day % SEASON.days);
  return { id: `s${season}-${type}-d${day}`, type, name: `${T.label}`, season, day,
    regOpen: Math.max(seasonStart, day - 5), regClose: day - 1, teams: T.teams, games: T.games, status: 'upcoming', registered: false };
}

export function eventFormat(event, player) {
  const T = EVENT_TYPES[event.type];
  if (T.format === 'player') return player.format;
  if (T.format === 'alt') return Math.floor((event.day % SEASON.days) / 7) % 4 === 0 ? 'duo' : 'trio';
  return T.format;
}
export function eventScoring(event, era) {
  const k = EVENT_TYPES[event.type].scoring;
  if (k === 'era') return scoringTable(era && era.scoringKey, era);
  return scoringTable(k, era);
}
export function lobbyOVR(state, event) {
  const div = Math.max(1, Math.min(5, state.player.division + EVENT_TYPES[event.type].tier));
  const tierOvr = EVENT_TYPES[event.type].fixedPrize ? Math.max(DIVISIONS[1].lobbyOVR, DIVISIONS[div].lobbyOVR) : DIVISIONS[div].lobbyOVR;
  return Math.round((tierOvr + (state.world.drift[div] || 0) + lobbyOffset(state.player)) * 10) / 10;
}
export function prizeFor(event, rank, division) {
  const T = EVENT_TYPES[event.type];
  const row = T.prizes.find(([a, b]) => rank >= a && rank <= b);
  if (!row) return 0;
  return Math.round(row[2] * (T.fixedPrize ? 1 : DIV_PRIZE[division] || 1));
}

// Can the player register? Returns { ok, reason }.
export function eligibility(state, event) {
  const p = state.player, T = EVENT_TYPES[event.type], r = T.req || {};
  if (event.status === 'done') return { ok: false, reason: 'Already played' };
  if (state.day > event.regClose) return { ok: false, reason: 'Registration closed' };
  if (state.day < event.regOpen) return { ok: false, reason: `Registration opens day ${event.regOpen - seasonStartOf(state) + 1}` };
  if (r.maxDivision && p.division > r.maxDivision) return { ok: false, reason: `Division ${r.maxDivision} or higher` };
  if (r.reputation && p.reputation < r.reputation) return { ok: false, reason: `Reputation ${r.reputation}+` };
  if (r.qualification && !(p.qualifications || {})[`s${event.season}:${r.qualification}`]) return { ok: false, reason: `Needs a ${EVENT_TYPES[r.qualification].label} spot` };
  if (r.inviteFollowers && p.followers < r.inviteFollowers && p.reputation < r.inviteReputation) return { ok: false, reason: `Invite only: ${fmtK(r.inviteFollowers)} followers or reputation ${r.inviteReputation}` };
  if (state.calendar.some((e) => e.registered && e.day === event.day && e.id !== event.id)) return { ok: false, reason: 'Already registered that day' };
  return { ok: true, reason: '' };
}
const fmtK = (n) => (n >= 1000 ? `${n / 1000}k` : String(n));
export function seasonStartOf(state) { return state.day - (state.day % SEASON.days); }

export function register(state, eventId) {
  const e = state.calendar.find((x) => x.id === eventId);
  if (!e) return { state, ok: false, reason: 'No such event' };
  if (e.registered) return { state, ok: true, reason: 'Already registered' };
  const el = eligibility(state, e);
  if (!el.ok) return { state, ok: false, reason: el.reason };
  const s = clone(state);
  s.calendar.find((x) => x.id === eventId).registered = true;
  pushLog(s, 'registration', `Registered for the ${e.name} on day ${dayLabel(s, e.day)}.`);
  return { state: s, ok: true, reason: '' };
}
export function unregister(state, eventId) {
  const e = state.calendar.find((x) => x.id === eventId);
  if (!e || !e.registered || e.status === 'done' || state.day >= e.day) return { state, ok: false };
  const s = clone(state); s.calendar.find((x) => x.id === eventId).registered = false;
  return { state: s, ok: true };
}

// Registration windows: upcoming -> open -> closed (an unregistered closed event is then played by the world).
export function refreshStatuses(s) {
  for (const e of s.calendar) {
    if (e.status === 'done') continue;
    if (s.day < e.regOpen) e.status = 'upcoming';
    else if (s.day <= e.regClose) e.status = 'open';
    else e.status = 'closed';
  }
  return s;
}

// ---------- new career ----------
export function newCareerState(player, { erasData = null } = {}) {
  const era = eraFor(player.startYear, erasData);
  const state = {
    version: STATE_VERSION, id: player.id, ownerId: player.ownerId || null, creationId: player.creationId || null, seed: String(player.seed),
    day: 0, season: 1, year: Number(player.startYear), era: slimEra(era),
    player: { ...player, protectedUntil: Math.max(player.protectedUntil || 0, PROTECTION_DAYS) }, history: [], calendar: buildCalendar(1, 0), results: [], ledger: {},
    divisionHistory: [{ season: 1, day: 0, from: null, to: player.division, reason: 'start' }],
    seasons: [], world: { drift: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }, results: [], ticks: 0 },
    news: [], log: [], pending: null, stats: null, objectives: null,
  };
  ensureLife(state);
  ensureStore(state);
  refreshStatuses(state);
  state.objectives = objectivesFor(state);
  state.stats = rebuildStats(state.results);
  pushLog(state, 'welcome', `Career started in ${DIVISIONS[player.division].label}. Your first ${EVENT_TYPES.rankedCup.label} is on day 2.`);
  return state;
}
const slimEra = (e) => ({ id: e.id, name: e.name, year: e.year, source: e.source, regions: e.regions, scoringKey: e.scoringKey, scoring: e.scoring });

// ---------- objectives ----------
export function objectivesFor(state) {
  const week = Math.floor(state.day / 7);
  const rng = makeRng(hashSeed(`${state.seed}:obj:${state.day}`));
  const daily = [
    rng.next() < 0.5 ? { id: 'train', label: 'Finish a training session', kind: 'train', target: 1 } : { id: 'perf80', label: 'Score 80+ in a training session', kind: 'perf', target: 80 },
    { id: 'energy', label: 'End the day with energy above 30', kind: 'energy', target: 30 },
  ];
  const weekly = [{ id: 'events', label: 'Play 2 events this week', kind: 'events', target: 2 }, { id: 'sessions', label: 'Train 5 times this week', kind: 'sessions', target: 5 }];
  return { day: state.day, week, daily: daily.map((o) => ({ ...o, key: `obj:d${state.day}:${o.id}`, done: false })), weekly: weekly.map((o) => ({ ...o, key: `obj:w${week}:${o.id}`, done: false, progress: 0 })) };
}

// ---------- the daily pipeline ----------
// action: { activity: 'training'|'scrims'|'ranked'|'vod'|'prep'|'rest'|'teamPractice', sessionId?, interactive? }
// Order: activity -> energy/fatigue/form -> training gains -> AI world tick -> finance hooks (Phase B) ->
// registrations -> matches -> rewards -> progression -> next day (season rollover).
// If the player is registered for today's event and wants to play it live, the day stops at 'match' with
// state.pending set; call playDecision() until it finishes, then the rest of the day runs.
export function advanceDay(state, action = {}, opts = {}) {
  if (state.pending) return { state, error: 'Finish the match in progress first' };
  let s = ensureLife(clone(migrateState(state)));
  const today = s.calendar.find((e) => e.day === s.day && e.registered && e.status !== 'done');
  const act = today ? 'event' : (ACTIVITIES[action.activity] ? action.activity : 'rest');
  const rng = makeRng(hashSeed(`${s.seed}:day:${s.day}`));
  const report = { day: s.day, activity: act, training: null, event: null, world: [], notes: [] };

  // 1-3) activity, energy/fatigue/form, training gains
  const p0 = s.player;
  if (act === 'rest') {
    s.player = { ...p0, energy: Math.min(DAY.energyMax, p0.energy + DAY.restEnergy), fatigue: Math.max(0, p0.fatigue - DAY.restFatigue) };
    s.player.xp += XP.rest;
  } else if (act === 'prep') {
    s.player = { ...p0, readiness: Math.min(10, (p0.readiness || 0) + ACTIVITIES.prep.readiness), energy: Math.max(0, p0.energy - ACTIVITIES.prep.energy) };
    s.player.xp += XP.training / 2;
  } else if (ACTIVITIES[act].life) {
    s.player = { ...p0 };
    report.life = applyLifeActivity(s, act, action, rng);
    s.player.xp += XP.rest;
  } else if (act !== 'event') {
    const sessionId = act === 'training' ? (TRAINING[action.sessionId] && !TRAINING[action.sessionId].hidden ? action.sessionId : 'aim') : ACTIVITIES[act].trainId;
    const partner = s.life.partner; const pCost = partnerBonus(partner, sessionId) ? (PARTNERS[partner].cost || 0) : 0;
    const paid = pCost && (p0.balance || 0) >= pCost;
    const mods = { attrMul: focusMultipliers(s.life.focus), bonus: pCost && !paid ? 0 : partnerBonus(partner, sessionId), morale: p0.morale };
    const r = runSession(s.player, sessionId, s.history, s.day, rng, opts.staffBonus || 0, mods);
    if (paid) { r.player.balance = (r.player.balance || 0) - pCost; report.partnerCost = pCost; }
    s.life.trainedEver = true;
    s.player = { ...r.player, xp: r.player.xp + XP.training };
    s.player.form = clampForm(s.player.form * DAY.formDecay + (r.entry.performance - 60) / 20);
    s.history.push(r.entry); report.training = r.entry;
  }
  s.history = s.history.filter((h) => h.day > s.day - HISTORY_DAYS);

  // 4) AI world tick: every event today the player isn't in is played by AI teams through the same engine.
  for (const e of s.calendar.filter((x) => x.day === s.day && x.status !== 'done' && !x.registered)) {
    report.world.push(worldPlay(s, e));
  }
  worldDrift(s, rng);
  s.world.ticks++;

  // 5) finance / contracts hooks (Phase B fills these in; kept in the pipeline so the order never changes)
  for (const hook of opts.hooks || []) s = hook(s) || s;

  // 6) registrations: close windows that ended
  refreshStatuses(s);

  // 7) matches
  if (today) {
    const ev = s.calendar.find((e) => e.id === today.id);
    if (action.interactive) {
      s.pending = { eventId: ev.id, report, gameDecisions: [], game: 0 };
      const step = stepInteractive(s);
      return { state: step.state, report, pending: step.state.pending };
    }
    const res = playEventQuick(s, ev);
    report.event = finishEvent(s, ev, res);
  }
  return finishDay(s, report);
}

// Interactive play: one decision at a time. Returns { state, pending?, report? (when the day finished) }.
export function playDecision(state, option, { simRest = false } = {}) {
  if (!state.pending) return { state, error: 'No match in progress' };
  const s = clone(state);
  const pd = s.pending;
  if (simRest) {
    pd.simRest = true;
  } else {
    const pk = pd.need && pd.need.kind;
    if (!pk || !DECISIONS[pk] || !DECISIONS[pk].options[option]) return { state, error: 'Pick one of the options' };
    (pd.gameDecisions[pd.game] = pd.gameDecisions[pd.game] || []).push({ kind: pk, option });
  }
  return stepInteractive(s);
}
function stepInteractive(s) {
  const pd = s.pending; const ev = s.calendar.find((e) => e.id === pd.eventId);
  const setup = eventSetup(s, ev);
  const r = runEvent({ ...setup, gameDecisions: pd.gameDecisions, interactiveGame: pd.simRest ? -1 : pd.game });
  if (r.pending) {
    if (r.pending.game !== pd.game) pd.game = r.pending.game;
    pd.need = { kind: r.pending.kind, game: r.pending.game, stage: r.pending.stage, options: Object.entries(DECISIONS[r.pending.kind].options).map(([id, o]) => ({ id, ...o })), prompt: DECISIONS[r.pending.kind].prompt };
    pd.sofar = r.matchesSoFar.map((m) => ({ game: m.game, place: m.player && m.player.place, elims: m.player && m.player.elims }));
    return { state: s, pending: pd };
  }
  // A game finished without needing more input: move to the next game, or finish the event.
  const playedGames = r.matches.length;
  if (!pd.simRest && pd.game < setup.games - 1 && playedGames === setup.games) {
    // runEvent only stops for the interactive game; if it completed, advance and ask again.
    pd.game++;
    if (pd.game < setup.games) { return stepInteractive(s); }
  }
  const report = pd.report; s.pending = null;
  report.event = finishEvent(s, ev, r, pd.gameDecisions);
  return finishDay(s, report);
}

function eventSetup(s, ev) {
  const p = s.player; const fmt = eventFormat(ev, p); const size = FORMATS[fmt] || 1;
  const lobby = lobbyOVR(s, ev);
  const cfg = { ...SIM_CONFIG, normalField: { ...SIM_CONFIG.normalField, meanOVR: lobby, maxOVR: Math.min(99, lobby + 16) } };
  const field = genericField(ev.teams - 1, `${s.seed}:${ev.id}`, size, cfg);
  const mates = squadMates(s, size, lobby);
  const me = { id: 'me', name: p.nickname, player: true, members: [{ handle: p.nickname, ovr: Math.min(99, effectiveOVR(p) + pingAgeBonus(p)) }, ...mates] };
  return { teams: [me, ...field], seed: `${s.seed}:${ev.id}`, games: ev.games, scoring: eventScoring(ev, s.era), format: fmt,
    player: { teamId: 'me', handle: p.nickname, attributes: p.attributes, playstyle: p.playstyle } };
}
function playEventQuick(s, ev) {
  const setup = eventSetup(s, ev);
  const auto = Array.from({ length: setup.games }, () => Object.keys(DECISIONS).map((k) => ({ kind: k, option: autoDecision(k, s.player.playstyle) })));
  return runEvent({ ...setup, gameDecisions: auto });
}
function worldPlay(s, ev) {
  const T = EVENT_TYPES[ev.type];
  const lobby = lobbyOVR(s, ev);
  const cfg = { ...SIM_CONFIG, normalField: { ...SIM_CONFIG.normalField, meanOVR: lobby, maxOVR: Math.min(99, lobby + 16) } };
  const size = FORMATS[eventFormat(ev, s.player)] || 1;
  const teams = genericField(ev.teams, `${s.seed}:${ev.id}:world`, size, cfg);
  const r = runEvent({ teams, seed: `${s.seed}:${ev.id}:world`, games: Math.min(ev.games, 4), scoring: eventScoring(ev, s.era) });
  const e = s.calendar.find((x) => x.id === ev.id); e.status = 'done';
  const top = r.standings[0];
  const row = { eventId: ev.id, type: ev.type, name: ev.name, season: ev.season, day: ev.day, winner: top.name, points: top.points, source: 'simulated' };
  s.world.results.push(row); if (s.world.results.length > 200) s.world.results.splice(0, s.world.results.length - 200);
  pushNews(s, `${top.name} won the ${T.label} with ${top.points} points.`, ev.day);
  return row;
}
// Lobbies slowly get stronger over a career (the world evolves even if the player does nothing).
function worldDrift(s, rng) { for (const d of [1, 2, 3, 4, 5]) s.world.drift[d] = Math.round(((s.world.drift[d] || 0) + 0.02 + rng.normal(0, 0.03)) * 1000) / 1000; }

// ---------- results, rewards, progression ----------
function finishEvent(s, ev, r, gameDecisions = null) {
  const e = s.calendar.find((x) => x.id === ev.id); e.status = 'done';
  const me = r.player; const T = EVENT_TYPES[ev.type];
  const result = {
    id: `res:${ev.id}`, eventId: ev.id, type: ev.type, name: ev.name, season: ev.season, day: ev.day, division: s.player.division,
    format: eventFormat(ev, s.player), rank: me.rank, teams: me.teams, points: me.points, elims: me.elims, personalElims: me.personalElims,
    wins: me.wins, avgPlace: me.avgPlace, games: r.games,
    matches: r.matches.map((m) => ({ game: m.game, seed: m.seed, decisions: m.decisions, place: m.player && m.player.place, elims: m.player && m.player.elims, points: m.player && m.player.points })),
    interactive: !!gameDecisions, source: 'simulated', prize: 0, crDelta: 0,
  };
  if (!s.results.some((x) => x.id === result.id)) s.results.push(result);
  applyRewards(s, result);
  s.player.energy = Math.max(0, s.player.energy - ACTIVITIES.event.energy);
  s.player.fatigue = Math.min(DAY.fatigueMax, s.player.fatigue + 10);
  s.player.form = clampForm(s.player.form * DAY.formDecay + (0.5 - (me.rank - 1) / Math.max(1, me.teams - 1)) * 6);
  s.player.readiness = 0;
  if (T.qualifies && me.rank <= T.qualifies.top) {
    s.player.qualifications = { ...s.player.qualifications, [`s${ev.season}:${T.qualifies.into}`]: true };
    pushLog(s, 'qualified', `Top ${T.qualifies.top} at the ${T.label}: you're through to the ${EVENT_TYPES[T.qualifies.into].label}.`);
  }
  pushLog(s, 'result', `${T.label}: ${ordinal(me.rank)} of ${me.teams}, ${me.points} pts${result.prize ? `, won $${result.prize}` : ''}.`);
  if (me.rank === 1) pushNews(s, `${s.player.nickname} won the ${T.label}.`, ev.day);
  return result;
}

export function crDelta(rank, teams, weight = 1) {
  const pct = (rank - 1) / Math.max(1, teams - 1);
  const base = Math.round(45 - pct * 85) + (rank === 1 ? 20 : rank <= 3 ? 10 : 0);
  return Math.round(base * weight);
}
// Rewards go through the ledger: each (event, reward type) is paid at most once, however often this runs.
export function applyRewards(s, result) {
  const T = EVENT_TYPES[result.type];
  const pay = (kind, fn) => { const key = `${result.eventId}:${kind}`; if (s.ledger[key]) return false; s.ledger[key] = { day: s.day, season: result.season }; fn(); return true; };
  const prize = prizeFor({ type: result.type }, result.rank, result.division);
  pay('prize', () => { if (prize) { s.player.balance += prize; result.prize = prize; } });
  if (T.cr) pay('cr', () => { const d = crDelta(result.rank, result.teams, T.cr); const floor = DIVISIONS[s.player.division].demoteAt != null ? DIVISIONS[s.player.division].demoteAt - 20 : 0; const before = s.player.cr; s.player.cr = Math.max(floor, before + d); result.crDelta = s.player.cr - before; s.player.eventsInDivision += 1; });
  pay('xp', () => { s.player.xp += XP.event + XP.perGame * result.games + (result.rank === 1 ? XP.win : 0); });
  pay('fame', () => {
    const pct = 1 - (result.rank - 1) / Math.max(1, result.teams - 1);
    const big = T.fixedPrize ? 3 : 1;
    s.player.followers += Math.round((20 + pct * pct * 300) * big * (6 - result.division) / 2);
    s.player.reputation = Math.min(100, Math.round((s.player.reputation + (pct > 0.9 ? 2 * big : pct > 0.6 ? 1 : 0)) * 10) / 10);
  });
  return s;
}

// Division moves: promote at promoteAt after minGames; demote at demoteAt only after the protection window.
export function checkDivision(s) {
  const p = s.player; const D = DIVISIONS[p.division];
  if (p.eventsInDivision < D.minGames) return null;
  if (D.promoteAt != null && p.cr >= D.promoteAt && p.division > 1) return moveDivision(s, p.division - 1, 'promoted');
  if (D.demoteAt != null && p.cr <= D.demoteAt && s.day >= p.protectedUntil && p.division < 5) return moveDivision(s, p.division + 1, 'demoted');
  return null;
}
function moveDivision(s, to, reason) {
  const from = s.player.division;
  s.player = { ...s.player, division: to, cr: 0, eventsInDivision: 0, protectedUntil: s.day + PROTECTION_DAYS };
  s.divisionHistory.push({ season: s.season, day: s.day, from, to, reason });
  pushLog(s, reason, reason === 'promoted' ? `Promoted to ${DIVISIONS[to].label}! You're protected from demotion for ${PROTECTION_DAYS} days.` : `Relegated to ${DIVISIONS[to].label}.`);
  if (reason === 'promoted') pushNews(s, `${s.player.nickname} moved up to ${DIVISIONS[to].label}.`, s.day);
  return { from, to, reason };
}

export function rankFor(xp) { const lvl = levelFor(xp); let r = RANKS[0].label; for (const x of RANKS) if (lvl >= x.min) r = x.label; return r; }
export function levelFor(xp) { return Math.floor(Math.sqrt(Math.max(0, xp) / 50)); }

function progression(s, report) {
  const div = checkDivision(s); if (div) report.division = div;
  // objectives
  const o = s.objectives; const p = s.player;
  const trainedToday = report.training ? 1 : 0;
  for (const d of o.daily) {
    if (d.done) continue;
    const ok = d.kind === 'train' ? trainedToday >= 1 : d.kind === 'perf' ? !!report.training && report.training.performance >= d.target : d.kind === 'energy' ? p.energy > d.target : false;
    if (ok && !s.ledger[d.key]) { d.done = true; s.ledger[d.key] = { day: s.day }; p.xp += XP.objective; pushLog(s, 'objective', `Objective done: ${d.label} (+${XP.objective} XP).`); }
  }
  const weekStart = o.week * 7;
  for (const w of o.weekly) {
    w.progress = w.kind === 'events' ? s.results.filter((r) => r.day >= weekStart && r.day <= s.day).length : s.history.filter((h) => h.day >= weekStart && h.day <= s.day).length;
    if (!w.done && w.progress >= w.target && !s.ledger[w.key]) { w.done = true; s.ledger[w.key] = { day: s.day }; p.xp += XP.weeklyObjective; pushLog(s, 'objective', `Weekly objective done: ${w.label} (+${XP.weeklyObjective} XP).`); }
  }
  // achievements (once each)
  const ach = (id, label, cond) => { if (cond && !p.achievements.includes(id)) { p.achievements = [...p.achievements, id]; pushLog(s, 'achievement', `Achievement: ${label}.`); } };
  ach('first-event', 'First event played', s.results.length >= 1);
  ach('first-win', 'First tournament win', s.results.some((r) => r.rank === 1));
  ach('first-cash', 'First prize money', s.results.some((r) => r.prize > 0));
  ach('div1', 'Reached Division 1', p.division === 1);
  ach('gf', 'Played a Grand Final', s.results.some((r) => r.type === 'grandFinal'));
  ach('lan', 'Played a LAN', s.results.some((r) => r.type === 'lan'));
  p.currentSkill = ovrOf(p.attributes);
  p.rank = rankFor(p.xp); p.level = levelFor(p.xp);
}

function finishDay(s, report) {
  s.stats = rebuildStats(s.results);
  progression(s, report);
  ensureLife(s);
  dailyMorale(s, report);
  for (const f of checkFirstSteps(s)) pushLog(s, 'objective', `First step done: ${f.label}.`);
  recordAttrHistory(s);
  // overnight: sleep, fatigue, form drift
  const p = s.player;
  p.energy = Math.min(DAY.energyMax, p.energy + DAY.sleepEnergy);
  p.fatigue = Math.max(0, p.fatigue - DAY.fatigueDecay);
  if (!report.training && report.activity !== 'event') p.form = clampForm(p.form * DAY.formDecay);
  s.day += 1;
  if (s.day % SEASON.days === 0) report.season = rolloverSeason(s);
  refreshStatuses(s);
  s.objectives = objectivesFor(s);
  report.after = { day: s.day, season: s.season, division: s.player.division, cr: s.player.cr, energy: s.player.energy, ovr: s.player.currentSkill };
  return { state: s, report };
}

// Season rollover: snapshot the season (kept forever), carry part of CR, reset qualifications, new calendar.
export function rolloverSeason(s) {
  const season = s.season;
  const rs = s.results.filter((r) => r.season === season);
  const snap = { season, year: s.year, division: s.player.division, cr: s.player.cr, ovr: s.player.currentSkill, events: rs.length,
    wins: rs.filter((r) => r.rank === 1).length, earnings: rs.reduce((a, r) => a + (r.prize || 0), 0), bestPlace: rs.length ? Math.min(...rs.map((r) => r.rank)) : null,
    followers: s.player.followers, reputation: s.player.reputation, source: 'simulated' };
  if (!s.seasons.some((x) => x.season === season)) s.seasons.push(snap);
  s.season = season + 1;
  s.year = seasonYear(s.player.startYear, s.season);
  s.player = { ...s.player, cr: Math.round(s.player.cr * SEASON_CR_CARRY), qualifications: {} };
  s.calendar = buildCalendar(s.season, s.day);
  pushLog(s, 'season', `Season ${season} is over. Season ${s.season} starts now; you keep ${Math.round(SEASON_CR_CARRY * 100)}% of your CR.`);
  return snap;
}

// ---------- stats (always rebuildable from results) ----------
export function rebuildStats(results) {
  const st = { events: 0, wins: 0, top10: 0, earnings: 0, points: 0, elims: 0, personalElims: 0, games: 0, bestPlace: null, avgRankPct: null, byType: {}, bySeason: {} };
  let pctSum = 0;
  for (const r of results) {
    st.events++; st.wins += r.rank === 1 ? 1 : 0; st.top10 += r.rank <= 10 ? 1 : 0; st.earnings += r.prize || 0; st.points += r.points;
    st.elims += r.elims; st.personalElims += r.personalElims; st.games += r.games;
    st.bestPlace = st.bestPlace == null ? r.rank : Math.min(st.bestPlace, r.rank);
    pctSum += (r.rank - 1) / Math.max(1, r.teams - 1);
    const t = (st.byType[r.type] = st.byType[r.type] || { events: 0, wins: 0, best: null, earnings: 0 });
    t.events++; t.wins += r.rank === 1 ? 1 : 0; t.best = t.best == null ? r.rank : Math.min(t.best, r.rank); t.earnings += r.prize || 0;
    const se = (st.bySeason[r.season] = st.bySeason[r.season] || { events: 0, wins: 0, earnings: 0 });
    se.events++; se.wins += r.rank === 1 ? 1 : 0; se.earnings += r.prize || 0;
  }
  if (st.events) st.avgRankPct = Math.round((1 - pctSum / st.events) * 1000) / 10;
  st.elimsPerGame = st.games ? Math.round((st.personalElims / st.games) * 100) / 100 : 0;
  return st;
}

// ---------- helpers for the UI ----------
export function upcomingEvents(state, n = 6) { return state.calendar.filter((e) => e.day >= state.day && e.status !== 'done').slice(0, n); }
export function dayLabel(state, day = state.day) { return `S${Math.floor(day / SEASON.days) + 1} D${(day % SEASON.days) + 1}`; }
export function todayEvent(state) { return state.calendar.find((e) => e.day === state.day && e.registered && e.status !== 'done') || null; }
export const ordinal = (n) => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
export { SESSION_IDS };

function pushLog(s, kind, text) { s.log.push({ day: s.day, kind, text }); if (s.log.length > LOG_MAX) s.log.splice(0, s.log.length - LOG_MAX); pushNotification(s, kind, text); }
function pushNews(s, text, day) { s.news.push({ day, text, source: 'simulated' }); if (s.news.length > NEWS_MAX) s.news.splice(0, s.news.length - NEWS_MAX); }
const clampForm = (f) => Math.round(Math.max(-DAY.formMax, Math.min(DAY.formMax, f)) * 100) / 100;
function clone(x) { return JSON.parse(JSON.stringify(x)); }
