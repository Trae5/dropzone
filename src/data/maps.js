// Real Fortnite map database (Build M). Reads data/maps.json (built by tools/import_maps.py) plus the admin
// corrections overlay. Real maps only: unknown facts read "Not verified", and a season shows a map image only
// when that season's own image is recorded with status "available". There is never a fallback to another
// season's image. New chapters, seasons, POIs and map replacements arrive through data only.
export const MAP_NOT_VERIFIED = 'Not verified';
export const MAP_STATUSES = ['available', 'unavailable', 'image pending license'];
export const MAP_VERIFIED = ['verified', 'partial', 'unverified'];
export const POI_CHANGES = ['added', 'removed', 'renamed', 'changed', 'returned', 'kept'];
export const CHANGE_LABEL = { added: 'Added', removed: 'Removed', renamed: 'Renamed', changed: 'Changed', returned: 'Returned', kept: 'Kept' };
export const STATUS_LABEL = { available: 'Map available', unavailable: 'Map unavailable', 'image pending license': 'Image pending licence' };
export const VERIFIED_LABEL = { verified: 'Verified', partial: 'Partly verified', unverified: 'Not verified' };

const s = (v) => (v == null ? null : String(v).trim() || null);
const nvs = (v) => { const t = s(v); return t && !/^(not verified|unknown|unavailable|n\/a|tbd)$/i.test(t) ? t : null; };
const https = (v) => (/^https:\/\//.test(String(v || '')) ? String(v) : null);
const num = (v) => (typeof v === 'number' && isFinite(v) ? v : null);
const pct = (v) => { const n = num(v); return n != null && n >= 0 && n <= 100 ? n : null; };
const isoDate = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : null);
// Only a locally stored image (under the fortnite-maps asset folder) or an inlined data URL is ever shown.
const localImage = (v) => {
  const t = s(v);
  if (!t) return null;
  if (/^data:image\/(png|jpeg|webp);base64,/.test(t)) return t;
  return /^assets\/fortnite-maps\/chapter-(\d+|inf)\/season-[a-z0-9]+\/[\w.-]+\.(png|jpe?g|webp)$/i.test(t) && !t.includes('..') ? t : null;
};
// Chapters are numbered 1..n plus "Infinite" (sorted last). Season values: numbers, "OG", "MS", "MS1", "MS2".
export function chapterInfo(v) {
  const t = s(v);
  if (!t) return null;
  if (/^inf(inite)?$/i.test(t)) return { key: 'Infinite', order: 999, name: 'Infinite', slug: 'inf' };
  const n = Number(t);
  return Number.isInteger(n) && n > 0 ? { key: n, order: n, name: `Chapter ${n}`, slug: String(n) } : null;
}
export function seasonLabel(se) {
  const t = String(se || '');
  if (/^og$/i.test(t)) return 'OG';
  const m = /^ms(\d*)$/i.exec(t);
  if (m) return m[1] ? `Mini Season ${m[1]}` : 'Mini Season';
  return `Season ${t}`;
}
export const seasonSlug = (ch, se) => {
  const c = chapterInfo(ch); const k = c ? c.slug : String(ch); const t = String(se).toLowerCase();
  return t === 'og' ? `c${k}og` : /^ms\d*$/.test(t) ? `c${k}${t}` : `c${k}s${t}`;
};
export const shownMap = (v) => (v == null || v === '' ? MAP_NOT_VERIFIED : v);

// "D4" -> centre of that grid cell, in percent. Letter = column, number = row.
export function gridToPct(ref, cols = 10, rows = 10) {
  const m = /^\s*([A-Za-z])\s*(\d{1,2})\s*$/.exec(String(ref || ''));
  if (!m) return null;
  const c = m[1].toUpperCase().charCodeAt(0) - 65; const r = Number(m[2]) - 1;
  if (c < 0 || c >= cols || r < 0 || r >= rows) return null;
  return { x: Math.round(((c + 0.5) * 10000) / cols) / 100, y: Math.round(((r + 0.5) * 10000) / rows) / 100 };
}

export function normalizePoi(raw) {
  const x = raw || {};
  const name = nvs(x.name);
  if (!name) return null;
  const change = POI_CHANGES.includes(x.change) ? x.change : null;
  const src = https(x.source_url);
  let verified = MAP_VERIFIED.includes(x.verified) ? x.verified : 'unverified';
  if (verified !== 'unverified' && !src) verified = 'unverified';
  const sourceUrls = [src, ...(Array.isArray(x.source_urls) ? x.source_urls.map(https) : [])].filter((u, i, a) => u && a.indexOf(u) === i);
  return { name, type: nvs(x.type), change, previousName: nvs(x.previous_name), grid: s(x.grid_ref), x: pct(x.x_pct), y: pct(x.y_pct), sourceUrl: src, sourceUrls, verified };
}

