// Shared roster slot (P1): one seat in a duo/trio/org roster. Filled with a real player, or an honest empty seat.
import { h } from './dom.js';
import { Portrait } from './portrait.js';

export function RosterSlot({ index = 0, role, player = null, onClear, onPick, emptyLabel = 'Empty slot' } = {}) {
  const head = h('span.slot-n', `#${index + 1}`, role ? h('span.slot-role', role) : null);
  if (!player) {
    const body = h('span.slot-empty', emptyLabel);
    return onPick ? h('button.slot.slot-open', { type: 'button', on: { click: () => onPick(index) }, 'aria-label': `${emptyLabel}, pick a player` }, head, body)
      : h('div.slot.slot-open', head, body);
  }
  const ovr = player.sim && player.sim.ovr;
  return h('div.slot.slot-filled',
    head,
    Portrait({ handle: player.handle, playerId: player.id, size: 'sm', dev: player.isDevFixture }),
    h('a.slot-name', { href: `#/players/${encodeURIComponent(player.id)}` }, player.handle),
    h('span.slot-ovr', typeof ovr === 'number' ? `${ovr}` : '–'),
    onClear ? h('button.slot-x', { type: 'button', 'aria-label': `Remove ${player.handle}`, on: { click: () => onClear(index) } }, '×') : null);
}
export function RosterSlots({ size = 3, players = [], roles = [], ...rest } = {}) {
  return h('div.slots', { role: 'list' }, Array.from({ length: size }, (_, i) => h('div', { role: 'listitem' }, RosterSlot({ index: i, role: roles[i], player: players[i] || null, ...rest }))));
}
