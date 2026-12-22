// Competitive hub (P1): calendar, results, players, teams, rankings, head-to-head and a labelled news placeholder.
// Built only on the existing real data file through data/world.js. Empty until data/players_real.json exists.
import { h, clear } from '../components/dom.js';
import { PageHead, Tabs, Badge, SourceLink, EmptyState, LinkButton, Table, fmtDate, fmtNum, fmtMoney } from '../components/ui.js';
import { PlayerRow } from '../components/player_card.js';
import { StandingsTable } from '../components/standings_table.js';
import { Leaderboard } from '../components/leaderboard.js';
import { loadWorld, rankPlayers, headToHead, resultsFrom, calendarFrom } from '../data/world.js';
import { DataState, DataStamp } from './common.js';
import { NEWS } from '../data/news.js';
import { Page } from '../components/layout.js';

export const COMPETITIVE_TABS = ['calendar', 'results', 'players', 'teams', 'rankings', 'h2h', 'news'];

export async function CompetitivePage({ api, params = [] }) {
  const world = await loadWorld(api);
  const has = world.players.length > 0;
  const noData = () => DataState(world.status, world.message, null);
  const tabs = [
    { id: 'calendar', label: 'Calendar', render: () => CalendarTab(world) },
    { id: 'results', label: 'Results', render: () => ResultsTab(world) },
    { id: 'players', label: 'Players', render: () => (has ? PlayersTab(world) : noData()) },
    { id: 'teams', label: 'Teams', render: () => (has ? TeamsTab(world) : noData()) },
    { id: 'rankings', label: 'Rankings', render: () => (has ? RankingsTab(world) : noData()) },
    { id: 'h2h', label: 'Head-to-head', render: () => (has ? H2HTab(world) : noData()) },
    { id: 'news', label: 'News', render: () => NewsTab() },
  ];
  const active = COMPETITIVE_TABS.includes(params[0]) ? params[0] : 'calendar';
  return Page({ layout: 'tool', section: 'competitive', active: '#/competitive', cls: 'comp' },
    PageHead('Competitive', 'Real pro scene: schedule, results, players, teams and rankings. Every fact links to its source.', LinkButton('Tournament History', '#/history'), LinkButton('Pro Database', '#/pros', 'ghost'), LinkButton('Maps', '#/maps', 'ghost')),
    h('div.comp-sum',
      h('span', h('b', String(world.players.length)), ' players'),
      h('span', h('b', String(world.teams.length)), ' teams'),
      h('span', h('b', String(world.tournaments.length)), ' official events'),
      h('span', h('b', String(calendarFrom(world).upcoming.length)), ' upcoming')),
    Tabs(tabs, { active }),
    DataStamp(world));
}

function CalendarTab(world) {
  const cal = calendarFrom(world);
  if (!cal.upcoming.length && !cal.past.length) return EmptyState({ title: 'No real schedule loaded yet', body: 'Official dates appear here, each with its source, once the data file includes events or tournaments.' });
  const row = (x) => h('li.cal-row', h('span.cal-date', fmtDate(x.date)), h('span.cal-name', x.id ? h('a', { href: `#/tournaments/${encodeURIComponent(x.id)}` }, x.name) : x.name), x.region ? h('span.muted', x.region) : null, SourceLink(x));
  return h('div.cal',
    h('h3.sec-t', 'Upcoming'), cal.upcoming.length ? h('ul.cal-list', cal.upcoming.map(row)) : h('p.muted', 'Nothing upcoming in the data file.'),
    h('h3.sec-t', 'Past'), cal.past.length ? h('ul.cal-list', cal.past.slice(0, 30).map(row)) : h('p.muted', 'No past events in the data file.'));
}

function ResultsTab(world) {
  const res = resultsFrom(world.tournaments);
  if (!res.length) return EmptyState({ title: 'No official results loaded yet', body: 'Results come only from the sourced data file. Simulated results live in Play → Tournaments.', action: LinkButton('Open Tournaments', '#/tournaments') });
  return h('div.results', res.map((r) => {
    const t = world.tournaments.find((x) => x.id === r.id);
    return h('section.res',
      h('div.res-head', Badge('historical'), h('a.res-name', { href: `#/tournaments/${encodeURIComponent(r.id)}` }, r.name), h('span.muted', [fmtDate(r.date), r.region, r.mode].filter(Boolean).join(' · ')), SourceLink(r)),
      StandingsTable({ rows: [...t.results].sort((a, b) => a.rank - b.rank), limit: 5, caption: `${r.name} top 5` }));
  }));
}

function PlayersTab(world) {
  const list = [...world.players].sort((a, b) => String(a.handle).localeCompare(String(b.handle)));
  return h('div.prow-list', list.map((p) => PlayerRow(p)), h('p.muted.small', LinkButton('Search and filter all players', '#/players', 'text')));
}

