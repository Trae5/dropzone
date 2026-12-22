// Build W: Pro Life tab. DropZone's own screens for the side-systems in engine/grind.js. Every action goes
// through api.careerGrind, so the engine stays the single source of truth. Real pros only (from the researched
// database); sponsors and investments are fictional and labelled so.
import { h } from '../components/dom.js';
import { Card, Badge, Button, ConfirmButton, EmptyState, TextField, Table, toast, fmtMoney, fmtNum } from '../components/ui.js';
import { ATTRIBUTES } from '../engine/config.js';
import { dayLabel, ordinal } from '../engine/career.js';
import { effectiveOVR } from '../engine/match.js';
import { attrCap } from '../engine/training.js';
import {
  grindOf, h2hFor, activeIn, strengthOf, payoutMultiplier, winChance, MONEY_SERIES, WATCH, LESSONS, LESSONS_PER_WEEK, lessonsThisWeek,
  MENTOR, RANKED, RANK_TIERS, rankOf, sponsorSlots, sponsorOffers, pendingIncome, CREATOR, INVESTMENTS, INVEST_MIN, investView,
  ROSTERS, rosterOpen, seasonOfYear, biggestGap,
} from '../engine/grind.js';

export const GRIND_TABS = [
  { id: 'rival', label: 'Rival' }, { id: 'series', label: '1v1 series' }, { id: 'improve', label: 'Improve' }, { id: 'ranked', label: 'Ranked' },
  { id: 'sponsors', label: 'Sponsors' }, { id: 'money', label: 'Money' }, { id: 'rosters', label: 'Rosters' }, { id: 'boards', label: 'Boards' },
  { id: 'site', label: 'Site players' }, { id: 'end', label: 'End career' },
];
export function newGrindUi() { return { tab: 'rival', stake: MONEY_SERIES.stakes[0], oppId: null, search: '', lessonAttr: 'aim', investAmt: 500, code: '' }; }

const label = (k) => (ATTRIBUTES.find((a) => a.key === k) || { label: k }).label;
let keySeq = 0;
const newKey = (p) => `${p}-${Date.now().toString(36)}-${(keySeq++).toString(36)}`;

