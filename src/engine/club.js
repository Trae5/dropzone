// Build C: Club + staff. 15 roles across 5 departments, FICTIONAL staff only (every generated person and
// organisation is invented and labelled "Fictional staff"). Pure and deterministic: no DOM, no clock, no
// Math.random; every draw comes from makeRng(hashSeed(career seed + context)).
//
// Money only moves through the Build D wallet ledger (ledgerAdd): signing fees, release fees, weekly wages and
// the weekly sponsor / content / merch income the business and media staff bring in. Every ledger key is unique
// per (career, week) or per client request key, so a resend or a re-run never pays twice.
//
// Staff never touch sim/engine.js. Their effects ride on hooks the career engine already has:
//  - clubTrainingBonus(): passed as advanceDay(..., { staffBonus }) -> training quality (capped at +0.20);
//  - clubAfterDay(): small, capped nudges to readiness, morale, fatigue, energy and XP after a day, plus
//    analyst / mental-performance reports built from the real simulated results of that day.
// A career with no club (or no staff) is byte-for-byte unchanged by every function here.
import { makeRng, hashSeed } from '../sim/rng.js';
import { ledgerAdd } from './store.js';
import { ACTIVITIES } from './config.js';

export const FICTIONAL_LABEL = 'Fictional staff';
export const DEPARTMENTS = {
  competitive: { label: 'Competitive staff' },
  mental: { label: 'Mental performance' },
  management: { label: 'Management' },
  media: { label: 'Media' },
  business: { label: 'Business' },
};
// Ricky's list has 17 titles; the build asks for 15. Assistant Coach is folded into Head Coach and Organization
// Manager into the Club finances tab (documented in NOTES.md Checkpoint 22).
export const ROLES = {
  headCoach: { dept: 'competitive', label: 'Head Coach', attrs: ['Coaching', 'Tactics', 'Leadership'], does: 'Raises the quality of every training session and adds tournament prep.' },
  performanceAnalyst: { dept: 'competitive', label: 'Performance Analyst', attrs: ['Data', 'Scouting', 'Reporting'], does: 'Writes a report after each event from your real match data.' },
  mechanicsCoach: { dept: 'competitive', label: 'Mechanics Coach', attrs: ['Aim', 'Building', 'Editing'], does: 'Better aim, building, editing, piece control and box fighting sessions.' },
  strategyCoach: { dept: 'competitive', label: 'Strategy Coach', attrs: ['Rotations', 'Endgame', 'Game sense'], does: 'Better zone wars, realistics, scrims, ranked and VOD sessions; extra prep.' },
  performancePsychologist: { dept: 'mental', label: 'Performance Psychologist', attrs: ['Confidence', 'Composure', 'Empathy'], does: 'Keeps morale up and writes a debrief after rough events.' },
  mentalCoach: { dept: 'mental', label: 'Mental Performance Coach', attrs: ['Focus', 'Recovery', 'Routines'], does: 'Faster fatigue recovery and a weekly routine check-in.' },
  careerMentor: { dept: 'mental', label: 'Career Mentor', attrs: ['Experience', 'Guidance', 'Network'], does: 'A little extra XP from everything you do.' },
  careerManager: { dept: 'management', label: 'Career Manager', attrs: ['Planning', 'Negotiation', 'Network'], does: 'Weekly event recommendations you can register for in one tap; 5% off wage asks.' },
  teamManager: { dept: 'management', label: 'Team Manager', attrs: ['Logistics', 'Organisation', 'Communication'], does: 'Handles event-day logistics: more energy the morning of a registered event.' },
  socialMediaManager: { dept: 'media', label: 'Social Media Manager', attrs: ['Scheduling', 'Engagement', 'Analytics'], does: 'Weekly follower growth and a content plan for the in-game platforms.' },
  contentManager: { dept: 'media', label: 'Content Manager', attrs: ['Editing', 'Storytelling', 'Production'], does: 'Turns your streams into extra weekly content revenue.' },
  communityManager: { dept: 'media', label: 'Community Manager', attrs: ['Moderation', 'Events', 'Tone'], does: 'Slow, steady reputation gains.' },
  sponsorshipManager: { dept: 'business', label: 'Sponsorship Manager', attrs: ['Deals', 'Pitching', 'Relations'], does: 'Weekly simulated sponsor income, bigger with followers and reputation.' },
  brandManager: { dept: 'business', label: 'Brand Manager', attrs: ['Identity', 'Partnerships', 'Image'], does: 'Makes sponsor income worth more.' },
  commercialManager: { dept: 'business', label: 'Commercial Manager', attrs: ['Merch', 'Retail', 'Pricing'], does: 'Weekly simulated merch income from your audience.' },
};
export const ROLE_IDS = Object.keys(ROLES);
export const PERSONALITIES = {
  calm: { label: 'Calm', blurb: 'Steady; takes a fair offer.', give: 0.95, weeks: 0 },
  ambitious: { label: 'Ambitious', blurb: 'Wants short deals and a raise to stay.', give: 1.05, weeks: -1 },
  loyal: { label: 'Loyal', blurb: 'Prefers long deals; renews cheaply when happy.', give: 0.97, weeks: 1 },
  demanding: { label: 'Demanding', blurb: 'Pushes for money; unhappy if overworked.', give: 1.1, weeks: 0 },
  analytical: { label: 'Analytical', blurb: 'Judges the offer, not the pitch.', give: 1.0, weeks: 0 },
  easygoing: { label: 'Easygoing', blurb: 'Cheap and relaxed; rarely complains.', give: 0.9, weeks: 0 },
};
const PERS_IDS = Object.keys(PERSONALITIES);
const FIRST = ['Avery', 'Jordan', 'Casey', 'Morgan', 'Riley', 'Quinn', 'Rowan', 'Sasha', 'Elliot', 'Harper', 'Dana', 'Kai', 'Noa', 'Remy', 'Tobin', 'Imani', 'Luca', 'Mara', 'Nico', 'Priya', 'Soren', 'Talia', 'Wren', 'Zane', 'Odette', 'Bram', 'Celia', 'Dorian', 'Esme', 'Felix'];
const LAST = ['Ashdown', 'Barrow', 'Calder', 'Dunmore', 'Ellery', 'Fairbank', 'Galloway', 'Hartwell', 'Ingram', 'Jessop', 'Kettering', 'Lindqvist', 'Marlowe', 'Northcote', 'Oakes', 'Penrose', 'Quarry', 'Radley', 'Sallow', 'Thorne', 'Underwood', 'Vance', 'Whitlock', 'Yardley', 'Corrigan', 'Delacroix', 'Okafor', 'Moreau', 'Haldane', 'Brightwater'];
const ORG_A = ['Copper', 'Northgale', 'Velvet', 'Ember', 'Glacier', 'Signal', 'Harbor', 'Static', 'Quietfall', 'Lumen', 'Basalt', 'Saffron'];
const ORG_B = ['Comets', 'Foxes', 'Works', 'Union', 'Owls', 'Forge', 'Tide', 'Circuit', 'Lanterns', 'Ravens', 'Collective', 'Atlas'];

