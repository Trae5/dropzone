// Build D: Career Store. Pure rules, no storage. One wallet + one inventory per career, kept in state.store,
// and every money move goes through ONE transaction list (state.store.tx) with idempotency keys in the existing
// career ledger (state.ledger['store:<key>']). A double click or a resent request never charges twice.
//
// Balances (spec "Economy"): career money is player.balance (the spending money events/streams/job already pay);
// V-Bucks are a separate, simulated-only balance in state.store.wallet.vbucks; career earnings come from results
// (stats), sponsorship income is not built yet. Every change to money or V-Bucks made by the Store is a row in tx.
//
// Gear and device upgrades are capped career-layer modifiers: they set player.gear.ovrBonus, which
// engine/match.js effectiveOVR already adds. sim/engine.js and sim/config.js are never touched. With nothing
// equipped player.gear is absent, so calibration (node test/engine_calibration.mjs) is unchanged.
import { REGIONS } from './config.js';

export const STORE_VERSION = 1;
// GEAR_CAP: the most OVR all equipped gear + device upgrades together can add on match day. A tier-3 setup in every
// slot adds up to well over this; the cap keeps it to a small edge (about one rank in a 100-player lobby), never a win.
export const GEAR_CAP = 2;
export const DEVICE_CAP = 1; // device upgrades alone are capped lower; they count inside GEAR_CAP too
export const REFUND_DAYS = 1; // refunds allowed on the purchase day and the next day
export const MOVE_FEE = 500; // simulated relocation fee (career money)
export const MOVE_DAYS = 2; // days the move takes; you cannot move twice in one season
export const TX_KEEP = 300; // newest transactions kept in the save (the ledger keys stay forever)
export const CURRENCIES = { money: 'Career money', vbucks: 'V-Bucks (simulated)' };
export const REGION_LIST = Object.entries(REGIONS).map(([id, label]) => ({ id, label }));

export const STORE_TABS = [
  { id: 'shop', label: 'Item Shop' }, { id: 'gear', label: 'Gear' }, { id: 'locker', label: 'Locker' },
  { id: 'device', label: 'Device' }, { id: 'move', label: 'Move' },
];
export const SHOP_SECTIONS = ['featured', 'daily', 'outfit', 'pickaxe', 'backbling', 'glider', 'emote', 'wrap', 'bundle', 'historical'];
export const LOCKER_SLOTS = ['outfit', 'backbling', 'pickaxe', 'glider', 'contrail', 'emote', 'wrap', 'loadingscreen', 'banner'];
export const RARITIES = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic', 'icon', 'gaming legends', 'series', 'unknown'];

// Gear: original generic DropZone items (no real brands or products until a researcher verifies them).
// input: which control device the slot helps ('pc' = keyboard & mouse, 'controller', 'any').
const GEAR_SLOTS = [
  { slot: 'keyboard', label: 'Keyboard', input: 'pc', bonus: [0, 0.3, 0.5] },
  { slot: 'mouse', label: 'Mouse', input: 'pc', bonus: [0, 0.3, 0.5] },
  { slot: 'mousepad', label: 'Mousepad', input: 'pc', bonus: [0, 0.1, 0.2] },
  { slot: 'controller', label: 'Controller', input: 'controller', bonus: [0, 0.4, 0.7] },
  { slot: 'headset', label: 'Headset', input: 'any', bonus: [0, 0.2, 0.4] },
  { slot: 'monitor', label: 'Monitor', input: 'any', bonus: [0, 0.2, 0.4] },
  { slot: 'chair', label: 'Chair', input: 'any', bonus: [0, 0.1, 0.2] },
  { slot: 'microphone', label: 'Microphone', input: 'any', bonus: [0, 0.05, 0.1] },
];
const TIER_NAMES = ['Starter', 'Pro', 'Elite'];
const GEAR_PRICE = [150, 900, 2400];
export const GEAR_CATALOG = GEAR_SLOTS.flatMap((g) => [1, 2, 3].map((t) => ({
  id: `gear:${g.slot}:${t}`, kind: 'gear', slot: g.slot, slotLabel: g.label, tier: t, input: g.input,
  name: `${TIER_NAMES[t - 1]} ${g.label.toLowerCase()}`, brand: null, product: null,
  price: GEAR_PRICE[t - 1], currency: 'money', ovrBonus: g.bonus[t - 1],
  description: `${TIER_NAMES[t - 1]}-tier ${g.label.toLowerCase()}. Original DropZone item; real brands and products are not verified yet.`,
})));

