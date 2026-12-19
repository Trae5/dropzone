// Hash router. NAV drives the sidebar; ROUTES maps patterns to page modules. Tests check every NAV href resolves.
import { HomePage } from './pages/home.js';
import { CareerPage } from './pages/career.js';
import { CareerWizardPage } from './pages/career_wizard.js';
import { CareerHubPage } from './pages/career_hub.js';
import { PrivacyPage } from './pages/privacy.js';
import { DraftPage } from './pages/draft.js';
import { ManagerPage } from './pages/manager.js';
import { TournamentsPage, TournamentPage } from './pages/tournaments.js';
import { PlayersPage, PlayerPage } from './pages/players.js';
import { LeaderboardsPage } from './pages/leaderboards.js';
import { ProfilePage } from './pages/profile.js';
import { SettingsPage } from './pages/settings.js';
import { CreditsPage } from './pages/credits.js';
import { AdminPortraitsPage } from './pages/admin_portraits.js';
import { PlayPage } from './pages/play.js';
import { CompetitivePage } from './pages/competitive.js';
import { StorePage } from './pages/store.js';
import { AccountPage } from './pages/account.js';

// P1 nav: five hubs. Every older page keeps its URL; each hub links to the pages it groups (test/p1.mjs checks).
export const NAV = [
  { href: '#/', label: 'Home', icon: 'home' },
  { href: '#/play', label: 'Play', icon: 'play' },
  { href: '#/competitive', label: 'Competitive', icon: 'competitive' },
  { href: '#/store', label: 'Store', icon: 'store' },
  { href: '#/account', label: 'Account', icon: 'account' },
];
// The pre-P1 sidebar links. Kept so tests can prove each one still resolves and is linked from a hub.
export const LEGACY_NAV = ['#/', '#/career', '#/draft', '#/manager', '#/tournaments', '#/players', '#/leaderboards', '#/credits', '#/profile', '#/settings', '#/privacy'];

export const ROUTES = [
  { re: /^\/?$/, page: HomePage, title: 'Home', nav: '#/' },
  { re: /^\/play\/?$/, page: PlayPage, title: 'Play', nav: '#/play' },
  { re: /^\/competitive(?:\/(calendar|results|players|teams|rankings|h2h|news))?\/?$/, page: CompetitivePage, title: 'Competitive', nav: '#/competitive' },
  { re: /^\/store\/?$/, page: StorePage, title: 'Store', nav: '#/store' },
  { re: /^\/account\/?$/, page: AccountPage, title: 'Account', nav: '#/account' },
  { re: /^\/career\/?$/, page: CareerPage, title: 'Career Mode', nav: '#/play' },
  { re: /^\/career\/new\/?$/, page: CareerWizardPage, title: 'New career', nav: '#/play' },
  { re: /^\/career\/([A-Za-z0-9_-]+)(?:\/(training|calendar|stats|history))?\/?$/, page: CareerHubPage, title: 'Career Hub', nav: '#/play' },
  { re: /^\/draft\/?$/, page: DraftPage, title: 'Draft Mode', nav: '#/play' },
  { re: /^\/manager\/?$/, page: ManagerPage, title: 'Manager Mode', nav: '#/play' },
  { re: /^\/tournaments\/?$/, page: TournamentsPage, title: 'Tournaments', nav: '#/play' },
  { re: /^\/tournaments\/(.+)$/, page: TournamentPage, title: 'Tournament', nav: '#/play' },
  { re: /^\/players\/?$/, page: PlayersPage, title: 'Players', nav: '#/competitive' },
  { re: /^\/players\/(.+)$/, page: PlayerPage, title: 'Player', nav: '#/competitive' },
  { re: /^\/leaderboards\/?$/, page: LeaderboardsPage, title: 'Leaderboards', nav: '#/competitive' },
  { re: /^\/credits\/?$/, page: CreditsPage, title: 'Credits', nav: '#/account' },
  { re: /^\/privacy\/?$/, page: PrivacyPage, title: 'Privacy', nav: '#/account' },
  { re: /^\/admin\/portraits\/?$/, page: AdminPortraitsPage, title: 'Portrait admin', nav: '#/account' },
  { re: /^\/profile\/?$/, page: ProfilePage, title: 'My Profile', nav: '#/account' },
  { re: /^\/settings\/?$/, page: SettingsPage, title: 'Settings', nav: '#/account' },
];

export function resolve(hash) {
  const path = String(hash || '').replace(/^#/, '').split('?')[0] || '/';
  for (const r of ROUTES) { const m = path.match(r.re); if (m) return { ...r, params: m.slice(1) }; }
  return null;
}
