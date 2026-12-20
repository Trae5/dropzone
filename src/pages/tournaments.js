import { h, region, clear, append } from '../components/dom.js';
import { Card, Badge, PageHead, Table, TextField, ChoiceField, Button, toast, EmptyState, LinkButton, SourceLink, fmtDate, fmtMoney } from '../components/ui.js';
import { DataState } from './common.js';
import { simulateTournament, genericField, teamStrength } from '../sim/engine.js';
import { scoringRows } from '../sim/scoring.js';
import { SCORING } from '../sim/config.js';
import { memberOf } from './draft.js';
import { Page } from '../components/layout.js';

export async function TournamentsPage({ api }) {
  const [t, sims, ds] = await Promise.all([api.getTournaments(), api.getSimResults(), api.dataset()]);
  return Page({ layout: 'list', section: 'play', active: '#/tournaments' }, PageHead('Tournaments', 'Run seeded FNCS-style sims, or look back at real events with their sources.'),
    Card({ title: 'Simulated formats', kicker: 'DropZone formats' },
      h('div.feat', t.formats.map((f) => h('a.feat-card', { href: `#/tournaments/${f.id}` },
        h('div.feat-top', Badge('simulated'), h('span.feat-mode', f.mode)), h('div.feat-name', f.name),
        h('div.feat-sub', `${f.teams} ${f.size === 1 ? 'players' : 'teams'} · ${f.games} games · ${f.kind}`), h('p.muted.small', f.blurb))))),
    Card({ title: 'Official past events', kicker: 'Real results' },
      t.official.length ? Table({ columns: [
        { key: 'name', label: 'Event', render: (x) => h('a', { href: `#/tournaments/${encodeURIComponent(x.id)}` }, x.name) },
        { key: 'date', label: 'Date', render: (x) => fmtDate(x.date) }, { key: 'region', label: 'Region' },
        { key: 'b', label: '', render: () => Badge('historical') }, { key: 's', label: 'Source', render: (x) => SourceLink(x) }], rows: t.official })
        : (ds.players.length ? EmptyState({ title: 'No official events in the data file yet', body: 'Real past tournaments will appear here, each badged Official with its source.' }) : DataState(ds.status, ds.message))),
    Card({ title: 'Your recent sims' },
      sims.length ? Table({ columns: [
        { key: 'name', label: 'Event', render: (s) => h('a', { href: `#/tournaments/${s.formatId}` }, s.name) },
        { key: 'seed', label: 'Seed' }, { key: 'winner', label: 'Winner' }, { key: 'at', label: 'Run', render: (s) => fmtDate(s.at.slice(0, 10)) },
        { key: 'b', label: '', render: () => Badge('simulated') }], rows: sims }) : EmptyState({ title: 'No sims yet', body: 'Open a format above and press Simulate.' })),
    Card({ title: 'Play events in Career mode', kicker: 'Career' },
      h('p.muted', 'Ranked cups, cash cups and division events run on your career calendar, with quick or interactive matches. Full multi-round FNCS circuits come in a later career phase.'),
      LinkButton('Open Career', '#/career', 'primary')));
}

// Build the entrant list: picked saved rosters, then squads of real pros grouped by their sourced team, then a generic field.
export function buildField({ format, rosters = [], players = [], useReal = true, seed }) {
  const teams = rosters.filter((r) => r.size === format.size).map((r) => ({ id: r.id, name: r.name, members: r.members, mine: true }));
  if (useReal && players.length) {
    const used = new Set(teams.flatMap((t) => t.members.map((m) => m.id)));
    const byTeam = new Map();
    for (const p of players) if (!used.has(p.id) && p.team) (byTeam.get(p.team.value) || byTeam.set(p.team.value, []).get(p.team.value)).push(p);
    const groups = format.size === 1 ? players.filter((p) => !used.has(p.id)).map((p) => [p])
      : [...byTeam.values()].filter((g) => g.length >= format.size).map((g) => g.sort((a, b) => (b.sim.ovr ?? 0) - (a.sim.ovr ?? 0)).slice(0, format.size));
    groups.sort((a, b) => teamStrength(b.map(memberOf)) - teamStrength(a.map(memberOf)));
    for (const g of groups) { if (teams.length >= format.teams) break;
      teams.push({ id: 'real-' + g.map((p) => p.id).join('+'), name: format.size === 1 ? g[0].handle : `${g[0].team.value} squad`, members: g.map(memberOf), real: true }); }
  }
  const rest = Math.max(0, format.teams - teams.length);
  return [...teams, ...genericField(rest, seed, format.size)].slice(0, format.teams);
}

