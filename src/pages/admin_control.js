// Build G: Owner Control Panel (#/admin/control). Owner only. Same role + audit pattern as the pro, tournament
// and map admins: the role comes from api.historyAdminRole() and every change is written to an audit log.
// In this browser (LocalAdapter) every section is REAL and saved in localStorage. The matching worker endpoints
// exist and are tested against a mock database, but are NOT DEPLOYED, and the page says so.
// ARIA controls only (no native form tags). Each section renders only when its tab is opened (weak browsers).
import { h, region as rawRegion } from '../components/dom.js';
import { Card, PageHead, Button, LinkButton, ConfirmButton, Toggle, TextField, ChoiceField, Badge, EmptyState, ErrorState, Tabs, fmtNum, fmtDate } from '../components/ui.js';
import { Stepper } from '../components/controls.js';
import { TextBox } from './admin_tournaments.js';
import { Page } from '../components/layout.js';
import { MODES, POWER_TOGGLES, ROLES, EDIT_LIMITS, validateCareerEdit } from '../engine/admin.js';
import { ATTR_KEYS } from '../engine/config.js';
import { DEPARTMENTS, ROLES as CLUB_ROLES, ROLE_IDS as CLUB_ROLE_IDS, FICTIONAL_LABEL } from '../engine/club.js';

// Regions start empty: draw once straight away.
const region = (fn) => { const r = rawRegion(fn); r.update(); return r; };
const PAGE = { layout: 'admin', section: 'account', active: '#/admin/control', cls: 'adm-control' };
export const OWNER_ONLY = 'Owner only';
const COUNT_LABELS = [['players', 'Real pro players'], ['tournaments', 'Tournaments'], ['maps', 'Map seasons'], ['storeItems', 'Item Shop items'], ['socialBots', 'Social bots'], ['saves', 'Career saves']];

function SourceNote(st) {
  return h('p.ctl-note',
    Badge('real', st.source === 'local' ? 'Real: this browser' : 'Server'),
    ' ', Badge('mock', 'Server version: tested, not deployed'),
    h('span.muted.small', st.source === 'local'
      ? ' Changes here are saved in this browser only. The online site does not read them yet.'
      : ' The server endpoints are not deployed yet.'));
}
const msgLine = () => { const el = h('p.ctl-msg', { role: 'status', 'aria-live': 'polite' }); return { el, set: (m, bad = false) => { el.textContent = m || ''; el.classList.toggle('ctl-bad', !!bad); } }; };

export async function AdminControlPage({ api }) {
  const head = PageHead('Owner control panel', 'Run DropZone: modes, saves, staff and backups. Every change is logged.',
    LinkButton('Account', '#/account'));
  let role = null;
  try { role = await api.historyAdminRole(); } catch { role = null; }
  if (role !== 'owner') {
    return Page({ ...PAGE }, head, Card({}, h('p.state-title', OWNER_ONLY), h('p.muted', 'Only the site owner can open the control panel.')));
  }
  let st;
  try { st = await api.adminControlState(); } catch (e) { st = null; }
  if (!st) return Page({ ...PAGE }, head, ErrorState({ title: 'The control panel could not load', body: 'Try again in a moment.' }));
  const refresh = async () => { st = await api.adminControlState(); };

  const tabs = [
    { id: 'dash', label: 'Dashboard', render: () => dashboard(st) },
    { id: 'maint', label: 'Maintenance', render: () => maintenance(api, () => st, refresh) },
    { id: 'career', label: 'Career editor', render: () => careerEditor(api) },
    { id: 'power', label: 'Power mode', render: () => powerMode(api, () => st, refresh) },
    { id: 'modes', label: 'Game modes', render: () => gameModes(api, () => st, refresh) },
    { id: 'players', label: 'Players', render: () => players(api) },
    { id: 'staff', label: 'Staff roles', render: () => h('div.stack', staff(api, () => st, refresh), clubStaffCatalog()) },
    { id: 'audit', label: 'Audit log', render: () => auditLog(api) },
    { id: 'backup', label: 'Backup', render: () => backup(api) },
  ];
  return Page({ ...PAGE }, head, SourceNote(st), Tabs(tabs, { active: 'dash' }));
}