export const MARKET_SIZE = 18;
export const MAX_OFFERS = 3;
export const TRAINING_CAP = 0.2;
const INBOX_KEEP = 30;
const LOG_KEEP = 40;
const clone = (x) => JSON.parse(JSON.stringify(x));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const weekOf = (day) => Math.floor(Math.max(0, Number(day) || 0) / 7);
const weekKey = (s) => `s${s.season}w${weekOf(s.day)}`;
const MECH = new Set(['aim', 'building', 'editing', 'pieceControl', 'boxFighting']);
const STRAT = new Set(['realistics', 'zoneWars', 'ranked', 'scrims', 'vodReview', 'teamPractice', 'teamVod']);

// Weekly wage ask from rating and experience (USD of career money, per in-game week).
export function salaryFor(rating, experience) { return Math.round(15 + Math.max(0, rating - 35) ** 2 * 0.12 + experience * 3); }

// One fictional staff member, fully determined by (career seed, week, slot).
export function makeStaff(seed, week, slot, roleId) {
  const rng = makeRng(hashSeed(`${seed}:club:${week}:${slot}`));
  const pick = (a) => a[Math.floor(rng.next() * a.length)];
  const R = ROLES[roleId];
  const experience = 1 + Math.floor(rng.next() ** 1.4 * 18);
  // A simulated past career; the rating is derived from it (better seasons + more experience = higher rating).
  const seasons = Math.min(6, 1 + Math.floor(experience / 3));
  const history = []; let quality = 0;
  for (let i = 0; i < seasons; i++) {
    const q = rng.next(); quality += q;
    history.push({ ago: seasons - i, org: `${pick(ORG_A)} ${pick(ORG_B)}`, note: q > 0.8 ? 'Title-winning season' : q > 0.55 ? 'Playoff run' : q > 0.3 ? 'Mid-table season' : 'Rebuild year', score: Math.round(q * 100) });
  }
  const avgQ = quality / seasons;
  const rating = clamp(Math.round(38 + avgQ * 34 + Math.min(18, experience) * 1.1 + (rng.next() - 0.5) * 8), 35, 94);
  const attributes = {}; R.attrs.forEach((a) => { attributes[a] = clamp(Math.round(rating + (rng.next() - 0.5) * 16), 25, 99); });
  const personality = pick(PERS_IDS);
  const askWeeks = clamp(Math.round(6 + rng.next() * 12 + PERSONALITIES[personality].weeks * 4), 4, 24);
  const salaryAsk = Math.round(salaryFor(rating, experience) * PERSONALITIES[personality].give);
  const orgs = [...new Set(history.map((h) => h.org))];
  return {
    id: `st_${(hashSeed(`${seed}|${week}|${slot}|${roleId}`) >>> 0).toString(36)}`, fictional: true, label: FICTIONAL_LABEL,
    name: `${pick(FIRST)} ${pick(LAST)}`, role: roleId, dept: R.dept, specialty: pick(R.attrs),
    rating, attributes, experience, reputation: clamp(Math.round(rating * 0.7 + experience * 1.5 + (rng.next() - 0.5) * 10), 1, 100),
    previousOrgs: orgs, previousClients: 1 + Math.floor(experience * (0.6 + rng.next())), history,
    salaryAsk, askWeeks, personality, availableDay: null, workload: 0,
  };
}

