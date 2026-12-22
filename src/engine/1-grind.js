// Build W: Pro Life. DropZone's own career side-systems (original rules and wording). Pure functions, no storage.
// Everything lives in state.grind; every money move goes through the Build D ledger (engine/store.js ledgerAdd)
// with an idempotency key, so a double tap never pays or charges twice.
//
// Data rules: opponents, rivals and mentors are only REAL pros from the researched database, passed in by the
// client and sanitized here (same as squad requests). Their strength is the simulated rating DropZone already
// derives from real results; nothing about a real pro is invented. Sponsors and investments are fictional and
// say so. Nothing here posts anywhere outside DropZone.
import { ledgerAdd, ensureStore } from './store.js';
import { ATTRIBUTES, ATTR_KEYS, SEASON } from './config.js';
import { attrCap } from './training.js';
import { ovrOf } from './creation.js';
import { effectiveOVR } from './match.js';
import { makeRng, hashSeed } from '../sim/rng.js';
import { SEASONS_PER_YEAR } from './seasons.js';

export const GRIND_VERSION = 1;
const clone = (x) => JSON.parse(JSON.stringify(x));
const round1 = (n) => Math.round(n * 10) / 10;
const week = (s) => Math.floor((Number(s.day) || 0) / 7);

// ---------- tuning (DropZone's own numbers) ----------
export const MONEY_SERIES = { perDay: 3, energy: 8, stakes: [100, 250, 500, 1000], bestOf: 5 };
export const WATCH = { energy: 3, gain: 0.4, perDay: 1 };
export const LESSONS = [
  { id: 'basic', label: 'Group lesson', price: 150, gain: 0.35, energy: 6 },
  { id: 'private', label: 'Private lesson', price: 450, gain: 0.8, energy: 10 },
  { id: 'intensive', label: 'Intensive day', price: 1200, gain: 1.6, energy: 22 },
];
export const LESSONS_PER_WEEK = 3;
export const MENTOR = { minOvr: 75, gain: 0.5, everyDays: 7 };
export const RANKED = { energy: 15, perDay: 6 };
export const RANK_TIERS = [
  { id: 'rookie', label: 'Rookie', at: 0 }, { id: 'contender', label: 'Contender', at: 200 }, { id: 'challenger', label: 'Challenger', at: 500 },
  { id: 'veteran', label: 'Veteran', at: 900 }, { id: 'elite', label: 'Elite', at: 1400 }, { id: 'master', label: 'Master', at: 2000 }, { id: 'legend', label: 'Legend', at: 2800 },
];
export const CREATOR = { followers: 5000, codeMin: 3, codeMax: 16, perThousandPerWeek: 6 };
// Fictional sponsors (made-up DropZone brands, clearly labelled; no real companies).
export const SPONSORS = [
  { id: 'sp-voltcan', name: 'Voltcan Energy', kind: 'Drink', weekly: 60, minFollowers: 0, minRep: 0 },
  { id: 'sp-pixelseat', name: 'PixelSeat', kind: 'Chairs', weekly: 90, minFollowers: 1500, minRep: 0 },
  { id: 'sp-gridnet', name: 'GridNet Fibre', kind: 'Internet', weekly: 140, minFollowers: 4000, minRep: 15 },
  { id: 'sp-arcwear', name: 'Arcwear', kind: 'Apparel', weekly: 220, minFollowers: 10000, minRep: 25 },
  { id: 'sp-northpeak', name: 'Northpeak Bank', kind: 'Finance', weekly: 400, minFollowers: 25000, minRep: 40 },
  { id: 'sp-lumenlabs', name: 'Lumen Labs', kind: 'Peripherals', weekly: 650, minFollowers: 60000, minRep: 60 },
];
// Fictional investment options. Weekly return is drawn from a seeded range, so the same save always plays out the same.
export const INVESTMENTS = [
  { id: 'savings', label: 'Savings account', lo: 0.001, hi: 0.002, blurb: 'Tiny but never goes down.' },
  { id: 'index', label: 'Index fund', lo: -0.02, hi: 0.03, blurb: 'Steady over time, small dips.' },
  { id: 'startup', label: 'Gaming startup', lo: -0.09, hi: 0.11, blurb: 'Big swings both ways.' },
];
export const INVEST_MIN = 100;
// Format rosters open at their point in the in-game year (DropZone rule, not a real schedule).
export const ROSTERS = [
  { id: 'duo', label: 'Duo roster', size: 1, opensSeasonOfYear: 1 },
  { id: 'trio', label: 'Trio roster', size: 2, opensSeasonOfYear: 3 },
  { id: 'squad', label: 'Squad roster', size: 3, opensSeasonOfYear: 5 },
];

