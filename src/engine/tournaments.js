// Tournaments for Career Mode: era-aware labels for the season calendar, the real Tournament History
// events of the career year (informational only: no invented results), and "Your Tournament", a
// small event the player hosts on their own calendar. Hosted events pay no prize money and no CR.
import { EVENT_TYPES } from './career.js';
import { SEASON } from './config.js';
import { validateImage } from './creation.js';

export const MY_TOURNEY = { maxActive: 3, minLead: 2, teams: [20, 30, 40, 50], games: [3, 4, 5, 6], nameMax: 40 };
export const BADGE_COLORS = ['#168BFF', '#45B5FF', '#7C5CFF', '#22C55E', '#F59E0B', '#EF4444'];

// History events dated within the career year, shown on the calendar as information only.
export function historyEventsFor(list, year) {
  if (!Array.isArray(list)) return [];
  return list.filter((t) => Number(t.year) === Number(year) || String(t.startDate || '').startsWith(String(year)))
    .map((t) => ({ id: t.id, name: t.name, startDate: t.startDate || null, endDate: t.endDate || null, mode: t.mode || null, status: t.status || null, verified: t.verified || null }))
    .sort((a, b) => String(a.startDate || '').localeCompare(String(b.startDate || '')));
}
export function initialsOf(name) {
  const w = String(name || '').trim().split(/\s+/).filter(Boolean);
  return (w.length > 1 ? w[0][0] + w[1][0] : (w[0] || '?').slice(0, 2)).toUpperCase();
}
export function myTournaments(s) { return (s.calendar || []).filter((e) => e.type === 'custom'); }

export function validateMyTournament(s, body = {}) {
  const name = String(body.name || '').trim();
  if (name.length < 3 || name.length > MY_TOURNEY.nameMax) return `Give it a name of 3 to ${MY_TOURNEY.nameMax} characters.`;
  const day = Number(body.day);
  const seasonEnd = (s.season) * SEASON.days - 1;
  if (!Number.isInteger(day) || day < s.day + MY_TOURNEY.minLead || day > seasonEnd) return `Pick a day between ${s.day + MY_TOURNEY.minLead} and ${seasonEnd} (this season).`;
  if (!MY_TOURNEY.teams.includes(Number(body.teams))) return 'Pick a lobby size.';
  if (!MY_TOURNEY.games.includes(Number(body.games))) return 'Pick a number of games.';
  if (myTournaments(s).filter((e) => e.status === 'upcoming' || e.status === 'open').length >= MY_TOURNEY.maxActive) return `You can host up to ${MY_TOURNEY.maxActive} upcoming tournaments.`;
  if ((s.calendar || []).some((e) => e.day === day && e.type === 'custom')) return 'You already host a tournament that day.';
  if (body.image) { const bad = validateImage(body.image); if (bad) return bad; }
  if (body.color && !BADGE_COLORS.includes(body.color)) return 'Pick one of the badge colours.';
  return null;
}
export function createMyTournament(state, body = {}) {
  const s = JSON.parse(JSON.stringify(state));
  const problem = validateMyTournament(s, body);
  if (problem) return { error: problem };
  const day = Number(body.day); const n = myTournaments(s).length + 1;
  const ev = { id: `s${s.season}-custom-d${day}-${n}`, type: 'custom', custom: true, name: String(body.name).trim(), season: s.season, day,
    regOpen: s.day, regClose: day - 1, teams: Number(body.teams), games: Number(body.games), status: 'upcoming', registered: true,
    badge: { initials: initialsOf(body.name), color: body.color || BADGE_COLORS[0] }, image: body.image ? { dataUrl: body.image.dataUrl, type: body.image.type, size: body.image.size } : null };
  s.calendar = [...(s.calendar || []), ev].sort((a, b) => a.day - b.day || a.id.localeCompare(b.id));
  return { state: s, event: ev };
}
export function cancelMyTournament(state, eventId) {
  const s = JSON.parse(JSON.stringify(state));
  const ev = (s.calendar || []).find((e) => e.id === eventId && e.type === 'custom');
  if (!ev) return { error: 'Not one of your tournaments' };
  if (ev.day <= s.day) return { error: 'It has already started' };
  s.calendar = s.calendar.filter((e) => e.id !== eventId);
  return { state: s };
}
export function isHosted(ev) { return !!ev && ev.type === 'custom' && !!EVENT_TYPES.custom; }
