// Emberfall's rules and state, with no drawing and no browser in it: the valley and
// everything in it, the day/night clock, hunger and health, gathering and crafting,
// the ember-wolves that hunt at night, and the score. step() advances one fixed step
// and returns what happened as bit flags, so the caller can react (sounds, messages)
// without the world knowing about screens or speakers. Nothing here allocates after
// createWorld returns: every entity comes from a pool made at boot.
import {
  BERRY_FOOD, BUSH, CRAFT, DAY_LENGTH, PHASES, PLAYER, ROCK, SCORE, SPAWN,
  TREE, WOLF, WORLD, wolvesForNight,
} from './config.js';
import { range } from './random.js';

export const KIND_TREE = 0;
export const KIND_ROCK = 1;
export const KIND_BUSH = 2;

export const EVENT_GATHER = 1;
export const EVENT_BUILD = 2;
export const EVENT_EAT = 4;
export const EVENT_HIT = 8;
export const EVENT_WOLF_DOWN = 16;
export const EVENT_WOLF_FLED = 32;
export const EVENT_DUSK = 64;
export const EVENT_NIGHT = 128;
export const EVENT_DAWN = 256;
export const EVENT_OVER = 512;
export const EVENT_CRAFT_FAIL = 1024;

const POOL_NODES = 110;
const POOL_WOLVES = 24;
const POOL_FLOATERS = 24;
const POOL_WALLS = 24;
const POOL_FIRES = 8;

