// Tournament History & Era Archive: pure data rules shared by the browser (LocalAdapter, pages) and the Worker.
// Records come from data/tournaments.json (local) or the D1 history_* tables (server). Nothing here invents a
// tournament, a date, a prize pool or a result: a missing value stays null and the UI says "Not verified".
// Every record must carry at least one https source; records without one are rejected, not shown.

// Eras exactly as Ricky listed them (SPEC_from_Ricky.md, Dec 20 02:21). Chapter 1 also holds 2018 events.
export const HISTORY_ERAS = [
  { id: 'ch1', title: 'Chapter 1 (2019)', years: [2018, 2019], chapter: 1, note: 'Also holds 2018 Skirmish-era events, labelled by year.' },
  { id: 'ch2', title: 'Chapter 2 (2019–2021)', years: [2019, 2020, 2021], chapter: 2, note: '' },
  { id: 'ch3', title: 'Chapter 3 (2022)', years: [2022], chapter: 3, note: '' },
  { id: 'fncs-2023', title: '2023 FNCS Majors', years: [2023], chapter: null, note: '' },
  { id: 'fncs-2024', title: '2024 FNCS Season', years: [2024], chapter: null, note: '' },
  { id: 'fncs-2025', title: '2025 FNCS Season', years: [2025], chapter: null, note: '' },
  { id: 'fncs-2026', title: '2026 FNCS Season', years: [2026], chapter: null, note: '' },
  { id: 'fncs-2027', title: '2027 (Upcoming)', years: [2027], chapter: null, note: 'Announced 2027 events only, shown as Upcoming.' },
];
export const LAST_YEAR = 2027;
export const ERA_IDS = HISTORY_ERAS.map((e) => e.id);

// Regions as named in the spec. A record lists only the regions that actually took part.
export const HISTORY_REGIONS = [
  { id: 'NA', label: 'North America (one region)' },
  { id: 'NAE', label: 'NA East' }, { id: 'NAW', label: 'NA West' }, { id: 'NAC', label: 'NA Central' },
  { id: 'EU', label: 'Europe' }, { id: 'BR', label: 'Brazil' }, { id: 'ASIA', label: 'Asia' },
  { id: 'OCE', label: 'Oceania' }, { id: 'ME', label: 'Middle East' },
];
const REGION_IDS = HISTORY_REGIONS.map((r) => r.id);
export const regionLabel = (id) => (HISTORY_REGIONS.find((r) => r.id === id) || { label: id }).label;

export const MODES = [
  { id: 'solo', label: 'Solo' }, { id: 'duo', label: 'Duo' }, { id: 'trio', label: 'Trio' }, { id: 'squad', label: 'Squads' },
];
export const modeLabel = (id) => (MODES.find((m) => m.id === id) || { label: 'Not verified' }).label;

// Categories map to the archive's nav sections.
export const CATEGORIES = [
  { id: 'fncs', label: 'FNCS' },
  { id: 'cash_cup', label: 'Cash Cups' },
  { id: 'cosmetic', label: 'Skin & Cosmetic Cups' },
  { id: 'platform', label: 'Platform Cups' },
  { id: 'special', label: 'Special Events' },
  { id: 'third_party', label: 'Third-Party Events' },
];
const CATEGORY_IDS = CATEGORIES.map((c) => c.id);
export const categoryLabel = (id) => (CATEGORIES.find((c) => c.id === id) || { label: 'Uncategorised' }).label;

export const SECTIONS = [
  { id: 'overview', label: 'Overview' },
  { id: 'all', label: 'All Tournaments' },
  ...CATEGORIES,
  { id: 'archive', label: 'Historical Archive' },
];

