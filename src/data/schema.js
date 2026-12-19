// Schema + validator + normalizer for real player data (data/players_real.json).
// Rule: real facts are only shown when they carry a source. A fact is { value, source, sourceName?, asOf }.
// An unsourced fact is dropped (and reported as a warning), never displayed.
import { CONFIG } from './config.js';

export const SCHEMA_VERSION = 1;

const isStr = (x) => typeof x === 'string' && x.trim() !== '';
const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const isDate = (x) => isStr(x) && /^\d{4}-\d{2}(-\d{2})?/.test(x);
const isUrl = (x) => isStr(x) && /^https?:\/\//.test(x);

// Turn a raw value into a sourced Fact, or null. `ctx` carries the player-level source/asOf fallback.
export function toFact(raw, ctx, warn, label) {
  if (raw === undefined || raw === null || raw === '') return null;
  let f;
  if (typeof raw === 'object' && !Array.isArray(raw) && 'value' in raw) f = { ...raw };
  else f = { value: raw };
  f.source = f.source || f.url || (ctx && ctx.source);
  f.sourceName = f.sourceName || (ctx && ctx.sourceName) || (isUrl(f.source) ? hostOf(f.source) : undefined);
  f.asOf = f.asOf || f.checkedAt || f.dateChecked || (ctx && ctx.asOf);
  if (f.value === null || f.value === undefined || f.value === '') return null;
  if (!isUrl(f.source)) { warn && warn(`${label}: no source link, hidden`); return null; }
  return f;
}

export function hostOf(url) { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return 'source'; } }

function normList(arr, ctx, warn, label, req) {
  if (!Array.isArray(arr)) return [];
  const out = [];
  arr.forEach((r, i) => {
    if (!r || typeof r !== 'object') return;
    const src = r.source || r.url || ctx.source;
    if (!isUrl(src)) { warn(`${label}[${i}]: no source link, hidden`); return; }
    for (const k of req) if (r[k] === undefined || r[k] === null || r[k] === '') { warn(`${label}[${i}]: missing ${k}, hidden`); return; }
    out.push({ ...r, source: src, sourceName: r.sourceName || hostOf(src), asOf: r.asOf || r.checkedAt || ctx.asOf });
  });
  return out;
}

const STAT_KEYS = ['elimsPerGame', 'avgPlacement', 'wins', 'games', 'top10Rate'];

export function normalizePlayer(raw, warn = () => {}) {
  const errors = [];
  if (!raw || typeof raw !== 'object') return { player: null, errors: ['not an object'] };
  if (!isStr(raw.handle)) errors.push('handle missing');
  const region = String(raw.region || '').toUpperCase();
  if (!CONFIG.REGIONS.includes(region)) errors.push(`region "${raw.region}" not one of ${CONFIG.REGIONS.join(',')}`);
  if (errors.length) return { player: null, errors };
  const ctx = { source: raw.source, sourceName: raw.sourceName, asOf: raw.asOf || raw.checkedAt };
  const w = (m) => warn(`${raw.handle}: ${m}`);
  const sk = raw.skills || {};
  const stats = {};
  for (const k of STAT_KEYS) {
    const f = toFact(sk.stats && sk.stats[k], ctx, w, `skills.stats.${k}`);
    if (f && isNum(Number(f.value))) stats[k] = { ...f, value: Number(f.value) };
  }
  // top10Rate may be given as a percent (e.g. 45) or a fraction (0.45). Store as fraction.
  if (stats.top10Rate && stats.top10Rate.value > 1) stats.top10Rate.value = stats.top10Rate.value / 100;
  const ef = sk.stats && sk.stats.eventFinishes;
  stats.eventFinishes = Array.isArray(ef) ? normList(ef, ctx, w, 'skills.stats.eventFinishes', ['event', 'placement']) : [];
  const player = {
    id: isStr(raw.id) ? raw.id : slug(raw.handle),
    handle: raw.handle.trim(),
    region,
    avatarUrl: null, // schema field for a future photo; phase 1 always renders initials avatars.
    team: toFact(raw.team, ctx, w, 'team'),
    country: toFact(raw.country, ctx, w, 'country'),
    earnings: numFact(toFact(raw.earnings, ctx, w, 'earnings')),
    pr: numFact(toFact(raw.pr, ctx, w, 'pr')),
    placements: normList(raw.placements, ctx, w, 'placements', ['event', 'placement']).sort(byDateDesc),
    history: normList(raw.history, ctx, w, 'history', ['team']),
    skills: {
      role: toFact(sk.role, ctx, w, 'skills.role'),
      playstyle: toFact(sk.playstyle, ctx, w, 'skills.playstyle'),
      input: toFact(sk.input, ctx, w, 'skills.input'),
      strengths: normTextList(sk.strengths, ctx, w, 'skills.strengths'),
      weaknesses: normTextList(sk.weaknesses, ctx, w, 'skills.weaknesses'),
      stats,
    },
    source: isUrl(ctx.source) ? ctx.source : null,
    sourceName: ctx.sourceName || (isUrl(ctx.source) ? hostOf(ctx.source) : null),
    asOf: ctx.asOf || null,
    isDevFixture: !!raw.isDevFixture,
  };
  return { player, errors: [] };
}

function numFact(f) { if (!f) return null; const n = Number(f.value); return isNum(n) ? { ...f, value: n } : null; }
function normTextList(arr, ctx, w, label) {
  if (!Array.isArray(arr)) return [];
  return arr.map((x, i) => toFact(typeof x === 'string' ? { value: x } : (x && x.text ? { ...x, value: x.text } : x), ctx, w, `${label}[${i}]`)).filter(Boolean);
}
function byDateDesc(a, b) { return String(b.date || '').localeCompare(String(a.date || '')); }
export function slug(s) { return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }

