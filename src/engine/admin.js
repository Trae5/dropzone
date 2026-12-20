// Build G: Owner Control Panel rules. Pure functions only (no storage, no DOM), shared by the LocalAdapter
// (site/src/data/api.js) and the Cloudflare worker (server/worker.js) so both validate the same way.
// Never touches the match simulator (site/src/sim/*): career edits change saved numbers only.
import { ovrOf } from './creation.js';
import { ATTR_KEYS } from './config.js';

export const ROLES = ['user', 'mod', 'admin', 'owner'];
export const STAFF_ROLES = ['mod', 'admin', 'owner'];
const RANK = { user: 0, mod: 1, admin: 2, owner: 3 };
// Lowest role allowed for each control-panel action. The whole #/admin/control page is owner only today;
// the table is kept so mods/admins can be given sections later without a second permission system.
export const PERMS = {
  dashboard: 'mod', audit: 'admin', players: 'admin', careerEdit: 'owner', modes: 'owner',
  maintenance: 'owner', registrations: 'owner', power: 'owner', roles: 'owner', backup: 'owner',
};
export function can(role, action) {
  const need = PERMS[action];
  return !!need && (RANK[role] ?? -1) >= RANK[need];
}

export const MODES = [
  { id: 'career', label: 'Career Mode' }, { id: 'draft', label: 'Draft Mode' }, { id: 'manager', label: 'Manager Mode' },
  { id: 'tournaments', label: 'Tournaments' }, { id: 'store', label: 'Career Store' }, { id: 'social', label: 'Social + DMs' },
];
// Owner/power mode: owner-only test switches per mode. Saved as flags; the game does not read them yet.
export const POWER_TOGGLES = [
  { id: 'unlimitedMoney', label: 'Unlimited money', modes: ['career', 'manager', 'store'] },
  { id: 'unlimitedVbucks', label: 'Unlimited V-Bucks', modes: ['career', 'store'] },
  { id: 'maxXp', label: 'Max XP', modes: ['career'] },
  { id: 'noEnergy', label: 'No energy or fatigue limits', modes: ['career'] },
  { id: 'unlockAll', label: 'Unlock everything', modes: ['career', 'draft', 'manager', 'store'] },
];

export const AUDIT_ACTIONS = ['maintenance', 'registrations', 'modes', 'power', 'role', 'career_edit', 'backup_export', 'backup_import', 'announcement'];
export const AUDIT_CAP = 300;