export const STAGE_KINDS = ['qualifier', 'semifinal', 'final', 'session', 'other'];
export const VERIFIED = ['verified', 'partial', 'unverified'];
// Accuracy hierarchy (lower = stronger). Each source on a record names its kind.
export const SOURCE_KINDS = [
  { id: 'epic', label: 'Epic announcement', rank: 1 },
  { id: 'rules', label: 'Competitive Rules Library', rank: 2 },
  { id: 'official', label: 'Official tournament announcement', rank: 3 },
  { id: 'broadcast', label: 'Broadcast / archived results', rank: 4 },
  { id: 'tracker', label: 'Fortnite Tracker', rank: 5 },
  { id: 'archive', label: 'Esports archive', rank: 6 },
];
const SOURCE_RANK = Object.fromEntries(SOURCE_KINDS.map((s) => [s.id, s.rank]));
export const IMAGE_KINDS = ['logo', 'poster', 'promo', 'archive']; // priority order
export const PAGE_SIZE = 12;

const HTTPS = /^https:\/\/[^\s]+$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[a-z0-9][a-z0-9-]{0,79}$/;
const s = (x, n = 200) => (typeof x === 'string' && x.trim() ? x.trim().slice(0, n) : null);
const date = (x) => (typeof x === 'string' && DATE.test(x) && !Number.isNaN(Date.parse(x + 'T00:00:00Z')) ? x : null);
const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : (typeof x === 'string' && x.trim() !== '' && Number.isFinite(Number(x)) ? Number(x) : null));
const pick = (o, ...keys) => { for (const k of keys) if (o && o[k] !== undefined && o[k] !== null) return o[k]; return undefined; };
const list = (x) => (Array.isArray(x) ? x : (typeof x === 'string' && x.trim() ? x.split(/[;|]/).map((v) => v.trim()).filter(Boolean) : []));
export const historySlug = (x) => String(x || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);

export function eraForYear(year) {
  if (year === 2018) return 'ch1';
  const e = HISTORY_ERAS.find((x) => x.years.includes(year));
  return e ? e.id : null;
}

function normSource(x) {
  const o = typeof x === 'string' ? { url: x } : (x || {});
  const url = s(o.url, 2000);
  if (!url || !HTTPS.test(url)) return null;
  const kind = SOURCE_RANK[o.kind] ? o.kind : 'archive';
  return { url, label: s(o.label, 160) || hostOfUrl(url), kind, checked: date(pick(o, 'checked', 'checked_on')) };
}
export function hostOfUrl(u) { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return 'source'; } }

