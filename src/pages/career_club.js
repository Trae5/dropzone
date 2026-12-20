// Career Club (Build C): 15 fictional staff roles in 5 departments. Market / Staff / Finances / Inbox.
// Every staff member is generated from the career seed and labelled "Fictional staff" everywhere they appear.
// Signing fees, release fees, wages and income all go through the Build D wallet ledger (engine/club.js), with a
// fresh request key per tap so a double tap never charges twice. Lists render in small chunks for slow browsers.
import { h } from '../components/dom.js';
import { Card, Badge, Button, ConfirmButton, EmptyState, Toggle, toast, fmtMoney, fmtNum } from '../components/ui.js';
import { Meter, Stepper } from '../components/controls.js';
import {
  DEPARTMENTS, ROLES, ROLE_IDS, PERSONALITIES, FICTIONAL_LABEL, MAX_OFFERS,
  clubOf, clubFinances, effectiveness, releaseFee, renewalAsk,
} from '../engine/club.js';

export const CLUB_TABS = [
  { id: 'market', label: 'Market' },
  { id: 'staff', label: 'Your staff' },
  { id: 'finances', label: 'Finances' },
  { id: 'inbox', label: 'Inbox' },
];
const CHUNK = 6;
let keySeq = 0;
const clubKey = (kind) => `${kind}-${Date.now().toString(36)}-${(++keySeq).toString(36)}`;

export function newClubUi() { return { tab: 'market', dept: 'all', shown: {}, drafts: {} }; }