// ---------- state ----------
export function emptyGrind() {
  return {
    v: GRIND_VERSION, rival: null, h2h: {}, series: [], seriesDay: null, seriesToday: 0, watchDay: null,
    lessons: [], mentor: null, ranked: { rp: 0, played: 0, wins: 0, day: null, today: 0, log: [] },
    sponsors: [], sponsorPaidWeek: null, investments: {}, investWeek: null, creator: null, rosters: { duo: [], trio: [], squad: [] },
  };
}
export function ensureGrind(s) {
  if (!s || typeof s !== 'object') return s;
  const g = s.grind && typeof s.grind === 'object' ? s.grind : null;
  if (!g) { s.grind = emptyGrind(); return s; }
  const d = emptyGrind(); for (const k of Object.keys(d)) if (g[k] === undefined) g[k] = d[k];
  for (const r of ROSTERS) if (!Array.isArray(g.rosters[r.id])) g.rosters[r.id] = [];
  return s;
}
export const grindOf = (s) => (s && s.grind) || emptyGrind();

// Real pros from the client, sanitized (never trusted). strength = DropZone's simulated rating from real results.
export function sanitizeOpponents(list, max = 600) {
  if (!Array.isArray(list)) return [];
  const out = []; const seen = new Set();
  for (const p of list) {
    if (!p || typeof p !== 'object') continue;
    const id = String(p.id || '').slice(0, 80); const handle = String(p.handle || '').slice(0, 40);
    if (!id || !handle || seen.has(id)) continue; seen.add(id);
    const o = Number(p.ovr); const y0 = Number(p.firstYear); const y1 = Number(p.lastYear);
    out.push({ id, handle, region: p.region ? String(p.region).slice(0, 12) : null, ovr: Number.isFinite(o) ? Math.max(1, Math.min(99, Math.round(o))) : null,
      firstYear: Number.isFinite(y0) ? y0 : null, lastYear: Number.isFinite(y1) ? y1 : null });
    if (out.length >= max) break;
  }
  return out;
}
// A pro counts as around in a year when their real result years cover it (unknown years count as around).
export const activeIn = (x, year) => (x.firstYear == null || x.firstYear <= year) && (x.lastYear == null || x.lastYear >= year);

const meOf = (s) => effectiveOVR(s.player);
export const strengthOf = (x) => (x && x.ovr != null ? x.ovr : 70);

function capOK(p, key) { return (Number(p.attributes[key]) || 0) < attrCap(p.potential); }
function addAttr(s, key, gain) {
  const p = s.player; const cap = attrCap(p.potential); const before = Number(p.attributes[key]) || 0;
  const after = Math.min(cap, round1(before + gain));
  p.attributes = { ...p.attributes, [key]: after }; p.currentSkill = ovrOf(p.attributes);
  return round1(after - before);
}
// Biggest gap = the attribute furthest below your own training cap.
export function biggestGap(p) {
  const cap = attrCap(p.potential);
  let best = null; for (const k of ATTR_KEYS) { const gap = cap - (Number(p.attributes[k]) || 0); if (!best || gap > best.gap) best = { key: k, gap: round1(gap) }; }
  return best;
}
const label = (k) => (ATTRIBUTES.find((a) => a.key === k) || { label: k }).label;
function spendEnergy(s, n) { if ((Number(s.player.energy) || 0) < n) return `You need ${n} energy for that`; s.player.energy = Math.max(0, s.player.energy - n); return null; }
function dayReset(g, s) { if (g.seriesDay !== s.day) { g.seriesDay = s.day; g.seriesToday = 0; } if (g.ranked.day !== s.day) { g.ranked.day = s.day; g.ranked.today = 0; } }
const noRetired = (s) => (s.retired ? 'This career has ended' : null);