export function normalizeSeason(raw, chapter) {
  const x = raw || {};
  const info = chapterInfo(x.chapter != null && x.chapter !== '' ? x.chapter : chapter);
  const se = s(x.season);
  if (!info || !se) return null;
  const ch = info.key;
  const id = s(x.id) || seasonSlug(ch, se);
  if (!/^[a-z0-9-]+$/.test(id)) return null;
  const status = MAP_STATUSES.includes(x.status) ? x.status : 'unavailable';
  const image = status === 'available' ? localImage(x.map_image) : null;
  const start = isoDate(x.release_start); const end = isoDate(x.release_end);
  const sources = (Array.isArray(x.sources) ? x.sources : []).map(https).filter(Boolean);
  const verified = MAP_VERIFIED.includes(x.verified) && (x.verified === 'unverified' || sources.length) ? x.verified : 'unverified';
  const storm = x.storm && nvs(x.storm.notes) ? { notes: nvs(x.storm.notes), sourceUrl: https(x.storm.source_url) } : null;
  const isOg = se.toLowerCase() === 'og';
  return {
    id, chapter: ch, chapterOrder: info.order, chapterName: info.name, season: isOg ? 'OG' : se,
    label: `${info.name} · ${seasonLabel(se)}`,
    name: nvs(x.season_name), start, end,
    status: image ? 'available' : (status === 'available' ? 'unavailable' : status),
    image, thumb: image ? (localImage(x.thumbnail) || image) : null,
    license: nvs(x.image_license), credit: nvs(x.image_credit),
    sourceUrl: https(x.image_source_url), licenseUrl: https(x.license_evidence_url),
    imageDir: s(x.image_dir), verified, sources, notes: nvs(x.notes), storm,
    pois: (Array.isArray(x.pois) ? x.pois : []).map(normalizePoi).filter(Boolean),
    prev: s(x.previous_version), flags: [],
  };
}

export function periodOf(se) {
  if (se.start && se.end) return `${se.start} to ${se.end}`;
  if (se.start) return `From ${se.start}`;
  return 'Release period not verified';
}

export function normalizeMaps(doc, overlay = null) {
  const d = doc && typeof doc === 'object' ? doc : {};
  const chapters = []; const seen = new Set();
  for (const c of Array.isArray(d.chapters) ? d.chapters : []) {
    const info = chapterInfo(c && c.chapter);
    if (!info) continue;
    const ch = info.key;
    const seasons = [];
    for (const r of Array.isArray(c.seasons) ? c.seasons : []) {
      const se = normalizeSeason(r, ch);
      if (se && !seen.has(se.id)) { seen.add(se.id); seasons.push(se); }
    }
    chapters.push({ chapter: ch, order: info.order, name: s(c.name) || info.name, countVerified: c.season_count_verified === true, countNote: nvs(c.season_count_note), seasons });
  }
  chapters.sort((a, b) => a.order - b.order);
  let seasons = chapters.flatMap((c) => c.seasons);
  seasons = applyMapOverlay(seasons, overlay);
  const byId = Object.fromEntries(seasons.map((x) => [x.id, x]));
  for (const c of chapters) c.seasons = c.seasons.map((x) => byId[x.id]);
  return { asOf: isoDate(d.as_of), chapters, seasons, byId };
}

export const seasonImage = (se) => (se && se.status === 'available' && se.image ? se.image : null); // never another season's
export const markersOf = (se) => (se ? se.pois.filter((p) => p.change !== 'removed' && p.x != null && p.y != null) : []);
export const previousOf = (data, se) => (se && se.prev && data.byId[se.prev]) || null;