// Turn one raw record (snake_case JSON, CSV row or admin edit) into the canonical shape, plus its problems.
export function normalizeTournament(raw) {
  const r = raw || {};
  const problems = [];
  const name = s(pick(r, 'name', 'official_name', 'title'), 160);
  if (!name) problems.push('name is required');
  const startDate = date(pick(r, 'start_date', 'startDate'));
  const endDate = date(pick(r, 'end_date', 'endDate')) || null;
  if (pick(r, 'start_date', 'startDate') && !startDate) problems.push('start date must be YYYY-MM-DD');
  if (pick(r, 'end_date', 'endDate') && !endDate) problems.push('end date must be YYYY-MM-DD');
  if (startDate && endDate && endDate < startDate) problems.push('end date is before start date');
  let year = num(pick(r, 'year'));
  if (!year && startDate) year = Number(startDate.slice(0, 4));
  if (year && (year < 2018 || year > LAST_YEAR)) problems.push(`year must be 2018 to ${LAST_YEAR}`);
  let era = s(pick(r, 'era', 'era_id', 'eraId'), 20);
  if (era && !ERA_IDS.includes(era)) { problems.push(`unknown era "${era}"`); era = null; }
  if (!era && year) era = eraForYear(year);
  const id = s(pick(r, 'id'), 80) || (name ? historySlug(`${name}${startDate ? '-' + startDate : year ? '-' + year : ''}`) : null);
  if (!id || !ID.test(id)) problems.push('id must be lowercase letters, numbers and dashes');
  const category = CATEGORY_IDS.includes(pick(r, 'category')) ? r.category : null;
  if (pick(r, 'category') && !category) problems.push(`unknown category "${r.category}"`);
  const modeRaw = String(pick(r, 'mode', 'team_format') || '').toLowerCase().replace(/s$/, '');
  const mode = MODES.some((m) => m.id === modeRaw) ? modeRaw : null;
  const regionsRaw = list(pick(r, 'regions', 'region')).map((x) => String(x).toUpperCase());
  const badRegions = regionsRaw.filter((x) => !REGION_IDS.includes(x));
  if (badRegions.length) problems.push(`unknown region ${badRegions.join(', ')}`);
  const regions = [...new Set(regionsRaw.filter((x) => REGION_IDS.includes(x)))];
  const sources = [...list(pick(r, 'sources')).map(normSource), normSource(pick(r, 'source_url', 'sourceUrl'))].filter(Boolean)
    .filter((x, i, a) => a.findIndex((y) => y.url === x.url) === i)
    .sort((a, b) => SOURCE_RANK[a.kind] - SOURCE_RANK[b.kind]);
  if (!sources.length) problems.push('at least one https source is required');
  const stages = (Array.isArray(r.stages) ? r.stages : []).map((st, i) => {
    const sd = date(pick(st, 'start_date', 'startDate')); const ed = date(pick(st, 'end_date', 'endDate'));
    if (sd && ed && ed < sd) problems.push(`stage ${i + 1}: end date is before start date`);
    return {
      id: s(st.id, 80) || `stage-${i + 1}`, name: s(st.name, 120) || `Stage ${i + 1}`,
      kind: STAGE_KINDS.includes(st.kind) ? st.kind : 'other', startDate: sd, endDate: ed,
      regions: list(st.regions).map((x) => String(x).toUpperCase()).filter((x) => REGION_IDS.includes(x)),
      notes: s(st.notes, 400),
    };
  });
  const results = (Array.isArray(r.results) ? r.results : []).map((x) => ({
    stage: s(x.stage, 80), region: REGION_IDS.includes(String(x.region || '').toUpperCase()) ? String(x.region).toUpperCase() : null,
    placement: num(x.placement), players: list(x.players).map((p) => s(String(p), 60)).filter(Boolean), team: s(x.team, 80),
    points: num(x.points), earnings: num(x.earnings), currency: s(x.currency, 3) || 'USD',
  })).filter((x) => x.placement && (x.players.length || x.team));
  const pp = pick(r, 'prize_pool', 'prizePool');
  const prizePool = pp && num(typeof pp === 'object' ? pp.amount : pp) != null
    ? { amount: num(typeof pp === 'object' ? pp.amount : pp), currency: s(pp.currency, 3) || 'USD' } : null;
  const cosmeticRewards = list(pick(r, 'cosmetic_rewards', 'cosmeticRewards')).map((c) => (typeof c === 'string' ? { name: s(c, 120), kind: null } : { name: s(c.name, 120), kind: s(c.kind, 40) })).filter((c) => c.name);
  let verified = VERIFIED.includes(r.verified) ? r.verified : 'unverified';
  // Researcher flags: conflicting sources and open gaps, kept word for word with where they came from.
  const conflicts = (Array.isArray(r.conflicts) ? r.conflicts : []).map((c) => (typeof c === 'string'
    ? { kind: 'conflict', text: s(c, 600), ref: null }
    : { kind: c && ['gap', 'source'].includes(c.kind) ? c.kind : 'conflict', text: s(c && c.text, 600), ref: s(c && c.ref, 160) })).filter((c) => c.text).slice(0, 20);
  const statusRaw = s(pick(r, 'event_status', 'eventStatus'), 20);
  const eventStatus = ['Completed', 'Upcoming', 'Live', 'Cancelled'].includes(statusRaw) ? statusRaw : null;
  return {
    t: {
      id, name, series: s(pick(r, 'series', 'parent_series'), 120), era, year: year || null,
      chapter: num(pick(r, 'chapter')), season: s(String(pick(r, 'season') ?? ''), 40), category, mode, regions,
      platform: s(pick(r, 'platform', 'platform_restrictions'), 80), host: pick(r, 'host') === 'third_party' || category === 'third_party' ? 'third_party' : 'epic',
      startDate, endDate, timeZone: s(pick(r, 'time_zone', 'timeZone'), 40), stages, results, prizePool, cosmeticRewards,
      qualification: s(pick(r, 'qualification'), 400), notes: s(pick(r, 'notes', 'history'), 1200), sources, verified,
      conflicts, eventStatus, format: s(pick(r, 'format'), 400), venue: s(pick(r, 'venue'), 160),
      regionNote: s(pick(r, 'region_note', 'regionNote'), 200), naStructure: s(pick(r, 'na_structure', 'naStructure'), 120),
      prizeText: s(pick(r, 'prize_text', 'prizeText'), 300), resultsText: s(pick(r, 'results_text', 'resultsText'), 600),
      dateText: s(pick(r, 'date_text', 'dateText'), 200), importRef: s(pick(r, 'import_ref', 'importRef'), 200),
    },
    problems,
  };
}

