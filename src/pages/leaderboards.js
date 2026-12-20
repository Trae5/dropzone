import { Portrait } from '../components/portrait.js';
import { h, region } from '../components/dom.js';
import { Card, Table, Tabs, SourceLink, PageHead, ChoiceField, fmtNum, fmtMoney, fmtDate, Badge } from '../components/ui.js';
import { DataState, DataStamp, regionOptions } from './common.js';
import { Page } from '../components/layout.js';

export async function LeaderboardsPage({ api }) {
  const st = { region: 'ALL' };
  const board = (metric) => {
    const r = region(async () => {
      const lb = await api.getLeaderboard({ region: st.region, metric });
      if (lb.status === 'missing' || lb.status === 'error') return DataState(lb.status, lb.message);
      const fmt = metric === 'pr' ? fmtNum : fmtMoney;
      return h('div', Table({ empty: `No sourced ${metric === 'pr' ? 'PR' : 'earnings'} for this region yet.`, columns: [
        { key: 'r', label: '#', num: true, render: (_, i) => h('span.rank', { class: i < 3 ? `rank-${i + 1}` : null }, i + 1) },
        { key: 'p', label: 'Player', render: (p) => h('a.lb-who', { href: `#/players/${encodeURIComponent(p.id)}` }, Portrait({ handle: p.handle, playerId: p.id, size: 'sm', dev: p.isDevFixture }), h('span', p.handle, p.isDevFixture ? ' (dev)' : '')) },
        { key: 'region', label: 'Region' }, { key: 't', label: 'Team', render: (p) => (p.team ? p.team.value : '') },
        { key: 'v', label: metric === 'pr' ? 'PR' : 'Earnings', num: true, render: (p) => fmt(p[metric].value) },
        { key: 's', label: 'Source', render: (p) => h('span', SourceLink(p[metric]), ' ', h('span.asof', p[metric].asOf ? fmtDate(p[metric].asOf) : '')) }], rows: lb.rows }),
        lb.missingCount ? h('p.muted.small', `${lb.missingCount} player${lb.missingCount === 1 ? '' : 's'} with no sourced ${metric === 'pr' ? 'PR' : 'earnings'} aren’t ranked here.`) : null);
    });
    r.update(); return r;
  };
  let boards = [];
  const tabs = Tabs([
    { id: 'pr', label: 'Power Ranking', render: () => { const b = board('pr'); boards = [b]; return b.el; } },
    { id: 'earnings', label: 'Earnings', render: () => { const b = board('earnings'); boards = [b]; return b.el; } },
  ]);
  const ds = await api.dataset();
  return Page({ layout: 'list', section: 'competitive', active: '#/leaderboards' }, PageHead('Leaderboards', 'Real rankings from sourced data, globally or by region.'), DataStamp(ds),
    Card({}, ChoiceField({ label: 'Region', options: regionOptions(), value: 'ALL', onChange: (v) => { st.region = v; boards.forEach((b) => b.update()); } })),
    Card({}, h('p.muted.small', Badge('historical'), ' Official figures only. Simulated results never feed these boards.'), tabs));
}
