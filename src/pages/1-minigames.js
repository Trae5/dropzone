// Mini games hub + the three quick games (Build R). Every round comes from the real data files; each game keeps
// its own best score on this device (minigame_scores). No server, so records are local only.
import { h, clear, append } from '../components/dom.js';
import { Portrait } from '../components/portrait.js';
import { Card, PageHead, Button, LinkButton, EmptyState, toast } from '../components/ui.js';
import { appRepo } from '../data/saves.js';
import { Page } from '../components/layout.js';
import { GAMES, ROUNDS, gameById, earningsSequence, earningsPool, judgeEarnings, winnerQuiz, placementQuiz, PLACE_BUCKETS, ordinal, money, nextRecord } from '../engine/minigames.js';

const newSeed = () => Math.random().toString(36).slice(2, 10);
const fmtDate = (d) => (d ? new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : null);

async function loadRecords(repo) {
  const out = {};
  try { for (const r of await repo.list('minigame_scores')) if (r && r.value && r.value.game) out[r.value.game] = r.value; } catch { /* no records yet */ }
  return out;
}
async function saveRecord(repo, game, score) {
  let prev = null;
  try { prev = await repo.get('minigame_scores', `mg-${game}`); } catch { prev = null; }
  const rec = nextRecord(prev, score, new Date().toISOString());
  try { await repo.put('minigame_scores', `mg-${game}`, { game, best: rec.best, plays: rec.plays, last: rec.last, at: rec.at }); } catch { toast('Could not save your record on this device.'); }
  return rec;
}

