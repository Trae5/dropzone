// Squad requests: real pros (from the researched dataset, never invented) ask the player to team up for
// duo and trio events. If the dataset is missing there are simply no requests (honest empty state).
import { FORMATS } from './config.js';
import { setPlan } from './life.js';
import { makeRng, hashSeed } from '../sim/rng.js';

export const SQUAD_MAX = 2;          // teammates (trio)
export const MAX_PENDING = 3;
export const INVITE_DAYS = 7;        // a request stays open a week
export const INVITE_EVERY = 7;       // new requests at most once a week
export const MAX_PROS = 400;

const clone = (s) => JSON.parse(JSON.stringify(s));
export function ensureSquad(s) {
  if (!s.squad || typeof s.squad !== 'object') s.squad = {};
  const q = s.squad;
  if (!Array.isArray(q.members)) q.members = [];
  if (!Array.isArray(q.invites)) q.invites = [];
  if (!Array.isArray(q.declined)) q.declined = [];
  if (q.lastInviteDay === undefined) q.lastInviteDay = null;
  return s;
}
// Accept only the fields we use; anything without an id and a handle is dropped.
export function sanitizePros(list) {
  if (!Array.isArray(list)) return [];
  const out = []; const seen = new Set();
  for (const p of list) {
    if (!p || typeof p !== 'object') continue;
    const id = String(p.id || '').slice(0, 80); const handle = String(p.handle || p.name || '').slice(0, 40);
    if (!id || !handle || seen.has(id)) continue; seen.add(id);
    const ovr = p.ovr == null || p.ovr === '' ? NaN : Number(p.ovr); out.push({ id, handle, region: p.region ? String(p.region).slice(0, 12) : null, ovr: Number.isFinite(ovr) ? Math.max(1, Math.min(99, Math.round(ovr))) : null });
    if (out.length >= MAX_PROS) break;
  }
  return out;
}
export function squadFormats() { return Object.keys(FORMATS).filter((f) => FORMATS[f] > 1 && FORMATS[f] - 1 <= SQUAD_MAX); }
function expire(s) { s.squad.invites = s.squad.invites.filter((i) => i.expires >= s.day); }

// New requests once a week. More followers and reputation bring more requests.
export function generateInvites(state, pros, playerOvr) {
  const s = ensureSquad(clone(state)); expire(s);
  const list = sanitizePros(pros);
  if (!list.length) return { state: s, added: 0, empty: true };
  const q = s.squad;
  if (q.lastInviteDay != null && s.day - q.lastInviteDay < INVITE_EVERY) return { state: s, added: 0, empty: false, nextDay: q.lastInviteDay + INVITE_EVERY };
  const p = s.player; const taken = new Set([...q.members.map((m) => m.proId), ...q.invites.map((i) => i.proId), ...q.declined]);
  const me = Number(playerOvr) || 60;
  const pool = list.filter((x) => !taken.has(x.id) && (x.ovr == null || Math.abs(x.ovr - me) <= 14));
  const r = makeRng(hashSeed(`${s.seed}:squad:${s.day}`)); const rng = () => r.next();
  pool.sort((a, b) => ((b.region === p.region) - (a.region === p.region)) || (rng() - 0.5));
  const want = Math.min(MAX_PENDING - q.invites.length, 1 + (p.reputation >= 30 ? 1 : 0) + (p.followers >= 5000 ? 1 : 0));
  let added = 0;
  for (const x of pool.slice(0, Math.max(0, want))) {
    const format = q.members.length >= 1 || rng() < 0.4 ? 'trio' : 'duo';
    q.invites.push({ id: `inv-${s.day}-${x.id}`, proId: x.id, handle: x.handle, region: x.region, ovr: x.ovr, format, day: s.day, expires: s.day + INVITE_DAYS });
    added++;
  }
  q.lastInviteDay = s.day;
  return { state: s, added, empty: false };
}

export function respondInvite(state, inviteId, accept) {
  const s = ensureSquad(clone(state)); expire(s);
  const q = s.squad; const inv = q.invites.find((i) => i.id === inviteId);
  if (!inv) return { error: 'That request has expired' };
  if (accept && q.members.length >= SQUAD_MAX) return { error: 'Your squad is full. Leave someone first.' };
  q.invites = q.invites.filter((i) => i.id !== inviteId);
  if (!accept) { q.declined.push(inv.proId); return { state: s }; }
  q.members.push({ proId: inv.proId, handle: inv.handle, region: inv.region, ovr: inv.ovr, since: s.day });
  // A squad practises together: if the player trains alone, switch the training partner to zone wars.
  if (!s.life || !s.life.partner) { const r = setPlan(s, { partner: 'zoneWars' }); if (!r.error && r.state) return { state: r.state, partnerSet: true }; }
  return { state: s };
}
export function leaveSquad(state, proId) {
  const s = ensureSquad(clone(state));
  const before = s.squad.members.length;
  s.squad.members = s.squad.members.filter((m) => m.proId !== proId);
  if (s.squad.members.length === before) return { error: 'Not in your squad' };
  return { state: s };
}
// Teammates for an event of `size`: squad members first (their dataset OVR), generic fill after.
export function squadMates(s, size, lobby) {
  const members = (s.squad && Array.isArray(s.squad.members)) ? s.squad.members : [];
  return Array.from({ length: Math.max(0, size - 1) }, (_, i) => {
    const m = members[i];
    return m ? { handle: m.handle, ovr: Math.min(99, m.ovr != null ? m.ovr : Math.round(lobby + 1)), proId: m.proId } : { handle: `Teammate ${i + 1}`, ovr: Math.round(lobby + 1), generic: true };
  });
}
