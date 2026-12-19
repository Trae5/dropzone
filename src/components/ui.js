// Reusable components: Card, PlayerCard, StatBar, Table, Badge, Tabs, Skeleton, ErrorState, EmptyState,
// plus source links, facts and form fields that swap to preview-safe equivalents (see fields below).
import { h, clear, append, isPreview } from './dom.js';
import { ICONS } from './icons.js';
import { Portrait } from './portrait.js';

export const fmtNum = (n) => (typeof n === 'number' ? n.toLocaleString('en-US') : '');
export const fmtMoney = (n) => (typeof n === 'number' ? '$' + Math.round(n).toLocaleString('en-US') : '');
export const fmtPct = (x) => (typeof x === 'number' ? Math.round(x * 100) + '%' : '');
export const fmtDate = (d) => {
  if (!d) return '';
  const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?/.exec(d); if (!m) return String(d);
  const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+m[2] - 1];
  return m[3] ? `${mon} ${+m[3]}, ${m[1]}` : `${mon} ${m[1]}`;
};
export const initials = (s) => (String(s).replace(/[^A-Za-z0-9 _]/g, '').split(/[\s_]+/).filter(Boolean).map((w) => w[0]).join('').slice(0, 2) || String(s).slice(0, 2)).toUpperCase();

export function Icon(name) { return h('span.icon', { svg: ICONS[name] || '' }); }

export function Card({ title, action, kicker, class: cls } = {}, ...body) {
  return h('section.card', { class: cls },
    (title || action) && h('header.card-head', h('div', kicker && h('p.kicker', kicker), title && h('h2.card-title', title)), action || null),
    h('div.card-body', body));
}

const BADGES = { simulated: ['Simulated', 'badge-sim'], historical: ['Official', 'badge-off'], official: ['Official', 'badge-off'], dev: ['Dev fixture, not real', 'badge-dev'], phase2: ['Coming in phase 2', 'badge-soon'], phase3: ['Coming in phase 3', 'badge-soon'] };
export function Badge(kind, text) { const [t, c] = BADGES[kind] || [text || kind, 'badge-neutral']; return h('span.badge', { class: c }, text || t); }
export function SourceBadge(source) { return Badge(source === 'historical' || source === 'official' ? 'historical' : 'simulated'); }

export function SourceLink(f, label) {
  if (!f || !f.source) return null;
  return h('a.src', { href: f.source, target: '_blank', rel: 'noopener noreferrer', title: f.source }, Icon('link'), label || f.sourceName || 'source');
}
export function AsOf(f) { return f && f.asOf ? h('span.asof', `as of ${fmtDate(f.asOf)}`) : null; }
// A sourced fact, or an honest "No data".
export function Fact(f, fmt = (v) => String(v)) {
  if (!f) return h('span.nodata', 'No data');
  return h('span.fact', h('span.fact-v', fmt(f.value)), h('span.fact-meta', SourceLink(f), AsOf(f)));
}

// Initials only (e.g. the user's own profile). Pros use Portrait, which falls back to the same avatar.
export function Avatar(name, size = 'md', dev = false) { return Portrait({ handle: name, portrait: null, size, dev }); }

export function PlayerCard(p, { onClick } = {}) {
  const ovr = p.sim && p.sim.ovr;
  return h('a.pcard', { href: `#/players/${encodeURIComponent(p.id)}` },
    h('div.pcard-top', Portrait({ handle: p.handle, playerId: p.id, size: 'md', dev: p.isDevFixture }), h('div.pcard-ovr', { title: 'DropZone sim OVR (not a real stat)' }, h('span.ovr-n', ovr ?? '–'), h('span.ovr-l', 'OVR'))),
    h('div.pcard-name', p.handle), p.isDevFixture && Badge('dev'),
    h('div.pcard-sub', p.region, p.team ? ` · ${p.team.value}` : ''),
    h('dl.pcard-stats',
      h('div', h('dt', 'PR'), h('dd', p.pr ? fmtNum(p.pr.value) : h('span.nodata', 'No data'))),
      h('div', h('dt', 'Earnings'), h('dd', p.earnings ? fmtMoney(p.earnings.value) : h('span.nodata', 'No data')))));
}