export async function MiniGamesPage({ api, params = [] }) {
  const gameId = params[0] || null;
  const root = Page({ layout: 'tool', section: 'play', active: '#/minigames', cls: 'mg' });
  const repo = await appRepo();
  let pros = [], history = null;
  try { const [d, hist] = await Promise.all([api.getPros(), api.getHistory().catch(() => null)]); pros = (d && d.players) || []; history = hist; } catch { pros = []; }
  const asOf = (pros.find((p) => p.eeAsOf) || {}).eeAsOf || null;

  if (!gameId || !gameById(gameId)) {
    const recs = await loadRecords(repo);
    const ready = { earnings: earningsPool(pros).length >= 2, winners: winnerQuiz(history, 'x').length > 0, placement: placementQuiz(pros, 'x').length > 0 };
    append(root, [
      PageHead('Mini Games', 'Quick games built from real pros, real finals and real earnings. Your best score for each stays on this device.'),
      h('ul.hub-list.mg-list', GAMES.map((g) => h('li', ready[g.id]
        ? h('a.hub-row', { href: `#/minigames/${g.id}` }, h('span.hub-main', h('span.hub-t', g.title), h('span.hub-b', g.body),
          h('span.mg-rec', recs[g.id] ? `${g.record}: ${recs[g.id].best}${g.id === 'earnings' ? '' : ' / ' + ROUNDS} · played ${recs[g.id].plays}×` : 'No record yet')))
        : h('div.hub-row.mg-off', h('span.hub-main', h('span.hub-t', g.title), h('span.hub-b', 'Not enough real data loaded for this game yet.')))))),
    ]);
    return root;
  }

  const g = gameById(gameId);
  const head = PageHead(g.title, g.body, LinkButton('All mini games', '#/minigames'));
  const stage = h('div.mg-stage');
  append(root, [head, stage]);
  const prevRec = (await loadRecords(repo))[gameId] || null;
  const recLine = (best) => h('p.muted.small.mg-recline', `${g.record}: ${best != null ? best : 0}${gameId === 'earnings' ? '' : ' / ' + ROUNDS}`);

  async function finish(score, summary) {
    const rec = await saveRecord(repo, gameId, score);
    clear(stage);
    append(stage, [Card({ title: rec.isNew ? 'New record!' : 'Game over', class: 'mg-card' },
      h('p.mg-big', gameId === 'earnings' ? `Streak: ${score}` : `Score: ${score} / ${ROUNDS}`),
      h('p.muted', `${g.record}: ${rec.best}${gameId === 'earnings' ? '' : ' / ' + ROUNDS} · played ${rec.plays}×`),
      summary || null,
      h('div.mg-actions', Button('Play again', () => start()), LinkButton('All mini games', '#/minigames')))]);
  }

  function start() {
    const seed = newSeed();
    if (gameId === 'earnings') return startEarnings(seed);
    if (gameId === 'winners') return startQuiz(winnerQuiz(history, seed), 'winners');
    return startQuiz(placementQuiz(pros, seed), 'placement');
  }

  function startEarnings(seed) {
    const seq = earningsSequence(pros, seed, 200);
    if (seq.length < 2) { clear(stage); append(stage, [Card({}, EmptyState({ title: 'Not enough earnings data', body: 'This game needs real earnings in data/players.json.' }))]); return; }
    let i = 0, streak = 0;
    const draw = (reveal) => {
      clear(stage);
      const a = seq[i], b = seq[i + 1];
      const side = (p, show) => h('div.mg-pro', Portrait({ handle: p.alias, playerId: p.id, size: 'lg' }), h('b.mg-name', p.alias),
        h('span.muted.small', [p.realName, p.country].filter(Boolean).join(' · ') || ' '), h('span.mg-money', show ? money(p.earnings) : '?'));
      const guess = (gss) => {
        const r = judgeEarnings(a, b, gss);
        draw({ ok: r.correct });
        setTimeout(() => { if (r.correct) { streak++; i++; if (i + 1 >= seq.length) finish(streak); else draw(null); } else finish(streak, h('p', `${b.alias} has ${money(b.earnings)}, ${r.truth} than ${a.alias} (${money(a.earnings)}).`)); }, 1100);
      };
      append(stage, [Card({ class: 'mg-card' },
        h('p.mg-streak', `Streak: ${streak}`),
        h('div.mg-vs', side(a, true), h('span.mg-vs-t', 'vs'), side(b, !!reveal)),
        reveal ? h('p.mg-verdict', { class: reveal.ok ? 'ok' : 'bad' }, reveal.ok ? 'Correct' : 'Wrong')
          : h('div.mg-actions', h('span.muted.small', `Has ${b.alias} earned more or less?`), Button('Higher', () => guess('higher')), Button('Lower', () => guess('lower'), 'ghost')),
        h('p.muted.small', `Fortnite earnings from Esports Earnings${asOf ? ', as of ' + fmtDate(asOf) : ''}.`),
        recLine(prevRec && prevRec.best))]);
    };
    draw(null);
  }

  function startQuiz(qs, kind) {
    if (!qs.length) { clear(stage); append(stage, [Card({}, EmptyState({ title: 'Not enough real data', body: 'This game needs more sourced results to make 10 rounds.' }))]); return; }
    let i = 0, score = 0; const log = [];
    const draw = (picked) => {
      clear(stage);
      const q = qs[i];
      const right = kind === 'winners' ? q.answer : q.bucket;
      const opts = kind === 'winners' ? q.options.map((o) => [o, o]) : PLACE_BUCKETS.map((b) => [b.id, b.label]);
      const prompt = kind === 'winners'
        ? h('div.mg-q', h('p.kicker', `Question ${i + 1} of ${qs.length}`), h('h2.mg-q-t', q.event), h('p.muted', [q.stage, q.region, fmtDate(q.date) || q.year].filter(Boolean).join(' · ')), h('p', 'Who finished 1st?'))
        : h('div.mg-q', h('p.kicker', `Question ${i + 1} of ${qs.length}`), h('div.mg-q-pro', Portrait({ handle: q.alias, playerId: q.playerId, size: 'md' }), h('div', h('h2.mg-q-t', q.alias), h('p.muted', q.event + (q.year ? ` (${q.year})` : '')))), h('p', 'Where did they finish?'));
      const pick = (v) => { if (picked != null) return; const ok = v === right; if (ok) score++; log.push(ok); draw(v);
        setTimeout(() => { i++; if (i >= qs.length) finish(score); else draw(null); }, 1300); };
      append(stage, [Card({ class: 'mg-card' }, prompt,
        h('div.mg-opts', opts.map(([v, l]) => h('button.mg-opt', { type: 'button', class: picked == null ? null : (v === right ? 'ok' : (v === picked ? 'bad' : null)), disabled: picked != null, on: { click: () => pick(v) } }, l))),
        picked != null ? h('p.mg-verdict', { class: picked === right ? 'ok' : 'bad' }, picked === right ? 'Correct' : 'Wrong', kind === 'placement' ? ` · ${q.alias} finished ${ordinal(q.place)}` : (q.points != null ? ` · ${q.points} points` : '')) : null,
        h('p.mg-streak', `Score: ${score}`), recLine(prevRec && prevRec.best))]);
    };
    draw(null);
  }

  start();
  return root;
}
