// Shared leaderboard (P1): ranked rows from world.rankPlayers(). Shows how many players have no sourced value.
import { h } from './dom.js';
import { Table, fmtNum, fmtMoney } from './ui.js';

const FMT = { pr: fmtNum, earnings: fmtMoney, ovr: (x) => String(x) };
const LABEL = { pr: 'PR', earnings: 'Earnings', ovr: 'Sim OVR' };
export function Leaderboard({ rows = [], metric = 'pr', missing = 0, caption, empty = 'No sourced numbers yet.' } = {}) {
  const fmt = FMT[metric] || fmtNum;
  return h('div.lboard',
    Table({ compact: true, caption, empty, columns: [
      { key: 'rank', label: '#', num: true },
      { key: 'player', label: 'Player', render: (r) => h('a', { href: `#/players/${encodeURIComponent(r.player.id)}` }, r.player.handle) },
      { key: 'region', label: 'Region', render: (r) => r.player.region || '' },
      { key: 'team', label: 'Team', render: (r) => (r.player.team && r.player.team.value) || '' },
      { key: 'value', label: LABEL[metric] || metric, num: true, render: (r) => fmt(r.value) },
    ], rows }),
    missing > 0 ? h('p.muted.small', `${missing} player${missing === 1 ? '' : 's'} not ranked: no sourced ${LABEL[metric] || metric} yet.`) : null,
    metric === 'ovr' ? h('p.muted.small', 'Sim OVR is a DropZone rating built from sourced stats, not an official number.') : null);
}
