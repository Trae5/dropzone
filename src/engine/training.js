// Player development: ten training sessions with duration, energy cost, quality, a performance
// rating, attribute gains and diminishing returns. Pure: everything random comes from the rng passed in.
import { ATTR_KEYS, TRAINING, TRAINING_RULES, DAY } from './config.js';
import { growthMul } from './difficulty.js';
import { ovrOf } from './creation.js';

export const SESSION_IDS = Object.keys(TRAINING).filter((k) => !TRAINING[k].hidden);

// How many times `sessionId` was done in the last repeatWindow days (history = [{day, sessionId}]).
export function repeatCount(history, sessionId, day) {
  return (history || []).filter((h) => h.sessionId === sessionId && day - h.day < TRAINING_RULES.repeatWindow && h.day <= day).length;
}

// Cap: an attribute can't pass min(99, potential + attrCapOverPotential); near the cap gains shrink.
export function attrCap(potential) { return Math.min(99, potential + TRAINING_RULES.attrCapOverPotential); }

// Preview of a session (no rng): expected gain per attribute, energy cost, quality multiplier.
// mods (Career v2, optional): { attrMul: {key: multiplier} (weekly focus), bonus (training partner), morale }.
export function sessionOutlook(player, sessionId, history, day, staffBonus = 0, mods = null) {
  const s = TRAINING[sessionId]; if (!s) throw new Error('Unknown training session: ' + sessionId);
  const reps = repeatCount(history, sessionId, day);
  const diminish = 1 / (1 + TRAINING_RULES.repeatPenalty * reps);
  const tired = player.energy < TRAINING_RULES.lowEnergy ? 0.6 : 1;
  const fatigueMul = 1 - Math.min(0.5, (player.fatigue || 0) / 200);
  const quality = s.quality * (1 + staffBonus + ((mods && mods.bonus) || 0));
  const moraleMul = mods && mods.morale != null ? 0.9 + Math.max(0, Math.min(100, mods.morale)) / 500 : 1;
  const gains = {};
  for (const k of ATTR_KEYS) {
    const w = s.weights[k] || 0; if (!w) continue;
    const cur = player.attributes[k]; const cap = attrCap(player.potential);
    const room = Math.max(0, cap - cur) / Math.max(1, cap - 40); // 1 far from cap, 0 at cap
    gains[k] = TRAINING_RULES.base * quality * w * diminish * tired * fatigueMul * player.developmentSpeed * growthMul(player) * Math.min(1, room * 1.6) * moraleMul * ((mods && mods.attrMul && mods.attrMul[k]) || 1);
  }
  return { sessionId, label: s.label, hours: s.hours, energy: s.energy, quality, diminish: +diminish.toFixed(2), reps, gains };
}

// Run a session. Attributes are stored with one decimal so small gains accumulate visibly.
// performance = 0..100 rating of how the session went (form, energy and luck).
export function runSession(player, sessionId, history, day, rng, staffBonus = 0, mods = null) {
  const o = sessionOutlook(player, sessionId, history, day, staffBonus, mods);
  const luck = rng.normal(1, 0.18);
  const performance = Math.max(5, Math.min(100, Math.round(60 + (player.form || 0) * 2.5 + (player.energy - 50) * 0.25 + (luck - 1) * 60)));
  const perfMul = 0.6 + performance / 125; // 0.64 .. 1.4
  const attributes = { ...player.attributes }; const applied = {};
  for (const [k, g] of Object.entries(o.gains)) {
    const v = Math.min(attrCap(player.potential), Math.round((attributes[k] + g * perfMul) * 10) / 10);
    applied[k] = Math.round((v - attributes[k]) * 100) / 100; attributes[k] = Math.max(attributes[k], v);
  }
  const energy = Math.max(0, player.energy - o.energy);
  const fatigue = Math.min(DAY.fatigueMax, (player.fatigue || 0) + Math.round(o.energy * (player.energy < TRAINING_RULES.lowEnergy ? 0.9 : 0.5)));
  return {
    player: { ...player, attributes, currentSkill: ovrOf(attributes), energy, fatigue },
    entry: { day, sessionId, performance, gains: applied, diminish: o.diminish, energy: o.energy, hours: o.hours },
  };
}
