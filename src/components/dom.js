// Tiny DOM builder. h('div.card#x', { on: { click }, 'aria-label': '...' }, ...children)
export function h(tag, props, ...kids) {
  if (props && (typeof props !== 'object' || props.nodeType || Array.isArray(props))) { kids.unshift(props); props = null; }
  const [name, ...rest] = tag.split(/(?=[.#])/);
  const el = document.createElement(name || 'div');
  for (const r of rest) { if (r[0] === '.') el.classList.add(r.slice(1)); else el.id = r.slice(1); }
  if (props) for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'on') for (const [ev, fn] of Object.entries(v)) el.addEventListener(ev, fn);
    else if (k === 'class') String(v).split(/\s+/).filter(Boolean).forEach((c) => el.classList.add(c));
    else if (k === 'text') el.textContent = v;
    else if (k === 'svg') el.innerHTML = v; // trusted, static icon markup only
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  append(el, kids);
  return el;
}
export function append(el, kids) {
  for (const k of kids.flat(Infinity)) {
    if (k === null || k === undefined || k === false) continue;
    el.appendChild(k.nodeType ? k : document.createTextNode(String(k)));
  }
  return el;
}
export function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }
// Re-renderable region: returns { el, update() }.
export function region(renderFn, tag = 'div') {
  const el = h(tag);
  const update = async () => { const out = await renderFn(); clear(el); append(el, [out]); };
  return { el, update };
}
export const isPreview = () => typeof window !== 'undefined' && !!window.DZ_PREVIEW;
