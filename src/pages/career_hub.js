// Career Hub: one career's home. Every panel reads the saved state and every action goes
// through the api (advance / register / decide), so training feeds development, development
// feeds match performance, and results feed CR, division, XP, balance and news.
import { h, clear } from '../components/dom.js';
import { Card, Badge, Button, LinkButton, ConfirmButton, PageHead, EmptyState, ErrorState, Skeleton, Table, toast, fmtMoney, fmtNum } from '../components/ui.js';
import { Meter } from '../components/controls.js';
import { Portrait } from '../components/portrait.js';
import { ATTRIBUTES, ACTIVITIES, TRAINING, DIVISIONS } from '../engine/config.js';
import { sessionOutlook, attrCap } from '../engine/training.js';
import { EVENT_TYPES, eligibility, upcomingEvents, dayLabel, todayEvent, rankFor, levelFor, ordinal } from '../engine/career.js';
import { ovrOf } from '../engine/creation.js';

export const HUB_TABS = [
  { id: '', label: 'Overview' },
  { id: 'training', label: 'Training' },
  { id: 'calendar', label: 'Calendar' },
  { id: 'stats', label: 'Stats' },
  { id: 'history', label: 'History' },
];
const DAY_ACTIVITIES = ['scrims', 'ranked', 'vod', 'prep', 'rest'];

const divLabel = (d) => (DIVISIONS[d] && DIVISIONS[d].label) || `Division ${d}`;
const signed = (n) => (n > 0 ? `+${n}` : String(n));
const typeName = (t) => (EVENT_TYPES[t] && EVENT_TYPES[t].label) || t;

