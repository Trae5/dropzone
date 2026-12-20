// Draft Mode (P2): the full draft loop plus the original quick roster builder.
// Setup → draft board (filters, player card, pick timer + auto-pick, AI drafters) → roster view → simulated event
// → results (placements, points, per-player contribution) → saved once per draft id → history and replay by seed.
// Shared layer only: loadWorld (data), appRepo (the one save repository), simulate (the one sim facade),
// engine/draft.js (pure draft rules). Real pros only; with no real data the honest empty state is shown.
import { h, region, clear, append } from '../components/dom.js';
import { Portrait } from '../components/portrait.js';
import { Card, Badge, PageHead, TextField, ChoiceField, Button, toast, ConfirmButton, EmptyState, LinkButton, fmtPct, Fact, fmtNum, fmtMoney } from '../components/ui.js';
import { Stepper } from '../components/controls.js';
import { DataState, regionOptions } from './common.js';
import { loadWorld } from '../data/world.js';
import { appRepo } from '../data/saves.js';
import { simulate, strength, winRate } from '../sim/facade.js';
import {
  TEAM_SIZES, DRAFT_TYPES, TIMER_OPTIONS, AI_STRATEGIES, ovrOf, roleOf, orgOf, memberFrom, eraTeamSizes, eraOptions,
  scoringChoices, draftPool, maxAiFor, validateConfig, cleanSeed, newSeed, draftId, createDraft, currentTurn, isUserTurn,
  userTeam, available, indexPlayers, makePick, autoPickFor, runAiTurns, secondsLeft, finishDraft, replayDraft,
  saveDraft, loadDraft, listDrafts, deleteDraft, summary,
} from '../engine/draft.js';
import { Page } from '../components/layout.js';

export const memberOf = (p) => ({ id: p.id, handle: p.handle, ovr: p.sim.ovr, org: p.team ? p.team.value : null, role: p.skills.role ? p.skills.role.value : null, isDevFixture: p.isDevFixture });

const BOARD_LIMIT = 60; // rows shown at once: light on weak cloud browsers
const segGroup = (label, opts, get, set) => {
  const btns = opts.map(([id, l]) => h('button.seg', { type: 'button', role: 'radio', 'aria-checked': 'false', on: { click: () => { set(id); sync(); } } }, l));
  const sync = () => btns.forEach((b, i) => b.setAttribute('aria-checked', String(opts[i][0] === get())));
  sync();
  const el = h('div.segs', { role: 'radiogroup', 'aria-label': label }, btns);
  el.sync = sync;
  return el;
};

export async function DraftPage({ api }) {
  const world = await loadWorld(api);
  const root = Page({ layout: 'tool', section: 'play', active: '#/draft' });
  let tab = 'draft';
  const panels = { draft: h('div.dz-panel'), history: h('div.dz-panel'), quick: h('div.dz-panel') };
  const showTab = () => Object.entries(panels).forEach(([k, el]) => { if (k === tab) el.removeAttribute('hidden'); else el.setAttribute('hidden', ''); });
  let syncTabs = () => {};
  const tabs = segGroup('Draft mode', [['draft', 'Full draft'], ['history', 'History'], ['quick', 'Quick roster']], () => tab, (v) => { tab = v; showTab(); if (v === 'history') history.update(); });

  const full = FullDraft({ api, world, onSaved: () => history.update() });
  panels.draft.appendChild(full.el);
  syncTabs = () => tabs.sync();
  const history = region(() => HistoryList({ world, open: (rec) => { tab = 'draft'; showTab(); syncTabs(); full.open(rec); }, refresh: () => history.update() }));
  panels.history.appendChild(history.el);
  panels.quick.appendChild(await QuickRoster({ api, world }));
  history.update(); showTab();
  append(root, [PageHead('Draft Mode', 'Draft real pros against AI drafters, simulate the event, keep the result.'), tabs, panels.draft, panels.history, panels.quick]);
  return root;
}

