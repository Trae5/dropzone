// Solid icons for the Home/menu design (24x24, fill). Static strings only.
const F = (d) => `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${d}</svg>`;
const L = (d, w = 2.4) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const DZI = {
  home: F('<path d="M12 3 2 11.6h3V21h5.2v-6h3.6v6H19v-9.4h3z"/>'),
  star: F('<path d="m12 2.5 2.9 6.2 6.8.8-5 4.7 1.3 6.7L12 17.6l-6 3.3 1.3-6.7-5-4.7 6.8-.8z"/>'),
  play: F('<path d="M5.5 3.2v17.6L20.5 12z"/>'),
  trophy: F('<path d="M7 2.5h10v1.6h4v2.6a5 5 0 0 1-4.3 5A5.2 5.2 0 0 1 13.2 15v2.6H16v2.1H8v-2.1h2.8V15a5.2 5.2 0 0 1-3.5-3.3A5 5 0 0 1 3 6.7V4.1h4zm0 3.5H5v.7a3 3 0 0 0 2 2.8zm10 0v3.5a3 3 0 0 0 2-2.8V6z"/><rect x="6.5" y="20.3" width="11" height="1.9" rx=".5"/>'),
  bag: F('<path d="M8 7V6a4 4 0 0 1 8 0v1h3.2l1 15H3.8l1-15zm2 0h4V6a2 2 0 0 0-4 0zm-1.2 3.2v1.6a3.2 3.2 0 0 0 6.4 0v-1.6h-1.5v1.6a1.7 1.7 0 0 1-3.4 0v-1.6z"/>'),
  user: F('<circle cx="12" cy="7.5" r="4.6"/><path d="M3.2 21.5c.5-4.8 4.2-7.6 8.8-7.6s8.3 2.8 8.8 7.6z"/>'),
  chev: L('<path d="m9 5.5 6.5 6.5L9 18.5"/>', 2.6),
  arrow: L('<path d="M4.5 12h14M13 6l6 6-6 6"/>', 2.4),
  briefcase: F('<path d="M8.5 5.2V4a1.8 1.8 0 0 1 1.8-1.8h3.4A1.8 1.8 0 0 1 15.5 4v1.2H20a2 2 0 0 1 2 2v4.3H2V7.2a2 2 0 0 1 2-2zm2-.9v.9h3v-.9zM2 13h8.2v1.6h3.6V13H22v6.6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z"/>'),
  calendar: F('<path d="M7 1.8h2.2v2H14.8v-2H17v2h2.6A2.4 2.4 0 0 1 22 6.2v13.4a2.4 2.4 0 0 1-2.4 2.4H4.4A2.4 2.4 0 0 1 2 19.6V6.2a2.4 2.4 0 0 1 2.4-2.4H7zM4.2 9.4v4h4.6v-4zm6.5 0v4h4.6v-4zm6.5 0v4H20v-4zM4.2 15.2v4.6h4.6v-4.6zm6.5 0v4.6h4.6v-4.6zm6.5 0v4.6H20v-4.6z"/>'),
  users: F('<circle cx="9" cy="7.5" r="3.6"/><path d="M2 20c.3-4 3.2-6.4 7-6.4s6.7 2.4 7 6.4z"/><circle cx="17" cy="8.5" r="2.8"/><path d="M17.2 13.4c2.8.2 4.6 2.3 4.8 5.6h-4.3a8.6 8.6 0 0 0-2.3-5.1 6 6 0 0 1 1.8-.5z"/>'),
  target: L('<circle cx="12" cy="12" r="6.5"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/>', 2.2),
};