export function tournamentStatus(t, today = new Date().toISOString().slice(0, 10)) {
  if (t.eventStatus === 'Cancelled') return 'Cancelled';
  if (!t.startDate) return t.eventStatus === 'Upcoming' ? 'Upcoming' : 'Dates not verified';
  const end = t.endDate || t.startDate;
  if (end < today) return 'Completed';
  if (t.startDate > today) return 'Upcoming';
  return 'Live';
}

// Whole file. Accepts { as_of, tournaments: [...] } or a bare array. Bad records go to `rejected` with reasons.
export function normalizeHistory(doc) {
  const rows = Array.isArray(doc) ? doc : (doc && Array.isArray(doc.tournaments) ? doc.tournaments : []);
  const tournaments = []; const rejected = []; const seen = new Set();
  for (const raw of rows) {
    const { t, problems } = normalizeTournament(raw);
    if (problems.length) { rejected.push({ id: t.id, name: t.name, problems }); continue; }
    if (seen.has(t.id)) { rejected.push({ id: t.id, name: t.name, problems: ['duplicate id'] }); continue; }
    seen.add(t.id); tournaments.push(t);
  }
  tournaments.sort((a, b) => (b.startDate || String(b.year || '')).localeCompare(a.startDate || String(a.year || '')) || a.name.localeCompare(b.name));
  const notes = doc && !Array.isArray(doc) ? (doc.research_notes || doc.researchNotes) : null;
  const researchNotes = (Array.isArray(notes) ? notes : []).map((n) => ({ kind: n && n.kind === 'gap' ? 'gap' : 'conflict', text: s(n && n.text, 600), ref: s(n && n.ref, 160) })).filter((n) => n.text).slice(0, 100);
  return { asOf: (doc && (doc.as_of || doc.asOf)) || null, tournaments, rejected, researchNotes, status: tournaments.length ? 'ok' : 'empty' };
}