// ---------------- Full draft ----------------
function FullDraft({ api, world, onSaved }) {
  const el = h('div.draft-flow');
  const players = world.players;
  const byId = indexPlayers(players);
  const erasRaw = world.eras;
  if (!players.length) { el.appendChild(Card({}, DataState(world.status === 'error' ? 'error' : 'missing', world.message))); return { el, open: () => {} }; }

  let state = null; let busy = false; let timerId = null;
  const save = async (s) => { await saveDraft(await appRepo(), s); onSaved && onSaved(); };
  const stopTimer = () => { if (timerId) { clearInterval(timerId); timerId = null; } };

  // ---- setup ----
  const cfg = { eraYear: null, region: 'ALL', size: 3, type: 'snake', aiCount: 3, timer: 0, scoring: 'gc', field: 'drafters', seed: '' };
  function Setup() {
    stopTimer();
    const box = h('div');
    const draw = () => {
      clear(box);
      const pool = draftPool(players, cfg, erasRaw);
      const sizes = cfg.eraYear ? eraTeamSizes(cfg.eraYear, erasRaw) : { sizes: TEAM_SIZES, source: 'all' };
      if (!sizes.sizes.some((t) => t.size === cfg.size)) cfg.size = sizes.sizes[0].size;
      const maxAi = Math.max(1, maxAiFor(pool.length, cfg.size));
      if (cfg.aiCount > maxAi) cfg.aiCount = maxAi;
      const sc = scoringChoices(cfg, erasRaw); if (!sc.some((x) => x.value === cfg.scoring)) cfg.scoring = sc[0].value;
      const errs = validateConfig({ ...cfg, seed: cfg.seed || 'auto' }, pool.length);
      const eraOpts = erasRaw ? eraOptions(erasRaw) : [];
      append(box, [
        eraOpts.length ? ChoiceField({ label: 'Era', options: [{ value: null, label: 'Any era' }, ...eraOpts.map((o) => ({ value: o.value, label: o.label }))], value: cfg.eraYear, onChange: (v) => { cfg.eraYear = v; draw(); } })
          : h('p.muted.small', 'Era select appears once the sourced eras file is added.'),
        ChoiceField({ label: 'Region', options: regionOptions(), value: cfg.region, onChange: (v) => { cfg.region = v; draw(); } }),
        ChoiceField({ label: 'Team size', options: sizes.sizes.map((t) => ({ value: t.size, label: t.label })), value: cfg.size, onChange: (v) => { cfg.size = v; draw(); } }),
        ChoiceField({ label: 'Draft type', options: DRAFT_TYPES.map((t) => ({ value: t.value, label: t.label })), value: cfg.type, onChange: (v) => { cfg.type = v; draw(); } }),
        h('p.hint', DRAFT_TYPES.find((t) => t.value === cfg.type).hint),
        Stepper({ label: 'AI drafters', value: cfg.aiCount, min: 1, max: maxAi, onChange: (v) => { cfg.aiCount = v; } , hint: `Up to ${maxAi} with this pool (${pool.length} players).` }),
        ChoiceField({ label: 'Pick timer', options: TIMER_OPTIONS.map((t) => ({ value: t, label: t ? `${t}s` : 'Off' })), value: cfg.timer, onChange: (v) => { cfg.timer = v; } }),
        ChoiceField({ label: 'Scoring', options: sc, value: cfg.scoring, onChange: (v) => { cfg.scoring = v; } }),
        ChoiceField({ label: 'Event field', options: [{ value: 'drafters', label: 'Drafters only' }, { value: 'full', label: 'Full lobby (25 teams)' }], value: cfg.field, onChange: (v) => { cfg.field = v; } }),
        TextField({ label: 'Seed (optional, for replays)', placeholder: 'random', maxLength: 32, onInput: (v) => { cfg.seed = cleanSeed(v); } }),
        errs.length ? h('p.field-err', errs[0]) : null,
        h('div.form-actions', Button('Start draft', start, 'primary', { class: 'btn-primary dz-start', disabled: errs.length ? true : null })),
      ]);
    };
    draw();
    return Card({ title: 'New draft', kicker: world.status === 'dev' ? 'Dev fixture data' : null }, box);
  }
  async function start() {
    if (busy) return; busy = true;
    try {
      const seed = cfg.seed || newSeed(Date.now());
      const now = Date.now();
      let s = createDraft({ id: draftId(seed, now), config: { ...cfg, seed }, players, erasRaw, now });
      s = runAiTurns(s, byId, { now });
      state = s; await save(state); render();
    } catch (e) { toast(e.message || 'Couldn’t start the draft'); } finally { busy = false; }
  }

  // ---- board ----
  const f = { q: '', region: 'ALL', role: 'ALL', min: 0, focus: null };
  async function pickNow(playerId, auto = false) {
    if (busy || !state || !isUserTurn(state)) return; busy = true;
    try {
      const now = Date.now();
      let s = makePick(state, playerId, { auto, now });
      s = runAiTurns(s, byId, { now });
      state = s; f.focus = null; await save(state); render();
    } catch (e) { toast(e.message); } finally { busy = false; }
  }
  async function runEvent() {
    if (busy || !state || state.status !== 'drafted') return; busy = true;
    try { state = finishDraft(state, byId, simulate, erasRaw, Date.now()); await save(state); render(); }
    catch (e) { toast(e.message); } finally { busy = false; }
  }
  function Board() {
    const turn = currentTurn(state); const mine = isUserTurn(state);
    const clock = h('span.dz-clock', { 'aria-live': 'polite' });
    const tickClock = () => {
      const left = secondsLeft(state, Date.now());
      clock.textContent = left == null ? '' : `${left}s`;
      if (left === 0 && !busy) { stopTimer(); const id = autoPickFor(state, byId); if (id) { toast('Time’s up: auto-picked the best available'); pickNow(id, true); } }
    };
    stopTimer();
    if (mine && state.config.timer) { tickClock(); timerId = setInterval(tickClock, 1000); if (timerId && timerId.unref) timerId.unref(); }
    const status = turn
      ? h('div.dz-turn', { class: mine ? 'dz-turn-you' : null }, h('strong', mine ? 'You’re on the clock' : `${turn.team.name} picking`), h('span.muted', ` · Pick ${turn.pickNo} of ${state.order.length} · Round ${turn.round}`), clock)
      : h('div.dz-turn', h('strong', 'Draft complete'), h('span.muted', ' · simulate the event to see results'));

    const pool = available(state, byId);
    const roles = [...new Set(pool.map(roleOf).filter(Boolean))].sort();
    const list = region(() => {
      const q = f.q.toLowerCase();
      const rows = pool.filter((p) => (f.region === 'ALL' || p.region === f.region) && (f.role === 'ALL' || roleOf(p) === f.role)
        && (!f.min || (ovrOf(p) ?? 0) >= f.min) && (!q || String(p.handle).toLowerCase().includes(q) || String(orgOf(p) || '').toLowerCase().includes(q)));
      if (!rows.length) return EmptyState({ title: 'No players match', body: 'Loosen a filter to see more of the pool.' });
      return h('div', h('div.pool.dz-pool', rows.slice(0, BOARD_LIMIT).map((p) => h('button.pool-row.dz-row', { type: 'button', 'aria-pressed': String(f.focus === p.id), on: { click: () => { f.focus = p.id; detail.update(); list.update(); } } },
        Portrait({ handle: p.handle, playerId: p.id, size: 'sm', dev: p.isDevFixture }), h('span.pool-name', p.handle, p.isDevFixture ? Badge('dev') : null),
        h('span.muted', [p.region, roleOf(p), orgOf(p)].filter(Boolean).join(' · ')), h('span.pool-ovr', ovrOf(p) ?? '–')))),
      rows.length > BOARD_LIMIT ? h('p.muted.small', `Showing ${BOARD_LIMIT} of ${rows.length}. Search or filter to narrow it.`) : null);
    });
    const detail = region(() => {
      const p = f.focus && byId.get(f.focus);
      if (!p) return h('p.muted.small', 'Tap a player to see their sourced skills and stats.');
      const st = (p.skills && p.skills.stats) || {};
      const statRows = [['Elims / game', st.elimsPerGame], ['Avg placement', st.avgPlacement], ['Wins', st.wins], ['Games', st.games], ['Top 10 rate', st.top10Rate, fmtPct]].filter((r) => r[1]);
      const sk = p.skills || {};
      return h('div.dz-detail',
        h('div.dz-detail-head', Portrait({ handle: p.handle, playerId: p.id, size: 'md', dev: p.isDevFixture }),
          h('div', h('strong.dz-detail-name', p.handle), h('div.muted', [p.region, orgOf(p)].filter(Boolean).join(' · ')), h('div', 'Sim OVR ', h('strong', ovrOf(p) ?? '–'), ' ', Badge('simulated')))),
        h('dl.dz-facts',
          h('div', h('dt', 'Role'), h('dd', Fact(sk.role))),
          h('div', h('dt', 'PR'), h('dd', Fact(p.pr, fmtNum))),
          h('div', h('dt', 'Earnings'), h('dd', Fact(p.earnings, fmtMoney))),
          statRows.map(([l, fct, fmt]) => h('div', h('dt', l), h('dd', Fact(fct, fmt || ((v) => String(v)))))),
          (sk.strengths || []).length ? h('div', h('dt', 'Strengths'), h('dd', sk.strengths.map((s) => Fact(s)))) : null),
        h('div.form-actions', mine ? Button(`Draft ${p.handle}`, () => pickNow(p.id), 'primary', { class: 'btn-primary dz-pick' }) : h('span.muted.small', 'Wait for your turn to pick.'),
          LinkButton('Full profile', `#/players/${encodeURIComponent(p.id)}`, 'text')));
    });
    list.update(); detail.update();
    const filters = h('div.filters.dz-filters',
      TextField({ label: 'Search', placeholder: 'Player or org', onInput: (v) => { f.q = v; list.update(); } }),
      ChoiceField({ label: 'Region', options: regionOptions(), value: f.region, onChange: (v) => { f.region = v; list.update(); } }),
      roles.length ? ChoiceField({ label: 'Role', options: [{ value: 'ALL', label: 'Any' }, ...roles.map((r) => ({ value: r, label: r }))], value: f.role, onChange: (v) => { f.role = v; list.update(); } }) : null,
      ChoiceField({ label: 'Min OVR', options: [0, 70, 80, 90].map((v) => ({ value: v, label: v ? `${v}+` : 'Any' })), value: f.min, onChange: (v) => { f.min = v; list.update(); } }));
    const actions = state.status === 'drafted'
      ? Button('Simulate event', runEvent, 'primary', { class: 'btn-primary dz-sim' })
      : mine ? Button('Auto-pick for me', () => { const id = autoPickFor(state, byId); if (id) pickNow(id, true); }, 'ghost', { class: 'btn-ghost dz-auto' }) : null;
    return h('div',
      Card({ title: 'Draft board', kicker: `Seed ${state.config.seed}`, action: actions }, status, state.status === 'drafting' ? [filters, list.el] : null),
      h('div.draft-grid', Rosters(), state.status === 'drafting' ? Card({ title: 'Player card' }, detail.el) : PickLog()));
  }
  function Rosters() {
    const you = userTeam(state);
    return Card({ title: 'Rosters' },
      h('div.slots.dz-you', Array.from({ length: state.config.size }, (_, i) => { const p = byId.get(you.picks[i]);
        return h('div.slot', { class: p ? 'slot-full' : null }, p ? [Portrait({ handle: p.handle, playerId: p.id, size: 'md', dev: p.isDevFixture }), h('span', p.handle), h('span.pool-ovr', ovrOf(p) ?? '–')] : h('span.muted', `Pick ${i + 1}`)); })),
      you.picks.length ? h('p.meter', h('span.k', 'Team strength '), h('strong', strength(you.picks.map((id) => memberFrom(byId.get(id))))), h('span.muted.small', ' (simulated)')) : null,
      h('ul.list.dz-ai', state.teams.filter((t) => t.kind === 'ai').map((t) => h('li', h('strong', t.name), h('span.muted.small', ` · ${AI_STRATEGIES[t.strategy].label}`),
        h('div.small', t.picks.length ? t.picks.map((id) => (byId.get(id) || { handle: id }).handle).join(', ') : h('span.muted', 'No picks yet'))))));
  }
  function PickLog() {
    return Card({ title: 'Pick log' }, h('ol.dz-log', state.picks.map((p) => h('li', `${state.teams[p.teamIdx].name}: `, h('strong', (byId.get(p.playerId) || { handle: p.playerId }).handle), p.auto ? h('span.muted.small', ' (auto)') : null))));
  }

  // ---- results ----
  function Results() {
    stopTimer();
    const r = state.result; const names = Object.fromEntries(state.teams.map((t) => [t.id, t.name]));
    const you = r.standings.find((s) => s.teamId === 'you');
    const replayOut = h('p.small.dz-replay-out');
    const table = h('table.table.dz-standings', h('thead', h('tr', h('th', '#'), h('th', 'Team'), h('th.num', 'Pts'), h('th.num', 'Elims'))),
      h('tbody', r.standings.map((s) => h('tr', { class: s.teamId === 'you' ? 'dz-me' : null }, h('td', s.rank), h('td', names[s.teamId] || s.name || 'Field team', s.kind === 'field' ? h('span.muted.small', ' (field)') : null), h('td.num', s.points), h('td.num', s.elims)))));
    const contrib = state.teams.map((t) => { const rows = r.contributions[t.id] || []; const st = r.standings.find((s) => s.teamId === t.id);
      return h('div.dz-contrib', { class: t.kind === 'user' ? 'dz-me' : null }, h('h3.small', `${t.name} · #${st ? st.rank : '–'} · ${st ? st.points : 0} pts`),
        h('ul.list', rows.map((c) => h('li.dz-crow', Portrait({ handle: c.handle, playerId: c.id, size: 'sm', dev: !!(byId.get(c.id) || {}).isDevFixture }), h('span.pool-name', c.handle), h('span.muted.small', `${c.elims} elims · ${c.placementPoints} placement`), h('strong.pool-ovr', c.points))))); });
    return h('div',
      Card({ title: 'Results', kicker: `Seed ${state.config.seed} · ${r.games} games · ${r.teamCount} teams`, action: Badge('simulated') },
        h('p.dz-headline', you ? ['You finished ', h('strong', `#${you.rank}`), ` of ${r.teamCount} with `, h('strong', `${you.points} pts`), ` (${you.elims} elims).`] : ''),
        h('p.muted.small', `Scoring: ${r.scoring.label}. Simulated by DropZone, not a real result.`), table,
        h('div.form-actions',
          Button('Replay by seed', () => { const x = replayDraft(state, players, simulate, erasRaw); replayOut.textContent = x.identical ? 'Replay matches: same picks, same standings.' : `Replay differs (picks ${x.samePicks ? 'same' : 'changed'}, standings ${x.sameResult ? 'same' : 'changed'}). The player data may have changed since.`; }, 'ghost', { class: 'btn-ghost dz-replay' }),
          Button('Save team as roster', async () => { const you2 = userTeam(state); const members = you2.picks.map((id) => memberFrom(byId.get(id))); await api.saveRoster({ id: `roster-${state.id.replace(/[^A-Za-z0-9_-]/g, '-')}`, name: members.map((m) => m.handle).join(' / '), size: members.length, members, strength: strength(members) }); toast('Saved as a roster for tournaments'); }, 'ghost'),
          Button('New draft', () => { state = null; render(); }, 'primary')),
        replayOut),
      Card({ title: 'Per-player contribution' }, h('div.dz-contribs', contrib)));
  }

  function render() {
    clear(el);
    if (!state) el.appendChild(Setup());
    else if (state.status === 'done' && state.result) el.appendChild(Results());
    else el.appendChild(Board());
  }
  render();
  return { el, open: (rec) => { state = rec; f.focus = null; render(); } };
}

