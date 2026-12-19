// App shell: sidebar (collapsible to an icon rail on desktop, drawer on mobile), top bar, router outlet.
import { h, clear, append } from './components/dom.js';
import { ICONS, LOGO } from './components/icons.js';
import { Skeleton, ErrorState, EmptyState, LinkButton, Badge } from './components/ui.js';
import { LocalAdapter, createApi } from './data/api.js';
import { CONFIG } from './data/config.js';
import { NAV, resolve } from './router.js';
import { setPortraitIndex } from './components/portrait.js';
import { normalizePortraits } from './data/schema.js';
import { applySettings } from './pages/settings.js';
import { HomePage } from './pages/home.js';

export async function start({ root = document.getElementById('app'), devFixture = null, inlineData, inlinePortraits, inlineEras } = {}) {
  const api = CONFIG.ADAPTER === 'local' ? new LocalAdapter({ devFixture, inlineData, inlinePortraits, inlineEras }) : createApi();
  const settings = await api.getSettings();
  if (devFixture && /[?&]dev=1\b/.test(location.search) && !settings.useDevFixture) { settings.useDevFixture = true; await api.saveSettings(settings); }
  applySettings(settings);
  // Licensed portraits (separate from player data). Any failure just means initials avatars everywhere.
  try { const pt = await api.getPortraits(); setPortraitIndex((pt && pt.portraits && !Array.isArray(pt.portraits) ? pt : normalizePortraits(pt)).portraits); } catch { setPortraitIndex({}); }

  const icon = (n) => h('span.icon', { svg: ICONS[n] });
  const links = new Map();
  const nav = h('nav.nav', { 'aria-label': 'Main' }, NAV.map((n) => {
    if (n.section) return h('div.nav-sec', n.section);
    const a = h('a', { href: n.href, title: n.label }, icon(n.icon), h('span.nav-l', n.label));
    a.addEventListener('click', () => shell.classList.remove('drawer-open'));
    links.set(n.href, a); return a;
  }));
  const collapseBtn = h('button.collapse-btn', { type: 'button', 'aria-label': 'Collapse sidebar', on: { click: async () => {
    const s = await api.getSettings(); s.sidebarCollapsed = !s.sidebarCollapsed; await api.saveSettings(s); syncCollapse(s);
  } } }, icon('collapse'), h('span.nav-l', 'Collapse'));
  const side = h('aside.side', h('a.brand', { href: '#/' }, h('span.icon', { svg: LOGO, style: { width: '30px', height: '30px' } }), h('span.brand-t', 'Drop', h('b', 'Zone'))), nav, h('div.side-foot', collapseBtn));
  const title = h('span.top-title', 'Home');
  const menuBtn = h('button.menu-btn', { type: 'button', 'aria-label': 'Open menu', on: { click: () => shell.classList.toggle('drawer-open') } }, icon('menu'));
  const chip = h('span.top-chip');
  const top = h('header.top', menuBtn, title, h('span.top-sp'), chip);
  const content = h('main.content', { id: 'main', tabindex: '-1' });
  const scrim = h('div.scrim', { on: { click: () => shell.classList.remove('drawer-open') } });
  const shell = h('div.shell', side, scrim, h('div.main', top, content));
  const syncCollapse = (s) => { shell.classList.toggle('collapsed', !!s.sidebarCollapsed); collapseBtn.setAttribute('aria-label', s.sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'); };
  syncCollapse(settings);
  clear(root); root.appendChild(shell);
  addEventListener('keydown', (e) => { if (e.key === 'Escape') shell.classList.remove('drawer-open'); });

  const syncChip = async () => {
    const ds = await api.dataset();
    chip.textContent = ds.status === 'ok' ? `${ds.players.length} real pros` : ds.status === 'dev' ? 'Dev fixture' : 'Real data pending';
  };
  let seq = 0;
  async function render() {
    const my = ++seq;
    const r = resolve(location.hash);
    for (const [href, a] of links) a.toggleAttribute('aria-current', false);
    if (!r) { shell.classList.remove('home-mode'); title.textContent = 'Not found'; clear(content); append(content, [h('div.page', EmptyState({ title: 'That page doesn’t exist', action: LinkButton('Go home', '#/') }))]); return; }
    const a = links.get(r.nav); if (a) a.setAttribute('aria-current', 'page');
    // Home is Ricky's full-bleed menu design with its own top bar + footer; the sidebar shell steps aside there.
    shell.classList.toggle('home-mode', r.page === HomePage); shell.classList.remove('drawer-open');
    title.textContent = r.title; document.title = `${r.title} · DropZone`;
    clear(content); content.appendChild(Skeleton({ lines: 3, cards: 4 }));
    try {
      const node = await r.page({ api, params: r.params, refresh: async () => { syncCollapse(await api.getSettings()); await syncChip(); render(); } });
      if (my !== seq) return;
      clear(content); content.appendChild(node);
      if (typeof window.scrollTo === 'function') window.scrollTo(0, 0);
    } catch (e) {
      if (my !== seq) return;
      console.error(e); clear(content);
      content.appendChild(ErrorState({ title: 'This page hit an error', body: String(e && e.message || e), onRetry: render }));
    }
  }
  addEventListener('hashchange', render);
  await syncChip();
  await render();
  return { api, render };
}
