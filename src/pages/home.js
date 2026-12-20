// Home / main menu: Ricky's design (inbox menu_design.png, Dec 19) placed as drawn.
// Full-bleed page with its own top bar and footer. Every other page gets the same HomeTopBar + SiteFooter from the app shell (main.js).
import { h } from '../components/dom.js';
import { DZI } from '../components/dz_icons.js';
import { ASSETS } from '../data/assets.js';
import { NAV_ITEMS } from '../nav.js';

const ic = (n, cls = 'dzi') => h('span.' + cls, { svg: DZI[n] });

// Sample rows exactly as drawn in the design (display content, not real-player data).
export const HOME_EVENTS = [
  { mon: 'DEC', day: '20', name: 'DropZone Cup', meta: 'Trios • $250K Prize Pool' },
  { mon: 'DEC', day: '21', name: 'Daily Draft', meta: 'Build Your Squad' },
  { mon: 'DEC', day: '22', name: 'Creator Showdown', meta: 'Solo • $100K Prize Pool' },
];
export const HOME_RESULTS = [
  { place: '1st', mark: 'zenith', team: 'Team Zenith', pts: '+250 Pts' },
  { place: '2nd', mark: 'vortex', team: 'Vortex Esports', pts: '+180 Pts' },
  { place: '3rd', mark: 'nova', team: 'Nova Gaming', pts: '+150 Pts' },
];
const CARDS = [
  { href: '#/career', icon: 'trophy', t: 'Start a Career', d: 'Become a pro player.' },
  { href: '#/draft', icon: 'play', t: 'Simulate a Final', d: 'Test your skills.' },
  { href: '#/manager', icon: 'briefcase', t: 'Manager Mode', d: 'Build and manage your org.' },
  { href: '#/competitive', icon: 'calendar', t: 'Tournaments', d: 'Compete for glory.' },
];

export function HomeTopBar(active = '#/') {
  return h('header.dzh-top',
    h('a.dzh-logo', { href: '#/', 'aria-label': 'DropZone home', 'aria-current': active === '#/' ? 'page' : null }, h('img', { src: ASSETS.logo, alt: 'DZ', width: '92', height: '58' })),
    h('nav.dzh-tabs', { 'aria-label': 'Main' }, NAV_ITEMS.map((n) => h('a.dzh-tab', { href: n.href, 'aria-current': n.href === active ? 'page' : null }, ic(n.dz), h('span', n.label)))),
    h('span.dzh-sp'),
    h('a.dzh-coin', { href: '#/store', 'aria-label': 'V-coins: 0 (simulated currency)' }, h('span.dzh-v', 'V'), h('b', '0')),
    h('a.dzh-avatar', { href: '#/account', 'aria-label': 'Account', 'aria-current': active === '#/account' ? 'page' : null }, ic('user')));
}

// One shared online/offline listener for every status line on screen.
let statusBound = false;
function syncStatus() {
  const on = typeof navigator === 'undefined' || navigator.onLine !== false;
  for (const el of document.querySelectorAll ? document.querySelectorAll('.dzh-status') : []) {
    el.classList.toggle('off', !on); const b = el.querySelector && el.querySelector('b'); if (b) b.textContent = on ? 'Online' : 'Offline';
  }
}
export function SiteFooter(extra = null) {
  const on = typeof navigator === 'undefined' || navigator.onLine !== false;
  const st = h('span.dzh-status' + (on ? '' : '.off'), h('i.dzh-dot'), 'Server Status: ', h('b', on ? 'Online' : 'Offline'));
  if (!statusBound && typeof addEventListener === 'function') { statusBound = true; addEventListener('online', syncStatus); addEventListener('offline', syncStatus); }
  return h('footer.dzh-foot', st, extra, h('span.dzh-sp'), h('span.dzh-tag', 'DropZone', h('i', '•'), 'Compete', h('i', '•'), 'Progress'),
    h('p.dzh-legal', 'Fan project, not affiliated with or endorsed by Epic Games; logos are property of Epic Games.'));
}

export async function HomePage() {
  const card = (c) => h('a.dzh-card', { href: c.href }, ic(c.icon, 'dzh-cic'), h('span.dzh-ct', h('b', c.t), h('span', c.d)), ic('chev', 'dzh-chev'));
  const panelHead = (icon, title, href) => h('div.dzh-ph', ic(icon, 'dzh-pic'), h('h2', title), h('a.dzh-all', { href }, 'View All', ic('arrow')));
  return h('div.dzh',
    HomeTopBar('#/'),
    h('div.dzh-body',
      h('div.dzh-rail', h('span', 'DropZone')),
      h('div.dzh-main',
        h('section.dzh-hero',
          h('h1.dzh-title', h('span', 'DROP'), h('em', 'ZONE')),
          h('p.dzh-legacy', 'Build a legacy.'),
          h('p.dzh-sub', 'The ultimate Fortnite esports management experience.')),
        h('div.dzh-cards', CARDS.map(card)),
        h('section.dzh-feat',
          h('h2.dzh-fh', 'Featured Tournament'),
          h('div.dzh-fcard',
            h('img.dzh-fart', { src: ASSETS.banner, alt: '', width: '436', height: '206' }),
            h('img.dzh-crown', { src: ASSETS.crown, alt: '', width: '132', height: '116' }),
            h('div.dzh-fbody',
              h('h3.dzh-fname', 'DropZone', h('br'), 'Pro Series Final'),
              h('p.dzh-fmeta', ic('users'), '33 Teams', h('i', '•'), ic('target'), '10 Games', h('i', '•'), 'Trios'),
              h('a.dzh-fbtn', { href: '#/tournaments' }, 'View Tournament', ic('arrow')))))),
      h('aside.dzh-side',
        h('section.dzh-panel.dzh-events',
          panelHead('calendar', 'Upcoming Events', '#/competitive/calendar'),
          h('ul', HOME_EVENTS.map((e) => h('li', h('span.dzh-date', h('small', e.mon), h('b', e.day)), h('span.dzh-ev', h('b', e.name), h('span', e.meta)))))),
        h('section.dzh-panel.dzh-results',
          panelHead('trophy', 'Recent Results', '#/competitive/results'),
          h('ul', HOME_RESULTS.map((r) => h('li', h('b.dzh-place', r.place), h('img.dzh-mark', { src: ASSETS[r.mark], alt: '', width: '34', height: '30' }), h('span.dzh-team', r.team), h('b.dzh-pts', r.pts))))))),
    SiteFooter());
}