export function defaultFlags() {
  return {
    v: 1,
    maintenance: { on: false, message: '', since: null },
    registrations: true,
    announcement: '',
    modes: Object.fromEntries(MODES.map((m) => [m.id, true])),
    power: Object.fromEntries(MODES.map((m) => [m.id, Object.fromEntries(POWER_TOGGLES.filter((p) => p.modes.includes(m.id)).map((p) => [p.id, false]))])),
  };
}
const str = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
// Anything unknown is dropped; anything missing gets its default. Booleans must be real booleans.
export function normalizeFlags(raw) {
  const d = defaultFlags(); const r = raw && typeof raw === 'object' ? raw : {};
  const m = r.maintenance && typeof r.maintenance === 'object' ? r.maintenance : {};
  d.maintenance = { on: m.on === true, message: str(m.message, 200), since: m.on === true && m.since ? str(m.since, 40) : null };
  if (typeof r.registrations === 'boolean') d.registrations = r.registrations;
  d.announcement = str(r.announcement, 200);
  for (const k of Object.keys(d.modes)) if (r.modes && typeof r.modes[k] === 'boolean') d.modes[k] = r.modes[k];
  for (const mode of Object.keys(d.power)) for (const k of Object.keys(d.power[mode])) {
    const v = r.power && r.power[mode] && r.power[mode][k]; if (typeof v === 'boolean') d.power[mode][k] = v;
  }
  return d;
}
// Checks a flags patch from the panel or the worker. Returns { errors: [] , flags } with flags = merged result.
export function applyFlagsPatch(cur, patch, at = new Date().toISOString()) {
  const errors = []; const base = normalizeFlags(cur); const p = patch && typeof patch === 'object' ? patch : null;
  if (!p) return { errors: ['Nothing to change'], flags: base };
  const next = JSON.parse(JSON.stringify(base));
  for (const k of Object.keys(p)) {
    if (k === 'maintenance') {
      const m = p.maintenance;
      if (!m || typeof m.on !== 'boolean') { errors.push('Maintenance needs on: true or false'); continue; }
      if (m.message != null && String(m.message).length > 200) { errors.push('Maintenance message is longer than 200 characters'); continue; }
      next.maintenance = { on: m.on, message: str(m.message, 200), since: m.on ? (base.maintenance.on ? base.maintenance.since : at) : null };
    } else if (k === 'registrations') {
      if (typeof p.registrations !== 'boolean') errors.push('Registrations must be true or false'); else next.registrations = p.registrations;
    } else if (k === 'announcement') {
      if (String(p.announcement || '').length > 200) errors.push('Announcement is longer than 200 characters'); else next.announcement = str(p.announcement, 200);
    } else if (k === 'modes') {
      for (const [id, v] of Object.entries(p.modes || {})) {
        if (!(id in next.modes)) errors.push(`Unknown mode: ${str(id, 30)}`); else if (typeof v !== 'boolean') errors.push(`${id} must be true or false`); else next.modes[id] = v;
      }
    } else if (k === 'power') {
      for (const [mode, sw] of Object.entries(p.power || {})) {
        if (!(mode in next.power)) { errors.push(`Unknown mode: ${str(mode, 30)}`); continue; }
        for (const [id, v] of Object.entries(sw || {})) {
          if (!(id in next.power[mode])) errors.push(`${str(id, 30)} is not a switch for ${mode}`); else if (typeof v !== 'boolean') errors.push(`${id} must be true or false`); else next.power[mode][id] = v;
        }
      }
    } else errors.push(`Unknown setting: ${str(k, 30)}`);
  }
  return { errors, flags: errors.length ? base : next };
}
// Which audit action a patch is (one action per patch keeps the log readable).
export function patchAction(patch) {
  const k = Object.keys(patch || {});
  return k.length === 1 && AUDIT_ACTIONS.includes(k[0]) ? k[0] : 'modes';
}

let seq = 0;
export function buildAuditEntry({ by = 'local', role = 'owner', action, target = null, before = null, after = null, at = new Date().toISOString() } = {}) {
  if (!AUDIT_ACTIONS.includes(action)) throw new Error(`Unknown audit action: ${action}`);
  seq = (seq + 1) % 1e6;
  return { id: `aud_${Date.parse(at) || 0}_${seq}_${Math.random().toString(36).slice(2, 6)}`, at, by: str(by, 80), role, action, target: target == null ? null : str(target, 120), before, after };
}
export function appendAudit(log, entry, cap = AUDIT_CAP) { return [entry, ...(Array.isArray(log) ? log : [])].slice(0, cap); }

// ---------- staff roles ----------
// staff = [{ user, role }] where user is an email or user id. Owner only. The last owner can never be removed.
export function assignRole(staff, { user, role }, actorRole) {
  if (!can(actorRole, 'roles')) return { error: 'Only the owner can change staff roles' };
  const u = str(user, 120).toLowerCase();
  if (!u) return { error: 'Enter an email or user id' };
  if (!ROLES.includes(role)) return { error: 'Role must be user, mod, admin or owner' };
  const list = (Array.isArray(staff) ? staff : []).filter((s) => s && s.user);
  const cur = list.find((s) => s.user === u);
  const owners = list.filter((s) => s.role === 'owner');
  if (cur && cur.role === 'owner' && role !== 'owner' && owners.length <= 1) return { error: 'There must always be at least one owner' };
  const next = role === 'user' ? list.filter((s) => s.user !== u) : cur ? list.map((s) => (s.user === u ? { ...s, role } : s)) : [...list, { user: u, role }];
  return { staff: next, before: cur ? cur.role : 'user', after: role, user: u };
}

