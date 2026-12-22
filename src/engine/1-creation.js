// Career creation: wizard steps, validation and building the player record. Pure.
import { ATTR_KEYS, OVR_WEIGHTS, DIFFICULTIES, CAREER_TYPES, DEV_SPEEDS, ROLES, DEVICES, PLAYSTYLES, FORMATS, REGIONS,
  BASE_STATS_BY_DIVISION, TWEAK, CUSTOM_STATS, GROWTH_DIFFICULTIES, TOURNAMENT_DIFFICULTIES } from './config.js';
import { eraFor, YEAR_RANGE } from './eras.js';

export const STEPS = [
  { id: 'identity', label: 'Identity' }, { id: 'type', label: 'Career Type' }, { id: 'device', label: 'Input Device' },
  { id: 'competitive', label: 'Competitive Info' }, { id: 'playstyle', label: 'Playstyle' },
  { id: 'development', label: 'Player Development' }, { id: 'review', label: 'Review' },
];
export const IMAGE_RULES = { types: ['image/png', 'image/jpeg', 'image/webp'], maxBytes: 400 * 1024, maxDataUrl: 560 * 1024 };

export function normalizeNickname(n) { return String(n || '').trim().toLowerCase(); }
export function ovrOf(attrs) {
  let s = 0; for (const k of ATTR_KEYS) s += (Number(attrs[k]) || 0) * OVR_WEIGHTS[k];
  return Math.round(s * 10) / 10;
}
export function budgetFor(difficulty, careerType) {
  const d = DIFFICULTIES[difficulty]; if (!d || d.budget == null) return null;
  return d.budget + ((CAREER_TYPES[careerType] || {}).budgetDelta || 0);
}
export function attrSum(attrs) { return ATTR_KEYS.reduce((s, k) => s + (Number(attrs[k]) || 0), 0); }
export function potentialRange(difficulty, attrs) {
  const d = DIFFICULTIES[difficulty] || DIFFICULTIES.competitive;
  const cur = Math.ceil(ovrOf(attrs));
  return [Math.min(99, Math.max(d.potential[0], cur + (difficulty === 'custom' ? 0 : 5))), d.potential[1]];
}


// ---- Build B creation model: division base + one-time 5-point tweak (or free "custom stats") ----
export function startDivisionOf(d) {
  if (d.careerType === 'custom') { const n = Number(d.startDivision); return [1, 2, 3, 4, 5].includes(n) ? n : 5; }
  return (CAREER_TYPES[d.careerType] || CAREER_TYPES.rookie).division;
}
export function baseStatFor(d) { return BASE_STATS_BY_DIVISION[startDivisionOf(d)]; }
export function zeroTweaks() { return Object.fromEntries(ATTR_KEYS.map((k) => [k, 0])); }
export function tweakSpent(tweaks) { return ATTR_KEYS.reduce((s, k) => s + (Number((tweaks || {})[k]) || 0), 0); }
export function tweakPointsLeft(tweaks) { return TWEAK.points - tweakSpent(tweaks); }
// Can this attribute go up (dir +1) or down (dir -1) one step?
export function canTweak(tweaks, key, dir) {
  const t = Number((tweaks || {})[key]) || 0;
  if (dir > 0) return t < TWEAK.maxDelta && tweakPointsLeft(tweaks) > 0;
  return t > -TWEAK.maxDelta;
}
export function applyTweak(tweaks, key, dir) {
  if (!ATTR_KEYS.includes(key) || !canTweak(tweaks, key, dir)) return null;
  return { ...zeroTweaks(), ...(tweaks || {}), [key]: (Number((tweaks || {})[key]) || 0) + (dir > 0 ? 1 : -1) };
}
// Attributes the draft will start with.
export function startingAttributes(d) {
  if (d.customStats) return Object.fromEntries(ATTR_KEYS.map((k) => [k, Number((d.attributes || {})[k])]));
  const base = baseStatFor(d); const t = d.tweaks || {};
  return Object.fromEntries(ATTR_KEYS.map((k) => [k, base + (Number(t[k]) || 0)]));
}
export function potentialKey(d) { return d.customStats ? 'custom' : (DIFFICULTIES[d.difficulty] && d.difficulty !== 'custom' ? d.difficulty : 'competitive'); }
// Old drafts (budget model) -> tweak model. Idempotent: a draft that already has `tweaks` is left alone
// apart from filling missing defaults.
export function migrateDraft(d) {
  if (!d || typeof d !== 'object') return d;
  const out = { ...d };
  if (out.growthDifficulty == null || !GROWTH_DIFFICULTIES[out.growthDifficulty]) out.growthDifficulty = 'normal';
  if (out.tournamentDifficulty == null || !TOURNAMENT_DIFFICULTIES[out.tournamentDifficulty]) out.tournamentDifficulty = 'normal';
  if (typeof out.pingAgeBonus !== 'boolean') out.pingAgeBonus = false;
  if (!out.tweaks) {
    out.customStats = out.customStats === true || out.difficulty === 'custom';
    out.tweaks = suggestedTweaks();
    if (out.difficulty === 'custom') out.difficulty = 'competitive';
  } else if (typeof out.customStats !== 'boolean') out.customStats = false;
  if (!out.customStats) out.attributes = startingAttributes(out);
  return out;
}

