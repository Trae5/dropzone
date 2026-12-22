// Mini games (Build R): quick quiz games built only from DropZone's real data files.
// - Earnings: higher or lower, using each pro's Fortnite earnings from the sourced Esports Earnings snapshot.
// - Who won it: real event results with a sourced 1st place (finals and other stages, as the archive lists them).
// - Where did they finish: a pro's exact sourced placement at a real event, guessed by range.
// Pure and seeded; no DOM. Nothing here invents a player, event, date or result: rounds only use rows that have
// the needed field, and a game with too little data says so instead of filling the gap.
import { makeRng } from '../sim/rng.js';

export const ROUNDS = 10;
export const GAMES = [
  { id: 'earnings', title: 'Earnings: Higher or Lower', body: 'Two real pros. Who has earned more from Fortnite? Keep the streak going.', record: 'Best streak' },
  { id: 'winners', title: 'Who Won It?', body: 'A real event and stage. Pick the 1st place from four real winners.', record: 'Best score' },
  { id: 'placement', title: 'Where Did They Finish?', body: 'A real pro at a real event. Guess the range of their finish.', record: 'Best score' },
];
export const gameById = (id) => GAMES.find((g) => g.id === id) || null;

const money = (n) => '$' + Math.round(n).toLocaleString('en-US');
export { money };

// ---------- earnings ----------
export function earningsPool(players) {
  return (players || []).filter((p) => p && p.alias && typeof p.earnings === 'number' && p.earnings > 0);
}
// A seeded endless sequence of pros; consecutive pros never tie on earnings.
export function earningsSequence(players, seed, length = 60) {
  const pool = earningsPool(players);
  if (pool.length < 2) return [];
  const rng = makeRng(`mg-earn|${seed}`);
  const out = [];
  let bag = [];
  while (out.length < length) {
    if (!bag.length) bag = rng.shuffle(pool.slice());
    const p = bag.pop();
    const prev = out[out.length - 1];
    if (prev && (prev.id === p.id || prev.earnings === p.earnings)) continue;
    out.push(p);
  }
  return out;
}
// guess: 'higher' | 'lower' (is b's earnings higher or lower than a's)
export function judgeEarnings(a, b, guess) {
  const truth = b.earnings > a.earnings ? 'higher' : 'lower';
  return { correct: guess === truth, truth };
}

// ---------- who won it ----------
// One question per real result row with placement 1 and a named player or team.
export function winnerRows(history) {
  const out = [];
  for (const t of (history && history.tournaments) || []) {
    for (const r of t.results || []) {
      if (!r || Number(r.placement) !== 1) continue;
      const who = r.team || (Array.isArray(r.players) && r.players.length ? r.players.join(' / ') : null);
      if (!who) continue;
      out.push({ key: `${t.id}|${r.stage || ''}|${r.region || ''}`, event: t.name, date: t.startDate || null, year: t.year || null,
        stage: r.stage || null, region: r.region || null, mode: t.mode || null, answer: who, points: typeof r.points === 'number' ? r.points : null });
    }
  }
  return out;
}
export function winnerQuiz(history, seed, rounds = ROUNDS) {
  const rows = winnerRows(history);
  const answers = [...new Set(rows.map((r) => r.answer))];
  if (rows.length < rounds || answers.length < 4) return [];
  const rng = makeRng(`mg-win|${seed}`);
  return rng.shuffle(rows.slice()).slice(0, rounds).map((q) => {
    // Distractors: other real winners, preferring the same mode so the names look alike (solo vs team).
    const same = rng.shuffle(rows.filter((r) => r.answer !== q.answer && r.mode === q.mode).map((r) => r.answer));
    const other = rng.shuffle(answers.filter((a) => a !== q.answer));
    const opts = [...new Set([...same, ...other])].slice(0, 3);
    return { ...q, options: rng.shuffle([q.answer, ...opts]) };
  });
}

// ---------- where did they finish ----------
export const PLACE_BUCKETS = [
  { id: 'top3', label: 'Top 3', lo: 1, hi: 3 },
  { id: 'top10', label: '4th to 10th', lo: 4, hi: 10 },
  { id: 'top25', label: '11th to 25th', lo: 11, hi: 25 },
  { id: 'top50', label: '26th to 50th', lo: 26, hi: 50 },
  { id: 'rest', label: '51st or lower', lo: 51, hi: Infinity },
];
export const bucketOf = (place) => (PLACE_BUCKETS.find((b) => place >= b.lo && place <= b.hi) || {}).id || null;
export function placementRows(players) {
  const out = [];
  for (const p of players || []) for (const r of p.results || []) {
    if (!r || !r.event || typeof r.low !== 'number' || r.low !== r.high || r.low < 1) continue; // exact places only
    out.push({ key: `${p.id}|${r.code}`, playerId: p.id, alias: p.alias, country: p.country || null, event: r.event, year: r.year || null, mode: r.mode || null, place: r.low, bucket: bucketOf(r.low) });
  }
  return out;
}
export function placementQuiz(players, seed, rounds = ROUNDS) {
  const rows = placementRows(players);
  if (rows.length < rounds) return [];
  const rng = makeRng(`mg-place|${seed}`);
  // Mix the buckets so it is not always "top 3".
  const by = new Map(PLACE_BUCKETS.map((b) => [b.id, rng.shuffle(rows.filter((r) => r.bucket === b.id))]));
  const out = []; let i = 0; const ids = PLACE_BUCKETS.map((b) => b.id);
  while (out.length < rounds && [...by.values()].some((l) => l.length)) {
    const l = by.get(ids[i++ % ids.length]); if (l.length) out.push(l.pop());
  }
  return rng.shuffle(out);
}
export const ordinal = (n) => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };

// ---------- records ----------
// Stored in the minigame_scores collection, one row per game: { game, best, plays, last, at }.
export function nextRecord(prev, score, at) {
  const p = prev || { best: 0, plays: 0 };
  return { best: Math.max(p.best || 0, score), plays: (p.plays || 0) + 1, last: score, at, isNew: score > (p.best || 0) };
}
