// Emberfall — every tuning number in one place.
// The world is a fixed 2400x1600 valley; the camera shows a 1280x720 window of it
// and follows Ash. Nothing here depends on the browser window size.

export const WORLD = { width: 2400, height: 1600 };
export const VIEW = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display rate. */
export const STEP = 1 / 60;

/** One full day (dawn + day + dusk + night), in game seconds. */
export const DAY_LENGTH = 100;
/** Where each phase starts, as a fraction of the day: dawn, day, dusk, night. */
export const PHASES = { dawn: 0, day: 0.12, dusk: 0.62, night: 0.78 };

export const PLAYER = {
  radius: 16,
  speed: 265,
  maxHealth: 100,
  maxHunger: 100,
  /** Hunger lost per game second. A day costs ~55, a berry meal restores 30. */
  hungerDrain: 0.55,
  /** Health lost per game second while starving (hunger at 0). */
  starveRate: 2.5,
  /** Health regained per game second while well fed (hunger above 70). */
  regenRate: 1.2,
  /** How far away Ash can chop, mine or pick (world pixels). */
  reach: 92,
  /** Seconds one chop/mine swing takes, and the short rest after it. */
  swingTime: 0.42,
  swingCooldown: 0.12,
  attackDamage: 14,
  attackArc: 1.9,
  /** Seconds of mercy after taking a hit. */
  hurtGrace: 0.7,
};

export const TREE = { hits: 3, wood: 3, radius: 26 };
export const ROCK = { hits: 3, stone: 3, radius: 24 };
export const BUSH = { hits: 1, berries: 3, radius: 22 };

/** What the world starts with (counts scale a little with the day, in world.js). */
export const SPAWN = { trees: 46, rocks: 26, bushes: 24, tufts: 320, flowers: 90 };

export const CRAFT = {
  /** Campfire: lights a wide radius at night and scares weaker wolves away. */
  campfire: { cost: { wood: 5, stone: 3 }, lightRadius: 300, scareRadius: 260, fuelSeconds: 9999 },
  /** Palisade wall: a log barrier wolves cannot cross and cannot bite through. */
  wall: { cost: { wood: 4 }, radius: 30 },
  /** Torch: a portable light Ash carries; costs wood and berry resin. */
  torch: { cost: { wood: 2, berries: 1 }, lightRadius: 210 },
};

export const WOLF = {
  radius: 17,
  health: 42,
  /** Cruising speed; a little faster than a walk, a little slower than a sprint. */
  speed: 205,
  speedPerDay: 12,
  maxSpeed: 265,
  biteDamage: 11,
  biteCooldown: 1.1,
  biteRange: 34,
  /** How close a wolf gets before it stops and circles instead of charging. */
  stalkRange: 320,
  /** Wolves will not step into a campfire's scare radius. */
  fearRadius: 250,
};

/** How many wolves arrive each dusk: 2 on night 1, one more each night after. */
export function wolvesForNight(day) {
  return 2 + Math.max(0, day - 1);
}

export const BERRY_FOOD = 30;
export const SCORE = { perDay: 100, perWolfDrivenOff: 25, perWolfSlain: 40, perGather: 2 };

export const PALETTE = {
  grassDay: '#5d8a4a',
  grassDusk: '#4a6b45',
  grassNight: '#1e2f26',
  dirt: '#7a5c3e',
  pine: '#2c5a34',
  pineDark: '#1f4526',
  pineSnow: '#cfe3d8',
  trunk: '#5a3d26',
  rock: '#8d8d94',
  rockDark: '#6e6e75',
  berry: '#c94f6d',
  berryLeaf: '#3f7a3a',
  ember: '#ff9a3c',
  flame: '#ffc23c',
  wolf: '#3a3f4a',
  wolfEye: '#ffb02e',
  playerCoat: '#b5542e',
  playerSkin: '#e8b98a',
  playerHat: '#7a4a22',
  panel: 'rgba(16, 20, 18, 0.78)',
  panelEdge: '#d8c08a',
  text: '#f4ead2',
  muted: '#b9ac8d',
  heart: '#e5484d',
  hunger: '#f2a93b',
  barBack: 'rgba(0, 0, 0, 0.55)',
};

export const FONT = '"Trebuchet MS", "Segoe UI", system-ui, sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'emberfall.best';
/** Where the total wolves driven off across visits is kept. */
export const TOTALS_KEY = 'emberfall.totals';