// Device upgrades (spec: Gaming PC, Monitor, Internet, Controller, Console, Display). Tier 1 is what you start with.
const DEVICE_SLOTS = [
  { slot: 'pc', label: 'Gaming PC', input: 'pc', bonus: [0, 0.25, 0.4], affects: 'consistency' },
  { slot: 'monitor', label: 'Monitor', input: 'any', bonus: [0, 0.15, 0.25], affects: 'input' },
  { slot: 'internet', label: 'Internet', input: 'any', bonus: [0, 0.2, 0.35], affects: 'connection' },
  { slot: 'controller', label: 'Controller', input: 'controller', bonus: [0, 0.2, 0.35], affects: 'input' },
  { slot: 'console', label: 'Console', input: 'controller', bonus: [0, 0.25, 0.4], affects: 'consistency' },
  { slot: 'display', label: 'Display', input: 'controller', bonus: [0, 0.15, 0.25], affects: 'input' },
];
const DEVICE_PRICE = [0, 1500, 4000];
export const DEVICE_CATALOG = DEVICE_SLOTS.flatMap((d) => [2, 3].map((t) => ({
  id: `device:${d.slot}:${t}`, kind: 'device', slot: d.slot, slotLabel: d.label, tier: t, input: d.input, affects: d.affects,
  name: `${d.label} tier ${t}`, price: DEVICE_PRICE[t - 1], currency: 'money', ovrBonus: d.bonus[t - 1],
  description: `Tier ${t} ${d.label.toLowerCase()}: a modest ${d.affects} edge. No guaranteed wins.`,
})));
export const DEVICE_SLOT_LIST = DEVICE_SLOTS.map((d) => ({ slot: d.slot, label: d.label, input: d.input, affects: d.affects }));
export const GEAR_SLOT_LIST = GEAR_SLOTS.map((g) => ({ slot: g.slot, label: g.label, input: g.input }));
export const PRIMARY_DEVICES = { pc: 'Keyboard & mouse (PC)', controller: 'Controller', mobile: 'Mobile' };

const BUILTIN = new Map([...GEAR_CATALOG, ...DEVICE_CATALOG].map((i) => [i.id, i]));
export const builtinItem = (id) => BUILTIN.get(id) || null;

// ---------- state ----------
export function emptyStore(player = {}) {
  return {
    v: STORE_VERSION, wallet: { vbucks: 0 }, tx: [], owned: {}, favorites: [],
    equipped: { gear: {}, device: {}, locker: {} },
    primary: PRIMARY_DEVICES[player.device] ? player.device : 'pc',
    region: { current: REGIONS[player.region] ? player.region : 'NAC', movedSeason: null, arrivesDay: null, history: [] },
    lastRefreshDay: null,
  };
}
// Old saves have no store: add one (idempotent). Nothing else in the save changes.
export function ensureStore(s) {
  if (!s || typeof s !== 'object') return s;
  if (!s.ledger || typeof s.ledger !== 'object') s.ledger = {};
  const st = s.store && typeof s.store === 'object' ? s.store : null;
  if (!st) { s.store = emptyStore(s.player || {}); return s; }
  const d = emptyStore(s.player || {});
  for (const k of Object.keys(d)) if (st[k] === undefined) st[k] = d[k];
  for (const k of ['gear', 'device', 'locker']) if (!st.equipped[k]) st.equipped[k] = {};
  if (!Array.isArray(st.tx)) st.tx = [];
  if (!st.wallet || typeof st.wallet.vbucks !== 'number') st.wallet = { vbucks: 0 };
  return s;
}
// Read-only view for a save that may predate the store (the UI never mutates the save).
export const storeOf = (s) => (s && s.store) || emptyStore((s && s.player) || {});

const clone = (x) => JSON.parse(JSON.stringify(x));
const KEY_RE = /^[A-Za-z0-9:_-]{6,80}$/;

function balanceOf(s, currency) { return currency === 'vbucks' ? s.store.wallet.vbucks : Number(s.player.balance) || 0; }
function moveMoney(s, currency, delta) {
  if (currency === 'vbucks') s.store.wallet.vbucks = Math.round(s.store.wallet.vbucks + delta);
  else s.player.balance = Math.round((Number(s.player.balance) || 0) + delta);
}
// THE ledger write. Returns { state, tx } or { error }. A key seen before returns the original tx, unchanged state.
export function ledgerAdd(state, { key, kind, currency, amount, itemId = null, note = '' }) {
  if (!KEY_RE.test(String(key || ''))) return { error: 'Missing request key' };
  if (!CURRENCIES[currency]) return { error: 'Unknown currency' };
  const s = ensureStore(clone(state));
  const lk = `store:${key}`;
  if (s.ledger[lk]) return { state, tx: s.store.tx.find((t) => t.key === key) || null, repeat: true };
  if (amount < 0 && balanceOf(s, currency) + amount < 0) return { error: `Not enough ${CURRENCIES[currency]}` };
  moveMoney(s, currency, amount);
  const tx = { id: `tx${(s.store.tx[0] ? Number(String(s.store.tx[0].id).slice(2)) || 0 : 0) + 1}`, key, kind, currency, amount: Math.round(amount), itemId, note, day: s.day, season: s.season, year: s.year };
  s.store.tx.unshift(tx);
  if (s.store.tx.length > TX_KEEP) s.store.tx.length = TX_KEEP;
  s.ledger[lk] = { day: s.day, season: s.season };
  return { state: s, tx };
}

