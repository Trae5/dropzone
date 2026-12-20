// Pro Player Database: normalising data/players.json (built by tools/import_players.py), transparent
// DropZone ratings and tiers, ranking views, filters, and the admin correction overlay.
// Real pros only. Nothing here invents a player, a fact or a result: an unknown value stays null and the
// page shows "Not verified". Ratings use sourced placements only, never prize money.
import { HISTORY_ERAS, eraForYear } from './history.js';

export const PRO_NOT_VERIFIED = 'Not verified';
export const EE_URL = 'https://www.esportsearnings.com/games/534-fortnite/top-players';
export const TIER_LABEL = 'DropZone classification (not an Epic Games ranking)';
export const TIERS = [
  { id: 'S+', min: 85 }, { id: 'S', min: 75 }, { id: 'A+', min: 65 },
  { id: 'A', min: 55 }, { id: 'B', min: 40 }, { id: 'C', min: 1 },
];
export const CURRENT_FROM = 2025; // "current" rating window: results from this year on
export const CONF_ORDER = ['none', 'low', 'medium', 'high'];

// Formula text shown on every profile and on the rankings page. Keep in step with computeRatings().
export const RATING_FORMULA = [
  ['Placement points', 'Each sourced result scores 100 − 15 × log2(place), floored at 0 (1st = 100, 2nd = 85, 4th = 70, 10th ≈ 50, 20th ≈ 35). A range such as 33-40 uses its middle. Multiplied by the event weight (World Cup and Global Championship 1.0, FNCS Invitational 0.9, 2026 Major 0.8).'],
  ['Tournament performance', '60% the average of the best three weighted results + 40% the average of all weighted results.'],
  ['Consistency', 'Average weighted result − half the spread (standard deviation) + 2 per extra result. Needs 2 or more results.'],
  ['Clutch', 'Best weighted result at a LAN final (World Cup, FNCS Invitational, Global Championship). None without a LAN result.'],
  ['Experience', '10 per sourced result + 5 per year between first event and last active year, capped at 100.'],
  ['Mechanical (proxy)', 'Average placement points in solo events only. Solo results are the closest sourced signal for individual mechanics. Always low confidence.'],
  ['Game sense (proxy)', 'Average weighted points in duo/trio/team events. Always low confidence.'],
  ['Overall', 'Weighted mix of the ratings that exist (tournament performance 35%, consistency 15%, clutch 15%, experience 15%, mechanical 10%, game sense 10%), then scaled by sample size: × (0.6 + 0.1 × results), max × 1.0. One great result cannot make a player S+.'],
  ['Current / Peak / Legacy', `Current = Overall using results from ${CURRENT_FROM} on. Peak = the best single year's average weighted points. Legacy = Overall across every sourced result.`],
  ['What is never used', 'Prize money, follower counts, fame or reputation. Earnings are shown only as a fact.'],
];

