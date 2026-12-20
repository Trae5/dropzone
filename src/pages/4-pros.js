// Pro Player Database (Build P). Real pros only, from data/players.json (imported from the researched seed by
// tools/import_players.py). Unknown fields read "Not verified". Ratings are computed in data/pros.js from sourced
// results only, never prize money, and every page shows the formula and inputs. User-created and AI players
// never appear here. Portraits come only from the licensed portrait system; everyone else gets an initials avatar.
import { h, region } from '../components/dom.js';
import { Card, PageHead, Button, LinkButton, TextField, ChoiceField, EmptyState, ErrorState, Badge, Table, StatBar, fmtMoney } from '../components/ui.js';
import { Portrait, portraitFor, PortraitCredit } from '../components/portrait.js';
import { Page } from '../components/layout.js';
import { PRO_NOT_VERIFIED, EE_URL, TIER_LABEL, TIERS, CURRENT_FROM, RATING_FORMULA, RANK_VIEWS, proFacets, filterPros, rankPros } from '../data/pros.js';

export const NV = PRO_NOT_VERIFIED;
export const REAL_ONLY_NOTE = 'Real professional players only, from researched sources. Players you create in Career Mode, and any AI or generated players, never appear in this database or its rankings.';
const EE_NOTE = (d) => `Esports Earnings Fortnite total, as of ${d || '2026-06-18'}. Shown as a fact only; it never feeds a rating.`;
const CONF_LABEL = { high: 'High confidence', medium: 'Medium confidence', low: 'Low confidence', none: 'No rating data' };
const RATING_ROWS = [
  ['overall', 'Overall'], ['tournament', 'Tournament performance'], ['consistency', 'Consistency'], ['clutch', 'Clutch'],
  ['experience', 'Experience'], ['mechanical', 'Mechanical (proxy)'], ['gameSense', 'Game sense (proxy)'],
];
const ARCHIVE_LABEL = {
  match: 'Matches the tournament archive',
  not_in_archive_results: 'Tournament is in the archive; this placement is not in its results yet',
  no_record: 'No tournament record in the archive yet',
};

const val = (v) => (v === null || v === undefined || v === '' ? h('span.nodata', NV) : v);
export function ConfidenceBadge(c) { return h('span.badge.pro-conf', { class: `conf-${c || 'none'}` }, CONF_LABEL[c] || CONF_LABEL.none); }
export function TierBadge(t) {
  return t ? h('span.badge.pro-tier', { class: `tier-${t.replace('+', 'p')}`, title: TIER_LABEL }, `Tier ${t}`) : h('span.badge.badge-neutral', { title: TIER_LABEL }, 'Unrated');
}
const years = (p) => (p.firstYear || p.lastYear ? `${p.firstYear ? (p.firstYearUpper ? `by ${p.firstYear}` : p.firstYear) : NV} to ${p.lastYear || NV}` : null);
const regions = (p) => [p.primaryRegion, ...p.otherRegions].filter(Boolean).join(', ') || null;
const avatar = (p, size = 'md') => Portrait({ handle: p.alias, playerId: p.id, size });

function ProCard(p) {
  return h('a.pro-card', { href: `#/pros/${p.id}`, 'aria-label': `${p.alias} profile` },
    avatar(p),
    h('div.pro-card-body',
      h('strong.pro-alias', p.alias),
      h('span.muted.small', [p.realName, p.country].filter(Boolean).join(' · ') || NV),
      h('span.pro-card-tags', TierBadge(p.tier), p.ratings.overall.value != null ? h('span.small', `Overall ${p.ratings.overall.value}`) : null,
        p.flags.some((f) => f.kind === 'conflict') ? h('span.badge.badge-neutral', 'Conflicting sources') : null)));
}

