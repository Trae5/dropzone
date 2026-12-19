// Career creation: wizard steps, validation and building the player record. Pure.
import { ATTR_KEYS, OVR_WEIGHTS, DIFFICULTIES, CAREER_TYPES, DEV_SPEEDS, ROLES, DEVICES, PLAYSTYLES, FORMATS, REGIONS } from './config.js';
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

export function newDraftData(year = YEAR_RANGE[1]) {
  const attrs = Object.fromEntries(ATTR_KEYS.map((k) => [k, 55]));
  return { nickname: '', displayName: '', portrait: null, careerType: 'rookie', difficulty: 'competitive', startDivision: 5,
    device: 'pc', sensitivity: 50, buildMode: 'builder-pro', region: 'NAC', startYear: year, format: 'trio', goal: 'division1',
    playstyle: 'balanced', role: 'Flex', attributes: attrs, potential: 82, devSpeed: 'normal',
    // Optional identity (kept minimal: many players are students). No full birth date: month/day only.
    country: '', nationality: '', age: null, birthday: '', background: '',
    // Optional device panel settings (spec page 3: all advanced settings optional).
    platform: '', deviceConfig: {},
    // Optional competitive info (spec page 4).
    secondaryRegion: '', ping: null, mode: 'build' };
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
export const pingFor = (region) => ({ NAE: 24, NAC: 18, NAW: 28, EU: 22, BR: 30, ASIA: 40, ME: 45, OCE: 35 }[region] || 30);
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
    if (d.careerType === 'custom' && ![3, 4, 5].includes(Number(d.startDivision))) e.startDivision = 'Custom players start in Division 5, 4 or 3.';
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
    const diff = DIFFICULTIES[d.difficulty] || DIFFICULTIES.competitive;
    const a = d.attributes || {};
    for (const k of ATTR_KEYS) { const v = Number(a[k]); if (!Number.isInteger(v) || v < diff.min || v > diff.max) e[k] = `Between ${diff.min} and ${diff.max}.`; }
    const b = budgetFor(d.difficulty, d.careerType);
    if (b != null && attrSum(a) > b) e.budget = `You used ${attrSum(a)} of ${b} points. Take ${attrSum(a) - b} off.`;
    const [lo, hi] = potentialRange(d.difficulty, a);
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
  const attributes = Object.fromEntries(ATTR_KEYS.map((k) => [k, Number(d.attributes[k])]));
  const division = d.careerType === 'custom' ? Number(d.startDivision) : t.division;
  return {
    id: careerId, ownerId, creationId, seed, source: 'simulated', custom: d.careerType === 'custom' || d.difficulty === 'custom',
    nickname: String(d.nickname).trim(), displayName: String(d.displayName || '').trim() || null,
    portrait: d.portrait ? { dataUrl: d.portrait.dataUrl, type: d.portrait.type, size: d.portrait.size, source: 'user_upload', license: 'user-provided' } : null,
    careerType: d.careerType, difficulty: d.difficulty, device: d.device, deviceSettings: { sensitivity: Number(d.sensitivity), buildMode: d.device === 'controller' ? d.buildMode : null },
    region: d.region, startYear: Number(d.startYear), format: d.format, goal: d.goal, playstyle: d.playstyle, role: d.role,
    attributes, potential: Number(d.potential) + (t.potentialBonus || 0) > 99 ? 99 : Number(d.potential) + (t.potentialBonus || 0),
    developmentSpeed: devSpeed, careerExperience: t.experience,
    currentSkill: ovrOf(attributes),
    division, cr: 0, eventsInDivision: 0, protectedUntil: 0,
    energy: 100, fatigue: 0, form: 0, readiness: 0, morale: 60,
    balance: t.balance, followers: t.followers, reputation: t.reputation, xp: 0,
    achievements: [], titles: [], title: null, qualifications: {},
    profile: { country: d.country || null, nationality: d.nationality || null, age: d.age === '' || d.age == null ? null : Number(d.age), birthday: d.birthday || null, background: d.background || null },
    platform: d.platform || PLATFORMS[d.device][0], secondaryRegion: d.secondaryRegion || null, ping: d.ping === '' || d.ping == null ? pingFor(d.region) : Number(d.ping), mode: d.mode || 'build',
    deviceConfig: { ...(d.deviceConfig || {}) },
  };
}
