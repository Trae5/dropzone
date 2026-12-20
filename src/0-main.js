// App shell: Home's top bar + footer around the router outlet, on every page.
import { h, clear, append } from './components/dom.js';
import { Skeleton, ErrorState, EmptyState, LinkButton } from './components/ui.js';
import { LocalAdapter, createApi } from './data/api.js';
import { CONFIG } from './data/config.js';
import { resolve } from './router.js';
import { setPortraitIndex } from './components/portrait.js';
import { setTournamentImageIndex } from './components/tournament_logo.js';
import { normalizePortraits } from './data/schema.js';
import { applySettings } from './pages/settings.js';
import { HomePage, HomeTopBar, SiteFooter } from './pages/home.js';
import { Page } from './components/layout.js';

export async function start({ root = document.getElementById('app'), devFixture = null, inlineData, inlinePortraits, inlineEras, inlineTournaments, inlineTournamentImages, inlinePlayers, inlineMaps, inlineItemShop } = {}) {
  const api = CONFIG.ADAPTER === 'local' ? new LocalAdapter({ devFixture, inlineData, inlinePortraits, inlineEras, inlineTournaments, inlineTournamentImages, inlinePlayers, inlineMaps, inlineItemShop }) : createApi();
  const settings = await api.getSettings();
  if (devFixture && /[?&]dev=1\b/.test(location.search) && !settings.useDevFixture) { settings.useDevFixture = true; await api.saveSettings(settings); }
  applySettings(settings);
  // Licensed portraits (separate from player data). Any failure just means initials avatars everywhere.
  try { const pt = await api.getPortraits(); setPortraitIndex((pt && pt.portraits && !Array.isArray(pt.portraits) ? pt : normalizePortraits(pt)).portraits); } catch { setPortraitIndex({}); }
  try { const th = await api.getHistory(); setTournamentImageIndex(th.images || {}); } catch { setTournamentImageIndex({}); }

  // One shell for every page: Home's top bar (logo, six tabs, coins, avatar) + Home's footer, on the Home background.
  // Home itself draws its own copy of both (full-bleed design), so the shell's chrome steps aside there (.home-mode).
  const topSlot = h('div.site-top');
  const chip = h('span.top-chip');
  const content = h('main.content', { id: 'main', tabindex: '-1' });
  const shell = h('div.shell.site', topSlot, content, SiteFooter(chip));
  let topFor = null;
  const syncTop = (active) => { if (topFor === active) return; topFor = active; clear(topSlot); topSlot.appendChild(HomeTopBar(active)); };
  clear(root); root.appendChild(shell);

  const syncChip = async () => {
    const ds = await api.dataset();
    chip.textContent = ds.status === 'ok' ? `${ds.players.length} real pros` : ds.status === 'dev' ? 'Dev fixture' : 'Real data pending';
  };
  let seq = 0; let lastHash = null;
  // Build F: after a real navigation (not the first paint, not a refresh) move focus to the new page's h1 so
  // keyboard / screen-reader users land on the new content; content is aria-busy while a page loads.
  const focusHeading = (node) => {
    const h1 = node && typeof node.querySelector === 'function' ? node.querySelector('h1') : null;
    if (!h1) return;
    h1.setAttribute('tabindex', '-1');
    try { h1.focus({ preventScroll: true }); } catch { /* old browsers */ }
  };
  async function render() {
    const my = ++seq;
    const navigated = lastHash !== null && lastHash !== location.hash; lastHash = location.hash;
    const r = resolve(location.hash);
    if (!r) { shell.classList.remove('home-mode'); syncTop(null); document.title = 'Not found · DropZone'; clear(content); append(content, [Page({ layout: 'placeholder', cls: 'page-404' }, EmptyState({ title: 'That page doesn’t exist', action: LinkButton('Go home', '#/') }))]); return; }
    shell.classList.toggle('home-mode', r.page === HomePage); if (r.page !== HomePage) syncTop(r.nav);
    document.title = `${r.title} · DropZone`;
    clear(content); content.setAttribute('aria-busy', 'true'); content.appendChild(Skeleton({ lines: 3, cards: 4 }));
    try {
      const node = await r.page({ api, params: r.params, refresh: async () => { await syncChip(); render(); } });
      if (my !== seq) return;
      clear(content); content.appendChild(node); content.setAttribute('aria-busy', 'false');
      if (typeof window.scrollTo === 'function') window.scrollTo(0, 0);
      if (navigated) focusHeading(node);
    } catch (e) {
      if (my !== seq) return;
      console.error(e); clear(content); content.setAttribute('aria-busy', 'false');
      content.appendChild(ErrorState({ title: 'This page hit an error', body: String(e && e.message || e), onRetry: render }));
    }
  }
  addEventListener('hashchange', render);
  await syncChip();
  await render();
  return { api, render };
}
