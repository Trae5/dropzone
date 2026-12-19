// Shared player card (P1). PlayerCard is the existing full card (ui.js); PlayerRow is the dense one-line version
// used by hubs, standings and rosters. Both show "No data" instead of guessing a missing stat.
import { h } from './dom.js';
import { PlayerCard as FullCard, Badge, fmtNum, fmtMoney } from './ui.js';
import { Portrait } from './portrait.js';

export const PlayerCard = (p, opts) => FullCard(p, opts);
const v = (f) => (f && typeof f === 'object' ? f.value : f);

export function PlayerRow(p, { meta } = {}) {
  const pr = v(p.pr), earn = v(p.earnings), ovr = p.sim && p.sim.ovr;
  return h('a.prow', { href: `#/players/${encodeURIComponent(p.id)}` },
    Portrait({ handle: p.handle, playerId: p.id, size: 'sm', dev: p.isDevFixture }),
    h('span.prow-main', h('span.prow-name', p.handle, p.isDevFixture ? Badge('dev') : null), h('span.prow-sub', [p.region, v(p.team)].filter(Boolean).join(' · ') || 'No team on record')),
    h('span.prow-stats',
      h('span', { title: 'Power Ranking (sourced)' }, 'PR ', typeof pr === 'number' ? fmtNum(pr) : h('span.nodata', 'No data')),
      h('span', { title: 'Earnings (sourced)' }, typeof earn === 'number' ? fmtMoney(earn) : h('span.nodata', 'No data')),
      h('span.prow-ovr', { title: 'DropZone sim OVR (not a real stat)' }, typeof ovr === 'number' ? `${ovr} OVR` : '–')),
    meta ? h('span.prow-meta', meta) : null);
}