function TeamsTab(world) {
  if (!world.teams.length) return EmptyState({ title: 'No teams on record', body: 'Teams appear once real players have a sourced team in the data file.' });
  return Table({ compact: true, caption: 'Teams from real players’ sourced team field', columns: [
    { key: 'name', label: 'Team', render: (t) => h('b', t.name) },
    { key: 'players', label: 'Players', render: (t) => h('span', t.players.map((p, i) => [i ? ', ' : '', h('a', { href: `#/players/${encodeURIComponent(p.id)}` }, p.handle)])) },
    { key: 'regions', label: 'Region', render: (t) => t.regions.join(', ') },
    { key: 'pr', label: 'PR total', num: true, render: (t) => (t.prKnown ? fmtNum(t.prTotal) : h('span.nodata', 'No data')) },
    { key: 'earn', label: 'Earnings', num: true, render: (t) => (t.earningsKnown ? fmtMoney(t.earnings) : h('span.nodata', 'No data')) },
  ], rows: world.teams });
}

function RankingsTab(world) {
  let metric = 'pr';
  const out = h('div.rank-out');
  const draw = () => { clear(out); const r = rankPlayers(world.players, metric, { limit: 50 }); out.appendChild(Leaderboard({ rows: r.rows, metric, missing: r.missing, caption: `Ranked by ${metric}` })); sync(); };
  const opts = [['pr', 'PR'], ['earnings', 'Earnings'], ['ovr', 'Sim OVR']];
  const btns = opts.map(([id, l]) => h('button.seg', { type: 'button', role: 'radio', 'aria-checked': 'false', on: { click: () => { metric = id; draw(); } } }, l));
  const sync = () => btns.forEach((b, i) => b.setAttribute('aria-checked', String(opts[i][0] === metric)));
  draw();
  return h('div', h('div.segs', { role: 'radiogroup', 'aria-label': 'Rank by' }, btns), out, h('p.muted.small', LinkButton('Full leaderboards', '#/leaderboards', 'text')));
}

function H2HTab(world) {
  const pool = rankPlayers(world.players, 'pr', { limit: 16 }).rows.map((r) => r.player);
  const pick = pool.length >= 2 ? pool : [...world.players].slice(0, 16);
  if (pick.length < 2) return EmptyState({ title: 'Need at least two real players', body: 'Head-to-head compares two real pros on events they both played.' });
  let a = pick[0], b = pick[1];
  const out = h('div.h2h-out');
  const group = (side) => {
    const btns = pick.map((p) => h('button.seg', { type: 'button', role: 'radio', 'aria-checked': 'false', on: { click: () => { if (side === 'a') a = p; else b = p; draw(); } } }, p.handle));
    return { el: h('div.segs.segs-wrap', { role: 'radiogroup', 'aria-label': side === 'a' ? 'Player A' : 'Player B' }, btns), sync: () => btns.forEach((x, i) => x.setAttribute('aria-checked', String(pick[i] === (side === 'a' ? a : b)))) };
  };
  const ga = group('a'), gb = group('b');
  const draw = () => {
    ga.sync(); gb.sync(); clear(out);
    if (a.id === b.id) { out.appendChild(h('p.muted', 'Pick two different players.')); return; }
    const r = headToHead(a, b, world.tournaments);
    out.appendChild(h('div.h2h-score', h('span', h('b', a.handle), ` ${r.aWins}`), h('span.muted', ` – ${r.ties} even – `), h('span', `${r.bWins} `, h('b', b.handle))));
    out.appendChild(r.rows.length ? Table({ compact: true, caption: 'Shared events', columns: [
      { key: 'event', label: 'Event' }, { key: 'date', label: 'Date', render: (x) => fmtDate(x.date) },
      { key: 'a', label: a.handle, num: true }, { key: 'b', label: b.handle, num: true }], rows: r.rows })
      : EmptyState({ title: 'No shared events on record', body: 'These two have no event in the data file where both have a recorded placement.' }));
  };
  draw();
  return h('div.h2h', h('p.h2h-l', 'Player A'), ga.el, h('p.h2h-l', 'Player B'), gb.el, out);
}

function NewsTab() {
  return h('div.news-ph',
    h('div.ph-note', Badge('placeholder', 'Placeholder'), h('span', ' Esports news is not wired up yet. No headlines are made up; real, sourced news comes in a later phase.')),
    h('h3.sec-t', 'DropZone changelog (site updates, not esports news)'),
    h('ul.news', NEWS.map((n) => h('li', h('span.news-date', fmtDate(n.date)), h('span.news-t', n.title), h('span.news-b', n.body)))));
}
