// Squad Draft + Daily Draft. Open packs of real pros from one real event, add a weapon and a heal pack, pick a
// landing spot (only when the season's real map is on file), then simulate or play the series yourself.
// Daily Draft: the same event for everyone on a given date, one try per day on this device, and a local board
// that ranks your daily results plus any friends' codes pasted in. There is no server, so nothing is shared
// automatically: share codes carry the choices, and any copy of DropZone rebuilds the same result from them.
import { h, clear, append } from '../components/dom.js';
import { Portrait } from '../components/portrait.js';
import { Card, Badge, PageHead, Button, toast, EmptyState, fmtNum } from '../components/ui.js';
import { appRepo } from '../data/saves.js';
import { Page } from '../components/layout.js';
import {
  SQUAD_SIZES, WEAPONS, HEALS, DECISIONS, PLAY_GAMES, ROLES, buildPeriods, periodPool, powerIn, placeIn, roleOf, roleLabel,
  createSquadDraft, refreshPack, choose, reroll, nextStep, squadPower, simulateSeries, playSeries, resolveDecision,
  encodeShare, decodeShare, replayShare, localDate, dailyPeriod, dailySeed, shareText, spotHeat,
} from '../engine/squad_draft.js';

const item = (list, id) => list.find((x) => x.id === id) || null;
const dailyKey = (date) => `squad-daily-${date}`;
const seg = (label, opts, get, set) => {
  const btns = opts.map(([id, l]) => h('button.seg', { type: 'button', role: 'radio', 'aria-checked': 'false', on: { click: () => { set(id); sync(); } } }, l));
  const sync = () => btns.forEach((b, i) => b.setAttribute('aria-checked', String(opts[i][0] === get())));
  sync();
  return h('div.segs', { role: 'radiogroup', 'aria-label': label }, btns);
};
const newSeed = () => Math.random().toString(36).slice(2, 10);
async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast('Copied.'); } catch { toast('Copy did not work here. Select the text and copy it.'); }
}

export async function SquadDraftPage({ api }) {
  const root = Page({ layout: 'tool', section: 'play', active: '#/squad-draft' });
  let pros = [], periods = [];
  try {
    const [d, hist, maps] = await Promise.all([api.getPros(), api.getHistory().catch(() => null), api.getMaps().catch(() => null)]);
    pros = (d && d.players) || [];
    periods = buildPeriods(pros, hist, maps);
  } catch { periods = []; }
  const head = PageHead('Squad Draft', 'Open packs of real pros from one real event, add loot, then simulate or play the series.');
  if (!periods.length) {
    append(root, [head, Card({}, EmptyState({ title: 'No events to draft from yet', body: 'Squad Draft needs real event results in data/players.json. Nothing is made up, so this stays empty until that data loads.' }))]);
    return root;
  }
  const repo = await appRepo();
  let tab = 'daily';
  const panel = h('div.sq-panel');
  const tabs = seg('Squad Draft mode', [['daily', 'Daily Draft'], ['lab', 'Free draft'], ['code', 'Open a code']], () => tab, (v) => { tab = v; draw(); });
  const ctx = { pros, periods, repo, panel, redraw: () => draw() };
  async function draw() {
    clear(panel);
    if (tab === 'daily') await Daily(ctx);
    else if (tab === 'lab') Lab(ctx);
    else CodeBox(ctx);
  }
  append(root, [head, tabs, panel]);
  await draw();
  return root;
}

// ---------------- Daily ----------------
async function Daily(ctx) {
  const { periods, pros, repo, panel } = ctx;
  const date = localDate();
  const period = dailyPeriod(periods, date);
  const rec = await repo.get('daily_results', dailyKey(date));
  const intro = Card({ kicker: `Daily Draft · ${date}`, title: period.name },
    h('p', 'Everyone who opens DropZone today drafts from this event. You get one try per day on this device, with 1 reroll.'),
    h('p.muted.small', `${periodPool(pros, period).length} real pros from this event are in the packs.${period.date ? ` Event date: ${period.date}.` : ''}`));
  panel.appendChild(intro);
  const host = h('div');
  panel.appendChild(host);
  const save = async (st) => { await repo.put('daily_results', dailyKey(date), { kind: 'squad_daily', date, periodId: period.id, state: st, code: st.result ? encodeShare(st) : null, friends: (rec && rec.friends) || [] }); };
  if (rec && rec.state && rec.state.result) {
    Results({ host, state: rec.state, period, pros, onAgain: null });
  } else if (rec && rec.state) {
    Flow({ host, state: rec.state, period, pros, onSave: save, onDone: () => ctx.redraw() });
  } else {
    host.appendChild(Button('Start today’s draft', async () => {
      let st = createSquadDraft({ seed: dailySeed(date), period, size: 3, mode: 'daily', date });
      st = refreshPack(st, pros, period);
      await save(st);
      clear(host);
      Flow({ host, state: st, period, pros, onSave: save, onDone: () => ctx.redraw() });
    }));
  }
  panel.appendChild(await Leaderboard(ctx, date, period));
}

