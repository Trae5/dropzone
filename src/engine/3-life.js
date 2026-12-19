// Career Sim v2 (Build A): seven attributes, morale, weekly focus, training partner, the new daily
// activities (Talk It Over, Stream, part-time job), attribute history, notifications and FIRST STEPS.
// Pure and deterministic like the rest of engine/: no DOM, no clock, no Math.random.
import { ATTR_KEYS, LEGACY_ATTR_MAP, DAY } from './config.js';
import { ovrOf } from './creation.js';

export const STATE_VERSION = 2;
const ATTR_HISTORY_MAX = 90, NOTE_MAX = 60;
const LEGACY_KEYS = ['mechanics', 'gameSense', 'consistency', 'clutch', 'teamwork', 'aggression'];
const clampA = (v) => Math.max(1, Math.min(99, Math.round(v)));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const r1 = (v) => Math.round(v * 10) / 10;

// ---------- v1 -> v2 migration ----------
export function isLegacyAttrs(a) { return !!a && typeof a === 'object' && 'mechanics' in a && !('aim' in a); }
export function migrateAttrs(old) {
  const out = {};
  for (const k of ATTR_KEYS) {
    let v = 0; for (const [lk, w] of Object.entries(LEGACY_ATTR_MAP[k])) v += (Number(old[lk]) || 0) * w;
    out[k] = clampA(v);
  }
  return out;
}
// Idempotent: a v2 state comes back unchanged (same object); a v1 state is copied and upgraded. No save reset:
// every result, ledger key, calendar entry and season stays as it was. Old attributes are kept in legacyAttrs.
export function migrateState(state) {
  if (!state || typeof state !== 'object') return state;
  if (state.version >= STATE_VERSION && state.player && !isLegacyAttrs(state.player.attributes) && state.life) return state;
  const s = JSON.parse(JSON.stringify(state));
  const p = s.player || {};
  if (isLegacyAttrs(p.attributes)) {
    s.legacyAttrs = Object.fromEntries(LEGACY_KEYS.map((k) => [k, Number(p.attributes[k]) || 0]));
    s.legacyOVR = p.currentSkill;
    p.attributes = migrateAttrs(p.attributes);
    p.currentSkill = ovrOf(p.attributes);
  }
  // training history gains were stored under the old keys; translate them so charts stay readable
  for (const h of s.history || []) if (h && h.gains && Object.keys(h.gains).some((k) => LEGACY_KEYS.includes(k))) h.gains = translateGains(h.gains);
  s.player = p;
  ensureLife(s);
  s.version = STATE_VERSION;
  return s;
}
function translateGains(g) {
  const out = {};
  for (const k of ATTR_KEYS) { let v = 0; for (const [lk, w] of Object.entries(LEGACY_ATTR_MAP[k])) v += (Number(g[lk]) || 0) * w; if (v) out[k] = Math.round(v * 100) / 100; }
  return out;
}

// ---------- v2 life block ----------
export function ensureLife(s) {
  const p = s.player;
  if (p.morale == null) p.morale = 60;
  if (!s.life) s.life = {};
  const L = s.life;
  if (!L.focus) L.focus = 'balanced';
  if (L.focusSince == null) L.focusSince = s.day || 0;
  if (L.partner === undefined) L.partner = null;
  if (!Array.isArray(L.attrHistory)) L.attrHistory = [];
  if (!L.attrHistory.length) L.attrHistory.push({ day: s.day || 0, a: { ...p.attributes }, ovr: p.currentSkill });
  if (!Array.isArray(L.notifications)) L.notifications = [];
  if (!L.firstSteps) L.firstSteps = {};
  if (!L.totals) L.totals = { streamed: 0, jobHours: 0, talks: 0, earnedJob: 0, earnedStream: 0 };
  return s;
}

// Weekly focus: a share of every training gain moves between attribute groups. Shown before confirming.
export const FOCUS = {
  mechanics: { label: 'Mechanics', blurb: 'Aim, mobility and clutch grow faster; the rest slower.', up: ['aim', 'mob', 'clu'], mul: { up: 1.25, down: 0.85 } },
  gameSense: { label: 'Game Sense', blurb: 'Survival, experience and consistency grow faster; the rest slower.', up: ['sur', 'exp', 'con'], mul: { up: 1.25, down: 0.85 } },
  balanced: { label: 'Balanced', blurb: 'Every attribute grows at its normal rate.', up: [], mul: { up: 1, down: 1 } },
};
export function focusMultipliers(focus) {
  const f = FOCUS[focus] || FOCUS.balanced;
  return Object.fromEntries(ATTR_KEYS.map((k) => [k, focus === 'balanced' || !FOCUS[focus] ? 1 : (f.up.includes(k) ? f.mul.up : f.mul.down)]));
}
// Percent change per attribute vs Balanced, e.g. { aim: 25, sur: -15, ... }
export function focusPreview(focus) { return Object.fromEntries(Object.entries(focusMultipliers(focus)).map(([k, m]) => [k, Math.round((m - 1) * 100)])); }