// ---------------- History ----------------
async function HistoryList({ world, open, refresh }) {
  const repo = await appRepo();
  const recs = await listDrafts(repo);
  if (!recs.length) return Card({ title: 'Draft history' }, EmptyState({ title: 'No drafts yet', body: 'Finished and in-progress drafts are saved here, one entry per draft.' }));
  const byId = indexPlayers(world.players);
  return Card({ title: 'Draft history' }, h('ul.list.dz-history', recs.map((rec) => { const s = summary(rec);
    return h('li.dz-hrow', h('div', h('strong', `${s.format} · ${s.teams} drafters`), h('div.muted.small', `Seed ${s.seed} · ${s.updatedAt ? s.updatedAt.slice(0, 10) : ''}`),
      h('div.small', s.status === 'done' ? `Finished #${s.rank} of ${s.of} · ${s.points} pts` : 'In progress')),
    h('div.form-actions', Button(s.status === 'done' ? 'Open' : 'Resume', async () => { const fresh = await loadDraft(repo, rec.id); if (fresh) open(fresh); }, 'ghost', { class: 'btn-ghost dz-open' }),
      s.status === 'done' && byId.size ? Button('Replay', () => { const x = replayDraft(rec, world.players, simulate, world.eras); toast(x.identical ? 'Replay matches the saved result' : 'Replay differs: player data changed since'); }, 'text') : null,
      ConfirmButton('Delete', async () => { await deleteDraft(repo, rec.id); toast('Draft deleted'); refresh && refresh(); })));
  })));
}