export function GrindPanel({ s, p, view, api, id, busy, act, extras, ui, redraw }) {
  const g = grindOf(s);
  const call = (body, msg) => act(async () => { const r = await api.careerGrind(id, { ...body, version: view.version }); const m = typeof msg === 'function' ? msg(r) : msg; if (m) toast(r && r.repeat ? 'Already done.' : m); return r; });
  const pros = (extras.pros || []);
  const yearPros = pros.filter((x) => activeIn(x, s.year));
  const proLoading = extras.prosStatus === 'loading';
  const noPros = !proLoading && !yearPros.length;
  const ended = !!s.retired;
  const tabs = h('div.chip-row.gr-tabs', { role: 'tablist', 'aria-label': 'Pro Life sections' }, GRIND_TABS.map((t) =>
    h('button.chip-btn', { type: 'button', role: 'tab', 'aria-selected': ui.tab === t.id ? 'true' : 'false', on: { click: () => { ui.tab = t.id; redraw(); } } }, t.label)));
  const body = { rival, series, improve, ranked, sponsors, money, rosters, boards, site, end }[ui.tab] || rival;
  return h('div.stack', ended ? h('p.save-fix', { role: 'status' }, h('strong', 'Career ended. '), `Retired ${dayLabel(s, s.retired.day)} (${s.retired.year}) at OVR ${s.retired.ovr}. This save is read-only.`) : null, tabs, body());

  function noProsState() {
    return proLoading ? h('p.how', 'Loading real pros…')
      : EmptyState({ title: `No real pros for ${s.year} loaded`, body: 'Opponents, rivals and mentors only come from the researched Pro Player Database. No made-up players.' });
  }

  // ---------- Rival ----------
  function rival() {
    const r = g.rival && g.rival.season === s.season ? g.rival : null;
    const hh = r ? h2hFor(g, r.proId) : null;
    return Card({ title: `Season ${s.season} rival`, kicker: 'A real pro around your level. Every 1v1 series against them counts toward the head-to-head.' },
      r ? h('div.stack',
        h('div.gr-rival', h('div', h('b.gr-big', r.handle), h('p.how', [r.region, r.ovr != null ? `Rating ${r.ovr} (from real results)` : null, `since ${dayLabel(s, r.since)}`].filter(Boolean).join(' · '))),
          h('div.gr-h2h', { 'aria-label': `Head to head: you ${hh.w}, ${r.handle} ${hh.l}` }, h('span', 'You'), h('b', `${hh.w} - ${hh.l}`), h('span', r.handle))),
        h('div.btn-row', Button(`Challenge ${r.handle}`, () => { ui.tab = 'series'; ui.oppId = r.proId; redraw(); }, 'primary', { disabled: busy || ended })),
        h('p.how', 'The rival relationship is simulated in your career. It says nothing about the real player.'))
        : noPros ? noProsState() : h('div.stack', h('p.nodata', 'No rival yet this season.'),
          Button('Find my rival', () => call({ action: 'rival', pros: yearPros }, (x) => `Your rival: ${x.result ? x.result.handle : ''}`), 'primary', { disabled: busy || ended || proLoading })),
      Object.keys(g.h2h || {}).length ? h('div.stack', h('p.kicker', 'All head-to-heads'),
        h('ul.plain.notes', Object.entries(g.h2h).map(([pid, x]) => h('li', h('b', x.handle || pid), ` ${x.w}-${x.l}`)))) : null);
  }

  // ---------- 1v1 money series ----------
  function series() {
    if (noPros) return Card({ title: '1v1 money series' }, noProsState());
    const me = effectiveOVR(p); const left = g.seriesDay === s.day ? MONEY_SERIES.perDay - (g.seriesToday || 0) : MONEY_SERIES.perDay;
    const q = ui.search.trim().toLowerCase();
    const list = yearPros.filter((x) => !q || x.handle.toLowerCase().includes(q)).sort((a, b) => Math.abs(strengthOf(a) - me) - Math.abs(strengthOf(b) - me)).slice(0, 12);
    const opp = pros.find((x) => x.id === ui.oppId) || null;
    const os = opp ? strengthOf(opp) : null;
    return h('div.hub-grid',
      Card({ title: '1v1 money series', kicker: `Best of ${MONEY_SERIES.bestOf} · ${left} of ${MONEY_SERIES.perDay} left today · -${MONEY_SERIES.energy} energy` },
        TextField({ label: 'Find a real pro', value: ui.search, placeholder: 'Name', onInput: (v) => { ui.search = v; clearTimeout(ui._t); ui._t = setTimeout(redraw, 250); } }),
        h('ul.ev-list.gr-opps', list.map((x) => h('li.ev', { class: x.id === ui.oppId ? 'sel' : null },
          h('div', h('b', x.handle), h('p.how', [x.region, `rating ${strengthOf(x)}`, `pays ${payoutMultiplier(me, strengthOf(x))}x`].filter(Boolean).join(' · '))),
          Button(x.id === ui.oppId ? 'Picked' : 'Pick', () => { ui.oppId = x.id; redraw(); }, 'ghost', { disabled: x.id === ui.oppId })))),
        list.length ? null : h('p.nodata', 'No pro by that name in this year.')),
      Card({ title: opp ? `vs ${opp.handle}` : 'Pick an opponent', kicker: `Your match rating ${me}` },
        h('div.field', h('span.field-l', 'Stake'), h('div.chip-row', { role: 'radiogroup', 'aria-label': 'Stake' }, MONEY_SERIES.stakes.map((v) =>
          h('button.chip-btn', { type: 'button', role: 'radio', 'aria-checked': ui.stake === v ? 'true' : 'false', on: { click: () => { ui.stake = v; redraw(); } } }, fmtMoney(v))))),
        opp ? h('p.hub-preview', `Win: +${fmtMoney(Math.round(ui.stake * (payoutMultiplier(me, os) - 1)))} · Lose: -${fmtMoney(ui.stake)} · each game about ${Math.round(winChance(me, os) * 100)}% for you`) : null,
        h('div.btn-row', Button('Play the series', () => call({ action: 'series', pro: opp, stake: ui.stake, key: newKey('series') },
          (r) => { const x = r.result; return x ? `${x.w > x.l ? 'Won' : 'Lost'} ${x.w}-${x.l} vs ${x.handle} (${x.amount > 0 ? '+' : ''}${fmtMoney(x.amount)})` : 'Done.'; }),
        'primary', { disabled: busy || ended || !opp || left <= 0 || (p.balance || 0) < ui.stake || p.energy < MONEY_SERIES.energy })),
        left <= 0 ? h('p.how', 'Daily limit reached. More series tomorrow.') : null,
        g.series.length ? Table({ compact: true, caption: 'Recent series', columns: [
          { key: 'day', label: 'Day', render: (x) => dayLabel(s, x.day) }, { key: 'handle', label: 'Opponent', render: (x) => x.rival ? h('span', x.handle, ' ', Badge('neutral', 'Rival')) : x.handle },
          { key: 'score', label: 'Score', render: (x) => `${x.w}-${x.l}` }, { key: 'amount', label: 'Money', num: true, render: (x) => `${x.amount > 0 ? '+' : ''}${fmtMoney(x.amount)}` },
        ], rows: g.series.slice(0, 8) }) : null,
        h('p.how', 'Simulated matches against real pros\' DropZone ratings. Nothing here is a real result.')));
  }

  // ---------- Improve: watch the pros, coaching lessons, mentorship ----------
  function improve() {
    const gap = biggestGap(p); const cap = attrCap(p.potential);
    const watched = g.watchDay === s.day; const used = lessonsThisWeek(g, s);
    const m = g.mentor; const nextMentor = m && m.lastDay != null ? m.lastDay + MENTOR.everyDays : null;
    const watchPick = yearPros.slice().sort((a, b) => strengthOf(b) - strengthOf(a)).slice(0, 6);
    return h('div.hub-grid',
      Card({ title: 'Watch the pros', kicker: `Once a day · -${WATCH.energy} energy · +${WATCH.gain} to your biggest gap` },
        h('p', gap && gap.gap > 0 ? `Biggest gap: ${label(gap.key)} (${gap.gap} below your cap of ${cap}).` : 'Every attribute is at your cap.'),
        noPros ? noProsState() : h('ul.ev-list', watchPick.map((x) => h('li.ev', h('div', h('b', x.handle), h('p.how', `rating ${strengthOf(x)}`)),
          Button('Watch', () => call({ action: 'watch', pro: x }, (r) => r.result ? `Watched ${r.result.handle}: ${r.result.label} +${r.result.gain}` : 'Done.'), 'secondary', { disabled: busy || ended || watched || !gap || gap.gap <= 0 })))),
        watched ? h('p.how', 'Watched today. Back tomorrow.') : null),
      Card({ title: 'Coaching lessons', kicker: `${used} of ${LESSONS_PER_WEEK} this week · paid from career money` },
        h('div.field', h('span.field-l', 'Work on'), h('div.chip-row', { role: 'radiogroup', 'aria-label': 'Attribute' }, ATTRIBUTES.map((a) =>
          h('button.chip-btn', { type: 'button', role: 'radio', 'aria-checked': ui.lessonAttr === a.key ? 'true' : 'false', on: { click: () => { ui.lessonAttr = a.key; redraw(); } } }, `${a.short} ${Math.round(p.attributes[a.key])}`)))),
        h('ul.ev-list', LESSONS.map((L) => h('li.ev', h('div', h('b', L.label), h('p.how', `${fmtMoney(L.price)} · +${L.gain} ${label(ui.lessonAttr)} · -${L.energy} energy`)),
          Button('Book', () => call({ action: 'lesson', lessonId: L.id, attr: ui.lessonAttr, key: newKey('lesson') }, (r) => r.result ? `${r.result.label}: ${r.result.attr} +${r.result.gain}` : 'Done.'),
            'secondary', { disabled: busy || ended || used >= LESSONS_PER_WEEK || (p.balance || 0) < L.price || p.energy < L.energy })))),
        h('p.how', 'Coaches are generic DropZone coaches, not real people.')),
      Card({ title: 'Mentorship', kicker: `Opens at OVR ${MENTOR.minOvr} · one session a week` },
        m ? h('div.stack', h('p', h('b', m.handle), ` mentors you · ${m.sessions} session${m.sessions === 1 ? '' : 's'}`),
          h('div.btn-row', Button('Mentor session', () => call({ action: 'mentorSession' }, (r) => r.result ? `Session with ${r.result.handle}: Experience +${r.result.exp}, Clutch +${r.result.clu}` : 'Done.'), 'primary', { disabled: busy || ended || (nextMentor != null && s.day < nextMentor) }),
            ConfirmButton('End mentorship', () => call({ action: 'mentorEnd' }, 'Mentorship ended.'))),
          nextMentor != null && s.day < nextMentor ? h('p.how', `Next session ${dayLabel(s, nextMentor)}.`) : null,
          h('p.how', 'Simulated in your career; a real pro who had stopped competing before your career year.'))
          : (p.currentSkill || 0) < MENTOR.minOvr ? h('p.nodata', `Reach OVR ${MENTOR.minOvr} to unlock (you are ${Math.round(p.currentSkill * 10) / 10}).`)
            : h('div.btn-row', Button('Find a mentor', () => call({ action: 'mentorFind', pros }, (r) => r.result ? `${r.result.handle} will mentor you.` : 'Done.'), 'primary', { disabled: busy || ended || proLoading }))));
  }

  // ---------- Ranked ----------
  function ranked() {
    const R = g.ranked; const tier = rankOf(R.rp); const i = RANK_TIERS.indexOf(tier); const next = RANK_TIERS[i + 1];
    const left = R.day === s.day ? RANKED.perDay - R.today : RANKED.perDay;
    return h('div.hub-grid',
      Card({ title: `Ranked: ${tier.label}`, kicker: `${R.rp} ranked points${next ? ` · ${next.at - R.rp} to ${next.label}` : ' · top tier'}` },
        h('div.bp-bar', { role: 'progressbar', 'aria-valuemin': String(tier.at), 'aria-valuemax': String(next ? next.at : tier.at), 'aria-valuenow': String(R.rp) },
          h('span', { style: { width: `${next ? Math.round(((R.rp - tier.at) / (next.at - tier.at)) * 100) : 100}%` } })),
        h('p.how', `${R.played} played · ${R.wins} win${R.wins === 1 ? '' : 's'} · ${left} of ${RANKED.perDay} left today · each match -${RANKED.energy} energy`),
        h('div.btn-row', Button('Queue ranked', () => call({ action: 'ranked' }, (r) => r.result ? `${ordinal(r.result.place)} place, ${r.result.elims} elims, ${r.result.delta >= 0 ? '+' : ''}${r.result.delta} RP${r.result.up ? ` · up to ${r.result.rank}!` : ''}` : 'Done.'),
          'primary', { disabled: busy || ended || left <= 0 || p.energy < RANKED.energy })),
        h('p.how', 'DropZone ranks: ' + RANK_TIERS.map((t) => t.label).join(', ') + '. Simulated public lobbies.')),
      Card({ title: 'Recent ranked' }, R.log.length ? Table({ compact: true, columns: [
        { key: 'day', label: 'Day', render: (x) => dayLabel(s, x.day) }, { key: 'place', label: 'Place', num: true, render: (x) => ordinal(x.place) },
        { key: 'elims', label: 'Elims', num: true }, { key: 'delta', label: 'RP', num: true, render: (x) => `${x.delta >= 0 ? '+' : ''}${x.delta}` },
      ], rows: R.log.slice(0, 10) }) : h('p.nodata', 'No ranked matches yet.')));
  }

  // ---------- Sponsors ----------
  function sponsors() {
    const slots = sponsorSlots(p); const offers = sponsorOffers(s); const inc = pendingIncome(s);
    return h('div.hub-grid',
      Card({ title: 'Sponsors', kicker: `${g.sponsors.length} of ${slots} slot${slots > 1 ? 's' : ''} used · slots grow at 10,000 followers and 50 reputation` },
        g.sponsors.length ? h('ul.ev-list', g.sponsors.map((x) => h('li.ev', h('div', h('b', x.name), h('p.how', `${fmtMoney(x.weekly)} a week · since ${dayLabel(s, x.since)}`)),
          ConfirmButton('Drop', () => call({ action: 'sponsorDrop', sponsorId: x.id }, `Dropped ${x.name}.`))))) : h('p.nodata', 'No sponsors yet.'),
        h('div.btn-row', Button(inc.sponsor ? `Collect ${fmtMoney(inc.sponsor)}` : 'Nothing to collect', () => call({ action: 'collect' }, (r) => r.result ? `Collected ${fmtMoney((r.result.sponsor || 0) + (r.result.creator || 0))}` : 'Done.'), 'secondary', { disabled: busy || ended || !(inc.sponsor || inc.creator) })),
        h('p.how', 'Sponsor pay lands each in-game week; collect it here.')),
      Card({ title: 'Offers', kicker: 'Fictional DropZone brands, not real companies' },
        h('ul.ev-list', offers.map((x) => h('li.ev', h('div', h('b', x.name), ' ', Badge('neutral', 'Fictional'), h('p.how', `${x.kind} · ${fmtMoney(x.weekly)} a week · needs ${fmtNum(x.minFollowers)} followers${x.minRep ? `, ${x.minRep} reputation` : ''}`)),
          x.signed ? Badge('neutral', 'Signed') : Button('Sign', () => call({ action: 'sponsorSign', sponsorId: x.id }, `Signed ${x.name}.`), 'secondary', { disabled: busy || ended || !x.eligible || g.sponsors.length >= slots }))))));
  }

  // ---------- Money: creator code + investments ----------
  function money() {
    const inc = pendingIncome(s); const holdings = investView(s); const c = g.creator;
    return h('div.hub-grid',
      Card({ title: 'Creator code', kicker: `Unlocks at ${fmtNum(CREATOR.followers)} followers` },
        c ? h('div.stack', h('p', 'Your code: ', h('b.gr-big', c.code)), h('p.how', `Earned ${fmtMoney(c.earned)} so far · pays about ${fmtMoney(Math.round((p.followers || 0) / 1000 * CREATOR.perThousandPerWeek))} a week at your follower count`),
          h('div.btn-row', Button(inc.creator ? `Collect ${fmtMoney(inc.creator)}` : 'Nothing to collect', () => call({ action: 'collect' }, (r) => r.result ? `Collected ${fmtMoney((r.result.sponsor || 0) + (r.result.creator || 0))}` : 'Done.'), 'secondary', { disabled: busy || ended || !(inc.sponsor || inc.creator) })))
          : (p.followers || 0) < CREATOR.followers ? h('p.nodata', `${fmtNum(CREATOR.followers - (p.followers || 0))} more followers to unlock.`)
            : h('div.stack', TextField({ label: 'Pick your code', value: ui.code, maxLength: CREATOR.codeMax, placeholder: 'e.g. ' + String(p.nickname || 'MYCODE').toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 12), onInput: (v) => { ui.code = v; } }),
              Button('Create code', () => call({ action: 'creatorCode', code: ui.code }, 'Creator code is live in your career.'), 'primary', { disabled: busy || ended })),
        h('p.how', 'An in-game code for your career only; it is not a real creator code.')),
      Card({ title: 'Investments', kicker: 'Fictional options · values move once per in-game week' },
        h('div.field', h('span.field-l', 'Amount'), h('div.chip-row', { role: 'radiogroup', 'aria-label': 'Amount' }, [INVEST_MIN, 500, 1000, 5000].map((v) =>
          h('button.chip-btn', { type: 'button', role: 'radio', 'aria-checked': ui.investAmt === v ? 'true' : 'false', on: { click: () => { ui.investAmt = v; redraw(); } } }, fmtMoney(v))))),
        h('ul.ev-list', INVESTMENTS.map((o) => { const hd = holdings[o.id];
          return h('li.ev', h('div', h('b', o.label), h('p.how', hd ? `Worth ${fmtMoney(hd.value)} (put in ${fmtMoney(hd.put)}, ${hd.value >= hd.put ? '+' : ''}${fmtMoney(hd.value - hd.put)})` : o.blurb)),
            h('div.btn-row', Button(`Invest ${fmtMoney(ui.investAmt)}`, () => call({ action: 'invest', optionId: o.id, amount: ui.investAmt, key: newKey('inv') }, `Invested in ${o.label}.`), 'secondary', { disabled: busy || ended || (p.balance || 0) < ui.investAmt }),
              hd ? ConfirmButton('Cash out', () => call({ action: 'withdraw', optionId: o.id, key: newKey('wd') }, (r) => r.result ? `Cashed out ${fmtMoney(r.result.value)}` : 'Done.')) : null)); }))));
  }

  // ---------- Format rosters ----------
  function rosters() {
    const mates = (s.squad && s.squad.members) || []; const soy = seasonOfYear(s);
    return h('div.stack', h('p.how', `Season ${soy} of the in-game year. Duo, trio and squad rosters open as the year goes on (DropZone rule).`),
      h('div.hub-grid', ROSTERS.map((R) => { const open = rosterOpen(s, R.id); const cur = g.rosters[R.id] || []; const ids = cur.map((x) => x.proId);
        const toggle = (pid) => { const next = ids.includes(pid) ? ids.filter((x) => x !== pid) : [...ids, pid]; call({ action: 'roster', format: R.id, proIds: next }, `${R.label} saved.`); };
        return Card({ title: R.label, kicker: open ? `${cur.length} of ${R.size} teammate${R.size > 1 ? 's' : ''}` : `Opens in season ${R.opensSeasonOfYear} of the year` },
          !open ? h('p.nodata', 'Not open yet.') : !mates.length ? h('p.nodata', 'No squad mates yet. Accept a squad request from a real pro in Club first.')
            : h('ul.ev-list', mates.map((m) => { const on = ids.includes(m.proId);
              return h('li.ev', h('div', h('b', m.handle), h('p.how', [m.region, m.ovr != null ? `OVR ${m.ovr}` : null].filter(Boolean).join(' · '))),
                Button(on ? 'Remove' : 'Add', () => toggle(m.proId), on ? 'ghost' : 'secondary', { disabled: busy || ended || (!on && cur.length >= R.size) })); }))); })));
  }

  // ---------- Boards ----------
  function boards() {
    const top = pros.filter((x) => typeof x.earnings === 'number').sort((a, b) => b.earnings - a.earnings).slice(0, 15);
    const site = extras.sitePlayers || [];
    const rankRows = [{ name: `${p.nickname} (this career)`, rp: g.ranked.rp, me: true }, ...site.filter((x) => x.id !== id).map((x) => ({ name: x.nickname, rp: x.rp || 0 }))].sort((a, b) => b.rp - a.rp);
    return h('div.hub-grid',
      Card({ title: 'Real earnings board', kicker: 'Real Fortnite prize money of real pros, from Esports Earnings' },
        top.length ? Table({ compact: true, columns: [
          { key: 'i', label: '#', num: true, render: (x) => String(top.indexOf(x) + 1) }, { key: 'handle', label: 'Pro' },
          { key: 'earnings', label: 'Earnings (USD)', num: true, render: (x) => fmtMoney(x.earnings) },
        ], rows: top }) : h('p.nodata', proLoading ? 'Loading…' : 'No earnings data loaded.'),
        h('p.how', `Your career earnings are simulated (${fmtMoney((s.stats && s.stats.earnings) || 0)}) and never mixed into the real board.`)),
      Card({ title: 'Ranked board', kicker: 'Your careers on this device' },
        Table({ compact: true, columns: [{ key: 'name', label: 'Career', render: (x) => x.me ? h('b', x.name) : x.name }, { key: 'rp', label: 'RP', num: true }, { key: 'rank', label: 'Rank', render: (x) => rankOf(x.rp).label }], rows: rankRows })));
  }

  // ---------- Site players ----------
  function site() {
    const list = extras.sitePlayers;
    return Card({ title: 'Site players', kicker: 'Players created on this device. They also show up in your lobby when your squad has open slots.' },
      list == null ? h('p.how', 'Loading…') : list.length <= 1 ? h('p.nodata', 'Only this career so far. Create another player and they will appear here and in your lobby.')
        : h('ul.ev-list', list.filter((x) => x.id !== id).map((x) => h('li.ev', h('div', h('b', x.nickname), ' ', Badge('neutral', 'Custom'), h('p.how', [x.region, x.ovr != null ? `OVR ${x.ovr}` : null, x.year ? `${x.year}` : null, x.retired ? 'Retired' : null].filter(Boolean).join(' · '))),
          h('a.btn.btn-ghost', { href: `#/career/${x.id}` }, 'Open')))));
  }

  // ---------- End career ----------
  function end() {
    if (ended) return Card({ title: 'Career ended' }, h('p', `Retired ${dayLabel(s, s.retired.day)} (${s.retired.year}) at OVR ${s.retired.ovr}. Your stats and history stay. Other saves are not affected.`));
    return Card({ title: 'End this career', kicker: 'Retire this one save. It stays as a read-only record; your other careers are not touched.' },
      h('p.how', 'You will not be able to play more days, events or matches with this save.'),
      Button('End career…', () => {
        const ok = typeof window !== 'undefined' && window.confirm(`End ${p.nickname}'s career? This save becomes read-only. This cannot be undone.`);
        if (ok) call({ action: 'endCareer', confirm: 'END' }, 'Career ended. Thanks for playing.');
      }, 'danger', { disabled: busy }));
  }
}
