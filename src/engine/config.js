// Career Mode tuning. ONE place for every number that shapes a career (pure data, no DOM, no clock).
// The match engine itself reuses sim/config.js (temperature, team weights, elim model) so calibration holds.

// Seven attributes (Career Sim spec). Short keys so they never collide with the v1 keys
// (mechanics, gameSense, consistency, clutch, teamwork, aggression); see LEGACY_ATTR_MAP + engine/life.js.
export const ATTRIBUTES = [
  { key: 'aim', short: 'AIM', label: 'Aim', hint: 'Aim, building, editing and piece control.' },
  { key: 'sur', short: 'SUR', label: 'Survival', hint: 'Rotations, zone reads and staying alive.' },
  { key: 'con', short: 'CON', label: 'Consistency', hint: 'How rarely you have a bad game.' },
  { key: 'clu', short: 'CLU', label: 'Clutch', hint: 'Endgame and pressure moments.' },
  { key: 'exp', short: 'EXP', label: 'Experience', hint: 'Reads, comms and calm from games played.' },
  { key: 'end', short: 'END', label: 'Endurance', hint: 'Holding your level through long days and events.' },
  { key: 'mob', short: 'MOB', label: 'Mobility', hint: 'Movement, pace and taking fights on your terms.' },
];
export const ATTR_KEYS = ATTRIBUTES.map((a) => a.key);
// Current Skill (OVR) = weighted attributes. These weights are the exact linear image of the v1 weights
// (mechanics .26, gameSense .22, consistency .18, clutch .14, teamwork .12, aggression .08) through the
// migration formulas below, so a migrated player's OVR only moves by rounding (always within 1).
export const OVR_WEIGHTS = { aim: 0.185, sur: 0.095, con: 0.055, clu: 0.14, exp: 0.25, end: 0.15, mob: 0.125 };
// v1 -> v2 attribute formulas (fixed, approved).
export const LEGACY_ATTR_MAP = {
  aim: { mechanics: 1 },
  sur: { gameSense: 1 },
  con: { consistency: 1 },
  clu: { clutch: 1 },
  exp: { gameSense: 0.5, teamwork: 0.3, consistency: 0.2 },
  mob: { mechanics: 0.6, aggression: 0.4 },
  end: { consistency: 0.5, teamwork: 0.3, aggression: 0.2 },
};
export const LEGACY_OVR_WEIGHTS = { mechanics: 0.26, gameSense: 0.22, consistency: 0.18, clutch: 0.14, teamwork: 0.12, aggression: 0.08 };

export const DIFFICULTIES = {
  rookie: { label: 'Rookie', budget: 449, min: 30, max: 75, potential: [70, 92], blurb: 'Lower ceiling to start, friendlier lobbies.' },
  competitive: { label: 'Competitive', budget: 490, min: 25, max: 80, potential: [70, 95], blurb: 'The standard climb.' },
  advanced: { label: 'Advanced', budget: 523, min: 20, max: 84, potential: [72, 97], blurb: 'Fewer points, tougher lobbies, higher ceiling.' },
  custom: { label: 'Custom', budget: null, min: 1, max: 99, potential: [1, 99], blurb: 'No points budget. Tagged Custom on your profile.' },
};

