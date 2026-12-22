// Career Hub: one career's game shell. Six sections (Center, Training, Calendar, Club, Store, Career; renamed in Build U)
// under a stats header; the Career Hub section is the overview (calendar strip, seasonal lobby, sidebar). Build H. Every panel reads the saved state and every action goes
// through the api (advance / register / decide / plan), so the engine stays the single source of truth.
import { h, clear } from '../components/dom.js';
import { Card, Badge, Button, LinkButton, ConfirmButton, EmptyState, TextField, ErrorState, Skeleton, Table, toast, fmtMoney, fmtNum } from '../components/ui.js';
import { StorePanel, newStoreUi } from './career_store.js';
import { SocialPanel, newSocialUi, socialSummary } from './career_social.js';
import { ClubPanel, newClubUi } from './career_club.js';
import { clubOf } from '../engine/club.js';
import { Meter, Stepper } from '../components/controls.js';
import { TournamentLogo, tournamentImageFor } from '../components/tournament_logo.js';
import { Portrait } from '../components/portrait.js';
import { ATTRIBUTES, ACTIVITIES, TRAINING, DIVISIONS, SEASON, GROWTH_DIFFICULTIES, TOURNAMENT_DIFFICULTIES } from '../engine/config.js';
import { SQUAD_MAX } from '../engine/squad.js';
import { mapFor, heatOf, CONTEST_COOLDOWN } from '../engine/spots.js';
import { MY_TOURNEY, BADGE_COLORS, historyEventsFor, myTournaments } from '../engine/tournaments.js';
import { pickerButton, readImageFile } from './career_wizard.js';
import { sessionOutlook, attrCap } from '../engine/training.js';
import { EVENT_TYPES, eligibility, upcomingEvents, dayLabel, todayEvent, rankFor, levelFor, ordinal } from '../engine/career.js';
import { ovrOf, bindsSummary, pingFor } from '../engine/creation.js';
import { FOCUS, PARTNERS, focusMultipliers, focusPreview, partnerBonus, jobPreview, streamPreview, JOB_HOURS, LIFE_ACTIVITIES, firstStepsView, attrTrend } from '../engine/life.js';
import { Page } from '../components/layout.js';
import { seasonList, seasonForState, seasonLabel, careerDate, lobbyTheme, lobbyBackdrop } from '../engine/seasons.js';
import { runnerSvg, runnerPreview } from '../components/avatar.js';
import { PASS_TRACK, PASS_TIERS, PASS_XP_PER_TIER, PASS_PREMIUM_COST, passView } from '../engine/battlepass.js';
import { storeOf } from '../engine/store.js';
import { LOOK_SLOTS, SKIN_TONES, lockerCatalog, unlockState, currentLook } from '../engine/locker.js';
import { GrindPanel, newGrindUi } from './career_grind.js';

