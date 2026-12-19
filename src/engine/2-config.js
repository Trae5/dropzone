// Career Mode tuning. ONE place for every number that shapes a career (pure data, no DOM, no clock).
// The match engine itself reuses sim/config.js (temperature, team weights, elim model) so calibration holds.

export const ATTRIBUTES = [
  { key: 'mechanics', label: 'Mechanics', hint: 'Aim, building, editing and piece control.' },
  { key: 'gameSense', label: 'Game Sense', hint: 'Rotations, zone reads and decision making.' },
  { key: 'consistency', label: 'Consistency', hint: 'How rarely you have a bad game.' },
  { key: 'clutch', label: 'Clutch', hint: 'Endgame and pressure moments.' },
  { key: 'teamwork', label: 'Teamwork', hint: 'Comms, trading and playing off teammates.' },
  { key: 'aggression', label: 'Aggression', hint: 'How hard you take fights. High is not always better.' },
];
export const ATTR_KEYS = ATTRIBUTES.map((a) => a.key);
// Current Skill (OVR) = weighted attributes. Aggression is a style dial, so it counts least.
export const OVR_WEIGHTS = { mechanics: 0.26, gameSense: 0.22, consistency: 0.18, clutch: 0.14, teamwork: 0.12, aggression: 0.08 };

export const DIFFICULTIES = {
  rookie: { label: 'Rookie', budget: 330, min: 30, max: 75, potential: [70, 92], blurb: 'Lower ceiling to start, friendlier lobbies.' },
  competitive: { label: 'Competitive', budget: 360, min: 25, max: 80, potential: [70, 95], blurb: 'The standard climb.' },
  advanced: { label: 'Advanced', budget: 384, min: 20, max: 84, potential: [72, 97], blurb: 'Fewer points, tougher lobbies, higher ceiling.' },
  custom: { label: 'Custom', budget: null, min: 1, max: 99, potential: [1, 99], blurb: 'No points budget. Tagged Custom on your profile.' },
};

// Four career types with distinct starts. budgetDelta adjusts the attribute points budget.
export const CAREER_TYPES = {
  rookie: { label: 'New Rookie', blurb: 'Unknown teenager. Division 5, tiny bankroll, fastest growth.', division: 5, balance: 150, followers: 40, reputation: 5, experience: 0, devSpeed: 0.12, potentialBonus: 3, budgetDelta: 0 },
  pro: { label: 'Existing Pro', blurb: 'A few seasons in. Division 3, savings, slower growth.', division: 3, balance: 4000, followers: 3000, reputation: 35, experience: 400, devSpeed: -0.12, potentialBonus: 0, budgetDelta: 18 },
  creator: { label: 'Content Creator', blurb: 'Big audience, average skill. Division 4, sponsor-ready (Phase B).', division: 4, balance: 2500, followers: 25000, reputation: 30, experience: 120, devSpeed: 0, potentialBonus: 0, budgetDelta: -12 },
  custom: { label: 'Custom Player', blurb: 'Pick your own starting division. Tagged Custom.', division: null, balance: 1000, followers: 200, reputation: 10, experience: 0, devSpeed: 0, potentialBonus: 0, budgetDelta: 0 },
};
export const DEV_SPEEDS = { slow: { label: 'Slow', value: 0.8 }, normal: { label: 'Normal', value: 1.0 }, fast: { label: 'Fast', value: 1.2 } };

export const ROLES = ['Fragger', 'IGL', 'Support', 'Flex', 'Solo'];
export const DEVICES = {
  pc: { label: 'Keyboard & mouse', fields: ['sensitivity', 'dpi'] },
  controller: { label: 'Controller', fields: ['sensitivity', 'buildMode'] },
  mobile: { label: 'Mobile / touch', fields: ['sensitivity'] },
};
export const PLAYSTYLES = {
  aggressive: { label: 'Aggressive', blurb: 'Take fights early, farm elims.' },
  balanced: { label: 'Balanced', blurb: 'Pick fights you can win.' },
  passive: { label: 'Passive', blurb: 'Survive, place high, clutch late.' },
  support: { label: 'Support', blurb: 'Heals, mats and setting up teammates.' },
};
export const FORMATS = { solo: 1, duo: 2, trio: 3, squad: 4 };

// Regions. Which ones have events in a given year is era-driven (engine/eras.js), never assumed.
export const REGIONS = {
  NAE: 'NA East', NAC: 'NA Central', NAW: 'NA West', EU: 'Europe', BR: 'Brazil', ASIA: 'Asia', ME: 'Middle East', OCE: 'Oceania',
};

export const DAY = {
  energyMax: 100, fatigueMax: 100,
  restEnergy: 45, sleepEnergy: 22, // every day recovers sleepEnergy; resting adds restEnergy on top
  fatigueDecay: 8, restFatigue: 18,
  formDecay: 0.85, formMax: 10,
};