// Four career types with distinct starts. budgetDelta adjusts the attribute points budget.
export const CAREER_TYPES = {
  rookie: { label: 'New Rookie', blurb: 'Unknown teenager. Division 5, tiny bankroll, fastest growth.', division: 5, balance: 150, followers: 40, reputation: 5, experience: 0, devSpeed: 0.12, potentialBonus: 3, budgetDelta: 0 },
  pro: { label: 'Existing Pro', blurb: 'A few seasons in. Division 3, savings, slower growth.', division: 3, balance: 4000, followers: 3000, reputation: 35, experience: 400, devSpeed: -0.12, potentialBonus: 0, budgetDelta: 21 },
  creator: { label: 'Content Creator', blurb: 'Big audience, average skill. Division 4, sponsor-ready (Phase B).', division: 4, balance: 2500, followers: 25000, reputation: 30, experience: 120, devSpeed: 0, potentialBonus: 0, budgetDelta: -14 },
  custom: { label: 'Custom Player', blurb: 'Pick your own starting division. Tagged Custom.', division: null, balance: 1000, followers: 200, reputation: 10, experience: 0, devSpeed: 0, potentialBonus: 0, budgetDelta: 0 },
};
// ---- Build B: creation rework (additive; nothing above changes) ----
// Every attribute starts at the base for the starting division, then the player tweaks it once.
// Div 5 = starting from nothing, Div 1 = a top-50 player in their region.
export const BASE_STATS_BY_DIVISION = { 5: 40, 4: 52, 3: 62, 2: 72, 1: 82 };
export const DIVISION_BLURBS = { 5: 'Starting from nothing.', 4: 'Some ranked and cup experience.', 3: 'Solid regional grinder.', 2: 'Semi-pro, regular finals contender.', 1: 'Top 50 in your region.' };
// One-time tweak at creation: +1 costs a point, -1 gives one back, each attribute within +/-maxDelta of base,
// and exactly `points` points must be spent.
export const TWEAK = { points: 5, maxDelta: 5 };
// "Custom stats up to 99": free 1..99 values, but the career is kept off leaderboards and earnings.
export const CUSTOM_STATS = { min: 1, max: 99 };
// Growth difficulty: how fast training turns into attributes (multiplies developmentSpeed). Default 0 = unchanged.
export const GROWTH_DIFFICULTIES = {
  relaxed: { label: 'Relaxed', offset: 0.15, blurb: 'Training pays off a bit faster.' },
  normal: { label: 'Normal', offset: 0, blurb: 'The standard pace.' },
  hard: { label: 'Hard', offset: -0.15, blurb: 'Every point is earned slowly.' },
};
// Tournament difficulty: lobby strength offset in OVR points. Default 0 = unchanged.
export const TOURNAMENT_DIFFICULTIES = {
  easier: { label: 'Easier lobbies', offset: -3, blurb: 'Opponents a little weaker than real.' },
  normal: { label: 'Normal lobbies', offset: 0, blurb: 'Lobbies as strong as the division.' },
  harder: { label: 'Harder lobbies', offset: 3, blurb: 'Opponents a step above.' },
  elite: { label: 'Elite lobbies', offset: 6, blurb: 'Every lobby plays like a final.' },
};
// Optional realism: ping and age nudge match rating. Off by default.
export const PING_AGE_BONUS = { lowPing: 20, highPing: 60, pingStep: 1, youngAge: [16, 24], ageStep: 0.5 };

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
  teamVod: { label: 'Team VOD Review', hours: 2, energy: 8, trainId: 'teamVod' },
  talk: { label: 'Talk It Over', hours: 1, energy: 2, life: true },
  stream: { label: 'Stream', hours: 3, energy: 14, life: true },
  job: { label: 'Part-time job', hours: 8, energy: 20, life: true },
  prep: { label: 'Tournament prep', hours: 2, energy: 8, readiness: 3 },
  rest: { label: 'Rest day', hours: 0, energy: 0, rest: true },
  event: { label: 'Tournament day', hours: 5, energy: 25 },
};

// Ten training sessions. weights = share of the gain per attribute; quality = session value.
export const TRAINING = {
  aim: { label: 'Aim training', hours: 2, energy: 14, quality: 1.0, weights: { aim: 0.8, con: 0.2 } },
  building: { label: 'Building drills', hours: 2, energy: 14, quality: 1.0, weights: { aim: 0.6, mob: 0.25, sur: 0.15 } },
  editing: { label: 'Editing drills', hours: 2, energy: 12, quality: 0.95, weights: { aim: 0.75, clu: 0.25 } },
  pieceControl: { label: 'Piece control', hours: 2, energy: 16, quality: 1.05, weights: { aim: 0.45, clu: 0.3, mob: 0.25 } },
  boxFighting: { label: 'Box fighting', hours: 2, energy: 18, quality: 1.0, weights: { aim: 0.45, mob: 0.35, clu: 0.2 } },
  realistics: { label: 'Realistic fights', hours: 3, energy: 20, quality: 1.1, weights: { aim: 0.35, sur: 0.25, mob: 0.25, end: 0.15 } },
  zoneWars: { label: 'Zone wars', hours: 3, energy: 20, quality: 1.1, weights: { sur: 0.45, clu: 0.35, con: 0.2 } },
  ranked: { label: 'Ranked games', hours: 3, energy: 16, quality: 0.9, weights: { sur: 0.3, con: 0.3, aim: 0.2, exp: 0.2 } },
  scrims: { label: 'Scrims', hours: 4, energy: 22, quality: 1.15, weights: { exp: 0.35, sur: 0.2, con: 0.15, end: 0.15, clu: 0.15 } },
  vodReview: { label: 'VOD review', hours: 2, energy: 6, quality: 0.8, weights: { exp: 0.5, sur: 0.3, con: 0.2 } },
  teamPractice: { label: 'Team practice', hours: 3, energy: 14, quality: 1.0, weights: { exp: 0.5, end: 0.3, sur: 0.2 }, hidden: true },
  teamVod: { label: 'Team VOD Review', hours: 2, energy: 8, quality: 0.85, weights: { exp: 0.55, con: 0.25, clu: 0.2 }, hidden: true },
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
