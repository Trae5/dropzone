// Play hub (P1): every game mode in one place, plus the shared game clock. Links keep the original URLs.
import { h } from '../components/dom.js';
import { PageHead, Badge, Button, Icon } from '../components/ui.js';
import { gameClock } from '../data/saves.js';
import { label as clockLabel } from '../engine/clock.js';
import { Page } from '../components/layout.js';

export const PLAY_LINKS = [
  { href: '#/career', icon: 'career', title: 'Career Mode', body: 'Create your own player, pick a starting era, train, and climb a 56-day season.' },
  { href: '#/draft', icon: 'draft', title: 'Draft Mode', body: 'Draft a trio from real pros and run it through the seeded tournament sim.' },
  { href: '#/coop', icon: 'players', title: 'Co-op & Vs a friend', body: 'Start a duo or trio lobby with friends on one calendar, or race a friend from the same start. Join by lobby code.' },
  { href: '#/squad-draft', icon: 'draft', title: 'Squad Draft and Daily Draft', body: 'Open packs of real pros from one real event, add loot, pick a drop, then simulate or play it. New event every day.' },
  { href: '#/minigames', icon: 'bolt', title: 'Mini Games', body: 'Quick games with real pros: higher or lower earnings, who won the final, and guess the placement. Best scores saved on this device.' },
  { href: '#/manager', icon: 'manager', title: 'Manager Mode', body: 'Build an org and roster from real pros and manage it.' },
  { href: '#/tournaments', icon: 'tournaments', title: 'Tournaments', body: 'Simulated tournaments, plus official results where the data file has them.' },
];

export async function PlayPage() {
  let clock = null;
  try { clock = await gameClock(); } catch { clock = null; }
  const now = h('b.clock-now', clock ? clockLabel(clock.now().day) : 'Clock unavailable');
  const unsub = clock ? clock.subscribe((i) => { now.textContent = clockLabel(i.day); }) : null;
  void unsub;
  return Page({ layout: 'hub', section: 'play', active: '#/play', cls: 'hub' },
    PageHead('Play', 'All game modes. Your saves stay on this device for now.'),
    h('ul.hub-list', PLAY_LINKS.map((l) => h('li', h('a.hub-row', { href: l.href }, Icon(l.icon), h('span.hub-main', h('span.hub-t', l.title), h('span.hub-b', l.body)))))),
    h('section.clock',
      h('div.clock-head', h('span.sec-t', 'World clock'), Badge('simulated')),
      h('p', now),
      h('p.muted.small', 'One shared clock for DropZone’s simulated world. It only moves when you advance it. Career seasons keep their own day count.'),
      clock ? Button('Advance 1 day', async () => { await clock.advance(1); }, 'ghost') : null));
}