// A valid starting suggestion (5 points spread over five attributes). The player can move them freely.
export function suggestedTweaks() { return { ...zeroTweaks(), aim: 1, sur: 1, con: 1, clu: 1, mob: 1 }; }
export function newDraftData(year = YEAR_RANGE[1]) {
  const tw = suggestedTweaks();
  const attrs = Object.fromEntries(ATTR_KEYS.map((k) => [k, BASE_STATS_BY_DIVISION[5] + tw[k]]));
  return { nickname: '', displayName: '', portrait: null, careerType: 'rookie', difficulty: 'competitive', startDivision: 5,
    tweaks: tw, customStats: false, growthDifficulty: 'normal', tournamentDifficulty: 'normal', pingAgeBonus: false,
    device: 'pc', sensitivity: 50, buildMode: 'builder-pro', region: 'NAC', startYear: year, format: 'trio', goal: 'division1',
    playstyle: 'balanced', role: 'Flex', attributes: attrs, potential: 82, devSpeed: 'normal',
    // Optional identity (kept minimal: many players are students). No full birth date: month/day only.
    country: '', nationality: '', age: null, birthday: '', background: '',
    // Optional device panel settings (spec page 3: all advanced settings optional).
    platform: '', deviceConfig: {},
    // Optional competitive info (spec page 4).
    secondaryRegion: '', ping: null, mode: 'build', startingMoney: 'type' };
}
export const BACKGROUNDS = { grinder: 'Ranked grinder', creative: 'Creative / box-fight player', school: 'Plays around school', comeback: 'Comeback story', none: 'Prefer not to say' };
export const COUNTRIES = ['US', 'CA', 'MX', 'BR', 'AR', 'GB', 'FR', 'DE', 'ES', 'IT', 'NL', 'PL', 'SE', 'NO', 'DK', 'FI', 'RU', 'UA', 'TR', 'SA', 'AE', 'EG', 'JP', 'KR', 'CN', 'IN', 'PH', 'AU', 'NZ', 'Other'];
export const MODES = { build: 'Build', zeroBuild: 'Zero Build' };
export const PLATFORMS = { pc: ['Windows PC'], controller: ['PlayStation', 'Xbox', 'Switch', 'Other controller'], mobile: ['Android', 'iOS'] };
export const DEVICE_PANELS = {
  pc: [{ key: 'dpi', label: 'DPI', type: 'number', min: 100, max: 32000 }, { key: 'pollingRate', label: 'Polling rate (Hz)', type: 'choice', options: ['125', '500', '1000', '4000', '8000'] },
    { key: 'keybinds', label: 'Keyboard binds', type: 'choice', options: ['Default', 'Custom (side buttons)', 'Lefty'] }, { key: 'buildBinds', label: 'Building binds', type: 'choice', options: ['Q/E/C/Shift', 'Mouse buttons', 'Custom'] },
    { key: 'editBinds', label: 'Editing binds', type: 'choice', options: ['G', 'F', 'Mouse button', 'Custom'] }],
  controller: [{ key: 'preset', label: 'Controller preset', type: 'choice', options: ['Builder Pro', 'Combat Pro', 'Quick Builder', 'Custom'] },
    { key: 'adsSensitivity', label: 'ADS sensitivity', type: 'number', min: 1, max: 100 }, { key: 'deadzone', label: 'Deadzone (%)', type: 'number', min: 0, max: 30 },
    { key: 'buildEditBinds', label: 'Building and editing binds', type: 'choice', options: ['Default', 'Paddles', 'Custom'] }],
  mobile: [{ key: 'fingers', label: 'Finger layout', type: 'choice', options: ['2 fingers', '3 fingers', '4 fingers'] }, { key: 'hud', label: 'HUD layout', type: 'choice', options: ['Default', 'Custom compact', 'Custom wide'] },
    { key: 'gyro', label: 'Gyroscope', type: 'choice', options: ['Off', 'ADS only', 'Always on'] }, { key: 'buildEditControls', label: 'Building and editing controls', type: 'choice', options: ['Tap', 'Hold', 'Custom'] }],
};
const REGION_PING = { NAE: 24, NAC: 18, NAW: 28, EU: 22, BR: 30, ASIA: 40, ME: 45, OCE: 35 };
// Where each country plays from by default (game rule for the ping estimate, not a real-world fact).
export const COUNTRY_HOME = { US: 'NAC', CA: 'NAE', MX: 'NAC', BR: 'BR', AR: 'BR', GB: 'EU', FR: 'EU', DE: 'EU', ES: 'EU', IT: 'EU', NL: 'EU', PL: 'EU', SE: 'EU', NO: 'EU', DK: 'EU', FI: 'EU',
  RU: 'EU', UA: 'EU', TR: 'EU', SA: 'ME', AE: 'ME', EG: 'ME', JP: 'ASIA', KR: 'ASIA', CN: 'ASIA', IN: 'ASIA', PH: 'ASIA', AU: 'OCE', NZ: 'OCE' };
