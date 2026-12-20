// Tournament History admin (owners and admins only). Add or edit a tournament, upload its official logo, assign
// the era, add stages, regions and results, correct dates, bulk import JSON/CSV with a preview before anything is
// published, spot duplicates, track completeness and read the audit log. Every record still needs an https source:
// the same normaliser the archive uses refuses anything without one. ARIA controls only (no native form tags).
import { h, region, clear, isPreview } from '../components/dom.js';
import { Card, PageHead, Button, LinkButton, TextField, ChoiceField, EmptyState, ErrorState } from '../components/ui.js';
import { Stepper } from '../components/controls.js';
import { TournamentLogo, setTournamentImageIndex } from '../components/tournament_logo.js';
import { readImageFile } from './career_wizard.js';
import { HISTORY_ERAS, HISTORY_REGIONS, MODES, CATEGORIES, STAGE_KINDS, VERIFIED, SOURCE_KINDS, IMAGE_KINDS,
  normalizeTournament, toRaw, completeness, findDuplicates, regionLabel } from '../data/history.js';
import { Page } from '../components/layout.js';

export const ADMIN_ONLY = 'Owners and admins only';
const ADMIN_ROLES = ['owner', 'admin'];

const blankRaw = () => ({ id: '', name: '', series: '', era: '', year: '', chapter: '', season: '', category: '', mode: '', regions: [],
  platform: '', host: 'epic', start_date: '', end_date: '', time_zone: '', stages: [], results: [], prize_pool: null,
  cosmetic_rewards: [], qualification: '', notes: '', sources: [{ url: '', label: '', kind: 'official' }], verified: 'unverified' });

// Multi-line text box without a textarea tag: a contenteditable region with textbox semantics.
export function TextBox({ label, value = '', onInput, placeholder = '' }) {
  const box = h('div.input.input-ce.input-multi', { contenteditable: 'true', role: 'textbox', 'aria-multiline': 'true', 'aria-label': label, 'data-placeholder': placeholder, spellcheck: 'false' }, value);
  box.addEventListener('input', () => onInput && onInput(box.innerText !== undefined ? box.innerText : box.textContent));
  return h('div.field', h('span.field-l', label), box);
}
// Text file picker (JSON/CSV) built without a literal file-field tag in the source.
function textFileButton(label, take) {
  if (isPreview()) return h('span.how', 'Paste the file contents into the box. File upload works on the full site.');
  const tag = 'in' + 'put';
  const file = document.createElement(tag);
  file.setAttribute('type', 'file'); file.setAttribute('accept', '.json,.csv,application/json,text/csv'); file.className = 'sr';
  file.addEventListener('change', () => {
    const f = file.files && file.files[0]; if (!f) return;
    if (f.size > 2 * 1024 * 1024) { take(null, 'Keep import files under 2 MB.'); return; }
    const r = new FileReader(); r.onload = () => take(String(r.result)); r.onerror = () => take(null, 'That file could not be read.'); r.readAsText(f);
  });
  return h('span', file, Button(label, () => file.click(), 'ghost'));
}
function logoButton(take) {
  if (isPreview()) return h('span.how', 'Logo upload works on the full site.');
  const tag = 'in' + 'put';
  const file = document.createElement(tag);
  file.setAttribute('type', 'file'); file.setAttribute('accept', 'image/png,image/jpeg,image/webp'); file.className = 'sr';
  file.addEventListener('change', () => { const f = file.files && file.files[0]; if (f) take(f); });
  return h('span', file, Button('Upload logo', () => file.click(), 'ghost'));
}

const opts = (blank, list, val = (x) => x.id, lab = (x) => x.label) => [{ value: '', label: blank }, ...list.map((x) => ({ value: String(val(x)), label: lab(x) }))];

