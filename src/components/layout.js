// Build U: shared page layout. Every page (except Home's full-bleed design and the Career Hub,
// which has its own hub nav) is built as Page({ layout, section, active }, ...kids):
//   <div class="page pg pg-<layout>"> [section nav] [head] [body]
// The CSS for these lives in the "Build U" block at the end of app.css (mobile-first Grid/Flex,
// minmax(0, 1fr) tracks, min-width: 0 children, no absolute positioning).
import { h } from './dom.js';

// Section nav per top-level area. Every href is an existing route.
export const SECTION_NAV = {
  career: { label: 'Career', items: [['#/career', 'My careers'], ['#/career/new', 'New career']] },
  play: { label: 'Play', items: [['#/play', 'All modes'], ['#/coop', 'Co-op'], ['#/draft', 'Draft'], ['#/squad-draft', 'Squad Draft'], ['#/minigames', 'Mini Games'], ['#/manager', 'Manager'], ['#/tournaments', 'Tournaments']] },
  competitive: { label: 'Competitive', items: [['#/competitive', 'Overview'], ['#/history', 'Tournament History'], ['#/pros', 'Pro Database'], ['#/pros/rankings', 'Pro Rankings'], ['#/maps', 'Maps'], ['#/players', 'Players'], ['#/leaderboards', 'Leaderboards']] },
  account: { label: 'Account', items: [['#/account', 'Account'], ['#/profile', 'Profile'], ['#/settings', 'Settings'], ['#/privacy', 'Privacy'], ['#/credits', 'Credits'], ['#/admin/portraits', 'Portrait admin'], ['#/admin/tournaments', 'Tournament admin'], ['#/admin/pros', 'Pro database admin'], ['#/admin/maps', 'Map admin'], ['#/admin/control', 'Owner control panel']] },
};

// Layout names a page may use (ui_u.mjs checks each has CSS).
export const LAYOUTS = ['hub', 'list', 'detail', 'split', 'form', 'wizard', 'placeholder', 'archive', 'admin', 'tool'];

export function SectionNav(section, active) {
  const s = SECTION_NAV[section];
  if (!s) return null;
  return h('nav.subnav.pg-nav', { 'aria-label': `${s.label} sections` },
    s.items.map(([href, label]) => h('a.subnav-link', { href, 'aria-current': href === active ? 'page' : null }, label)));
}

export function Page({ layout = 'list', section = null, active = null, cls = '', tag = 'div' } = {}, ...kids) {
  return h(`${tag}.page.pg`, { class: `pg-${layout} ${cls}`.trim(), 'data-layout': layout }, section ? SectionNav(section, active) : null, ...kids,
    h('p.dz-disclaimer', 'DropZone is an unofficial fan project. It is not affiliated with, sponsored or endorsed by Epic Games. Fortnite is a trademark of Epic Games, Inc.'));
}

// Main column + side column (side drops below on phones).
export function Split(main, side) {
  return h('div.pg-split', h('div.pg-main', main), side ? h('aside.pg-aside', side) : null);
}

// Even card columns: 1 on phones, 2 from 640px, 3 from 980px.
export function Cols(...kids) {
  return h('div.pg-cols', ...kids);
}