export function StatBar({ label, value, max = 99, how, nodata = 'No data' }) {
  const has = typeof value === 'number';
  return h('div.statbar',
    h('div.statbar-row', h('span.statbar-l', label), h('span.statbar-v', has ? value : h('span.nodata', nodata))),
    h('div.statbar-track', h('div.statbar-fill', { style: { transform: `scaleX(${has ? Math.max(0.02, value / max) : 0})` } })),
    how && h('p.how', how));
}

// columns: [{ key, label, render?(row,i), num?:bool, cls? }]
export function Table({ columns, rows, empty = 'Nothing here yet.', caption, compact }) {
  if (!rows || !rows.length) return EmptyState({ title: empty });
  return h('div.table-wrap', h('table.tbl', { class: compact ? 'tbl-compact' : null },
    caption && h('caption.sr', caption),
    h('thead', h('tr', columns.map((c) => h('th', { class: (c.num ? 'num ' : '') + (c.cls || ''), scope: 'col' }, c.label)))),
    h('tbody', rows.map((r, i) => h('tr', columns.map((c) => h('td', { class: (c.num ? 'num ' : '') + (c.cls || '') }, c.render ? c.render(r, i) : r[c.key])))))));
}

// tabs: [{ id, label, render: () => Node }]
export function Tabs(tabs, { active, onChange } = {}) {
  let cur = active || tabs[0].id;
  const panel = h('div.tab-panel', { role: 'tabpanel' });
  const bar = h('div.tabs', { role: 'tablist' });
  const draw = async () => {
    clear(bar); clear(panel);
    tabs.forEach((t) => bar.appendChild(h('button.tab', { type: 'button', role: 'tab', 'aria-selected': String(t.id === cur), on: { click: () => { cur = t.id; onChange && onChange(cur); draw(); } } }, t.label)));
    const t = tabs.find((x) => x.id === cur); append(panel, [await t.render()]);
  };
  draw();
  return h('div.tabs-wrap', bar, panel);
}

export function Skeleton({ lines = 3, cards = 0 } = {}) {
  return h('div.skel-wrap', { 'aria-busy': 'true', 'aria-label': 'Loading' },
    cards ? h('div.grid-cards', Array.from({ length: cards }, () => h('div.skel.skel-card'))) : null,
    Array.from({ length: lines }, (_, i) => h('div.skel.skel-line', { style: { width: `${90 - i * 12}%` } })));
}
export function EmptyState({ title, body, action } = {}) {
  return h('div.state.state-empty', h('div.state-mark', Icon('bolt')), h('p.state-title', title), body && h('p.state-body', body), action || null);
}
export function ErrorState({ title = 'Something went wrong', body, onRetry } = {}) {
  return h('div.state.state-error', { role: 'alert' }, h('p.state-title', title), body && h('p.state-body', body),
    onRetry && Button('Try again', onRetry, 'ghost'));
}
export function ComingSoon(phase, text) { return h('div.coming', Badge(`phase${phase}`), h('span', text)); }

export function Button(label, onClick, variant = 'primary', extra = {}) {
  return h('button.btn', { type: 'button', class: `btn-${variant}`, ...extra, on: { click: onClick } }, label);
}
export function LinkButton(label, href, variant = 'ghost') { return h('a.btn', { href, class: `btn-${variant}` }, label); }
// Two-step confirm for destructive actions (no browser confirm()).
export function ConfirmButton(label, onConfirm, confirmLabel = 'Tap again to confirm') {
  let armed = false, timer;
  const b = h('button.btn.btn-danger', { type: 'button', on: { click: async () => {
    if (!armed) { armed = true; b.textContent = confirmLabel; timer = setTimeout(() => { armed = false; b.textContent = label; }, 3000); return; }
    clearTimeout(timer); await onConfirm();
  } } }, label);
  return b;
}
export function Toggle({ label, checked, onChange, hint }) {
  let on = !!checked;
  const b = h('button.switch', { type: 'button', role: 'switch', 'aria-checked': String(on), on: { click: () => { on = !on; b.setAttribute('aria-checked', String(on)); onChange(on); } } }, h('span.switch-knob'));
  return h('div.field.field-row', h('div', h('span.field-l', label), hint && h('p.hint', hint)), b);
}

