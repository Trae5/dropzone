// Build V2: DropZone Season Pass. DropZone's own progression track (original rewards, not any game's pass).
// One pass per career season (56 days). Pass XP = career XP earned since the season began, so it rises with
// everything that already gives XP (events, training, first steps). 30 tiers, 300 XP each (a full season of play fills about 25). The free track is
// always open; the Premium track costs simulated V-Bucks once per season. Every claim goes through the store
// ledger with an idempotency key, so a double click never pays twice.
import { ensureStore, ledgerAdd } from './store.js';

export const PASS_TIERS = 30;
export const PASS_XP_PER_TIER = 300;
export const PASS_PREMIUM_COST = 950; // simulated V-Bucks

// Original rewards. kind: money (career money), vbucks (simulated), look (a Locker item id from engine/locker.js).
function rewardFor(tier, premium) {
  if (!premium) {
    if (tier % 10 === 0) return { kind: 'money', amount: 500, label: '$500 career money' };
    if (tier % 5 === 0) return { kind: 'vbucks', amount: 100, label: '100 V-Bucks (simulated)' };
    return { kind: 'money', amount: 50, label: '$50 career money' };
  }
  const LOOKS = { 5: 'pass-o-volt', 12: 'pass-h-antenna', 18: 'pass-b-jet', 24: 'pass-p-spin', 30: 'pass-o-apex' };
  if (LOOKS[tier]) return { kind: 'look', itemId: LOOKS[tier], label: 'Locker item' };
  if (tier % 4 === 0) return { kind: 'vbucks', amount: 150, label: '150 V-Bucks (simulated)' };
  return { kind: 'money', amount: 120, label: '$120 career money' };
}
export const PASS_TRACK = Array.from({ length: PASS_TIERS }, (_, i) => ({ tier: i + 1, free: rewardFor(i + 1, false), premium: rewardFor(i + 1, true) }));

export function ensurePass(s) {
  const season = Number(s.season) || 1;
  if (!s.pass || s.pass.season !== season) s.pass = { season, startXp: season === 1 ? 0 : Number(s.player && s.player.xp) || 0, premium: false, claimed: [] };
  if (!Array.isArray(s.pass.claimed)) s.pass.claimed = [];
  return s.pass;
}
export function passView(s) {
  const p = s && s.pass && s.pass.season === s.season ? s.pass : { season: s.season, startXp: Number(s.season) === 1 ? 0 : Number(s.player && s.player.xp) || 0, premium: false, claimed: [] };
  const xp = Math.max(0, (Number(s.player && s.player.xp) || 0) - p.startXp);
  const tier = Math.min(PASS_TIERS, Math.floor(xp / PASS_XP_PER_TIER));
  return { ...p, xp, tier, toNext: tier >= PASS_TIERS ? 0 : PASS_XP_PER_TIER - (xp % PASS_XP_PER_TIER) };
}
// Items owned through the pass (for Locker unlocks).
export function passItems(s) {
  const all = (s && s.passOwned) || [];
  return Array.isArray(all) ? all : [];
}

const clone = (x) => JSON.parse(JSON.stringify(x));
export function buyPremium(state, { key }) {
  const v = passView(state); if (v.premium) return { error: 'Premium is already on for this season' };
  const r = ledgerAdd(state, { key, kind: 'pass', currency: 'vbucks', amount: -PASS_PREMIUM_COST, note: `Season Pass premium, season ${state.season}` });
  if (r.error || r.repeat) return r;
  const s = r.state; ensurePass(s).premium = true; return { state: s, tx: r.tx };
}
export function claimTier(state, { key, tier, track }) {
  const t = Number(tier); const tr = track === 'premium' ? 'premium' : 'free';
  const v = passView(state);
  if (!Number.isInteger(t) || t < 1 || t > PASS_TIERS) return { error: 'Unknown tier' };
  if (t > v.tier) return { error: `Reach tier ${t} first` };
  if (tr === 'premium' && !v.premium) return { error: 'Turn on Premium first' };
  const id = `${tr}:${t}`; if (v.claimed.includes(id)) return { error: 'Already claimed' };
  const rw = PASS_TRACK[t - 1][tr];
  let s = ensureStore(clone(state)); ensurePass(s); let tx = null;
  if (rw.kind === 'money' || rw.kind === 'vbucks') {
    const r = ledgerAdd(s, { key, kind: 'pass', currency: rw.kind === 'money' ? 'money' : 'vbucks', amount: rw.amount, note: `Season Pass tier ${t} (${tr})` });
    if (r.error) return r; if (r.repeat) return r; s = r.state; tx = r.tx; ensurePass(s);
  } else if (rw.kind === 'look') {
    s.passOwned = [...new Set([...(s.passOwned || []), rw.itemId])];
  }
  s.pass.claimed = [...s.pass.claimed, id];
  return { state: s, tx };
}