const s = (v) => (v == null || v === '' ? null : String(v).trim() || null);
const n = (v) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : null);
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const sd = (a) => { const m = avg(a); return a.length > 1 ? Math.sqrt(avg(a.map((x) => (x - m) ** 2))) : 0; };
const r1 = (x) => Math.round(x * 10) / 10;
export const proSlug = (t) => String(t || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
export const shown = (v) => (v == null || v === '' || (Array.isArray(v) && !v.length) ? PRO_NOT_VERIFIED : v);

export function placementPoints(low, high) {
  const lo = n(low); const hi = n(high) ?? lo;
  if (!lo || lo < 1) return null;
  const mid = (lo + Math.max(lo, hi)) / 2;
  return clamp(100 - 15 * Math.log2(mid), 0, 100);
}
function confFor(count, cap = 'high') {
  const c = count >= 4 ? 'high' : count >= 2 ? 'medium' : count === 1 ? 'low' : 'none';
  return CONF_ORDER[Math.min(CONF_ORDER.indexOf(c), CONF_ORDER.indexOf(cap))];
}
const downgrade = (c) => CONF_ORDER[Math.max(1, CONF_ORDER.indexOf(c) - 1)] || c;

// ---------- normalise ----------
export function normalizePlayer(raw, codes = {}) {
  if (!raw || typeof raw !== 'object') return null;
  const alias = s(raw.alias);
  if (!alias) return null;
  const origin = raw.origin === 'real' ? 'real' : null;
  if (origin !== 'real') return null; // user-created / AI players never enter the pro database
  const results = (Array.isArray(raw.results) ? raw.results : []).map((r) => {
    const ev = codes[r.code] || {};
    return {
      code: s(r.code), placement: s(r.placement), low: n(r.place_low), high: n(r.place_high) ?? n(r.place_low),
      tournamentId: s(r.tournament_id), archive: s(r.archive) || 'no_record', archivePlacement: n(r.archive_placement),
      event: s(ev.name) || s(r.code), year: n(ev.year), mode: s(ev.mode), lan: ev.lan === true, weight: n(ev.weight) ?? 1, inferred: ev.inferred !== false,
    };
  }).filter((r) => r.code && r.low);
  const sources = (Array.isArray(raw.sources) ? raw.sources : []).map((x) => ({
    code: s(x.code), label: s(x.label) || s(x.code), url: /^https:\/\//.test(x.url || '') ? x.url : null, verified: x.link_verified === true && /^https:\/\//.test(x.url || ''),
  }));
  return {
    id: s(raw.id) || proSlug(alias), origin, seedRow: n(raw.seed_row), alias,
    realName: s(raw.real_name), country: s(raw.country), primaryRegion: s(raw.primary_region),
    otherRegions: (raw.other_regions || []).map(s).filter(Boolean),
    firstYear: n(raw.first_event_year), firstYearUpper: raw.first_event_year_is_upper_bound === true,
    lastYear: n(raw.last_active_year), status: s(raw.status),
    orgs: (raw.orgs || []).map((o) => (typeof o === 'string' ? { name: o } : { name: s(o.name), eventCode: s(o.event_code), tagOnly: o.tag_only === true })).filter((o) => o.name),
    results, earnings: n(raw.ee_fortnite_usd), eeAsOf: s(raw.ee_as_of), sources,
    crossCheck: s(raw.cross_check), flags: (raw.flags || []).map((f) => ({ kind: ['conflict', 'gap', 'note', 'source'].includes(f.kind) ? f.kind : 'note', text: s(f.text) })).filter((f) => f.text),
    updatedAt: s(raw.updated_at), verifiedAt: s(raw.verified_at),
  };
}

// ---------- ratings ----------
export function computeRatings(p, { fromYear = null } = {}) {
  const res = p.results.filter((r) => (fromYear ? (r.year || 0) >= fromYear : true));
  const rows = res.map((r) => { const pts = placementPoints(r.low, r.high); return { ...r, pts, wp: pts * r.weight }; });
  const wps = rows.map((x) => x.wp);
  const cnt = rows.length;
  const hasConflict = p.flags.some((f) => f.kind === 'conflict');
  const out = {};
  const put = (key, value, inputs, conf) => {
    out[key] = value == null ? { value: null, confidence: 'none', inputs, why: inputs } : { value: clamp(Math.round(value), 1, 100), confidence: hasConflict && conf !== 'none' ? downgrade(conf) : conf, inputs };
  };
  const top3 = [...wps].sort((a, b) => b - a).slice(0, 3);
  put('tournament', cnt ? 0.6 * avg(top3) + 0.4 * avg(wps) : null, cnt ? `best 3: ${top3.map(r1).join(', ')}; all ${cnt}: avg ${r1(avg(wps))}` : 'No sourced results', confFor(cnt));
  put('consistency', cnt >= 2 ? avg(wps) - 0.5 * sd(wps) + 2 * (cnt - 1) : null, cnt >= 2 ? `avg ${r1(avg(wps))}, spread ${r1(sd(wps))}, ${cnt} results` : 'Needs 2 or more results', confFor(cnt));
  const lan = rows.filter((x) => x.lan);
  put('clutch', lan.length ? Math.max(...lan.map((x) => x.wp)) : null, lan.length ? `best LAN final: ${r1(Math.max(...lan.map((x) => x.wp)))} of ${lan.length} LAN result(s)` : 'No LAN final in sourced results', confFor(lan.length));
  const last = fromYear ? Math.max(...rows.map((x) => x.year || 0), 0) || null : p.lastYear;
  const first = fromYear ? Math.min(...rows.map((x) => x.year || 9999)) : p.firstYear;
  const span = first && last && last >= first ? last - first : 0;
  put('experience', cnt ? Math.min(100, 10 * cnt + 5 * span) : null, cnt ? `${cnt} result(s) × 10 + ${span} year(s) × 5` : 'No sourced results', confFor(cnt));
  const solo = rows.filter((x) => x.mode === 'solo');
  put('mechanical', solo.length ? avg(solo.map((x) => x.pts)) : null, solo.length ? `solo: ${solo.map((x) => `${x.code} #${x.placement}`).join(', ')}` : 'No solo results in the sources', confFor(solo.length, 'low'));
  const team = rows.filter((x) => x.mode && x.mode !== 'solo');
  put('gameSense', team.length ? avg(team.map((x) => x.wp)) : null, team.length ? `duo/team: ${team.map((x) => `${x.code} #${x.placement}`).join(', ')}` : 'No duo or team results with a known format', confFor(team.length, 'low'));
  const W = { tournament: 0.35, consistency: 0.15, clutch: 0.15, experience: 0.15, mechanical: 0.1, gameSense: 0.1 };
  let sum = 0; let wsum = 0;
  for (const [k, w] of Object.entries(W)) if (out[k].value != null) { sum += out[k].value * w; wsum += w; }
  const factor = Math.min(1, 0.6 + 0.1 * cnt);
  put('overall', wsum ? (sum / wsum) * factor : null, wsum ? `mix ${r1(sum / wsum)} × sample factor ${r1(factor)} (${cnt} results)` : 'No sourced results', confFor(cnt));
  out.count = cnt;
  return out;
}
export function tierFor(v) { if (v == null) return null; const t = TIERS.find((x) => v >= x.min); return t ? t.id : null; }
export function peakFor(p) {
  const by = {};
  for (const r of p.results) { if (!r.year) continue; (by[r.year] = by[r.year] || []).push(placementPoints(r.low, r.high) * r.weight); }
  let best = null;
  for (const [y, a] of Object.entries(by)) { const v = avg(a); if (!best || v > best.value) best = { year: Number(y), value: v }; }
  return best ? { value: clamp(Math.round(best.value), 1, 100), year: best.year, confidence: confFor(by[best.year].length, 'medium') } : { value: null, year: null, confidence: 'none' };
}
export function confidenceOf(p, ratings) {
  if (!ratings.count) return 'none';
  let c = ratings.overall.confidence;
  if (!p.realName && !p.country && c === 'high') c = 'medium';
  return c;
}
export function erasOf(p) {
  const years = new Set(p.results.map((r) => r.year).filter(Boolean));
  if (p.lastYear) years.add(p.lastYear);
  return [...new Set([...years].map(eraForYear).filter(Boolean))];
}
export const isActive = (p) => p.status === 'active (2026)';
export const titlesOf = (p) => p.results.filter((r) => r.low === 1 && r.high === 1).length;

// Attach derived fields once.
export function enrich(p) {
  const ratings = computeRatings(p);
  const current = computeRatings(p, { fromYear: CURRENT_FROM });
  const peak = peakFor(p);
  const lan = p.results.filter((r) => r.lan).map((r) => placementPoints(r.low, r.high) * r.weight);
  return { ...p, ratings, current: current.overall, peak, legacy: ratings.overall, tier: tierFor(ratings.overall.value),
    confidence: confidenceOf(p, ratings), eras: erasOf(p), titles: titlesOf(p), lanAvg: lan.length ? Math.round(avg(lan)) : null, lanCount: lan.length };
}

// ---------- dataset ----------
export function normalizePros(doc, overlay = null) {
  const codes = (doc && doc.event_codes) || {};
  const seen = new Set();
  const players = [];
  for (const raw of (doc && Array.isArray(doc.players) ? doc.players : [])) {
    const p = normalizePlayer(raw, codes);
    if (!p || seen.has(p.id)) continue;
    seen.add(p.id); players.push(p);
  }
  const merged = overlay ? applyProOverlay(players, overlay) : players;
  return {
    asOf: s(doc && doc.as_of), note: s(doc && doc.note), codes, sourceFiles: (doc && doc.source_files) || [],
    researchNotes: (doc && doc.research_notes) || [], players: merged.map(enrich),
  };
}

// ---------- admin corrections (overlay, never a second player table) ----------
export const EDITABLE = [
  ['real_name', 'Real name'], ['country', 'Country (ISO-2)'], ['primary_region', 'Primary region'],
  ['status', 'Status'], ['last_active_year', 'Last active year'], ['note', 'Note or open gap'],
];
export function correctionProblems(c, ids) {
  const out = [];
  if (!c || typeof c !== 'object') return ['Each correction must be an object'];
  if (!ids.has(c.id)) out.push(`Unknown player id "${c.id}": corrections only change players already in the database`);
  if (!EDITABLE.some(([k]) => k === c.field)) out.push(`Field "${c.field}" can't be edited here`);
  if (!/^https:\/\//.test(String(c.source_url || ''))) out.push('Every correction needs an https source link');
  if (c.field === 'country' && c.value && !/^[A-Z]{2}$/.test(String(c.value))) out.push('Country must be a 2-letter code');
  if (c.field === 'last_active_year' && c.value && !(Number(c.value) >= 2017 && Number(c.value) <= 2030)) out.push('Year must be 2017 to 2030');
  return out;
}
export function previewCorrections(text, players) {
  let list;
  try { list = JSON.parse(String(text || '')); } catch { return { valid: [], invalid: [{ index: 0, problems: ['Not valid JSON'] }] }; }
  if (!Array.isArray(list)) list = [list];
  const ids = new Set(players.map((p) => p.id));
  const valid = []; const invalid = [];
  list.forEach((c, i) => { const pr = correctionProblems(c, ids); if (pr.length) invalid.push({ index: i + 1, problems: pr }); else valid.push({ id: c.id, field: c.field, value: s(c.value), source_url: c.source_url }); });
  return { valid, invalid };
}
export function applyProOverlay(players, overlay) {
  const corr = (overlay && overlay.corrections) || [];
  return players.map((p) => {
    const mine = corr.filter((c) => c.id === p.id);
    if (!mine.length) return p;
    const q = { ...p, flags: [...p.flags], sources: [...p.sources] };
    for (const c of mine) {
      if (c.field === 'note') q.flags.push({ kind: 'gap', text: `Admin note: ${c.value}` });
      else if (c.field === 'real_name') q.realName = c.value;
      else if (c.field === 'country') q.country = c.value;
      else if (c.field === 'primary_region') q.primaryRegion = c.value;
      else if (c.field === 'status') q.status = c.value;
      else if (c.field === 'last_active_year') q.lastYear = n(c.value);
      if (c.source_url && !q.sources.some((x) => x.url === c.source_url)) q.sources.push({ code: 'ADMIN', label: `Admin correction source (${c.field})`, url: c.source_url, verified: false });
      q.updatedAt = c.at || q.updatedAt;
    }
    return q;
  });
}

// ---------- filters and rankings ----------
export function proFacets(players) {
  const regions = [...new Set(players.map((p) => p.primaryRegion).filter(Boolean))].sort();
  return {
    eras: HISTORY_ERAS.filter((e) => players.some((p) => p.eras.includes(e.id))).map((e) => ({ id: e.id, label: e.title })),
    regions: [...regions.map((r) => ({ id: r, label: r })), { id: 'unverified', label: PRO_NOT_VERIFIED }],
    statuses: [{ id: 'active', label: 'Active (2026)' }, { id: 'unverified', label: `Status ${PRO_NOT_VERIFIED.toLowerCase()}` }],
    tiers: [...TIERS.map((t) => ({ id: t.id, label: t.id })), { id: 'none', label: 'Unrated' }],
  };
}
export function filterPros(players, f = {}) {
  const q = s(f.q) ? f.q.toLowerCase() : null;
  return players.filter((p) => {
    if (q && !(`${p.alias} ${p.realName || ''}`.toLowerCase().includes(q))) return false;
    if (f.era && !p.eras.includes(f.era)) return false;
    if (f.region) { if (f.region === 'unverified' ? p.primaryRegion : p.primaryRegion !== f.region) return false; }
    if (f.status) { if (f.status === 'active' ? !isActive(p) : isActive(p)) return false; }
    if (f.tier) { if (f.tier === 'none' ? p.tier : p.tier !== f.tier) return false; }
    return true;
  });
}
const byNum = (get) => (a, b) => (get(b) ?? -1) - (get(a) ?? -1) || a.alias.localeCompare(b.alias);
export const RANK_VIEWS = [
  { id: 'all-time', label: 'All-time', metric: 'Overall', get: (p) => p.ratings.overall.value, note: 'Overall rating across every sourced result.' },
  { id: 'goat', label: 'GOAT', metric: 'Legacy + titles', get: (p) => (p.legacy.value == null ? null : p.legacy.value + 5 * p.titles), note: 'Legacy rating + 5 per sourced 1st place. Still no prize money.' },
  { id: 'active', label: 'Best active', metric: 'Current', get: (p) => (isActive(p) ? p.current.value ?? null : null), note: `Players marked active (2026), by Current rating (results from ${CURRENT_FROM} on).` },
  { id: 'peak', label: 'Peak', metric: 'Peak', get: (p) => p.peak.value, note: "Best single year's average weighted result." },
  { id: 'earnings', label: 'Earnings', metric: 'Esports Earnings', get: (p) => p.earnings, note: 'Esports Earnings Fortnite totals as of 2026-06-18. Shown as a fact only; earnings never feed a rating.' },
  { id: 'titles', label: 'Most titles', metric: '1st places', get: (p) => p.titles || null, note: 'Sourced 1st places in the seed. FNCS seasonal titles are not in the seed yet, so this counts World Cup, Invitational, Global Championship and Major wins only.' },
  { id: 'lan', label: 'Best LAN', metric: 'LAN average', get: (p) => (p.lanCount >= 2 ? p.lanAvg : null), note: 'Average weighted result at LAN finals, for players with 2 or more LAN results.' },
];
export function rankPros(players, viewId = 'all-time') {
  const v = RANK_VIEWS.find((x) => x.id === viewId) || RANK_VIEWS[0];
  return players.filter((p) => v.get(p) != null).sort(byNum(v.get)).map((p, i) => ({ rank: i + 1, player: p, value: v.get(p) }));
}
export function groupBy(players, key) {
  const g = {};
  for (const p of players) for (const k of key(p)) (g[k] = g[k] || []).push(p);
  return g;
}
// Players whose results point at a tournament record: for links from the tournament archive.
export function prosForTournament(players, tournamentId) {
  return players.filter((p) => p.results.some((r) => r.tournamentId === tournamentId)).map((p) => ({ id: p.id, alias: p.alias, result: p.results.find((r) => r.tournamentId === tournamentId) }));
}
export function proIdByAlias(players) {
  const m = new Map();
  for (const p of players) m.set(p.alias.toLowerCase(), p.id);
  return m;
}
