// Build V: the career Locker. DropZone's OWN avatar ("Runner") and its own original cosmetic items; no game art,
// no real skins. Items unlock by career level, by achievements, or as a "season drop" that only exists once the
// career's in-game date has reached that real season's start (season dates come from data/maps.json).
// Pure rules: the saved look lives in state.player.look and is validated here before it is stored.
import { levelFor } from './career.js';

export const LOOK_SLOTS = [
  { id: 'outfit', label: 'Outfit' }, { id: 'head', label: 'Headgear' }, { id: 'back', label: 'Back' },
  { id: 'pose', label: 'Pose' }, { id: 'trail', label: 'Lobby glow' },
];
export const SKIN_TONES = ['#F3D3B5', '#E0AC86', '#C68B62', '#9A6644', '#6E4630', '#4A2E1F'];

// Outfits are colour sets: [top, trim, legs, shoes].
const O = (id, name, colors, unlock) => ({ id, slot: 'outfit', name, colors, unlock });
const BASE = [
  O('o-rookie', 'Rookie Hoodie', ['#168BFF', '#0A3E7A', '#1C2638', '#E9EEF7'], { type: 'start' }),
  O('o-stealth', 'Night Shift', ['#2A2F3A', '#45B5FF', '#151922', '#3A4150'], { type: 'start' }),
  O('o-citrus', 'Citrus Track', ['#FF9F1C', '#FFF2D6', '#2B2D42', '#FFFFFF'], { type: 'start' }),
  O('o-scrim', 'Scrim Grinder', ['#6C5CE7', '#C3B8FF', '#22213A', '#F0EEFF'], { type: 'level', level: 3 }),
  O('o-arena', 'Arena Climber', ['#00B894', '#C8FFF0', '#103A31', '#EFFFFA'], { type: 'level', level: 6 }),
  O('o-cashcup', 'Cash Cup Kit', ['#F7C948', '#3A2C0B', '#1B1B1B', '#F7C948'], { type: 'level', level: 10 }),
  O('o-lan', 'LAN Day Jersey', ['#E63946', '#F1FAEE', '#1D3557', '#F1FAEE'], { type: 'achievement', any: true, label: 'Earn any achievement' }),
  O('o-champ', 'Champion Coat', ['#FFD166', '#7A4E00', '#2B2118', '#FFF4D6'], { type: 'level', level: 15 }),
];
const HEAD = [
  { id: 'h-none', slot: 'head', name: 'No headgear', shape: 'none', unlock: { type: 'start' } },
  { id: 'h-cap', slot: 'head', name: 'Snapback', shape: 'cap', unlock: { type: 'start' } },
  { id: 'h-beanie', slot: 'head', name: 'Beanie', shape: 'beanie', unlock: { type: 'start' } },
  { id: 'h-phones', slot: 'head', name: 'Studio Headset', shape: 'phones', unlock: { type: 'level', level: 2 } },
  { id: 'h-visor', slot: 'head', name: 'Light Visor', shape: 'visor', unlock: { type: 'level', level: 5 } },
  { id: 'h-crown', slot: 'head', name: 'Winner Halo', shape: 'halo', unlock: { type: 'level', level: 12 } },
];
const BACK = [
  { id: 'b-none', slot: 'back', name: 'Nothing', shape: 'none', unlock: { type: 'start' } },
  { id: 'b-pack', slot: 'back', name: 'Daypack', shape: 'pack', unlock: { type: 'start' } },
  { id: 'b-wings', slot: 'back', name: 'Drop Fins', shape: 'fins', unlock: { type: 'level', level: 4 } },
  { id: 'b-banner', slot: 'back', name: 'Team Flag', shape: 'flag', unlock: { type: 'level', level: 8 } },
];
const POSE = [
  { id: 'p-idle', slot: 'pose', name: 'Ready stance', pose: 'idle', unlock: { type: 'start' } },
  { id: 'p-wave', slot: 'pose', name: 'Wave', pose: 'wave', unlock: { type: 'start' } },
  { id: 'p-cross', slot: 'pose', name: 'Arms crossed', pose: 'cross', unlock: { type: 'level', level: 2 } },
  { id: 'p-flex', slot: 'pose', name: 'Victory', pose: 'flex', unlock: { type: 'level', level: 7 } },
];
const TRAIL = [
  { id: 't-season', slot: 'trail', name: 'Season colour', glow: null, unlock: { type: 'start' } },
  { id: 't-ice', slot: 'trail', name: 'Ice glow', glow: '#9FE7FF', unlock: { type: 'level', level: 3 } },
  { id: 't-ember', slot: 'trail', name: 'Ember glow', glow: '#FF7A3D', unlock: { type: 'level', level: 9 } },
];
// Season Pass items (Build V2): original DropZone designs, owned once claimed from the Pass.
const PASS = [
  O('pass-o-volt', 'Volt Runner', ['#2EE6A6', '#063B2A', '#122129', '#D9FFF1'], { type: 'pass' }),
  O('pass-o-apex', 'Apex Shell', ['#F5F7FF', '#7B61FF', '#1A1730', '#7B61FF'], { type: 'pass' }),
  { id: 'pass-h-antenna', slot: 'head', name: 'Signal Antenna', shape: 'antenna', unlock: { type: 'pass' } },
  { id: 'pass-b-jet', slot: 'back', name: 'Mini Jets', shape: 'jets', unlock: { type: 'pass' } },
  { id: 'pass-p-spin', slot: 'pose', name: 'Spin Ready', pose: 'spin', unlock: { type: 'pass' } },
];
export const DEFAULT_LOOK = { tone: 1, outfit: 'o-rookie', head: 'h-cap', back: 'b-pack', pose: 'p-idle', trail: 't-season', tint: null };