// ---------- season rival ----------
export function pickRival(state, pros) {
  const s = ensureGrind(clone(state)); const g = s.grind; const blocked = noRetired(s); if (blocked) return { error: blocked };
  if (g.rival && g.rival.season === s.season) return { error: 'You already have a rival this season' };
  const me = meOf(s); const list = sanitizeOpponents(pros).filter((x) => activeIn(x, s.year));
  if (!list.length) return { error: 'No real pros loaded for this year yet' };
  const rng = makeRng(hashSeed(`${s.seed}:rival:${s.season}`));
  const near = list.filter((x) => Math.abs(strengthOf(x) - me) <= 8);
  const pool = (near.length ? near : list.slice().sort((a, b) => Math.abs(strengthOf(a) - me) - Math.abs(strengthOf(b) - me)).slice(0, 10));
  pool.sort((a, b) => ((b.region === s.player.region) - (a.region === s.player.region)) || (rng.next() - 0.5));
  const x = pool[0];
  g.rival = { proId: x.id, handle: x.handle, region: x.region, ovr: x.ovr, season: s.season, since: s.day };
  return { state: s, rival: g.rival };
}
export function h2hFor(g, proId) { return (g.h2h && g.h2h[proId]) || { w: 0, l: 0 }; }

// ---------- 1v1 money series ----------
// Payout multiplier grows with how much stronger the opponent is than you (1.4x for an easier pick, up to 3x).
export function payoutMultiplier(me, opp) { const d = opp - me; return round1(Math.max(1.4, Math.min(3, 1.9 + d * 0.06))); }
export function winChance(me, opp) { return Math.max(0.05, Math.min(0.95, 1 / (1 + Math.exp(-(me - opp) / 6)))); }
export function moneySeries(state, { key, pro, stake }) {
  let s = ensureGrind(ensureStore(clone(state))); const blocked = noRetired(s); if (blocked) return { error: blocked };
  const g = s.grind; dayReset(g, s);
  const st = Number(stake); if (!MONEY_SERIES.stakes.includes(st)) return { error: 'Pick a stake' };
  const opp = sanitizeOpponents([pro])[0]; if (!opp) return { error: 'Pick a real pro to play' };
  if (state.ledger && state.ledger[`store:${key}`]) return { state, repeat: true };
  if (g.seriesToday >= MONEY_SERIES.perDay) return { error: `Daily limit reached (${MONEY_SERIES.perDay} series a day)` };
  if ((Number(s.player.balance) || 0) < st) return { error: 'Not enough career money for that stake' };
  const eErr = spendEnergy(s, MONEY_SERIES.energy); if (eErr) return { error: eErr };
  const me = meOf(s); const os = strengthOf(opp); const mult = payoutMultiplier(me, os);
  const rng = makeRng(hashSeed(`${s.seed}:1v1:${s.day}:${g.seriesToday}:${opp.id}`)); const pc = winChance(me, os);
  const games = []; let w = 0, l = 0; const need = Math.ceil(MONEY_SERIES.bestOf / 2);
  while (w < need && l < need) { const won = rng.next() < pc; games.push(won ? 'W' : 'L'); if (won) w++; else l++; }
  const won = w > l; const amount = won ? Math.round(st * (mult - 1)) : -st;
  const r = ledgerAdd(s, { key, kind: 'series', currency: 'money', amount, note: `1v1 series vs ${opp.handle} (${w}-${l})` });
  if (r.error || r.repeat) return r; s = r.state; ensureGrind(s);
  const G = s.grind; G.seriesToday = (G.seriesToday || 0) + 1;
  const h = h2hFor(G, opp.id); G.h2h = { ...G.h2h, [opp.id]: { w: h.w + (won ? 1 : 0), l: h.l + (won ? 0 : 1), handle: opp.handle } };
  const row = { day: s.day, proId: opp.id, handle: opp.handle, stake: st, mult, w, l, games: games.join(''), amount, rival: !!(G.rival && G.rival.proId === opp.id) };
  G.series = [row, ...G.series].slice(0, 30);
  s.player.xp = (s.player.xp || 0) + (won ? 25 : 10);
  return { state: s, tx: r.tx, result: row };
}

