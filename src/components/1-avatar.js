// Build V: DropZone's own player avatar ("Runner"): an original, simple stylised figure drawn in SVG.
// It is not any game's character. Outfit colours, headgear, back item, pose and glow come from the Locker.
import { SKIN_TONES, currentLook, itemById } from '../engine/locker.js';

// Returns SVG markup for one Runner standing on the origin (feet at y=0), about 120 units tall.
export function runnerSvg(look, seasons, { accent = '#45B5FF', cls = 'runner' } = {}) {
  const L = look || {};
  const outfit = itemById(seasons, L.outfit) || itemById([], 'o-rookie');
  const [top0, trim, legs, shoes] = outfit.colors;
  const top = L.tint || top0;
  const skin = SKIN_TONES[L.tone ?? 1] || SKIN_TONES[1];
  const head = (itemById(seasons, L.head) || {}).shape || 'none';
  const back = (itemById(seasons, L.back) || {}).shape || 'none';
  const pose = (itemById(seasons, L.pose) || {}).pose || 'idle';
  const glow = (itemById(seasons, L.trail) || {}).glow || accent;

  // arms: [left, right] paths from the shoulders
  const ARMS = {
    idle: ['M-17 -78 Q-26 -60 -24 -42', 'M17 -78 Q26 -60 24 -42'],
    wave: ['M-17 -78 Q-26 -60 -24 -42', 'M17 -78 Q32 -92 30 -112'],
    cross: ['M-17 -78 Q-20 -64 8 -62', 'M17 -78 Q20 -66 -8 -66'],
    spin: ['M-17 -78 Q-34 -70 -42 -76', 'M17 -78 Q34 -70 42 -76'],
    flex: ['M-17 -78 Q-36 -84 -32 -104', 'M17 -78 Q36 -84 32 -104'],
  }[pose] || ['M-17 -78 Q-26 -60 -24 -42', 'M17 -78 Q26 -60 24 -42'];
  const hand = (d) => { const m = d.match(/(-?\d+) (-?\d+)$/); return m ? `<circle cx="${m[1]}" cy="${m[2]}" r="4.2" fill="${skin}"/>` : ''; };

  const backArt = {
    none: '',
    pack: `<rect x="-15" y="-80" width="30" height="34" rx="8" fill="${trim}" stroke="#0006" stroke-width="1"/>`,
    fins: `<path d="M-10 -78 L-40 -104 L-30 -64 Z M10 -78 L40 -104 L30 -64 Z" fill="${glow}" opacity=".85"/>`,
    jets: `<rect x="-20" y="-80" width="10" height="26" rx="4" fill="${trim}"/><rect x="10" y="-80" width="10" height="26" rx="4" fill="${trim}"/><path d="M-19 -54 L-15 -44 L-11 -54 Z M11 -54 L15 -44 L19 -54 Z" fill="${glow}"/>`,
    flag: `<path d="M12 -80 L12 -128" stroke="#ddd" stroke-width="2"/><path d="M12 -128 L40 -121 L12 -112 Z" fill="${glow}"/>`,
  }[back] || '';
  const headArt = {
    none: '',
    cap: `<path d="M-14 -106 Q0 -122 14 -106 Z" fill="${trim}"/><path d="M4 -107 L22 -104 L4 -102 Z" fill="${trim}"/>`,
    beanie: `<path d="M-14 -104 Q0 -126 14 -104 Z" fill="${trim}"/><rect x="-15" y="-106" width="30" height="5" rx="2" fill="${top}"/>`,
    phones: `<path d="M-14 -100 Q0 -126 14 -100" fill="none" stroke="#1B2230" stroke-width="3.4"/><rect x="-18" y="-104" width="6" height="11" rx="2.5" fill="${trim}"/><rect x="12" y="-104" width="6" height="11" rx="2.5" fill="${trim}"/>`,
    visor: `<rect x="-13" y="-103" width="26" height="6" rx="3" fill="${glow}" opacity=".9"/>`,
    antenna: `<path d="M6 -112 L12 -128" stroke="#C9D3E6" stroke-width="2"/><circle cx="12" cy="-129" r="3" fill="${glow}"/>`,
    halo: `<ellipse cx="0" cy="-124" rx="12" ry="3.4" fill="none" stroke="#FFD166" stroke-width="2.4"/>`,
  }[head] || '';

  return `<g class="${cls}">` +
    `<ellipse cx="0" cy="2" rx="26" ry="5" fill="${glow}" opacity=".35"/>` + backArt +
    // legs + shoes
    `<path d="M-11 -42 L-12 -6 L-3 -6 L-1 -42 Z M1 -42 L3 -6 L12 -6 L11 -42 Z" fill="${legs}"/>` +
    `<rect x="-15" y="-7" width="13" height="7" rx="3" fill="${shoes}"/><rect x="2" y="-7" width="13" height="7" rx="3" fill="${shoes}"/>` +
    // torso: rounded hoodie with a chevron stripe
    `<path d="M-18 -80 Q0 -88 18 -80 L15 -40 Q0 -36 -15 -40 Z" fill="${top}"/>` +
    `<path d="M-10 -66 L0 -58 L10 -66" fill="none" stroke="${trim}" stroke-width="3" stroke-linecap="round"/>` +
    `<rect x="-15" y="-45" width="30" height="5" rx="2" fill="${trim}"/>` +
    // arms
    ARMS.map((d) => `<path d="${d}" fill="none" stroke="${top}" stroke-width="8" stroke-linecap="round"/>${hand(d)}`).join('') +
    // head: round, simple dot eyes, no game-character features
    `<rect x="-5" y="-90" width="10" height="8" fill="${skin}"/>` +
    `<circle cx="0" cy="-100" r="13" fill="${skin}"/>` +
    `<circle cx="-4.5" cy="-100" r="1.6" fill="#1B2230"/><circle cx="4.5" cy="-100" r="1.6" fill="#1B2230"/>` +
    `<path d="M-3.5 -94.5 Q0 -92 3.5 -94.5" fill="none" stroke="#1B2230" stroke-width="1.2" stroke-linecap="round"/>` +
    headArt + `</g>`;
}

// A small standalone preview (for Locker tiles).
export function runnerPreview(look, seasons, opts = {}) {
  return `<svg viewBox="-50 -140 100 150" role="img" aria-label="${opts.label || 'Your Runner'}">${runnerSvg(look, seasons, opts)}</svg>`;
}
export { currentLook };
