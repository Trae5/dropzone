// Real Fortnite Battle Royale maps (Build M). Data comes only from data/maps.json (tools/import_maps.py) plus
// source-backed admin corrections. A season shows its own stored map image only when the image and its licence
// are verified (status "available"); otherwise it shows a clear placeholder and never another season's map.
// The viewer is lightweight: one lazy-loaded image, CSS transforms for pan/zoom, pointer events for drag and pinch.
// ARIA controls only (no native form tags).
import { h, append } from '../components/dom.js';
import { Card, PageHead, LinkButton, EmptyState, ErrorState, Tabs } from '../components/ui.js';
import { Page } from '../components/layout.js';
import { MAP_NOT_VERIFIED, STATUS_LABEL, VERIFIED_LABEL, CHANGE_LABEL, seasonImage, markersOf, previousOf, diffSeasons, periodOf } from '../data/maps.js';

const NV = MAP_NOT_VERIFIED;
const LIST = { layout: 'list', section: 'competitive', active: '#/maps', cls: 'maps' };
const DETAIL = { layout: 'detail', section: 'competitive', active: '#/maps', cls: 'maps' };
export const MAPS_NOTE = 'Real Fortnite Battle Royale maps only. Season names, dates, points of interest and images appear once they are verified from sources; until then they read "Not verified".';
const PENDING_TEXT = {
  unavailable: 'Map image pending: no verified image for this season yet.',
  'image pending license': 'Map image pending licence: an image was found, but its licence or permission is not confirmed yet.',
};
const POI_CHUNK = 40; // POI rows are rendered in chunks ("Show more") to stay light on slow browsers
const CHANGE_ORDER = ['added', 'returned', 'renamed', 'changed', 'removed', 'kept', null];
const ZMIN = 1; const ZMAX = 6; const STEP = 1.25;

async function loadMaps(api) { try { return await api.getMaps(); } catch { return null; } }
const failPage = (title) => Page({ ...LIST }, PageHead(title, ''), ErrorState({ title: 'The map database could not load', body: 'Try again in a moment.' }));
const ext = (url, label) => h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, label);
const vBadge = (v) => h('span.badge.map-ver', { class: `ver-${v}` }, VERIFIED_LABEL[v] || VERIFIED_LABEL.unverified);
const statusBadge = (st) => h('span.badge.map-status', { class: `st-${st.replace(/\s+/g, '-')}` }, STATUS_LABEL[st] || STATUS_LABEL.unavailable);

function Pending(se, big = false) {
  return h(big ? 'div.map-pending.map-pending-lg' : 'div.map-pending', { role: 'img', 'aria-label': `${se.label}: ${PENDING_TEXT[se.status] || PENDING_TEXT.unavailable}` },
    h('span.map-pending-t', se.status === 'image pending license' ? 'Image pending licence' : 'Map image pending'),
    big ? h('span.map-pending-b', PENDING_TEXT[se.status] || PENDING_TEXT.unavailable) : null);
}

function SeasonTile(se) {
  const img = seasonImage(se);
  return h('a.map-tile', { href: `#/maps/${se.id}`, 'aria-label': `${se.label} map` },
    img ? h('img.map-thumb', { src: se.thumb || img, alt: `${se.label} map thumbnail`, loading: 'lazy', decoding: 'async' }) : Pending(se),
    h('span.map-tile-body',
      h('strong', se.label),
      h('span.small', se.name || NV),
      h('span.muted.small', periodOf(se)),
      h('span.map-tile-tags', statusBadge(se.status), vBadge(se.verified))));
}

