// Account hub (P1): profile, settings, privacy, credits and the portrait admin, all at their original URLs.
import { h } from '../components/dom.js';
import { PageHead, Icon } from '../components/ui.js';
import { appRepo } from '../data/saves.js';
import { Page } from '../components/layout.js';

export const ACCOUNT_LINKS = [
  { href: '#/profile', icon: 'profile', title: 'My Profile', body: 'Your name, colours and created players.' },
  { href: '#/settings', icon: 'settings', title: 'Settings', body: 'Display, motion, data source and saves.' },
  { href: '#/privacy', icon: 'link', title: 'Privacy', body: 'What DropZone keeps and where.' },
  { href: '#/credits', icon: 'link', title: 'Credits', body: 'Data sources and portrait licences.' },
  { href: '#/admin/portraits', icon: 'link', title: 'Portrait admin', body: 'Developer view of portrait coverage.' },
  { href: '#/admin/control', icon: 'link', title: 'Owner control panel', body: 'Owner only: modes, saves, staff, backups and the audit log.' },
];

export async function AccountPage() {
  let where = 'this device';
  try { const r = await appRepo(); where = r.kind === 'memory' ? 'memory only (cleared when you close the tab)' : `this device (${r.kind})`; } catch { where = 'memory only (saving is unavailable here)'; }
  return Page({ layout: 'hub', section: 'account', active: '#/account', cls: 'hub' },
    PageHead('Account', 'You, your settings and where your saves live.'),
    h('p.muted.small', `Saves are stored on ${where}. Accounts and cloud saves come in a later phase.`),
    h('ul.hub-list', ACCOUNT_LINKS.map((l) => h('li', h('a.hub-row', { href: l.href }, Icon(l.icon), h('span.hub-main', h('span.hub-t', l.title), h('span.hub-b', l.body)))))));
}