// ---------- watch the pros ----------
export function watchPro(state, { pro }) {
  const s = ensureGrind(clone(state)); const blocked = noRetired(s); if (blocked) return { error: blocked };
  const g = s.grind; const x = sanitizeOpponents([pro])[0]; if (!x) return { error: 'Pick a real pro to watch' };
  if (g.watchDay === s.day) return { error: 'You already watched a pro today' };
  const gap = biggestGap(s.player); if (!gap || gap.gap <= 0) return { error: 'Every attribute is at your cap' };
  const eErr = spendEnergy(s, WATCH.energy); if (eErr) return { error: eErr };
  const got = addAttr(s, gap.key, WATCH.gain); g.watchDay = s.day; s.player.xp = (s.player.xp || 0) + 10;
  return { state: s, result: { handle: x.handle, key: gap.key, label: label(gap.key), gain: got } };
}

// ---------- paid coaching lessons ----------
export function lessonsThisWeek(g, s) { return (g.lessons || []).filter((l) => Math.floor(l.day / 7) === week(s)).length; }
export function takeLesson(state, { key, lessonId, attr }) {
  let s = ensureGrind(ensureStore(clone(state))); const blocked = noRetired(s); if (blocked) return { error: blocked };
  const L = LESSONS.find((x) => x.id === lessonId); if (!L) return { error: 'Pick a lesson' };
  if (!ATTR_KEYS.includes(attr)) return { error: 'Pick what to work on' };
  if (state.ledger && state.ledger[`store:${key}`]) return { state, repeat: true };
  if (lessonsThisWeek(s.grind, s) >= LESSONS_PER_WEEK) return { error: `You can book ${LESSONS_PER_WEEK} lessons a week` };
  if (!capOK(s.player, attr)) return { error: `${label(attr)} is already at your cap` };
  if ((Number(s.player.balance) || 0) < L.price) return { error: 'Not enough career money' };
  const eErr = spendEnergy(s, L.energy); if (eErr) return { error: eErr };
  const r = ledgerAdd(s, { key, kind: 'lesson', currency: 'money', amount: -L.price, note: `${L.label}: ${label(attr)}` });
  if (r.error || r.repeat) return r; s = r.state; ensureGrind(s);
  const got = addAttr(s, attr, L.gain); s.grind.lessons = [{ day: s.day, lessonId: L.id, attr, gain: got }, ...s.grind.lessons].slice(0, 40);
  s.player.xp = (s.player.xp || 0) + 15;
  return { state: s, tx: r.tx, result: { label: L.label, attr: label(attr), gain: got } };
}

