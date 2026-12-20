// Tournament History archive: era navigation, section tabs, filters, search, paging, logo-led cards and a
// detail page. Everything comes from structured data (data/tournaments.json + admin edits); nothing is
// hard-coded or guessed. Missing facts read "Not verified" / "Unavailable".
import { h, region, clear } from '../components/dom.js';
import { Card, PageHead, Button, LinkButton, TextField, ChoiceField, EmptyState, ErrorState, fmtMoney } from '../components/ui.js';
import { TournamentLogo, tournamentImageFor, setTournamentImageIndex } from '../components/tournament_logo.js';
import { HISTORY_ERAS, SECTIONS, CATEGORIES, MODES, regionLabel, modeLabel, categoryLabel, SOURCE_KINDS,
  tournamentStatus, filterHistory, facets, paginate, groupBySeries, naStructureByYear, completeness, LAST_YEAR } from '../data/history.js';
import { Page } from '../components/layout.js';

export const NOT_VERIFIED = 'Not verified';
export const UNAVAILABLE = 'Unavailable';
export const EPIC_DISCLAIMER = 'Fan project, not affiliated with or endorsed by Epic Games; logos are property of Epic Games.';

const eraTitle = (id) => (HISTORY_ERAS.find((e) => e.id === id) || { title: NOT_VERIFIED }).title;
const sourceKind = (id) => (SOURCE_KINDS.find((k) => k.id === id) || { label: 'Source' }).label;
const VERIFIED_LABEL = { verified: 'Verified', partial: 'Partly verified', unverified: NOT_VERIFIED };
const STATUS_CLASS = { Completed: 'st-done', Upcoming: 'st-next', Live: 'st-live' };
const VPU = { verified: 'V', partial: 'P', unverified: 'U' };

export function fmtDay(d) {
  if (!d) return null;
  const x = new Date(d + 'T00:00:00Z');
  return Number.isNaN(x.getTime()) ? null : x.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}
export function dateRange(a, b) {
  if (!a) return NOT_VERIFIED;
  return b && b !== a ? `${fmtDay(a)} to ${fmtDay(b)}` : fmtDay(a);
}
const money = (p) => (p ? (p.currency === 'USD' ? fmtMoney(p.amount) : `${p.amount.toLocaleString('en-US')} ${p.currency}`) : null);
const regionsText = (rs) => (rs && rs.length ? rs.map(regionLabel).join(', ') : NOT_VERIFIED);

function StatusPill(t) {
  const st = tournamentStatus(t);
  return h('span.hstatus', { class: STATUS_CLASS[st] || 'st-unk' }, st);
}
function VerifiedPill(t) {
  return h('span.hverified', { class: 'v-' + t.verified, title: 'Research status code ' + (VPU[t.verified] || 'U') },
    h('b.hvpu', { 'aria-hidden': 'true' }, VPU[t.verified] || 'U'), ' ', VERIFIED_LABEL[t.verified] || NOT_VERIFIED);
}
const NOTE_TAG = { gap: 'Open gap', source: 'Source note', conflict: 'Conflicting sources' };
const NOTE_CLASS = (k) => (k === 'conflict' ? 'hnote-conflict' : 'hnote-gap');
const conflictCount = (t) => (t.conflicts || []).filter((c) => c.kind === 'conflict').length;
function ConflictTag(t) { const n = conflictCount(t); return n ? h('span.htag.hconflict-tag', `Conflicting sources (${n})`) : null; }

export function TournamentCard(t) {
  return h('a.hcard', { href: `#/history/${encodeURIComponent(t.id)}`, 'aria-label': `${t.name}, ${t.year || 'year not verified'}` },
    h('div.hcard-logo', TournamentLogo({ tournament: t, size: 'md' })),
    h('div.hcard-body',
      h('p.hcard-name', t.name),
      h('p.hcard-meta', [t.year || NOT_VERIFIED, dateRange(t.startDate, t.endDate)].join(' · ')),
      h('p.hcard-meta', `${t.mode ? modeLabel(t.mode) : 'Mode not verified'} · ${regionsText(t.regions)}`),
      h('div.hcard-tags', StatusPill(t), VerifiedPill(t), t.category ? h('span.htag', categoryLabel(t.category)) : null, ConflictTag(t))));
}