// Season drops: one original outfit per real season (from maps.json), coloured from a fixed set by order.
const DROP_COLORS = [
  ['#3FA7D6', '#0B2E4F', '#1A2433', '#E9F6FF'], ['#F25F5C', '#3B0D0C', '#242038', '#FFE8E8'], ['#7DCE82', '#123B16', '#1E2B20', '#F0FFF1'],
  ['#B388EB', '#2E1550', '#1F1A2E', '#F6EEFF'], ['#F4A259', '#4A2405', '#26211B', '#FFF1E3'], ['#5BC0EB', '#06344A', '#14212B', '#E8F8FF'],
  ['#E56399', '#4A0B26', '#1E1A24', '#FFE6F1'], ['#C5D86D', '#3A4206', '#22261A', '#FBFFE6'],
];
export function seasonDrops(seasons) {
  return (seasons || []).map((se, i) => ({ id: `d-${se.id}`, slot: 'outfit', name: `Drop Suit · ${short(se)}`, colors: DROP_COLORS[i % DROP_COLORS.length],
    unlock: { type: 'season', seasonId: se.id, start: se.start, label: `Out from ${se.start}` }, seasonId: se.id }));
}
const short = (se) => (se.chapter === 'Infinite' ? `Inf S${se.season}` : `C${se.chapter}${/^\d+$/.test(String(se.season)) ? 'S' + se.season : ' ' + se.season}`);

export function lockerCatalog(seasons) { return [...BASE, ...seasonDrops(seasons), ...HEAD, ...BACK, ...POSE, ...TRAIL, ...PASS]; }
export function itemById(seasons, id) { return lockerCatalog(seasons).find((x) => x.id === id) || null; }

// Is an item unlocked for this career on this in-game date?
export function unlockState(state, item, isoDate) {
  const p = (state && state.player) || {}; const u = item.unlock || { type: 'start' };
  if (u.type === 'start') return { ok: true };
  if (u.type === 'level') { const lv = levelFor(p.xp || 0); return lv >= u.level ? { ok: true } : { ok: false, reason: `Reach level ${u.level} (you are ${lv})` }; }
  if (u.type === 'achievement') return (p.achievements || []).length ? { ok: true } : { ok: false, reason: u.label || 'Earn an achievement' };
  if (u.type === 'pass') return ((state && state.passOwned) || []).includes(item.id) ? { ok: true } : { ok: false, reason: 'Season Pass reward' };
  if (u.type === 'season') return isoDate && u.start <= isoDate ? { ok: true } : { ok: false, reason: `Not released yet in your career (drops ${u.start})`, future: true };
  return { ok: false, reason: 'Locked' };
}

export function currentLook(state) {
  const l = (state && state.player && state.player.look) || {};
  return { ...DEFAULT_LOOK, ...l };
}
// Validate a requested look; returns { look } or { error }.
export function validateLook(state, req, seasons, isoDate) {
  if (!req || typeof req !== 'object') return { error: 'Pick a look' };
  const look = currentLook(state);
  if (req.tone !== undefined) { const t = Number(req.tone); if (!Number.isInteger(t) || t < 0 || t >= SKIN_TONES.length) return { error: 'Pick a skin tone' }; look.tone = t; }
  if (req.tint !== undefined) { if (req.tint !== null && !/^#[0-9a-f]{6}$/i.test(String(req.tint))) return { error: 'Pick a colour' }; look.tint = req.tint; }
  for (const sl of LOOK_SLOTS) {
    if (req[sl.id] === undefined) continue;
    const it = itemById(seasons, String(req[sl.id]));
    if (!it || it.slot !== sl.id) return { error: `That ${sl.label.toLowerCase()} is not in the Locker` };
    const u = unlockState(state, it, isoDate); if (!u.ok) return { error: u.reason };
    look[sl.id] = it.id;
  }
  return { look };
}