// ---------- #/maps ----------
export async function MapsPage({ api }) {
  const data = await loadMaps(api);
  if (!data) return failPage('Maps');
  const shown = data.seasons.filter((x) => seasonImage(x)).length;
  const top = PageHead('Maps', `${data.seasons.length} Battle Royale seasons listed · ${shown} with a verified map image.`,
    LinkButton('Competitive', '#/competitive'), LinkButton('Image credits', '#/credits', 'ghost'));
  if (!data.chapters.length) {
    return Page({ ...LIST }, top, EmptyState({ title: 'No maps yet', body: 'Run tools/import_maps.py to build the map database.' }));
  }
  // Only the chosen chapter's tiles are rendered (ARIA tabs, no native form controls).
  const tabs = data.chapters.map((c) => ({ id: String(c.chapter), label: c.name, render: () => Card({ title: c.name, kicker: c.countVerified ? `${c.seasons.length} seasons` : (c.countNote || 'Season count not verified'), class: 'map-chapter' },
    c.seasons.length
      ? h('div.map-grid', c.seasons.map(SeasonTile))
      : h('p.muted.small', 'Seasons for this chapter are added once their count and details are verified.')) }));
  return Page({ ...LIST }, top,
    h('p.muted.small.map-note', MAPS_NOTE),
    h('div.map-chapter-tabs', { 'aria-label': 'Choose a chapter' }, Tabs(tabs, { active: tabs[0].id })));
}

// ---------- viewer ----------
export function MapViewer(se, { onSelect } = {}) {
  const st = { z: 1, x: 0, y: 0 };
  const pts = new Map();
  let pinch = null;
  const pois = markersOf(se);
  const zoomOut = h('span.map-zoom-v', { 'aria-live': 'polite' }, '100%');
  const markers = pois.map((p, i) => h('button.map-marker', {
    type: 'button', 'aria-label': `${p.name}${p.type ? ` (${p.type})` : ''}`, 'aria-pressed': 'false', 'data-i': String(i),
    class: p.change ? `chg-${p.change}` : null, style: { left: `${p.x}%`, top: `${p.y}%` },
    on: { click: (e) => { e.stopPropagation(); select(i, false); }, pointerdown: (e) => e.stopPropagation() },
  }, h('span.map-dot'), h('span.map-label', p.name)));
  const img = h('img.map-img', { src: seasonImage(se), alt: `${se.label} Battle Royale map`, loading: 'lazy', decoding: 'async', draggable: 'false' });
  const layer = h('div.map-layer', img, markers);
  const stage = h('div.map-stage', { role: 'application', tabindex: '0', 'aria-roledescription': 'map viewer',
    'aria-label': `${se.label} map. Drag to pan, scroll or pinch to zoom, or use the zoom buttons. Plus and minus keys zoom, arrow keys pan.` }, layer);
  const rect = () => { const r = stage.getBoundingClientRect ? stage.getBoundingClientRect() : null; return r && r.width > 0 ? r : { left: 0, top: 0, width: 0, height: 0 }; };
  const apply = () => {
    const r = rect();
    st.x = r.width ? Math.min(0, Math.max(r.width * (1 - st.z), st.x)) : 0;
    st.y = r.height ? Math.min(0, Math.max(r.height * (1 - st.z), st.y)) : 0;
    layer.style.transform = `translate(${st.x}px, ${st.y}px) scale(${st.z})`;
    if (layer.style.setProperty) layer.style.setProperty('--mz', String(st.z));
    zoomOut.textContent = `${Math.round(st.z * 100)}%`;
  };
  const zoomAt = (f, cx, cy) => {
    const nz = Math.min(ZMAX, Math.max(ZMIN, st.z * f));
    st.x = cx - (cx - st.x) * (nz / st.z); st.y = cy - (cy - st.y) * (nz / st.z); st.z = nz; apply();
  };
  const zoomCenter = (f) => { const r = rect(); zoomAt(f, r.width / 2, r.height / 2); };
  const reset = () => { st.z = 1; st.x = 0; st.y = 0; apply(); };
  function select(i, center) {
    markers.forEach((m, k) => m.setAttribute('aria-pressed', String(k === i)));
    const p = pois[i];
    if (p && center) {
      const r = rect(); st.z = Math.max(st.z, 2.5);
      st.x = r.width / 2 - (p.x / 100) * r.width * st.z; st.y = r.height / 2 - (p.y / 100) * r.height * st.z; apply();
    }
    if (onSelect) onSelect(p || null);
  }
  // pointer drag (one finger / mouse) and pinch (two fingers)
  stage.addEventListener('pointerdown', (e) => {
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (stage.setPointerCapture) { try { stage.setPointerCapture(e.pointerId); } catch { /* not supported */ } }
    if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1 }; }
    stage.classList.add('dragging');
  });
  stage.addEventListener('pointermove', (e) => {
    const prev = pts.get(e.pointerId);
    if (!prev) return;
    const cur = { x: e.clientX, y: e.clientY };
    pts.set(e.pointerId, cur);
    if (pts.size === 1) { st.x += cur.x - prev.x; st.y += cur.y - prev.y; apply(); } else if (pts.size === 2 && pinch) {
      const [a, b] = [...pts.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y) || 1; const r = rect();
      zoomAt(d / pinch.d, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top); pinch.d = d;
    }
  });
  const up = (e) => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; if (!pts.size) stage.classList.remove('dragging'); };
  stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up); stage.addEventListener('pointerleave', up);
  stage.addEventListener('wheel', (e) => {
    if (e.preventDefault) e.preventDefault();
    const r = rect(); zoomAt(e.deltaY < 0 ? STEP : 1 / STEP, (e.clientX || 0) - r.left, (e.clientY || 0) - r.top);
  }, { passive: false });
  stage.addEventListener('keydown', (e) => {
    const k = e.key; const n = 40;
    if (k === '+' || k === '=') zoomCenter(STEP); else if (k === '-' || k === '_') zoomCenter(1 / STEP); else if (k === '0') reset();
    else if (k === 'ArrowLeft') { st.x += n; apply(); } else if (k === 'ArrowRight') { st.x -= n; apply(); }
    else if (k === 'ArrowUp') { st.y += n; apply(); } else if (k === 'ArrowDown') { st.y -= n; apply(); } else return;
    if (e.preventDefault) e.preventDefault();
  });
  const btn = (label, aria, fn) => h('button.btn.btn-ghost.map-zbtn', { type: 'button', 'aria-label': aria, on: { click: fn } }, label);
  const controls = h('div.map-controls', { role: 'toolbar', 'aria-label': 'Map zoom' },
    btn('+', 'Zoom in', () => zoomCenter(STEP)), btn('−', 'Zoom out', () => zoomCenter(1 / STEP)), btn('Reset', 'Reset view', reset), zoomOut);
  apply();
  return { el: h('div.map-viewer', controls, stage), select, state: st, zoomCenter, reset };
}