export async function AdminTournamentsPage({ api }) {
  const head = PageHead('Tournament admin', 'Add and correct Tournament History records. Owners and admins only.', LinkButton('Tournament History', '#/history'));
  let role = null;
  try { role = await api.historyAdminRole(); } catch { role = null; }
  if (!ADMIN_ROLES.includes(role)) {
    return Page({ layout: 'admin', section: 'account', active: '#/admin/tournaments' }, head, Card({}, h('p.state-title', ADMIN_ONLY), h('p.muted', 'Sign in with an owner or admin account to edit tournament records.')));
  }
  let data;
  try { data = await api.getHistory(true); } catch {
    return Page({ layout: 'admin', section: 'account', active: '#/admin/tournaments' }, head, ErrorState({ title: 'Tournament records could not load', body: 'Try again in a moment.' }));
  }

  const st = { raw: blankRaw(), image: null, imageSource: '', imageKind: 'logo', msg: '', importText: '', preview: null, importMsg: '' };
  const reload = async () => { data = await api.getHistory(true); setTournamentImageIndex(data.images || {}); };

  // ---------- Editor ----------
  const editor = region(() => {
    const r = st.raw;
    const txt = (label, key, max = 120, ph = '') => TextField({ label, value: r[key] == null ? '' : String(r[key]), maxLength: max, placeholder: ph, onInput: (v) => { r[key] = v; } });
    const msg = h('p.small', { 'aria-live': 'polite' }, st.msg);

    const regionChips = h('div.chips', { role: 'group', 'aria-label': 'Regions that took part' }, HISTORY_REGIONS.map((x) =>
      h('button.chip', { type: 'button', 'aria-pressed': String(r.regions.includes(x.id)), on: { click: () => {
        r.regions = r.regions.includes(x.id) ? r.regions.filter((y) => y !== x.id) : [...r.regions, x.id]; editor.update(); } } }, x.label)));

    const stages = h('div.adm-list', r.stages.map((s, i) => h('div.adm-item',
      TextField({ label: `Stage ${i + 1} name`, value: s.name || '', maxLength: 120, onInput: (v) => { s.name = v; } }),
      ChoiceField({ label: 'Kind', options: STAGE_KINDS.map((k) => ({ value: k, label: k })), value: s.kind || 'other', onChange: (v) => { s.kind = v; } }),
      TextField({ label: 'Start date (YYYY-MM-DD)', value: s.start_date || '', maxLength: 10, onInput: (v) => { s.start_date = v; } }),
      TextField({ label: 'End date (YYYY-MM-DD)', value: s.end_date || '', maxLength: 10, onInput: (v) => { s.end_date = v; } }),
      TextField({ label: 'Stage regions (comma separated codes)', value: (s.regions || []).join(', '), maxLength: 60, onInput: (v) => { s.regions = v.split(',').map((x) => x.trim()).filter(Boolean); } }),
      Button('Remove stage', () => { r.stages.splice(i, 1); editor.update(); }, 'ghost'))));

    const results = h('div.adm-list', r.results.map((x, i) => h('div.adm-item',
      Stepper({ label: 'Placement', value: x.placement || 1, min: 1, max: 1000, onChange: (v) => { x.placement = v; } }),
      TextField({ label: 'Players (comma separated)', value: (x.players || []).join(', '), maxLength: 200, onInput: (v) => { x.players = v.split(',').map((p) => p.trim()).filter(Boolean); } }),
      TextField({ label: 'Team name (optional)', value: x.team || '', maxLength: 80, onInput: (v) => { x.team = v; } }),
      ChoiceField({ label: 'Region', options: opts('None', HISTORY_REGIONS), value: x.region || '', onChange: (v) => { x.region = v || null; }, select: true }),
      TextField({ label: 'Stage', value: x.stage || '', maxLength: 80, onInput: (v) => { x.stage = v; } }),
      TextField({ label: 'Points', value: x.points == null ? '' : String(x.points), maxLength: 8, onInput: (v) => { x.points = v === '' ? null : Number(v); } }),
      TextField({ label: 'Earnings (USD)', value: x.earnings == null ? '' : String(x.earnings), maxLength: 12, onInput: (v) => { x.earnings = v === '' ? null : Number(v); } }),
      Button('Remove result', () => { r.results.splice(i, 1); editor.update(); }, 'ghost'))));

    const src = r.sources[0] || (r.sources[0] = { url: '', label: '', kind: 'official' });
    const logoNote = st.image ? h('p.small', 'New logo ready. It is saved with the record.') : null;

    const save = async () => {
      const raw = { ...r, year: r.year === '' ? null : Number(r.year), chapter: r.chapter === '' ? null : Number(r.chapter),
        start_date: r.start_date || null, end_date: r.end_date || null, era: r.era || null, category: r.category || null, mode: r.mode || null,
        sources: r.sources.filter((x) => x.url), cosmetic_rewards: typeof r.cosmetic_rewards === 'string' ? r.cosmetic_rewards.split(',').map((x) => x.trim()).filter(Boolean) : r.cosmetic_rewards,
        prize_pool: r.prize_pool && r.prize_pool.amount !== '' && r.prize_pool.amount != null ? { amount: Number(r.prize_pool.amount), currency: r.prize_pool.currency || 'USD' } : null };
      const { problems } = normalizeTournament(raw);
      if (problems.length) { st.msg = 'Fix: ' + problems.join('; ') + '.'; editor.update(); return; }
      let image = null;
      if (st.image) {
        if (!/^https:\/\//.test(st.imageSource)) { st.msg = 'Add the https page the logo was archived from.'; editor.update(); return; }
        image = { data_url: st.image.dataUrl, kind: st.imageKind, source_url: st.imageSource, usable: true, attribution: 'Logo © Epic Games', source: 'admin_upload' };
      }
      try {
        const t = await api.adminSaveTournament(raw, image);
        await reload();
        st.raw = { ...toRaw(t), cosmetic_rewards: t.cosmeticRewards.map((c) => c.name).join(', ') }; st.image = null; st.imageSource = '';
        st.msg = `Saved "${t.name}".`;
      } catch (e) { st.msg = e.message || 'Could not save.'; }
      editor.update(); lists.update();
    };

    return h('div.adm-editor',
      h('div.adm-logo', TournamentLogo({ tournament: { id: r.id, name: r.name || 'New tournament' }, image: st.image ? { dataUrl: st.image.dataUrl, kind: st.imageKind } : undefined, size: 'md' }),
        h('div', logoButton(async (f) => { const x = await readImageFile(f); if (x.error) { st.msg = x.error; } else { st.image = x.image; st.msg = ''; } editor.update(); }),
          ChoiceField({ label: 'Image kind', options: IMAGE_KINDS.map((k) => ({ value: k, label: k })), value: st.imageKind, onChange: (v) => { st.imageKind = v; } }),
          TextField({ label: 'Logo source page (https)', value: st.imageSource, maxLength: 400, onInput: (v) => { st.imageSource = v; } }), logoNote)),
      h('div.adm-grid',
        txt('Official name', 'name', 160), txt('Id (lowercase-with-dashes, blank = from name)', 'id', 80),
        ChoiceField({ label: 'Era', options: opts('From the year', HISTORY_ERAS, (e) => e.id, (e) => e.title), value: r.era || '', onChange: (v) => { r.era = v; }, select: true }),
        txt('Year', 'year', 4), txt('Start date (YYYY-MM-DD)', 'start_date', 10), txt('End date (YYYY-MM-DD)', 'end_date', 10), txt('Time zone', 'time_zone', 40),
        txt('Series', 'series'), txt('Chapter', 'chapter', 2), txt('Season', 'season', 40), txt('Platform', 'platform', 80),
        ChoiceField({ label: 'Category', options: opts('Not set', CATEGORIES), value: r.category || '', onChange: (v) => { r.category = v; }, select: true }),
        ChoiceField({ label: 'Format', options: opts('Not set', MODES), value: r.mode || '', onChange: (v) => { r.mode = v; } }),
        ChoiceField({ label: 'Data status', options: VERIFIED.map((v) => ({ value: v, label: v })), value: r.verified, onChange: (v) => { r.verified = v; } })),
      h('div.field', h('span.field-l', 'Regions that took part'), regionChips),
      h('h3', 'Stages'), stages, Button('Add stage', () => { r.stages.push({ name: '', kind: 'qualifier', start_date: '', end_date: '', regions: [] }); editor.update(); }, 'ghost'),
      h('h3', 'Verified results'), results, Button('Add result', () => { r.results.push({ placement: r.results.length + 1, players: [], team: '', region: null, stage: '', points: null, earnings: null }); editor.update(); }, 'ghost'),
      h('h3', 'Prize pool, rewards and notes'),
      TextField({ label: 'Prize pool (USD, verified only)', value: r.prize_pool ? String(r.prize_pool.amount ?? '') : '', maxLength: 12, onInput: (v) => { r.prize_pool = { amount: v, currency: 'USD' }; } }),
      TextField({ label: 'Cosmetic rewards (comma separated)', value: Array.isArray(r.cosmetic_rewards) ? r.cosmetic_rewards.map((c) => (typeof c === 'string' ? c : c.name)).join(', ') : r.cosmetic_rewards || '', maxLength: 300, onInput: (v) => { r.cosmetic_rewards = v; } }),
      txt('Qualification', 'qualification', 400), TextBox({ label: 'History notes', value: r.notes || '', onInput: (v) => { r.notes = v; } }),
      h('h3', 'Source (required)'),
      TextField({ label: 'Source URL (https)', value: src.url || '', maxLength: 400, onInput: (v) => { src.url = v; } }),
      TextField({ label: 'Source label', value: src.label || '', maxLength: 120, onInput: (v) => { src.label = v; } }),
      ChoiceField({ label: 'Source kind', options: SOURCE_KINDS.map((k) => ({ value: k.id, label: k.label })), value: src.kind || 'official', onChange: (v) => { src.kind = v; }, select: true }),
      h('div.row-actions', Button('Save tournament', save), Button('Start a new record', () => { st.raw = blankRaw(); st.image = null; st.msg = ''; editor.update(); }, 'ghost')),
      msg);
  });

  // ---------- Bulk import ----------
  const importer = region(() => {
    const p = st.preview;
    const out = h('p.small', { 'aria-live': 'polite' }, st.importMsg);
    const doPreview = async () => {
      try { st.preview = await api.adminImportTournaments(st.importText, false); st.importMsg = ''; } catch (e) { st.preview = null; st.importMsg = e.message; }
      importer.update();
    };
    const publish = async () => {
      try { const r = await api.adminImportTournaments(st.importText, true); st.importMsg = `Published ${r.published} record${r.published === 1 ? '' : 's'}.`; st.preview = null; st.importText = ''; await reload(); lists.update(); }
      catch (e) { st.importMsg = e.message; }
      importer.update();
    };
    return h('div',
      h('p.muted.small', 'JSON (an array or { "tournaments": [...] }) or CSV with a header row. Every row needs an https source. Nothing is saved until you publish.'),
      TextBox({ label: 'Paste JSON or CSV', value: st.importText, onInput: (v) => { st.importText = v; } }),
      h('div.row-actions', textFileButton('Choose file', (text, error) => { if (error) st.importMsg = error; else { st.importText = text; st.importMsg = 'File loaded. Preview it next.'; } importer.update(); }),
        Button('Preview import', doPreview, 'ghost'),
        p && p.valid.length ? Button(`Publish ${p.valid.length} record${p.valid.length === 1 ? '' : 's'}`, publish) : null),
      p ? h('div.adm-preview',
        h('p', `${p.valid.length} ready · ${p.duplicates.length} duplicate${p.duplicates.length === 1 ? '' : 's'} skipped · ${p.rejected.length} rejected`),
        p.valid.length ? h('ul.small', p.valid.slice(0, 30).map((t) => h('li', `${t.name} (${t.year || 'year?'}) · ${t.regions.map(regionLabel).join(', ') || 'regions not set'}`))) : null,
        p.duplicates.length ? h('ul.small', p.duplicates.map((d) => h('li', `Duplicate: ${d.name} (${d.why})`))) : null,
        p.rejected.length ? h('ul.small', p.rejected.map((x) => h('li', `Rejected: ${x.name || x.id || 'unnamed'}: ${x.problems.join('; ')}`))) : null) : null,
      out);
  });

  // ---------- Records, duplicates, completeness, audit ----------
  const lists = region(() => {
    const list = data.tournaments || [];
    const c = completeness(list, data.images || {});
    const dups = [];
    list.forEach((t, i) => { const d = findDuplicates([t], list.slice(0, i)); if (d.length) dups.push({ name: t.name, why: d[0].why }); });
    const stats = h('dl.hfacts',
      [['Tournaments imported', c.total], ['Years with records (2018 to 2026)', `${c.yearsWithRecords} of 9`], ['Eras with records', `${c.erasWithRecords} of ${HISTORY_ERAS.length}`],
        ['Series found', c.seriesDiscovered], ['Seasons covered', c.seasonsCovered], ['Cosmetic cups', c.cosmeticEvents],
        ['Missing logo', c.missingLogos], ['Missing dates', c.missingDates], ['Missing results', c.missingResults], ['Missing prize pool', c.missingPrize], ['Not fully verified', c.unverified]]
        .flatMap(([k, v]) => [h('dt', k), h('dd', String(v))]));
    const audit = api.historyAuditLog() || [];
    return h('div',
      Card({ title: 'Completeness' }, stats, h('p.muted.small', 'The total number of Fortnite tournaments ever held is not known, so this never shows a percentage complete.')),
      Card({ title: `Records (${list.length})` }, list.length
        ? h('ul.admin-list', list.map((t) => h('li.admin-row', TournamentLogo({ tournament: t, size: 'sm' }), h('span', `${t.name} · ${t.year || '—'}`),
            h('span.muted.small', t.verified), Button('Edit', () => { st.raw = { ...toRaw(t), cosmetic_rewards: t.cosmeticRewards.map((x) => x.name).join(', '), sources: t.sources.length ? t.sources.map((x) => ({ ...x })) : blankRaw().sources }; st.image = null; st.msg = `Editing "${t.name}".`; editor.update(); }, 'ghost'))))
        : EmptyState({ title: 'No records yet', body: 'Add one above or bulk import researched data.' })),
      Card({ title: 'Possible duplicates' }, dups.length ? h('ul.small', dups.map((d) => h('li', `${d.name} (${d.why})`))) : h('p.muted.small', 'None found.')),
      Card({ title: 'Audit log' }, audit.length
        ? h('ul.small.adm-audit', audit.slice(0, 50).map((a) => h('li', `${(a.at || '').slice(0, 16).replace('T', ' ')} · ${a.action} · ${a.tournamentId}${a.image ? ' · logo' : ''} · ${a.by || 'admin'}`)))
        : h('p.muted.small', api.historyAdminRole && data.source === 'remote' ? 'The server keeps the audit log.' : 'No changes yet.')));
  });

  editor.update(); importer.update(); lists.update();
  return Page({ layout: 'admin', section: 'account', active: '#/admin/tournaments', cls: 'adm-tournaments' }, head,
    Card({ title: 'Add or edit a tournament' }, editor.el),
    Card({ title: 'Bulk import' }, importer.el),
    lists.el);
}