export async function TournamentPage({ api, params }) {
  const id = decodeURIComponent(params[0]);
  const t = await api.getTournament(id);
  if (!t) return Page({ layout: 'detail', section: 'play', active: '#/tournaments' }, PageHead('Tournament not found'), EmptyState({ title: 'No event with that id', action: LinkButton('Back to tournaments', '#/tournaments') }));
  if (t.type === 'official') {
    return Page({ layout: 'detail', section: 'play', active: '#/tournaments' }, h('a.back', { href: '#/tournaments' }, '← Tournaments'),
      PageHead(t.name, `${fmtDate(t.date)}${t.region ? ' · ' + t.region : ''}${t.mode ? ' · ' + t.mode : ''}`),
      h('p.datastamp', Badge('historical'), ' Real result. ', SourceLink(t, `Source: ${t.sourceName}`), t.asOf ? ` · checked ${fmtDate(t.asOf)}` : ''),
      Card({ title: 'Final standings' }, Table({ empty: 'No standings in the data file for this event.', columns: [
        { key: 'rank', label: '#', num: true }, { key: 'team', label: 'Team / players', render: (r) => r.team || (Array.isArray(r.players) ? r.players.join(', ') : r.players || '') },
        { key: 'points', label: 'Pts', num: true }, { key: 'prize', label: 'Prize', num: true, render: (r) => (typeof r.prize === 'number' ? fmtMoney(r.prize) : '') }], rows: t.results })));
  }
  const [ds, rosters] = await Promise.all([api.dataset(), api.getRosters()]);
  const fitting = rosters.filter((r) => r.size === t.size);
  const st = { seed: 'drop-' + new Date().toISOString().slice(0, 10), picked: new Set(fitting.slice(0, 1).map((r) => r.id)), useReal: true, game: 0 };
  const out = h('div.sim-out');
  const sc = SCORING[t.scoring];
  const rosterChips = fitting.length ? h('div.chips', fitting.map((r) => {
    const b = h('button.chip', { type: 'button', role: 'checkbox', 'aria-checked': String(st.picked.has(r.id)), on: { click: () => { st.picked.has(r.id) ? st.picked.delete(r.id) : st.picked.add(r.id); b.setAttribute('aria-checked', String(st.picked.has(r.id))); } } }, r.name);
    return b; })) : h('p.muted.small', `No saved ${t.size === 1 ? 'solo' : t.size === 2 ? 'duo' : 'trio'} rosters. `, t.size > 1 ? LinkButton('Draft one', '#/draft', 'text') : 'Solo formats use real pros directly.');
  const run = Button('Simulate', async () => {
    const seed = st.seed.trim() || '1';
    const field = buildField({ format: t, rosters: fitting.filter((r) => st.picked.has(r.id)), players: ds.players, useReal: st.useReal, seed });
    const res = simulateTournament({ teams: field, games: t.games, scoring: t.scoring, seed });
    const meta = new Map(field.map((f) => [f.id, f]));
    await api.saveSimResult({ formatId: t.id, name: t.name, seed, winner: res.standings[0].name });
    toast('Simulation finished'); renderResult(res, meta, seed);
  });
  const renderResult = (res, meta, seed) => {
    clear(out);
    const tag = (row) => { const m = meta.get(row.teamId); return m.mine ? Badge('neutral', 'Yours') : m.real ? Badge('neutral', 'Real pros') : Badge('neutral', 'Generic'); };
    const games = h('div');
    const drawGame = (g) => { clear(games); const m = res.matches[g]; append(games, [Table({ compact: true, columns: [
      { key: 'place', label: 'Place', num: true }, { key: 'n', label: 'Team', render: (r) => meta.get(r.teamId).name },
      { key: 'elims', label: 'Elims', num: true }, { key: 'points', label: 'Pts', num: true }], rows: m.results.slice(0, 10) })]); };
    append(out, [
      h('p.datastamp', Badge('simulated'), ` Seed “${seed}”. Same seed + same field = same result. Not a real result.`),
      Table({ columns: [
        { key: 'rank', label: '#', num: true, render: (r) => h('span.rank', { class: r.rank <= 3 ? `rank-${r.rank}` : null }, r.rank) },
        { key: 'name', label: 'Team', render: (r) => h('span', r.name, ' ', tag(r)) },
        { key: 'm', label: 'Players', render: (r) => r.members.map((x) => `${x.handle}${typeof x.ovr === 'number' ? ' ' + x.ovr : ''}`).join(', ') },
        { key: 'strength', label: 'Str', num: true }, { key: 'wins', label: 'Wins', num: true }, { key: 'elims', label: 'Elims', num: true },
        { key: 'avgPlace', label: 'Avg pl.', num: true }, { key: 'points', label: 'Pts', num: true }], rows: res.standings.slice(0, 15) }),
      res.standings.length > 15 ? h('p.muted.small', `Showing top 15 of ${res.standings.length}.`) : null,
      h('h3', 'Game by game (top 10)'),
      ChoiceField({ label: 'Game', options: res.matches.map((m, i) => ({ value: i, label: `G${m.game}` })), value: 0, onChange: drawGame }), games]);
    drawGame(0);
  };
  return Page({ layout: 'detail', section: 'play', active: '#/tournaments' }, h('a.back', { href: '#/tournaments' }, '← Tournaments'),
    PageHead(t.name, t.blurb),
    h('p.datastamp', Badge('simulated'), ` DropZone format · ${t.mode} · ${t.teams} ${t.size === 1 ? 'players' : 'teams'} · ${t.games} games`),
    h('div.draft-grid',
      Card({ title: 'Set up the sim' },
        h('div.field', h('span.field-l', 'Your rosters in this event'), rosterChips),
        ChoiceField({ label: 'Rest of the field', options: [{ value: true, label: 'Real pros + generic teams' }, { value: false, label: 'Generic teams only' }], value: true, onChange: (v) => { st.useReal = v; } }),
        !ds.players.length ? h('p.muted.small', 'Real player data isn’t loaded yet, so the field is generic teams (labelled “Field team”).') : h('p.muted.small', 'Real pros are grouped by their sourced team, top OVRs first. These are sim squads, not official rosters.'),
        TextField({ label: 'Seed', value: st.seed, maxLength: 24, onInput: (v) => { st.seed = v; } }),
        h('div.form-actions', run)),
      Card({ title: 'Scoring' }, h('p.muted.small', `Placement points + ${sc.elimPoints} per elimination.`),
        Table({ compact: true, columns: [{ key: 'range', label: 'Placement' }, { key: 'points', label: 'Pts', num: true }], rows: scoringRows(t.scoring) }))),
    Card({ title: 'Results' }, out.childNodes.length ? out : (append(out, [EmptyState({ title: 'Press Simulate to run this event' })]), out)));
}