function dashboard(st) {
  const c = st.counts || {};
  return Card({ title: 'Dashboard' },
    h('div.ctl-stats', COUNT_LABELS.map(([k, label]) => h('div.ctl-stat',
      h('p.ctl-stat-n', c[k] == null ? 'Not loaded' : fmtNum(c[k])), h('p.muted.small', label)))),
    h('p.muted.small', `Maintenance: ${st.flags.maintenance.on ? 'ON' : 'off'} · New careers: ${st.flags.registrations ? 'open' : 'closed'} · Modes on: ${MODES.filter((m) => st.flags.modes[m.id]).length} of ${MODES.length}`));
}

function maintenance(api, get, refresh) {
  const m = msgLine(); let text = get().flags.maintenance.message;
  const body = region(() => {
    const f = get().flags;
    return h('div',
      Toggle({ label: 'Maintenance mode', checked: f.maintenance.on, hint: f.maintenance.on && f.maintenance.since ? `On since ${fmtDate(f.maintenance.since)}` : 'Shows a "down for maintenance" notice.',
        onChange: async (on) => { try { await api.adminSetMaintenance(on, text); await refresh(); m.set(on ? 'Maintenance is on.' : 'Maintenance is off.'); } catch (e) { m.set(e.message, true); } body.update(); } }),
      TextField({ label: 'Notice text (optional)', value: text, maxLength: 200, onInput: (v) => { text = v; } }),
      Toggle({ label: 'Allow new careers', checked: f.registrations,
        onChange: async (on) => { try { await api.adminSetFlags({ registrations: on }); await refresh(); m.set(on ? 'New careers are open.' : 'New careers are closed.'); } catch (e) { m.set(e.message, true); } } }),
      m.el);
  });
  return Card({ title: 'Shutdown and maintenance' }, h('p.muted.small', 'Saved as a flag. The server endpoint is tested with a mock database and not deployed, so the live site is not switched off from here yet.'), body.el);
}

function careerEditor(api) {
  const m = msgLine(); const s = { list: null, id: null, rec: null, edit: {} };
  const body = region(async () => {
    if (!s.list) { try { s.list = await api.listCareers(); } catch { s.list = []; } }
    if (!s.list.length) return EmptyState({ title: 'No career saves yet', body: 'Start a career first.' });
    if (!s.id) s.id = s.list[0].id;
    if (!s.rec || s.rec.id !== s.id) { try { s.rec = await api.getCareer(s.id); } catch (e) { return ErrorState({ title: 'This save could not load', body: e.message }); } s.edit = {}; }
    const p = s.rec.state.player; const a = p.attributes || {};
    const cur = { balance: p.balance, vbucks: (s.rec.state.store && s.rec.state.store.wallet && s.rec.state.store.wallet.vbucks) || 0, season: s.rec.state.season };
    const val = (k) => (s.edit[k] !== undefined ? s.edit[k] : cur[k]);
    const set = (k, v) => { if (v === cur[k]) delete s.edit[k]; else s.edit[k] = v; };
    const setA = (k, v) => { s.edit.attributes = { ...(s.edit.attributes || {}) }; if (v === a[k]) delete s.edit.attributes[k]; else s.edit.attributes[k] = v; if (!Object.keys(s.edit.attributes).length) delete s.edit.attributes; };
    return h('div',
      ChoiceField({ label: 'Career save', select: true, options: s.list.map((c) => ({ value: c.id, label: `${c.nickname || c.id}` })), value: s.id, onChange: (v) => { s.id = v; m.set(''); body.update(); } }),
      p.adminEdited ? h('p.muted.small', 'This save was edited here before and is off the leaderboard.') : null,
      h('div.ctl-grid',
        Stepper({ label: 'Money', value: val('balance'), min: EDIT_LIMITS.balance[0], max: EDIT_LIMITS.balance[1], step: 100, big: 10000, onChange: (v) => set('balance', v) }),
        Stepper({ label: 'V-Bucks (simulated)', value: val('vbucks'), min: EDIT_LIMITS.vbucks[0], max: EDIT_LIMITS.vbucks[1], step: 100, big: 1000, onChange: (v) => set('vbucks', v) }),
        Stepper({ label: 'Season', value: val('season'), min: EDIT_LIMITS.season[0], max: EDIT_LIMITS.season[1], onChange: (v) => set('season', v) })),
      h('p.field-l', 'Attributes'),
      h('div.ctl-grid', ATTR_KEYS.map((k) => Stepper({ label: k, value: (s.edit.attributes && s.edit.attributes[k]) ?? a[k] ?? 50, min: EDIT_LIMITS.attr[0], max: EDIT_LIMITS.attr[1], onChange: (v) => setA(k, v) }))),
      h('div.row-actions', ConfirmButton('Save changes', async () => {
        const { errors } = validateCareerEdit(s.rec.state, s.edit);
        if (Object.keys(errors).length) { m.set(Object.values(errors)[0], true); return; }
        try { const r = await api.adminEditCareer(s.id, s.edit, s.rec.version); s.rec = null; m.set(`Saved ${r.changes.length} change${r.changes.length === 1 ? '' : 's'}. The save is now off the leaderboard.`); body.update(); } catch (e) { m.set(e.message, true); }
      }, 'Tap again to save')),
      m.el);
  });
  return Card({ title: 'Career editor' }, h('p.muted.small', 'Edits saved numbers only (the match simulator is not changed). Edited saves are marked and taken off leaderboards.'), body.el);
}