export async function CareerHubPage({ api, params = [] }) {
  const id = params[0];
  const tab = HUB_TABS.some((t) => t.id === (params[1] || '')) ? (params[1] || '') : '';
  const root = h('div.page.page-hub');
  let view = null, busy = false, lastReport = null;

  const fail = (e) => {
    if (e && e.code === 'STALE') { toast('This career changed in another tab. Reloaded the latest save.'); return load(); }
    toast((e && e.message) || 'That did not work. Try again.');
  };
  const act = async (fn) => {
    if (busy) return; busy = true; draw();
    try { const r = await fn(); if (r) { view = r; if (r.reports && r.reports.length) lastReport = r.reports[r.reports.length - 1]; else if (r.report) lastReport = { day: r.report.day, activity: 'event', event: r.report.event || r.report }; } }
    catch (e) { await fail(e); }
    busy = false; draw();
  };
  const advance = (body) => act(() => api.advanceCareer(id, { ...body, version: view.version }));
  const register = (eventId, unregister) => act(() => api.careerRegister(id, { eventId, unregister: !!unregister, version: view.version }));
  const decide = (option, simRest) => act(() => api.careerDecision(id, { option, simRest: !!simRest, version: view.version }));

  async function load() {
    clear(root); root.appendChild(Skeleton({ lines: 4 }));
    try { view = await api.getCareer(id); } catch (e) { view = null; if (!(e && e.status === 404)) { clear(root); root.appendChild(ErrorState({ title: 'Could not load this career', body: (e && e.message) || '', onRetry: load })); return; } }
    draw();
  }

  function draw() {
    clear(root);
    if (!view) {
      root.appendChild(PageHead('Career not found', 'This save does not exist on this device or account.'));
      root.appendChild(EmptyState({ title: 'No career here', body: 'It may have been deleted.', action: LinkButton('Back to careers', '#/career', 'ghost') }));
      return;
    }
    const s = view.state, p = s.player;
    root.appendChild(header(s, p));
    root.appendChild(h('nav.subnav', { 'aria-label': 'Career sections' }, HUB_TABS.map((t) =>
      h('a.subnav-link', { href: `#/career/${id}${t.id ? '/' + t.id : ''}`, 'aria-current': t.id === tab ? 'page' : null }, t.label))));
    const body = { '': overview, training, calendar, stats, history }[tab](s, p);
    root.appendChild(h('div.hub-body', { 'aria-busy': busy ? 'true' : 'false' }, body));
  }

  function header(s, p) {
    const ovr = ovrOf(p.attributes);
    return h('div.hub-head',
      Portrait({ handle: p.nickname, portrait: p.portrait || null, size: 'lg' }),
      h('div.hub-id',
        h('h1', p.displayName || p.nickname, ' ', Badge('simulated')),
        h('p.page-sub', `${p.role} · ${p.region} · ${divLabel(p.division)} · ${dayLabel(s)} (${s.year})`),
        h('div.hub-chips',
          chip('OVR', ovr), chip('CR', p.cr), chip('Level', levelFor(p.xp)), chip('Rank', rankFor(p.xp)),
          chip('Balance', fmtMoney(p.balance)), chip('Followers', fmtNum(p.followers || 0)))),
      h('div.page-actions', LinkButton('All careers', '#/career', 'ghost')));
  }
  const chip = (l, v) => h('span.chip', h('span.chip-l', l), h('b', String(v)));

  // ---------- Overview ----------
  function overview(s, p) {
    const ev = todayEvent(s);
    return h('div.hub-grid',
      Card({ title: 'Condition' },
        Meter('Energy', Math.round(p.energy), 100, p.energy < 30 ? 'warn' : ''),
        Meter('Fatigue', Math.round(p.fatigue || 0), 100, (p.fatigue || 0) > 60 ? 'warn' : ''),
        Meter('Readiness', p.readiness || 0, 10),
        h('p.how', `Form ${signed(Math.round((p.form || 0) * 10) / 10)} (range -10 to +10). Rest restores energy; training and events drain it.`)),
      Card({ title: s.pending ? 'Match in progress' : ev ? `Today: ${ev.name}` : `Today: ${dayLabel(s)}`, kicker: 'Plan your day' }, s.pending ? matchPanel(s) : ev ? eventDay(ev) : dayPlan(s, p)),
      lastReport && Card({ title: 'Last day', kicker: dayLabel(s, lastReport.day) }, reportView(lastReport)),
      Card({ title: 'Objectives' }, objectives(s)),
      Card({ title: 'Upcoming events', action: LinkButton('Calendar', `#/career/${id}/calendar`, 'ghost') }, eventList(s, upcomingEvents(s, 5))),
      Card({ title: 'Competitive news' }, news(s)),
      Card({ title: 'Team' }, h('p', `${p.format === 'solo' ? 'Solo player' : `Free agent (${p.format})`}. Teams, contracts and staff arrive in a later phase; events fill your roster with simulated partners.`)),
      Card({ title: 'Danger zone' }, ConfirmButton('Delete this career', async () => { try { await api.deleteCareer(id); toast('Career deleted'); location.hash = '#/career'; } catch (e) { fail(e); } })));
  }

  function dayPlan(s, p) {
    return h('div.stack',
      h('p', 'Pick one activity. The day ends after it and the world simulates.'),
      h('div.btn-row',
        LinkButton('Train (pick a session)', `#/career/${id}/training`, 'primary'),
        DAY_ACTIVITIES.map((a) => Button(`${ACTIVITIES[a].label}${ACTIVITIES[a].energy ? ` (-${ACTIVITIES[a].energy} energy)` : ''}`, () => advance({ activity: a }), a === 'rest' ? 'ghost' : 'secondary', { disabled: busy }))),
      p.energy < 20 && h('p.note', 'Energy is low. Training quality drops; a rest day helps.'));
  }

  function eventDay(ev) {
    return h('div.stack',
      h('p', `${typeName(ev.type)} · ${ev.teams} teams · ${ev.games} games. You are registered.`),
      h('div.btn-row',
        Button('Play it (make the calls)', () => advance({ activity: 'event', interactive: true }), 'primary', { disabled: busy }),
        Button('Quick sim', () => advance({ activity: 'event' }), 'secondary', { disabled: busy })));
  }

  function matchPanel(s) {
    const pd = s.pending, need = pd.need;
    if (!need) return h('p', 'Finishing the match...');
    return h('div.stack',
      h('p.kicker', `Game ${need.game + 1} · ${need.stage ? need.stage.label : ''}`),
      h('p', need.prompt || 'What do you do?'),
      h('div.choice-list', need.options.map((o) => Button(o.label, () => decide(o.id), 'secondary', { disabled: busy, title: o.hint || '' }))),
      (pd.sofar || []).length ? h('p.how', `Games done: ${pd.sofar.map((g) => `${ordinal(g.place)} (${g.elims} elims)`).join(', ')}`) : null,
      Button('Sim the rest', () => decide(need.options[0].id, true), 'ghost', { disabled: busy }));
  }

  function reportView(r) {
    const parts = [h('p', `${ACTIVITIES[r.activity] ? ACTIVITIES[r.activity].label : r.activity}`)];
    if (r.training) {
      const g = Object.entries(r.training.gains || {}).filter(([, v]) => v > 0);
      parts.push(h('p', `${TRAINING[r.training.sessionId] ? TRAINING[r.training.sessionId].label : 'Session'}: performance ${r.training.performance}/100. ` +
        (g.length ? g.map(([k, v]) => `${label(k)} +${v}`).join(', ') : 'No attribute gain (capped or diminishing returns).')));
    }
    if (r.event) parts.push(h('p', `${r.event.name}: ${ordinal(r.event.rank)} of ${r.event.teams}, ${r.event.points} pts, ${r.event.personalElims} personal elims.`));
    if (r.after) parts.push(h('p.how', `Now ${divLabel(r.after.division)}, CR ${r.after.cr}, energy ${Math.round(r.after.energy)}, OVR ${r.after.ovr}.`));
    (r.notes || []).forEach((n) => parts.push(h('p.note', n)));
    return h('div.stack', parts);
  }
  const label = (k) => (ATTRIBUTES.find((a) => a.key === k) || { label: k }).label;

  function objectives(s) {
    const o = s.objectives || {};
    const row = (x) => h('li', { class: x.done ? 'done' : null }, h('span', x.done ? 'Done: ' : ''), x.label,
      typeof x.progress === 'number' && x.target ? h('span.how', ` (${Math.min(x.progress, x.target)}/${x.target})`) : null);
    return h('div.stack',
      h('p.kicker', 'Today'), (o.daily || []).length ? h('ul.plain', o.daily.map(row)) : h('p.nodata', 'No data'),
      h('p.kicker', 'This week'), (o.weekly || []).length ? h('ul.plain', o.weekly.map(row)) : h('p.nodata', 'No data'));
  }

  function news(s) {
    const items = (s.news || []).slice(-6).reverse();
    if (!items.length) return h('p.nodata', 'Nothing yet. News appears as the season plays out.');
    return h('ul.plain', items.map((n) => h('li', h('span.how', `${dayLabel(s, n.day)} `), n.text, ' ', Badge('simulated'))));
  }

  function eventList(s, events) {
    if (!events.length) return h('p.nodata', 'No events left this season.');
    return h('ul.ev-list', events.map((e) => {
      const el = eligibility(s, e);
      return h('li.ev',
        h('div', h('b', e.name), h('p.how', `${dayLabel(s, e.day)} · ${typeName(e.type)} · ${e.teams} teams`)),
        e.registered
          ? h('div.btn-row', Badge('neutral', 'Registered'), e.day > s.day ? Button('Withdraw', () => register(e.id, true), 'ghost', { disabled: busy }) : null)
          : el.ok ? Button('Register', () => register(e.id), 'secondary', { disabled: busy }) : h('span.how', el.reason));
    }));
  }

  // ---------- Training ----------
  function training(s, p) {
    const cap = attrCap(p.potential);
    const sessions = Object.entries(TRAINING).filter(([, t]) => !t.hidden);
    const blocked = !!s.pending || !!todayEvent(s);
    return h('div.hub-grid',
      Card({ title: 'Attributes', kicker: `Potential ${p.potential} · cap ${cap}` },
        ATTRIBUTES.map((a) => Meter(a.label, Math.round(p.attributes[a.key] * 10) / 10, 99)),
        h('p.how', 'Repeating the same session within a few days gives less. Mix it up.')),
      Card({ title: 'Sessions', kicker: blocked ? 'You have an event today' : 'One session per day' },
        h('ul.ev-list', sessions.map(([sid, t]) => {
          const o = sessionOutlook(p, sid, s.history || [], s.day);
          const gains = Object.entries(o.gains).filter(([, v]) => v > 0).map(([k, v]) => `${label(k)} +${Math.round(v * 100) / 100}`).join(', ');
          return h('li.ev',
            h('div', h('b', t.label), h('p.how', `${t.hours}h · -${t.energy} energy · ${gains || 'no gain (capped)'}${o.diminish < 1 ? ` · ${Math.round(o.diminish * 100)}% value (repeat)` : ''}`)),
            Button('Train', async () => { await advance({ activity: 'training', sessionId: sid }); }, 'secondary', { disabled: busy || blocked }));
        }))),
      lastReport && Card({ title: 'Last day' }, reportView(lastReport)));
  }

  // ---------- Calendar ----------
  function calendar(s) {
    const events = s.calendar.filter((e) => e.season === undefined || e.season === s.season);
    return Card({ title: `Season ${s.season} calendar`, kicker: `${dayLabel(s)} today` },
      Table({ compact: true, caption: 'Season events', columns: [
        { key: 'day', label: 'Day', render: (e) => dayLabel(s, e.day) },
        { key: 'name', label: 'Event' },
        { key: 'type', label: 'Type', render: (e) => typeName(e.type) },
        { key: 'teams', label: 'Teams', num: true },
        { key: 'status', label: 'Status', render: (e) => e.status === 'done' ? 'Played' : e.registered ? 'Registered' : e.status },
        { key: 'act', label: '', render: (e) => {
          if (e.status === 'done' || e.day < s.day) return '';
          if (e.registered) return e.day > s.day ? Button('Withdraw', () => register(e.id, true), 'ghost', { disabled: busy }) : 'Today';
          const el = eligibility(s, e); return el.ok ? Button('Register', () => register(e.id), 'secondary', { disabled: busy }) : h('span.how', el.reason);
        } },
      ], rows: events, empty: 'No events scheduled.' }));
  }

  // ---------- Stats ----------
  function stats(s, p) {
    const st = s.stats || {};
    const rows = [
      ['Events played', st.events], ['Wins', st.wins], ['Top 10s', st.top10], ['Best placement', st.bestPlace ? ordinal(st.bestPlace) : null],
      ['Games', st.games], ['Personal elims', st.personalElims], ['Elims per game', st.elimsPerGame], ['Points', st.points], ['Earnings', st.earnings != null ? fmtMoney(st.earnings) : null],
    ];
    return h('div.hub-grid',
      Card({ title: 'Career stats', kicker: 'Simulated results' }, h('dl.kv', rows.map(([k, v]) => [h('dt', k), h('dd', v == null || v === '' ? h('span.nodata', 'No data') : String(v))]))),
      Card({ title: 'By event type' }, Table({ compact: true, columns: [
        { key: 't', label: 'Type' }, { key: 'events', label: 'Events', num: true }, { key: 'wins', label: 'Wins', num: true }, { key: 'best', label: 'Best', num: true },
      ], rows: Object.entries(st.byType || {}).map(([t, v]) => ({ t: typeName(t), events: v.events || 0, wins: v.wins || 0, best: v.bestPlace ? ordinal(v.bestPlace) : '-' })), empty: 'No events played yet.' })),
      Card({ title: 'Progression' }, h('dl.kv', [h('dt', 'Level'), h('dd', String(levelFor(p.xp))), h('dt', 'Rank'), h('dd', rankFor(p.xp)), h('dt', 'XP'), h('dd', String(p.xp)), h('dt', 'Reputation'), h('dd', String(p.reputation || 0))])));
  }

  // ---------- History ----------
  function history(s) {
    const results = (s.results || []).slice().reverse();
    return h('div.hub-grid',
      Card({ title: 'Results' }, Table({ compact: true, caption: 'Event results', columns: [
        { key: 'day', label: 'Day', render: (r) => dayLabel(s, r.day) },
        { key: 'name', label: 'Event' },
        { key: 'rank', label: 'Place', num: true, render: (r) => ordinal(r.rank) },
        { key: 'points', label: 'Pts', num: true },
        { key: 'personalElims', label: 'Elims', num: true },
      ], rows: results, empty: 'No events played yet.' })),
      Card({ title: 'Divisions' }, (s.divisionHistory || []).length
        ? h('ul.plain', s.divisionHistory.slice().reverse().map((d) => h('li', d.from == null ? `${dayLabel(s, d.day)}: started in ${divLabel(d.to)}` : `${dayLabel(s, d.day)}: ${divLabel(d.from)} to ${divLabel(d.to)}${d.reason ? ` (${d.reason})` : ''}`)))
        : h('p.nodata', 'No promotions or relegations yet.')),
      Card({ title: 'Seasons' }, (s.seasons || []).length
        ? h('ul.plain', s.seasons.map((x) => h('li', `Season ${x.season} (${x.year}): ${divLabel(x.division)}, ${x.events} events, ${x.wins} wins, best ${x.bestPlace ? ordinal(x.bestPlace) : 'none'}, ${fmtMoney(x.earnings)}`, ' ', Badge('simulated'))))
        : h('p.nodata', 'First season in progress.')));
  }

  await load();
  return root;
}