// ---------- career editor ----------
export const EDIT_LIMITS = { balance: [0, 1e9], vbucks: [0, 1e7], season: [1, 99], attr: [1, 99] };
const isInt = (v) => typeof v === 'number' && Number.isFinite(v) && Math.floor(v) === v;
// edit = { balance?, vbucks?, season?, attributes?: { aim: 80, ... } }. Unknown fields, NaN, decimals, negatives
// and out-of-range numbers are rejected (nothing is clamped silently).
export function validateCareerEdit(state, edit) {
  const errors = {}; const clean = {};
  if (!state || !state.player) return { errors: { career: 'This save has no player' }, clean };
  if (!edit || typeof edit !== 'object') return { errors: { edit: 'Nothing to change' }, clean };
  const num = (key, [lo, hi], label) => {
    const v = edit[key]; if (v === undefined) return;
    if (!isInt(v)) errors[key] = `${label} must be a whole number`;
    else if (v < lo || v > hi) errors[key] = `${label} must be between ${lo.toLocaleString('en-US')} and ${hi.toLocaleString('en-US')}`;
    else clean[key] = v;
  };
  for (const k of Object.keys(edit)) if (!['balance', 'vbucks', 'season', 'attributes'].includes(k)) errors[k] = `${str(k, 30)} cannot be edited here`;
  num('balance', EDIT_LIMITS.balance, 'Money');
  num('vbucks', EDIT_LIMITS.vbucks, 'V-Bucks');
  num('season', EDIT_LIMITS.season, 'Season');
  if (edit.attributes !== undefined) {
    const a = edit.attributes; const out = {};
    if (!a || typeof a !== 'object' || Array.isArray(a)) errors.attributes = 'Attributes must be a list of numbers';
    else for (const [k, v] of Object.entries(a)) {
      if (!ATTR_KEYS.includes(k)) errors[`attr.${k}`] = `${str(k, 20)} is not an attribute`;
      else if (!isInt(v)) errors[`attr.${k}`] = `${k} must be a whole number`;
      else if (v < EDIT_LIMITS.attr[0] || v > EDIT_LIMITS.attr[1]) errors[`attr.${k}`] = `${k} must be between 1 and 99`;
      else out[k] = v;
    }
    if (Object.keys(out).length) clean.attributes = out;
  }
  if (!Object.keys(errors).length && !Object.keys(clean).length) errors.edit = 'Nothing to change';
  return { errors, clean };
}
// Returns a new state (the input is never mutated) and the list of real changes. An edited save is marked
// adminEdited and taken off any leaderboard, and keeps its own capped edit history.
export function applyCareerEdit(state, clean, { by = 'local', at = new Date().toISOString() } = {}) {
  const s = JSON.parse(JSON.stringify(state)); const p = s.player; const changes = [];
  const set = (field, from, to, write) => { if (from !== to) { write(); changes.push({ field, from, to }); } };
  if (clean.balance !== undefined) set('balance', p.balance, clean.balance, () => { p.balance = clean.balance; });
  if (clean.vbucks !== undefined) {
    s.store = s.store || { v: 1, wallet: { vbucks: 0 }, tx: [], owned: {} }; s.store.wallet = s.store.wallet || { vbucks: 0 };
    set('vbucks', s.store.wallet.vbucks, clean.vbucks, () => { s.store.wallet.vbucks = clean.vbucks; });
  }
  if (clean.season !== undefined) set('season', s.season, clean.season, () => { s.season = clean.season; });
  if (clean.attributes) {
    p.attributes = p.attributes || {};
    for (const [k, v] of Object.entries(clean.attributes)) set(`attr.${k}`, p.attributes[k], v, () => { p.attributes[k] = v; });
    p.currentSkill = ovrOf(p.attributes);
  }
  if (changes.length) {
    p.adminEdited = true; p.leaderboardEligible = false;
    s.adminEdits = [...(Array.isArray(s.adminEdits) ? s.adminEdits : []), { at, by: str(by, 80), changes }].slice(-50);
  }
  return { state: s, changes };
}