function powerMode(api, get, refresh) {
  const m = msgLine();
  return Card({ title: 'Owner power mode' },
    h('p.muted.small', 'Owner-only test switches per mode. Saved and logged now; the game modes do not read them yet.'),
    MODES.map((mode) => {
      const sw = POWER_TOGGLES.filter((p) => p.modes.includes(mode.id));
      if (!sw.length) return null;
      return h('div.ctl-group', h('p.field-l', mode.label), sw.map((p) => Toggle({ label: p.label, checked: get().flags.power[mode.id][p.id],
        onChange: async (on) => { try { await api.adminSetFlags({ power: { [mode.id]: { [p.id]: on } } }); await refresh(); m.set(`${p.label} ${on ? 'on' : 'off'} for ${mode.label}.`); } catch (e) { m.set(e.message, true); } } })));
    }), m.el);
}

function gameModes(api, get, refresh) {
  const m = msgLine();
  return Card({ title: 'Game modes' },
    h('p.muted.small', 'Turn whole modes on or off. Saved and logged; menus do not hide switched-off modes yet.'),
    MODES.map((mode) => Toggle({ label: mode.label, checked: get().flags.modes[mode.id],
      onChange: async (on) => { try { await api.adminSetFlags({ modes: { [mode.id]: on } }); await refresh(); m.set(`${mode.label} ${on ? 'enabled' : 'disabled'}.`); } catch (e) { m.set(e.message, true); } } })), m.el);
}

function players(api) {
  const s = { page: 0 };
  const body = region(async () => {
    let d; try { d = await api.adminPlayers(); } catch (e) { return ErrorState({ title: 'Players could not load', body: e.message }); }
    const PER = 25; const pros = d.pros.slice(s.page * PER, s.page * PER + PER);
    return h('div',
      h('p.field-l', 'Created in the game (editable)'),
      d.created.length ? h('ul.ctl-list', d.created.map((c) => h('li', h('span', c.nickname || c.id), ' ', Badge('simulated'), ' ', h('span.muted.small', 'Edit in the Career editor tab')))) : h('p.muted.small', 'No created players yet.'),
      h('p.field-l', `Real pros (read-only, ${fmtNum(d.pros.length)})`),
      h('ul.ctl-list', pros.map((p) => h('li', h('span', p.handle), ' ', h('span.muted.small', `${p.region || ''} · read-only`)))),
      d.pros.length > PER ? h('div.row-actions',
        Button('Previous', () => { s.page = Math.max(0, s.page - 1); body.update(); }, 'ghost', s.page === 0 ? { disabled: true } : {}),
        h('span.muted.small', `Page ${s.page + 1} of ${Math.ceil(d.pros.length / PER)}`),
        Button('Next', () => { s.page += 1; body.update(); }, 'ghost', (s.page + 1) * PER >= d.pros.length ? { disabled: true } : {})) : null);
  });
  return Card({ title: 'Player management' }, h('p.muted.small', 'Real pro data comes from researched sources and cannot be edited here. Only players made in the game can be changed.'), body.el);
}

