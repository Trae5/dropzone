// Pro Player Database admin (owners and admins only). Same #/admin pattern and audit log as the tournament admin;
// no second admin system. Admins can only correct players already imported from the researched seed (no new
// players are ever created here), and every correction needs an https source. Players themselves come from
// tools/import_players.py. Bulk corrections are JSON with a preview before anything is published.
// ARIA controls only (no native form tags).
import { h, region } from '../components/dom.js';
import { Card, PageHead, Button, LinkButton, TextField, ChoiceField, EmptyState, ErrorState } from '../components/ui.js';
import { TextBox, ADMIN_ONLY } from './admin_tournaments.js';
import { EDITABLE } from '../data/pros.js';
import { Page } from '../components/layout.js';

const ADMIN_ROLES = ['owner', 'admin'];
const PAGE = { layout: 'admin', section: 'account', active: '#/admin/pros', cls: 'adm-pros' };
const FIELD_LABEL = Object.fromEntries(EDITABLE);

export async function AdminProsPage({ api }) {
  const head = PageHead('Pro database admin', 'Correct imported pros with a source. Every change is logged.',
    LinkButton('Pro Database', '#/pros'), LinkButton('Tournament admin', '#/admin/tournaments', 'ghost'));
  let role = null;
  try { role = await api.historyAdminRole(); } catch { role = null; }
  if (!ADMIN_ROLES.includes(role)) {
    return Page({ ...PAGE }, head, Card({}, h('p.state-title', ADMIN_ONLY), h('p.muted', 'Ask the site owner if you need to correct pro player data.')));
  }
  let data;
  try { data = await api.getPros(true); } catch { data = null; }
  if (!data) return Page({ ...PAGE }, head, ErrorState({ title: 'The pro database could not load', body: 'Try again in a moment.' }));

  const players = [...data.players].sort((a, b) => a.alias.localeCompare(b.alias));
  const st = { draft: { id: players[0] ? players[0].id : '', field: EDITABLE[0][0], value: '', source_url: '' }, batch: [], bulk: '', preview: null, msg: '' };
  const reload = async () => { data = await api.getPros(true); };

  // ---------- one correction at a time ----------
  const editor = region(() => {
    if (!players.length) return EmptyState({ title: 'No pros imported yet', body: 'Run tools/import_players.py first.' });
    const d = st.draft;
    const cur = players.find((p) => p.id === d.id);
    const now = cur ? { real_name: cur.realName, country: cur.country, primary_region: cur.primaryRegion, status: cur.status, last_active_year: cur.lastYear, note: null }[d.field] : null;
    return h('div',
      ChoiceField({ label: 'Player', select: true, options: players.map((p) => ({ value: p.id, label: p.alias })), value: d.id, onChange: (v) => { d.id = v; editor.update(); } }),
      ChoiceField({ label: 'Field', select: true, options: EDITABLE.map(([value, label]) => ({ value, label })), value: d.field, onChange: (v) => { d.field = v; editor.update(); } }),
      h('p.muted.small', `Now: ${now == null || now === '' ? 'Not verified' : now}`),
      TextField({ label: `New value (${FIELD_LABEL[d.field]})`, value: d.value, maxLength: 200, onInput: (v) => { d.value = v; } }),
      TextField({ label: 'Source link (https)', value: d.source_url, maxLength: 300, placeholder: 'https://', onInput: (v) => { d.source_url = v; } }),
      h('div.row-actions', Button('Add to batch', () => {
        st.batch.push({ ...d }); st.draft = { ...d, value: '', source_url: '' }; st.preview = null; st.msg = ''; editor.update(); batch.update();
      }, 'ghost')));
  });

  // ---------- batch: preview then publish ----------
  const text = () => (st.bulk.trim() ? st.bulk : JSON.stringify(st.batch));
  const doPreview = async () => {
    try { st.preview = await api.adminCorrectPros(text(), false); st.msg = ''; } catch (e) { st.preview = null; st.msg = e.message; }
    batch.update();
  };
  const publish = async () => {
    try {
      const r = await api.adminCorrectPros(text(), true);
      st.msg = `Published ${r.published} correction${r.published === 1 ? '' : 's'}.`;
      st.batch = []; st.bulk = ''; st.preview = null; await reload(); audit.update();
    } catch (e) { st.msg = e.message; }
    batch.update();
  };
  const batch = region(() => {
    const p = st.preview;
    const alias = (id) => (players.find((x) => x.id === id) || { alias: id }).alias;
    return h('div',
      st.batch.length ? h('ul.small.adm-batch', st.batch.map((c, i) => h('li', `${alias(c.id)} · ${FIELD_LABEL[c.field] || c.field} → ${c.value || '(empty)'} · ${c.source_url || 'no source'} `,
        Button('Remove', () => { st.batch.splice(i, 1); st.preview = null; batch.update(); }, 'ghost'))))
        : h('p.muted.small', 'Nothing in the batch yet. Add corrections above, or paste JSON below.'),
      TextBox({ label: 'Or paste corrections JSON', value: st.bulk, placeholder: '[{"id":"bugha","field":"country","value":"US","source_url":"https://…"}]', onInput: (v) => { st.bulk = v; } }),
      h('p.muted.small', `Editable fields: ${EDITABLE.map(([k]) => k).join(', ')}. Pasted JSON replaces the batch when you preview.`),
      h('div.row-actions', Button('Preview', doPreview, 'ghost'),
        p && p.valid.length ? Button(`Publish ${p.valid.length} correction${p.valid.length === 1 ? '' : 's'}`, publish) : null),
      p ? h('div.adm-preview',
        h('p', `${p.valid.length} ready · ${p.invalid.length} rejected`),
        p.valid.length ? h('ul.small', p.valid.map((c) => h('li', `${alias(c.id)} · ${FIELD_LABEL[c.field] || c.field} → ${c.value || '(empty)'}`))) : null,
        p.invalid.length ? h('ul.small', p.invalid.map((x) => h('li', `Rejected #${x.index}: ${x.problems.join('; ')}`))) : null) : null,
      st.msg ? h('p.small', { role: 'status' }, st.msg) : null);
  });

  // ---------- audit log ----------
  const audit = region(async () => {
    let log = [];
    try { log = (await api.proAuditLog()) || []; } catch { log = []; }
    const alias = (id) => (players.find((x) => x.id === id) || { alias: id }).alias;
    return log.length
      ? h('ul.small.adm-audit', log.slice(0, 50).map((a) => h('li',
        `${(a.at || '').slice(0, 16).replace('T', ' ')} · ${a.action}${a.playerId ? ` · ${alias(a.playerId)}` : ''}${a.field ? ` · ${FIELD_LABEL[a.field] || a.field}` : ''}${a.count ? ` · ${a.count} change${a.count === 1 ? '' : 's'}` : ''} · ${a.by || 'admin'}`)))
      : h('p.muted.small', 'No changes yet. Seed imports run with tools/import_players.py and are listed in the import notes.');
  });

  editor.update(); batch.update(); audit.update();
  return Page({ ...PAGE }, head,
    Card({ title: 'Database' }, h('dl.hfacts',
      h('dt', 'Pros imported'), h('dd', String(data.players.length)),
      h('dt', 'Data as of'), h('dd', data.asOf || 'Not verified'),
      h('dt', 'Flagged for review'), h('dd', String(data.players.filter((p) => p.flags.length).length))),
    h('p.muted.small', 'New players are only added from the researched seed by the importer. Admins correct, never invent.')),
    Card({ title: 'Correct a player' }, editor.el),
    Card({ title: 'Batch' }, batch.el),
    Card({ title: 'Audit log' }, audit.el));
}