// Chapter tabs + season links covering every chapter (1..7 and Infinite). Only the open chapter's seasons render.
export function SeasonSelector(data, se) {
  const tabs = data.chapters.map((c) => ({ id: String(c.chapter), label: c.name, render: () => (c.seasons.length
    ? h('ul.map-season-pick', { 'aria-label': `${c.name} seasons` }, c.seasons.map((x) => h('li', h('a.chip.map-season-link', {
      href: `#/maps/${x.id}`, 'aria-current': x.id === se.id ? 'page' : null }, x.label.replace(`${c.name} · `, ''), x.name ? h('span.muted.small', ` ${x.name}`) : null))))
    : h('p.muted.small', 'No seasons recorded for this chapter yet.')) }));
  return h('nav.map-selector', { 'aria-label': 'Season selector' }, Tabs(tabs, { active: String(se.chapter) }));
}

const poiMeta = (p) => [p.type || 'Type not verified', CHANGE_LABEL[p.change] || null, p.previousName ? `formerly ${p.previousName}` : null, p.grid].filter(Boolean).join(' · ');
const changeBadge = (c) => (c ? h('span.badge.map-chg', { class: `chg-${c}` }, CHANGE_LABEL[c] || c) : null);

// Lazily rendered POI rows: first POI_CHUNK, then "Show more" appends the next chunk.
function LazyList(items, row, label) {
  const ul = h('ul.map-poi-list', { 'aria-label': label });
  const more = h('button.btn.btn-ghost.map-more', { type: 'button' });
  let shown = 0;
  const step = () => {
    append(ul, items.slice(shown, shown + POI_CHUNK).map(row));
    shown = Math.min(items.length, shown + POI_CHUNK);
    const left = items.length - shown;
    more.textContent = `Show more (${left} left)`;
    more.hidden = left <= 0;
    if (more.style) more.style.display = left <= 0 ? 'none' : '';
  };
  more.addEventListener('click', step);
  step();
  return h('div.map-lazy', ul, items.length > POI_CHUNK ? more : null);
}