function distance(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

function clampToWorld(value, margin, limit) {
  return Math.min(limit - margin, Math.max(margin, value));
}

export function createWorld(random) {
  // ---- state ---------------------------------------------------------------
  const player = {
    x: WORLD.width / 2, y: WORLD.height / 2,
    vx: 0, vy: 0, face: 1, moving: false,
    health: PLAYER.maxHealth, hunger: PLAYER.maxHunger,
    hurtTimer: 0, swingTimer: 0, swingCooldown: 0, swingTarget: null,
    torchLit: false,
  };
  const inventory = { wood: 0, stone: 0, berries: 0, torch: 0, campfire: 0, wall: 0 };
  const nodes = [];
  for (let i = 0; i < POOL_NODES; i += 1) {
    nodes.push({ active: false, kind: KIND_TREE, x: 0, y: 0, hits: 0, maxHits: 1, sway: 0, seed: 0 });
  }
  const wolves = [];
  for (let i = 0; i < POOL_WOLVES; i += 1) {
    wolves.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, hp: 0, biteTimer: 0, fearTimer: 0, fleeing: false, phase: 0, seed: 0 });
  }
  const walls = [];
  for (let i = 0; i < POOL_WALLS; i += 1) walls.push({ active: false, x: 0, y: 0 });
  const fires = [];
  for (let i = 0; i < POOL_FIRES; i += 1) fires.push({ active: false, x: 0, y: 0, fuel: 0, flicker: 0 });
  const floaters = [];
  for (let i = 0; i < POOL_FLOATERS; i += 1) {
    floaters.push({ active: false, x: 0, y: 0, text: '', life: 0, maxLife: 1, color: '#fff' });
  }
  // Decorative scatter (fixed at generation, never moves): grass tufts and flowers.
  const decor = [];
  const state = {
    player, inventory, nodes, wolves, walls, fires, floaters, decor,
    day: 1, clock: 0.08 * DAY_LENGTH, elapsed: 0,
    score: 0, wolvesDrivenOff: 0, wolvesSlain: 0, gathered: 0,
    nightSpawned: false, duskAnnounced: false, nightAnnounced: false,
    over: false, message: '', messageTimer: 0,
    selectedSlot: 0, // hotbar slot: 0 wood, 1 stone, 2 berries, 3 torch, 4 campfire, 5 wall
  };

  // ---- generation ----------------------------------------------------------
  function scatter(count, margin, avoidCenter) {
    const spots = [];
    let guard = 0;
    while (spots.length < count && guard < count * 40) {
      guard += 1;
      const x = range(random, margin, WORLD.width - margin);
      const y = range(random, margin, WORLD.height - margin);
      if (avoidCenter && distance(x, y, WORLD.width / 2, WORLD.height / 2) < 220) continue;
      let clear = true;
      for (const spot of spots) {
        if (distance(x, y, spot.x, spot.y) < 96) { clear = false; break; }
      }
      if (clear) spots.push({ x, y });
    }
    return spots;
  }

  function freeNode() {
    for (const node of nodes) if (!node.active) return node;
    return null;
  }
  function freeWolf() {
    for (const wolf of wolves) if (!wolf.active) return wolf;
    return null;
  }
  function freeFloater() {
    for (const floater of floaters) if (!floater.active) return floater;
    return null;
  }

  function plant(kind, x, y) {
    const node = freeNode();
    if (!node) return;
    node.active = true;
    node.kind = kind;
    node.x = x; node.y = y;
    node.hits = 0;
    node.maxHits = kind === KIND_TREE ? TREE.hits : kind === KIND_ROCK ? ROCK.hits : BUSH.hits;
    node.sway = random() * Math.PI * 2;
    node.seed = random();
  }

  function generate() {
    for (const node of nodes) node.active = false;
    for (const spot of scatter(SPAWN.trees, 70, true)) plant(KIND_TREE, spot.x, spot.y);
    for (const spot of scatter(SPAWN.rocks, 70, true)) plant(KIND_ROCK, spot.x, spot.y);
    for (const spot of scatter(SPAWN.bushes, 70, true)) plant(KIND_BUSH, spot.x, spot.y);
    decor.length = 0;
    for (let i = 0; i < SPAWN.tufts; i += 1) {
      decor.push({ kind: 0, x: range(random, 30, WORLD.width - 30), y: range(random, 30, WORLD.height - 30), seed: random() });
    }
    for (let i = 0; i < SPAWN.flowers; i += 1) {
      decor.push({ kind: 1, x: range(random, 30, WORLD.width - 30), y: range(random, 30, WORLD.height - 30), seed: random() });
    }
  }

  function reset() {
    player.x = WORLD.width / 2;
    player.y = WORLD.height / 2;
    player.vx = 0; player.vy = 0; player.face = 1; player.moving = false;
    player.health = PLAYER.maxHealth;
    player.hunger = PLAYER.maxHunger;
    player.hurtTimer = 0; player.swingTimer = 0; player.swingCooldown = 0; player.swingTarget = null;
    player.torchLit = false;
    inventory.wood = 0; inventory.stone = 0; inventory.berries = 0;
    inventory.torch = 0; inventory.campfire = 0; inventory.wall = 0;
    for (const wolf of wolves) wolf.active = false;
    for (const wall of walls) wall.active = false;
    for (const fire of fires) fire.active = false;
    for (const floater of floaters) floater.active = false;
    state.day = 1;
    state.clock = 0.08 * DAY_LENGTH;
    state.elapsed = 0;
    state.score = 0;
    state.wolvesDrivenOff = 0;
    state.wolvesSlain = 0;
    state.gathered = 0;
    state.nightSpawned = false;
    state.duskAnnounced = false;
    state.nightAnnounced = false;
    state.over = false;
    state.message = '';
    state.messageTimer = 0;
    state.selectedSlot = 0;
    generate();
  }

  // ---- clock ---------------------------------------------------------------
  /** 0..1 through the day. */
  function dayFraction() {
    return state.clock / DAY_LENGTH;
  }
  function phaseName() {
    const f = dayFraction();
    if (f < PHASES.day) return 'dawn';
    if (f < PHASES.dusk) return 'day';
    if (f < PHASES.night) return 'dusk';
    return 'night';
  }
  /** 0 = pitch dark, 1 = full daylight; drives sky tint and the light radius. */
  function daylight() {
    const f = dayFraction();
    if (f < PHASES.day) return 0.35 + (f / PHASES.day) * 0.65;
    if (f < PHASES.dusk) return 1;
    if (f < PHASES.night) return 1 - ((f - PHASES.dusk) / (PHASES.night - PHASES.dusk)) * 0.85;
    const nightF = (f - PHASES.night) / (1 - PHASES.night);
    return 0.15 + Math.sin(nightF * Math.PI) * 0.05;
  }

  // ---- feedback ------------------------------------------------------------
  function say(text, seconds) {
    state.message = text;
    state.messageTimer = seconds || 2.6;
  }
  function floater(x, y, text, color) {
    const item = freeFloater();
    if (!item) return;
    item.active = true;
    item.x = x; item.y = y;
    item.text = text;
    item.life = 0;
    item.maxLife = 1.1;
    item.color = color || '#f4ead2';
  }
  function addScore(points) {
    state.score += points;
  }

  // ---- gathering -----------------------------------------------------------
  function nodeRadius(node) {
    return node.kind === KIND_TREE ? TREE.radius : node.kind === KIND_ROCK ? ROCK.radius : BUSH.radius;
  }
  function nearestNode(maxDist) {
    let best = null;
    let bestDist = maxDist;
    for (const node of nodes) {
      if (!node.active) continue;
      const d = distance(player.x, player.y, node.x, node.y) - nodeRadius(node);
      if (d < bestDist) { bestDist = d; best = node; }
    }
    return best;
  }
  function nearestWolf(maxDist) {
    let best = null;
    let bestDist = maxDist;
    for (const wolf of wolves) {
      if (!wolf.active) continue;
      const d = distance(player.x, player.y, wolf.x, wolf.y);
      if (d < bestDist) { bestDist = d; best = wolf; }
    }
    return best;
  }

  function harvest(node) {
    let events = 0;
    if (node.kind === KIND_TREE) {
      inventory.wood += TREE.wood;
      floater(node.x, node.y - 40, `+${TREE.wood} Wood`, '#e8c07a');
      say('Chopped pine — wood for fires and walls.', 2);
    } else if (node.kind === KIND_ROCK) {
      inventory.stone += ROCK.stone;
      floater(node.x, node.y - 36, `+${ROCK.stone} Stone`, '#cfd2d8');
      say('Cracked stone — campfires need it.', 2);
    } else {
      inventory.berries += BUSH.berries;
      floater(node.x, node.y - 34, `+${BUSH.berries} Berries`, '#ff8fa8');
      say('Picked emberberries — eat them with E or slot 3.', 2.4);
    }
    state.gathered += 1;
    addScore(SCORE.perGather);
    node.active = false;
    return events | EVENT_GATHER;
  }

  /** One swing of the axe: hits the nearest node in reach, or a wolf in reach. */
  function swing() {
    if (player.swingCooldown > 0 || player.swingTimer > 0) return 0;
    player.swingTimer = PLAYER.swingTime;
    player.swingCooldown = PLAYER.swingTime + PLAYER.swingCooldown;
    const wolf = nearestWolf(PLAYER.reach + WOLF.radius);
    const node = nearestNode(PLAYER.reach);
    // A wolf in reach is always the target: survival first.
    if (wolf && (!node || distance(player.x, player.y, wolf.x, wolf.y) <= distance(player.x, player.y, node.x, node.y) + nodeRadius(node))) {
      player.swingTarget = { kind: 'wolf', ref: wolf };
      return 0;
    }
    if (node) {
      player.swingTarget = { kind: 'node', ref: node };
      return 0;
    }
    player.swingTarget = null;
    return 0;
  }

  function resolveSwing() {
    const target = player.swingTarget;
    player.swingTarget = null;
    if (!target) return 0;
    if (target.kind === 'wolf') {
      const wolf = target.ref;
      if (!wolf.active) return 0;
      wolf.hp -= PLAYER.attackDamage;
      floater(wolf.x, wolf.y - 26, `-${PLAYER.attackDamage}`, '#ffd23c');
      if (wolf.hp <= 0) {
        wolf.active = false;
        state.wolvesSlain += 1;
        addScore(SCORE.perWolfSlain);
        floater(wolf.x, wolf.y - 30, 'Wolf driven off!', '#ffd23c');
        say('Wolf down — it will not hunt tonight.', 2);
        return EVENT_WOLF_DOWN;
      }
      // A hurt wolf backs off a step, giving Ash room.
      wolf.fearTimer = 0.8;
      return EVENT_HIT;
    }
    const node = target.ref;
    if (!node.active) return 0;
    node.hits += 1;
    if (node.hits >= node.maxHits) return harvest(node);
    floater(node.x, node.y - 40, node.kind === KIND_BUSH ? 'pick…' : 'chop…', '#ffffff');
    return 0;
  }

  // ---- crafting / building ---------------------------------------------------
  function canAfford(cost) {
    return Object.keys(cost).every((key) => (inventory[key] || 0) >= cost[key]);
  }
  function pay(cost) {
    for (const key of Object.keys(cost)) inventory[key] -= cost[key];
  }

  function placeCampfire() {
    if (!canAfford(CRAFT.campfire.cost)) { say('Campfire needs 5 wood + 3 stone.', 2.2); return EVENT_CRAFT_FAIL; }
    let slot = null;
    for (const fire of fires) if (!fire.active) { slot = fire; break; }
    if (!slot) { say('No room for another campfire.', 2); return EVENT_CRAFT_FAIL; }
    pay(CRAFT.campfire.cost);
    slot.active = true;
    slot.x = player.x + player.face * 64;
    slot.y = player.y + 52;
    slot.fuel = CRAFT.campfire.fuelSeconds;
    slot.flicker = random() * 10;
    inventory.campfire += 1;
    addScore(10);
    floater(slot.x, slot.y - 30, 'Campfire lit!', '#ffc23c');
    say('Campfire lit — its light keeps the wolves back.', 2.6);
    return EVENT_BUILD;
  }

  function placeWall() {
    if (!canAfford(CRAFT.wall.cost)) { say('A wall needs 4 wood.', 2.2); return EVENT_CRAFT_FAIL; }
    let slot = null;
    for (const wall of walls) if (!wall.active) { slot = wall; break; }
    if (!slot) { say('No room for another wall.', 2); return EVENT_CRAFT_FAIL; }
    pay(CRAFT.wall.cost);
    slot.active = true;
    // Off to the side of the campfire, never on top of it: the fire stays visible.
    slot.x = player.x + player.face * 150;
    slot.y = player.y + 40;
    inventory.wall += 1;
    addScore(6);
    floater(slot.x, slot.y - 34, 'Wall raised!', '#e8c07a');
    say('Palisade raised — wolves cannot pass it.', 2.4);
    return EVENT_BUILD;
  }

  function lightTorch() {
    if (player.torchLit) { player.torchLit = false; say('Torch doused.', 1.6); return 0; }
    if (!canAfford(CRAFT.torch.cost)) { say('A torch needs 2 wood + 1 berry (resin).', 2.4); return EVENT_CRAFT_FAIL; }
    pay(CRAFT.torch.cost);
    inventory.torch += 1;
    player.torchLit = true;
    say('Torch lit — carry the light with you.', 2.2);
    return EVENT_BUILD;
  }

  function eatBerries() {
    if (inventory.berries <= 0) { say('No berries — pick a bush first.', 2); return EVENT_CRAFT_FAIL; }
    if (player.hunger >= PLAYER.maxHunger) { say('Already full.', 1.6); return 0; }
    inventory.berries -= 1;
    player.hunger = Math.min(PLAYER.maxHunger, player.hunger + BERRY_FOOD);
    floater(player.x, player.y - 34, `+${BERRY_FOOD} food`, '#ff8fa8');
    say('Ate emberberries. Hunger restored.', 1.8);
    return EVENT_EAT;
  }

  /** Use whatever the selected hotbar slot holds. Slot 0/1 are materials (no use). */
  function useSelectedSlot() {
    const slot = state.selectedSlot;
    if (slot === 2) return eatBerries();
    if (slot === 3) return lightTorch();
    if (slot === 4) return placeCampfire();
    if (slot === 5) return placeWall();
    return 0;
  }

  // ---- wolves ----------------------------------------------------------------
  function spawnNightWolves() {
    const count = wolvesForNight(state.day);
    let spawned = 0;
    for (let i = 0; i < count; i += 1) {
      const wolf = freeWolf();
      if (!wolf) break;
      // Arrive from the map edge, on the side away from any campfire when possible.
      const side = Math.floor(random() * 4);
      const margin = 60;
      if (side === 0) { wolf.x = range(random, margin, WORLD.width - margin); wolf.y = margin; }
      else if (side === 1) { wolf.x = range(random, margin, WORLD.width - margin); wolf.y = WORLD.height - margin; }
      else if (side === 2) { wolf.x = margin; wolf.y = range(random, margin, WORLD.height - margin); }
      else { wolf.x = WORLD.width - margin; wolf.y = range(random, margin, WORLD.height - margin); }
      wolf.vx = 0; wolf.vy = 0;
      wolf.hp = WOLF.health;
      wolf.biteTimer = 0;
      wolf.fearTimer = 0;
      wolf.fleeing = false;
      wolf.phase = random() * Math.PI * 2;
      wolf.seed = random();
      wolf.active = true;
      spawned += 1;
    }
    if (spawned > 0) say(`${spawned} ember-wolf${spawned > 1 ? 'ves' : ''} in the dark — stay near the fire!`, 3.4);
    return spawned;
  }

  function nearestFire(x, y) {
    let best = null;
    let bestDist = Infinity;
    for (const fire of fires) {
      if (!fire.active) continue;
      const d = distance(x, y, fire.x, fire.y);
      if (d < bestDist) { bestDist = d; best = fire; }
    }
    return { fire: best, dist: bestDist };
  }

  function stepWolf(wolf, dt, events) {
    if (!wolf.active) return events;
    wolf.phase += dt * 6;
    if (wolf.biteTimer > 0) wolf.biteTimer -= dt;
    if (wolf.fearTimer > 0) wolf.fearTimer -= dt;

    const dx = player.x - wolf.x;
    const dy = player.y - wolf.y;
    const dist = Math.hypot(dx, dy) || 1;
    const speed = Math.min(WOLF.maxSpeed, WOLF.speed + WOLF.speedPerDay * (state.day - 1));

    // Firelight frightens them: a wolf that wanders into a campfire's scare ring
    // turns tail and runs from the valley.
    const near = nearestFire(wolf.x, wolf.y);
    if (near.fire && near.dist < CRAFT.campfire.scareRadius && wolf.fearTimer <= 0) {
      wolf.fleeing = true;
    }
    if (wolf.fleeing || wolf.fearTimer > 0) {
      const awayX = wolf.x - player.x;
      const awayY = wolf.y - player.y;
      const away = Math.hypot(awayX, awayY) || 1;
      wolf.x += (awayX / away) * speed * 1.25 * dt;
      wolf.y += (awayY / away) * speed * 1.25 * dt;
      if (wolf.x < 20 || wolf.x > WORLD.width - 20 || wolf.y < 20 || wolf.y > WORLD.height - 20) {
        wolf.active = false;
        state.wolvesDrivenOff += 1;
        addScore(SCORE.perWolfDrivenOff);
        floater(player.x, player.y - 44, 'Wolf fled!', '#ffd23c');
        return events | EVENT_WOLF_FLED;
      }
      return events;
    }

    // Stalk at range, charge when close; never step into firelight.
    let moveX = dx / dist;
    let moveY = dy / dist;
    if (near.fire && near.dist < CRAFT.campfire.scareRadius + 40) {
      // Circle the fire instead of walking into it.
      const tangent = 1;
      moveX = (-dy / dist) * tangent;
      moveY = (dx / dist) * tangent;
    }
    const wobble = Math.sin(wolf.phase) * 0.35;
    const mx = moveX + -moveY * wobble;
    const my = moveY + moveX * wobble;
    const mLen = Math.hypot(mx, my) || 1;
    let nextX = wolf.x + (mx / mLen) * speed * dt;
    let nextY = wolf.y + (my / mLen) * speed * dt;

    // Walls block them: slide around a wall instead of passing through it.
    for (const wall of walls) {
      if (!wall.active) continue;
      const wd = distance(nextX, nextY, wall.x, wall.y);
      if (wd < CRAFT.wall.radius + WOLF.radius) {
        const pushX = (nextX - wall.x) / (wd || 1);
        const pushY = (nextY - wall.y) / (wd || 1);
        nextX = wall.x + pushX * (CRAFT.wall.radius + WOLF.radius);
        nextY = wall.y + pushY * (CRAFT.wall.radius + WOLF.radius);
      }
    }
    wolf.x = clampToWorld(nextX, 20, WORLD.width);
    wolf.y = clampToWorld(nextY, 20, WORLD.height);

    // Bite when close enough, unless Ash just got hit (mercy window).
    if (dist < WOLF.biteRange + PLAYER.radius && wolf.biteTimer <= 0 && player.hurtTimer <= 0) {
      wolf.biteTimer = WOLF.biteCooldown;
      player.health -= WOLF.biteDamage;
      player.hurtTimer = PLAYER.hurtGrace;
      floater(player.x, player.y - 34, `-${WOLF.biteDamage}`, '#ff5d5d');
      say('A wolf bit you! Swing the axe (click / Space).', 2.2);
      events |= EVENT_HIT;
      if (player.health <= 0) {
        player.health = 0;
        state.over = true;
        events |= EVENT_OVER;
      }
    }
    return events;
  }

  // ---- the step --------------------------------------------------------------
  /**
   * One fixed step. `move` is {x, y} in -1..1, `aim` the world point the mouse
   * points at, `act` true while the gather/attack button is held, `use` true on a
   * build/eat press. With `harmless` set (the title screen's backdrop) the valley
   * idles: nothing hunts, nothing starves.
   */
  function step(dt, move, aim, act, use, harmless) {
    let events = 0;
    state.elapsed += dt;

    // Clock: one day rolls over into the next at dawn.
    const before = dayFraction();
    state.clock += dt;
    if (state.clock >= DAY_LENGTH) {
      state.clock -= DAY_LENGTH;
      state.day += 1;
      state.nightSpawned = false;
      state.duskAnnounced = false;
      state.nightAnnounced = false;
      if (!harmless) {
        addScore(SCORE.perDay);
        say(`Dawn of Day ${state.day} — you survived the night! (+${SCORE.perDay})`, 3.6);
        events |= EVENT_DAWN;
      }
    }
    const phase = phaseName();
    if (!harmless && phase === 'dusk' && !state.duskAnnounced) {
      state.duskAnnounced = true;
      say('Dusk — the ember-wolves will come. Light a fire!', 3.2);
      spawnNightWolves();
      events |= EVENT_DUSK;
    }
    void before;

    // Hunger and health.
    if (!harmless && !state.over) {
      player.hunger = Math.max(0, player.hunger - PLAYER.hungerDrain * dt);
      if (player.hunger <= 0) {
        player.health -= PLAYER.starveRate * dt;
        if (player.health <= 0) {
          player.health = 0;
          state.over = true;
          events |= EVENT_OVER;
        }
      } else if (player.hunger > 70 && player.health < PLAYER.maxHealth) {
        player.health = Math.min(PLAYER.maxHealth, player.health + PLAYER.regenRate * dt);
      }
    }

    // Movement: face the aim point, walk where the keys say.
    const len = Math.hypot(move.x, move.y);
    const nx = len > 0 ? move.x / len : 0;
    const ny = len > 0 ? move.y / len : 0;
    player.moving = len > 0.2;
    player.vx = nx * PLAYER.speed;
    player.vy = ny * PLAYER.speed;
    if (aim) player.face = aim.x >= player.x ? 1 : -1;
    let nextX = player.x + player.vx * dt;
    let nextY = player.y + player.vy * dt;
    for (const wall of walls) {
      if (!wall.active) continue;
      const wd = distance(nextX, nextY, wall.x, wall.y);
      if (wd < CRAFT.wall.radius + PLAYER.radius) {
        const pushX = (nextX - wall.x) / (wd || 1);
        const pushY = (nextY - wall.y) / (wd || 1);
        nextX = wall.x + pushX * (CRAFT.wall.radius + PLAYER.radius);
        nextY = wall.y + pushY * (CRAFT.wall.radius + PLAYER.radius);
      }
    }
    player.x = clampToWorld(nextX, PLAYER.radius + 4, WORLD.width);
    player.y = clampToWorld(nextY, PLAYER.radius + 4, WORLD.height);

    // The axe: hold to keep swinging at the nearest thing in reach.
    if (player.swingTimer > 0) {
      player.swingTimer -= dt;
      if (player.swingTimer <= 0) events |= resolveSwing();
    }
    if (player.swingCooldown > 0) player.swingCooldown -= dt;
    if (player.hurtTimer > 0) player.hurtTimer -= dt;
    if (act && !state.over) swing();
    if (use && !state.over) events |= useSelectedSlot();

    // Wolves hunt from dusk through the night (and linger a little into dawn).
    if (!harmless && (phase === 'dusk' || phase === 'night' || phase === 'dawn')) {
      for (const wolf of wolves) {
        if (wolf.active) events = stepWolf(wolf, dt, events);
      }
    }

    // Campfires flicker and burn down their fuel (generous: a fire lasts the night).
    for (const fire of fires) {
      if (!fire.active) continue;
      fire.flicker += dt * 9;
      fire.fuel -= dt;
      if (fire.fuel <= 0) fire.active = false;
    }

    // Floating pickup text drifts up and fades.
    for (const floaterItem of floaters) {
      if (!floaterItem.active) continue;
      floaterItem.life += dt;
      floaterItem.y -= 26 * dt;
      if (floaterItem.life >= floaterItem.maxLife) floaterItem.active = false;
    }
    if (state.messageTimer > 0) state.messageTimer -= dt;

    // New resources drift in overnight so the valley never runs dry.
    if (phase === 'night' && Math.floor(state.elapsed) % 20 === 0 && random() < 0.02) {
      const spots = scatter(1, 90, false);
      if (spots.length > 0) {
        const kind = random() < 0.5 ? KIND_TREE : random() < 0.6 ? KIND_BUSH : KIND_ROCK;
        plant(kind, spots[0].x, spots[0].y);
      }
    }
    return events;
  }

  generate();
  return {
    state, reset, step, phaseName, daylight, dayFraction,
    nearestNode, nearestWolf, swing, eatBerries, useSelectedSlot,
    placeCampfire, placeWall, lightTorch,
  };
}