async function loadPros(api) {
  try { return await api.getPros(); } catch { return null; }
}
function Filters(f, fc, onChange, extra = []) {
  const set = (k) => (v) => { f[k] = v; onChange(); };
  const opts = (blank, list) => [{ value: '', label: blank }, ...list.map((x) => ({ value: x.id, label: x.label }))];
  return h('div.hfilters.pro-filters',
    ...extra,
    ChoiceField({ label: 'Era', options: opts('Any era', fc.eras), value: f.era, onChange: set('era'), select: true }),
    ChoiceField({ label: 'Region', options: opts('Any region', fc.regions), value: f.region, onChange: set('region'), select: true }),
    ChoiceField({ label: 'Status', options: opts('Any status', fc.statuses), value: f.status, onChange: set('status') }),
    ChoiceField({ label: 'Tier (DropZone classification)', options: opts('Any tier', fc.tiers), value: f.tier, onChange: set('tier') }));
}
const head = (title, sub, ...a) => PageHead(title, sub, ...a);
const failPage = (active, title) => Page({ layout: 'list', section: 'competitive', active, cls: 'pros' }, head(title, ''),
  ErrorState({ title: 'The pro database could not load', body: 'Try again in a moment.' }));

// ---------- #/pros ----------
export async function ProsPage({ api }) {
  const data = await loadPros(api);
  if (!data) return failPage('#/pros', 'Pro Database');
  const all = data.players;
  const top = head('Pro Database', `${all.length} real Fortnite pros from researched sources. More are being added.`,
    LinkButton('Pro Rankings', '#/pros/rankings'), LinkButton('Tournament History', '#/history', 'ghost'));
  if (!all.length) {
    return Page({ layout: 'list', section: 'competitive', active: '#/pros', cls: 'pros' }, top,
      EmptyState({ title: data.loaded === false ? 'Pro data is loading' : 'No pros imported yet', body: 'Players appear only once they have a source.' }));
  }
  const f = { q: '', era: '', region: '', status: '', tier: '', sort: 'overall' };
  const fc = proFacets(all);
  const list = region(() => {
    let shown = filterPros(all, f);
    shown = [...shown].sort(f.sort === 'alias' ? (a, b) => a.alias.localeCompare(b.alias)
      : (a, b) => (b.ratings.overall.value ?? -1) - (a.ratings.overall.value ?? -1) || a.alias.localeCompare(b.alias));
    if (!shown.length) return EmptyState({ title: 'No pros match', body: 'Try another filter, or clear them.' });
    return h('div', h('p.muted.small', { 'aria-live': 'polite' }, `${shown.length} pro${shown.length === 1 ? '' : 's'}`), h('div.pro-grid', shown.map(ProCard)));
  });
  const filters = Filters(f, fc, () => list.update(), [
    TextField({ label: 'Search alias or real name', value: '', maxLength: 40, placeholder: 'Bugha, Kyle…', onInput: (v) => { f.q = v; list.update(); } }),
    ChoiceField({ label: 'Sort', options: [{ value: 'overall', label: 'Overall rating' }, { value: 'alias', label: 'Alias A to Z' }], value: f.sort, onChange: (v) => { f.sort = v; list.update(); } }),
  ]);
  list.update();
  return Page({ layout: 'list', section: 'competitive', active: '#/pros', cls: 'pros' }, top,
    h('p.muted.small.pro-realnote', REAL_ONLY_NOTE), filters, list.el,
    h('p.muted.small', `Data as of ${data.asOf || NV}. Tiers are a ${TIER_LABEL}.`));
}

export function FormulaCard() {
  return Card({ title: 'How ratings work', kicker: 'Transparent formula' },
    h('dl.pro-formula', RATING_FORMULA.flatMap(([k, v]) => [h('dt', k), h('dd', v)])),
    h('p.muted.small', `Tiers (${TIER_LABEL}): ${TIERS.map((t) => `${t.id} ${t.min}+`).join(', ')}. Confidence drops when sources conflict or there are few results.`));
}