// Image manifest: tournament id -> locally stored official logo/poster. Never hotlinked: `file` must sit under
// assets/tournaments/<id>/; `source_url` records where it was archived from. `usable:false` hides it.
export function normalizeTournamentImages(doc) {
  const rows = Array.isArray(doc) ? doc : (doc && Array.isArray(doc.images) ? doc.images : []);
  const byId = {}; const errors = [];
  for (const r of rows) {
    const tid = s(pick(r, 'tournament_id', 'tournamentId'), 80);
    const file = s(r.file, 300);
    const sourceUrl = s(pick(r, 'source_url', 'sourceUrl'), 2000);
    const kind = IMAGE_KINDS.includes(r.kind) ? r.kind : null;
    const dataUrl = typeof r.data_url === 'string' && /^data:image\/(png|jpeg|webp);base64,/.test(r.data_url) ? r.data_url : null;
    const p = [];
    if (!tid || !ID.test(tid)) p.push('tournament_id');
    if (!dataUrl && !(file && tid && file.startsWith(`assets/tournaments/${tid}/`) && /\.(png|jpe?g|webp)$/i.test(file) && !file.includes('..'))) p.push('file must be assets/tournaments/<id>/NAME.png|jpg|webp');
    if (!kind) p.push('kind must be logo, poster, promo or archive');
    if (!sourceUrl || !HTTPS.test(sourceUrl)) p.push('source_url (https) is required');
    if (p.length) { errors.push({ tournamentId: tid, problems: p }); continue; }
    if (r.usable !== true) continue; // official logos show only once explicitly marked usable
    const img = { tournamentId: tid, file, dataUrl, kind, sourceUrl, license: s(r.license, 200) || 'Property of Epic Games', attribution: s(r.attribution, 300) || 'Logo © Epic Games', source: s(r.source, 40) || 'archived_official' };
    const cur = byId[tid];
    if (!cur || IMAGE_KINDS.indexOf(kind) < IMAGE_KINDS.indexOf(cur.kind)) byId[tid] = img;
  }
  return { images: byId, errors, asOf: (doc && (doc.as_of || doc.asOf)) || null };
}