// item: a builtin id, or a verified shop item resolved by the caller (never trusted from the client).
export function buyItem(state, { key, item }) {
  if (!item || !item.id) return { error: 'That item is not in the store' };
  if (item.price == null || item.price === '' || !(Number(item.price) >= 0) || !CURRENCIES[item.currency]) return { error: 'This item has no verified price yet' };
  const cur = storeOf(state);
  if (state.ledger && state.ledger[`store:${key}`]) return { state, repeat: true };
  if (cur.owned[item.id]) return { error: 'You already own this' };
  if (item.kind === 'device') {
    const have = deviceTier(state, item.slot);
    if (item.tier <= have) return { error: 'You already have this tier or better' };
  }
  const r = ledgerAdd(state, { key, kind: 'buy', currency: item.currency, amount: -Number(item.price), itemId: item.id, note: item.name });
  if (r.error || r.repeat) return r;
  const s = r.state;
  s.store.owned[item.id] = { day: s.day, season: s.season, source: 'store', price: Number(item.price), currency: item.currency, txId: r.tx.id, kind: item.kind, slot: item.slot || null, name: item.name || item.id };
  if (item.kind === 'gear' && !s.store.equipped.gear[item.slot]) s.store.equipped.gear[item.slot] = item.id;
  if (item.kind === 'device') s.store.equipped.device[item.slot] = item.id; // a device upgrade replaces the old tier
  return { state: applyGear(s), tx: r.tx };
}

export function refund(state, { key, txId }) {
  const cur = storeOf(state);
  const t = cur.tx.find((x) => x.id === txId && x.kind === 'buy');
  if (!t) return { error: 'Purchase not found' };
  if (cur.tx.some((x) => x.kind === 'refund' && x.refundOf === txId)) return { error: 'Already refunded' };
  if ((state.season !== t.season) || state.day - t.day > REFUND_DAYS) return { error: `Refunds are only possible within ${REFUND_DAYS} day of buying` };
  const r = ledgerAdd(state, { key, kind: 'refund', currency: t.currency, amount: -t.amount, itemId: t.itemId, note: `Refund: ${t.note}` });
  if (r.error || r.repeat) return r;
  const s = r.state; s.store.tx[0].refundOf = txId;
  delete s.store.owned[t.itemId];
  for (const k of ['gear', 'device', 'locker']) for (const [slot, v] of Object.entries(s.store.equipped[k])) if (v === t.itemId) delete s.store.equipped[k][slot];
  s.store.favorites = s.store.favorites.filter((x) => x !== t.itemId);
  return { state: applyGear(s), tx: s.store.tx[0] };
}

export function equip(state, { itemId, unequip = false }) {
  const s = ensureStore(clone(state));
  const own = s.store.owned[itemId];
  if (!own) return { error: 'You do not own this' };
  const group = own.kind === 'gear' ? 'gear' : own.kind === 'device' ? 'device' : 'locker';
  const slot = own.slot || 'misc';
  if (group === 'device') return { error: 'Device upgrades are always on' };
  if (unequip) { if (s.store.equipped[group][slot] === itemId) delete s.store.equipped[group][slot]; }
  else s.store.equipped[group][slot] = itemId;
  return { state: applyGear(s) };
}
export function toggleFavorite(state, { itemId }) {
  const s = ensureStore(clone(state));
  if (!s.store.owned[itemId]) return { error: 'You do not own this' };
  const f = s.store.favorites; const i = f.indexOf(itemId);
  if (i >= 0) f.splice(i, 1); else f.push(itemId);
  return { state: s };
}
export function setPrimary(state, { device }) {
  if (!PRIMARY_DEVICES[device]) return { error: 'Pick a device' };
  const s = ensureStore(clone(state)); s.store.primary = device;
  return { state: applyGear(s) };
}