// Overview: counts per era and per category from what is actually loaded.
function Tracker(list, images) {
  const c = completeness(list, images);
  const years = Object.entries(c.years);
  const max = Math.max(1, ...years.map(([, n]) => n));
  return Card({ title: 'Completeness tracker' },
    h('p.small', `${c.total} tournament records imported. The full number of official Fortnite tournaments is not known yet, so this shows what is in the archive and what is missing, never a percentage.`),
    h('div.htrack', { role: 'list', 'aria-label': 'Records per year' }, years.map(([y, n]) => h('div.htrack-row', { role: 'listitem' },
      h('span.htrack-y', y), h('span.htrack-bar', h('span.htrack-fill', { style: { width: `${Math.round((n / max) * 100)}%` } })),
      h('span.htrack-n', n ? String(n) : (Number(y) === LAST_YEAR ? 'None announced in the data yet' : 'Not imported yet'))))),
    h('ul.hstats',
      h('li', `Verified (V): ${c.byVerified.verified}`), h('li', `Partly verified (P): ${c.byVerified.partial}`), h('li', `Unverified (U): ${c.byVerified.unverified}`),
      h('li', `Records with conflicting sources: ${c.withConflicts}`), h('li', `Series found: ${c.seriesDiscovered}`),
      h('li', `Missing results: ${c.missingResults}`), h('li', `Missing verified prize pool: ${c.missingPrize}`), h('li', `Missing official logo: ${c.missingLogos}`),
      h('li', `Upcoming events: ${c.upcoming}`)),
    h('p.muted.small', 'Categories: ' + CATEGORIES.map((x) => `${x.label} ${c.byCategory[x.id]}`).join(' · ')));
}
function NaStructure(list) {
  const rows = naStructureByYear(list);
  return Card({ title: 'North America region structure by year' },
    rows.length ? h('ul.hstats', rows.map((r) => h('li', h('strong', String(r.year)), `: ${r.label}`, r.notes.length ? h('span.muted.small', ` (source note: ${r.notes.join('; ')})`) : null)))
      : h('p.muted', NOT_VERIFIED),
    h('p.muted.small', rows.some((r) => r.naCentralSeen) ? 'NA Central appears in the records shown above.' : 'No NA Central region appears in any imported record (unconfirmed: it may exist in events not imported yet). Years not listed are ' + NOT_VERIFIED.toLowerCase() + '.'));
}
function ResearchNotes(notes) {
  if (!notes || !notes.length) return null;
  return Card({ title: 'Research notes and open gaps' },
    h('ul.hnotes', notes.map((n) => h('li', { class: NOTE_CLASS(n.kind) },
      h('span.htag', NOTE_TAG[n.kind] || NOTE_TAG.conflict), ' ', n.text, n.ref ? h('span.muted.small', ` (${n.ref})`) : null))));
}

function Overview(list, pick, data) {
  return h('div.hover',
    h('div.hub-grid', HISTORY_ERAS.map((e) => {
      const n = list.filter((t) => t.era === e.id).length;
      return h('button.hera-card', { type: 'button', on: { click: () => pick(e.id) } },
        h('span.hera-title', e.title), h('span.hera-count', n ? `${n} tournament${n === 1 ? '' : 's'}` : 'No records yet'),
        e.note ? h('span.muted.small', e.note) : null);
    })),
    h('p.muted.small', `${list.length} tournament${list.length === 1 ? '' : 's'} imported so far. This archive grows as researched, sourced records are added; it does not claim to be complete.`),
    Tracker(list, data.images || {}), NaStructure(list), ResearchNotes(data.researchNotes));
}

const BLANK = { section: 'overview', era: '', year: '', season: '', chapter: '', category: '', mode: '', region: '', platform: '', cosmetic: '', prize: '', status: '', verified: '', conflicts: '', view: 'series', q: '', page: 1 };

