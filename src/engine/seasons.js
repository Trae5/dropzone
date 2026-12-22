// Build V: the career's in-game date and the real competitive season it falls in.
// Season names and dates come only from data/maps.json (researched, sourced). Nothing here invents a season:
// when maps.json is missing or a date falls outside every listed season, the lobby shows the year only.
// The lobby look (palette + motif) is DropZone's own original art, picked from the season's theme words.
import { SEASON } from './config.js';

export const SEASONS_PER_YEAR = 6; // career seasons per in-game year (engine/career.js seasonYear)
const YEAR_DAYS = SEASON.days * SEASONS_PER_YEAR; // 336 career days map onto one calendar year

// Career day -> calendar date (ISO). Day 0 of the year is Jan 1; the 336 career days are spread over 365.
export function careerDate(state) {
  const s = state || {};
  const year = Number(s.year) || 2026;
  const seasonIdx = (((Number(s.season) || 1) - 1) % SEASONS_PER_YEAR + SEASONS_PER_YEAR) % SEASONS_PER_YEAR;
  const inYear = seasonIdx * SEASON.days + ((Number(s.day) || 0) % SEASON.days);
  const d = new Date(Date.UTC(year, 0, 1) + Math.round(inYear * (365 / YEAR_DAYS)) * 86400000);
  return d.toISOString().slice(0, 10);
}

// Flatten maps.json chapters into a dated season list (only rows that have a start date).
export function seasonList(mapsData) {
  const out = [];
  if (mapsData && Array.isArray(mapsData.seasons)) { // normalized shape (data/maps.js normalizeMaps)
    for (const x of mapsData.seasons) if (x && x.start) out.push({ id: String(x.id), chapter: x.chapter, season: x.season,
      name: cleanName(x.name, x), raw: String(x.name || ''), start: x.start, end: x.end || null, partial: x.verified !== 'verified' });
    return out.sort((a, b) => a.start.localeCompare(b.start));
  }
  const chs = (mapsData && Array.isArray(mapsData.chapters)) ? mapsData.chapters : [];
  for (const c of chs) for (const x of (c.seasons || [])) {
    if (!x || !x.release_start) continue;
    out.push({ id: String(x.id), chapter: x.chapter ?? c.chapter, season: x.season, name: cleanName(x.season_name, x), raw: String(x.season_name || ''),
      start: x.release_start, end: x.release_end || null, partial: x.verified !== 'verified' });
  }
  return out.sort((a, b) => a.start.localeCompare(b.start));
}
function cleanName(n, x) {
  const s = String(n || '').replace(/\s*\(.*?\)\s*/g, ' ').trim();
  if (!s || /^No official name/i.test(String(n || ''))) return `Chapter ${x.chapter} Season ${x.season}`;
  return s;
}
export function seasonLabel(se) {
  if (!se) return '';
  const ch = se.chapter === 'Infinite' ? 'Infinite' : `Chapter ${se.chapter}`;
  const sn = /^\d+$/.test(String(se.season)) ? `Season ${se.season}` : String(se.season);
  return `${ch} · ${sn}`;
}
// The season a date falls in (start <= date, and before the end or the next start).
export function seasonAt(list, iso) {
  let hit = null;
  for (const se of list || []) if (se.start <= iso && (!se.end || iso <= se.end)) hit = se;
  return hit;
}
export function seasonForState(list, state) { return seasonAt(list, careerDate(state)); }
// Seasons that had started by a date (used to gate Locker drops to what was out by then).
export function releasedBy(list, iso) { return (list || []).filter((se) => se.start <= iso); }

