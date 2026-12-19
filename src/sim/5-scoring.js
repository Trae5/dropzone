import { SCORING } from './config.js';

export function placementPoints(place, preset = 'pro') {
  const t = SCORING[preset] || SCORING.pro;
  for (const [a, b, p] of t.placement) if (place >= a && place <= b) return p;
  return 0;
}
export function matchPoints(place, elims, preset = 'pro') {
  const t = SCORING[preset] || SCORING.pro;
  return placementPoints(place, preset) + elims * t.elimPoints;
}
// Expand the table into rows for display: [{range:'11-15', points}]
export function scoringRows(preset = 'pro') {
  const t = SCORING[preset] || SCORING.pro;
  return t.placement.map(([a, b, p]) => ({ range: a === b ? `#${a}` : `#${a}-${b}`, points: p }));
}
