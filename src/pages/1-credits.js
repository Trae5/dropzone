// Photo credits: every licensed portrait with its author, license and source page.
import { h } from '../components/dom.js';
import { Card, PageHead, EmptyState, LinkButton, fmtDate } from '../components/ui.js';
import { Portrait } from '../components/portrait.js';
import { EPIC_DISCLAIMER } from './history.js';
import { Page } from '../components/layout.js';
import { mapCredits } from '../data/maps.js';

export async function CreditsPage({ api }) {
  let pt;
  try { pt = await api.getPortraits(); } catch { pt = { list: [] }; }
  const list = (pt && pt.list) || [];
  let maps = null;
  try { maps = await api.getMaps(); } catch { maps = null; }
  const mc = mapCredits(maps);
  const ext = (url, label) => (url ? h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, label) : null);
  const mapRows = mc.length
    ? h('ul.credit-list.map-credits', mc.map((m) => h('li.credit-row', h('div',
        h('p', h('a', { href: `#/maps/${m.id}` }, m.label)),
        h('p.muted.small', m.credit ? `Image: ${m.credit}` : 'Credit not recorded'),
        h('p.small', m.licenseUrl ? ext(m.licenseUrl, m.license || 'Licence') : (m.license || 'Licence not recorded'),
          m.sourceUrl ? [' · ', ext(m.sourceUrl, 'Source page')] : null)))))
    : h('p.muted.small', 'No map images are shown yet. Each season shows "Map image pending" until its image and licence are verified.');
  const rows = list.length
    ? h('ul.credit-list', list.map((p) => h('li.credit-row',
        Portrait({ handle: p.handle || p.playerId, playerId: p.playerId, portrait: p, size: 'md' }),
        h('div',
          h('p', h('a', { href: `#/players/${encodeURIComponent(p.playerId)}` }, p.handle || p.playerId)),
          h('p.muted.small', p.author ? `Photo by ${p.author}` : 'Author not recorded'),
          h('p.small',
            p.licenseUrl ? h('a', { href: p.licenseUrl, target: '_blank', rel: 'noopener noreferrer' }, p.license) : p.license,
            p.sourcePage ? [' · ', h('a', { href: p.sourcePage, target: '_blank', rel: 'noopener noreferrer' }, 'Source page')] : null,
            p.updatedAt ? [' · ', h('span.asof', `added ${fmtDate(p.updatedAt)}`)] : null)))))
    : EmptyState({ title: 'No licensed portraits yet', body: 'Every pro shows an initials avatar until a photo with a recorded license or permission is added.' });
  return Page({ layout: 'list', section: 'account', active: '#/credits' }, PageHead('Credits', 'Who took the photos, and the license each one is used under.'),
    Card({ title: `Player photos (${list.length})` }, rows),
    Card({ title: 'Photo rules' },
      h('ul.small',
        h('li', 'Only images with a recorded free license or written permission are used. Nothing is scraped or hot-linked without permission.'),
        h('li', 'Every other pro gets an initials avatar drawn on your device, with no outside requests.'),
        h('li', 'Photos live in their own file (data/portraits.json), separate from player stats.')),
      LinkButton('Portrait admin', '#/admin/portraits', 'ghost')),
    Card({ title: 'Tournament logos' },
      h('p.small.hdisclaimer', EPIC_DISCLAIMER),
      h('ul.small',
        h('li', 'Tournament logos and posters are official Epic Games art, stored with the site (never hot-linked) and shown only once the archived source page is recorded.'),
        h('li', 'A tournament without a stored logo shows a neutral "Logo coming" placeholder, never unrelated Fortnite art.'),
        h('li', 'Each logo lists the page it was archived from on that tournament\'s detail page.')),
      LinkButton('Tournament History', '#/history', 'ghost'), LinkButton('Tournament admin', '#/admin/tournaments', 'ghost'), LinkButton('Pro database admin', '#/admin/pros', 'ghost')),
    Card({ title: `Map images (${mc.length})` }, mapRows,
      h('ul.small',
        h('li', 'Fortnite map images are Epic Games art. Each one is stored with the site and shown only once its licence or permission and source page are recorded.'),
        h('li', 'A season without a verified image shows a placeholder, never another season\'s map.')),
      LinkButton('Maps', '#/maps', 'ghost'), LinkButton('Map admin', '#/admin/maps', 'ghost')));
}