// ---------- mentorship (unlocks at a high rating) ----------
// At OVR 75+ a real veteran pro (last real result before your career year) agrees to mentor you. Weekly session: +Experience and +Clutch.
export function findMentor(state, pros) {
  const s = ensureGrind(clone(state)); const blocked = noRetired(s); if (blocked) return { error: blocked };
  if ((Number(s.player.currentSkill) || 0) < MENTOR.minOvr) return { error: `Mentorship opens at OVR ${MENTOR.minOvr}` };
  if (s.grind.mentor) return { error: 'You already have a mentor' };
  const list = sanitizeOpponents(pros).filter((x) => x.lastYear != null && x.lastYear < s.year && (x.firstYear == null || x.firstYear <= s.year));
  if (!list.length) return { error: `No real pros had finished playing before ${s.year} in the database` };
  list.sort((a, b) => strengthOf(b) - strengthOf(a));
  const rng = makeRng(hashSeed(`${s.seed}:mentor:${s.day}`)); const x = rng.pick(list.slice(0, 8));
  s.grind.mentor = { proId: x.id, handle: x.handle, since: s.day, lastDay: null, sessions: 0 };
  return { state: s, mentor: s.grind.mentor };
}
export function mentorSession(state) {
  const s = ensureGrind(clone(state)); const blocked = noRetired(s); if (blocked) return { error: blocked };
  const m = s.grind.mentor; if (!m) return { error: 'Find a mentor first' };
  if (m.lastDay != null && s.day - m.lastDay < MENTOR.everyDays) return { error: `Next session ${MENTOR.everyDays - (s.day - m.lastDay)} day(s) from now` };
  const a = addAttr(s, 'exp', MENTOR.gain); const b = addAttr(s, 'clu', MENTOR.gain * 0.6);
  m.lastDay = s.day; m.sessions += 1; s.player.morale = Math.min(100, (s.player.morale ?? 60) + 4); s.player.xp = (s.player.xp || 0) + 20;
  return { state: s, result: { handle: m.handle, exp: a, clu: b } };
}
export function endMentor(state) { const s = ensureGrind(clone(state)); s.grind.mentor = null; return { state: s }; }

// ---------- ranked matches (cost energy) ----------
export const rankOf = (rp) => RANK_TIERS.slice().reverse().find((t) => rp >= t.at) || RANK_TIERS[0];
export function playRanked(state) {
  const s = ensureGrind(clone(state)); const blocked = noRetired(s); if (blocked) return { error: blocked };
  const g = s.grind; dayReset(g, s);
  if (g.ranked.today >= RANKED.perDay) return { error: `That's ${RANKED.perDay} ranked matches today. Come back tomorrow.` };
  const eErr = spendEnergy(s, RANKED.energy); if (eErr) return { error: eErr };
  const tier = RANK_TIERS.indexOf(rankOf(g.ranked.rp)); const lobby = 38 + tier * 8;
  const rng = makeRng(hashSeed(`${s.seed}:ranked:${s.day}:${g.ranked.today}`));
  const perf = meOf(s) - lobby + rng.normal(0, 7);
  const place = Math.max(1, Math.min(100, Math.round(50 - perf * 3.2 + rng.normal(0, 8))));
  const elims = Math.max(0, Math.round(rng.poisson(Math.max(0.3, 1.6 + perf / 8))));
  const delta = Math.round((place === 1 ? 70 : place <= 5 ? 45 : place <= 15 ? 25 : place <= 30 ? 8 : place <= 60 ? -6 : -18) + elims * 6 - tier * 2);
  const before = rankOf(g.ranked.rp);
  g.ranked.rp = Math.max(0, g.ranked.rp + delta); g.ranked.played += 1; if (place === 1) g.ranked.wins += 1; g.ranked.today += 1;
  const after = rankOf(g.ranked.rp);
  const row = { day: s.day, place, elims, delta, rank: after.label, up: after.at > before.at };
  g.ranked.log = [row, ...g.ranked.log].slice(0, 20); s.player.xp = (s.player.xp || 0) + 12 + (place <= 10 ? 10 : 0);
  return { state: s, result: row };
}

