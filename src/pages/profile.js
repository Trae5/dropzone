import { h, region } from '../components/dom.js';
import { Card, PageHead, TextField, ChoiceField, Form, toast, Badge, Avatar, Table, fmtDate } from '../components/ui.js';
import { regionOptions } from './common.js';
import { Page } from '../components/layout.js';

export async function ProfilePage({ api }) {
  const [prof, ds, careers, rosters, orgs, sims] = await Promise.all([api.getProfile(), api.dataset(), api.listCareers(), api.getRosters(), api.getOrgs(), api.getSimResults()]);
  const st = { ...prof };
  const head = h('div.prof-head');
  const drawHead = () => head.replaceChildren(Avatar(st.displayName || 'You', 'lg'), h('div.prof-id', h('h2', st.displayName || 'Guest player'), h('p.muted', `${st.region} · saved on this device`)));
  drawHead();
  const favOpts = [{ value: '', label: 'None' }, ...ds.players.map((p) => ({ value: p.id, label: p.handle }))];
  const form = Form({ submitLabel: 'Save profile', onSubmit: async () => {
    const name = String(st.displayName || '').trim().slice(0, 20);
    await api.saveProfile({ ...st, displayName: name }); toast('Profile saved'); drawHead();
  } },
  TextField({ label: 'Display name', value: st.displayName || '', maxLength: 20, onInput: (v) => { st.displayName = v; } }),
  ChoiceField({ label: 'Home region', options: regionOptions(false), value: st.region, onChange: (v) => { st.region = v; } }),
  ds.players.length ? ChoiceField({ label: 'Favorite pro', select: true, options: favOpts, value: st.favoritePlayerId || '', onChange: (v) => { st.favoritePlayerId = v || null; } }) : null);
  return Page({ layout: 'form', section: 'account', active: '#/profile' }, PageHead('My Profile', 'Saved on this device for now. Accounts and cross-device sync come with the backend.'),
    Card({}, head, form),
    Card({ title: 'Your DropZone' }, h('dl.kpis',
      h('div.kpi', h('dt.kpi-l', 'Careers'), h('dd.kpi-v', careers.length)), h('div.kpi', h('dt.kpi-l', 'Rosters'), h('dd.kpi-v', rosters.length)),
      h('div.kpi', h('dt.kpi-l', 'Orgs'), h('dd.kpi-v', orgs.length)), h('div.kpi', h('dt.kpi-l', 'Sims run'), h('dd.kpi-v', sims.length)))),
    Card({ title: 'Sim history' }, Table({ empty: 'No sims yet.', columns: [
      { key: 'name', label: 'Event', render: (s) => h('a', { href: `#/tournaments/${s.formatId}` }, s.name) }, { key: 'winner', label: 'Winner' },
      { key: 'seed', label: 'Seed' }, { key: 'at', label: 'Run', render: (s) => fmtDate(s.at.slice(0, 10)) }, { key: 'b', label: '', render: () => Badge('simulated') }], rows: sims })));
}
