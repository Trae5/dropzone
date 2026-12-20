import { h, region } from '../components/dom.js';
import { Portrait, portraitFor, PortraitCredit } from '../components/portrait.js';
import { Card, PlayerCard, Table, Badge, Fact, SourceLink, AsOf, StatBar, Tabs, EmptyState, PageHead, TextField, ChoiceField, LinkButton, fmtNum, fmtMoney, fmtPct, fmtDate } from '../components/ui.js';
import { DataState, DataStamp, regionOptions } from './common.js';
import { RATING_DEFS, OVR_HOW } from '../sim/ratings.js';
import { Page } from '../components/layout.js';

export async function PlayersPage({ api }) {
  const st = { q: '', region: 'ALL', team: 'ALL', sort: 'pr' };
  const teams = await api.getTeams();
  const results = region(async () => {
    const r = await api.getPlayers(st);
    if (r.status === 'missing' || r.status === 'error') return DataState(r.status, r.message, () => results.update());
    if (!r.players.length) return EmptyState({ title: 'No players match', body: 'Try another region, team or search.' });
    return h('div', h('p.count', `${r.players.length} player${r.players.length === 1 ? '' : 's'}`), h('div.grid-cards', r.players.map((p) => PlayerCard(p))));
  });
  const ds = await api.dataset();
  const filters = h('div.filters',
    TextField({ label: 'Search', placeholder: 'Player or team', onInput: (v) => { st.q = v; results.update(); } }),
    ChoiceField({ label: 'Region', options: regionOptions(), value: 'ALL', onChange: (v) => { st.region = v; results.update(); } }),
    ChoiceField({ label: 'Team', select: true, options: [{ value: 'ALL', label: 'All teams' }, { value: 'NONE', label: 'No team listed' }, ...teams.map((t) => ({ value: t, label: t }))], value: 'ALL', onChange: (v) => { st.team = v; results.update(); } }),
    ChoiceField({ label: 'Sort by', options: [{ value: 'pr', label: 'PR' }, { value: 'earnings', label: 'Earnings' }, { value: 'ovr', label: 'Sim OVR' }, { value: 'handle', label: 'A to Z' }], value: 'pr', onChange: (v) => { st.sort = v; results.update(); } }));
  results.update();
  return Page({ layout: 'list', section: 'competitive', active: '#/players' }, PageHead('Players', 'Real Fortnite pros. Every stat is sourced; anything without a source shows “No data”.'), DataStamp(ds), Card({}, filters), results.el);
}

const range = (f) => (f && (f.from || f.to) ? `${fmtDate(f.from) || '?'} to ${fmtDate(f.to) || '?'}` : '');
const STAT_ROWS = [
  ['elimsPerGame', 'Eliminations per game', (v) => v.toFixed(2)], ['avgPlacement', 'Average placement', (v) => v.toFixed(1)],
  ['wins', 'Wins', fmtNum], ['games', 'Games', fmtNum], ['top10Rate', 'Top-10 rate', fmtPct],
];