function staff(api, get, refresh) {
  const m = msgLine(); const d = { user: '', role: 'mod' };
  const list = region(() => h('ul.ctl-list', get().staff.map((x) => h('li', h('span', x.user), ' ', Badge('role', x.role)))));
  return Card({ title: 'Staff roles' },
    h('p.muted.small', 'Owner, admin or mod. Choosing "user" removes someone from staff. There is always at least one owner.'),
    list.el,
    TextField({ label: 'Email or user id', value: '', maxLength: 120, onInput: (v) => { d.user = v; } }),
    ChoiceField({ label: 'Role', options: ROLES.map((r) => ({ value: r, label: r })), value: d.role, onChange: (v) => { d.role = v; } }),
    h('div.row-actions', Button('Set role', async () => {
      try { await api.adminSetRole(d.user, d.role); await refresh(); m.set(`${d.user.trim()} is now ${d.role}.`); list.update(); } catch (e) { m.set(e.message, true); }
    })), m.el);
}

// Build C: the in-game career club roles (fictional staff the player hires). Read-only reference, separate from
// the site staff roles above. A player's own hired staff show in the Career editor's save JSON under "club".
export function clubStaffCatalog() {
  return Card({ title: 'Career club staff (in-game)' },
    h('p', h('span.club-fict', FICTIONAL_LABEL)),
    h('p.muted.small', `${CLUB_ROLE_IDS.length} roles in ${Object.keys(DEPARTMENTS).length} departments. Players hire these inside Career mode. Every hire is ${FICTIONAL_LABEL.toLowerCase()}: generated per save, never a real person. This is not the site staff list above.`),
    h('div.staff-catalog', Object.entries(DEPARTMENTS).map(([k, d]) => h('section.staff-dept',
      h('h3', d.label),
      h('ul.ctl-list', CLUB_ROLE_IDS.filter((r) => CLUB_ROLES[r].dept === k).map((r) => h('li', h('b', CLUB_ROLES[r].label), h('span.muted.small', ` · ${CLUB_ROLES[r].does}`))))))));
}

function auditLog(api) {
  const s = { n: 30 };
  const body = region(async () => {
    let log; try { log = await api.adminAudit(); } catch (e) { return ErrorState({ title: 'The audit log could not load', body: e.message }); }
    if (!log.length) return EmptyState({ title: 'No admin actions yet', body: 'Every change made here will show up in this list.' });
    return h('div', h('ul.ctl-list', log.slice(0, s.n).map((e) => h('li',
      h('span', `${fmtDate(e.at)} · ${e.action.replace('_', ' ')}`), ' ', h('span.muted.small', `${e.target || ''} by ${e.by}`)))),
      log.length > s.n ? Button('Show more', () => { s.n += 30; body.update(); }, 'ghost') : null);
  });
  return Card({ title: 'Audit log' }, body.el);
}

function backup(api) {
  const m = msgLine(); let text = ''; let out = '';
  const exp = region(() => (out ? h('div', h('p.muted.small', 'Copy this text and keep it somewhere safe.'), h('pre.ctl-pre', out)) : null));
  return Card({ title: 'Backup and restore' },
    h('p.muted.small', 'Saves in this browser only. Restoring replaces saves with the same id and adds the rest; a save whose nickname clashes is skipped.'),
    h('div.row-actions', Button('Make backup', async () => {
      try { const b = await api.adminExportSaves(); out = JSON.stringify(b); m.set(`Backup made: ${b.careers.length} save${b.careers.length === 1 ? '' : 's'}.`); exp.update(); } catch (e) { m.set(e.message, true); }
    }, 'ghost')),
    exp.el,
    TextBox({ label: 'Paste a backup to restore', value: '', onInput: (v) => { text = v; }, placeholder: '{"kind":"dropzone-local-backup", ...}' }),
    h('div.row-actions', ConfirmButton('Restore', async () => {
      try { const r = await api.adminImportSaves(text); m.set(`Restored ${r.restored.length}, skipped ${r.skipped.length}${r.skipped[0] ? ` (${r.skipped[0].nickname}: ${r.skipped[0].reason})` : ''}.`); } catch (e) { m.set(e.message, true); }
    }, 'Tap again to restore')), m.el);
}