// Daily activities. One per day. Event days play the event (activity 'event').
export const ACTIVITIES = {
  training: { label: 'Training', hours: 4, energy: 0, train: true },
  scrims: { label: 'Scrims', hours: 4, energy: 22, trainId: 'scrims' },
  ranked: { label: 'Ranked practice', hours: 3, energy: 16, trainId: 'ranked' },
  teamPractice: { label: 'Team practice', hours: 3, energy: 14, trainId: 'teamPractice' },
  vod: { label: 'VOD review', hours: 2, energy: 6, trainId: 'vodReview' },
  prep: { label: 'Tournament prep', hours: 2, energy: 8, readiness: 3 },
  rest: { label: 'Rest day', hours: 0, energy: 0, rest: true },
  event: { label: 'Tournament day', hours: 5, energy: 25 },
};

// Ten training sessions. weights = share of the gain per attribute; quality = session value.
export const TRAINING = {
  aim: { label: 'Aim training', hours: 2, energy: 14, quality: 1.0, weights: { mechanics: 0.8, consistency: 0.2 } },
  building: { label: 'Building drills', hours: 2, energy: 14, quality: 1.0, weights: { mechanics: 0.7, gameSense: 0.3 } },
  editing: { label: 'Editing drills', hours: 2, energy: 12, quality: 0.95, weights: { mechanics: 0.75, clutch: 0.25 } },
  pieceControl: { label: 'Piece control', hours: 2, energy: 16, quality: 1.05, weights: { mechanics: 0.5, clutch: 0.3, aggression: 0.2 } },
  boxFighting: { label: 'Box fighting', hours: 2, energy: 18, quality: 1.0, weights: { mechanics: 0.5, aggression: 0.3, clutch: 0.2 } },
  realistics: { label: 'Realistic fights', hours: 3, energy: 20, quality: 1.1, weights: { mechanics: 0.4, gameSense: 0.3, aggression: 0.3 } },
  zoneWars: { label: 'Zone wars', hours: 3, energy: 20, quality: 1.1, weights: { gameSense: 0.45, clutch: 0.35, consistency: 0.2 } },
  ranked: { label: 'Ranked games', hours: 3, energy: 16, quality: 0.9, weights: { gameSense: 0.35, consistency: 0.35, mechanics: 0.3 } },
  scrims: { label: 'Scrims', hours: 4, energy: 22, quality: 1.15, weights: { gameSense: 0.35, teamwork: 0.25, consistency: 0.25, clutch: 0.15 } },
  vodReview: { label: 'VOD review', hours: 2, energy: 6, quality: 0.8, weights: { gameSense: 0.6, consistency: 0.4 } },
  teamPractice: { label: 'Team practice', hours: 3, energy: 14, quality: 1.0, weights: { teamwork: 0.7, gameSense: 0.3 }, hidden: true },
};
export const TRAINING_RULES = {
  base: 0.55,          // attribute points per session at quality 1, fresh, far from potential
  repeatWindow: 7,     // days looked back for diminishing returns
  repeatPenalty: 0.45, // gain / (1 + penalty * same-session count in window)
  attrCapOverPotential: 8, // an attribute can sit this far above Potential, never above 99
  lowEnergy: 25,       // below this, sessions are worse and fatigue builds faster
};

export const SEASON = { days: 56, weeks: 8 };

// Divisions 5 (entry) to 1 (top). Competitive Rating (CR) earned per event; promotion at promoteAt
// once minGames events are played; demotion below demoteAt only after the protection window.
export const DIVISIONS = {
  5: { label: 'Division 5', promoteAt: 120, demoteAt: null, minGames: 3, lobbyOVR: 58 },
  4: { label: 'Division 4', promoteAt: 150, demoteAt: -40, minGames: 3, lobbyOVR: 64 },
  3: { label: 'Division 3', promoteAt: 180, demoteAt: -50, minGames: 4, lobbyOVR: 70 },
  2: { label: 'Division 2', promoteAt: 220, demoteAt: -60, minGames: 4, lobbyOVR: 75 },
  1: { label: 'Division 1', promoteAt: null, demoteAt: -70, minGames: 4, lobbyOVR: 79 },
};
export const PROTECTION_DAYS = 14;
export const SEASON_CR_CARRY = 0.5; // share of CR carried into the next season

// Level curve and ranks shown on the profile.
export const RANKS = [
  { min: 0, label: 'Unranked' }, { min: 1, label: 'Bronze' }, { min: 5, label: 'Silver' }, { min: 10, label: 'Gold' },
  { min: 16, label: 'Platinum' }, { min: 24, label: 'Diamond' }, { min: 34, label: 'Elite' }, { min: 46, label: 'Champion' }, { min: 60, label: 'Unreal' },
];
export const XP = { training: 30, rest: 5, event: 60, perGame: 10, win: 80, objective: 40, weeklyObjective: 120 };