// ---------- sponsors with slots ----------
export function sponsorSlots(p) { return 1 + ((p.followers || 0) >= 10000 ? 1 : 0) + ((p.reputation || 0) >= 50 ? 1 : 0); }
export function sponsorOffers(s) {
  const p = s.player; const have = new Set(grindOf(s).sponsors.map((x) => x.id));
  return SPONSORS.map((x) => ({ ...x, eligible: (p.followers || 0) >= x.minFollowers && (p.reputation || 0) >= x.minRep, signed: have.has(x.id) }));
}
export function signSponsor(state, { sponsorId }) {
  const s = ensureGrind(clone(state)); const blocked = noRetired(s); if (blocked) return { error: blocked };
  const x = SPONSORS.find((y) => y.id === sponsorId); if (!x) return { error: 'Unknown sponsor' };
  const g = s.grind; if (g.sponsors.some((y) => y.id === x.id)) return { error: 'Already signed' };
  if (g.sponsors.length >= sponsorSlots(s.player)) return { error: 'All sponsor slots are full. Drop one first.' };
  const p = s.player; if ((p.followers || 0) < x.minFollowers || (p.reputation || 0) < x.minRep) return { error: 'They want a bigger profile first' };
  g.sponsors.push({ id: x.id, name: x.name, weekly: x.weekly, since: s.day });
  if (g.sponsorPaidWeek == null) g.sponsorPaidWeek = week(s);
  return { state: s };
}
export function dropSponsor(state, { sponsorId }) {
  const s = ensureGrind(clone(state)); const g = s.grind; const n = g.sponsors.length;
  g.sponsors = g.sponsors.filter((y) => y.id !== sponsorId); if (g.sponsors.length === n) return { error: 'Not signed' }; return { state: s };
}

// ---------- creator code ----------
export function createCode(state, { code }) {
  const s = ensureGrind(clone(state)); const blocked = noRetired(s); if (blocked) return { error: blocked };
  if ((s.player.followers || 0) < CREATOR.followers) return { error: `Creator codes unlock at ${CREATOR.followers.toLocaleString('en-US')} followers` };
  if (s.grind.creator) return { error: 'You already have a creator code' };
  const c = String(code || '').trim().toUpperCase();
  if (!new RegExp(`^[A-Z0-9_-]{${CREATOR.codeMin},${CREATOR.codeMax}}$`).test(c)) return { error: `Use ${CREATOR.codeMin} to ${CREATOR.codeMax} letters, numbers, - or _` };
  s.grind.creator = { code: c, since: s.day, paidWeek: week(s), earned: 0 };
  return { state: s };
}

// ---------- weekly income: sponsors + creator code (collected, never paid twice) ----------
export function pendingIncome(s) {
  const g = grindOf(s); const w = week(s); const out = { sponsor: 0, creator: 0, weeks: 0 };
  if (g.sponsors.length && g.sponsorPaidWeek != null) { const n = Math.max(0, w - g.sponsorPaidWeek); out.weeks = n; out.sponsor = n * g.sponsors.reduce((a, x) => a + x.weekly, 0); }
  if (g.creator) { const n = Math.max(0, w - g.creator.paidWeek); out.creator = Math.round(n * ((s.player.followers || 0) / 1000) * CREATOR.perThousandPerWeek); out.creatorWeeks = n; }
  return out;
}
export function collectIncome(state) {
  let s = ensureGrind(ensureStore(clone(state))); const inc = pendingIncome(s); const w = week(s);
  if (!inc.sponsor && !inc.creator) return { error: 'Nothing to collect yet. Income lands each in-game week.' };
  let tx = [];
  if (inc.sponsor) { const r = ledgerAdd(s, { key: `sponsor-w${s.season}-${w}-${s.grind.sponsorPaidWeek}`, kind: 'sponsor', currency: 'money', amount: inc.sponsor, note: `Sponsor pay, ${inc.weeks} week(s)` }); if (r.error) return r; if (!r.repeat) { s = r.state; tx.push(r.tx); } ensureGrind(s); s.grind.sponsorPaidWeek = w; }
  if (inc.creator) { const r = ledgerAdd(s, { key: `creator-w${s.season}-${w}-${s.grind.creator.paidWeek}`, kind: 'creator', currency: 'money', amount: inc.creator, note: `Creator code ${s.grind.creator.code}` }); if (r.error) return r; if (!r.repeat) { s = r.state; tx.push(r.tx); } ensureGrind(s); s.grind.creator.paidWeek = w; s.grind.creator.earned += inc.creator; }
  return { state: s, tx, result: inc };
}

