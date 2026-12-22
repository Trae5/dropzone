// Co-op careers and "vs a friend" (Build S). No server: everything travels in short codes the players
// share themselves (text, Discord, anything).
//  - A LOBBY code carries the shared start: mode, team size, starting year and a shared seed. Every career
//    made from the same lobby gets the same seed, so they share the same calendar AND the same opponent
//    fields and match luck for each event: a fair "same start".
//  - A CARD code is a snapshot of one career (nickname, OVR, division, results). In co-op you add a friend's
//    card as a named teammate; in "vs a friend" you paste cards onto your lobby's local standings board.
// Limit (by design, no backend): nothing syncs live. Friends trade fresh card codes to update each other.
import { hashSeed } from '../sim/rng.js';

export const COOP_MODES = {
  duo: { label: 'Co-op duo', size: 2, coop: true, blurb: 'Two friends, one calendar, teammates in duo events.' },
  trio: { label: 'Co-op trio', size: 3, coop: true, blurb: 'Three friends, one calendar, teammates in trio events.' },
  versus: { label: 'Vs a friend', size: 1, coop: false, blurb: 'Each plays their own career from the same start. Compare as you go.' },
};
const MAX_CODE = 600;

function b64e(str) {
  const bytes = new TextEncoder().encode(str); let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function b64d(s) {
  const bin = atob(String(s).replace(/-/g, '+').replace(/_/g, '/'));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}
const sum = (s) => (hashSeed(`dzcoop|${s}`) >>> 0).toString(36).slice(0, 4).padStart(4, '0');
function pack(prefix, obj) { const body = b64e(JSON.stringify(obj)); return `${prefix}-${body}.${sum(body)}`; }
function unpack(prefix, code) {
  const c = String(code || '').trim().replace(/\s+/g, '');
  if (!c || c.length > MAX_CODE) return null;
  const m = c.match(new RegExp(`^${prefix}-([A-Za-z0-9_-]+)\\.([a-z0-9]{4})$`));
  if (!m || sum(m[1]) !== m[2]) return null;
  try { const o = JSON.parse(b64d(m[1])); return o && typeof o === 'object' ? o : null; } catch { return null; }
}
const clean = (s, n) => String(s == null ? '' : s).replace(/[<>]/g, '').trim().slice(0, n);
const num = (v, lo, hi) => { const n = Number(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : null; };

// ---------- lobby ----------
export function newLobbySeed(rand = Math.random) { let s = ''; for (let i = 0; i < 10; i++) s += 'abcdefghjkmnpqrstuvwxyz23456789'[Math.floor(rand() * 31)]; return s; }
export function makeLobby({ mode, year, host, seed }) {
  if (!COOP_MODES[mode]) throw new Error('Pick a lobby type');
  const y = num(year, 2017, 2100); if (y == null) throw new Error('Pick a starting year');
  return pack('DZL', { v: 1, m: mode, y: Math.round(y), s: seed || newLobbySeed(), h: clean(host, 24) });
}
// Returns { code, mode, size, year, seed, host, label } or null when the code is wrong.
export function readLobby(code) {
  const o = unpack('DZL', code);
  if (!o || o.v !== 1 || !COOP_MODES[o.m] || !/^[a-z0-9]{6,16}$/.test(String(o.s || ''))) return null;
  const year = num(o.y, 2017, 2100); if (year == null) return null;
  return { code: String(code).trim().replace(/\s+/g, ''), mode: o.m, size: COOP_MODES[o.m].size, year: Math.round(year), seed: o.s, host: clean(o.h, 24), label: COOP_MODES[o.m].label };
}
export const lobbyCareerSeed = (lobby) => `lobby:${lobby.seed}`;
export function coopInfo(lobby) { return { code: lobby.code, mode: lobby.mode, size: lobby.size, year: lobby.year, seed: lobby.seed, host: lobby.host }; }

// ---------- career card ----------
export function makeCard(state, ovr) {
  const p = state.player || {}; const st = state.stats || {}; const lobby = state.coop || null;
  return pack('DZC', {
    v: 1, l: lobby ? lobby.seed : null, n: clean(p.nickname, 24), r: clean(p.region, 8), o: Math.round(num(ovr, 0, 99) || 0),
    dv: num(p.division, 1, 5), cr: Math.round(num(p.cr, -9999, 99999) || 0), d: Math.round(num(state.day, 0, 99999) || 0), se: Math.round(num(state.season, 1, 999) || 1),
    ev: st.events || 0, w: st.wins || 0, t: st.top10 || 0, e: Math.round(st.earnings || 0), b: st.bestPlace == null ? null : st.bestPlace,
  });
}
export function readCard(code) {
  const o = unpack('DZC', code);
  if (!o || o.v !== 1) return null;
  const nickname = clean(o.n, 24); if (!nickname) return null;
  return {
    code: String(code).trim().replace(/\s+/g, ''), lobbySeed: o.l && /^[a-z0-9]{6,16}$/.test(o.l) ? o.l : null, nickname, region: clean(o.r, 8) || null,
    ovr: Math.round(num(o.o, 1, 99) || 1), division: num(o.dv, 1, 5) || 5, cr: Math.round(num(o.cr, -9999, 99999) || 0), day: Math.round(num(o.d, 0, 99999) || 0),
    season: Math.round(num(o.se, 1, 999) || 1), events: Math.round(num(o.ev, 0, 99999) || 0), wins: Math.round(num(o.w, 0, 99999) || 0),
    top10: Math.round(num(o.t, 0, 99999) || 0), earnings: Math.round(num(o.e, 0, 1e9) || 0), bestPlace: o.b == null ? null : Math.round(num(o.b, 1, 999) || 1),
  };
}
export const friendId = (nickname) => `friend:${String(nickname).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 30) || 'x'}`;

// Add (or refresh) a friend from the same co-op lobby as a named teammate. Returns { state } or { error }.
export function addFriendMate(state, code, maxMates) {
  const lobby = state.coop; if (!lobby || !COOP_MODES[lobby.mode] || !COOP_MODES[lobby.mode].coop) return { error: 'This career is not in a co-op lobby.' };
  const card = readCard(code); if (!card) return { error: 'That card code is not valid. Ask your friend to copy it again.' };
  if (card.lobbySeed !== lobby.seed) return { error: 'That card is from a different lobby.' };
  if (card.nickname.toLowerCase() === String(state.player.nickname || '').toLowerCase()) return { error: 'That is your own card.' };
  const s = JSON.parse(JSON.stringify(state));
  if (!s.squad || typeof s.squad !== 'object') s.squad = {};
  const q = s.squad; if (!Array.isArray(q.members)) q.members = [];
  if (!Array.isArray(q.invites)) q.invites = []; if (!Array.isArray(q.declined)) q.declined = [];
  const id = friendId(card.nickname); const room = Math.min(maxMates, lobby.size - 1);
  const have = q.members.find((m) => m.proId === id);
  if (have) { have.ovr = card.ovr; have.region = card.region; have.handle = card.nickname; have.friend = true; have.cardDay = card.day; return { state: s, updated: true }; }
  if (q.members.filter((m) => m.friend).length >= room) return { error: `Your ${lobby.mode} is full. Remove a friend first.` };
  if (q.members.length >= maxMates) return { error: 'Your squad is full. Leave a teammate first.' };
  q.members.push({ proId: id, handle: card.nickname, region: card.region, ovr: card.ovr, since: s.day, friend: true, cardDay: card.day });
  return { state: s, added: true };
}

// Standings for a lobby board: me + pasted friend cards, best first (division, then CR, then earnings).
export function standings(rows) {
  return rows.slice().sort((a, b) => (a.division - b.division) || (b.cr - a.cr) || (b.earnings - a.earnings) || a.nickname.localeCompare(b.nickname));
}
