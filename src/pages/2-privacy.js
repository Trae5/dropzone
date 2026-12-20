// Privacy: plain statement of what DropZone stores. Kept short; many players are students.
import { h } from '../components/dom.js';
import { Card, PageHead } from '../components/ui.js';
import { Page } from '../components/layout.js';

export async function PrivacyPage() {
  const li = (t) => h('li', t);
  return Page({ layout: 'detail', section: 'account', active: '#/privacy', cls: 'page-privacy' },
    PageHead('Privacy', 'What DropZone stores, and what it does not.'),
    Card({ title: 'If you play without an account' },
      h('p', 'Everything stays in this browser (IndexedDB or local storage): your careers, a career draft, your settings. Nothing is sent to a server. Clearing site data or using "Reset all data" in Settings removes it.')),
    Card({ title: 'If you create an account' },
      h('ul.plain', [
        li('Your email address, used only to sign in.'),
        li('Your password, stored only as a salted PBKDF2 hash. We never store or see the password itself.'),
        li('A sign-in session cookie (dz_session). The server keeps only a SHA-256 fingerprint of it.'),
        li('Your career saves: the player you create (nickname, optional display name, optional picture, country, age if you give it) and its simulated progress.'),
        li('Short-lived rate-limit counters on sign-in attempts, to stop password guessing.'),
      ])),
    Card({ title: 'What we do not collect' },
      h('ul.plain', [
        li('No ads, no analytics or tracking scripts, no third-party cookies.'),
        li('No real name, address or phone number. Birthday and age are optional; leave them blank if you like.'),
        li('We do not sell or share your data.'),
      ])),
    Card({ title: 'Deleting your data' },
      h('p', 'You can delete any career from its hub. Deleting your account removes your email, password hash, sessions and every career save at once.')),
    h('p.how', 'Pro player stats and photos shown in DropZone come from public sources and are credited on the Credits page.'));
}