export async function HistoryPage({ api }) {
  const head = PageHead('Tournament History', 'Every competitive Fortnite event, era by era, from verified sources.', LinkButton('Credits', '#/credits'));
  let data;
  try { data = await api.getHistory(); } catch (e) {
    return Page({ layout: 'archive', section: 'competitive', active: '#/history' }, head, ErrorState({ title: 'Tournament history could not load', body: 'Check your connection and try again.' }));
  }
  const list = data.tournaments || [];
  setTournamentImageIndex(data.images || {});
  const disclaimer = h('p.muted.small.hdisclaimer', EPIC_DISCLAIMER);
  if (!list.length) {
    return Page({ layout: 'archive', section: 'competitive', active: '#/history', cls: 'history' }, head,
      Card({ title: 'Archive eras' }, h('ul.hera-list', HISTORY_ERAS.map((e) => h('li', h('strong', e.title), e.note ? h('span.muted.small', ' · ' + e.note) : null)))),
      EmptyState({ title: data.loaded === false ? 'Tournament data is loading' : 'No tournaments imported yet',
        body: 'Researched records are being added from Epic announcements, the Competitive Rules Library and archived results. Nothing is shown until it has a source.' }),
      disclaimer);
  }

  const f = { ...BLANK };
  const fc = facets(list);
  const view = region(() => {
    const sectionBar = h('div.subnav.hsections', { role: 'tablist', 'aria-label': 'Archive sections' }, SECTIONS.map((s) =>
      h('button.tab', { type: 'button', role: 'tab', 'aria-selected': String(f.section === s.id), on: { click: () => { f.section = s.id; f.page = 1; view.update(); } } }, s.label)));
    const eraBar = h('div.chips.hera-nav', { role: 'radiogroup', 'aria-label': 'Era' },
      [{ id: '', title: 'All eras' }, ...HISTORY_ERAS].map((e) => h('button.chip', { type: 'button', role: 'radio', 'aria-checked': String(f.era === e.id),
        on: { click: () => { f.era = e.id; f.page = 1; if (f.section === 'overview') f.section = 'all'; view.update(); } } }, e.title)));
    if (f.section === 'overview') return h('div', sectionBar, eraBar, Overview(list, (id) => { f.era = id; f.section = 'all'; view.update(); }, data));

    const set = (k) => (v) => { f[k] = v; f.page = 1; results.update(); };
    const opts = (blank, vals, lab = (x) => String(x)) => [{ value: '', label: blank }, ...vals.map((v) => ({ value: String(v), label: lab(v) }))];
    const filters = h('div.hfilters',
      TextField({ label: 'Search by name', value: f.q, maxLength: 60, placeholder: 'FNCS, Cash Cup, a player…', onInput: set('q') }),
      ChoiceField({ label: 'Year', options: opts('Any year', fc.years), value: f.year, onChange: set('year'), select: true }),
      fc.chapters.length ? ChoiceField({ label: 'Chapter', options: opts('Any chapter', fc.chapters, (c) => `Chapter ${c}`), value: f.chapter, onChange: set('chapter'), select: true }) : null,
      fc.seasons.length ? ChoiceField({ label: 'Season', options: opts('Any season', fc.seasons), value: f.season, onChange: set('season'), select: true }) : null,
      ['overview', 'all', 'archive'].includes(f.section) ? ChoiceField({ label: 'Category', options: opts('Any category', CATEGORIES.map((c) => c.id), categoryLabel), value: f.category, onChange: set('category'), select: true }) : null,
      ChoiceField({ label: 'Format', options: opts('Any format', MODES.map((m) => m.id).filter((m) => fc.modes.includes(m)), modeLabel), value: f.mode, onChange: set('mode') }),
      fc.regions.length ? ChoiceField({ label: 'Region', options: opts('Any region', fc.regions, regionLabel), value: f.region, onChange: set('region'), select: true }) : null,
      fc.platforms.length ? ChoiceField({ label: 'Platform', options: opts('Any platform', fc.platforms), value: f.platform, onChange: set('platform'), select: true }) : null,
      ChoiceField({ label: 'Cosmetic reward', options: [{ value: '', label: 'Any' }, { value: 'yes', label: 'Has a cosmetic reward' }], value: f.cosmetic, onChange: set('cosmetic') }),
      ChoiceField({ label: 'Prize pool', options: [{ value: '', label: 'Any' }, { value: 'yes', label: 'Verified prize pool' }], value: f.prize, onChange: set('prize') }),
      ChoiceField({ label: 'Status', options: opts('Any status', ['Completed', 'Upcoming', 'Live']), value: f.status, onChange: set('status') }),
      ChoiceField({ label: 'Research status', options: opts('Any', ['verified', 'partial', 'unverified'], (v) => `${VPU[v]}: ${VERIFIED_LABEL[v]}`), value: f.verified, onChange: set('verified') }),
      ChoiceField({ label: 'Conflicts', options: [{ value: '', label: 'Any' }, { value: 'yes', label: 'Has flagged notes' }], value: f.conflicts, onChange: set('conflicts') }),
      ChoiceField({ label: 'Show', options: [{ value: 'series', label: 'Grouped by series' }, { value: 'list', label: 'One list' }], value: f.view, onChange: set('view') }),
      Button('Clear filters', () => { Object.assign(f, { ...BLANK, section: f.section, era: f.era }); view.update(); }, 'ghost'));

    const results = region(() => {
      const shown = filterHistory(list, f);
      const pg = paginate(shown, f.page);
      if (!pg.total) return EmptyState({ title: 'No tournaments match', body: f.era === 'fncs-2027' ? 'No announced 2027 events are in the data yet.' : f.status === 'Upcoming' ? 'No upcoming events are in the data yet.' : 'Try another era or clear the filters.' });
      if (f.view === 'series') {
        return h('div', h('p.muted.small', { 'aria-live': 'polite' }, `${shown.length} tournament${shown.length === 1 ? '' : 's'}`),
          groupBySeries(shown).map((g) => h('section.hseries', { 'aria-label': g.series },
            h('h3.hseries-title', g.series, h('span.muted.small', ` · ${g.items.length} event${g.items.length === 1 ? '' : 's'} · ${g.years.join(', ') || NOT_VERIFIED}`)),
            h('div.hgrid', g.items.map(TournamentCard)))));
      }
      const pager = pg.pages > 1 ? h('div.hpager', { 'aria-label': 'Pages' },
        pg.page > 1 ? Button('Previous', () => { f.page = pg.page - 1; results.update(); }, 'ghost') : null,
        h('span.small', `Page ${pg.page} of ${pg.pages}`),
        pg.page < pg.pages ? Button('Next', () => { f.page = pg.page + 1; results.update(); }, 'ghost') : null) : null;
      return h('div', h('p.muted.small', { 'aria-live': 'polite' }, `${pg.total} tournament${pg.total === 1 ? '' : 's'}`),
        h('div.hgrid', pg.items.map(TournamentCard)), pager);
    });
    results.update();
    return h('div', sectionBar, eraBar, f.era ? h('p.muted.small', eraTitle(f.era)) : null, filters, results.el);
  });
  view.update();
  return Page({ layout: 'archive', section: 'competitive', active: '#/history', cls: 'history' }, head, view.el, data.asOf ? h('p.muted.small', `Data as of ${fmtDay(data.asOf) || data.asOf}`) : null, disclaimer);
}