// Filters: section, era, year, chapter, season, category, mode, region, platform, cosmetic, prize, status, q.
export function filterHistory(list, f = {}, today) {
  const q = String(f.q || '').trim().toLowerCase();
  return list.filter((t) => {
    if (f.section && !['overview', 'all', 'archive'].includes(f.section) && t.category !== f.section) return false;
    if (f.section === 'archive' && tournamentStatus(t, today) !== 'Completed') return false;
    if (f.era && t.era !== f.era) return false;
    if (f.year && t.year !== Number(f.year)) return false;
    if (f.chapter && t.chapter !== Number(f.chapter)) return false;
    if (f.season && t.season !== String(f.season)) return false;
    if (f.category && t.category !== f.category) return false;
    if (f.mode && t.mode !== f.mode) return false;
    if (f.region && !t.regions.includes(f.region)) return false;
    if (f.platform && t.platform !== f.platform) return false;
    if (f.cosmetic === 'yes' && !t.cosmeticRewards.length) return false;
    if (f.prize === 'yes' && !t.prizePool) return false;
    if (f.status && tournamentStatus(t, today) !== f.status) return false;
    if (f.verified && t.verified !== f.verified) return false;
    if (f.conflicts === 'yes' && !(t.conflicts || []).length) return false;
    if (q) {
      const hay = [t.name, t.series, t.season, categoryLabel(t.category), t.year, ...t.results.flatMap((r) => [...r.players, r.team])].filter(Boolean).join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}
export function facets(list) {
  const uniq = (xs) => [...new Set(xs.filter((x) => x !== null && x !== undefined && x !== ''))];
  return {
    years: uniq(list.map((t) => t.year)).sort(), seasons: uniq(list.map((t) => t.season)).sort(),
    chapters: uniq(list.map((t) => t.chapter)).sort(), platforms: uniq(list.map((t) => t.platform)).sort(),
    regions: REGION_IDS.filter((r) => list.some((t) => t.regions.includes(r))),
    modes: MODES.map((m) => m.id).filter((m) => list.some((t) => t.mode === m)),
  };
}
export function paginate(list, page = 1, size = PAGE_SIZE) {
  const pages = Math.max(1, Math.ceil(list.length / size));
  const p = Math.min(Math.max(1, Number(page) || 1), pages);
  return { items: list.slice((p - 1) * size, p * size), page: p, pages, total: list.length };
}

// Duplicates: same id, or same name (case/spacing ignored) on the same start date.
export function findDuplicates(incoming, existing) {
  const key = (t) => `${historySlug(t.name)}|${t.startDate || t.year || ''}`;
  const ids = new Set(existing.map((t) => t.id)); const keys = new Set(existing.map(key));
  const out = []; const seenIds = new Set(); const seenKeys = new Set();
  for (const t of incoming) {
    const why = ids.has(t.id) || seenIds.has(t.id) ? 'same id' : keys.has(key(t)) || seenKeys.has(key(t)) ? 'same name and date' : null;
    if (why) out.push({ id: t.id, name: t.name, why });
    seenIds.add(t.id); seenKeys.add(key(t));
  }
  return out;
}

// Import preview (JSON array/document or CSV). Nothing is saved here: the admin page publishes only `valid`.
export function previewImport(text, existing = []) {
  let rows = [];
  const raw = String(text || '').trim();
  if (!raw) return { valid: [], rejected: [], duplicates: [], error: 'The file is empty.' };
  if (raw[0] === '{' || raw[0] === '[') {
    try { const d = JSON.parse(raw); rows = Array.isArray(d) ? d : (d.tournaments || []); } catch { return { valid: [], rejected: [], duplicates: [], error: 'That JSON could not be read.' }; }
  } else rows = parseCsv(raw);
  const valid = []; const rejected = [];
  for (const r of rows) { const { t, problems } = normalizeTournament(r); (problems.length ? rejected.push({ id: t.id, name: t.name, problems }) : valid.push(t)); }
  const duplicates = findDuplicates(valid, existing);
  const dupIds = new Set(duplicates.map((d) => d.id));
  return { valid: valid.filter((t) => !dupIds.has(t.id)), rejected, duplicates, error: null };
}
export function parseCsv(text) {
  const rows = []; let row = []; let cell = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; continue; }
    if (c === '"') q = true; else if (c === ',') { row.push(cell); cell = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows.filter((r) => r.some((x) => x.trim()));
  if (!head) return [];
  const keys = head.map((k) => k.trim().toLowerCase());
  return body.map((r) => { const o = {}; keys.forEach((k, i) => { if (r[i] !== undefined && r[i].trim() !== '') o[k] = r[i].trim(); }); if (o.prize_pool) o.prize_pool = { amount: o.prize_pool, currency: o.currency || 'USD' }; return o; });
}

// Completeness tracker. Counts what is imported and what is missing; it never claims a percentage of
// "all Fortnite tournaments" because that total is not known yet.
export function completeness(list, images = {}) {
  const years = {};
  for (let y = 2018; y <= LAST_YEAR; y++) years[y] = list.filter((t) => t.year === y).length;
  return {
    total: list.length,
    years,
    yearsWithRecords: Object.values(years).filter(Boolean).length,
    erasWithRecords: ERA_IDS.filter((e) => list.some((t) => t.era === e)).length,
    seriesDiscovered: new Set(list.map((t) => t.series).filter(Boolean)).size,
    seasonsCovered: new Set(list.map((t) => `${t.year}|${t.season}`).filter((k) => !k.endsWith('|null'))).size,
    cosmeticEvents: list.filter((t) => t.category === 'cosmetic' || t.cosmeticRewards.length).length,
    byCategory: Object.fromEntries(CATEGORIES.map((c) => [c.id, list.filter((t) => t.category === c.id).length])),
    missingLogos: list.filter((t) => !images[t.id]).length,
    missingDates: list.filter((t) => !t.startDate).length,
    missingResults: list.filter((t) => !t.results.length).length,
    missingPrize: list.filter((t) => !t.prizePool).length,
    unverified: list.filter((t) => t.verified !== 'verified').length,
    byVerified: Object.fromEntries(VERIFIED.map((v) => [v, list.filter((t) => t.verified === v).length])),
    withConflicts: list.filter((t) => (t.conflicts || []).some((c) => c.kind === 'conflict')).length,
    upcoming: list.filter((t) => tournamentStatus(t) === 'Upcoming').length,
    totalKnown: null, // not measured: never shown as 100%
  };
}

// Career calendar hook: real tournaments in the same year as the career season, informational only.
export function historyForYear(list, year) {
  return list.filter((t) => t.year === year && t.startDate).map((t) => ({
    id: t.id, name: t.name, startDate: t.startDate, endDate: t.endDate, mode: t.mode, regions: t.regions, category: t.category, verified: t.verified,
  }));
}

// Local admin overlay: edits saved in the browser (dev stand-in for the D1 tables), applied over the seed file.
export function applyOverlay(seedDoc, overlay) {
  const base = normalizeHistory(seedDoc);
  const byId = new Map(base.tournaments.map((t) => [t.id, t]));
  for (const t of (overlay && overlay.tournaments) || []) {
    const { t: n, problems } = normalizeTournament(t);
    if (!problems.length) byId.set(n.id, n);
  }
  for (const id of (overlay && overlay.deleted) || []) byId.delete(id);
  return normalizeHistory({ as_of: base.asOf, research_notes: base.researchNotes, tournaments: [...byId.values()].map(toRaw) });
}
// Canonical -> raw (snake_case) so records round-trip through normalizeTournament and the server.
export function toRaw(t) {
  return {
    id: t.id, name: t.name, series: t.series, era: t.era, year: t.year, chapter: t.chapter, season: t.season, category: t.category,
    mode: t.mode, regions: t.regions, platform: t.platform, host: t.host, start_date: t.startDate, end_date: t.endDate, time_zone: t.timeZone,
    stages: t.stages.map((x) => ({ id: x.id, name: x.name, kind: x.kind, start_date: x.startDate, end_date: x.endDate, regions: x.regions, notes: x.notes })),
    results: t.results, prize_pool: t.prizePool, cosmetic_rewards: t.cosmeticRewards, qualification: t.qualification, notes: t.notes,
    sources: t.sources, verified: t.verified, conflicts: t.conflicts || [], event_status: t.eventStatus || null,
    format: t.format || null, venue: t.venue || null, region_note: t.regionNote || null, na_structure: t.naStructure || null,
    prize_text: t.prizeText || null, results_text: t.resultsText || null, date_text: t.dateText || null, import_ref: t.importRef || null,
  };
}

// Per-occurrence entries grouped under their parent series (Summer Skirmish Wk1..Wk8 -> "Summer Skirmish").
export function groupBySeries(list) {
  const groups = new Map();
  for (const t of list) {
    const key = t.series || t.name;
    if (!groups.has(key)) groups.set(key, { series: key, items: [] });
    groups.get(key).items.push(t);
  }
  const out = [...groups.values()];
  for (const g of out) {
    g.items.sort((a, b) => (a.startDate || '').localeCompare(b.startDate || '') || a.name.localeCompare(b.name));
    g.first = g.items[0].startDate || null; g.last = g.items[g.items.length - 1].endDate || g.items[g.items.length - 1].startDate || null;
    g.years = [...new Set(g.items.map((t) => t.year).filter(Boolean))].sort();
  }
  return out.sort((a, b) => (b.first || '').localeCompare(a.first || '') || a.series.localeCompare(b.series));
}

// North America's region split per year, only from what the records show. Never guessed.
export function naStructureByYear(list) {
  const years = {};
  for (const t of list) {
    if (!t.year) continue;
    const y = years[t.year] || (years[t.year] = { year: t.year, regions: new Set(), notes: new Set() });
    for (const r of t.regions) if (r === 'NA' || r.startsWith('NA')) y.regions.add(r);
    if (t.naStructure) y.notes.add(t.naStructure);
  }
  return Object.values(years).sort((a, b) => a.year - b.year).map((y) => {
    const regions = [...y.regions].sort();
    let label = 'Not verified';
    if (regions.includes('NAE') || regions.includes('NAW')) label = regions.includes('NAC') ? 'Split: NA East, NA Central, NA West' : 'Split: NA East / NA West';
    else if (regions.includes('NA')) label = 'One NA region in these records';
    return { year: y.year, regions, label, notes: [...y.notes], naCentralSeen: regions.includes('NAC') };
  });
}