// The weekly market: one candidate per role plus three extra, refreshed each in-game week.
export function marketFor(seed, week) {
  const list = ROLE_IDS.map((r, i) => makeStaff(seed, week, i, r));
  const rng = makeRng(hashSeed(`${seed}:club:${week}:extra`));
  for (let i = 0; i < MARKET_SIZE - ROLE_IDS.length; i++) list.push(makeStaff(seed, week, 100 + i, ROLE_IDS[Math.floor(rng.next() * ROLE_IDS.length)]));
  // a few are busy finishing another (fictional) contract for a couple of days
  list.forEach((c, i) => { if ((hashSeed(`${seed}:${week}:${c.id}:busy`) >>> 0) % 6 === 0) c.availableDay = (week * 7) + 2 + (i % 3); });
  return list;
}

export function clubOf(state) { return state && state.club ? state.club : null; }
// Created only when the player opens the club, so saves that never do stay exactly as they were.
export function ensureClub(state) {
  if (state.club && state.club.version === 1) return refreshMarket(state);
  const s = clone(state);
  s.club = { version: 1, name: `${(s.player && s.player.nickname) || 'Player'} Esports`, foundedDay: s.day, staff: [], market: null, talks: {}, inbox: [], log: [], lastTick: weekKey(s), totals: { wages: 0, income: 0, fees: 0 } };
  return refreshMarket(s);
}
function refreshMarket(state) {
  const wk = weekOf(state.day);
  if (state.club.market && state.club.market.week === wk) return state;
  const s = state.club.market ? clone(state) : state; // ensureClub already cloned a fresh club
  const hired = new Set(s.club.staff.map((x) => x.id));
  s.club.market = { week: wk, list: marketFor(s.seed, wk).filter((c) => !hired.has(c.id)) };
  s.club.talks = {};
  return s;
}
const pushLog = (c, day, text) => { c.log.unshift({ day, text }); if (c.log.length > LOG_KEEP) c.log.length = LOG_KEEP; };
const pushInbox = (c, s, staff, kind, title, text, action = null) => {
  const id = `ci_${(hashSeed(`${staff.id}|${kind}|${s.day}|${title}`) >>> 0).toString(36)}`;
  if (c.inbox.some((m) => m.id === id)) return;
  c.inbox.unshift({ id, day: s.day, season: s.season, staffId: staff.id, from: staff.name, role: ROLES[staff.role].label, kind, title, text, action, read: false, fictional: true });
  if (c.inbox.length > INBOX_KEEP) c.inbox.length = INBOX_KEEP;
};
export const staffInRole = (state, role) => { const c = clubOf(state); return c ? c.staff.find((x) => x.role === role) || null : null; };
// How much a staff member is worth right now (0..~0.94): rating, trimmed when overworked or unhappy.
export function effectiveness(st) {
  if (!st) return 0;
  return (st.rating / 100) * (st.workload > 85 ? 0.75 : 1) * (st.satisfaction < 30 ? 0.6 : 1);
}
const eff = (state, role) => effectiveness(staffInRole(state, role));

