// Player portraits. One component for every place a pro's face shows: draft cards, profiles,
// leaderboards and team previews. Real photos come ONLY from data/portraits.json (licensed images,
// kept apart from player records). Everyone else, and any photo that fails to load, gets a
// deterministic initials avatar drawn as inline SVG (no network requests).
import { h, clear } from './dom.js';

// Square sizes in CSS px. Width/height are always set so nothing shifts while an image loads.
export const PORTRAIT_PX = { sm: 32, md: 48, lg: 96 };

// ---- portrait index (filled once by main.js from api.getPortraits()) ----
let INDEX = Object.create(null);
export function setPortraitIndex(map) { INDEX = Object.assign(Object.create(null), map || {}); }
export function portraitFor(playerId) { return (playerId && INDEX[playerId]) || null; }
export function portraitList() { return Object.values(INDEX); }

// ---- initials avatar ----
export function initialsOf(handle) {
  const words = String(handle || '?').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[^A-Za-z0-9 _-]/g, '').split(/[\s_-]+/).filter(Boolean);
  const s = words.length > 1 ? words[0][0] + words[1][0] : (words[0] || String(handle || '?'))[0];
  return (s || '?').toUpperCase();
}
// FNV-1a: same handle -> same number on every device.
export function handleHash(handle) {
  let x = 0x811c9dc5;
  for (const c of String(handle || '').toLowerCase()) { x ^= c.codePointAt(0); x = Math.imul(x, 0x01000193) >>> 0; }
  return x >>> 0;
}
const NAVY = ['#080F1D', '#101B2D'];
const BLUE = ['#168BFF', '#45B5FF'];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Returns the SVG markup string. Pattern, accent colour and angle all come from the handle hash.
export function initialsSvg(handle) {
  const n = handleHash(handle);
  const bg = NAVY[n & 1], band = NAVY[(n & 1) ^ 1];
  const accent = BLUE[(n >> 1) & 1], accent2 = BLUE[((n >> 1) & 1) ^ 1];
  const angle = [0, 45, 90, 135, 180, 225, 270, 315][(n >> 2) & 7];
  const style = (n >> 5) % 3; // 0 corner band, 1 ring, 2 stripes
  let deco;
  if (style === 0) deco = `<path d="M0 64 L64 0 L100 0 L0 100 Z" fill="${band}"/><path d="M0 88 L88 0 L96 0 L0 96 Z" fill="${accent}" opacity=".85"/>`;
  else if (style === 1) deco = `<circle cx="50" cy="50" r="40" fill="${band}"/><circle cx="50" cy="50" r="40" fill="none" stroke="${accent}" stroke-width="3" stroke-dasharray="${60 + (n % 120)} 400" stroke-linecap="round"/>`;
  else deco = `<rect x="-20" y="14" width="140" height="10" fill="${band}"/><rect x="-20" y="80" width="140" height="4" fill="${accent}" opacity=".9"/><rect x="-20" y="88" width="140" height="2" fill="${accent2}" opacity=".7"/>`;
  const text = esc(initialsOf(handle));
  const fs = text.length > 1 ? 38 : 46;
  return `<svg viewBox="0 0 100 100" width="100%" height="100%" role="presentation" focusable="false">`
    + `<rect width="100" height="100" fill="${bg}"/><g transform="rotate(${angle} 50 50)">${deco}</g>`
    + `<text x="50" y="50" dy=".35em" text-anchor="middle" font-family="inherit" font-weight="800" font-size="${fs}" fill="#FFFFFF" letter-spacing="-1">${text}</text></svg>`;
}

function initialsInto(el, handle) {
  clear(el);
  el.innerHTML = initialsSvg(handle);
  el.classList.add('pt-initials');
  el.setAttribute('data-portrait', 'initials');
  el.setAttribute('aria-hidden', 'true');
}

// Portrait({ handle, playerId, portrait, size, dev })
// - portrait: a normalized portrait object, or null to force initials; omitted -> looked up by playerId.
// - dev: dev-fixture players never show photos.
export function Portrait({ handle = '', playerId, portrait, size = 'md', dev = false, onFallback } = {}) {
  const px = PORTRAIT_PX[size] || PORTRAIT_PX.md;
  const pt = dev ? null : portrait !== undefined ? portrait : portraitFor(playerId);
  const el = h('span.portrait', { class: `pt-${size}${dev ? ' pt-dev' : ''}`, style: { width: px + 'px', height: px + 'px' } });
  if (!pt || !pt.url) { initialsInto(el, handle); return el; }

  el.setAttribute('data-portrait', 'photo');
  const skel = h('span.pt-skel', { 'aria-hidden': 'true' });
  const img = h('img.pt-img', {
    src: pt.url, alt: `${handle || 'Player'} portrait`, width: px, height: px, loading: 'lazy', decoding: 'async',
    style: { objectPosition: `${pt.focusX ?? 50}% ${pt.focusY ?? 50}%` },
    on: {
      load: () => { el.classList.add('pt-loaded'); if (skel.parentNode) skel.parentNode.removeChild(skel); },
      error: () => { el.classList.add('pt-fallback'); initialsInto(el, handle); if (onFallback) onFallback(); },
    },
  });
  const pic = h('picture.pt-pic', pt.webpUrl ? h('source', { type: 'image/webp', srcset: pt.webpUrl }) : null, img);
  el.appendChild(skel); el.appendChild(pic);
  return el;
}

// Small "Photo: X, CC BY-SA 4.0" line shown under a real photo (profile pages).
export function PortraitCredit(pt) {
  if (!pt) return null;
  return h('p.pt-credit', pt.credit || pt.license, ' ',
    pt.licenseUrl ? h('a', { href: pt.licenseUrl, target: '_blank', rel: 'noopener' }, 'License') : null,
    pt.sourcePage ? [' · ', h('a', { href: pt.sourcePage, target: '_blank', rel: 'noopener' }, 'Source')] : null,
    ' · ', h('a', { href: '#/credits' }, 'All credits'));
}