function ChangeList(title, items, fmt) {
  return items.length ? h('div.map-diff-g', h('h3.map-diff-h', `${title} (${items.length})`), h('ul.small', items.map((x) => h('li', fmt(x))))) : null;
}

// ---------- #/maps/<seasonId> ----------
export async function MapViewerPage({ api, params }) {
  const id = decodeURIComponent((params && params[0]) || '');
  const data = await loadMaps(api);
  if (!data) return failPage('Map');
  const se = data.byId[id];
  if (!se) {
    return Page({ ...DETAIL }, PageHead('Map not found', ''),
      EmptyState({ title: 'No season with that id', body: 'This season is not in the map database.', action: LinkButton('All maps', '#/maps') }));
  }
  const idx = data.seasons.indexOf(se);
  const prevSe = previousOf(data, se);
  const nextSe = data.seasons.find((x) => x.prev === se.id) || null;
  const img = seasonImage(se);
  const pois = se.pois;
  const live = pois.filter((p) => p.change !== 'removed');
  const selOut = h('p.small.map-sel', { role: 'status' }, live.length ? 'Pick a point of interest on the map or in the list.' : '');
  const listBtns = [];
  const viewer = img ? MapViewer(se, { onSelect: (p) => {
    selOut.textContent = p ? `${p.name}${p.type ? ` · ${p.type}` : ''}${p.change ? ` · ${p.change}` : ''}` : '';
    listBtns.forEach((b) => b.setAttribute('aria-pressed', String(!!p && b.dataset.name === p.name)));
  } }) : null;
  const marked = markersOf(se);
  const sorted = [...pois].sort((a, b) => CHANGE_ORDER.indexOf(a.change) - CHANGE_ORDER.indexOf(b.change));
  const counts = CHANGE_ORDER.filter(Boolean).map((c) => [c, pois.filter((p) => p.change === c).length]).filter(([, n]) => n);
  const srcLink = (p) => (p.sourceUrls.length ? p.sourceUrls.map((u, i) => [i ? ' ' : '', ext(u, p.sourceUrls.length > 1 ? `Source ${i + 1}` : 'Source')]) : h('span.muted.small', 'No source yet'));
  // Without a map image there is nothing to point at, so rows are plain text (no buttons) to keep the page light.
  const plainRow = (p) => h('li.map-poi-row', { class: p.change ? `chg-${p.change}` : null },
    h('strong', p.name), ' ', changeBadge(p.change), h('span.muted.small.map-poi-meta', poiMeta(p)), h('span.map-poi-src', srcLink(p), vBadge(p.verified)));
  const poiList = !pois.length
    ? h('p.muted.small', 'No points of interest are recorded for this season yet. They are added once verified from sources.')
    : !viewer
      ? h('div', counts.length ? h('p.small.map-poi-counts', counts.map(([c, n], i) => [i ? ' · ' : '', `${CHANGE_LABEL[c]} ${n}`])) : null,
        LazyList(sorted, plainRow, `${se.label} points of interest`))
      : h('ul.map-poi-list', live.map((p) => {
      const mi = marked.indexOf(p);
      const b = h('button.map-poi', { type: 'button', 'aria-pressed': 'false', 'data-name': p.name, on: { click: () => {
        if (viewer && mi >= 0) viewer.select(mi, true);
        else { selOut.textContent = `${p.name}${p.type ? ` · ${p.type}` : ''}${p.x == null ? ' · location not verified' : ''}`; listBtns.forEach((x) => x.setAttribute('aria-pressed', String(x === b))); }
      } } }, h('strong', p.name), h('span.muted.small', [p.type, p.change, p.grid].filter(Boolean).join(' · ') || NV));
      listBtns.push(b);
      return h('li', b, p.sourceUrl ? ext(p.sourceUrl, 'Source') : h('span.muted.small', 'No source yet'), vBadge(p.verified));
    }));

  const diff = diffSeasons(prevSe, se);
  const diffBody = prevSe
    ? h('div',
      h('p.small', 'Compared with ', h('a', { href: `#/maps/${prevSe.id}` }, `${prevSe.label}${prevSe.name ? ` (${prevSe.name})` : ''}`), '.'),
      ChangeList('Added', diff.added, (x) => x.name), ChangeList('Removed', diff.removed, (x) => x.name),
      ChangeList('Renamed', diff.renamed, (x) => (x.from ? `${x.from} → ${x.name}` : `${x.name} (previous name not verified)`)),
      ChangeList('Changed', diff.changed, (x) => x.name), ChangeList('Returned', diff.returned, (x) => x.name),
      !(diff.added.length || diff.removed.length || diff.renamed.length || diff.changed.length || diff.returned.length)
        ? h('p.muted.small', diff.prevResearched && diff.curResearched ? 'No point-of-interest changes recorded.' : 'Changes appear once both seasons\' points of interest are verified.')
        : null)
    : (diff.explicit ? h('div', ChangeList('Added', diff.added, (x) => x.name), ChangeList('Removed', diff.removed, (x) => x.name),
      ChangeList('Renamed', diff.renamed, (x) => (x.from ? `${x.from} → ${x.name}` : x.name)), ChangeList('Changed', diff.changed, (x) => x.name),
      ChangeList('Returned', diff.returned, (x) => x.name)) : h('p.muted.small', 'No earlier season to compare with.'));

  return Page({ ...DETAIL }, PageHead(se.label, se.name || `Season name ${NV.toLowerCase()}`,
    LinkButton('All maps', '#/maps'),
    prevSe ? LinkButton('Previous season', `#/maps/${prevSe.id}`, 'ghost') : null,
    nextSe ? LinkButton('Next season', `#/maps/${nextSe.id}`, 'ghost') : (data.seasons[idx + 1] ? LinkButton('Next', `#/maps/${data.seasons[idx + 1].id}`, 'ghost') : null)),
  SeasonSelector(data, se),
  Card({ title: 'Map', class: 'map-card' },
    viewer ? viewer.el : Pending(se, true),
    viewer ? selOut : null,
    img ? h('p.muted.small.map-credit', se.credit ? `Image: ${se.credit}` : 'Image credit not recorded', se.license ? ` · ${se.license}` : '',
      se.sourceUrl ? [' · ', ext(se.sourceUrl, 'Source page')] : null) : null),
  Card({ title: `Points of interest (${viewer ? live.length : pois.length})`, kicker: viewer ? null : 'Listed with their change this season' }, poiList),
  Card({ title: 'Season facts' }, h('dl.hfacts',
    h('dt', 'Season name'), h('dd', se.name || NV),
    h('dt', 'Release period'), h('dd', periodOf(se)),
    h('dt', 'Map image'), h('dd', statusBadge(se.status)),
    h('dt', 'Verification'), h('dd', vBadge(se.verified)),
    h('dt', 'Sources'), h('dd', se.sources.length ? se.sources.map((u, i) => [i ? ' · ' : '', ext(u, `Source ${i + 1}`)]) : NV),
    h('dt', 'Notes'), h('dd', se.notes || NV),
    // Credit text only: the image itself is never loaded or linked until its licence is verified.
    !img && (se.license || se.sourceUrl) ? [h('dt', 'Image licence'), h('dd', se.license || NV, se.sourceUrl ? [' · ', ext(se.sourceUrl, 'Image file page')] : null)] : null),
  se.flags.length ? h('ul.small', se.flags.map((f) => h('li', f))) : null),
  Card({ title: 'Changes from previous season' }, diffBody),
  se.storm ? Card({ title: 'Storm' }, h('p.small', se.storm.notes), se.storm.sourceUrl ? h('p.small', ext(se.storm.sourceUrl, 'Source')) : null) : null);
}