// What a candidate will accept: their ask, adjusted for deal length, your reputation and a Career Manager.
export function acceptableSalary(state, cand, weeks) {
  const P = PERSONALITIES[cand.personality] || PERSONALITIES.calm;
  const off = Math.abs(weeks - cand.askWeeks);
  const lenAdj = P.weeks < 0 ? (weeks > cand.askWeeks ? off * 0.015 : 0) : P.weeks > 0 ? (weeks < cand.askWeeks ? off * 0.015 : -Math.min(4, off) * 0.005) : off * 0.006;
  const rep = clamp(((state.player && state.player.reputation) || 0) / 1000, 0, 0.1);
  const cm = staffInRole(state, 'careerManager') && staffInRole(state, 'careerManager').id !== cand.id ? 0.05 : 0;
  return Math.max(10, Math.round(cand.salaryAsk * (1 + lenAdj - rep - cm)));
}
export function releaseFee(st) { return st.contract.weeksLeft <= 0 ? 0 : Math.round(Math.min(4, st.contract.weeksLeft) * st.contract.salary * 0.25); }

function validOffer(body) {
  const salary = Math.round(Number(body.salary)); const weeks = Math.round(Number(body.weeks));
  if (!(salary >= 1 && salary <= 100000)) return { error: 'Offer a weekly salary between $1 and $100,000' };
  if (!(weeks >= 4 && weeks <= 24)) return { error: 'Contracts run 4 to 24 weeks' };
  return { salary, weeks };
}

// Negotiate and, when the offer is good enough, sign. Each candidate takes MAX_OFFERS offers per week.
export function offer(state, { candidateId, salary, weeks, key, autoRenew = false }) {
  if (!clubOf(state)) return { error: 'Open your club first' };
  const v = validOffer({ salary, weeks }); if (v.error) return v;
  if (state.ledger && state.ledger[`store:club:sign:${key}`]) return { state, repeat: true };
  const c = state.club; const cand = c.market && c.market.list.find((x) => x.id === candidateId);
  if (!cand) return { error: 'That candidate is no longer on the market' };
  if (staffInRole(state, cand.role)) return { error: `You already have a ${ROLES[cand.role].label}. Release them first.` };
  if (cand.availableDay != null && state.day < cand.availableDay) return { error: `${cand.name} is available from day ${cand.availableDay}` };
  const talk = c.talks[cand.id] || { offersLeft: MAX_OFFERS, counter: null };
  if (talk.offersLeft <= 0) return { error: `${cand.name} has stopped talking this week` };
  const need = acceptableSalary(state, cand, v.weeks);
  if (v.salary < need) {
    const s = clone(state); const t = { offersLeft: talk.offersLeft - 1, counter: v.salary >= need * 0.8 ? need : null, last: v.salary };
    s.club.talks[cand.id] = t;
    const outcome = t.offersLeft <= 0 ? 'walked' : t.counter ? 'counter' : 'rejected';
    pushLog(s.club, s.day, outcome === 'counter' ? `${cand.name} countered at $${need}/week for ${v.weeks} weeks.` : outcome === 'walked' ? `${cand.name} walked away from talks.` : `${cand.name} turned down $${v.salary}/week.`);
    return { state: s, outcome, counter: t.counter, offersLeft: t.offersLeft };
  }
  const r = ledgerAdd(state, { key: `club:sign:${key}`, kind: 'staff', currency: 'money', amount: -v.salary, itemId: cand.id, note: `Signing fee: ${cand.name} (${ROLES[cand.role].label}, fictional)` });
  if (r.error) return { error: r.error === 'Not enough money' || /Not enough/.test(r.error) ? `Not enough money for the signing fee ($${v.salary})` : r.error };
  if (r.repeat) return { state, repeat: true };
  const s = r.state;
  const hired = { ...cand, workload: 40, satisfaction: clamp(70 + Math.round((v.salary - need) / Math.max(1, need) * 50), 50, 95), missedPay: 0, hiredDay: s.day,
    contract: { salary: v.salary, weeks: v.weeks, weeksLeft: v.weeks, signedDay: s.day, autoRenew: !!autoRenew } };
  if (!s.club.staff.length) s.club.lastTick = weekKey(s);
  s.club.staff.push(hired);
  s.club.market.list = s.club.market.list.filter((x) => x.id !== cand.id);
  delete s.club.talks[cand.id];
  s.club.totals.fees += v.salary;
  pushLog(s.club, s.day, `Signed ${cand.name} as ${ROLES[cand.role].label}: $${v.salary}/week for ${v.weeks} weeks.`);
  return { state: s, outcome: 'signed', staff: hired, tx: r.tx };
}

