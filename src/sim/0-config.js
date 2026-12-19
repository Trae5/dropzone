// ONE place to tune the DropZone simulator. Every number that shapes outcomes lives here.

export const RATING_CONFIG = {
  ovrWeights: { aim: 0.2, iq: 0.2, consistency: 0.2, endgame: 0.15, pedigree: 0.15, building: 0.1 },
  minRatingsForOvr: 3,
};

export const SIM_CONFIG = {
  // Team strength = weighted OVRs (best player first) + synergy.
  teamWeights: { 1: [1], 2: [0.6, 0.4], 3: [0.45, 0.33, 0.22] },
  synergy: { sameOrgBonus: 1.5, roleMixBonus: 1.0, max: 3 },
  // OVR used in sims for a player with no rating (too little sourced data). Shown as "unrated" in the UI.
  unratedOVR: 60,

  // WIN-PROBABILITY CURVE. Per match, each team's chance to win is softmax(strength / temperature)
  // (Plackett-Luce for the full order). Lower temperature = favourites win more. Calibrated by
  // test/engine_calibration.mjs so a 99-OVR star on a high-OVR team (99/92/92 trio) wins ~60-75%
  // of tournaments against the 'normal' field below, and is top 5 almost always.
  temperature: 13.25,
  // Calibrated Dec 19 (1000 runs, 50-team trio field, 6 games): 99/92/92 star team wins ~68%, top 5 ~96%;
  // an all-99 trio wins ~88%; a 99 star with two 80s ~28%; an 85/85/85 team ~12%.

  // Elims per match: Poisson(mean), mean grows with strength and with how long the team survived.
  elims: { base: 0.4, survivalScale: 4.0, strengthPivot: 76, strengthScale: 30 },

  // The default "normal field" for calibration and for generic sims when no real players are loaded.
  normalField: { teams: 50, meanOVR: 76, sdOVR: 6, minOVR: 55, maxOVR: 92 },
};

// Scoring presets (DropZone's own tables, FNCS-style: placement points + points per elimination).
export const SCORING = {
  pro: {
    label: 'DropZone Pro scoring', elimPoints: 2,
    // [fromPlace, toPlace, points]
    placement: [[1, 1, 60], [2, 2, 54], [3, 3, 48], [4, 4, 44], [5, 5, 40], [6, 6, 36], [7, 7, 33], [8, 8, 30],
      [9, 9, 27], [10, 10, 24], [11, 15, 20], [16, 20, 15], [21, 25, 10], [26, 30, 6], [31, 40, 3], [41, 100, 0]],
  },
  cashcup: {
    label: 'DropZone Cash Cup scoring', elimPoints: 1,
    placement: [[1, 1, 25], [2, 2, 20], [3, 5, 15], [6, 10, 10], [11, 15, 7], [16, 25, 4], [26, 100, 0]],
  },
};
