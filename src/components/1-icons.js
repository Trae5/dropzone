// Original line icons (24x24, stroke). Static strings only.
const S = (d) => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const ICONS = {
  home: S('<path d="M4 11.5 12 5l8 6.5"/><path d="M6.5 10v9h11v-9"/><path d="M10 19v-5h4v5"/>'),
  career: S('<path d="M4 18 9.5 12.5l3.5 3.5L20 9"/><path d="M15 9h5v5"/>'),
  draft: S('<rect x="3.5" y="6" width="9" height="13" rx="2"/><path d="M15.5 6.5 19 7.6a1.5 1.5 0 0 1 1 1.9l-3 9.5"/><path d="M6.5 10h3M6.5 13h3"/>'),
  manager: S('<rect x="3.5" y="7.5" width="17" height="12" rx="2"/><path d="M9 7.5V6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v1.5"/><path d="M3.5 12.5h17"/>'),
  tournaments: S('<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5v1.5A3 3 0 0 0 8 10.5M16 6h3v1.5a3 3 0 0 1-3 3"/><path d="M12 13v3.5M8.5 20h7M10 16.5h4"/>'),
  players: S('<circle cx="9" cy="8.5" r="3.2"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0"/><path d="M15.5 5.6a3.2 3.2 0 0 1 0 5.8M17.5 14.2A5.5 5.5 0 0 1 20.5 19"/>'),
  leaderboards: S('<path d="M5 20v-6M12 20V5M19 20v-10"/><path d="M3 20h18"/>'),
  profile: S('<circle cx="12" cy="9" r="3.6"/><path d="M5 20a7 7 0 0 1 14 0"/>'),
  settings: S('<circle cx="12" cy="12" r="3"/><path d="M12 3.5v2.2M12 18.3v2.2M3.5 12h2.2M18.3 12h2.2M6 6l1.6 1.6M16.4 16.4 18 18M6 18l1.6-1.6M16.4 7.6 18 6"/>'),
  menu: S('<path d="M4 7h16M4 12h16M4 17h16"/>'),
  collapse: S('<path d="M15 6l-6 6 6 6"/>'),
  close: S('<path d="M6 6l12 12M18 6 6 18"/>'),
  search: S('<circle cx="11" cy="11" r="6"/><path d="m20 20-4.5-4.5"/>'),
  link: S('<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'),
  play: S('<circle cx="12" cy="12" r="9"/><path d="M10 8.5v7l5.5-3.5z"/>'),
  competitive: S('<path d="M8 4h8v4a4 4 0 0 1-8 0z"/><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 12v4M8.5 20h7M10 16h4v4h-4z"/>'),
  store: S('<path d="M4 9h16l-1 11H5z"/><path d="M8.5 9V7a3.5 3.5 0 0 1 7 0v2"/>'),
  account: S('<circle cx="12" cy="8.5" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>'),
  star: S('<path d="m12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9l-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z"/>'),
  bolt: S('<path d="M13 3 5 13.5h6L10 21l8-10.5h-6z"/>'),
};
// DropZone mark: an original drop-pin chevron.
export const LOGO = `<svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true"><defs><linearGradient id="dzg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#45B5FF"/><stop offset="1" stop-color="#168BFF"/></linearGradient></defs><path d="M16 2 28 9v9.5c0 5-5.2 9.4-12 11.5C9.2 27.9 4 23.5 4 18.5V9z" fill="url(#dzg)"/><path d="M10.5 11.5 16 17l5.5-5.5M10.5 16.5 16 22l5.5-5.5" fill="none" stroke="#080F1D" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
