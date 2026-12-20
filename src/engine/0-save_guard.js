// Build F: save/load validation pass. Runs on every career load (after migrateState). A healthy save is returned
// untouched (same object, nothing written). A damaged save (bad numbers, a list that is not a list, a broken
// Store/Social/Club block) is repaired on a copy with the smallest safe fix, and every fix is written into
// state.saveRepairs so it is visible and honest. Nothing is invented: broken values fall back to 0 / empty lists /
// the clamped range, and broken optional blocks are dropped so the existing ensure* helpers rebuild them empty.
// A save with no player at all cannot be repaired and is reported as fatal (the service answers 422 CORRUPT).
import { ATTR_KEYS } from './config.js';

export const MAX_REPAIR_LOG = 5;
const LISTS = ['history', 'results', 'calendar', 'seasons', 'news', 'log', 'divisionHistory'];
const BLOCKS = ['store', 'social', 'club', 'life'];
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const fin = (v) => typeof v === 'number' && Number.isFinite(v);

// Cheap structural check, usable without repairing (e.g. before showing a backup). Returns a list of problems.
export function checkState(state) {
  if (!isObj(state)) return ['Save is not an object'];
  if (!isObj(state.player)) return ['Save has no player'];
  const out = [];
  const p = state.player;
  if (p.balance !== undefined && !fin(p.balance)) out.push('Career money was not a number; set to 0');
  if (p.balance !== undefined && fin(p.balance) && p.balance < 0) out.push('Career money was negative; set to 0');
  if (p.attributes !== undefined && !isObj(p.attributes)) out.push('Player attributes were missing; rebuilt from defaults');
  else if (isObj(p.attributes)) {
    for (const k of Object.keys(p.attributes)) {
      const v = p.attributes[k];
      if (!fin(v)) out.push(`Attribute ${k} was not a number; repaired`);
      else if (v < 0 || v > 99) out.push(`Attribute ${k} was out of range; clamped`);
    }
  }
  if (state.day !== undefined && (!fin(state.day) || state.day < 0)) out.push('Day counter was invalid; set to 0');
  if (state.season !== undefined && (!fin(state.season) || state.season < 1)) out.push('Season was invalid; set to 1');
  for (const k of LISTS) if (state[k] !== undefined && state[k] !== null && !Array.isArray(state[k])) out.push(`${k} was not a list; emptied`);
  if (state.ledger !== undefined && state.ledger !== null && !isObj(state.ledger)) out.push('ledger was not an object; emptied');
  for (const k of BLOCKS) if (state[k] !== undefined && state[k] !== null && !isObj(state[k])) out.push(`${k} block was damaged; rebuilt empty`);
  if (isObj(state.store) && state.store.tx !== undefined && !Array.isArray(state.store.tx)) out.push('Store transaction list was damaged; store rebuilt empty');
  if (isObj(state.club) && state.club.staff !== undefined && !Array.isArray(state.club.staff)) out.push('Club staff list was damaged; club rebuilt empty');
  if (state.pending !== undefined && state.pending !== null && !isObj(state.pending)) out.push('Unfinished match was damaged; cleared');
  return out;
}

// { state, fixes, fatal }. state === input when nothing needed fixing.
export function repairState(state, { day } = {}) {
  const problems = checkState(state);
  if (!isObj(state) || !isObj(state.player)) return { state, fixes: problems, fatal: true };
  if (!problems.length) return { state, fixes: [], fatal: false };
  const s = JSON.parse(JSON.stringify(state, (k, v) => (typeof v === 'number' && !Number.isFinite(v) ? null : v)));
  const p = s.player;
  const raw = state.player;
  if (raw.balance !== undefined && (!fin(raw.balance) || raw.balance < 0)) p.balance = 0;
  if (raw.attributes !== undefined && !isObj(raw.attributes)) p.attributes = Object.fromEntries(ATTR_KEYS.map((k) => [k, 0]));
  else if (isObj(raw.attributes)) {
    const good = Object.values(raw.attributes).filter((v) => fin(v)).map((v) => Math.max(0, Math.min(99, v))).sort((a, b) => a - b);
    const median = good.length ? good[Math.floor(good.length / 2)] : 0; // a broken attribute takes the player's own median, never a made-up value
    for (const k of Object.keys(raw.attributes)) {
      const v = raw.attributes[k];
      p.attributes[k] = fin(v) ? Math.max(0, Math.min(99, v)) : median;
    }
  }
  if (state.day !== undefined && (!fin(state.day) || state.day < 0)) s.day = 0;
  if (state.season !== undefined && (!fin(state.season) || state.season < 1)) s.season = 1;
  for (const k of LISTS) if (state[k] !== undefined && state[k] !== null && !Array.isArray(state[k])) s[k] = [];
  if (state.ledger !== undefined && state.ledger !== null && !isObj(state.ledger)) s.ledger = {};
  for (const k of BLOCKS) if (state[k] !== undefined && state[k] !== null && !isObj(state[k])) delete s[k];
  if (isObj(state.store) && state.store.tx !== undefined && !Array.isArray(state.store.tx)) delete s.store;
  if (isObj(state.club) && state.club.staff !== undefined && !Array.isArray(state.club.staff)) delete s.club;
  if (state.pending !== undefined && state.pending !== null && !isObj(state.pending)) s.pending = null;
  const log = Array.isArray(s.saveRepairs) ? s.saveRepairs : [];
  log.push({ day: fin(day) ? day : (fin(s.day) ? s.day : 0), fixes: problems.slice(0, 20) });
  s.saveRepairs = log.slice(-MAX_REPAIR_LOG);
  return { state: s, fixes: problems, fatal: false };
}
