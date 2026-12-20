// Map database admin (owners and admins only). Same #/admin pattern and audit log as the pro and tournament admins;
// no second admin system. Admins can only correct season-level facts of seasons already in data/maps.json (no new
// seasons, images or POIs are created here: those come from tools/import_maps.py), and every correction needs an
// https source. Bulk corrections are JSON with a preview before anything is published.
// ARIA controls only (no native form tags).
import { h, region } from '../components/dom.js';
import { Card, PageHead, Button, LinkButton, TextField, ChoiceField, EmptyState, ErrorState } from '../components/ui.js';
import { TextBox, ADMIN_ONLY } from './admin_tournaments.js';
import { EDITABLE_MAP as EDITABLE, STATUS_LABEL } from '../data/maps.js';
import { Page } from '../components/layout.js';

const ADMIN_ROLES = ['owner', 'admin'];
const PAGE = { layout: 'admin', section: 'account', active: '#/admin/maps', cls: 'adm-maps' };
const FIELD_LABEL = Object.fromEntries(EDITABLE);

export async function AdminMapsPage({ api }) {
  const head = PageHead('Map admin', 'Correct season facts with a source. Every change is logged.',
    LinkButton('Maps', '#/maps'), LinkButton('Pro database admin', '#/admin/pros', 'ghost'));
  let role = null;
  try { role = await api.historyAdminRole(); } catch { role = null; }
  if (!ADMIN_ROLES.includes(role)) {
    return Page({ ...PAGE }, head, Card({}, h('p.state-title', ADMIN_ONLY), h('p.muted', 'Ask the site owner if you need to correct map data.')));
  }
  let data;
  try { data = await api.getMaps(true); } catch { data = null; }
  if (!data) return Page({ ...PAGE }, head, ErrorState({ title: 'The map database could not load', body: 'Try again in a moment.' }));

  let seasons = data.seasons.map((x) => ({ ...x, alias: x.label }));
  const st = { draft: { id: seasons[0] ? seasons[0].id : '', field: EDITABLE[0][0], value: '', source_url: '' }, batch: [], bulk: '', preview: null, msg: '' };
  const reload = async () => { data = await api.getMaps(true); seasons = data.seasons.map((x) => ({ ...x, alias: x.label })); };

  // ---------- one correction at a time ----------
  const editor = region(() => {
    if (!seasons.length) return EmptyState({ title: 'No seasons yet', body: 'Run tools/import_maps.py first.' });
    const d = st.draft;
    const cur = seasons.find((p) => p.id === d.id);
    const now = cur ? { season_name: cur.name, release_start: cur.start, release_end: cur.end, image_credit: cur.credit, storm_notes: cur.storm ? cur.storm.notes : null, note: null }[d.field] : null;
    return h('div',
      ChoiceField({ label: 'Season', select: true, options: seasons.map((p) => ({ value: p.id, label: p.alias })), value: d.id, onChange: (v) => { d.id = v; editor.update(); } }),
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
    try { st.preview = await api.adminCorrectMaps(text(), false); st.msg = ''; } catch (e) { st.preview = null; st.msg = e.message; }
    batch.update();
  };
  const publish = async () => {
    try {
      const r = await api.adminCorrectMaps(text(), true);
      st.msg = `Published ${r.published} correction${r.published === 1 ? '' : 's'}.`;
      st.batch = []; st.bulk = ''; st.preview = null; await reload(); audit.update();
    } catch (e) { st.msg = e.message; }
    batch.update();
  };
  const batch = region(() => {
    const p = st.preview;
    const alias = (id) => (seasons.find((x) => x.id === id) || { alias: id }).alias;
    return h('div',
      st.batch.length ? h('ul.small.adm-batch', st.batch.map((c, i) => h('li', `${alias(c.id)} · ${FIELD_LABEL[c.field] || c.field} → ${c.value || '(empty)'} · ${c.source_url || 'no source'} `,
        Button('Remove', () => { st.batch.splice(i, 1); st.preview = null; batch.update(); }, 'ghost'))))
        : h('p.muted.small', 'Nothing in the batch yet. Add corrections above, or paste JSON below.'),
      TextBox({ label: 'Or paste corrections JSON', value: st.bulk, placeholder: '[{"id":"c1s1","field":"season_name","value":"…","source_url":"https://…"}]', onInput: (v) => { st.bulk = v; } }),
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
    try { log = (await api.mapAuditLog()) || []; } catch { log = []; }
    const alias = (id) => (seasons.find((x) => x.id === id) || { alias: id }).alias;
    return log.length
      ? h('ul.small.adm-audit', log.slice(0, 50).map((a) => h('li',
        `${(a.at || '').slice(0, 16).replace('T', ' ')} · ${a.action}${a.seasonId ? ` · ${alias(a.seasonId)}` : ''}${a.field ? ` · ${FIELD_LABEL[a.field] || a.field}` : ''}${a.count ? ` · ${a.count} change${a.count === 1 ? '' : 's'}` : ''} · ${a.by || 'admin'}`)))
      : h('p.muted.small', 'No changes yet. Season data, images and POIs are imported with tools/import_maps.py.');
  });

  editor.update(); batch.update(); audit.update();
  return Page({ ...PAGE }, head,
    Card({ title: 'Database' }, h('dl.hfacts',
      h('dt', 'Seasons listed'), h('dd', String(data.seasons.length)),
      h('dt', 'Data as of'), h('dd', data.asOf || 'Not verified'),
      ...Object.keys(STATUS_LABEL).flatMap((k) => [h('dt', STATUS_LABEL[k]), h('dd', String(data.seasons.filter((x) => x.status === k).length))])),
    h('p.muted.small', 'Map images, licences and points of interest come only from the research import (tools/import_maps.py). Admins correct, never invent.')),
    Card({ title: 'Correct a season' }, editor.el),
    Card({ title: 'Batch' }, batch.el),
    Card({ title: 'Audit log' }, audit.el));
}