export function release(state, { staffId, key }) {
  const c = clubOf(state); if (!c) return { error: 'Open your club first' };
  if (state.ledger && state.ledger[`store:club:release:${key}`]) return { state, repeat: true };
  const st = c.staff.find((x) => x.id === staffId); if (!st) return { error: 'That person is not on your staff' };
  const fee = releaseFee(st); let s; let tx = null;
  if (fee > 0) {
    const r = ledgerAdd(state, { key: `club:release:${key}`, kind: 'staff', currency: 'money', amount: -fee, itemId: st.id, note: `Release fee: ${st.name} (fictional)` });
    if (r.error) return { error: /Not enough/.test(r.error) ? `Not enough money for the release fee ($${fee})` : r.error };
    if (r.repeat) return { state, repeat: true };
    s = r.state; tx = r.tx; s.club.totals.fees += fee;
  } else s = clone(state);
  s.club.staff = s.club.staff.filter((x) => x.id !== staffId);
  pushLog(s.club, s.day, `Released ${st.name}${fee ? ` (release fee $${fee})` : ''}.`);
  return { state: s, fee, tx };
}

// Renewal: an unhappy or ambitious staff member wants more; a happy loyal one takes less.
export function renewalAsk(state, st, weeks) {
  const P = PERSONALITIES[st.personality] || PERSONALITIES.calm;
  const base = Math.max(st.contract.salary, Math.round(salaryFor(st.rating, st.experience) * P.give));
  const mood = st.satisfaction >= 75 ? (st.personality === 'loyal' ? -0.05 : 0) : st.satisfaction < 45 ? 0.15 : 0.05;
  return Math.round(acceptableSalary(state, { ...st, salaryAsk: base, askWeeks: st.contract.weeks, id: st.id }, weeks) * (1 + mood + (st.personality === 'ambitious' ? 0.05 : 0)));
}
export function renew(state, { staffId, salary, weeks }) {
  const c = clubOf(state); if (!c) return { error: 'Open your club first' };
  const st = c.staff.find((x) => x.id === staffId); if (!st) return { error: 'That person is not on your staff' };
  const v = validOffer({ salary, weeks }); if (v.error) return v;
  const need = renewalAsk(state, st, v.weeks);
  if (v.salary < need) return { state, outcome: 'counter', counter: need };
  const s = clone(state); const x = s.club.staff.find((y) => y.id === staffId);
  x.contract = { ...x.contract, salary: v.salary, weeks: v.weeks, weeksLeft: v.weeks, signedDay: s.day };
  x.satisfaction = clamp(x.satisfaction + 8, 0, 100);
  pushLog(s.club, s.day, `Renewed ${x.name}: $${v.salary}/week for ${v.weeks} weeks.`);
  return { state: s, outcome: 'renewed' };
}
export function setAutoRenew(state, { staffId, on }) {
  const c = clubOf(state); if (!c) return { error: 'Open your club first' };
  if (!c.staff.some((x) => x.id === staffId)) return { error: 'That person is not on your staff' };
  const s = clone(state); s.club.staff.find((x) => x.id === staffId).contract.autoRenew = !!on;
  return { state: s };
}
export function renameClub(state, { name }) {
  const c = clubOf(state); if (!c) return { error: 'Open your club first' };
  const n = String(name || '').replace(/[<>]/g, '').trim();
  if (n.length < 2 || n.length > 32) return { error: 'Club names are 2 to 32 characters' };
  const s = clone(state); s.club.name = n; return { state: s };
}
export function markInboxRead(state, { messageId }) {
  const c = clubOf(state); if (!c) return { error: 'Open your club first' };
  const s = clone(state); s.club.inbox.forEach((m) => { if (!messageId || m.id === messageId) m.read = true; });
  return { state: s };
}