const NA = ['NAE', 'NAC', 'NAW'];
// Estimated ping: the region's typical ping, plus a penalty when you play away from your country's home servers.
export function pingFor(region, country) {
  const base = REGION_PING[region] || 30;
  const home = COUNTRY_HOME[country];
  if (!home || home === region || (region === 'NA' && NA.includes(home))) return base;
  if (NA.includes(home) && NA.includes(region)) return base + 20;
  return base + 75;
}
// Starting money (career balance). 'type' keeps the career type's own amount.
export const STARTING_MONEY = { type: { label: 'Career type default', amount: null }, broke: { label: 'Broke ($0)', amount: 0 }, small: { label: '$500', amount: 500 },
  medium: { label: '$2,500', amount: 2500 }, large: { label: '$10,000', amount: 10000 } };
export function startingBalance(d) {
  const m = STARTING_MONEY[d && d.startingMoney];
  if (m && m.amount != null) return m.amount;
  return (CAREER_TYPES[d && d.careerType] || CAREER_TYPES.rookie).balance;
}
// Short bind summary for the career HUD (only what the player entered).
export function bindsSummary(device, cfg) {
  const c = cfg || {};
  const parts = device === 'pc' ? [c.buildBinds && `Build ${c.buildBinds}`, c.editBinds && `Edit ${c.editBinds}`, c.keybinds && `Keys ${c.keybinds}`]
    : device === 'controller' ? [c.preset, c.buildEditBinds && `Binds ${c.buildEditBinds}`]
    : [c.fingers, c.buildEditControls && `Build/edit ${c.buildEditControls}`];
  return parts.filter(Boolean).join(' · ');
}
export const GOALS = { division1: 'Reach Division 1', cashcup: 'Win a Cash Cup', grandfinal: 'Play a Grand Final', lan: 'Make a LAN' };

export function validateImage(img) {
  if (!img) return '';
  if (!IMAGE_RULES.types.includes(img.type)) return 'Use a PNG, JPEG or WebP image.';
  if (!(img.size > 0) || img.size > IMAGE_RULES.maxBytes) return `Keep the image under ${Math.round(IMAGE_RULES.maxBytes / 1024)} KB.`;
  if (typeof img.dataUrl !== 'string' || !img.dataUrl.startsWith(`data:${img.type};base64,`) || img.dataUrl.length > IMAGE_RULES.maxDataUrl) return 'That image could not be read. Try another file.';
  return '';
}