export function moveEligibility(state, regionId) {
  const st = storeOf(state);
  if (!REGIONS[regionId]) return { ok: false, reason: 'Pick a region' };
  if (regionId === st.region.current) return { ok: false, reason: 'You already play here' };
  if (st.region.movedSeason === state.season) return { ok: false, reason: 'You already moved this season' };
  if (state.pending) return { ok: false, reason: 'Finish the match in progress first' };
  if ((state.calendar || []).some((e) => e.registered && e.status !== 'done' && e.day <= state.day + MOVE_DAYS)) return { ok: false, reason: `Unregister from events in the next ${MOVE_DAYS} days first` };
  if ((Number(state.player && state.player.balance) || 0) < MOVE_FEE) return { ok: false, reason: 'Not enough career money for the fee' };
  return { ok: true, reason: '' };
}
export function moveRegion(state, { key, regionId }) {
  if (state.ledger && state.ledger[`store:${key}`]) return { state, repeat: true };
  const el = moveEligibility(state, regionId);
  if (!el.ok) return { error: el.reason };
  const r = ledgerAdd(state, { key, kind: 'move', currency: 'money', amount: -MOVE_FEE, note: `Move to ${REGIONS[regionId]}` });
  if (r.error || r.repeat) return r;
  const s = r.state; const rg = s.store.region;
  rg.history.unshift({ from: rg.current, to: regionId, day: s.day, season: s.season, txId: r.tx.id });
  rg.current = regionId; rg.movedSeason = s.season; rg.arrivesDay = s.day + MOVE_DAYS;
  s.player.region = regionId; // ping is not re-measured: the profile keeps its old ping until real ping data exists
  return { state: s, tx: r.tx };
}

// ---------- gear math ----------
export function deviceTier(state, slot) {
  const id = storeOf(state).equipped.device[slot];
  const it = id && builtinItem(id);
  return it ? it.tier : 1;
}
const fits = (input, primary) => input === 'any' || input === primary;
export function gearBreakdown(state) {
  const st = storeOf(state); const primary = st.primary;
  const gear = Object.values(st.equipped.gear).map(builtinItem).filter(Boolean).filter((i) => fits(i.input, primary));
  const dev = Object.values(st.equipped.device).map(builtinItem).filter(Boolean).filter((i) => fits(i.input, primary));
  const gearSum = gear.reduce((a, i) => a + i.ovrBonus, 0);
  const devSum = Math.min(DEVICE_CAP, dev.reduce((a, i) => a + i.ovrBonus, 0));
  const raw = gearSum + devSum;
  return { gear: round2(gearSum), device: round2(devSum), raw: round2(raw), total: round2(Math.min(GEAR_CAP, raw)), cap: GEAR_CAP, capped: raw > GEAR_CAP };
}
const round2 = (x) => Math.round(x * 100) / 100;
// Writes the capped bonus where effectiveOVR reads it. Zero bonus removes the field (identical to a gear-free save).
export function applyGear(s) {
  if (!s || !s.player) return s;
  const b = gearBreakdown(s);
  if (b.total > 0) s.player.gear = { ovrBonus: b.total, cap: GEAR_CAP };
  else delete s.player.gear;
  return s;
}

// ---------- Locker <-> tournament rewards ----------
// tournaments: normalized history list (each may carry cosmeticRewards: [{name, kind}]). Only verified rows exist.
const norm = (x) => String(x || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export function rewardIndex(tournaments) {
  const idx = new Map();
  for (const t of tournaments || []) for (const c of (t && (t.cosmeticRewards || t.cosmetic_rewards)) || []) {
    const k = norm(c && c.name); if (!k) continue;
    if (!idx.has(k)) idx.set(k, []);
    idx.get(k).push({ id: t.id, name: t.name, year: t.year != null ? t.year : null, kind: c.kind || null });
  }
  return idx;
}
export const rewardsFor = (idx, item) => (idx && item ? idx.get(norm(item.name)) || [] : []);
export function rewardCount(tournaments) { let n = 0; for (const t of tournaments || []) n += ((t && (t.cosmeticRewards || t.cosmetic_rewards)) || []).length; return n; }

// Daily refresh: the shop's rotation day is the career day; the UI shows how long until the next one.
export const refreshInfo = (state) => ({ day: state.day, nextInDays: 1 });

// Summary of balances for the Store header.
export function walletView(state) {
  const st = storeOf(state);
  const earnings = state.stats && typeof state.stats.earnings === 'number' ? state.stats.earnings : null;
  return { money: Number(state.player && state.player.balance) || 0, vbucks: st.wallet.vbucks, earnings, sponsorship: null, region: st.region.current, season: state.season, year: state.year };
}
