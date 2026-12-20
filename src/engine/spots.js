// "Your Spot": the landing spot the player claims on the current map. Named locations are real map
// locations of the era; contests are against an unnamed lobby team (no invented players).
import { makeRng, hashSeed } from '../sim/rng.js';

// Grid positions are on a 0-100 board (a simple schematic, not a real map image).
export const SPOT_MAPS = {
  ch1: { name: 'Chapter 1 island', spots: [['tilted', 'Tilted Towers', 42, 52], ['pleasant', 'Pleasant Park', 30, 30], ['retail', 'Retail Row', 70, 55], ['salty', 'Salty Springs', 55, 62], ['lazy', 'Lazy Links', 52, 22], ['dusty', 'Dusty Divot', 58, 48], ['loot', 'Loot Lake', 40, 38], ['paradise', 'Paradise Palms', 74, 76]] },
  ch2: { name: 'Chapter 2 island', spots: [['sweaty', 'Sweaty Sands', 22, 30], ['holly', 'Holly Hedges', 30, 60], ['salty', 'Salty Springs', 50, 52], ['pleasant', 'Pleasant Park', 34, 34], ['retail', 'Retail Row', 70, 48], ['misty', 'Misty Meadows', 66, 76], ['lazy', 'Lazy Lake', 58, 64], ['steamy', 'Steamy Stacks', 80, 24], ['docks', 'Dirty Docks', 84, 44], ['frenzy', 'Frenzy Farm', 42, 68]] },
  ch3: { name: 'Chapter 3 island', spots: [['bugle', 'The Daily Bugle', 30, 30], ['coney', 'Coney Crossing', 48, 22], ['logjam', 'Logjam Lumberyard', 22, 56], ['sleepy', 'Sleepy Sound', 52, 48], ['shifty', 'Shifty Shafts', 66, 60], ['condo', 'Condo Canyon', 64, 30], ['chonker', "Chonker's Speedway", 80, 46], ['rocky', 'Rocky Reels', 40, 72]] },
  ch4: { name: 'Chapter 4 island', spots: [['bastion', 'Brutal Bastion', 22, 24], ['frenzy', 'Frenzy Fields', 40, 42], ['anvil', 'Anvil Square', 30, 58], ['slappy', 'Slappy Shores', 70, 30], ['slabs', 'Shattered Slabs', 56, 66], ['breakwater', 'Breakwater Bay', 76, 70]] },
  ch5: { name: 'Chapter 5 island', spots: [['lavish', 'Lavish Lair', 30, 40], ['glacier', 'Grand Glacier', 24, 20], ['reels', 'Ruined Reels', 62, 30], ['classy', 'Classy Courts', 48, 56], ['brawler', "Brawler's Battleground", 70, 60], ['fencing', 'Fencing Fields', 40, 74], ['piazza', 'Pleasant Piazza', 56, 44], ['hazy', 'Hazy Hillside', 78, 80]] },
};
const ERA_MAP = { 2018: 'ch1', 2019: 'ch1', 2020: 'ch2', 2021: 'ch2', 2022: 'ch3', 2023: 'ch4', 2024: 'ch5', 2025: 'ch5', 2026: 'ch5' };
export function mapFor(year) { const id = ERA_MAP[Number(year)] || 'ch5'; const m = SPOT_MAPS[id]; return { id, name: m.name, spots: m.spots.map(([sid, name, x, y]) => ({ id: sid, name, x, y })) }; }
export const CONTEST_COOLDOWN = 3; // days between contests

const clone = (s) => JSON.parse(JSON.stringify(s));
export function ensureSpots(s) {
  if (!s.spots || typeof s.spots !== 'object') s.spots = {};
  const m = mapFor(s.year);
  if (s.spots.mapId !== m.id) { s.spots.mapId = m.id; s.spots.owned = null; }
  if (!Array.isArray(s.spots.log)) s.spots.log = [];
  if (s.spots.lastContestDay === undefined) s.spots.lastContestDay = null;
  return s;
}
// How crowded a spot is today: 0 (empty) to 3 (hot drop). Deterministic per day.
export function heatOf(s, spotId) { return Math.floor(makeRng(hashSeed(`${s.seed}:spot:${spotId}:${Math.floor(s.day / 7)}`)).next() * 4); }

// Claim or contest a spot. Win chance depends on player OVR versus the lobby and how hot the spot is.
export function contestSpot(state, spotId, playerOvr, lobbyOvr) {
  const s = ensureSpots(clone(state)); const m = mapFor(s.year);
  const spot = m.spots.find((x) => x.id === spotId);
  if (!spot) return { error: 'Unknown spot' };
  if (s.spots.owned === spotId) return { error: 'This is already your spot' };
  if (s.spots.lastContestDay != null && s.day - s.spots.lastContestDay < CONTEST_COOLDOWN) return { error: `You can contest again on day ${s.spots.lastContestDay + CONTEST_COOLDOWN}` };
  const heat = heatOf(s, spotId);
  const edge = (Number(playerOvr) || 60) - (Number(lobbyOvr) || 60);
  const chance = heat === 0 ? 1 : Math.max(0.1, Math.min(0.9, 0.55 + edge * 0.03 - heat * 0.1));
  const roll = makeRng(hashSeed(`${s.seed}:contest:${spotId}:${s.day}`)).next();
  const won = roll < chance;
  s.spots.lastContestDay = s.day;
  if (won) s.spots.owned = spotId;
  s.spots.log.unshift({ day: s.day, spotId, name: spot.name, heat, won, chance: Math.round(chance * 100) });
  s.spots.log = s.spots.log.slice(0, 20);
  return { state: s, won, chance };
}
export function releaseSpot(state) {
  const s = ensureSpots(clone(state));
  if (!s.spots.owned) return { error: 'You have no spot' };
  s.spots.owned = null; return { state: s };
}