// ---------------- Quick roster (original Draft Mode, kept) ----------------
async function QuickRoster({ api }) {
  const ds = await api.dataset();
  const st = { size: 3, picks: [], q: '', region: 'ALL', name: '' };
  const saved = region(async () => {
    const rs = await api.getRosters();
    if (!rs.length) return EmptyState({ title: 'No saved rosters', body: 'Saved rosters can enter simulated tournaments.' });
    return h('ul.list', rs.map((r) => h('li.roster-prev', h('span.roster-faces', r.members.map((m) => Portrait({ handle: m.handle, playerId: m.id, size: 'sm', dev: m.isDevFixture }))), h('strong', r.name), h('span.muted', `${r.members.map((m) => m.handle).join(', ')} · strength ${r.strength}`),
      ConfirmButton('Delete', async () => { await api.deleteRoster(r.id); toast('Roster deleted'); saved.update(); }))));
  });
  saved.update();
  if (!ds.players.length) return h('div', Card({}, DataState(ds.status, ds.message)), Card({ title: 'Saved rosters' }, saved.el));

  const slots = h('div.slots'); const meter = h('div.meter'); const odds = h('div.odds');
  const pool = region(async () => {
    const r = await api.getPlayers({ q: st.q, region: st.region, sort: 'ovr' });
    if (!r.players.length) return EmptyState({ title: 'No players match' });
    return h('div.pool', r.players.map((p) => {
      const picked = st.picks.some((x) => x.id === p.id);
      return h('button.pool-row', { type: 'button', 'aria-pressed': String(picked), disabled: !picked && st.picks.length >= st.size ? true : null,
        on: { click: () => { st.picks = picked ? st.picks.filter((x) => x.id !== p.id) : [...st.picks, p]; draw(); } } },
      Portrait({ handle: p.handle, playerId: p.id, size: 'sm', dev: p.isDevFixture }), h('span.pool-name', p.handle), h('span.muted', `${p.region}${p.team ? ' · ' + p.team.value : ''}`), h('span.pool-ovr', p.sim.ovr ?? '–'), h('span.pool-act', picked ? 'Remove' : 'Pick'));
    }));
  });
  const draw = () => {
    clear(slots); clear(meter); clear(odds);
    append(slots, [Array.from({ length: st.size }, (_, i) => { const p = st.picks[i];
      return h('div.slot', { class: p ? 'slot-full' : null }, p ? [Portrait({ handle: p.handle, playerId: p.id, size: 'md', dev: p.isDevFixture }), h('span', p.handle), h('span.pool-ovr', p.sim.ovr ?? '–')] : h('span.muted', `Pick ${i + 1}`)); })]);
    if (st.picks.length) append(meter, [h('span.k', 'Team strength'), h('strong', strength(st.picks.map(memberOf))), h('span.muted.small', ' (weighted OVR + synergy)')]);
    pool.update();
  };
  const estimate = Button('Estimate win chance', () => {
    if (st.picks.length !== st.size) { toast(`Pick ${st.size} players first`); return; }
    const r = winRate({ team: { name: 'You', members: st.picks.map(memberOf) }, runs: 200, games: 10 });
    clear(odds); append(odds, [Badge('simulated'), ` Win ${fmtPct(r.winRate)} · Top 5 ${fmtPct(r.top5Rate)} · avg place ${r.avgRank} in 200 seeded finals vs a generic field.`]);
  }, 'ghost');
  const save = Button('Save roster', async () => {
    if (st.picks.length !== st.size) { toast(`Pick ${st.size} players first`); return; }
    const name = st.name.trim() || st.picks.map((p) => p.handle).join(' / ');
    const members = st.picks.map(memberOf);
    await api.saveRoster({ name, size: st.size, members, strength: strength(members) });
    toast(`Saved ${name}`); st.picks = []; draw(); saved.update();
  });
  draw();
  return h('div',
    h('div.draft-grid',
      Card({ title: 'Quick roster' },
        ChoiceField({ label: 'Format', options: [{ value: 2, label: 'Duo' }, { value: 3, label: 'Trio' }], value: 3, onChange: (v) => { st.size = v; st.picks = st.picks.slice(0, v); draw(); } }),
        slots, meter,
        TextField({ label: 'Roster name (optional)', maxLength: 30, onInput: (v) => { st.name = v; } }),
        h('div.form-actions', save, estimate), odds),
      Card({ title: 'Player pool' },
        h('div.filters', TextField({ label: 'Search', placeholder: 'Player or team', onInput: (v) => { st.q = v; pool.update(); } }),
          ChoiceField({ label: 'Region', options: regionOptions(), value: 'ALL', onChange: (v) => { st.region = v; pool.update(); } })),
        pool.el)),
    Card({ title: 'Saved rosters', action: LinkButton('Use in a tournament', '#/tournaments', 'text') }, saved.el));
}
