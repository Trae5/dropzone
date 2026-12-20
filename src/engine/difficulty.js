// Build B: per-career difficulty knobs. All default to "no change" so old saves play exactly as before.
import { GROWTH_DIFFICULTIES, TOURNAMENT_DIFFICULTIES, PING_AGE_BONUS } from './config.js';

// Multiplier on training gains (applied on top of developmentSpeed).
export function growthMul(player) {
  const g = GROWTH_DIFFICULTIES[(player && player.growthDifficulty) || 'normal'];
  return 1 + ((g && g.offset) || 0);
}
// OVR points added to the lobby strength of every event.
export function lobbyOffset(player) {
  const t = TOURNAMENT_DIFFICULTIES[(player && player.tournamentDifficulty) || 'normal'];
  return (t && t.offset) || 0;
}
// Optional ping/age nudge to the player's match rating. 0 unless the player turned it on.
export function pingAgeBonus(player) {
  if (!player || player.pingAgeBonus !== true) return 0;
  const R = PING_AGE_BONUS; let b = 0;
  const ping = Number(player.ping);
  if (Number.isFinite(ping)) { if (ping <= R.lowPing) b += R.pingStep; else if (ping >= R.highPing) b -= R.pingStep; }
  const age = player.profile && Number(player.profile.age);
  if (Number.isFinite(age) && age >= R.youngAge[0] && age <= R.youngAge[1]) b += R.ageStep;
  return b;
}