// Training partners are practice set-ups, not people: no names, so no invented players.
export const PARTNERS = {
  null: { label: 'Train alone', blurb: 'No bonus, no cost.', sessions: [], bonus: 0, cost: 0 },
  creative: { label: 'Creative 1v1 regular', blurb: '+8% on aim, editing, piece control and box fights.', sessions: ['aim', 'editing', 'pieceControl', 'boxFighting', 'building'], bonus: 0.08, cost: 0 },
  zoneWars: { label: 'Zone wars lobby group', blurb: '+8% on zone wars, realistics and scrims.', sessions: ['zoneWars', 'realistics', 'scrims'], bonus: 0.08, cost: 0 },
  coachVod: { label: 'Paid VOD coach (hourly)', blurb: '+15% on VOD review and ranked; costs 40 per session.', sessions: ['vodReview', 'teamVod', 'ranked'], bonus: 0.15, cost: 40 },
};
export function partnerBonus(partner, sessionId) {
  const P = PARTNERS[partner]; if (!P || !P.sessions.includes(sessionId)) return 0;
  return P.bonus;
}

// The new daily activities (one per day, same pipeline as training/rest).
export const LIFE_ACTIVITIES = {
  talk: { label: 'Talk It Over', blurb: 'Talk through how things are going. Morale up, no training.', hours: 1 },
  stream: { label: 'Stream', blurb: 'Go live for 3 hours. Followers and a little money; costs energy.', hours: 3 },
  job: { label: 'Part-time job', blurb: 'Steady money, but it costs energy and morale.', hours: 8 },
};
export const JOB_HOURS = [4, 8, 12, 16];
export const JOB_RATE = 12;

export function jobPreview(hours) {
  const h = JOB_HOURS.includes(Number(hours)) ? Number(hours) : 8;
  return { hours: h, pay: h * JOB_RATE, energy: Math.round(h * 2.5), morale: -Math.round(h / 4) * 3 + 2, fatigue: h };
}
export function streamPreview(p) {
  const base = 6 + Math.round(Math.sqrt(Math.max(0, p.followers || 0)) * 0.6) + Math.round((p.reputation || 0) / 4);
  return { followers: base, pay: Math.round(base * 1.5), energy: 14, morale: 4 };
}

// Apply a life activity to the state's player (mutates s). rng = the day's rng (only used for small spread).
export function applyLifeActivity(s, act, action, rng) {
  const p = s.player; const L = s.life;
  if (act === 'talk') {
    p.morale = clamp(p.morale + 12, 0, 100); p.energy = Math.max(0, p.energy - 2); p.fatigue = Math.max(0, p.fatigue - 6);
    L.totals.talks++;
    return { label: 'Talk It Over', morale: 12 };
  }
  if (act === 'stream') {
    const pv = streamPreview(p); const spread = Math.round(rng.next() * pv.followers * 0.4);
    const f = pv.followers + spread;
    p.followers = (p.followers || 0) + f; p.balance = (p.balance || 0) + pv.pay; p.energy = Math.max(0, p.energy - pv.energy);
    p.morale = clamp(p.morale + pv.morale, 0, 100); p.reputation = Math.min(100, (p.reputation || 0) + (f >= 20 ? 1 : 0));
    L.totals.streamed++; L.totals.earnedStream += pv.pay;
    return { label: 'Stream', followers: f, pay: pv.pay };
  }
  if (act === 'job') {
    const pv = jobPreview(action.hours);
    p.balance = (p.balance || 0) + pv.pay; p.energy = Math.max(0, p.energy - pv.energy);
    p.morale = clamp(p.morale + pv.morale, 0, 100); p.fatigue = Math.min(DAY.fatigueMax, p.fatigue + pv.fatigue);
    L.totals.jobHours += pv.hours; L.totals.earnedJob += pv.pay;
    return { label: `Part-time job (${pv.hours}h)`, pay: pv.pay, hours: pv.hours };
  }
  return null;
}