// ---------- players ----------
// Only players made in the game (career saves) can be edited. Real pros (data/players.json) never can.
export function isUserCreated(p) { return !!p && !!p.creationId && (p.source === 'simulated' || p.source === 'user'); }

// ---------- dashboard ----------
// Each count is a number, or null when that source did not load (shown as "Not loaded", never as 0).
export function dashboardCounts(src = {}) {
  const n = (v) => (Array.isArray(v) ? v.length : typeof v === 'number' && Number.isFinite(v) ? v : null);
  return {
    players: n(src.players), tournaments: n(src.tournaments), maps: n(src.maps),
    storeItems: n(src.storeItems), socialBots: n(src.socialBots), saves: n(src.saves),
  };
}

// ---------- backup / restore of local saves ----------
export const BACKUP_KIND = 'dropzone-local-backup';
export const BACKUP_MAX_BYTES = 5 * 1024 * 1024;
export const BACKUP_MAX_CAREERS = 50;
export function makeBackup({ careers = [], flags = null, at = new Date().toISOString() } = {}) {
  return { kind: BACKUP_KIND, v: 1, exportedAt: at, careers: careers.map((r) => JSON.parse(JSON.stringify(r))), flags: flags ? normalizeFlags(flags) : null };
}
// Accepts the JSON text. Never throws: returns { ok, errors, backup }.
export function validateBackup(text) {
  const errors = [];
  const t = typeof text === 'string' ? text : '';
  if (!t.trim()) return { ok: false, errors: ['Paste a backup file first'], backup: null };
  if (t.length > BACKUP_MAX_BYTES) return { ok: false, errors: ['Backup is larger than 5 MB'], backup: null };
  let b; try { b = JSON.parse(t); } catch { return { ok: false, errors: ['Not valid JSON'], backup: null }; }
  if (!b || typeof b !== 'object' || b.kind !== BACKUP_KIND) return { ok: false, errors: ['This is not a DropZone backup'], backup: null };
  if (b.v !== 1) errors.push('Unknown backup version');
  if (!Array.isArray(b.careers)) errors.push('Backup has no career list');
  else {
    if (b.careers.length > BACKUP_MAX_CAREERS) errors.push(`Backup has more than ${BACKUP_MAX_CAREERS} careers`);
    const ids = new Set();
    b.careers.forEach((r, i) => {
      const at = `Career ${i + 1}`;
      if (!r || typeof r !== 'object') { errors.push(`${at}: not a save`); return; }
      if (!/^car_[a-z0-9]{2,40}$/.test(String(r.id || ''))) errors.push(`${at}: bad id`);
      if (ids.has(r.id)) errors.push(`${at}: duplicate id`); ids.add(r.id);
      if (!/^[A-Za-z0-9_-]{8,64}$/.test(String(r.creationId || ''))) errors.push(`${at}: bad creation id`);
      if (!isInt(r.version) || r.version < 1) errors.push(`${at}: bad version`);
      if (!str(r.nickname, 40)) errors.push(`${at}: missing nickname`);
      const s = r.state;
      if (!s || typeof s !== 'object' || !s.player || typeof s.player !== 'object') { errors.push(`${at}: missing player`); return; }
      const a = s.player.attributes || {};
      for (const k of ATTR_KEYS) if (a[k] !== undefined && (!Number.isFinite(a[k]) || a[k] < 0 || a[k] > 99)) errors.push(`${at}: attribute ${k} out of range`);
      if (s.player.balance !== undefined && !Number.isFinite(s.player.balance)) errors.push(`${at}: bad money`);
    });
  }
  return { ok: !errors.length, errors: errors.slice(0, 20), backup: errors.length ? null : b };
}