// ---- original lobby themes (DropZone art, not game art) ----
const PALETTES = [
  ['#0B2E6E', '#06122E', '#45B5FF', '#16335F'], ['#3B1257', '#120526', '#E07BFF', '#2A0F45'], ['#0D4A4A', '#04191B', '#3FF0C9', '#0B3434'],
  ['#5A1F12', '#1E0905', '#FF9F43', '#3D150C'], ['#14365A', '#081321', '#BFE3FF', '#1E4870'], ['#244012', '#0B1806', '#A6F04A', '#1B3010'],
  ['#4A0F2B', '#16040D', '#FF5C8A', '#350A1F'], ['#1F2A44', '#0A0F1C', '#FFD166', '#2A3858'], ['#062F4F', '#020F1C', '#00C2FF', '#0A3D63'],
  ['#3A2C0B', '#140F03', '#F7C948', '#2B2108'], ['#2D1B5E', '#0C0722', '#7FA7FF', '#21154A'], ['#0F3D2E', '#041611', '#55E6A5', '#0C2E23'],
];
const MOTIFS = [
  ['snow', /winter|snow|frost|ice|holiday/i], ['waves', /pirate|treasure|splash|water|pacific|shore|coast|sail/i],
  ['stars', /space|galactic|alien|invasion|future|meteor|infinite|cyber|override|zero/i], ['leaves', /primal|wild|jungle|hunters|myth/i],
  ['grid', /chrome|cubed|mega|shock|runners|showdown|super/i], ['sun', /vibin|resort|summer|paradise|wrecked|lawless/i],
];
function hash(str) { let x = 0; for (const ch of String(str)) x = (x * 31 + ch.charCodeAt(0)) >>> 0; return x; }
export function lobbyTheme(se, fallbackYear) {
  if (!se) { const i = hash(fallbackYear || 'dz') % PALETTES.length; return { id: `year-${fallbackYear}`, palette: PALETTES[i], motif: 'beams' }; }
  const m = MOTIFS.find(([, re]) => re.test(`${se.raw || ''} ${se.name}`));
  return { id: se.id, palette: PALETTES[hash(se.id) % PALETTES.length], motif: m ? m[0] : 'beams' };
}

// Original backdrop SVG markup (no figures). 320 x 180 viewBox.
export function lobbyBackdrop(theme) {
  const [top, bottom, acc, mid] = theme.palette;
  const id = `lb-${String(theme.id).replace(/[^a-z0-9]/gi, '')}`;
  const R = (seed, n) => Array.from({ length: n }, (_, i) => { const v = hash(`${seed}:${i}`); return [v % 320, (v >>> 9) % 110, (v >>> 17) % 3]; });
  let motif = '';
  if (theme.motif === 'snow') motif = R(theme.id, 26).map(([x, y, k]) => `<circle class="lb-fall f${k}" cx="${x}" cy="${y}" r="${1 + k * 0.5}" fill="#fff" opacity=".7"/>`).join('');
  else if (theme.motif === 'stars') motif = R(theme.id, 30).map(([x, y, k]) => `<circle class="lobby-spark s${k}" cx="${x}" cy="${y * 0.8}" r="${0.8 + k * 0.5}" fill="${k ? acc : '#fff'}"/>`).join('') + `<circle cx="262" cy="34" r="16" fill="${acc}" opacity=".22"/><circle cx="262" cy="34" r="10" fill="${acc}" opacity=".35"/>`;
  else if (theme.motif === 'waves') motif = [0, 1, 2].map((i) => `<path class="lb-wave w${i}" d="M-20 ${118 + i * 9} q20 -6 40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0" fill="none" stroke="${acc}" stroke-width="1.4" opacity="${0.5 - i * 0.12}"/>`).join('');
  else if (theme.motif === 'leaves') motif = R(theme.id, 9).map(([x, y, k]) => `<path class="lobby-spark s${k}" transform="translate(${x} ${y}) rotate(${k * 40})" d="M0 0 q6 -8 12 0 q-6 8 -12 0z" fill="${acc}" opacity=".55"/>`).join('');
  else if (theme.motif === 'grid') motif = Array.from({ length: 9 }, (_, i) => `<path d="M${160 + (i - 4) * 14} 112 L${160 + (i - 4) * 60} 180" stroke="${acc}" stroke-width=".6" opacity=".35"/>`).join('') + [118, 130, 148, 172].map((y) => `<path d="M0 ${y} H320" stroke="${acc}" stroke-width=".6" opacity=".3"/>`).join('');
  else if (theme.motif === 'sun') motif = `<circle cx="250" cy="46" r="26" fill="${acc}" opacity=".5"/><circle cx="250" cy="46" r="40" fill="${acc}" opacity=".12"/>`;
  else motif = [40, 120, 200, 280].map((x, i) => `<path class="lb-beam b${i % 2}" d="M${x} 0 L${x - 18} 150 L${x + 18} 150 Z" fill="${acc}" opacity=".08"/>`).join('');
  return `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient>` +
    `<radialGradient id="${id}-p" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="${acc}" stop-opacity=".55"/><stop offset="1" stop-color="${acc}" stop-opacity="0"/></radialGradient></defs>` +
    `<rect width="320" height="180" fill="url(#${id})"/>${motif}` +
    `<path d="M0 128 L48 108 L96 120 L150 100 L206 118 L262 102 L320 114 L320 180 L0 180 Z" fill="${mid}" opacity=".85"/>` +
    `<ellipse cx="160" cy="160" rx="70" ry="16" fill="url(#${id}-p)"/><ellipse cx="160" cy="160" rx="40" ry="7" fill="none" stroke="${acc}" stroke-width="1.2" opacity=".7"/>`;
}