export async function PlayerPage({ api, params }) {
  const p = await api.getPlayer(decodeURIComponent(params[0]));
  if (!p) {
    const ds = await api.dataset();
    return Page({ layout: 'detail', section: 'competitive', active: '#/players' }, PageHead('Player not found'), ds.players.length ? EmptyState({ title: 'No player with that id', action: LinkButton('Back to players', '#/players') }) : DataState(ds.status, ds.message));
  }
  const sk = p.skills, s = sk.stats;
  const recent = p.placements.slice(0, 5);
  const placementsTable = (rows) => Table({ empty: 'No sourced placements yet.', columns: [
    { key: 'event', label: 'Event' }, { key: 'date', label: 'Date', render: (r) => fmtDate(r.date) },
    { key: 'mode', label: 'Mode', render: (r) => r.mode || '' }, { key: 'placement', label: 'Place', num: true, render: (r) => `#${r.placement}` },
    { key: 'points', label: 'Pts', num: true, render: (r) => (r.points ?? '') }, { key: 'prize', label: 'Prize', num: true, render: (r) => (typeof r.prize === 'number' ? fmtMoney(r.prize) : '') },
    { key: 'src', label: 'Source', render: (r) => h('span', Badge('historical'), ' ', SourceLink(r)) }], rows });
  const skills = () => h('div.skills',
    h('div.skill-facts',
      h('div', h('span.k', 'Role'), Fact(sk.role)), h('div', h('span.k', 'Playstyle'), Fact(sk.playstyle)), h('div', h('span.k', 'Input'), Fact(sk.input))),
    h('div.two',
      h('div', h('h3', 'Strengths'), sk.strengths.length ? h('ul.facts', sk.strengths.map((f) => h('li', f.value, ' ', SourceLink(f)))) : h('p.nodata', 'No data')),
      h('div', h('h3', 'Weaknesses'), sk.weaknesses.length ? h('ul.facts', sk.weaknesses.map((f) => h('li', f.value, ' ', SourceLink(f)))) : h('p.nodata', 'No data'))),
    h('h3', 'Sourced stats'),
    Table({ columns: [{ key: 'l', label: 'Stat' }, { key: 'v', label: 'Value', num: true }, { key: 'r', label: 'Date range' }, { key: 's', label: 'Source' }],
      rows: STAT_ROWS.map(([k, l, f]) => ({ l, v: s[k] ? f(s[k].value) : h('span.nodata', 'No data'), r: range(s[k]), s: s[k] ? SourceLink(s[k]) : '' })) }),
    h('h3', 'Event finishes'),
    Table({ empty: 'No sourced event finishes.', columns: [{ key: 'event', label: 'Event' }, { key: 'date', label: 'Date', render: (r) => fmtDate(r.date) }, { key: 'placement', label: 'Place', num: true, render: (r) => `#${r.placement}` }, { key: 's', label: 'Source', render: (r) => SourceLink(r) }], rows: s.eventFinishes }),
    h('div.simbox',
      h('div.simbox-head', h('div', h('h3', 'DropZone sim ratings'), h('p.muted', 'Game numbers for the simulator, worked out from the sourced stats above. Not real-world stats.')),
        h('div.ovr-big', h('span', p.sim.ovr ?? '–'), h('small', 'OVR'))),
      h('p.how', OVR_HOW, p.sim.ovr === null ? ' This player has too little sourced data, so sims use an unrated default of 60.' : ''),
      h('div.bars', RATING_DEFS.map((d) => StatBar({ label: d.label, value: p.sim.ratings[d.key], how: d.how })))));
  const history = () => Table({ empty: 'No sourced team history.', columns: [{ key: 'team', label: 'Team' }, { key: 'from', label: 'From', render: (r) => fmtDate(r.from) }, { key: 'to', label: 'To', render: (r) => (r.to ? fmtDate(r.to) : 'Present') }, { key: 's', label: 'Source', render: (r) => SourceLink(r) }], rows: p.history });
  const pt = p.isDevFixture ? null : portraitFor(p.id);
  const credit = PortraitCredit(pt); // only when a real, licensed photo is shown
  const face = Portrait({ handle: p.handle, playerId: p.id, portrait: pt, size: 'lg', dev: p.isDevFixture, onFallback: () => credit && credit.parentNode && credit.parentNode.removeChild(credit) });
  return Page({ layout: 'detail', section: 'competitive', active: '#/players', cls: 'profile' },
    h('a.back', { href: '#/players' }, '← Players'),
    h('header.prof-head',
      h('div.prof-face', face, credit),
      h('div.prof-id', h('h1', p.handle), p.isDevFixture && Badge('dev'),
        h('p.prof-sub', p.region, p.team ? h('span', ' · ', p.team.value, ' ', SourceLink(p.team)) : ''),
        h('p.datastamp', `Data as of ${p.asOf ? fmtDate(p.asOf) : 'unknown'}`, p.source ? h('span', ' · ', SourceLink({ source: p.source, sourceName: p.sourceName }, `Source: ${p.sourceName}`)) : '')),
      h('div.prof-stats',
        h('div.kpi', h('span.kpi-l', 'Power Ranking'), Fact(p.pr, fmtNum)),
        h('div.kpi', h('span.kpi-l', 'Earnings'), Fact(p.earnings, fmtMoney)),
        h('div.kpi', h('span.kpi-l', 'Sim OVR'), h('span.fact-v', p.sim.ovr ?? 'No data'), h('span.fact-meta', 'DropZone sim rating')))),
    Tabs([
      { id: 'overview', label: 'Overview', render: () => h('div', h('h3', 'Recent performances'), placementsTable(recent)) },
      { id: 'skills', label: 'Skills', render: skills },
      { id: 'placements', label: 'Placements', render: () => placementsTable(p.placements) },
      { id: 'history', label: 'History', render: history },
    ]));
}