// ---------- #/pros/rankings ----------
export async function ProRankingsPage({ api }) {
  const data = await loadPros(api);
  if (!data) return failPage('#/pros/rankings', 'Pro Rankings');
  const top = head('Pro Rankings', 'All-time and current rankings of real pros, computed from sourced results.', LinkButton('Pro Database', '#/pros'));
  const f = { view: 'all-time', era: '', region: '', status: '', tier: '' };
  const fc = proFacets(data.players);
  const body = region(() => {
    const view = RANK_VIEWS.find((v) => v.id === f.view) || RANK_VIEWS[0];
    const rows = rankPros(filterPros(data.players, f), view.id);
    const viewBar = h('div.subnav', { role: 'tablist', 'aria-label': 'Ranking' }, RANK_VIEWS.map((v) =>
      h('button.tab', { type: 'button', role: 'tab', 'aria-selected': String(v.id === f.view), on: { click: () => { f.view = v.id; body.update(); } } }, v.label)));
    const money = view.id === 'earnings';
    return h('div', viewBar, h('p.muted.small', view.note), Filters(f, fc, () => body.update()),
      Table({
        caption: `${view.label} ranking`, empty: 'No ranked pros match these filters.', compact: true, rows,
        columns: [
          { label: '#', num: true, render: (r) => r.rank },
          { label: 'Player', render: (r) => h('a.pro-rowlink', { href: `#/pros/${r.player.id}` }, avatar(r.player, 'sm'), h('span', r.player.alias)) },
          { label: view.metric, num: true, render: (r) => (money ? fmtMoney(r.value) : r.value) },
          { label: 'Tier', render: (r) => TierBadge(r.player.tier) },
          { label: 'Confidence', render: (r) => ConfidenceBadge(r.player.confidence) },
          { label: 'Region', render: (r) => val(r.player.primaryRegion) },
        ],
      }));
  });
  body.update();
  return Page({ layout: 'list', section: 'competitive', active: '#/pros/rankings', cls: 'pros pro-rank' }, top,
    h('p.muted.small.pro-realnote', REAL_ONLY_NOTE), body.el, FormulaCard());
}

// ---------- #/pros/<id> ----------
function SourceList(p) {
  return h('ul.pro-sources', p.sources.map((x) => h('li',
    x.url ? h('a.src', { href: x.url, target: '_blank', rel: 'noopener noreferrer' }, x.label) : h('span', x.label),
    x.url ? (x.verified ? null : h('span.muted.small', ' (link not checked)')) : h('span.muted.small', ` (${x.code}: link not verified)`))));
}
function ResultsTable(p) {
  const rows = [...p.results].sort((a, b) => (a.year || 0) - (b.year || 0) || a.low - b.low);
  return Table({
    caption: `${p.alias} results`, empty: 'No sourced results yet.', compact: true, rows,
    columns: [
      { label: 'Event', render: (r) => (r.tournamentId ? h('a', { href: `#/history/${encodeURIComponent(r.tournamentId)}` }, r.event) : h('span', r.event)) },
      { label: 'Year', render: (r) => val(r.year) },
      { label: 'Place', render: (r) => r.placement },
      { label: 'Archive', render: (r) => h('span.small', ARCHIVE_LABEL[r.archive] || ARCHIVE_LABEL.no_record,
        r.archive === 'match' && r.archivePlacement != null && String(r.archivePlacement) !== r.placement ? ` (archive: ${r.archivePlacement})` : '',
        r.inferred ? h('span.muted', ' · event code meaning inferred') : null) },
    ],
  });
}
function RatingTable(p) {
  return Table({
    caption: `${p.alias} ratings`, compact: true,
    rows: [...RATING_ROWS.map(([k, label]) => ({ label, r: p.ratings[k] })),
      { label: `Current (from ${CURRENT_FROM})`, r: p.current }, { label: 'Peak', r: { ...p.peak, inputs: p.peak.year ? `best year ${p.peak.year}` : 'No dated results' } },
      { label: 'Legacy', r: p.legacy }],
    columns: [
      { label: 'Rating', render: (x) => x.label },
      { label: '1 to 100', num: true, render: (x) => val(x.r && x.r.value) },
      { label: 'Confidence', render: (x) => ConfidenceBadge(x.r && x.r.confidence) },
      { label: 'Inputs', render: (x) => h('span.small', (x.r && (x.r.inputs || x.r.why)) || NV) },
    ],
  });
}
const row = (label, value) => [h('dt', label), h('dd', val(value))];

