// The screenshot scenes behind ?shot=day|build|night|dawn. Each one plays the real rules
// forward from a fresh world for a fixed stretch, steered by a simple autopilot (gather
// the nearest resource, build a fire and a wall at dusk, stay near the fire at night and
// swing at any wolf in reach), so the frame is what a short game really looks like and
// the same seed always gives the same frame.
import { CRAFT, PLAYER, STEP, WOLF } from './config.js';
import { EVENT_OVER } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const DAY_SECONDS = 62; // late afternoon sliding into dusk: golden light, wolf at the edge
const BUILD_SECONDS = 66; // dusk: fire lit, wall up, first wolf closing in (clock ~74)
const NIGHT_SECONDS = 82; // deep night: torch lit, wolves circling the fire (clock ~90)
const DAWN_LIMIT_SECONDS = 320; // a whole first night, into the dawn of Day 2

function distance(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

/**
 * One autopilot decision for this step. Returns { move, aim, act, use } for world.step.
 * It only ever presses "use" on the exact step it wants to build or eat, so a failed
 * craft is never spammed.
 */
function autopilot(state, world) {
  const player = state.player;
  const phase = world.phaseName();
  const decision = { move: { x: 0, y: 0 }, aim: { x: player.x + 100, y: player.y }, act: false, use: false };

  // Eat when hungry and there is food.
  if (player.hunger < 45 && state.inventory.berries > 0) {
    state.selectedSlot = 2;
    decision.use = true;
    return decision;
  }

  // At dusk, get the fire and the wall up before anything else: building is instant,
  // so there is no reason to fight first and build later.
  if (phase === 'dusk') {
    const firesLit = state.fires.some((fire) => fire.active);
    if (!firesLit && state.inventory.wood >= CRAFT.campfire.cost.wood && state.inventory.stone >= CRAFT.campfire.cost.stone) {
      state.selectedSlot = 4;
      decision.use = true;
      return decision;
    }
    const wallsUp = state.walls.filter((wall) => wall.active).length;
    if (wallsUp < 1 && state.inventory.wood >= CRAFT.wall.cost.wood) {
      state.selectedSlot = 5;
      decision.use = true;
      return decision;
    }
    if (!player.torchLit && state.inventory.wood >= CRAFT.torch.cost.wood && state.inventory.berries >= CRAFT.torch.cost.berries) {
      state.selectedSlot = 3;
      decision.use = true;
      return decision;
    }
  }

  // A wolf in reach is the priority after the fire is lit: swing at it — but never
  // chase one away from the campfire. A wolf far from the fire is lured in by
  // holding near the light, not by running after it into the dark.
  const wolf = world.nearestWolf(PLAYER.reach + WOLF.radius + 10);
  if (wolf) {
    const fire = state.fires.find((item) => item.active);
    if (fire && Math.hypot(wolf.x - fire.x, wolf.y - fire.y) > 260) {
      decision.aim = { x: fire.x, y: fire.y };
      decision.move = { x: Math.sign(fire.x - player.x), y: Math.sign(fire.y - player.y) };
      return decision;
    }
    decision.aim = { x: wolf.x, y: wolf.y };
    decision.act = true;
    decision.move = { x: Math.sign(wolf.x - player.x), y: Math.sign(wolf.y - player.y) };
    return decision;
  }

  // At night, hold near the campfire; step out only to chase a wolf that is already
  // close to the fire.
  if (phase === 'night' || phase === 'dawn') {
    const fire = state.fires.find((item) => item.active);
    if (fire) {
      const nearWolf = world.nearestWolf(240);
      if (nearWolf && Math.hypot(nearWolf.x - fire.x, nearWolf.y - fire.y) < 260) {
        decision.aim = { x: nearWolf.x, y: nearWolf.y };
        decision.move = { x: Math.sign(nearWolf.x - player.x), y: Math.sign(nearWolf.y - player.y) };
        return decision;
      }
      const d = distance(player.x, player.y, fire.x, fire.y);
      if (d > 90) {
        decision.move = { x: Math.sign(fire.x - player.x), y: Math.sign(fire.y - player.y) };
        decision.aim = { x: fire.x, y: fire.y };
        return decision;
      }
      decision.aim = { x: player.x + player.face * 100, y: player.y };
      return decision;
    }
  }

  // Otherwise gather: walk to the nearest resource in the valley's heart and swing.
  const node = nearestCentralNode(state) || world.nearestNode(1e9);
  if (!node) return decision;
  const nodeRadius = node.kind === 0 ? 26 : node.kind === 1 ? 24 : 22;
  const d = distance(player.x, player.y, node.x, node.y) - nodeRadius;
  decision.aim = { x: node.x, y: node.y };
  if (d <= PLAYER.reach) {
    decision.act = true;
    return decision;
  }
  decision.move = { x: Math.sign(node.x - player.x), y: Math.sign(node.y - player.y) };
  return decision;
}

/**
 * The nearest resource inside the valley's heart (a box the camera can centre on),
 * so staged scenes keep Ash — and the fire, the wall and the wolves around them —
 * in the middle of the frame instead of wandering to a world edge.
 */
function nearestCentralNode(state) {
  let best = null;
  let bestD = Infinity;
  for (const node of state.nodes) {
    if (!node.active) continue;
    if (Math.abs(node.x - 1200) > 550 || Math.abs(node.y - 800) > 380) continue;
    const d = Math.hypot(node.x - state.player.x, node.y - state.player.y);
    if (d < bestD) { bestD = d; best = node; }
  }
  return best;
}
function playForward(world, seconds) {
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    const decision = autopilot(world.state, world);
    const events = world.step(STEP, decision.move, decision.aim, decision.act, decision.use, false);
    if (events & EVENT_OVER) return false;
  }
  return true;
}

/**
 * Set `world` to the named scene (day, build, night or dawn; any other name is the
 * title backdrop) and return the screen to draw over it and the best score to show.
 */
export function stageShot(name, world) {
  world.reset();
  if (name === 'day') {
    playForward(world, DAY_SECONDS);
    return { screen: SCREEN_PLAY, best: world.state.score };
  }
  if (name === 'build') {
    playForward(world, BUILD_SECONDS);
    return { screen: SCREEN_PLAY, best: world.state.score };
  }
  if (name === 'night') {
    playForward(world, NIGHT_SECONDS);
    return { screen: SCREEN_PLAY, best: world.state.score };
  }
  if (name === 'dawn') {
    const startDay = world.state.day;
    for (let i = 0; i < DAWN_LIMIT_SECONDS / STEP; i += 1) {
      const decision = autopilot(world.state, world);
      const events = world.step(STEP, decision.move, decision.aim, decision.act, decision.use, false);
      if (events & EVENT_OVER) break;
      if (world.state.day > startDay && world.phaseName() === 'dawn') break;
    }
    const over = world.state.over;
    return { screen: over ? SCREEN_OVER : SCREEN_PLAY, best: world.state.score };
  }
  // Anything else: the title screen over a valley idling in the morning.
  for (let i = 0; i < 5 / STEP; i += 1) {
    world.step(STEP, { x: 0, y: 0 }, null, false, false, true);
  }
  return { screen: SCREEN_TITLE, best: 0 };
}
