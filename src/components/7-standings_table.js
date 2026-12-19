// Shared standings table (P1): sim standings and official results use the same dense table.
import { h } from './dom.js';
import { Table, Badge, fmtNum, fmtMoney } from './ui.js';

// rows: [{ rank, team|name, points?, elims?, wins?, prize?, highlight? }]; source: 'simulated' | 'historical'
export function StandingsTable({ rows = [], source, caption, limit = 100, empty = 'No standings yet.' } = {}) {
  const shown = rows.slice(0, limit);
  const has = (k) => shown.some((r) => typeof r[k] === 'number');
  const cols = [
    { key: 'rank', label: '#', num: true },
    { key: 'team', label: 'Team', render: (r) => h('span', { class: r.highlight ? 'hl' : null }, r.team || r.name || r.players || '–') },
    has('wins') && { key: 'wins', label: 'Wins', num: true },
    has('elims') && { key: 'elims', label: 'Elims', num: true },
    has('points') && { key: 'points', label: 'Pts', num: true, render: (r) => (typeof r.points === 'number' ? fmtNum(r.points) : '') },
    has('prize') && { key: 'prize', label: 'Prize', num: true, render: (r) => (typeof r.prize === 'number' ? fmtMoney(r.prize) : '') },
  ].filter(Boolean);
  return h('div.standings', source ? h('div.standings-src', Badge(source)) : null, Table({ compact: true, caption, empty, columns: cols, rows: shown }));
}