// Training-quality bonus for a session, from the coaches. 0 with no club, capped at TRAINING_CAP.
export function sessionIdFor(action = {}) {
  const A = ACTIVITIES[action.activity]; if (!A) return null;
  return A.train ? action.sessionId || 'aim' : A.trainId || null;
}
export function clubTrainingBonus(state, action = {}) {
  const c = clubOf(state); if (!c || !c.staff.length) return 0;
  const sid = sessionIdFor(action); if (!sid) return 0;
  let b = eff(state, 'headCoach') * 0.1;
  if (MECH.has(sid)) b += eff(state, 'mechanicsCoach') * 0.08;
  if (STRAT.has(sid)) b += eff(state, 'strategyCoach') * 0.08;
  return Math.round(Math.min(TRAINING_CAP, b) * 1000) / 1000;
}

// Weekly money: income from media/business staff, then wages (paid in hiring order while the money lasts).
export function weeklyIncome(state) {
  const p = state.player || {}; const f = Math.sqrt(Math.max(0, p.followers || 0)); const rep = p.reputation || 0;
  const sp = eff(state, 'sponsorshipManager'); const br = eff(state, 'brandManager');
  const sponsor = sp ? Math.round(sp * (20 + f * 0.8 + rep * 2) * (1 + br / 2)) : 0;
  const merch = Math.round(eff(state, 'commercialManager') * f * 0.6);
  const streams = (state.club && state.club.streamsThisWeek) || 0;
  const content = Math.round(eff(state, 'contentManager') * streams * (8 + f * 0.15));
  return { sponsor, merch, content, total: sponsor + merch + content };
}
export function weeklyWages(state) { const c = clubOf(state); return c ? c.staff.reduce((a, x) => a + x.contract.salary, 0) : 0; }