// ---------- Fields ----------
// Real site: real form, input and select elements. Preview build (window.DZ_PREVIEW): the page host strips form
// controls, so the same fields render as contenteditable boxes and chip buttons with identical behaviour.
export function TextField({ label, value = '', placeholder = '', maxLength = 40, onInput, id, type = 'text' }) {
  const fid = id || 'f-' + Math.random().toString(36).slice(2, 8);
  if (isPreview()) {
    const box = h('div.input.input-ce', { contenteditable: 'true', role: 'textbox', 'aria-label': label, 'data-placeholder': placeholder, id: fid, spellcheck: 'false' }, value);
    box.addEventListener('input', () => {
      let v = box.textContent.replace(/\n/g, ' ');
      if (v.length > maxLength) { v = v.slice(0, maxLength); box.textContent = v; }
      onInput && onInput(v);
    });
    box.addEventListener('keydown', (e) => { if (e.key === 'Enter') e.preventDefault(); });
    return h('div.field', h('span.field-l', label), box);
  }
  const inp = h('input.input', { id: fid, type, value, placeholder, maxlength: maxLength, autocomplete: 'off' });
  inp.addEventListener('input', () => onInput && onInput(inp.value));
  return h('div.field', h('label.field-l', { for: fid }, label), inp);
}
// options: [{ value, label }]. Chips everywhere for short lists; a select element for long ones on the real site.
export function ChoiceField({ label, options, value, onChange, select = false }) {
  if (select && !isPreview()) {
    const fid = 'f-' + Math.random().toString(36).slice(2, 8);
    const s = h('select.input', { id: fid }, options.map((o) => h('option', { value: o.value, selected: o.value === value ? true : null }, o.label)));
    s.addEventListener('change', () => onChange(s.value));
    return h('div.field', h('label.field-l', { for: fid }, label), s);
  }
  let cur = value;
  const row = h('div.chips', { role: 'radiogroup', 'aria-label': label });
  const draw = () => { clear(row); options.forEach((o) => row.appendChild(h('button.chip', { type: 'button', role: 'radio', 'aria-checked': String(o.value === cur), on: { click: () => { cur = o.value; draw(); onChange(o.value); } } }, o.label))); };
  draw();
  return h('div.field', h('span.field-l', label), row);
}
export function ColorField({ label, value, swatches, onChange }) {
  let cur = value;
  const row = h('div.swatches', { role: 'radiogroup', 'aria-label': label });
  const draw = () => { clear(row); swatches.forEach((c) => row.appendChild(h('button.swatch', { type: 'button', role: 'radio', 'aria-label': c, 'aria-checked': String(c === cur), style: { background: c }, on: { click: () => { cur = c; draw(); onChange(c); } } }))); };
  draw();
  const kids = [h('span.field-l', label), row];
  if (!isPreview()) {
    const inp = h('input.color', { type: 'color', value, 'aria-label': 'Custom color' });
    inp.addEventListener('input', () => { cur = inp.value; draw(); onChange(inp.value); });
    kids.push(h('label.hint.custom-color', inp, ' Custom color'));
  }
  return h('div.field', kids);
}
// Form wrapper: real form element with submit on the site; a plain group in the preview, submit = button click.
export function Form({ onSubmit, submitLabel, extra }, ...fields) {
  if (isPreview()) return h('div.form', fields, h('div.form-actions', Button(submitLabel, () => onSubmit()), extra || null));
  const f = h('form.form', { novalidate: true }, fields, h('div.form-actions', h('button.btn.btn-primary', { type: 'submit' }, submitLabel), extra || null));
  f.addEventListener('submit', (e) => { e.preventDefault(); onSubmit(); });
  return f;
}
export function FormError() { const el = h('p.form-err', { role: 'alert' }); return { el, set: (m) => { el.textContent = m || ''; } }; }
export function toast(msg) {
  const host = document.getElementById('toasts'); if (!host) return;
  const t = h('div.toast', { role: 'status' }, msg); host.appendChild(t);
  setTimeout(() => { t.classList.add('toast-out'); setTimeout(() => t.remove && t.remove(), 300); }, 2400);
}
export function PageHead(title, sub, ...actions) { return h('header.page-head', h('div', h('h1', title), sub && h('p.page-sub', sub)), actions.length ? h('div.page-actions', actions) : null); }
