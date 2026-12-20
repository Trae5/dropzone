// Tournament logos. Only images from data/tournament_images.json marked usable:true (stored locally under
// site/assets/tournaments/<id>/, never hot-linked) or an admin's own upload are shown. Everything else gets a
// neutral "Logo coming" placeholder: no random Fortnite art, no guessed logos.
import { h } from './dom.js';

export const LOGO_PX = { sm: 40, md: 72, lg: 160 };

let INDEX = Object.create(null);
export function setTournamentImageIndex(map) { INDEX = Object.assign(Object.create(null), map || {}); }
export function tournamentImageFor(id) { return (id && INDEX[id]) || null; }

// Where the image itself lives: an inlined data URL (preview / upload) or the local stored file.
export function logoSrc(img) {
  if (!img) return null;
  if (img.dataUrl) return img.dataUrl;
  return img.file ? '/' + String(img.file).replace(/^\/+/, '') : null;
}

export function LogoPlaceholder({ name, size = 'md' }) {
  const px = LOGO_PX[size] || LOGO_PX.md;
  return h('div.tlogo.tlogo-empty', { role: 'img', 'aria-label': `${name || 'Tournament'}: logo coming`, style: { width: px + 'px', height: px + 'px' } },
    h('span.tlogo-mark', 'DZ'), size === 'sm' ? null : h('span.tlogo-note', 'Logo coming'));
}

export function TournamentLogo({ tournament, image, size = 'md' }) {
  const t = tournament || {};
  const img = image !== undefined ? image : tournamentImageFor(t.id);
  const src = logoSrc(img);
  if (!src) return LogoPlaceholder({ name: t.name, size });
  const px = LOGO_PX[size] || LOGO_PX.md;
  const el = h('img.tlogo', { src, alt: `${t.name || 'Tournament'} ${img.kind || 'logo'}`, width: px, height: px, loading: 'lazy', decoding: 'async' });
  el.addEventListener('error', () => { if (el.parentNode) el.parentNode.replaceChild(LogoPlaceholder({ name: t.name, size }), el); });
  return el;
}
