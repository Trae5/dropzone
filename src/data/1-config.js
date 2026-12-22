// DropZone runtime config. One place for data locations and adapter choice.
// Data files live in <repo>/data/. Resolve them from this module's own location so
// they load no matter which folder index.html is served from (fixes empty data on
// the live site, where '../data/' pointed above the project folder).
const dataUrl = (file) => new URL(`../../data/${file}`, import.meta.url).href;

export const CONFIG = {
  // Real player data (researched, sourced). Path is relative to site/index.html.
  // When the site is served from /workspace/dropzone, ../data/players_real.json resolves to dropzone/data/.
  REAL_DATA_URL: dataUrl('players_real.json'),
  ERAS_URL: dataUrl('eras.json'), // sourced era rules (regions, scoring); missing -> built-in rules
  PORTRAITS_URL: dataUrl('portraits.json'), // licensed portraits only, separate from player records
  TOURNAMENTS_URL: dataUrl('tournaments.json'),
  // ^ Tournament History archive (real, sourced events only)
  PLAYERS_URL: dataUrl('players.json'), // Pro Player Database, built by tools/import_players.py
  ITEM_SHOP_URL: dataUrl('item_shop.json'), // Build D: verified Item Shop rotations, built by tools/import_item_shop.py
  MAPS_URL: dataUrl('maps.json'), // Real Fortnite map database, built by tools/import_maps.py
  TOURNAMENT_IMAGES_URL: dataUrl('tournament_images.json'), // id -> locally stored official logo/poster
  // Which adapter the app uses: 'local' (works now) or 'remote' (phase 3, needs the Worker in /server deployed).
  ADAPTER: 'local',
  // RemoteAdapter base URL. Unused until the backend is deployed. Nothing is deployed in phase 1.
  API_BASE_URL: 'https://api.dropzone.example/v1',
  REGIONS: ['NAE', 'NAW', 'EU', 'BR', 'ASIA', 'OCE', 'ME'],
  DIVISIONS: ['Division 3 (Open)', 'Division 2 (Contender)', 'Division 1 (Champion)'],
  APP_VERSION: '0.1.0-phase1',
};
