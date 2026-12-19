// Shared simulator entry point (P1). One door in front of both simulators:
//  - sim/engine.js  (seeded FNCS-style tournament sim used by Draft and Tournaments)
//  - engine/match.js (career match engine with decisions)
// It only delegates; numbers are identical to calling the engines directly, so calibration cannot move.
// Only pages and tests import this file (never sim/* or engine/*), so there is no import cycle.
import { simulateTournament, teamStrength, winRate as winRateRaw, genericField } from './engine.js';
import { runMatch, runEvent } from '../engine/match.js';
import { SIM_CONFIG as CFG, RATING_CONFIG as RCFG, SCORING as SC } from './config.js';

export const simulate = {
  tournament: (input, cfg = CFG) => simulateTournament(input, cfg),
  event: (input) => runEvent(input),
  match: (input, cfg = CFG) => runMatch(input, cfg),
  field: (count, seed, size = 3, cfg = CFG) => genericField(count, seed, size, cfg),
};
export const strength = (members, cfg = CFG) => teamStrength(members, cfg);
export const winRate = (opts, cfg = CFG) => winRateRaw(opts, cfg);
export const SIM_CONFIG = CFG;
export const RATING_CONFIG = RCFG;
export const SCORING = SC;
export const ENGINES = ['sim/engine.js', 'engine/match.js'];