export async function ProProfilePage({ api, params }) {
  const id = decodeURIComponent((params && params[0]) || '');
  const data = await loadPros(api);
  if (!data) return failPage('#/pros', 'Pro profile');
  const p = data.players.find((x) => x.id === id);
  if (!p) {
    return Page({ layout: 'detail', section: 'competitive', active: '#/pros', cls: 'pros' }, head('Player not found', ''),
      EmptyState({ title: 'No pro with that id', body: 'This player is not in the database yet.', action: LinkButton('Back to Pro Database', '#/pros') }));
  }
  const pt = portraitFor(p.id);
  const conflicts = p.flags.filter((f) => f.kind === 'conflict');
  const gaps = p.flags.filter((f) => f.kind !== 'conflict');
  const orgs = p.orgs.length ? p.orgs.map((o) => o.name + (o.eventCode ? ` (${o.eventCode})` : '') + (o.tagOnly ? ', tag only' : '')).join('; ') : null;
  const best = [...p.results].sort((a, b) => a.low - b.low).slice(0, 3).map((r) => `${r.placement} ${r.event}`).join(' · ') || null;
  const crossCheck = { flagged: 'Researcher flagged this profile', none_found: 'No second source found yet', not_cross_checked: 'Not cross-checked yet' }[p.crossCheck] || NV;

  const hero = h('section.pro-hero',
    avatar(p, 'lg'),
    h('div',
      h('h1', p.alias),
      h('p.page-sub', [p.realName, p.country].filter(Boolean).join(' · ') || `Real name and country ${NV.toLowerCase()}`),
      h('div.pro-hero-tags', TierBadge(p.tier), ConfidenceBadge(p.confidence), Badge('historical', 'Real pro'),
        p.ratings.overall.value != null ? h('strong.pro-ovr', `Overall ${p.ratings.overall.value}`) : null),
      h('p.muted.small', `Tier is a ${TIER_LABEL}.`)),
    h('div.page-actions', LinkButton('Pro Rankings', '#/pros/rankings'), LinkButton('All pros', '#/pros', 'ghost')));

  const facts = Card({ title: 'Profile' }, h('dl.pro-facts',
    ...row('Alias', p.alias), ...row('Real name', p.realName), ...row('Country', p.country), ...row('Regions', regions(p)),
    ...row('Active years', years(p)), ...row('Status', p.status), ...row('Organisations', orgs), ...row('Best results', best),
    ...row('Cross-check', crossCheck)),
    pt ? PortraitCredit(pt) : h('p.muted.small', 'No licensed portrait yet, so an initials avatar is shown.'));

  const money = Card({ title: 'Earnings' },
    h('p.pro-ee', p.earnings != null ? fmtMoney(p.earnings) : h('span.nodata', NV)),
    h('p.muted.small', EE_NOTE(p.eeAsOf || data.asOf)), h('a.src', { href: EE_URL, target: '_blank', rel: 'noopener noreferrer' }, 'Esports Earnings: Fortnite top players'));

  const flags = conflicts.length || gaps.length ? Card({ title: 'Research notes' },
    conflicts.length ? h('div.pro-flag.pro-flag-conflict', h('strong', 'Conflicting sources'), h('ul', conflicts.map((f) => h('li', f.text)))) : null,
    gaps.length ? h('div.pro-flag', h('strong', 'Open gap'), h('ul', gaps.map((f) => h('li', f.text)))) : null) : null;

  const bars = Card({ title: 'Ratings', kicker: 'From sourced results only' },
    h('div.pro-bars', RATING_ROWS.slice(1).map(([k, label]) => StatBar({ label, value: p.ratings[k].value, max: 100, nodata: 'No data' }))),
    RatingTable(p));

  return Page({ layout: 'detail', section: 'competitive', active: '#/pros', cls: 'pros pro-profile' }, hero,
    h('div.pro-cols', h('div', facts, money, flags), h('div', bars)),
    Card({ title: 'Sourced results' }, ResultsTable(p)),
    Card({ title: 'Sources' }, SourceList(p)),
    FormulaCard(),
    h('p.muted.small.pro-realnote', REAL_ONLY_NOTE),
    h('p.muted.small', `Data as of ${data.asOf || NV}.`));
}

export const _test = { ProCard, Button };
