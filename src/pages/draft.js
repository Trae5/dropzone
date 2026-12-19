import { h, region, clear, append } from '../components/dom.js';
import { Portrait } from '../components/portrait.js';
import { Card, Badge, PageHead, TextField, ChoiceField, Button, toast, ConfirmButton, EmptyState, LinkButton, fmtPct } from '../components/ui.js';
import { DataState, regionOptions } from './common.js';
import { teamStrength, winRate } from '../sim/engine.js';

export const memberOf = (p) => ({ id: p.id, handle: p.handle, ovr: p.sim.ovr, org: p.team ? p.team.value : null, role: p.skills.role ? p.skills.role.value : null, isDevFixture: p.isDevFixture });

export async function DraftPage({ api }) {
  const ds = await api.dataset();
  const st = { size: 3, picks: [], q: '', region: 'ALL', name: '' };
  const saved = region(async () => {
    const rs = await api.getRosters();
    if (!rs.length) return EmptyState({ title: 'No saved rosters', body: 'Saved rosters can enter simulated tournaments.' });
    return h('ul.list', rs.map((r) => h('li.roster-prev', h('span.roster-faces', r.members.map((m) => Portrait({ handle: m.handle, playerId: m.id, size: 'sm', dev: m.isDevFixture }))), h('strong', r.name), h('span.muted', `${r.members.map((m) => m.handle).join(', ')} · strength ${r.strength}`),
      ConfirmButton('Delete', async () => { await api.deleteRoster(r.id); toast('Roster deleted'); saved.update(); }))));
  });
  saved.update();
  if (!ds.players.length) return h('div.page', PageHead('Draft Mode', 'Build a duo or trio from real pros.'), Card({}, DataState(ds.status, ds.message)), Card({ title: 'Saved rosters' }, saved.el));

  const slots = h('div.slots'); const meter = h('div.meter'); const odds = h('div.odds');
  const pool = region(async () => {
    const r = await api.getPlayers({ q: st.q, region: st.region, sort: 'ovr' });
    if (!r.players.length) return EmptyState({ title: 'No players match' });
    return h('div.pool', r.players.map((p) => {
      const picked = st.picks.some((x) => x.id === p.id);
      return h('button.pool-row', { type: 'button', 'aria-pressed': String(picked), disabled: !picked && st.picks.length >= st.size ? true : null,
        on: { click: () => { st.picks = picked ? st.picks.filter((x) => x.id !== p.id) : [...st.picks, p]; draw(); } } },
      Portrait({ handle: p.handle, playerId: p.id, size: 'sm', dev: p.isDevFixture }), h('span.pool-name', p.handle), h('span.muted', `${p.region}${p.team ? ' · ' + p.team.value : ''}`), h('span.pool-ovr', p.sim.ovr ?? '–'), h('span.pool-act', picked ? 'Remove' : 'Pick'));
    }));
  });
  const draw = () => {
    clear(slots); clear(meter); clear(odds);
    append(slots, [Array.from({ length: st.size }, (_, i) => { const p = st.picks[i];
      return h('div.slot', { class: p ? 'slot-full' : null }, p ? [Portrait({ handle: p.handle, playerId: p.id, size: 'md', dev: p.isDevFixture }), h('span', p.handle), h('span.pool-ovr', p.sim.ovr ?? '–')] : h('span.muted', `Pick ${i + 1}`)); })]);
    if (st.picks.length) append(meter, [h('span.k', 'Team strength'), h('strong', teamStrength(st.picks.map(memberOf))), h('span.muted.small', ' (weighted OVR + synergy)')]);
    pool.update();
  };
  const estimate = Button('Estimate win chance', () => {
    if (st.picks.length !== st.size) { toast(`Pick ${st.size} players first`); return; }
    const r = winRate({ team: { name: 'You', members: st.picks.map(memberOf) }, runs: 200, games: 10 });
    clear(odds); append(odds, [Badge('simulated'), ` Win ${fmtPct(r.winRate)} · Top 5 ${fmtPct(r.top5Rate)} · avg place ${r.avgRank} in 200 seeded finals vs a generic field.`]);
  }, 'ghost');
  const save = Button('Save roster', async () => {
    if (st.picks.length !== st.size) { toast(`Pick ${st.size} players first`); return; }
    const name = st.name.trim() || st.picks.map((p) => p.handle).join(' / ');
    const members = st.picks.map(memberOf);
    await api.saveRoster({ name, size: st.size, members, strength: teamStrength(members) });
    toast(`Saved ${name}`); st.picks = []; draw(); saved.update();
  });
  draw();
  return h('div.page', PageHead('Draft Mode', 'Pick a duo or trio from real pros, check the sim odds and save the roster.'),
    h('div.draft-grid',
      Card({ title: 'Your squad' },
        ChoiceField({ label: 'Format', options: [{ value: 2, label: 'Duo' }, { value: 3, label: 'Trio' }], value: 3, onChange: (v) => { st.size = v; st.picks = st.picks.slice(0, v); draw(); } }),
        slots, meter,
        TextField({ label: 'Roster name (optional)', maxLength: 30, onInput: (v) => { st.name = v; } }),
        h('div.form-actions', save, estimate), odds),
      Card({ title: 'Player pool' },
        h('div.filters', TextField({ label: 'Search', placeholder: 'Player or team', onInput: (v) => { st.q = v; pool.update(); } }),
          ChoiceField({ label: 'Region', options: regionOptions(), value: 'ALL', onChange: (v) => { st.region = v; pool.update(); } })),
        pool.el)),
    Card({ title: 'Saved rosters', action: LinkButton('Use in a tournament', '#/tournaments', 'text') }, saved.el));
}