const row = (label, value) => [h('dt', label), h('dd', value === null || value === undefined || value === '' ? NOT_VERIFIED : value)];

export async function HistoryDetailPage({ api, params }) {
  const id = decodeURIComponent((params && params[0]) || '');
  let t;
  try { t = await api.getHistoryTournament(id); } catch {
    return Page({ layout: 'detail', section: 'competitive', active: '#/history' }, PageHead('Tournament', ''), ErrorState({ title: 'This tournament could not load' }), LinkButton('Back to Tournament History', '#/history'));
  }
  if (!t) return Page({ layout: 'detail', section: 'competitive', active: '#/history' }, PageHead('Tournament not found', ''), EmptyState({ title: 'No record with that name', body: 'It may not be imported yet.' }), LinkButton('Back to Tournament History', '#/history'));
  try { const all = await api.getHistory(); setTournamentImageIndex(all.images || {}); } catch { /* keep index */ }
  const img = tournamentImageFor(t.id);

  const facts = h('dl.hfacts',
    row('Era', eraTitle(t.era)), row('Year', t.year), row('Dates', dateRange(t.startDate, t.endDate)),
    row('Time zone', t.timeZone), row('Format', t.mode ? modeLabel(t.mode) : null), row('Category', t.category ? categoryLabel(t.category) : null),
    row('Series', t.series), row('Season', t.season), row('Platform', t.platform),
    row('Regions', t.regions.length ? t.regions.map(regionLabel).join(', ') : null),
    row('Host', t.host === 'third_party' ? 'Third-party organiser' : 'Epic Games'),
    row('Venue', t.venue), row('Format details', t.format), row('Region note', t.regionNote), row('NA structure', t.naStructure),
    row('Status', tournamentStatus(t)), row('Data', `${VPU[t.verified] || 'U'}: ${VERIFIED_LABEL[t.verified]}`));
  const flagged = (t.conflicts || []).length
    ? Card({ title: 'Conflicting sources' }, h('ul.hnotes', t.conflicts.map((c) => h('li', { class: NOTE_CLASS(c.kind) },
        h('span.htag', NOTE_TAG[c.kind] || NOTE_TAG.conflict), ' ', c.text, c.ref ? h('span.muted.small', ` (${c.ref})`) : null))),
        h('p.muted.small', 'Sources disagree or a fact is still open. Both sides are shown; nothing was picked or guessed.'))
    : null;

  const stages = t.stages.length
    ? h('ol.hstages', t.stages.map((s) => h('li',
        h('strong', s.name), h('span.muted.small', ` · ${dateRange(s.startDate, s.endDate)}`),
        s.regions.length ? h('span.small', ` · ${s.regions.map(regionLabel).join(', ')}`) : null,
        s.notes ? h('p.small', s.notes) : null)))
    : h('p.muted', 'Stage dates: ' + NOT_VERIFIED);

  const results = t.results.length
    ? h('div.table-wrap', h('table.tbl.tbl-compact', h('caption.sr', 'Verified results'),
        h('thead', h('tr', ['Place', 'Player(s) / team', 'Region', 'Stage', 'Points', 'Earnings'].map((c) => h('th', { scope: 'col' }, c)))),
        h('tbody', [...t.results].sort((a, b) => a.placement - b.placement).map((r) => h('tr',
          h('td', '#' + r.placement), h('td', r.team ? `${r.team}${r.players.length ? ' (' + r.players.join(', ') + ')' : ''}` : r.players.join(', ')),
          h('td', r.region ? regionLabel(r.region) : '—'), h('td', r.stage || '—'), h('td.num', r.points ?? '—'),
          h('td.num', r.earnings != null ? money({ amount: r.earnings, currency: r.currency }) : '—'))))))
    : h('p.muted', 'Results: ' + UNAVAILABLE);
  const resultsNote = t.resultsText ? h('p.small.muted', 'As listed by the source: ' + t.resultsText) : null;

  const sources = t.sources.length
    ? h('ul.hsources', t.sources.map((s) => h('li', h('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer' }, s.label),
        h('span.muted.small', ` · ${sourceKind(s.kind)}${s.checked ? ', checked ' + fmtDay(s.checked) : ''}`))))
    : h('p.muted', 'No source recorded.');

  return Page({ layout: 'detail', section: 'competitive', active: '#/history', cls: 'history' },
    h('div.hhero', TournamentLogo({ tournament: t, size: 'lg' }),
      h('div', h('h1.hhero-title', t.name), h('p.muted', `${t.year || NOT_VERIFIED} · ${dateRange(t.startDate, t.endDate)}`),
        h('div.hcard-tags', StatusPill(t), VerifiedPill(t)))),
    Card({ title: 'Details' }, facts),
    Card({ title: 'Stages' }, stages),
    flagged,
    Card({ title: 'Results and placements' }, results, resultsNote),
    Card({ title: 'Prize pool and rewards' },
      h('p', 'Prize pool: ', h('strong', money(t.prizePool) || UNAVAILABLE)),
      t.prizeText && !t.prizePool ? h('p.small.muted', 'As reported: ' + t.prizeText) : null,
      h('p', 'Cosmetic rewards: ', t.cosmeticRewards.length ? t.cosmeticRewards.map((c) => c.name + (c.kind ? ` (${c.kind})` : '')).join(', ') : 'None verified'),
      t.qualification ? h('p.small', 'Qualification: ' + t.qualification) : null),
    Card({ title: 'History notes' }, h('p', t.notes || 'No notes yet.')),
    Card({ title: 'Sources' }, sources,
      img ? h('p.muted.small', `${img.kind === 'poster' ? 'Poster' : 'Logo'}: ${img.attribution}. `, img.sourceUrl ? h('a', { href: img.sourceUrl, target: '_blank', rel: 'noopener noreferrer' }, 'Image source') : null) : h('p.muted.small', 'Official logo not added yet.')),
    h('div.row-actions', LinkButton('Back to Tournament History', '#/history')),
    h('p.muted.small.hdisclaimer', EPIC_DISCLAIMER));
}
