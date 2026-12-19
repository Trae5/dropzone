// Custom ARIA controls (no native form tags, so the preview bundle stays form-free).
import { h, clear } from './dom.js';

// Number stepper: role=spinbutton with -/+ buttons and keyboard support.
// value may be null (shown as "Not set") when allowNull is true.
export function Stepper({ label, value, min = 0, max = 100, step = 1, big = 0, allowNull = false, suffix = '', onChange, hint }) {
  let cur = value == null ? null : Number(value);
  const out = h('div.stepper-v', { role: 'spinbutton', tabindex: '0', 'aria-label': label, 'aria-valuemin': String(min), 'aria-valuemax': String(max) });
  const clamp = (v) => Math.max(min, Math.min(max, v));
  const draw = () => {
    out.textContent = cur == null ? 'Not set' : `${cur}${suffix}`;
    out.setAttribute('aria-valuenow', cur == null ? '' : String(cur));
    out.setAttribute('aria-valuetext', cur == null ? 'Not set' : `${cur}${suffix}`);
  };
  const set = (v) => { cur = v == null ? null : clamp(v); draw(); onChange && onChange(cur); };
  const bump = (d) => set(cur == null ? (d > 0 ? min : max) : cur + d);
  out.addEventListener('keydown', (e) => {
    const k = e.key;
    if (k === 'ArrowUp' || k === 'ArrowRight') bump(step);
    else if (k === 'ArrowDown' || k === 'ArrowLeft') bump(-step);
    else if (k === 'PageUp') bump(big || step * 5);
    else if (k === 'PageDown') bump(-(big || step * 5));
    else if (k === 'Home') set(min);
    else if (k === 'End') set(max);
    else if ((k === 'Delete' || k === 'Backspace') && allowNull) set(null);
    else return;
    e.preventDefault();
  });
  draw();
  const btn = (txt, d, aria) => h('button.stepper-b', { type: 'button', 'aria-label': `${aria} ${label}`, on: { click: () => bump(d) } }, txt);
  return h('div.field',
    h('span.field-l', label),
    h('div.stepper',
      big ? btn('−5', -big, 'Decrease by 5') : null,
      btn('−', -step, 'Decrease'), out, btn('+', step, 'Increase'),
      big ? btn('+5', big, 'Increase by 5') : null,
      allowNull ? h('button.stepper-b.stepper-clear', { type: 'button', 'aria-label': `Clear ${label}`, on: { click: () => set(null) } }, 'Clear') : null),
    hint ? h('p.how', hint) : null);
}

// Small error line under a field. Returns { el, set }.
export function FieldError() {
  const el = h('p.field-err', { role: 'alert' });
  return { el, set: (m) => { el.textContent = m || ''; el.hidden = !m; } };
}

// Progress bar for multi-step flows.
export function Progress(stepIndex, total, label) {
  const pct = Math.round(((stepIndex + 1) / total) * 100);
  return h('div.progress', { role: 'progressbar', 'aria-valuemin': '1', 'aria-valuemax': String(total), 'aria-valuenow': String(stepIndex + 1), 'aria-label': label || 'Progress' },
    h('div.progress-fill', { style: { transform: `scaleX(${pct / 100})` } }));
}

// Meter (energy, form, readiness): visual only.
export function Meter(label, value, max = 100, tone = '') {
  const v = Math.max(0, Math.min(max, Number(value) || 0));
  return h('div.meter', { class: tone ? `meter-${tone}` : null },
    h('div.meter-row', h('span', label), h('strong', String(Math.round(v)))),
    h('div.meter-track', { role: 'meter', 'aria-label': label, 'aria-valuemin': '0', 'aria-valuemax': String(max), 'aria-valuenow': String(Math.round(v)) },
      h('div.meter-fill', { style: { transform: `scaleX(${v / max})` } })));
}

export function swap(node, next) { clear(node); if (next) node.appendChild(next); return node; }
