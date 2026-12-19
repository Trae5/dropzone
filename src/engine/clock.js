// One game clock (P1). Day counter on the same 56-day season the career engine uses (engine/config.js SEASON).
// Deterministic: time only moves when advance() is called. Persisted through the shared save repo ('clock').
import { SEASON } from './config.js';

export function dayInfo(day) {
  const d = Math.max(0, Math.floor(Number(day) || 0));
  const dayOfSeason = d % SEASON.days;
  return { day: d, season: Math.floor(d / SEASON.days) + 1, dayOfSeason, week: Math.floor(dayOfSeason / 7) + 1, weekday: dayOfSeason % 7, seasonStart: d - dayOfSeason, daysLeft: SEASON.days - dayOfSeason };
}
export const label = (day) => { const i = dayInfo(day); return `Season ${i.season} · Week ${i.week} · Day ${i.weekday + 1}`; };

// repo: anything with get/put (data/repo.js). Without a repo the clock lives in memory only.
export function createClock({ repo = null, id = 'main', start = 0 } = {}) {
  let day = Math.max(0, Math.floor(start));
  const subs = new Set();
  const emit = () => { const i = dayInfo(day); subs.forEach((fn) => fn(i)); return i; };
  const save = async () => { if (repo) await repo.put('clock', id, { day }); };
  return {
    async load() { if (repo) { const v = await repo.get('clock', id); if (v && Number.isFinite(v.day)) day = Math.max(0, Math.floor(v.day)); } return dayInfo(day); },
    now() { return dayInfo(day); },
    async advance(n = 1) {
      const k = Math.floor(Number(n));
      if (!Number.isFinite(k) || k < 0 || k > SEASON.days * 10) throw new RangeError('advance() takes 0 to 560 days');
      day += k; await save(); return emit();
    },
    async set(d) { day = Math.max(0, Math.floor(Number(d) || 0)); await save(); return emit(); },
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
  };
}
