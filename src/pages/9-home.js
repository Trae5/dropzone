import { h } from '../components/dom.js';
import { Card, PlayerCard, Table, Badge, SourceLink, EmptyState, LinkButton, Icon, fmtNum, fmtDate } from '../components/ui.js';
import { DataState, DataStamp } from './common.js';
import { NEWS } from '../data/news.js';

const MODES = [
  { href: '#/career', icon: 'career', t: 'Career Mode', d: 'Start as an unknown and climb divisions.' },
  { href: '#/draft', icon: 'draft', t: 'Draft Mode', d: 'Build a duo or trio from real pros.' },
  { href: '#/manager', icon: 'manager', t: 'Manager Mode', d: 'Found your own org.' },
  { href: '#/tournaments', icon: 'tournaments', t: 'Tournaments', d: 'Run seeded FNCS-style sims.' },
];

export async function HomePage({ api }) {
  const [profile, ds, tours, sims, lb] = await Promise.all([api.getProfile(), api.dataset(), api.getTournaments(), api.getSimResults(), api.getLeaderboard({ metric: 'pr', limit: 10 })]);
  const hasPlayers = ds.players.length > 0;
  const featured = [...tours.official.slice(0, 2).map((t) => ({ ...t, off: true })), ...tours.formats].slice(0, 3);
  return h('div.page.home',
    h('section.hero',
      h('div.hero-text',
        h('p.kicker', 'DropZone · Fortnite esports simulator'),
        h('h1.hero-title', profile.displayName ? `Welcome back, ${profile.displayName}.` : 'Drop in. Build a legacy.'),
        h('p.hero-sub', 'Real pros, sourced stats, and a seeded sim engine. Draft a squad, run an FNCS-style final, and see who holds up.'),
        h('div.hero-cta', LinkButton('Start a career', '#/career', 'primary'), LinkButton('Simulate a final', '#/tournaments/sim-pro-series-trios', 'ghost'))),
      h('div.hero-art', { 'aria-hidden': 'true' }, h('div.ring.r1'), h('div.ring.r2'), h('div.ring.r3'), h('div.hero-pin', Icon('bolt')))),
    h('div.quick', MODES.map((m) => h('a.quick-tile', { href: m.href }, h('span.quick-ic', Icon(m.icon)), h('span.quick-t', m.t), h('span.quick-d', m.d)))),
    h('div.home-grid',
      Card({ title: 'Featured tournaments', action: LinkButton('All', '#/tournaments', 'text'), class: 'span-2' },
        h('div.feat', featured.map((t) => h('a.feat-card', { href: `#/tournaments/${encodeURIComponent(t.id)}` },
          h('div.feat-top', t.off ? Badge('historical') : Badge('simulated'), h('span.feat-mode', t.mode || '')),
          h('div.feat-name', t.name),
          h('div.feat-sub', t.off ? fmtDate(t.date) : `${t.teams} teams · ${t.games} games`))))),
      Card({ title: 'Upcoming events' },
        tours.events.length ? h('ul.list', tours.events.slice(0, 5).map((e) => h('li', h('span', e.name), h('span.muted', fmtDate(e.date)), SourceLink(e))))
          : EmptyState({ title: 'No real event schedule loaded yet', body: 'Official dates will appear here, each with its source, once the data file includes them.' })),
      Card({ title: 'Top-ranked players', action: LinkButton('Players', '#/players', 'text'), class: 'span-2' },
        hasPlayers ? h('div.grid-cards', lb.rows.slice(0, 4).map((p) => PlayerCard(p))) : DataState(ds.status, ds.message),
        DataStamp(ds)),
      Card({ title: 'DropZone news' },
        h('ul.news', NEWS.map((n) => h('li', h('span.news-date', fmtDate(n.date)), h('span.news-t', n.title), h('span.news-b', n.body))))),
      Card({ title: 'Recent results' },
        (tours.official.length || sims.length) ? h('ul.list', [
          ...tours.official.slice(0, 3).map((t) => h('li', Badge('historical'), h('a', { href: `#/tournaments/${encodeURIComponent(t.id)}` }, t.name), h('span.muted', t.results[0] ? `Winner: ${t.results[0].team || t.results[0].players || ''}` : ''))),
          ...sims.slice(0, 3).map((s) => h('li', Badge('simulated'), h('a', { href: `#/tournaments/${encodeURIComponent(s.formatId)}` }, s.name), h('span.muted', `Winner: ${s.winner}`))),
        ]) : EmptyState({ title: 'No results yet', body: 'Run a simulation in Tournaments and it shows up here, badged Simulated.', action: LinkButton('Go to Tournaments', '#/tournaments') })),
      Card({ title: 'Global leaderboard', action: LinkButton('Full board', '#/leaderboards', 'text'), class: 'span-2' },
        hasPlayers ? Table({ compact: true, columns: [
          { key: 'r', label: '#', num: true, render: (_, i) => i + 1 },
          { key: 'handle', label: 'Player', render: (p) => h('a', { href: `#/players/${encodeURIComponent(p.id)}` }, p.handle) },
          { key: 'region', label: 'Region' },
          { key: 'pr', label: 'PR', num: true, render: (p) => fmtNum(p.pr.value) },
        ], rows: lb.rows.slice(0, 5), empty: 'No sourced PR yet.' }) : DataState(ds.status, ds.message))));
}