export function normalizeTournament(raw, warn = () => {}) {
  if (!raw || !isStr(raw.name)) return null;
  if (!isUrl(raw.source)) { warn(`tournament ${raw.name}: no source link, hidden`); return null; }
  return {
    id: raw.id || slug(raw.name + '-' + (raw.date || '')),
    name: raw.name, date: raw.date || null, region: raw.region || null, mode: raw.mode || null,
    kind: raw.kind || 'Official', source: raw.source, sourceName: raw.sourceName || hostOf(raw.source),
    asOf: raw.asOf || raw.checkedAt || null, resultSource: 'historical',
    results: Array.isArray(raw.results) ? raw.results.filter((r) => r && isNum(Number(r.rank))).map((r) => ({ ...r, rank: Number(r.rank) })) : [],
  };
}

// Validate and normalize a whole players_real.json document.
export function normalizeDataset(doc) {
  const warnings = [], errors = [];
  const warn = (m) => warnings.push(m);
  if (!doc || typeof doc !== 'object') return { players: [], tournaments: [], events: [], errors: ['file is not a JSON object'], warnings };
  const list = Array.isArray(doc) ? doc : doc.players;
  if (!Array.isArray(list)) errors.push('players[] missing');
  const players = [], seen = new Set();
  (list || []).forEach((r, i) => {
    const { player, errors: e } = normalizePlayer(r, warn);
    if (!player) { errors.push(`players[${i}]: ${e.join('; ')}`); return; }
    if (seen.has(player.id)) { errors.push(`players[${i}]: duplicate id ${player.id}`); return; }
    seen.add(player.id); players.push(player);
  });
  const tournaments = (doc.tournaments || []).map((t) => normalizeTournament(t, warn)).filter(Boolean);
  const events = normList(doc.events || [], {}, warn, 'events', ['name', 'date']);
  return { players, tournaments, events, errors, warnings, generatedAt: doc.generatedAt || doc.asOf || null };
}

// ---- Portraits (kept separate from player records; see data/portraits.json) ----
// Optional portrait object: { playerId, handle, url, webpUrl, license, licenseUrl, author, credit, sourcePage,
// approvedBy, updatedAt, focusX, focusY }. Only https images with a recorded license are accepted.
const isHttps = (x) => isStr(x) && /^https:\/\/[^\s"'<>]+$/.test(x);
const clampPct = (x) => { const n = Number(x); return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : 50; };

// Checks an admin edit or a seed row. Returns a list of problems (empty = ok).
export function portraitProblems(raw) {
  const p = [];
  if (!raw || typeof raw !== 'object') return ['not an object'];
  if (!isHttps(raw.url)) p.push('url must be an https link');
  if (raw.webpUrl != null && raw.webpUrl !== '' && !isHttps(raw.webpUrl)) p.push('webpUrl must be an https link');
  if (!isStr(raw.license) || !raw.license.trim()) p.push('license (or written permission) is required');
  if (raw.licenseUrl && !isHttps(raw.licenseUrl)) p.push('licenseUrl must be an https link');
  if (raw.sourcePage && !isHttps(raw.sourcePage)) p.push('sourcePage must be an https link');
  return p;
}

export function normalizePortrait(raw, warn = () => {}) {
  const id = raw && (isStr(raw.playerId) ? raw.playerId : isStr(raw.handle) ? slug(raw.handle) : null);
  if (!id) { warn('portrait without playerId, dropped'); return null; }
  const probs = portraitProblems(raw);
  if (probs.length) { warn(`portrait ${id}: ${probs.join('; ')}, dropped (initials avatar used)`); return null; }
  return {
    playerId: id, handle: isStr(raw.handle) ? raw.handle : null,
    url: raw.url, webpUrl: isHttps(raw.webpUrl) ? raw.webpUrl : null,
    license: raw.license.trim(), licenseUrl: raw.licenseUrl || null, author: raw.author || null,
    credit: raw.credit || [raw.author && `Photo: ${raw.author}`, raw.license].filter(Boolean).join(', '),
    sourcePage: raw.sourcePage || null, approvedBy: raw.approvedBy || null, updatedAt: raw.updatedAt || null,
    focusX: clampPct(raw.focusX ?? 50), focusY: clampPct(raw.focusY ?? 50),
  };
}

// Whole portraits.json document -> { portraits: { [playerId]: portrait }, list, warnings, errors, asOf }.
export function normalizePortraits(doc) {
  const warnings = [], errors = [];
  const out = { portraits: {}, list: [], warnings, errors, asOf: null };
  if (!doc || typeof doc !== 'object') { if (doc != null) errors.push('portraits file is not a JSON object'); return out; }
  out.asOf = doc.as_of || doc.asOf || null;
  const list = Array.isArray(doc) ? doc : doc.portraits;
  if (!Array.isArray(list)) { errors.push('portraits[] missing'); return out; }
  for (const r of list) {
    const p = normalizePortrait(r, (m) => warnings.push(m));
    if (!p) continue;
    if (out.portraits[p.playerId]) { warnings.push(`portrait ${p.playerId}: duplicate, first kept`); continue; }
    out.portraits[p.playerId] = p; out.list.push(p);
  }
  return out;
}

export { isUrl, isDate, isNum, isStr };