// Per-step validation. Returns { field: message } (empty object = valid). `ctx.eras` = era data (may be null).
export function validateStep(stepId, d, ctx = {}) {
  const e = {};
  if (stepId === 'identity') {
    const n = String(d.nickname || '').trim();
    if (n.length < 3) e.nickname = 'Pick a nickname of at least 3 characters.';
    else if (n.length > 16) e.nickname = 'Keep the nickname to 16 characters or fewer.';
    else if (!/^[A-Za-z0-9_.]+$/.test(n)) e.nickname = 'Use letters, numbers, dots or underscores only.';
    else if (ctx.takenNicknames && ctx.takenNicknames.includes(normalizeNickname(n))) e.nickname = 'You already have a career with that nickname.';
    if (d.displayName && String(d.displayName).trim().length > 24) e.displayName = 'Keep the display name to 24 characters.';
    const im = validateImage(d.portrait); if (im) e.portrait = im;
    if (d.country && !COUNTRIES.includes(d.country)) e.country = 'Pick a country from the list.';
    if (d.nationality && !COUNTRIES.includes(d.nationality)) e.nationality = 'Pick a nationality from the list.';
    if (d.age != null && d.age !== '' && !(Number.isInteger(Number(d.age)) && Number(d.age) >= 13 && Number(d.age) <= 60)) e.age = 'Age must be from 13 to 60.';
    if (d.birthday && !/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(d.birthday)) e.birthday = 'Use month and day, like 07-21.';
    if (d.background && !BACKGROUNDS[d.background]) e.background = 'Pick a background.';
  } else if (stepId === 'type') {
    if (!CAREER_TYPES[d.careerType]) e.careerType = 'Pick a career type.';
    if (!DIFFICULTIES[d.difficulty]) e.difficulty = 'Pick a difficulty.';
    if (d.careerType === 'custom' && ![1, 2, 3, 4, 5].includes(Number(d.startDivision))) e.startDivision = 'Pick a starting division from 1 to 5.';
    if (d.growthDifficulty != null && !GROWTH_DIFFICULTIES[d.growthDifficulty]) e.growthDifficulty = 'Pick a growth difficulty.';
    if (d.tournamentDifficulty != null && !TOURNAMENT_DIFFICULTIES[d.tournamentDifficulty]) e.tournamentDifficulty = 'Pick a tournament difficulty.';
    if (d.startingMoney != null && !STARTING_MONEY[d.startingMoney]) e.startingMoney = 'Pick a starting money amount.';
  } else if (stepId === 'device') {
    if (!DEVICES[d.device]) e.device = 'Pick an input device.';
    const s = Number(d.sensitivity); if (!(s >= 1 && s <= 100)) e.sensitivity = 'Sensitivity goes from 1 to 100.';
    if (d.platform && DEVICES[d.device] && !PLATFORMS[d.device].includes(d.platform)) e.platform = 'Pick a platform for this device.';
    for (const f of (DEVICE_PANELS[d.device] || [])) {
      const v = (d.deviceConfig || {})[f.key]; if (v == null || v === '') continue;
      if (f.type === 'number' && !(Number(v) >= f.min && Number(v) <= f.max)) e[f.key] = `${f.label}: ${f.min} to ${f.max}.`;
      if (f.type === 'choice' && !f.options.includes(v)) e[f.key] = `Pick a ${f.label.toLowerCase()} option.`;
    }
  } else if (stepId === 'competitive') {
    const y = Number(d.startYear);
    if (!(y >= YEAR_RANGE[0] && y <= YEAR_RANGE[1])) e.startYear = `Pick a year from ${YEAR_RANGE[0]} to ${YEAR_RANGE[1]}.`;
    if (!REGIONS[d.region]) e.region = 'Pick a region.';
    else if (!e.startYear && !eraFor(y, ctx.eras).regions.includes(d.region)) e.region = `${REGIONS[d.region]} had no events in ${y}. Pick another region.`;
    if (!FORMATS[d.format]) e.format = 'Pick a format.';
    if (!GOALS[d.goal]) e.goal = 'Pick a goal.';
    if (d.secondaryRegion && !REGIONS[d.secondaryRegion]) e.secondaryRegion = 'Pick a region.';
    else if (d.secondaryRegion && d.secondaryRegion === d.region) e.secondaryRegion = 'Secondary region must differ from the primary one.';
    if (d.ping != null && d.ping !== '' && !(Number(d.ping) >= 1 && Number(d.ping) <= 300)) e.ping = 'Ping goes from 1 to 300 ms.';
    if (d.mode && !MODES[d.mode]) e.mode = 'Pick a game mode.';
  } else if (stepId === 'playstyle') {
    if (!PLAYSTYLES[d.playstyle]) e.playstyle = 'Pick a playstyle.';
    if (!ROLES.includes(d.role)) e.role = 'Pick a role.';
    if (d.format === 'solo' && d.role !== 'Solo') e.role = 'Solo format uses the Solo role.';
    if (d.format !== 'solo' && d.role === 'Solo') e.role = 'The Solo role is for solo format only.';
  } else if (stepId === 'development') {
    const a = startingAttributes(d);
    if (d.customStats) {
      for (const k of ATTR_KEYS) { const v = a[k]; if (!Number.isInteger(v) || v < CUSTOM_STATS.min || v > CUSTOM_STATS.max) e[k] = `Between ${CUSTOM_STATS.min} and ${CUSTOM_STATS.max}.`; }
    } else {
      const t = d.tweaks || {};
      for (const k of ATTR_KEYS) { const v = Number(t[k] || 0); if (!Number.isInteger(v) || Math.abs(v) > TWEAK.maxDelta) e[k] = `Stay within ${TWEAK.maxDelta} of the base.`; }
      const left = tweakPointsLeft(t);
      if (left > 0) e.budget = `Spend ${left} more point${left === 1 ? '' : 's'} (exactly ${TWEAK.points}).`;
      else if (left < 0) e.budget = `You spent ${-left} too many. Take ${-left} off.`;
    }
    const [lo, hi] = potentialRange(potentialKey(d), a);
    const p = Number(d.potential);
    if (!Number.isInteger(p) || p < lo || p > hi) e.potential = `Potential must be from ${lo} to ${hi} (above your current skill).`;
    if (!DEV_SPEEDS[d.devSpeed]) e.devSpeed = 'Pick a development speed.';
  }
  return e;
}
export function validateAll(d, ctx) {
  for (let i = 0; i < STEPS.length - 1; i++) { const e = validateStep(STEPS[i].id, d, ctx); if (Object.keys(e).length) return { step: i, errors: e }; }
  return null;
}

