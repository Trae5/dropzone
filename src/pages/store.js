// Store hub (P1): honest placeholder. Nothing is for sale and no prices or items are shown until a later phase.
import { h } from '../components/dom.js';
import { PageHead, Badge, LinkButton } from '../components/ui.js';
import { Page } from '../components/layout.js';

export async function StorePage() {
  return Page({ layout: 'placeholder', cls: 'hub' },
    PageHead('Store', 'Cosmetics and unlocks for your own created player and org.'),
    h('div.ph-note', Badge('placeholder', 'Not open yet'), h('span', ' The store opens in a later phase. Nothing is for sale, nothing is charged, and no items or prices are shown until then.')),
    h('p.muted.small', 'Real pros are never sold or locked behind purchases.'),
    LinkButton('Back to Play', '#/play'));
}