function weeklyTick(s0, endedKey) {
  let s = s0; const c = () => s.club;
  // workload from what the player actually did in the week that ended
  const from = s.day - 7; const trained = s.history.filter((h) => h.day >= from).length; const events = s.results.filter((r) => r.day >= from).length;
  const streams = c().streamsThisWeek || 0;
  const income = weeklyIncome(s);
  if (income.total > 0) {
    const r = ledgerAdd(s, { key: `club:income:${endedKey}`, kind: 'staff-income', currency: 'money', amount: income.total, note: `Simulated club income: sponsors $${income.sponsor}, merch $${income.merch}, content $${income.content}` });
    if (!r.error && !r.repeat) { s = r.state; c().totals.income += income.total; }
  }
  if (s === s0) s = clone(s0);
  for (const st of c().staff) {
    const D = st.dept; const n = D === 'competitive' ? trained + events * 2 : D === 'mental' ? trained + events * 3 : D === 'management' ? events * 4 + 2 : D === 'media' ? streams * 2 + events : 4;
    st.workload = clamp(30 + n * 7, 0, 100);
  }
  // wages: pay everyone we can afford, in hiring order
  const order = c().staff.slice(); let pay = 0; const paid = []; const unpaid = [];
  for (const st of order) { if (s.player.balance - pay >= st.contract.salary) { pay += st.contract.salary; paid.push(st); } else unpaid.push(st); }
  if (pay > 0) {
    const r = ledgerAdd(s, { key: `club:wages:${endedKey}`, kind: 'staff-wages', currency: 'money', amount: -pay, note: `Weekly wages: ${paid.length} fictional staff` });
    if (!r.error && !r.repeat) { s = r.state; c().totals.wages += pay; }
  }
  const left = [];
  for (const st of c().staff) {
    const isPaid = paid.some((x) => x.id === st.id);
    if (isPaid) { st.missedPay = 0; st.satisfaction = clamp(st.satisfaction + 2, 0, 100); } else { st.missedPay = (st.missedPay || 0) + 1; st.satisfaction = clamp(st.satisfaction - 20, 0, 100); }
    if (st.workload > 85) st.satisfaction = clamp(st.satisfaction - (st.personality === 'demanding' ? 6 : st.personality === 'easygoing' ? 1 : 3), 0, 100);
    st.contract.weeksLeft = Math.max(0, st.contract.weeksLeft - 1);
    if (st.missedPay >= 2) { left.push(st); pushLog(c(), s.day, `${st.name} left: two weeks without pay.`); continue; }
    if (st.contract.weeksLeft === 0) {
      const ask = renewalAsk(s, st, st.contract.weeks);
      if (st.contract.autoRenew && st.satisfaction >= 35 && s.player.balance >= ask) {
        st.contract = { ...st.contract, salary: ask, weeksLeft: st.contract.weeks, signedDay: s.day };
        pushLog(c(), s.day, `Auto-renewed ${st.name}: $${ask}/week for ${st.contract.weeks} weeks.`);
      } else { left.push(st); pushLog(c(), s.day, `${st.name}'s contract ended${st.contract.autoRenew ? ' (auto-renew could not go through)' : ''}.`); }
    } else if (st.contract.weeksLeft === 1) pushInbox(c(), s, st, 'contract', 'One week left on my contract', `My contract ends next week. I'd re-sign for about $${renewalAsk(s, st, st.contract.weeks)}/week.`);
  }
  if (left.length) c().staff = c().staff.filter((x) => !left.includes(x));
  // weekly reports from staff who have something real to say
  const p = s.player;
  const smm = staffInRole(s, 'socialMediaManager');
  if (smm) { const g = Math.round(effectiveness(smm) * (5 + Math.sqrt(Math.max(0, p.followers)) * 1.2)); p.followers += g; pushInbox(c(), s, smm, 'media', 'Weekly content plan', `+${g} followers from scheduled posts this week. Plan: 2 clip posts, 1 stream announcement, 1 community Q&A on the in-game platforms.`); }
  const cm = staffInRole(s, 'communityManager'); if (cm) p.reputation = Math.min(100, Math.round((p.reputation + effectiveness(cm) * 0.6) * 10) / 10);
  const mc = staffInRole(s, 'mentalCoach');
  if (mc) pushInbox(c(), s, mc, 'mental', 'Weekly routine check-in', p.fatigue > 50 ? `Fatigue is at ${Math.round(p.fatigue)}. Take a rest day before your next event.` : trained >= 6 ? `${trained} sessions this week. Keep one recovery day in the plan.` : `Energy ${Math.round(p.energy)}, fatigue ${Math.round(p.fatigue)}: you can push training a little this week.`);
  const mgr = staffInRole(s, 'careerManager');
  if (mgr) {
    const next = (s.calendar || []).filter((e) => e.day > s.day && !e.registered && e.status === 'open').sort((a, b) => a.day - b.day)[0];
    if (next) pushInbox(c(), s, mgr, 'opportunity', `Recommended: ${next.name}`, `Day ${next.day}. I'd enter it: it fits your schedule.`, { type: 'register', eventId: next.id });
  }
  c().streamsThisWeek = 0;
  c().lastTick = weekKey(s);
  return s;
}

