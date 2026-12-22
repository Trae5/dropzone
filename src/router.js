// Hash router. NAV drives the sidebar; ROUTES maps patterns to page modules. Tests check every NAV href resolves.
import { HomePage } from './pages/home.js';
import { CareerPage } from './pages/career.js';
import { CareerWizardPage } from './pages/career_wizard.js';
import { CareerHubPage } from './pages/career_hub.js';
import { PrivacyPage } from './pages/privacy.js';
import { DraftPage } from './pages/draft.js';
import { SquadDraftPage } from './pages/squad_draft.js';
import { MiniGamesPage } from './pages/minigames.js';
import { CoopPage } from './pages/coop.js';
import { ManagerPage } from './pages/manager.js';
import { TournamentsPage, TournamentPage } from './pages/tournaments.js';
import { PlayersPage, PlayerPage } from './pages/players.js';
import { LeaderboardsPage } from './pages/leaderboards.js';
import { ProfilePage } from './pages/profile.js';
import { SettingsPage } from './pages/settings.js';
import { CreditsPage } from './pages/credits.js';
import { AdminPortraitsPage } from './pages/admin_portraits.js';
import { HistoryPage, HistoryDetailPage } from './pages/history.js';
import { AdminTournamentsPage } from './pages/admin_tournaments.js';
import { ProsPage, ProRankingsPage, ProProfilePage } from './pages/pros.js';
import { AdminProsPage } from './pages/admin_pros.js';
import { MapsPage, MapViewerPage } from './pages/maps.js';
import { AdminMapsPage } from './pages/admin_maps.js';
import { AdminControlPage } from './pages/admin_control.js';
import { PlayPage } from './pages/play.js';
import { CompetitivePage } from './pages/competitive.js';
import { StorePage } from './pages/store.js';
import { AccountPage } from './pages/account.js';
import { NAV_ITEMS } from './nav.js';

// Nav: Home, Career (added with the P2 Home design), then the four P1 hubs. Every older page keeps its URL.
export const NAV = NAV_ITEMS;
// The pre-P1 sidebar links. Kept so tests can prove each one still resolves and is linked from a hub.
export const LEGACY_NAV = ['#/', '#/career', '#/draft', '#/manager', '#/tournaments', '#/players', '#/leaderboards', '#/credits', '#/profile', '#/settings', '#/privacy'];

export const ROUTES = [
  { re: /^\/?$/, page: HomePage, title: 'Home', nav: '#/' },
  { re: /^\/play\/?$/, page: PlayPage, title: 'Play', nav: '#/play' },
  { re: /^\/competitive(?:\/(calendar|results|players|teams|rankings|h2h|news))?\/?$/, page: CompetitivePage, title: 'Competitive', nav: '#/competitive' },
  { re: /^\/store\/?$/, page: StorePage, title: 'Store', nav: '#/store' },
  { re: /^\/account\/?$/, page: AccountPage, title: 'Account', nav: '#/account' },
  { re: /^\/career\/?$/, page: CareerPage, title: 'Career Mode', nav: '#/career' },
  { re: /^\/career\/new\/?$/, page: CareerWizardPage, title: 'New career', nav: '#/career' },
  { re: /^\/career\/([A-Za-z0-9_-]+)(?:\/(training|calendar|club|store|career|stats|history|locker|pass|pro))?\/?$/, page: CareerHubPage, title: 'Career Hub', nav: '#/career' },
  { re: /^\/draft\/?$/, page: DraftPage, title: 'Draft Mode', nav: '#/play' },
  { re: /^\/squad-draft\/?$/, page: SquadDraftPage, title: 'Squad Draft', nav: '#/play' },
  { re: /^\/coop\/?$/, page: CoopPage, title: 'Co-op & Vs', nav: '#/play' },
  { re: /^\/minigames(?:\/([a-z]+))?\/?$/, page: MiniGamesPage, title: 'Mini Games', nav: '#/play' },
  { re: /^\/manager\/?$/, page: ManagerPage, title: 'Manager Mode', nav: '#/play' },
  { re: /^\/tournaments\/?$/, page: TournamentsPage, title: 'Tournaments', nav: '#/play' },
  { re: /^\/tournaments\/(.+)$/, page: TournamentPage, title: 'Tournament', nav: '#/play' },
  { re: /^\/pros\/?$/, page: ProsPage, title: 'Pro Player Database', nav: '#/competitive' },
  { re: /^\/pros\/rankings\/?$/, page: ProRankingsPage, title: 'Pro Rankings', nav: '#/competitive' },
  { re: /^\/pros\/([a-z0-9-]+)\/?$/, page: ProProfilePage, title: 'Pro Player', nav: '#/competitive' },
  { re: /^\/maps\/?$/, page: MapsPage, title: 'Maps', nav: '#/competitive' },
  { re: /^\/maps\/([a-z0-9-]+)\/?$/, page: MapViewerPage, title: 'Map', nav: '#/competitive' },
  { re: /^\/history\/?$/, page: HistoryPage, title: 'Tournament History', nav: '#/competitive' },
  { re: /^\/history\/([a-z0-9-]+)\/?$/, page: HistoryDetailPage, title: 'Tournament History', nav: '#/competitive' },
  { re: /^\/players\/?$/, page: PlayersPage, title: 'Players', nav: '#/competitive' },
  { re: /^\/players\/(.+)$/, page: PlayerPage, title: 'Player', nav: '#/competitive' },
  { re: /^\/leaderboards\/?$/, page: LeaderboardsPage, title: 'Leaderboards', nav: '#/competitive' },
  { re: /^\/credits\/?$/, page: CreditsPage, title: 'Credits', nav: '#/account' },
  { re: /^\/privacy\/?$/, page: PrivacyPage, title: 'Privacy', nav: '#/account' },
  { re: /^\/admin\/portraits\/?$/, page: AdminPortraitsPage, title: 'Portrait admin', nav: '#/account' },
  { re: /^\/admin\/tournaments\/?$/, page: AdminTournamentsPage, title: 'Tournament admin', nav: '#/account' },
  { re: /^\/admin\/pros\/?$/, page: AdminProsPage, title: 'Pro database admin', nav: '#/account' },
  { re: /^\/admin\/maps\/?$/, page: AdminMapsPage, title: 'Map admin', nav: '#/account' },
  { re: /^\/admin\/control\/?$/, page: AdminControlPage, title: 'Owner control panel', nav: '#/account' },
  { re: /^\/profile\/?$/, page: ProfilePage, title: 'My Profile', nav: '#/account' },
  { re: /^\/settings\/?$/, page: SettingsPage, title: 'Settings', nav: '#/account' },
];

export function resolve(hash) {
  const path = String(hash || '').replace(/^#/, '').split('?')[0] || '/';
  for (const r of ROUTES) { const m = path.match(r.re); if (m) return { ...r, params: m.slice(1) }; }
  return null;
}