export const HUB_TABS = [
  { id: '', label: 'Center', icon: 'M3 11l9-7 9 7v9h-6v-6H9v6H3z' },
  { id: 'training', label: 'Training', icon: 'M4 10h3v4H4zm13 0h3v4h-3zM7 11h10v2H7zM2 9h2v6H2zm18 0h2v6h-2z' },
  { id: 'calendar', label: 'Calendar', icon: 'M4 5h16v15H4zm0 4h16M8 3v4m8-4v4' },
  { id: 'club', label: 'Club', icon: 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z' },
  { id: 'store', label: 'Store', icon: 'M4 8h16l-1 12H5zm4 0a4 4 0 0 1 8 0' },
  { id: 'career', label: 'Career', icon: 'M4 20V10m6 10V4m6 16v-7m4 7H2' },
  { id: 'locker', label: 'Locker', icon: 'M6 3h12v18H6zm6 0v18M9 11h1m4 0h1' },
  { id: 'pass', label: 'Pass', icon: 'M4 7h16v4a2 2 0 0 0 0 4v4H4v-4a2 2 0 0 0 0-4z' },
  { id: 'pro', label: 'Pro Life', icon: 'M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z' },
];
// old sub-routes still open (they now live inside Career)
const TAB_ALIAS = { stats: 'career', history: 'career' };
const SOCIALS = ['X', 'Twitch', 'YouTube', 'TikTok', 'Discord'];
const SOCIAL_KIND = { Twitch: ['life', 'training'], X: ['result', 'division', 'achievement'], Discord: ['registration', 'event'], YouTube: ['season'], TikTok: ['objective'] };
const MONTH_DAYS = 28;
const MENU_ICON = 'M4 6h16M4 12h16M4 18h16';

// CONFIDENCE (Build H, hub-only, no engine change): a 0-100 read of how sure the player feels, blended from
// state the engine already keeps: 40% morale (0-100, default 60) + 30% form (-10..+10 mapped to 0-100)
// + 30% recent placement (average of the last 5 results, each 100 x (1 - (rank-1)/(teams-1)); 50 when
// there are no results yet). Rounded and clamped to 0-100.
export const CONFIDENCE_WEIGHTS = { morale: 0.4, form: 0.3, placement: 0.3 };
export function confidenceOf(s) {
  const p = (s && s.player) || {};
  const morale = Math.max(0, Math.min(100, Number(p.morale ?? 60)));
  const form = Math.max(-10, Math.min(10, Number(p.form || 0)));
  const recent = ((s && s.results) || []).filter((r) => Number(r.rank) > 0 && Number(r.teams) > 0).slice(-5);
  const placement = recent.length
    ? recent.reduce((a, r) => a + 100 * (1 - (Math.min(r.rank, r.teams) - 1) / Math.max(1, r.teams - 1)), 0) / recent.length : 50;
  const W = CONFIDENCE_WEIGHTS;
  const value = Math.round(Math.max(0, Math.min(100, W.morale * morale + W.form * ((form + 10) / 20) * 100 + W.placement * placement)));
  return { value, morale: Math.round(morale), form, placement: Math.round(placement), sample: recent.length };
}

// Seasonal lobby palettes (one per in-game month, cycling): sky top, sky bottom, accent.
const LOBBY_THEMES = [['#0A2A6B', '#04122F', '#45B5FF'], ['#1B1F5E', '#070B26', '#8EA8FF'], ['#0B3B4F', '#03141D', '#4FE0C8'], ['#3A1D55', '#0E0720', '#C59BFF']];
const figure = (x, k, fill, cls) => `<g transform="translate(${x} ${150 - 30 * k})"><g class="${cls}"><g transform="scale(${k})">` +
  `<circle cx="0" cy="-62" r="11" fill="${fill}"/><path d="M-16 -46 Q0 -52 16 -46 L21 -9 L13 -9 L10 30 L2 30 L0 2 L-2 30 L-10 30 L-13 -9 L-21 -9 Z" fill="${fill}"/></g></g></g>`;
const slot = (x) => `<g transform="translate(${x} 129)" opacity=".55"><circle cx="0" cy="-62" r="10" fill="none" stroke="#9DB7E8" stroke-dasharray="3 3"/>` +
  `<path d="M-14 -46 Q0 -51 14 -46 L18 -10 L-18 -10 Z" fill="none" stroke="#9DB7E8" stroke-dasharray="3 3"/></g>`;
export function lobbySvg(monthIndex, mates) {
  const [top, bottom, acc] = LOBBY_THEMES[((monthIndex % 4) + 4) % 4];
  const xs = [160, 92, 228, 40];
  let figs = figure(160, 1.15, '#168BFF', 'lobby-fig lobby-you');
  for (let i = 1; i < 4; i++) figs += i <= mates ? figure(xs[i], 0.9, '#2B5FA8', `lobby-fig lobby-mate m${i}`) : (i < 3 ? slot(xs[i]) : '');
  const sparks = [[30, 30], [70, 18], [250, 26], [290, 46], [205, 14], [120, 40]].map(([x, y], i) => `<circle class="lobby-spark s${i % 3}" cx="${x}" cy="${y}" r="1.6" fill="${acc}"/>`).join('');
  return `<svg viewBox="0 0 320 170" role="img" aria-label="Lobby: you${mates ? ` and ${mates} squad mate${mates > 1 ? 's' : ''}` : ', squad slots open'}" preserveAspectRatio="xMidYMid slice">` +
    `<defs><linearGradient id="lobbySky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient></defs>` +
    `<rect width="320" height="170" fill="url(#lobbySky)"/>${sparks}` +
    `<path d="M0 120 L60 96 L110 112 L170 88 L230 108 L280 92 L320 104 L320 170 L0 170 Z" fill="${bottom}" opacity=".7"/>` +
    `<ellipse cx="160" cy="152" rx="150" ry="14" fill="${acc}" opacity=".18"/><ellipse cx="160" cy="151" rx="44" ry="7" fill="${acc}" opacity=".45"/>${figs}</svg>`;
}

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
  const root = Page({ layout: 'hub', cls: 'page-hub dzh-page' });
  let view = null, busy = false, lastReport = null;
  // UI-only choices (not saved until confirmed)
  let routine = { activity: 'training', sessionId: 'aim', hours: 8 };
  let pendingFocus = null, pendingPartner, jobHours = 8, monthStart = null, pickDay = null;
  // Build B UI state: real pros + Tournament History (loaded in the background), spot pick, tournament draft
  const extras = { pros: null, prosStatus: 'loading', history: null, shop: null, shopStatus: 'loading', seasons: null, sitePlayers: null };
  const grindUi = newGrindUi();
  let lockerSlot = 'outfit';
  const storeUi = newStoreUi();
  const socialUi = newSocialUi();
  const clubUi = newClubUi();
  let spotSel = null, tdraft = null, navOpen = false;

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
    loadExtras();
  }
  async function loadExtras() {
    try { const d = api.dataset ? await api.dataset() : null; const list = (d && Array.isArray(d.players)) ? d.players : [];
      // Build W: real result years (Pro Player DB) and real earnings ride along, so rivals and opponents match the career year.
      let db = null; try { db = api.getPros ? await api.getPros() : null; } catch { db = null; }
      const yrs = new Map(((db && db.players) || []).map((x) => [x.id, { firstYear: x.firstYear ?? null, lastYear: x.lastYear ?? null }]));
      extras.pros = list.map((x) => { const y = yrs.get(x.id) || {}; const o = x.ovr != null ? x.ovr : (x.sim && x.sim.ovr != null ? x.sim.ovr : (x.dbOverall ?? null));
        const e = x.earnings && typeof x.earnings === 'object' ? x.earnings.value : x.earnings;
        return { id: x.id, handle: x.handle, region: x.region || null, ovr: o, earnings: typeof e === 'number' ? e : null, firstYear: y.firstYear ?? null, lastYear: y.lastYear ?? null }; }).filter((x) => x.id && x.handle);
      extras.prosStatus = extras.pros.length ? 'ok' : 'missing'; } catch { extras.pros = []; extras.prosStatus = 'missing'; }
    try { const m = api.getMaps ? await api.getMaps() : null; extras.seasons = seasonList(m); } catch { extras.seasons = []; }
    try { const hi = api.getHistory ? await api.getHistory() : null; extras.history = (hi && Array.isArray(hi.tournaments)) ? hi.tournaments : []; } catch { extras.history = []; }
    try { // Build W: other players made on this device (Site players, Boards, lobby)
      const saves = api.listCareers ? await api.listCareers() : [];
      const out = [];
      for (const c of (saves || []).slice(0, 8)) {
        let st = null; if (c.id === id && view) st = view.state; else { try { const v = await api.getCareer(c.id); st = v && v.state; } catch { st = null; } }
        out.push({ id: c.id, nickname: c.nickname, region: c.region, ovr: c.ovr, year: st && st.year, look: st ? currentLook(st) : null, rp: (st && st.grind && st.grind.ranked && st.grind.ranked.rp) || 0, retired: !!(st && st.retired) });
      }
      extras.sitePlayers = out;
    } catch { extras.sitePlayers = []; }
    if (tab === 'store') {
      try { extras.shop = api.getItemShop ? await api.getItemShop() : null; extras.shopStatus = extras.shop ? 'ok' : 'missing'; } catch { extras.shop = null; extras.shopStatus = 'missing'; }
    }
    if (view && !busy) draw();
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
    const fixNote = repairNotice(s); if (fixNote) root.appendChild(fixNote);
    root.appendChild(hubNav());
    const body = tab === '' && socialUi.open ? social(s, p) : { '': centre, training, calendar, club, store, career, locker, pass, pro }[tab](s, p);
    if (tab === '') root.appendChild(overview(s, p, body));
    else root.appendChild(h('div.hub-body', { 'aria-busy': busy ? 'true' : 'false' }, body));
    root.appendChild(h('p.dz-disclaimer', 'DropZone is an unofficial fan project. It is not affiliated with, sponsored or endorsed by Epic Games. Fortnite is a trademark of Epic Games, Inc.'));
  }

  // Build F: a save that was repaired on load says so (for 7 in-game days), listing what was fixed.
  function repairNotice(s) {
    const last = Array.isArray(s.saveRepairs) ? s.saveRepairs[s.saveRepairs.length - 1] : null;
    if (!last || !Array.isArray(last.fixes) || !last.fixes.length || (Number(s.day) || 0) - (Number(last.day) || 0) > 7) return null;
    return h('p.save-fix', { role: 'status' }, h('strong', `This save was repaired when it loaded (${last.fixes.length} fix${last.fixes.length === 1 ? '' : 'es'}): `), last.fixes.slice(0, 3).join('; ') + (last.fixes.length > 3 ? '; …' : '.'));
  }

  // Career nav: a plain link row from tablet up; on phones it collapses behind one toggle.
  function hubNav() {
    const cur = HUB_TABS.find((t) => t.id === tab) || HUB_TABS[0];
    const links = HUB_TABS.map((t) => h('a.subnav-link', { href: `#/career/${id}${t.id ? '/' + t.id : ''}`, 'aria-current': t.id === tab ? 'page' : null }, icon(t.icon), h('span', t.label)));
    return h('nav.hub-nav', { class: navOpen ? 'open' : null, 'aria-label': 'Career sections' },
      h('button.hub-nav-toggle', { type: 'button', 'aria-expanded': navOpen ? 'true' : 'false', 'aria-controls': 'hub-nav-links', on: { click: () => { navOpen = !navOpen; draw(); } } },
        icon(MENU_ICON), h('span', cur.label), h('span.sr', navOpen ? ' (close menu)' : ' (open menu)')),
      h('div.subnav.hub-tabs', { id: 'hub-nav-links' }, links));
  }

  // ---------- Career Hub overview (Build H) ----------
  function overview(s, p, centreBody) {
    return h('div.hub2', { 'aria-busy': busy ? 'true' : 'false' },
      h('div.hub2-main', calendarStrip(s), lobby(s, p), seasonTotals(s, p), h('div.hub-body', centreBody)),
      sidebar(s, p));
  }

  function calendarStrip(s) {
    const evs = (s.calendar || []).slice().sort((a, b) => a.day - b.day);
    const from = evs.findIndex((e) => e.day >= s.day - 2);
    const shown = from < 0 ? [] : evs.slice(from, from + 14);
    const real = extras.history == null ? null : historyEventsFor(extras.history, s.year).length;
    const tag = (e) => e.day === s.day ? 'Today' : (e.status === 'done' || e.day < s.day) ? 'Done' : e.registered ? 'Registered' : 'Open';
    return h('section.hub-sec.hub-cal', { 'aria-label': 'Tournament calendar' },
      h('div.hub-sec-head', h('h2.hub-h', 'Tournament calendar'), LinkButton('Full calendar', `#/career/${id}/calendar`, 'ghost')),
      shown.length
        ? h('ol.cal-strip', { tabindex: '0', 'aria-label': 'Upcoming tournaments, scrolls sideways' }, shown.map((e) => h('li.cal-chip', { class: tag(e).toLowerCase() },
          h('span.cal-chip-day', dayLabel(s, e.day)), h('b.cal-chip-name', e.name), h('span.cal-chip-meta', `${typeName(e.type)} · ${e.teams} teams`), h('span.cal-chip-tag', tag(e)))))
        : h('p.nodata', 'No events left this season.'),
      h('p.how', real == null ? 'Loading the real tournament archive…'
        : real ? `Career events are simulated. ${real} real ${s.year} tournament${real > 1 ? 's are' : ' is'} in the archive (open Calendar).`
          : `Career events are simulated. No verified real ${s.year} tournaments in the archive yet.`));
  }

  function lobby(s, p) {
    const mates = ((s.squad && s.squad.members) || []).slice(0, 3);
    const seasons = extras.seasons || [];
    const se = extras.seasons ? seasonForState(seasons, s) : null;
    const theme = lobbyTheme(se, s.year);
    const acc = theme.palette[2];
    const look = currentLook(s);
    const xs = [-92, 92, -150];
    const mateFig = (m, i) => `<g transform="translate(${160 + xs[i] * 0.62} 168) scale(.78)" opacity=".92">${runnerSvg({ tone: (i * 2 + 2) % 6, outfit: ['o-stealth', 'o-citrus', 'o-scrim'][i], head: ['h-beanie', 'h-none', 'h-phones'][i], back: 'b-none', pose: 'p-idle' }, seasons, { accent: acc, cls: `runner lobby-fig lobby-mate m${i + 1}` })}</g>`;
    // Build W: players you created on this device stand in open lobby slots (marked as yours, never as pros).
    const guests = (extras.sitePlayers || []).filter((x) => x.id !== id && x.look).slice(0, 3 - mates.length);
    const guestFig = (g, j) => { const i = mates.length + j; return `<g transform="translate(${160 + xs[i] * 0.62} 168) scale(.74)" opacity=".8">${runnerSvg(g.look, seasons, { accent: acc, cls: `runner lobby-fig lobby-guest m${i + 1}` })}</g>`; };
    const svg = `<svg viewBox="0 0 320 180" role="img" aria-label="Lobby${se ? ': ' + seasonLabel(se) + ' ' + se.name : ''}. Your Runner${mates.length ? ` and ${mates.length} squad mate${mates.length > 1 ? 's' : ''}` : ''}${guests.length ? `, with your player${guests.length > 1 ? 's' : ''} ${guests.map((g) => g.nickname).join(', ')}` : ''}." preserveAspectRatio="xMidYMid slice">` +
      lobbyBackdrop(theme) + mates.map(mateFig).join('') + guests.map(guestFig).join('') +
      `<g transform="translate(160 166)">${runnerSvg(look, seasons, { accent: acc, cls: 'runner lobby-fig lobby-you' })}</g></svg>`;
    const ev = todayEvent(s); const next = upcomingEvents(s, 1)[0];
    const ready = s.retired ? Badge('neutral', 'Career ended') : s.pending ? Button('Resume match', () => { location.hash = `#/career/${id}`; }, 'primary')
      : ev ? Button(`Play: ${ev.name}`, () => { document.querySelector('.hub-body') && document.querySelector('.hub-body').scrollIntoView({ behavior: 'smooth' }); }, 'primary')
        : Button('Ready up: next day', () => advance({ ...routine, days: 1 }), 'primary', { disabled: busy });
    const date = careerDate(s);
    return h('section.hub-sec.lobby.lobby-v', { 'aria-label': 'Lobby', style: { '--lb-acc': acc } },
      h('div.lobby-stage', { svg }),
      h('div.lobby-banner', h('span.lobby-season', se ? seasonLabel(se) : `${s.year}`), h('b.lobby-sname', se ? se.name : (extras.seasons ? 'Season not in the map database' : 'Loading season…')),
        h('span.lobby-date', `In-game date ${date}${se ? ` · real season ran ${se.start}${se.end ? ' to ' + se.end : ''}` : ''}`)),
      h('div.lobby-cap', Portrait({ handle: p.nickname, portrait: p.portrait || null, size: 'md' }),
        h('div.lobby-who', h('b', p.displayName || p.nickname), h('span.how', `Level ${levelFor(p.xp || 0)} · ${dayLabel(s)} (${s.year}) · ${mates.length ? 'Squad: ' + mates.map((m) => m.handle).join(', ') : 'Solo, squad slots open'}`),
          h('span.how', next ? `Next: ${next.name} · ${dayLabel(s, next.day)}${next.registered ? ' · registered' : ''}` : 'No events left this season.')),
        h('div.lobby-actions', ready, LinkButton('Locker', `#/career/${id}/locker`, 'ghost'), LinkButton('Shop', `#/career/${id}/store`, 'ghost'), LinkButton('Pass', `#/career/${id}/pass`, 'ghost'))));
  }

  // ---------- Season Pass (Build V2): DropZone's own progression track ----------
  function pass(s, p) {
    const v = passView(s); const vb = storeOf(s).wallet.vbucks || 0;
    const call = (body, msg) => act(async () => { const r = await api.careerStore(id, { ...body, version: view.version }); toast(r && r.repeat ? 'Already done.' : msg); return r; });
    const cell = (t, tr) => { const rw = PASS_TRACK[t - 1][tr]; const cid = `${tr}:${t}`; const got = v.claimed.includes(cid);
      const ready = t <= v.tier && (tr === 'free' || v.premium);
      const label = rw.kind === 'look' ? `Locker: ${({ 'pass-o-volt': 'Volt Runner outfit', 'pass-o-apex': 'Apex Shell outfit', 'pass-h-antenna': 'Signal Antenna', 'pass-b-jet': 'Mini Jets', 'pass-p-spin': 'Spin Ready pose' })[rw.itemId] || 'item'}` : rw.label;
      return h('div.bp-cell', { class: [tr, got ? 'got' : '', ready && !got ? 'ready' : ''].filter(Boolean).join(' ') }, h('span.bp-rw', label),
        got ? h('span.how', 'Claimed') : ready ? Button('Claim', () => call({ action: 'passClaim', tier: t, track: tr, key: `pass-s${s.season}-${tr}-${t}` }, 'Claimed.'), 'secondary', { disabled: busy })
          : h('span.how', tr === 'premium' && !v.premium ? 'Premium' : `Tier ${t}`)); };
    return h('div.stack',
      Card({ title: `Season ${s.season} Pass`, kicker: `Tier ${v.tier} of ${PASS_TIERS} · ${v.xp} pass XP${v.tier < PASS_TIERS ? ` · ${v.toNext} XP to the next tier` : ' · maxed'}` },
        h('div.bp-bar', { role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(PASS_TIERS), 'aria-valuenow': String(v.tier) }, h('span', { style: { width: `${(v.tier / PASS_TIERS) * 100}%` } })),
        h('p.how', `Pass XP is the career XP you earn this season (events, training, first steps). ${PASS_XP_PER_TIER} XP per tier. A new pass starts each season.`),
        v.premium ? Badge('neutral', 'Premium on') : h('div.btn-row', Button(`Premium for ${PASS_PREMIUM_COST} V-Bucks`, () => call({ action: 'passPremium', key: `pass-s${s.season}-premium` }, 'Premium on.'), 'primary', { disabled: busy || vb < PASS_PREMIUM_COST }),
          h('span.how', `You have ${vb} V-Bucks (simulated).`))),
      h('ol.bp-track', PASS_TRACK.map((x) => h('li.bp-tier', { class: x.tier <= v.tier ? 'reached' : null }, h('b.bp-n', String(x.tier)), cell(x.tier, 'free'), cell(x.tier, 'premium')))));
  }

  // ---------- Locker (Build V): DropZone's own Runner avatar ----------
  function locker(s, p) {
    const seasons = extras.seasons || [];
    const look = currentLook(s); const date = careerDate(s);
    const se = extras.seasons ? seasonForState(seasons, s) : null; const acc = lobbyTheme(se, s.year).palette[2];
    const items = lockerCatalog(seasons).filter((x) => x.slot === lockerSlot);
    const save = (patch) => act(async () => { const r = await api.updateCareerProfile(id, { look: patch, version: view.version }); toast('Look saved.'); return r; });
    const tile = (it) => { const u = unlockState(s, it, date); const on = look[it.slot] === it.id;
      if (u.future) return null; // season drops from seasons after the career date stay hidden
      const prev = { ...look, [it.slot]: it.id };
      return h('li.lk-tile', { class: [on ? 'on' : '', u.ok ? '' : 'locked'].filter(Boolean).join(' ') },
        h('button.lk-btn', { type: 'button', 'aria-pressed': on ? 'true' : 'false', disabled: !u.ok || busy || on, title: u.ok ? it.name : u.reason, on: { click: () => save({ [it.slot]: it.id }) } },
          h('span.lk-art', { svg: runnerPreview(prev, seasons, { accent: acc, label: it.name }) }),
          h('b.lk-name', it.name), h('span.how', on ? 'Equipped' : u.ok ? (it.unlock && it.unlock.type === 'season' ? it.unlock.label : 'Unlocked') : u.reason))); };
    const drops = seasons.filter((x) => x.start <= date).length;
    return h('div.stack',
      Card({ title: 'Locker', kicker: 'Your Runner is DropZone\'s own original avatar. Season Drop Suits only appear once your career date reaches that real season.' },
        h('div.lk-top', h('div.lk-stage', { svg: `<svg viewBox="-60 -140 120 150" role="img" aria-label="Your Runner">${runnerSvg(look, seasons, { accent: acc })}</svg>` }),
          h('div.stack',
            h('div.field', h('span.field-l', 'Skin tone'), h('div.chip-row', { role: 'group', 'aria-label': 'Skin tone' }, SKIN_TONES.map((c, i) =>
              h('button.swatch', { type: 'button', style: { background: c }, 'aria-label': `Tone ${i + 1}`, 'aria-pressed': look.tone === i ? 'true' : 'false', disabled: busy, on: { click: () => save({ tone: i }) } })))),
            h('div.field', h('span.field-l', 'Outfit colour'), h('div.chip-row', { role: 'group', 'aria-label': 'Outfit colour' },
              [null, '#168BFF', '#E63946', '#00B894', '#F7C948', '#6C5CE7', '#FF7AB6', '#2A2F3A'].map((c) => h('button.swatch', { type: 'button', style: { background: c || 'linear-gradient(135deg,#fff 0 45%,#999 55%)' }, 'aria-label': c ? `Colour ${c}` : 'Outfit default colour', 'aria-pressed': (look.tint || null) === c ? 'true' : 'false', disabled: busy, on: { click: () => save({ tint: c }) } })))),
            h('p.how', `In-game date ${date}${se ? ` · ${seasonLabel(se)}: ${se.name}` : ''} · ${drops} season drop${drops === 1 ? '' : 's'} out so far`))),
        h('div.chip-row', { role: 'tablist', 'aria-label': 'Locker slots' }, LOOK_SLOTS.map((sl) => h('button.chip-btn', { type: 'button', role: 'tab', 'aria-selected': lockerSlot === sl.id ? 'true' : 'false', on: { click: () => { lockerSlot = sl.id; draw(); } } }, sl.label))),
        extras.seasons == null && lockerSlot === 'outfit' ? h('p.how', 'Loading season drops…') : null,
        h('ul.lk-grid', items.map(tile).filter(Boolean))));
  }

  function seasonTotals(s, p) {
    const rs = (s.results || []).filter((r) => s.season == null || r.season == null || r.season === s.season);
    const best = rs.reduce((b, r) => (r.rank && (b == null || r.rank < b.rank) ? r : b), null);
    const elims = rs.reduce((a, r) => a + (Number(r.personalElims) || 0), 0);
    const t = (l, v) => h('div.hub-total', h('span.hub-total-l', l), h('b', String(v)));
    return h('section.hub-sec.hub-totals', { 'aria-label': 'Season so far' },
      t('Events played', rs.length), t('Best finish', best ? `${ordinal(best.rank)} of ${best.teams}` : '—'), t('Personal elims', elims), t('Followers', fmtNum(p.followers || 0)));
  }

  function sidebar(s, p) {
    const notes = ((s.life && s.life.notifications) || []).slice(-4).reverse();
    const mates = (s.squad && s.squad.members) || [];
    const rs = (s.results || []).filter((r) => s.season == null || r.season == null || r.season === s.season).slice(-5).reverse();
    const up = upcomingEvents(s, 3);
    const so = socialSummary(s);
    const sec = (title, action, ...kids) => h('section.hub-side-sec', h('div.hub-sec-head', h('h2.hub-h', title), action || null), ...kids);
    return h('aside.hub-side', { 'aria-label': 'Career sidebar' },
      sec('Social', Button('Open feed', () => { socialUi.open = 'feed'; draw(); }, 'ghost'),
        so.posts.length ? h('ul.plain.notes', so.posts.map((x) => h('li', h('span.how', `${dayLabel(s, x.day)} `), x.text))) : h('p.nodata', 'No posts yet. Play an event to post your placement.'),
        notes.length ? h('ul.plain.notes', notes.map((n) => h('li', h('span.how', `${dayLabel(s, n.day)} `), n.text))) : null,
        h('p.how', 'In-game feed only. Bot accounts are fictional and marked Simulated.')),
      sec('Messages', Button(so.unread ? `Open (${so.unread})` : 'Open', () => { socialUi.open = 'messages'; draw(); }, 'ghost'),
        so.unread || so.invites ? h('p', [so.unread ? `${so.unread} unread` : null, so.invites ? `${so.invites} invitation${so.invites > 1 ? 's' : ''}` : null].filter(Boolean).join(' · '))
          : h('p.nodata', 'No new messages.')),
      sec('Roster', LinkButton('Club', `#/career/${id}/club`, 'ghost'),
        h('ul.plain.notes', h('li', h('b', p.nickname), h('span.how', ' · you')),
          mates.map((m) => h('li', h('b', m.handle), h('span.how', [m.region, m.ovr != null ? ` · OVR ${m.ovr}` : null].filter(Boolean).join(''))))),
        mates.length ? null : h('p.how', 'No teammates yet.'),
        clubOf(s) ? h('p.how', `Club staff: ${clubOf(s).staff.length} of 15 roles (fictional)`) : null),
      sec('Season results', LinkButton('History', `#/career/${id}/career`, 'ghost'),
        rs.length ? h('ul.plain.notes', rs.map((r) => h('li', h('b', `${ordinal(r.rank)} of ${r.teams}`), ' ', r.name, h('span.how', ` · ${r.points} pts`)))) : h('p.nodata', 'No results yet this season.')),
      sec('Events', LinkButton('Calendar', `#/career/${id}/calendar`, 'ghost'),
        up.length ? h('ul.plain.notes', up.map((e) => h('li', h('b', e.name), h('span.how', ` · ${dayLabel(s, e.day)}${e.registered ? ' · registered' : ''}`)))) : h('p.nodata', 'No events left this season.')));
  }

  function header(s, p) {
    const ovr = ovrOf(p.attributes);
    const online = !(typeof navigator !== 'undefined' && navigator.onLine === false);
    const recent = ((s.life && s.life.notifications) || []).filter((n) => n.day >= s.day - 1);
    const social = (name) => { const c = recent.filter((n) => (SOCIAL_KIND[name] || []).includes(n.kind)).length;
      return h('span.hub-social', { title: `${name}: ${c} new` }, name, c ? h('span.hub-dot', String(c)) : null); };
    const c = confidenceOf(s);
    const stat = (l, v, note, cls) => h('div.hub-stat', { class: cls || null }, h('dt', l), h('dd.hub-stat-v', String(v)), h('dd.hub-stat-note', note));
    return h('header.dzh-panel.hub-head',
      h('div.hub-idrow',
        Portrait({ handle: p.nickname, portrait: p.portrait || null, size: 'lg' }),
        h('div.hub-id',
          h('h1', p.displayName || p.nickname, ' ', h('span.hub-online', { class: online ? 'on' : 'off' }, online ? 'Online' : 'Offline'), ' ', Badge('simulated')),
          h('p.page-sub', [p.age ? `Age ${p.age}` : null, p.country || p.nationality, p.region, divLabel(p.division), `${dayLabel(s)} (${s.year})`].filter(Boolean).join(' · '))),
        h('div.page-actions', LinkButton('All careers', '#/career', 'ghost'))),
      h('dl.hub-stats', { 'aria-label': 'Career stats' },
        stat('Balance', fmtMoney(p.balance), 'Events, streams, job'),
        stat('V-Bucks', '—', 'Not unlocked yet', 'empty'),
        stat('Form', signed(Math.round((p.form || 0) * 10) / 10), 'Range -10 to +10'),
        stat('Confidence', c.value, c.sample ? `Last ${c.sample} result${c.sample > 1 ? 's' : ''}, morale, form` : 'Morale and form, no results yet'),
        stat('Reputation', p.reputation || 0, divLabel(p.division))),
      h('div.hub-chips', chip('OVR', ovr), chip('Energy', Math.round(p.energy)), chip('Morale', Math.round(p.morale ?? 60)), chip('Followers', fmtNum(p.followers || 0)),
        p.role ? chip('Role', p.role) : null, p.device ? chip('Input', p.device) : null,
        chip('Ping', `${p.ping != null ? p.ping : pingFor(p.region, p.country)} ms`),
        bindsSummary(p.device, p.deviceConfig) ? chip('Binds', bindsSummary(p.device, p.deviceConfig)) : null),
      h('div.hub-socials', { 'aria-label': 'Socials (new notifications)' }, SOCIALS.map(social)));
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
      calendarTable(s), hostCard(s), realHistory(s));
  }
  function evBadge(e) {
    if (e.type !== 'custom') return '';
    if (e.image && e.image.dataUrl) return h('img.ev-badge-img', { src: e.image.dataUrl, alt: '', width: '28', height: '28' });
    const b = e.badge || {}; return h('span.ev-badge', { style: { background: b.color || BADGE_COLORS[0] }, 'aria-hidden': 'true' }, b.initials || '?');
  }
  const chips = (label, values, cur, fmt, set) => h('div.field', h('span.field-l', label), h('div.chip-row', { role: 'group', 'aria-label': label },
    values.map((v) => h('button.chip-btn', { type: 'button', 'aria-pressed': v === cur ? 'true' : 'false', on: { click: () => { set(v); draw(); } } }, fmt(v)))));
  function hostCard(s) {
    const seasonEnd = s.season * SEASON.days - 1; const minDay = s.day + MY_TOURNEY.minLead;
    if (!tdraft) tdraft = { name: '', day: Math.min(seasonEnd, minDay), teams: 30, games: 4, color: BADGE_COLORS[0], image: null };
    const mine = myTournaments(s).filter((e) => e.season === undefined || e.season === s.season);
    const canHost = minDay <= seasonEnd;
    const create = () => act(() => api.careerTournament(id, { action: 'create', ...tdraft, version: view.version }).then((r) => { tdraft = null; toast('Your tournament is on the calendar.'); return r; }));
    return Card({ title: 'Your Tournament', kicker: 'Host a small event. No prize money, no CR, just practice and bragging rights.' },
      canHost ? h('div.stack',
        TextField({ label: 'Tournament name', value: tdraft.name, maxLength: MY_TOURNEY.nameMax, placeholder: 'e.g. Friday Night Cup', onInput: (v) => { tdraft.name = v; } }),
        Stepper({ label: 'Day', value: tdraft.day, min: minDay, max: seasonEnd, onChange: (v) => { tdraft.day = v; draw(); }, hint: dayLabel(s, tdraft.day) }),
        chips('Lobby size', MY_TOURNEY.teams, tdraft.teams, (v) => `${v} teams`, (v) => { tdraft.teams = v; }),
        chips('Games', MY_TOURNEY.games, tdraft.games, String, (v) => { tdraft.games = v; }),
        h('div.field', h('span.field-l', 'Badge colour'), h('div.chip-row', { role: 'group', 'aria-label': 'Badge colour' }, BADGE_COLORS.map((c) =>
          h('button.swatch', { type: 'button', style: { background: c }, 'aria-label': `Colour ${c}`, 'aria-pressed': c === tdraft.color ? 'true' : 'false', on: { click: () => { tdraft.color = c; draw(); } } })))),
        h('div.field', h('span.field-l', 'Logo (optional)'), h('div.btn-row',
          evBadge({ type: 'custom', image: tdraft.image, badge: { color: tdraft.color, initials: (tdraft.name || '?').trim().slice(0, 2).toUpperCase() || '?' } }),
          pickerButton(async (f) => { const r = await readImageFile(f); if (r.error) toast(r.error); else { tdraft.image = r.image; draw(); } }),
          tdraft.image ? Button('Remove logo', () => { tdraft.image = null; draw(); }, 'ghost') : null)),
        h('div.btn-row', Button('Create tournament', create, 'primary', { disabled: busy })))
        : h('p.nodata', 'The season ends too soon to host. Try again next season.'),
      mine.length ? h('ul.ev-list', mine.map((e) => h('li.ev', h('div.btn-row', evBadge(e), h('div', h('b', e.name), h('p.how', `${dayLabel(s, e.day)} · ${e.teams} teams · ${e.games} games`))),
        e.status === 'done' ? Badge('neutral', 'Played') : e.day > s.day ? ConfirmButton('Cancel', () => act(() => api.careerTournament(id, { action: 'cancel', eventId: e.id, version: view.version }))) : Badge('neutral', 'Today')))) : null);
  }
  function realHistory(s) {
    const list = extras.history == null ? null : historyEventsFor(extras.history, s.year);
    return Card({ title: `Real tournaments in ${s.year}`, kicker: 'From Tournament History. For reference only: your career does not replay them.' },
      list == null ? h('p.nodata', 'Loading Tournament History…')
        : list.length ? h('ul.ev-list', list.map((t) => h('li.ev', h('div.btn-row', TournamentLogo({ tournament: t, image: tournamentImageFor(t.id), size: 'sm' }),
            h('div', h('b', t.name), h('p.how', [t.startDate ? (t.endDate && t.endDate !== t.startDate ? `${t.startDate} to ${t.endDate}` : t.startDate) : 'Dates not verified', t.mode].filter(Boolean).join(' · ')))),
            LinkButton('Details', `#/history/${encodeURIComponent(t.id)}`, 'ghost'))))
        : EmptyState({ title: 'No verified tournaments for this year yet', body: 'Tournament History only lists researched, sourced events. Nothing is made up.', action: LinkButton('Open Tournament History', '#/history', 'ghost') }));
  }
  function calendarTable(s) {
    const events = s.calendar.filter((e) => e.season === undefined || e.season === s.season);
    return Card({ title: `Season ${s.season} calendar`, kicker: `${dayLabel(s)} today` },
      Table({ compact: true, caption: 'Season events', columns: [
        { key: 'logo', label: '', render: (e) => evBadge(e) },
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
  function club(s, p) {
    return h('div.stack', ClubPanel({ s, p, view, api, id, busy, act, extras, ui: clubUi, redraw: draw }), h('div.hub-grid', squadCard(s, p), spotCard(s, p)));
  }
  function squadCard(s) {
    const q = s.squad || { members: [], invites: [] }; const members = q.members || []; const invites = (q.invites || []).filter((i) => i.expires >= s.day);
    const sq = (body) => act(() => api.careerSquad(id, { ...body, version: view.version }));
    const ask = () => act(async () => { const r = await api.careerSquad(id, { action: 'invites', pros: extras.pros, version: view.version });
      toast(r.empty ? 'No pro data loaded yet.' : r.added ? `${r.added} new squad request${r.added > 1 ? 's' : ''}.` : 'No new requests this week. Keep playing and growing.'); return r; });
    const noData = extras.prosStatus === 'missing';
    return Card({ title: 'Squad', kicker: `Up to ${SQUAD_MAX} teammates for duos and trios` },
      members.length ? h('ul.ev-list', members.map((m) => h('li.ev.squad-mate', h('div', h('b', m.handle), h('p.how', [m.region, m.ovr != null ? `OVR ${m.ovr}` : null, `since ${dayLabel(s, m.since)}`].filter(Boolean).join(' · '))),
        ConfirmButton('Leave', () => sq({ action: 'leave', proId: m.proId })))))
        : h('p.nodata', 'No teammates yet. Team events fill the empty slots with unnamed teammates.'),
      h('p.kicker', 'Requests'),
      invites.length ? h('ul.ev-list', invites.map((i) => h('li.ev', h('div', h('b', i.handle), h('p.how', [i.region, i.ovr != null ? `OVR ${i.ovr}` : null, i.format, `open until ${dayLabel(s, i.expires)}`].filter(Boolean).join(' · '))),
        h('div.btn-row', Button('Accept', () => sq({ action: 'accept', inviteId: i.id }), 'secondary', { disabled: busy }), Button('Decline', () => sq({ action: 'decline', inviteId: i.id }), 'ghost', { disabled: busy })))))
        : noData ? EmptyState({ title: 'No pro data yet', body: 'Squad requests only come from real pros in the researched dataset, which is not loaded yet. No made-up players.' })
          : h('p.nodata', extras.prosStatus === 'loading' ? 'Loading pros…' : 'No requests right now.'),
      noData || extras.prosStatus === 'loading' ? null : h('div.btn-row', Button('Check for requests', ask, 'ghost', { disabled: busy })));
  }
  function spotCard(s, p) {
    const m = mapFor(s.year); const sp = (s.spots && s.spots.mapId === m.id) ? s.spots : { owned: null, log: [], lastContestDay: null };
    const owned = m.spots.find((x) => x.id === sp.owned) || null;
    const sel = m.spots.find((x) => x.id === spotSel) || null;
    const nextDay = sp.lastContestDay != null ? sp.lastContestDay + CONTEST_COOLDOWN : null;
    const heatTxt = ['Empty', 'Quiet', 'Contested', 'Hot drop'];
    return Card({ title: 'Your Spot', kicker: `${m.name} · ${owned ? 'You own ' + owned.name : 'No spot claimed'}` },
      h('div.spot-map', { role: 'group', 'aria-label': `${m.name} landing spots (schematic)` }, m.spots.map((x) => { const heat = heatOf(s, x.id);
        return h('button.spot-dot', { type: 'button', class: [x.id === sp.owned ? 'owned' : '', `heat-${heat}`, x.id === spotSel ? 'sel' : ''].filter(Boolean).join(' '),
          style: { left: `${x.x}%`, top: `${x.y}%` }, 'aria-pressed': x.id === spotSel ? 'true' : 'false', 'aria-label': `${x.name}: ${heatTxt[heat]}${x.id === sp.owned ? ', your spot' : ''}`,
          on: { click: () => { spotSel = x.id; draw(); } } }, h('span.spot-name', x.name)); })),
      h('p.how', 'Schematic board, not a real map image. Named spots are real locations of that chapter.'),
      sel ? h('div.stack', h('p', h('b', sel.name), ` · ${heatTxt[heatOf(s, sel.id)]}`),
        sel.id === sp.owned ? h('div.btn-row', Badge('neutral', 'Your spot'), ConfirmButton('Release spot', () => act(() => api.careerSpots(id, { action: 'release', version: view.version }))))
          : nextDay != null && s.day < nextDay ? h('p.how', `You can contest again ${dayLabel(s, nextDay)}.`)
            : h('div.btn-row', Button(owned ? 'Contest this spot (drops yours if you win)' : 'Claim this spot', () => act(async () => { const r = await api.careerSpots(id, { action: 'contest', spotId: sel.id, version: view.version }); toast(r.won ? `${sel.name} is yours.` : `Lost the fight for ${sel.name}. Try again in ${CONTEST_COOLDOWN} days.`); return r; }), 'secondary', { disabled: busy })))
        : h('p.nodata', 'Tap a spot on the board to see it.'),
      (sp.log || []).length ? h('ul.plain.notes', sp.log.slice(0, 6).map((l) => h('li', h('span.how', `${dayLabel(s, l.day)} `), `${l.won ? 'Won' : 'Lost'} ${l.name} (${l.chance}% chance)`))) : null);
  }
  function social(s, p) {
    return SocialPanel({ s, p, view, api, id, busy, act, extras, ui: socialUi, redraw: draw });
  }
  function pro(s, p) {
    return GrindPanel({ s, p, view, api, id, busy, act, extras, ui: grindUi, redraw: draw });
  }
  function store(s, p) {
    return StorePanel({ s, p, view, api, id, busy, act, extras, ui: storeUi, redraw: draw });
  }

  // ---------- Career (stats + history) ----------
  function career(s, p) { return h('div.stack', stats(s, p), settingsCard(s, p), history(s)); }
  function settingsCard(s, p) {
    const save = (body) => act(() => api.updateCareerProfile(id, { ...body, version: view.version }));
    const g = p.growthDifficulty || 'normal', t = p.tournamentDifficulty || 'normal', ping = !!p.pingAgeBonus;
    return Card({ title: 'Difficulty & settings', kicker: 'Change any time. Past results stay as they are.' },
      chips('Growth', Object.keys(GROWTH_DIFFICULTIES), g, (k) => GROWTH_DIFFICULTIES[k].label, (k) => { if (k !== g) save({ growthDifficulty: k }); }),
      h('p.how', GROWTH_DIFFICULTIES[g].blurb),
      chips('Tournaments', Object.keys(TOURNAMENT_DIFFICULTIES), t, (k) => TOURNAMENT_DIFFICULTIES[k].label, (k) => { if (k !== t) save({ tournamentDifficulty: k }); }),
      h('p.how', TOURNAMENT_DIFFICULTIES[t].blurb),
      h('div.field', h('span.field-l', 'Ping and age realism'), h('button.chip-btn', { type: 'button', 'aria-pressed': ping ? 'true' : 'false', on: { click: () => save({ pingAgeBonus: !ping }) } }, ping ? 'On' : 'Off')),
      p.custom ? h('p.how', 'Custom stats career: not eligible for leaderboards.') : null);
  }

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