async function Leaderboard(ctx, date, period) {
  const { repo, pros, periods } = ctx;
  const box = h('div');
  const draw = async () => {
    clear(box);
    const all = (await repo.list('daily_results')).map((x) => x.value).filter((v) => v && v.kind === 'squad_daily');
    const today = all.find((v) => v.date === date) || null;
    const rows = [];
    if (today && today.state && today.state.result) rows.push({ who: 'You', power: squadPower(today.state, pros, period).total, r: today.state.result });
    for (const f of (today && today.friends) || []) {
      try { const o = decodeShare(f.code); if (o.d !== date) continue; const st = replayShare(o, pros, periods.find((p) => p.id === o.p)); rows.push({ who: f.name || 'Friend', power: squadPower(st, pros, period).total, r: st.result }); } catch { /* skip bad code */ }
    }
    rows.sort((a, b) => b.power - a.power || a.r.rank - b.r.rank);
    const past = all.filter((v) => v.date !== date && v.state && v.state.result).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 7);
    const nameIn = h('input.input', { placeholder: 'Friend’s name', maxLength: 24, 'aria-label': 'Friend’s name' });
    const codeIn = h('textarea.input.sq-code', { placeholder: 'Paste a friend’s Daily Draft code for today', rows: 2, 'aria-label': 'Friend’s code' });
    const add = Button('Add to board', async () => {
      try {
        const o = decodeShare(codeIn.value);
        if (o.m !== 'daily' || o.d !== date) throw new Error('That code is not from today’s Daily Draft.');
        replayShare(o, pros, periods.find((p) => p.id === o.p));
        const cur = (await repo.get('daily_results', dailyKey(date))) || { kind: 'squad_daily', date, periodId: period.id, state: null, friends: [] };
        cur.friends = [...(cur.friends || []), { name: nameIn.value.trim().slice(0, 24) || 'Friend', code: codeIn.value.trim() }].slice(-20);
        await repo.put('daily_results', dailyKey(date), cur);
        toast('Added.'); draw();
      } catch (e) { toast(e.message); }
    }, 'ghost');
    append(box, [Card({ title: 'Today’s board', kicker: 'Squad power' },
      rows.length ? h('ol.sq-board', rows.map((x, i) => h('li', h('span.sq-rank', `#${i + 1}`), h('b', x.who), h('span', `${x.power} power`), h('span.muted', `grade ${x.r.grade}, placed #${x.r.rank}`))))
        : h('p.muted', 'Finish today’s draft to get on the board.'),
      h('p.muted.small', 'This board lives on this device. DropZone has no server yet, so there is no shared online board: add friends by pasting their codes.'),
      h('div.sq-add', nameIn, codeIn, add)),
    past.length ? Card({ title: 'Your last daily drafts' }, h('ul.sq-past', past.map((v) => { const p = periods.find((x) => x.id === v.periodId); return h('li', h('b', v.date), h('span', p ? p.name : v.periodId), h('span', `grade ${v.state.result.grade}, #${v.state.result.rank}`)); }))) : null]);
  };
  await draw();
  return box;
}

// ---------------- Free draft ----------------
function Lab(ctx) {
  const { periods, pros, panel } = ctx;
  const cfg = { periodId: periods[periods.length - 1].id, size: 3 };
  const host = h('div');
  const setup = () => {
    clear(host);
    const sel = h('select.input', { id: 'sq-period' }, periods.map((p) => h('option', { value: p.id, selected: p.id === cfg.periodId ? true : null }, `${p.name}${p.date ? ` (${p.date})` : ''}`)));
    sel.addEventListener('change', () => { cfg.periodId = sel.value; });
    host.appendChild(Card({ title: 'Set up a free draft' },
      h('div.field', h('label.field-l', { for: 'sq-period' }, 'Event'), sel),
      h('div.field', h('span.field-l', 'Squad size'), seg('Squad size', SQUAD_SIZES.map((s) => [s.size, s.label]), () => cfg.size, (v) => { cfg.size = v; })),
      h('p.muted.small', 'Packs only hold pros who really played the event you pick. 2 rerolls per draft.'),
      Button('Start draft', () => {
        const period = periods.find((p) => p.id === cfg.periodId);
        const st = refreshPack(createSquadDraft({ seed: newSeed(), period, size: cfg.size, mode: 'lab' }), pros, period);
        clear(host);
        Flow({ host, state: st, period, pros, onSave: async () => {}, onDone: (fin) => { clear(host); Results({ host, state: fin, period, pros, onAgain: setup }); } });
      })));
  };
  setup();
  panel.appendChild(host);
}

