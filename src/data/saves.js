// The app's one save repository (P1). On-device now (IndexedDB → localStorage → memory); the server build swaps in
// D1Repo with the same get/put/list/delete interface. Also owns the single shared game clock.
import { localRepo } from './repo.js';
import { store } from './storage.js';
import { createClock } from '../engine/clock.js';

let repoP = null;
let clockP = null;
export function appRepo() { if (!repoP) repoP = localRepo({ store }); return repoP; }
export function gameClock() {
  if (!clockP) clockP = appRepo().then(async (repo) => { const c = createClock({ repo }); await c.load(); return c; });
  return clockP;
}
// Tests only: forget cached instances.
export function resetSaves() { repoP = null; clockP = null; }
