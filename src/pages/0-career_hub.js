// Career Hub: one career's game shell. Six tabs (Centre, Training, Calendar, Club, Store, Career) under a
// persistent header, with a bottom nav on phones. Every panel reads the saved state and every action goes
// through the api (advance / register / decide / plan), so the engine stays the single source of truth.
import { h, clear } from '../components/dom.js';
import { Card, Badge, Button, LinkButton, ConfirmButton, EmptyState, ErrorState, Skeleton, Table, toast, fmtMoney, fmtNum } from '../components/ui.js';
import { Meter } from '../components/controls.js';
import { Portrait } from '../components/portrait.js';
import { ATTRIBUTES, ACTIVITIES, TRAINING, DIVISIONS, SEASON } from '../engine/config.js';
import { sessionOutlook, attrCap } from '../engine/training.js';
import { EVENT_TYPES, eligibility, upcomingEvents, dayLabel, todayEvent, rankFor, levelFor, ordinal } from '../engine/career.js';
import { ovrOf } from '../engine/creation.js';
import { FOCUS, PARTNERS, focusMultipliers, focusPreview, partnerBonus, jobPreview, streamPreview, JOB_HOURS, LIFE_ACTIVITIES, firstStepsView, attrTrend } from '../engine/life.js';

export const HUB_TABS = [
  { id: '', label: 'Centre', icon: 'M3 11l9-7 9 7v9h-6v-6H9v6H3z' },
  { id: 'training', label: 'Training', icon: 'M4 10h3v4H4zm13 0h3v4h-3zM7 11h10v2H7zM2 9h2v6H2zm18 0h2v6h-2z' },
  { id: 'calendar', label: 'Calendar', icon: 'M4 5h16v15H4zm0 4h16M8 3v4m8-4v4' },
  { id: 'club', label: 'Club', icon: 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z' },
  { id: 'store', label: 'Store', icon: 'M4 8h16l-1 12H5zm4 0a4 4 0 0 1 8 0' },
  { id: 'career', label: 'Career', icon: 'M4 20V10m6 10V4m6 16v-7m4 7H2' },
];
// old sub-routes still open (they now live inside Career)
const TAB_ALIAS = { stats: 'career', history: 'career' };
const SOCIALS = ['X', 'Twitch', 'YouTube', 'TikTok', 'Discord'];
const SOCIAL_KIND = { Twitch: ['life', 'training'], X: ['result', 'division', 'achievement'], Discord: ['registration', 'event'], YouTube: ['season'], TikTok: ['objective'] };
const MONTH_DAYS = 28;

const divLabel = (d) => (DIVISIONS[d] && DIVISIONS[d].label) || `Division ${d}`;
const signed = (n) => (n > 0 ? `+${n}` : String(n));
const typeName = (t) => (EVENT_TYPES[t] && EVENT_TYPES[t].label) || t;
const icon = (d) => h('span.hub-ico', { svg: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>` });

function sparkline(values) {
  if (values.length < 2) return h('span.spark.spark-empty', 'No trend yet');
  const lo = Math.min(...values), hi = Math.max(...values), span = Math.max(0.5, hi - lo);
  const pts = values.map((v, i) => `${(i / (values.length - 1) * 60).toFixed(1)},${(18 - ((v - lo) / span) * 16).toFixed(1)}`).join(' ');
  return h('span.spark', { svg: `<svg viewBox="0 0 60 20" aria-hidden="true"><polyline points="${pts}"/></svg>` });
}

// Lightweight CSS/SVG room scene; what's on screen follows the last activity.
function scene(last) {
  const a = last && last.activity;
  const screen = a === 'stream' ? '#E5484D' : a === 'rest' ? '#15243B' : '#168BFF';
  const sky = a === 'rest' ? '#0B1630' : '#17345E';
  const tag = a === 'stream' ? '<text x="98" y="47" font-size="7" fill="#fff" font-weight="700">LIVE</text>' : '';
  return h('div.hub-scene', { svg: `<svg viewBox="0 0 240 110" role="img" aria-label="Your setup"><rect width="240" height="110" fill="#101B2D"/>` +
    `<rect x="160" y="14" width="56" height="40" rx="3" fill="${sky}"/><path d="M188 14v40M160 34h56" stroke="#1E3150" stroke-width="2"/>` +
    `<rect x="0" y="84" width="240" height="26" fill="#0C1526"/><rect x="40" y="70" width="130" height="6" rx="2" fill="#1E3150"/>` +
    `<rect x="78" y="30" width="56" height="34" rx="3" fill="#080F1D" stroke="#45B5FF" stroke-width="1.5"/><rect x="82" y="34" width="48" height="26" fill="${screen}" opacity=".85"/>${tag}` +
    `<rect x="102" y="64" width="8" height="6" fill="#1E3150"/><rect x="138" y="62" width="18" height="8" rx="2" fill="#15243B"/><circle cx="58" cy="64" r="6" fill="#15243B"/></svg>` });
}

export async function CareerHubPage({ api, params = [] }) {
  const id = params[0];
  const raw = TAB_ALIAS[params[1]] || params[1] || '';
  const tab = HUB_TABS.some((t) => t.id === raw) ? raw : '';
  const root = h('div.page.page-hub.dzh-page');
  let view = null, busy = false, lastReport = null;
  // UI-only choices (not saved until confirmed)
  let routine = { activity: 'training', sessionId: 'aim', hours: 8 };
  let pendingFocus = null, pendingPartner, jobHours = 8, monthStart = null, pickDay = null;

  const fail = (e) => {
    if (e && e.code === 'STALE') { toast('This career changed in another tab. Reloaded the latest save.'); return load(); }
    toast((e && e.message) || 'That did not work. Try again.');
  };
  const act = async (fn) => {
    if (busy) return; busy = true; draw();
    try { const r = await fn(); if (r) { view = r; if (r.reports && r.reports.length) lastReport = r.reports[r.reports.length - 1]; else if (r.report) lastReport = { day: r.state.day - 1, ...r.report }; } }
    catch (e) { await fail(e); }
    busy = false; draw();
  };
  const advance = (body) => act(() => api.advanceCareer(id, { ...body, version: view.version }));
  const savePlan = (plan) => act(() => api.advanceCareer(id, { planOnly: true, plan, version: view.version }));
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
      root.appendChild(h('header.dzh-pagehead', h('div', h('h1', 'Career not found'), h('p.page-sub', 'This save does not exist on this device or account.'))));
      root.appendChild(EmptyState({ title: 'No career here', body: 'It may have been deleted.', action: LinkButton('Back to careers', '#/career', 'ghost') }));
      return;
    }
    const s = view.state, p = s.player;
    root.appendChild(header(s, p));
    const links = (cls) => HUB_TABS.map((t) => h(cls, { href: `#/career/${id}${t.id ? '/' + t.id : ''}`, 'aria-current': t.id === tab ? 'page' : null }, icon(t.icon), h('span', t.label)));
    root.appendChild(h('nav.subnav.hub-tabs', { 'aria-label': 'Career sections' }, links('a.subnav-link')));
    const body = { '': centre, training, calendar, club, store, career }[tab](s, p);
    root.appendChild(h('div.hub-body', { 'aria-busy': busy ? 'true' : 'false' }, body));
    root.appendChild(h('nav.hub-bottom', { 'aria-label': 'Career sections (bottom)' }, links('a.hub-bottom-link')));
  }

  function header(s, p) {
    const ovr = ovrOf(p.attributes);
    const online = !(typeof navigator !== 'undefined' && navigator.onLine === false);
    const recent = ((s.life && s.life.notifications) || []).filter((n) => n.day >= s.day - 1);
    const social = (name) => { const c = recent.filter((n) => (SOCIAL_KIND[name] || []).includes(n.kind)).length;
      return h('span.hub-social', { title: `${name}: ${c} new` }, name, c ? h('span.hub-dot', String(c)) : null); };
    return h('header.dzh-panel.hub-head',
      Portrait({ handle: p.nickname, portrait: p.portrait || null, size: 'lg' }),
      h('div.hub-id',
        h('h1', p.displayName || p.nickname, ' ', h('span.hub-online', { class: online ? 'on' : 'off' }, online ? 'Online' : 'Offline'), ' ', Badge('simulated')),
        h('p.page-sub', [p.age ? `Age ${p.age}` : null, p.country || p.nationality, p.region, divLabel(p.division), `${dayLabel(s)} (${s.year})`].filter(Boolean).join(' · ')),
        h('div.hub-chips',
          chip('OVR', ovr), chip('Energy', Math.round(p.energy)), chip('Balance', fmtMoney(p.balance)), chip('Form', signed(Math.round((p.form || 0) * 10) / 10)),
          chip('Rep', p.reputation || 0), chip('Morale', Math.round(p.morale ?? 60)), chip('Followers', fmtNum(p.followers || 0))),
        h('div.hub-socials', { 'aria-label': 'Socials (new notifications)' }, SOCIALS.map(social))),
      h('div.page-actions', LinkButton('All careers', '#/career', 'ghost')));
  }
  const chip = (l, v) => h('span.chip', h('span.chip-l', l), h('b', String(v)));
  const label = (k) => (ATTRIBUTES.find((a) => a.key === k) || { label: k }).label;
  const blockedToday = (s) => !!s.pending || !!todayEvent(s);

  // ---------- Centre ----------
  function centre(s, p) {
    const ev = todayEvent(s); const next = upcomingEvents(s, 1)[0];
    const H = (s.life && s.life.attrHistory) || [];
    return h('div.hub-grid',
      Card({ title: s.pending ? 'Match in progress' : ev ? `Today: ${ev.name}` : 'Next up', kicker: dayLabel(s) },
        s.pending ? matchPanel(s) : ev ? eventDay(ev) : h('div.stack',
          next ? h('p', h('b', next.name), ` · ${dayLabel(s, next.day)} · ${typeName(next.type)}${next.registered ? ' · registered' : ''}`) : h('p.nodata', 'No events left this season.'),
          routinePicker(s, p), dailyPreview(s, p),
          h('div.btn-row',
            [[1, 'Advance day'], [7, 'Advance week'], [30, 'Advance month']].map(([d, l], i) => Button(l, () => advance({ ...routine, days: d }), i ? 'secondary' : 'primary', { disabled: busy }))),
          h('p.how', 'Week and month stop early on a day you are registered to play.'))),
      Card({ title: 'Your room', kicker: lastReport ? `Last: ${(ACTIVITIES[lastReport.activity] || {}).label || lastReport.activity}` : 'Day start' },
        scene(lastReport), Meter('Morale', Math.round(p.morale ?? 60), 100, (p.morale ?? 60) < 35 ? 'warn' : ''),
        Meter('Energy', Math.round(p.energy), 100, p.energy < 30 ? 'warn' : ''), Meter('Fatigue', Math.round(p.fatigue || 0), 100, (p.fatigue || 0) > 60 ? 'warn' : '')),
      Card({ title: 'Attributes', kicker: `OVR ${ovrOf(p.attributes)} · 7-day change` },
        h('ul.attr-list', ATTRIBUTES.map((a) => { const tr = attrTrend(s, a.key, 7);
          return h('li.attr-row', h('span.attr-k', a.short), h('span.attr-l', a.label), h('b', String(Math.round(p.attributes[a.key] * 10) / 10)),
            sparkline(H.slice(-14).map((x) => x.a[a.key] || 0)), h('span.attr-d', { class: tr > 0 ? 'up' : tr < 0 ? 'down' : '' }, tr ? signed(tr) : '0')); }))),
      Card({ title: 'First steps', kicker: 'One-time, +25 XP each' },
        h('ul.plain.firststeps', firstStepsView(s).map((f) => h('li', { class: f.done ? 'done' : null }, h('span.fs-box', f.done ? 'Done' : 'To do'), ' ', f.label)))),
      lastReport && Card({ title: 'Last day', kicker: dayLabel(s, lastReport.day) }, reportView(lastReport)),
      Card({ title: 'Objectives' }, objectives(s)),
      Card({ title: 'Upcoming events', action: LinkButton('Calendar', `#/career/${id}/calendar`, 'ghost') }, eventList(s, upcomingEvents(s, 5))),
      Card({ title: 'Competitive news' }, news(s)),
      Card({ title: 'Danger zone' }, ConfirmButton('Delete this career', async () => { try { await api.deleteCareer(id); toast('Career deleted'); location.hash = '#/career'; } catch (e) { fail(e); } })));
  }

  function routinePicker(s, p) {
    const opts = [
      ['training', `Train: ${TRAINING[routine.sessionId] ? TRAINING[routine.sessionId].label : 'Aim training'}`],
      ['stream', 'Stream'], ['talk', 'Talk It Over'], ['job', `Part-time job ${routine.hours}h`], ['rest', 'Rest'],
    ];
    return h('div.stack', h('p.kicker', 'Daily routine'),
      h('div.chip-row', { role: 'radiogroup', 'aria-label': 'Daily routine' }, opts.map(([a, l]) =>
        h('button.chip-btn', { type: 'button', role: 'radio', 'aria-checked': routine.activity === a ? 'true' : 'false', on: { click: () => { routine = { ...routine, activity: a }; draw(); }  }}, l))));
  }

  function dailyPreview(s, p) {
    const a = routine.activity;
    let text;
    if (a === 'training') {
      const o = sessionOutlook(p, routine.sessionId, s.history || [], s.day, 0, planMods(s, routine.sessionId));
      const g = Object.entries(o.gains).filter(([, v]) => v > 0).map(([k, v]) => `${label(k)} +${Math.round(v * 100) / 100}`).join(', ');
      text = `${TRAINING[routine.sessionId].label}: ${g || 'no gain (capped)'} · -${TRAINING[routine.sessionId].energy} energy`;
    } else if (a === 'stream') { const v = streamPreview(p); text = `Stream: about +${v.followers} followers, +${fmtMoney(v.pay)}, -${v.energy} energy, morale +${v.morale}`; }
    else if (a === 'job') { const v = jobPreview(routine.hours); text = `Job ${v.hours}h: +${fmtMoney(v.pay)}, -${v.energy} energy, morale ${signed(v.morale)}`; }
    else if (a === 'talk') text = 'Talk It Over: morale +12, fatigue -6, no training.';
    else text = 'Rest: energy back up, fatigue down, morale +3.';
    return h('p.hub-preview', h('span.kicker', 'Preview per day '), text);
  }
  const planMods = (s, sid) => ({ attrMul: focusMultipliers(s.life.focus), bonus: partnerBonus(s.life.partner, sid), morale: s.player.morale });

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
    if (r.partnerCost) parts.push(h('p.how', `Coach fee ${fmtMoney(r.partnerCost)}.`));
    if (r.life) parts.push(h('p', [r.life.label, r.life.pay ? `+${fmtMoney(r.life.pay)}` : null, r.life.followers ? `+${r.life.followers} followers` : null, r.life.morale ? `morale +${r.life.morale}` : null].filter(Boolean).join(' · ')));
    if (r.event) parts.push(h('p', `${r.event.name}: ${ordinal(r.event.rank)} of ${r.event.teams}, ${r.event.points} pts, ${r.event.personalElims} personal elims.`));
    if (r.after) parts.push(h('p.how', `Now ${divLabel(r.after.division)}, CR ${r.after.cr}, energy ${Math.round(r.after.energy)}, OVR ${r.after.ovr}.`));
    (r.notes || []).forEach((n) => parts.push(h('p.note', n)));
    return h('div.stack', parts);
  }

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
    const blocked = blockedToday(s);
    const L = s.life;
    const fSel = pendingFocus || L.focus;
    const pSel = pendingPartner !== undefined ? pendingPartner : L.partner;
    const fp = focusPreview(fSel);
    const changed = fSel !== L.focus || pSel !== L.partner;
    const lifeCard = (key, extra, onGo) => h('li.ev.act-card',
      h('div', h('b', LIFE_ACTIVITIES[key] ? LIFE_ACTIVITIES[key].label : ACTIVITIES[key].label), h('p.how', extra)),
      Button(onGo[0], onGo[1], 'secondary', { disabled: busy || blocked }));
    return h('div.hub-grid',
      Card({ title: 'Weekly plan', kicker: `Focus: ${FOCUS[L.focus].label} · Partner: ${PARTNERS[L.partner] ? PARTNERS[L.partner].label : 'Train alone'}` },
        h('p.kicker', 'Weekly focus'),
        h('div.type-grid', { role: 'radiogroup', 'aria-label': 'Weekly focus' }, Object.entries(FOCUS).map(([k, f]) =>
          h('button.type-card', { type: 'button', role: 'radio', 'aria-checked': fSel === k ? 'true' : 'false', on: { click: () => { pendingFocus = k; draw(); }  }}, h('b', f.label), h('span.how', f.blurb)))),
        h('p.hub-preview', h('span.kicker', 'Gain change vs Balanced '), ATTRIBUTES.map((a) => `${a.short} ${signed(fp[a.key])}%`).join(' · ')),
        h('p.kicker', 'Training partner'),
        h('div.type-grid', { role: 'radiogroup', 'aria-label': 'Training partner' }, Object.entries(PARTNERS).map(([k, x]) => { const v = k === 'null' ? null : k;
          return h('button.type-card', { type: 'button', role: 'radio', 'aria-checked': pSel === v ? 'true' : 'false', on: { click: () => { pendingPartner = v; draw(); }  }}, h('b', x.label), h('span.how', x.blurb)); })),
        h('div.btn-row',
          Button(changed ? 'Confirm plan' : 'Plan saved', () => { const plan = {}; if (fSel !== L.focus) plan.focus = fSel; if (pSel !== L.partner) plan.partner = pSel; pendingFocus = null; pendingPartner = undefined; savePlan(plan); }, 'primary', { disabled: busy || !changed }),
          changed ? Button('Cancel', () => { pendingFocus = null; pendingPartner = undefined; draw(); }, 'ghost') : null)),
      Card({ title: 'Attributes', kicker: `Potential ${p.potential} · cap ${cap}` },
        ATTRIBUTES.map((a) => Meter(a.label, Math.round(p.attributes[a.key] * 10) / 10, 99)),
        h('p.how', 'Repeating the same session within a few days gives less. Mix it up.')),
      Card({ title: 'Training sessions', kicker: blocked ? 'You have an event today' : 'One activity per day · previews include your plan' },
        h('ul.ev-list', sessions.map(([sid, t]) => {
          const o = sessionOutlook(p, sid, s.history || [], s.day, 0, planMods(s, sid));
          const gains = Object.entries(o.gains).filter(([, v]) => v > 0).map(([k, v]) => `${label(k)} +${Math.round(v * 100) / 100}`).join(', ');
          const pb = partnerBonus(L.partner, sid);
          return h('li.ev.act-card',
            h('div', h('b', t.label), h('p.how', `${t.hours}h · -${t.energy} energy · ${gains || 'no gain (capped)'}${o.diminish < 1 ? ` · ${Math.round(o.diminish * 100)}% value (repeat)` : ''}${pb ? ` · partner +${Math.round(pb * 100)}%` : ''}`)),
            h('div.btn-row',
              Button('Train', async () => { await advance({ activity: 'training', sessionId: sid }); }, 'secondary', { disabled: busy || blocked }),
              Button('Set as routine', () => { routine = { ...routine, activity: 'training', sessionId: sid }; toast(`${t.label} is your daily routine`); draw(); }, 'ghost')));
        }))),
      Card({ title: 'Life and team', kicker: 'One per day, same as training' },
        h('ul.ev-list',
          lifeCard('teamVod', `2h · -${ACTIVITIES.teamVod.energy} energy · Experience, consistency, clutch`, ['Review', () => advance({ activity: 'teamVod' })]),
          lifeCard('talk', 'Morale +12, fatigue -6, no training', ['Talk', () => advance({ activity: 'talk' })]),
          lifeCard('stream', (() => { const v = streamPreview(p); return `3h · about +${v.followers} followers, +${fmtMoney(v.pay)}, -${v.energy} energy`; })(), ['Go live', () => advance({ activity: 'stream' })]),
          lifeCard('rest', 'Energy back, fatigue down, morale +3', ['Rest', () => advance({ activity: 'rest' })]),
          h('li.ev.act-card',
            h('div', h('b', 'Part-time job'), h('p.how', (() => { const v = jobPreview(jobHours); return `${v.hours}h · +${fmtMoney(v.pay)} · -${v.energy} energy · morale ${signed(v.morale)}`; })()),
              h('div.chip-row', { role: 'radiogroup', 'aria-label': 'Job hours' }, JOB_HOURS.map((x) =>
                h('button.chip-btn', { type: 'button', role: 'radio', 'aria-checked': jobHours === x ? 'true' : 'false', on: { click: () => { jobHours = x; routine = { ...routine, hours: x }; draw(); }  }}, `${x}h`)))),
            Button('Work', () => advance({ activity: 'job', hours: jobHours }), 'secondary', { disabled: busy || blocked })))),
      lastReport && Card({ title: 'Last day' }, reportView(lastReport)));
  }

  // ---------- Calendar ----------
  function calendar(s) {
    const start = monthStart == null ? Math.floor(s.day / MONTH_DAYS) * MONTH_DAYS : monthStart;
    const days = Array.from({ length: MONTH_DAYS }, (_, i) => start + i);
    const evOn = (d) => s.calendar.filter((e) => e.day === d);
    const notes = ((s.life && s.life.notifications) || []).slice().reverse().slice(0, 30);
    const sel = pickDay == null ? s.day : pickDay;
    return h('div.hub-grid',
      Card({ title: `Month ${Math.floor(start / MONTH_DAYS) + 1}`, kicker: `${dayLabel(s, start)} to ${dayLabel(s, start + MONTH_DAYS - 1)}`,
        action: h('div.btn-row', Button('Prev', () => { monthStart = Math.max(0, start - MONTH_DAYS); pickDay = null; draw(); }, 'ghost', { disabled: start === 0 }), Button('Next', () => { monthStart = start + MONTH_DAYS; pickDay = null; draw(); }, 'ghost')) },
        h('div.cal-grid', { role: 'grid', 'aria-label': 'Month view' }, days.map((d) => { const es = evOn(d);
          const cls = [d === s.day ? 'today' : '', d < s.day ? 'past' : '', d === sel ? 'sel' : '', es.length ? `has-ev ev-${es[0].type}` : '', es.some((e) => e.registered) ? 'reg' : ''].filter(Boolean).join(' ');
          return h('button.cal-day', { type: 'button', class: cls, 'aria-label': `${dayLabel(s, d)}${es.length ? ': ' + es.map((e) => e.name).join(', ') : ''}`, on: { click: () => { pickDay = d; draw(); }  }},
            h('span.cal-n', String((d % SEASON.days) + 1)), es.length ? h('span.cal-dot') : null); })),
        h('p.how.cal-legend', h('span.lg.lg-reg', 'Registered'), ' ', h('span.lg.lg-ev', 'Event'), ' ', h('span.lg.lg-today', 'Today')),
        h('div.stack', h('p.kicker', dayLabel(s, sel)), evOn(sel).length ? eventList(s, evOn(sel)) : h('p.nodata', 'Nothing scheduled.'))),
      Card({ title: 'Notifications', kicker: `${notes.length} latest` },
        notes.length ? h('ul.plain.notes', notes.map((n) => h('li', h('a', { href: `#/career/${id}${n.tab && n.tab !== 'centre' ? '/' + n.tab : ''}` }, h('span.how', `${dayLabel(s, n.day)} `), n.text))))
          : h('p.nodata', 'Nothing yet. Things that happen in your career show up here.')),
      calendarTable(s));
  }
  function calendarTable(s) {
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

  // ---------- Club / Store (next build) ----------
  function club() { return Card({ title: 'Club', kicker: 'Unlocks in the next build' }, h('p', 'Teams, contracts and staff are not built yet. Events fill your squad automatically for now.')); }
  function store() { return Card({ title: 'Store', kicker: 'Unlocks in the next build' }, h('p', 'Gear and upgrades are not built yet. Your balance keeps growing from events, streams and your job.')); }

  // ---------- Career (stats + history) ----------
  function career(s, p) { return h('div.stack', stats(s, p), history(s)); }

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