// ---------- investments ----------
// Value moves once per in-game week with a seeded return; settle() brings every holding up to date.
function settle(s) {
  const g = s.grind; const w = week(s); const from = g.investWeek == null ? w : g.investWeek;
  for (let k = from; k < w; k++) for (const inv of INVESTMENTS) {
    const h = g.investments[inv.id]; if (!h || !h.value) continue;
    const r = makeRng(hashSeed(`${s.seed}:inv:${inv.id}:${s.season}:${k}`)).next();
    h.value = Math.max(0, Math.round(h.value * (1 + inv.lo + (inv.hi - inv.lo) * r)));
  }
  g.investWeek = w;
}
export function investView(state) { const s = ensureGrind(clone(state)); settle(s); return s.grind.investments; }
export function invest(state, { key, optionId, amount }) {
  let s = ensureGrind(ensureStore(clone(state))); const blocked = noRetired(s); if (blocked) return { error: blocked };
  const o = INVESTMENTS.find((x) => x.id === optionId); if (!o) return { error: 'Pick an option' };
  const a = Math.floor(Number(amount)); if (!(a >= INVEST_MIN)) return { error: `Invest at least $${INVEST_MIN}` };
  if (state.ledger && state.ledger[`store:${key}`]) return { state, repeat: true };
  settle(s);
  const r = ledgerAdd(s, { key, kind: 'invest', currency: 'money', amount: -a, note: `Invested in ${o.label}` }); if (r.error || r.repeat) return r;
  s = r.state; ensureGrind(s); const h = s.grind.investments[o.id] || { value: 0, put: 0 }; h.value += a; h.put += a; s.grind.investments[o.id] = h;
  return { state: s, tx: r.tx };
}
export function withdraw(state, { key, optionId }) {
  let s = ensureGrind(ensureStore(clone(state))); const o = INVESTMENTS.find((x) => x.id === optionId); if (!o) return { error: 'Pick an option' };
  if (state.ledger && state.ledger[`store:${key}`]) return { state, repeat: true };
  settle(s); const h = s.grind.investments[o.id]; if (!h || !h.value) return { error: 'Nothing invested there' };
  const r = ledgerAdd(s, { key, kind: 'invest', currency: 'money', amount: h.value, note: `Cashed out ${o.label} (put in $${h.put})` }); if (r.error || r.repeat) return r;
  s = r.state; ensureGrind(s); const out = s.grind.investments[o.id].value; delete s.grind.investments[o.id];
  return { state: s, tx: r.tx, result: { value: out } };
}

// ---------- format rosters (duo / trio / squad open through the year) ----------
export const seasonOfYear = (s) => ((((Number(s.season) || 1) - 1) % SEASONS_PER_YEAR) + SEASONS_PER_YEAR) % SEASONS_PER_YEAR + 1;
export function rosterOpen(s, id) { const r = ROSTERS.find((x) => x.id === id); return !!r && seasonOfYear(s) >= r.opensSeasonOfYear; }
export function setRoster(state, { format, proIds }) {
  const s = ensureGrind(clone(state)); const blocked = noRetired(s); if (blocked) return { error: blocked };
  const R = ROSTERS.find((x) => x.id === format); if (!R) return { error: 'Unknown format' };
  if (!rosterOpen(s, format)) return { error: `${R.label} opens in season ${R.opensSeasonOfYear} of the year` };
  const ids = Array.isArray(proIds) ? [...new Set(proIds.map(String))] : [];
  if (ids.length > R.size) return { error: `${R.label} holds ${R.size} teammate${R.size > 1 ? 's' : ''}` };
  const mates = ((s.squad && s.squad.members) || []);
  const picked = ids.map((i) => mates.find((m) => m.proId === i)).filter(Boolean);
  if (picked.length !== ids.length) return { error: 'Only real pros in your squad can go on a roster' };
  s.grind.rosters[format] = picked.map((m) => ({ proId: m.proId, handle: m.handle }));
  return { state: s };
}

// ---------- end career ----------
export function endCareer(state, { confirm }) {
  if (confirm !== 'END') return { error: 'Confirm to end this career' };
  const s = clone(state); if (s.retired) return { error: 'This career has already ended' };
  s.retired = { day: s.day, season: s.season, year: s.year, ovr: s.player.currentSkill };
  return { state: s };
}
