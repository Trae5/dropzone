// Main nav list (shared by the router, the sidebar shell and the Home top bar).
// Build U: top nav is Career / Play / Competitive / Store. Home is the logo (#/), Account is the avatar (#/account).
// Routes may still light up '#/' or '#/account' (see TOP_EXTRA_HREFS).
export const TOP_EXTRA_HREFS = ['#/', '#/account'];
export const NAV_ITEMS = [
  { href: '#/career', label: 'Career', icon: 'star', dz: 'star' },
  { href: '#/play', label: 'Play', icon: 'play', dz: 'play' },
  { href: '#/competitive', label: 'Competitive', icon: 'competitive', dz: 'trophy' },
  { href: '#/store', label: 'Store', icon: 'store', dz: 'bag' },
];