// ---------------- Open a code ----------------
function CodeBox(ctx) {
  const { periods, pros, panel } = ctx;
  const out = h('div');
  const ta = h('textarea.input.sq-code', { rows: 3, placeholder: 'Paste a DropZone squad code (starts with DZ1-)', 'aria-label': 'Squad code' });
  panel.appendChild(Card({ title: 'Open a squad code', kicker: 'See a friend’s draft' }, ta, Button('Open', () => {
    clear(out);
    try { const o = decodeShare(ta.value); const period = periods.find((p) => p.id === o.p); const st = replayShare(o, pros, period); Results({ host: out, state: st, period, pros, onAgain: null }); } catch (e) { out.appendChild(h('p.form-err', { role: 'alert' }, e.message)); }
  })));
  panel.appendChild(out);
}

// ---------------- the draft flow ----------------
function Flow({ host, state, period, pros, onSave, onDone }) {
  let st = state;
  const byId = new Map(pros.map((p) => [p.id, p]));
  const box = h('div.sq-flow');
  host.appendChild(box);
  const finish = async (s) => { st = { ...s, step: 'done' }; await onSave(st); onDone(st); };
  const draw = () => {
    clear(box);
    st = { ...st, step: st.step === 'done' ? 'done' : nextStep(st, period) };
    if (!st.pack && ['players', 'weapon', 'heal', 'spot'].includes(st.step)) st = refreshPack(st, pros, period);
    const sp = squadPower(st, pros, period);
    box.appendChild(SquadBar(st, sp, period));
    if (st.step === 'play') { box.appendChild(PlayChoice()); return; }
    const titles = { players: `Player pack ${st.picks.length + 1} of ${st.size}`, weapon: 'Weapon pack', heal: 'Heal pack', spot: `Landing spot (${period.season ? period.season.label : 'map'})` };
    const cards = (st.pack || []).map((v) => OptionCard(st, v));
    const rr = st.rerollsLeft > 0 ? Button(`Reroll (${st.rerollsLeft} left)`, async () => { st = reroll(st, pros, period); await onSave(st); draw(); }, 'ghost') : h('span.muted.small', 'No rerolls left');
    box.appendChild(Card({ title: titles[st.step], action: rr }, h('div.sq-pack', cards)));
  };
  function OptionCard(s, v) {
    const pick = async () => { st = choose(st, v, pros, period); await onSave(st); draw(); };
    if (s.step === 'players') {
      const p = byId.get(v); const pl = placeIn(p, period);
      return h('button.sq-opt', { type: 'button', on: { click: pick } }, Portrait({ handle: p.alias, playerId: p.id, size: 'md' }),
        h('b', p.alias), h('span.muted.small', [p.country, p.primaryRegion].filter(Boolean).join(' · ') || ' '),
        h('span', `Power ${powerIn(p, period)}`), h('span.small', `${roleLabel(roleOf(p))}${pl ? ` · placed #${pl}` : ''}`));
    }
    if (s.step === 'weapon' || s.step === 'heal') {
      const it = item(s.step === 'weapon' ? WEAPONS : HEALS, v);
      return h('button.sq-opt', { type: 'button', on: { click: pick } }, h('b', it.name), h('span', `+${it.power} power`), h('span.small', `Best with: ${roleLabel(it.style)}`), h('span.muted.small', it.note));
    }
    const heat = spotHeat(s, v);
    return h('button.sq-opt', { type: 'button', on: { click: pick } }, h('b', v), h('span.small', heat > 0.66 ? 'Hot drop: risky loot' : heat > 0.33 ? 'Some contest' : 'Quiet: safe loot'), h('span.muted.small', `${(1.5 - heat * 2) >= 0 ? '+' : ''}${Math.round((1.5 - heat * 2) * 10) / 10} power`));
  }
  function PlayChoice() {
    return Card({ title: 'Ready. How do you want to play it?' },
      h('p', `Simulate runs a ${6}-game series in one go. Play it gives you ${PLAY_GAMES} games where you make the calls off spawn, mid game and in the endgame.`),
      h('div.sq-actions',
        Button('Simulate', async () => { await finish({ ...st, result: simulateSeries(st, pros, period) }); }),
        Button('Play it', () => Play(), 'ghost')));
  }
  function Play() {
    let g = 0, ph = 0; const ds = [];
    const step = () => {
      clear(box);
      box.appendChild(SquadBar(st, squadPower(st, pros, period), period));
      const last = ds[ds.length - 1];
      const q = DECISIONS[ph];
      box.appendChild(Card({ kicker: `Game ${g + 1} of ${PLAY_GAMES}`, title: q.phase },
        last ? h('p', { class: last.success ? 'sq-good' : 'sq-bad' }, `${last.label}: ${last.success ? 'it worked' : 'it went wrong'} (${last.swing > 0 ? '+' : ''}${last.swing}).`) : null,
        h('div.sq-pack', q.options.map((o) => h('button.sq-opt', { type: 'button', on: { click: async () => {
          ds.push(resolveDecision(st, pros, g, ph, o.id));
          ph++; if (ph >= DECISIONS.length) { ph = 0; g++; }
          if (g >= PLAY_GAMES) { const s2 = { ...st, decisions: ds.slice() }; s2.result = playSeries(s2, pros, period); await finish(s2); return; }
          step();
        } } }, h('b', o.label), h('span.muted.small', `Uses ${o.stat === 'gameSense' ? 'game sense' : o.stat}; ${o.risk >= 0.3 ? 'high' : o.risk >= 0.15 ? 'medium' : 'low'} risk`))))));
    };
    step();
  }
  draw();
}

function SquadBar(st, sp, period) {
  const w = item(WEAPONS, st.weapon), hl = item(HEALS, st.heal);
  return h('div.sq-bar',
    h('div.sq-members', sp.members.map((m) => h('span.sq-mem', Portrait({ handle: m.alias, playerId: m.id, size: 'sm' }), h('span', m.alias))), Array.from({ length: st.size - sp.members.length }, () => h('span.sq-mem.sq-empty', 'Open slot'))),
    h('div.sq-stats',
      h('span', h('b', String(sp.total)), ' power'),
      h('span', `synergy ${sp.synergy.score}`),
      h('span', `roles +${sp.role.bonus}`),
      w ? h('span', w.name) : null, hl ? h('span', hl.name) : null, st.spot ? h('span', `lands ${st.spot}`) : null),
    period.spots.length ? null : h('p.muted.small', 'No real map for this event’s season is on file, so there is no landing spot pick.'));
}

function Results({ host, state, period, pros, onAgain }) {
  const r = state.result; const sp = squadPower(state, pros, period);
  const code = encodeShare(state); const text = shareText(state, period, sp);
  host.appendChild(Card({ kicker: period.name, title: `Grade ${r.grade}`, action: Badge('simulated') },
    h('div.sq-grade', h('span.sq-big', r.grade), h('div',
      h('p', `Placed #${r.rank} of ${r.teams} over ${r.games} games: ${fmtNum ? fmtNum(r.points) : r.points} points, ${r.elims} elims, ${r.wins} wins.`),
      h('p.muted.small', `Squad power ${sp.total} = players ${sp.base} + synergy ${sp.synergy.bonus} + roles ${sp.role.bonus} + loot ${sp.loadout}${state.spot ? ` + landing ${sp.spot}` : ''}. ${r.how === 'play' ? 'You played the calls.' : 'Simulated.'}`))),
    h('div.sq-members', sp.members.map((m) => h('span.sq-mem', Portrait({ handle: m.alias, playerId: m.id, size: 'sm' }), h('span', `${m.alias} · ${roleLabel(roleOf(m))}`)))),
    sp.synergy.reasons.length ? h('ul.sq-why', sp.synergy.reasons.slice(0, 4).map((x) => h('li.small', x))) : null,
    h('ol.sq-table', r.table.map((t) => h('li', { class: t.key === 'you' ? 'sq-you' : '' }, h('span.sq-rank', `#${t.rank}`), h('span.sq-n', t.key === 'you' ? 'Your squad' : t.name), h('span', `${t.points} pts`)))),
    h('p.muted.small', 'The other squads are real pros from the same event, put together by the sim. Results are simulated, not real.'),
    h('div.sq-share', h('textarea.input.sq-code', { readonly: true, rows: 2, 'aria-label': 'Share code' }, code),
      h('div.sq-actions', Button('Copy result', () => copy(`${text}\n${code}`)), Button('Copy code', () => copy(code), 'ghost'), onAgain ? Button('Draft again', onAgain, 'ghost') : null))));
}