// Daily morale: drifts toward 55; low energy and heavy fatigue weigh on it; event finishes move it.
export function dailyMorale(s, report) {
  const p = s.player; let m = p.morale;
  m += (55 - m) * 0.05;
  if (p.energy < 25) m -= 3;
  if (p.fatigue > 60) m -= 2;
  if (report.activity === 'rest') m += 3;
  if (report.event && report.event.rank) { const r = report.event.rank; m += r === 1 ? 12 : r <= 5 ? 6 : r <= 15 ? 2 : -4; }
  p.morale = Math.round(clamp(m, 0, 100) * 10) / 10;
}

export function recordAttrHistory(s) {
  const L = s.life; const last = L.attrHistory[L.attrHistory.length - 1];
  const a = { ...s.player.attributes };
  if (last && last.day === s.day) { last.a = a; last.ovr = s.player.currentSkill; return; }
  L.attrHistory.push({ day: s.day, a, ovr: s.player.currentSkill });
  if (L.attrHistory.length > ATTR_HISTORY_MAX) L.attrHistory.splice(0, L.attrHistory.length - ATTR_HISTORY_MAX);
}
// Change of one attribute over the last n days of history (0 when unknown).
export function attrTrend(s, key, n = 7) {
  const H = (s.life && s.life.attrHistory) || []; if (!H.length) return 0;
  const now = s.player.attributes[key]; const from = H.find((h) => h.day >= s.day - n) || H[0];
  return r1(now - (from.a[key] || now));
}

// Notifications: every important log line becomes one, tagged with the tab it opens.
const NOTE_TAB = { objective: 'centre', achievement: 'career', division: 'career', event: 'calendar', result: 'calendar', registration: 'calendar', welcome: 'centre', season: 'career', training: 'training', life: 'centre' };
export function pushNotification(s, kind, text) {
  if (!s.life) return;
  const L = s.life; const n = L.notifications;
  n.push({ id: `n${s.day}-${(L.noteSeq = (L.noteSeq || 0) + 1)}`, day: s.day, kind, text, tab: NOTE_TAB[kind] || 'centre' });
  if (n.length > NOTE_MAX) n.splice(0, n.length - NOTE_MAX);
}

// FIRST STEPS: one-time onboarding objectives, each rewarded once (ledger key firststep:<id>).
export const FIRST_STEPS = [
  { id: 'focus', label: 'Pick a weekly focus', test: (s) => s.life.focusSetDay != null },
  { id: 'train', label: 'Finish your first training session', test: (s) => (s.history || []).length > 0 || (s.life.trainedEver || false) },
  { id: 'register', label: 'Register for an event', test: (s) => s.calendar.some((e) => e.registered) || s.results.length > 0 },
  { id: 'play', label: 'Play your first event', test: (s) => s.results.length > 0 },
  { id: 'stream', label: 'Go live once', test: (s) => s.life.totals.streamed > 0 },
  { id: 'week', label: 'Get through your first week', test: (s) => s.day >= 7 },
];
export const FIRST_STEP_XP = 25;
export function checkFirstSteps(s) {
  const done = [];
  for (const f of FIRST_STEPS) {
    const key = `firststep:${f.id}`;
    if (s.ledger[key] || !f.test(s)) continue;
    s.ledger[key] = { day: s.day }; s.life.firstSteps[f.id] = s.day; s.player.xp += FIRST_STEP_XP; done.push(f);
  }
  return done;
}
export function firstStepsView(s) { return FIRST_STEPS.map((f) => ({ id: f.id, label: f.label, done: !!(s.ledger && s.ledger[`firststep:${f.id}`]) })); }

// Plan changes outside the day pipeline (weekly focus, training partner). Pure: returns a new state or an error.
export function setPlan(state, { focus, partner } = {}) {
  const s = ensureLife(JSON.parse(JSON.stringify(state)));
  if (focus !== undefined) {
    if (!FOCUS[focus]) return { error: 'Unknown focus' };
    s.life.focus = focus; s.life.focusSince = s.day; s.life.focusSetDay = s.day;
  }
  if (partner !== undefined) {
    const id = partner === null || partner === 'null' ? null : String(partner);
    if (id !== null && !PARTNERS[id]) return { error: 'Unknown training partner' };
    s.life.partner = id;
  }
  checkFirstSteps(s);
  return { state: s };
}