// After each simulated day. prev = state before advanceDay, next = after, report = advanceDay's report.
export function clubAfterDay(prev, next, report) {
  const c0 = clubOf(next); if (!c0 || !c0.staff.length) return next;
  let s = clone(next); const c = s.club; const p = s.player;
  const act = report && report.activity;
  if (act === 'stream') c.streamsThisWeek = (c.streamsThisWeek || 0) + 1;
  if (act === 'prep') { const extra = Math.round(eff(s, 'headCoach') + eff(s, 'strategyCoach')); if (extra) p.readiness = Math.min(10, (p.readiness || 0) + extra); }
  const psy = eff(s, 'performancePsychologist'); if (psy && p.morale < 70) p.morale = Math.min(70, p.morale + Math.round(psy * 2));
  const mc = eff(s, 'mentalCoach'); if (mc) p.fatigue = Math.max(0, p.fatigue - Math.round(mc * 2));
  const men = eff(s, 'careerMentor'); const dx = (p.xp || 0) - ((prev.player && prev.player.xp) || 0); if (men && dx > 0) p.xp += Math.round(dx * men * 0.05);
  const tm = eff(s, 'teamManager'); if (tm && (s.calendar || []).some((e) => e.day === s.day && e.registered && e.status !== 'done')) p.energy = Math.min(100, p.energy + Math.round(tm * 5));
  if (report && report.event) eventReports(s, report.event);
  if (weekKey(s) !== c.lastTick) s = weeklyTick(s, c.lastTick);
  return s;
}

// Analyst + psychologist reports built from the real simulated result of an event.
export function analystReport(result) {
  const ms = result.matches || []; const games = ms.length || result.games || 1;
  const avgPlace = result.avgPlace != null ? result.avgPlace : ms.reduce((a, m) => a + (m.place || 0), 0) / games;
  const elims = ms.reduce((a, m) => a + (m.elims || 0), 0); const epg = Math.round((elims / games) * 10) / 10;
  const top10 = ms.filter((m) => m.place && m.place <= 10).length; const early = ms.filter((m) => m.place && m.place > Math.max(20, result.teams * 0.6)).length;
  const strengths = []; const weaknesses = [];
  if (epg >= 3) strengths.push(`Fighting: ${epg} elims per game`); else if (epg < 1.5) weaknesses.push(`Low elims (${epg} per game)`);
  if (top10 >= Math.ceil(games / 2)) strengths.push(`Placement: top 10 in ${top10} of ${games} games`);
  if (early >= Math.ceil(games / 3)) weaknesses.push(`${early} early exits out of ${games}`);
  if (result.rank <= Math.max(1, Math.round(result.teams * 0.1))) strengths.push(`Finished ${result.rank} of ${result.teams}`);
  if (!strengths.length) strengths.push('Steady games with no big swings');
  if (!weaknesses.length) weaknesses.push('No clear weak spot this event');
  const rec = early >= Math.ceil(games / 3) ? 'Zone wars and VOD review to stop early deaths.' : epg < 1.5 ? 'Box fighting and realistics to win more fights.' : avgPlace > 15 ? 'Scrims for endgame placement.' : 'Keep the plan; add prep the day before events.';
  return { games, avgPlace: Math.round(avgPlace * 10) / 10, elimsPerGame: epg, strengths, weaknesses, recommendation: rec };
}
function eventReports(s, result) {
  const c = s.club;
  const an = staffInRole(s, 'performanceAnalyst');
  if (an) { const r = analystReport(result); pushInbox(c, s, an, 'report', `Report: ${result.name}`, `Rank ${result.rank}/${result.teams}, avg place ${r.avgPlace}, ${r.elimsPerGame} elims/game. Strengths: ${r.strengths.join('; ')}. Weaknesses: ${r.weaknesses.join('; ')}. Next: ${r.recommendation}`); }
  const psy = staffInRole(s, 'performancePsychologist');
  if (psy) {
    const pct = (result.rank - 1) / Math.max(1, result.teams - 1);
    const text = pct > 0.6 ? `Tough one (${result.rank}/${result.teams}). Don't change everything: one rest day, then a short confidence session.` : pct < 0.1 ? `Great result. Stay composed and keep the same routine for the next one.` : `Solid. Focus on consistency: same warm-up before every game.`;
    pushInbox(c, s, psy, 'mental', `Debrief: ${result.name}`, text);
  }
}

// Summary for the finances tab.
export function clubFinances(state) {
  const c = clubOf(state); if (!c) return null;
  const wages = weeklyWages(state); const income = weeklyIncome(state);
  const tx = ((state.store && state.store.tx) || []).filter((t) => String(t.key).startsWith('club:')).slice(0, 20);
  return { weeklyWages: wages, weeklyIncome: income, net: income.total - wages, balance: (state.player && state.player.balance) || 0, totals: { ...c.totals }, tx };
}