// Season-to-season changes. Research-marked changes always count; name differences are only inferred when both
// seasons have researched POIs (otherwise an un-researched previous season would make everything look "added").
export function diffSeasons(prev, cur) {
  const out = { added: [], removed: [], renamed: [], changed: [], returned: [], explicit: false, prevResearched: !!(prev && prev.pois.length), curResearched: !!(cur && cur.pois.length) };
  if (!cur) return out;
  const key = (t) => String(t || '').toLowerCase();
  const live = cur.pois.filter((p) => p.change !== 'removed');
  const curNames = new Set(live.map((p) => key(p.name)));
  const fromNames = new Set(cur.pois.filter((p) => p.change === 'renamed' && p.previousName).map((p) => key(p.previousName)));
  out.renamed = cur.pois.filter((p) => p.change === 'renamed').map((p) => ({ name: p.name, from: p.previousName }));
  out.changed = cur.pois.filter((p) => p.change === 'changed').map((p) => ({ name: p.name }));
  out.returned = cur.pois.filter((p) => p.change === 'returned').map((p) => ({ name: p.name }));
  // When the research marks changes on this season (added/removed/renamed/changed/returned), those markings are
  // the record and nothing is inferred on top: research lists are often partial, and name inference would invent
  // removals. Name differences are inferred only for a season with no change markings at all.
  out.explicit = cur.pois.some((p) => p.change && p.change !== 'kept');
  const added = new Set(cur.pois.filter((p) => p.change === 'added').map((p) => p.name));
  const removed = new Set(cur.pois.filter((p) => p.change === 'removed').map((p) => p.name));
  if (!out.explicit && out.prevResearched && out.curResearched) {
    const prevNames = new Set(prev.pois.filter((p) => p.change !== 'removed').map((p) => key(p.name)));
    for (const p of live) if (!prevNames.has(key(p.name)) && p.change !== 'renamed' && p.change !== 'returned') added.add(p.name);
    for (const p of prev.pois) if (p.change !== 'removed' && !curNames.has(key(p.name)) && !fromNames.has(key(p.name))) removed.add(p.name);
  }
  out.added = [...added].sort().map((name) => ({ name }));
  out.removed = [...removed].sort().map((name) => ({ name }));
  return out;
}

// ---- admin corrections (season-level facts only; images, licences and POIs come from the importer) ----
export const EDITABLE_MAP = [
  ['season_name', 'Season name'], ['release_start', 'Release start (YYYY-MM-DD)'], ['release_end', 'Release end (YYYY-MM-DD)'],
  ['image_credit', 'Image credit'], ['storm_notes', 'Storm info'], ['note', 'Admin note'],
];
export function mapCorrectionProblems(c, ids) {
  const out = [];
  if (!c || typeof c !== 'object') return ['Each correction must be an object'];
  if (!ids.has(c.id)) out.push(`Unknown season id "${c.id}": corrections only change seasons already in the map database`);
  if (!EDITABLE_MAP.some(([k]) => k === c.field)) out.push(`Field "${c.field}" can't be edited here`);
  if (!/^https:\/\//.test(String(c.source_url || ''))) out.push('Every correction needs an https source link');
  if ((c.field === 'release_start' || c.field === 'release_end') && c.value && !isoDate(c.value)) out.push('Dates must be YYYY-MM-DD');
  if (String(c.value || '').length > 300) out.push('Value is too long (300 characters max)');
  return out;
}
export function previewMapCorrections(text, seasons) {
  let list;
  try { list = JSON.parse(String(text || '')); } catch { return { valid: [], invalid: [{ index: 0, problems: ['Not valid JSON'] }] }; }
  if (!Array.isArray(list)) list = [list];
  const ids = new Set(seasons.map((x) => x.id));
  const valid = []; const invalid = [];
  list.forEach((c, i) => { const pr = mapCorrectionProblems(c, ids); if (pr.length) invalid.push({ index: i + 1, problems: pr }); else valid.push({ id: c.id, field: c.field, value: s(c.value), source_url: c.source_url }); });
  return { valid, invalid };
}
export function applyMapOverlay(seasons, overlay) {
  const corr = (overlay && overlay.corrections) || [];
  if (!corr.length) return seasons;
  return seasons.map((x) => {
    const mine = corr.filter((c) => c.id === x.id);
    if (!mine.length) return x;
    const q = { ...x, flags: [...x.flags], sources: [...x.sources] };
    for (const c of mine) {
      if (c.field === 'season_name') q.name = nvs(c.value);
      else if (c.field === 'release_start') q.start = isoDate(c.value);
      else if (c.field === 'release_end') q.end = isoDate(c.value);
      else if (c.field === 'image_credit') q.credit = nvs(c.value);
      else if (c.field === 'storm_notes') q.storm = nvs(c.value) ? { notes: nvs(c.value), sourceUrl: https(c.source_url) } : null;
      else if (c.field === 'note') q.flags.push(`Admin note: ${c.value}`);
      if (https(c.source_url) && !q.sources.includes(c.source_url)) q.sources.push(c.source_url);
      if (q.verified === 'unverified' && q.sources.length) q.verified = 'partial';
    }
    return q;
  });
}

// Image credits/licences for the Credits page: only seasons whose map is actually shown.
export const mapCredits = (data) => (data ? data.seasons.filter((x) => seasonImage(x)).map((x) => ({ id: x.id, label: x.label, credit: x.credit, license: x.license, sourceUrl: x.sourceUrl, licenseUrl: x.licenseUrl })) : []);