export function ClubPanel(ctx) {
  const { s, ui } = ctx;
  const c = clubOf(s);
  const chunk = (key, list) => list.slice(0, ui.shown[key] || CHUNK);
  const call = (body, done) => ctx.act(async () => {
    const r = await ctx.api.careerClub(ctx.id, { ...body, version: ctx.view.version });
    if (r && r.repeat) toast('Already done. You were not charged twice.');
    else if (r && r.outcome === 'counter') toast(`Counter offer: ${fmtMoney(r.counter)}/week. ${r.offersLeft} offer(s) left.`);
    else if (r && r.outcome === 'rejected') toast(`Offer turned down. ${r.offersLeft} offer(s) left this week.`);
    else if (r && r.outcome === 'walked') toast('They walked away from talks this week.');
    else if (done) toast(done);
    return r;
  });

  if (!c) {
    return h('div.club.stack', Card({ title: 'Your club', kicker: FICTIONAL_LABEL },
      h('p', 'Hire coaches, analysts, managers and media staff to help your career. 15 roles across 5 departments.'),
      h('p.how', 'Every staff member is fictional: generated for your save, not a real person.'),
      h('div.btn-row', Button('Open your club', () => call({ action: 'open' }, 'Club opened.'), 'primary', { disabled: ctx.busy }))));
  }
  const tab = CLUB_TABS.some((t) => t.id === ui.tab) ? ui.tab : 'market';
  const body = { market: marketTab, staff: staffTab, finances: financeTab, inbox: inboxTab }[tab]();
  return h('div.club.stack', header(), tabs(tab), h('div.club-panel', { role: 'tabpanel', id: `club-panel-${tab}`, 'aria-labelledby': `club-tab-${tab}` }, body));

  function more(key, total) {
    const n = ui.shown[key] || CHUNK;
    return n < total ? h('div.btn-row', Button(`Show more (${total - n} left)`, () => { ui.shown[key] = n + CHUNK; ctx.redraw(); }, 'ghost')) : null;
  }

  function header() {
    const f = clubFinances(s); const unread = c.inbox.filter((m) => !m.read).length;
    return h('div.club-head',
      h('div', h('h2.club-name', c.name), h('p.how', `${c.staff.length} of ${ROLE_IDS.length} roles filled · `, Badge('neutral', FICTIONAL_LABEL))),
      h('dl.club-stats',
        h('div', h('dt', 'Balance'), h('dd', fmtMoney(f.balance))),
        h('div', h('dt', 'Wages / week'), h('dd', fmtMoney(f.weeklyWages))),
        h('div', h('dt', 'Income / week'), h('dd', fmtMoney(f.weeklyIncome.total))),
        h('div', h('dt', 'Inbox'), h('dd', unread ? `${unread} new` : 'Read'))));
  }

  function tabs(cur) {
    return h('div.club-tabs', { role: 'tablist', 'aria-label': 'Club sections' }, CLUB_TABS.map((t) => h('button.club-tab', {
      type: 'button', role: 'tab', id: `club-tab-${t.id}`, 'aria-selected': t.id === cur ? 'true' : 'false', 'aria-controls': `club-panel-${t.id}`, tabindex: t.id === cur ? '0' : '-1',
      on: { click: () => { if (ui.tab !== t.id) { ui.tab = t.id; ctx.redraw(); } } },
    }, t.label)));
  }

  function deptFilter() {
    const opts = [['all', 'All'], ...Object.entries(DEPARTMENTS).map(([k, d]) => [k, d.label])];
    return h('div.club-chips', { role: 'group', 'aria-label': 'Department' }, opts.map(([k, l]) => h('button.chip', {
      type: 'button', 'aria-pressed': ui.dept === k ? 'true' : 'false', on: { click: () => { ui.dept = k; ui.shown = {}; ctx.redraw(); } },
    }, l)));
  }

  function marketTab() {
    const list = (c.market ? c.market.list : []).filter((x) => ui.dept === 'all' || x.dept === ui.dept);
    return h('div.stack', deptFilter(),
      h('p.how', 'New candidates every in-game week. Each one hears up to 3 offers a week. Signing costs one week of salary up front.'),
      list.length ? h('div.club-grid', chunk('market', list).map(candidateCard)) : EmptyState({ title: 'Nobody here this week', body: 'Try another department, or check back next week.' }),
      more('market', list.length));
  }

  function personCore(x) {
    const P = PERSONALITIES[x.personality] || {};
    return [
      h('div.staff-top', h('div', h('b.staff-name', x.name), h('p.how', `${ROLES[x.role].label} · ${DEPARTMENTS[x.dept].label}`)), Badge('neutral', FICTIONAL_LABEL)),
      Meter('Rating', x.rating, 100),
      h('ul.plain.staff-attrs', Object.entries(x.attributes).map(([k, v]) => h('li', h('span.how', k), ` ${v}`))),
      h('p.how', `${x.experience} yrs experience · ${P.label || x.personality}: ${P.blurb || ''}`),
      h('p.how', `Past clubs (fictional): ${x.previousOrgs.join(', ')}`),
    ];
  }

  function candidateCard(x) {
    const filled = c.staff.some((st) => st.role === x.role);
    const talk = c.talks[x.id] || { offersLeft: MAX_OFFERS, counter: null };
    const d = ui.drafts[x.id] || (ui.drafts[x.id] = { salary: talk.counter || x.salaryAsk, weeks: x.askWeeks, autoRenew: false });
    let action;
    if (filled) action = h('p.how', `You already have a ${ROLES[x.role].label}.`);
    else if (talk.offersLeft <= 0) action = h('p.how', 'Stopped talking this week.');
    else {
      action = h('div.stack',
        Stepper({ label: 'Weekly salary', value: d.salary, min: 1, max: 100000, step: 5, big: 50, suffix: ' $/wk', onChange: (v) => { d.salary = v; } }),
        Stepper({ label: 'Contract length', value: d.weeks, min: 4, max: 24, step: 1, big: 4, suffix: ' weeks', onChange: (v) => { d.weeks = v; } }),
        Toggle({ label: 'Auto-renew', checked: d.autoRenew, onChange: (v) => { d.autoRenew = v; } }),
        talk.counter ? h('p.how', `Countered at ${fmtMoney(talk.counter)}/week.`) : null,
        h('div.btn-row', Button(`Make offer (${talk.offersLeft} left)`, () => call({ action: 'offer', candidateId: x.id, salary: d.salary, weeks: d.weeks, autoRenew: d.autoRenew, key: clubKey('sign') }), 'primary', { disabled: ctx.busy })));
    }
    return h('article.staff-card', ...personCore(x), h('p.how', `Asks about ${fmtMoney(x.salaryAsk)}/week for ${x.askWeeks} weeks.`), h('p.staff-does', ROLES[x.role].does), action);
  }

  function staffTab() {
    if (!c.staff.length) return EmptyState({ title: 'No staff yet', body: 'Hire your first staff member from the Market.', action: Button('Go to market', () => { ui.tab = 'market'; ctx.redraw(); }, 'secondary') });
    const byDept = Object.keys(DEPARTMENTS).map((k) => [k, c.staff.filter((x) => x.dept === k)]).filter(([, l]) => l.length);
    return h('div.stack', byDept.map(([k, l]) => h('section.stack', h('h3.club-dept', DEPARTMENTS[k].label), h('div.club-grid', l.map(staffCard)))),
      c.log.length ? Card({ title: 'Club log' }, h('ul.plain.notes', chunk('log', c.log).map((e) => h('li', h('span.how', `Day ${e.day} `), e.text))), more('log', c.log.length)) : null);
  }

  function staffCard(x) {
    const fee = releaseFee(x); const ask = renewalAsk(s, x, x.contract.weeks);
    return h('article.staff-card', ...personCore(x),
      Meter('Satisfaction', x.satisfaction, 100, x.satisfaction < 40 ? 'warn' : ''),
      Meter('Workload', x.workload, 100, x.workload > 85 ? 'warn' : ''),
      h('p.how', `${fmtMoney(x.contract.salary)}/week · ${x.contract.weeksLeft} of ${x.contract.weeks} weeks left · effect ${Math.round(effectiveness(x) * 100)}%`),
      h('p.staff-does', ROLES[x.role].does),
      Toggle({ label: 'Auto-renew', checked: x.contract.autoRenew, onChange: (v) => call({ action: 'autoRenew', staffId: x.id, on: v }, v ? 'Auto-renew on.' : 'Auto-renew off.') }),
      h('div.btn-row',
        Button(`Renew · ${fmtMoney(ask)}/wk`, () => call({ action: 'renew', staffId: x.id, salary: ask, weeks: x.contract.weeks }, `${x.name} re-signed.`), 'secondary', { disabled: ctx.busy }),
        ConfirmButton(fee ? `Release · ${fmtMoney(fee)} fee` : 'Release', () => call({ action: 'release', staffId: x.id, key: clubKey('rel') }, `${x.name} released.`), fee ? `Tap again: pay ${fmtMoney(fee)}` : 'Tap again to release')));
  }

  function financeTab() {
    const f = clubFinances(s); const inc = f.weeklyIncome;
    return h('div.stack',
      Card({ title: 'This week (estimate)' }, h('dl.club-stats',
        h('div', h('dt', 'Wages'), h('dd', `-${fmtMoney(f.weeklyWages)}`)),
        h('div', h('dt', 'Sponsors'), h('dd', fmtMoney(inc.sponsor))),
        h('div', h('dt', 'Merch'), h('dd', fmtMoney(inc.merch))),
        h('div', h('dt', 'Content'), h('dd', fmtMoney(inc.content))),
        h('div', h('dt', 'Net'), h('dd', fmtMoney(f.net)))),
        h('p.how', 'Simulated income for a fictional club. Paid at the end of each in-game week; wages go to staff in hiring order while the money lasts. Two missed weeks and they leave.')),
      Card({ title: 'Totals so far' }, h('dl.club-stats',
        h('div', h('dt', 'Wages paid'), h('dd', fmtMoney(f.totals.wages))),
        h('div', h('dt', 'Income'), h('dd', fmtMoney(f.totals.income))),
        h('div', h('dt', 'Fees'), h('dd', fmtMoney(f.totals.fees))))),
      Card({ title: 'Club transactions' }, f.tx.length
        ? h('ul.plain.notes', chunk('tx', f.tx).map((t) => h('li', h('span.how', `Day ${t.day} `), `${t.note} `, h('b', `${t.amount < 0 ? '-' : '+'}${fmtMoney(Math.abs(t.amount))}`))))
        : h('p.nodata', 'No club money has moved yet.'), more('tx', f.tx.length)));
  }

  function inboxTab() {
    if (!c.inbox.length) return EmptyState({ title: 'Inbox is empty', body: 'Staff send reports after events and at the end of each week.' });
    const unread = c.inbox.some((m) => !m.read);
    return h('div.stack',
      unread ? h('div.btn-row', Button('Mark all read', () => call({ action: 'read' }), 'ghost', { disabled: ctx.busy })) : null,
      h('ul.plain.club-inbox', chunk('inbox', c.inbox).map((m) => h('li.staff-card', { class: m.read ? '' : 'is-unread' },
        h('div.staff-top', h('div', h('b', m.title), h('p.how', `${m.from} · ${m.role} · Day ${m.day}`)), Badge('neutral', FICTIONAL_LABEL)),
        h('p', m.text),
        h('div.btn-row',
          m.action && m.action.type === 'register' ? Button('Register', () => call({ action: 'register', eventId: m.action.eventId }, 'Registered.'), 'secondary', { disabled: ctx.busy }) : null,
          m.read ? null : Button('Mark read', () => call({ action: 'read', messageId: m.id }), 'ghost', { disabled: ctx.busy }))))),
      more('inbox', c.inbox.length));
  }
}

// Small hub card: who is on staff and a link into the club.
export function clubStaffCard(s, id) {
  const c = clubOf(s);
  const body = !c ? h('p.how', 'No club yet. Open one to hire fictional staff.')
    : !c.staff.length ? h('p.how', 'No staff hired yet.')
      : h('ul.plain.notes', c.staff.slice(0, 5).map((x) => h('li', h('b', x.name), ` · ${ROLES[x.role].label}`)), c.staff.length > 5 ? h('li.how', `+${c.staff.length - 5} more`) : null);
  return Card({ title: 'Club staff', kicker: FICTIONAL_LABEL }, body,
    h('div.btn-row', h('a.btn', { href: `#/career/${id}/club`, class: 'btn-ghost', 'data-club': 'open' }, c ? `${fmtNum(c.staff.length)} of ${ROLE_IDS.length} roles` : 'Open club')));
}