// Build the stored player from a valid form. Current Skill, Potential, Development Speed and Career
// Experience are separate fields; current skill is always derived from attributes.
export function buildPlayer(d, { careerId, ownerId, creationId, seed }) {
  const t = CAREER_TYPES[d.careerType];
  const devSpeed = Math.round((DEV_SPEEDS[d.devSpeed].value + t.devSpeed) * 100) / 100;
  const attributes = startingAttributes(d);
  const division = startDivisionOf(d);
  return {
    id: careerId, ownerId, creationId, seed, source: 'simulated', custom: d.careerType === 'custom' || d.difficulty === 'custom' || !!d.customStats,
    customStats: !!d.customStats, leaderboardEligible: !d.customStats,
    tweaks: d.customStats ? null : { ...zeroTweaks(), ...(d.tweaks || {}) },
    growthDifficulty: GROWTH_DIFFICULTIES[d.growthDifficulty] ? d.growthDifficulty : 'normal',
    tournamentDifficulty: TOURNAMENT_DIFFICULTIES[d.tournamentDifficulty] ? d.tournamentDifficulty : 'normal',
    pingAgeBonus: d.pingAgeBonus === true,
    nickname: String(d.nickname).trim(), displayName: String(d.displayName || '').trim() || null,
    portrait: d.portrait ? { dataUrl: d.portrait.dataUrl, type: d.portrait.type, size: d.portrait.size, source: 'user_upload', license: 'user-provided' } : null,
    careerType: d.careerType, difficulty: d.difficulty, device: d.device, deviceSettings: { sensitivity: Number(d.sensitivity), buildMode: d.device === 'controller' ? d.buildMode : null },
    region: d.region, startYear: Number(d.startYear), format: d.format, goal: d.goal, playstyle: d.playstyle, role: d.role,
    attributes, potential: Number(d.potential) + (t.potentialBonus || 0) > 99 ? 99 : Number(d.potential) + (t.potentialBonus || 0),
    developmentSpeed: devSpeed, careerExperience: t.experience,
    currentSkill: ovrOf(attributes),
    division, cr: 0, eventsInDivision: 0, protectedUntil: 0,
    energy: 100, fatigue: 0, form: 0, readiness: 0, morale: 60,
    balance: startingBalance(d), startingMoney: STARTING_MONEY[d.startingMoney] ? d.startingMoney : 'type', followers: t.followers, reputation: t.reputation, xp: 0,
    achievements: [], titles: [], title: null, qualifications: {},
    profile: { country: d.country || null, nationality: d.nationality || null, age: d.age === '' || d.age == null ? null : Number(d.age), birthday: d.birthday || null, background: d.background || null },
    platform: d.platform || PLATFORMS[d.device][0], secondaryRegion: d.secondaryRegion || null, ping: d.ping === '' || d.ping == null ? pingFor(d.region, d.country) : Number(d.ping), mode: d.mode || 'build',
    deviceConfig: { ...(d.deviceConfig || {}) },
  };
}
