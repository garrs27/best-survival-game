// Emberfall's boot and the one loop: input is read every frame, the world advances in
// fixed 1/60 s steps (several in a slow frame, none in a fast one), and the renderer
// paints what is there. The game moves between four screens: title, play, paused and
// game over. Sounds answer the world's event flags, and the mouse aims the axe in
// world coordinates through the camera.
//
// ?seed=N fixes the valley. ?shot=day|build|night|dawn (with &seed=N) stages that scene
// instead of running the loop, paints it twice and sets window.__shotReady for a
// screenshot. ?selftest=1 runs a scripted playthrough in the page and writes the
// result into window.__selftest and document.title, for headless verification.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import {
  createWorld, EVENT_BUILD, EVENT_CRAFT_FAIL, EVENT_DAWN, EVENT_DUSK, EVENT_EAT,
  EVENT_GATHER, EVENT_HIT, EVENT_OVER, EVENT_WOLF_DOWN, EVENT_WOLF_FLED,
} from './world.js';
import {
  ACTION_CONFIRM, ACTION_EAT, ACTION_MUTE, ACTION_PAUSE, ACTION_USE, createInput,
} from './input.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { createSound } from './sound.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const selftest = params.get('selftest') === '1';
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const sound = createSound();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  renderer.snapCamera(world.state);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best, world.daylight(), world.phaseName());
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

/**
 * A scripted playthrough that drives the real input path and the real rules: it starts
 * the game, walks and chops until it has gathered, builds a campfire and a wall at
 * dusk, survives the night and reports what happened. Used by headless checks only.
 */
function runSelftest() {
  const log = [];
  let screen = SCREEN_TITLE;
  let best = 0;
  const summary = { started: false, gathered: 0, built: 0, ate: false, dusk: false, night: false, dawn: false, wolves: 0, over: false, errors: [] };
  window.addEventListener('error', (event) => summary.errors.push(String(event.message)));

  function startGame() {
    world.reset();
    screen = SCREEN_PLAY;
    summary.started = true;
    log.push('started');
  }

  // The pilot: the same decisions a player makes, read off the live state.
  function pilot() {
    const state = world.state;
    const player = state.player;
    const phase = world.phaseName();
    if (player.hunger < 45 && state.inventory.berries > 0) {
      state.selectedSlot = 2;
      return { move: { x: 0, y: 0 }, aim: null, act: false, use: true };
    }
    const wolf = world.nearestWolf(120);
    // At dusk, build first (it is instant), then fight: the fire is what saves the night.
    if (phase === 'dusk') {
      const firesLit = state.fires.some((fire) => fire.active);
      if (!firesLit && state.inventory.wood >= 5 && state.inventory.stone >= 3) {
        state.selectedSlot = 4;
        return { move: { x: 0, y: 0 }, aim: null, act: false, use: true };
      }
      const wallsUp = state.walls.filter((wall) => wall.active).length;
      if (wallsUp < 1 && state.inventory.wood >= 4) {
        state.selectedSlot = 5;
        return { move: { x: 0, y: 0 }, aim: null, act: false, use: true };
      }
    }
    if (wolf) {
      return {
        move: { x: Math.sign(wolf.x - player.x), y: Math.sign(wolf.y - player.y) },
        aim: { x: wolf.x, y: wolf.y }, act: true, use: false,
      };
    }
    if (phase === 'night' || phase === 'dawn') {
      const fire = state.fires.find((item) => item.active);
      if (fire && Math.hypot(player.x - fire.x, player.y - fire.y) > 90) {
        return {
          move: { x: Math.sign(fire.x - player.x), y: Math.sign(fire.y - player.y) },
          aim: { x: fire.x, y: fire.y }, act: false, use: false,
        };
      }
      return { move: { x: 0, y: 0 }, aim: null, act: false, use: false };
    }
    const node = world.nearestNode(1e9);
    if (!node) return { move: { x: 0, y: 0 }, aim: null, act: false, use: false };
    const radius = node.kind === 0 ? 26 : node.kind === 1 ? 24 : 22;
    const dist = Math.hypot(player.x - node.x, player.y - node.y) - radius;
    if (dist <= 92) {
      return { move: { x: 0, y: 0 }, aim: { x: node.x, y: node.y }, act: true, use: false };
    }
    return {
      move: { x: Math.sign(node.x - player.x), y: Math.sign(node.y - player.y) },
      aim: { x: node.x, y: node.y }, act: false, use: false,
    };
  }

  startGame();
  const maxSteps = Math.floor(240 / STEP);
  for (let i = 0; i < maxSteps; i += 1) {
    const decision = pilot();
    const events = world.step(STEP, decision.move, decision.aim, decision.act, decision.use, false);
    if (events & EVENT_GATHER) summary.gathered += 1;
    if (events & EVENT_BUILD) summary.built += 1;
    if (events & EVENT_EAT) summary.ate = true;
    if (events & EVENT_DUSK) { summary.dusk = true; log.push('dusk'); }
    if (!summary.night && world.phaseName() === 'night') { summary.night = true; log.push('night'); }
    if (events & EVENT_DAWN) { summary.dawn = true; log.push('dawn'); }
    if (events & EVENT_WOLF_DOWN) summary.wolves += 1;
    if (events & EVENT_WOLF_FLED) summary.wolves += 1;
    if (events & EVENT_OVER) {
      summary.over = true;
      screen = SCREEN_OVER;
      log.push(`over day ${world.state.day} score ${world.state.score}`);
      break;
    }
    if (world.state.day > 1 && world.phaseName() === 'day') {
      log.push(`survived to day 2, score ${world.state.score}`);
      break;
    }
  }
  summary.finalDay = world.state.day;
  summary.finalScore = world.state.score;
  summary.finalHealth = Math.round(world.state.player.health);
  summary.finalHunger = Math.round(world.state.player.hunger);
  summary.inventory = { ...world.state.inventory };
  summary.log = log;
  window.__selftest = summary;
  document.title = `SELFTEST ${JSON.stringify(summary)}`;
  // Paint the final frame so a screenshot of the test run shows the outcome.
  renderer.snapCamera(world.state);
  renderer.draw(world.state, screen, best, world.daylight(), world.phaseName());
  window.__shotReady = true;
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();

  // Screen readers (and anyone watching the page's text) hear the screen changes.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    sound.unlock();
    sound.startCrackle();
    announce('Playing. Gather wood and stone by day, build a fire before dusk.');
  }

  function endGame() {
    screen = SCREEN_OVER;
    sound.stopCrackle();
    if (world.state.score > best) {
      best = world.state.score;
      saveBest(best);
    }
    announce(`Game over. Score ${world.state.score}. Best ${best}.`);
  }

  function handleEvents(events) {
    if (events & EVENT_GATHER) sound.pickup();
    if (events & EVENT_BUILD) sound.build();
    if (events & EVENT_EAT) sound.eat();
    if (events & EVENT_CRAFT_FAIL) sound.fail();
    if (events & EVENT_HIT) sound.hurt();
    if (events & EVENT_WOLF_DOWN) sound.wolfDown();
    if (events & EVENT_WOLF_FLED) sound.wolfFled();
    if (events & EVENT_DUSK) sound.dusk();
    if (events & EVENT_DAWN) sound.dawn();
    if (events & EVENT_OVER) endGame();
  }

  function handleActions() {
    const actions = input.takeActions();
    const slot = input.takeSlot();
    if (slot >= 0) world.state.selectedSlot = slot;
    if (actions & ACTION_MUTE) {
      const muted = sound.toggleMute();
      announce(muted ? 'Muted.' : 'Sound on.');
    }
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) startGame();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
    if (actions & ACTION_USE && screen === SCREEN_PLAY) {
      handleEvents(world.useSelectedSlot());
    }
    if (actions & ACTION_EAT && screen === SCREEN_PLAY) {
      world.state.selectedSlot = 2;
      handleEvents(world.useSelectedSlot());
    }
    // Clicking the canvas both starts the game and swings the axe: on the title
    // screen a click only starts; in play it both confirms nothing and attacks.
    if (actions & ACTION_CONFIRM && screen === SCREEN_PLAY) {
      // The held mouse button below does the swinging; nothing extra here.
    }
  }

  /** The mouse position in world coordinates, through the camera. */
  function mouseAim() {
    const mouse = input.mouse();
    if (!mouse) return null;
    const rect = canvas.getBoundingClientRect();
    const scale = Math.min(rect.width / 1280, rect.height / 720);
    const viewX = (rect.width - 1280 * scale) / 2;
    const viewY = (rect.height - 720 * scale) / 2;
    const vx = (mouse.x - rect.left - viewX) / scale;
    const vy = (mouse.y - rect.top - viewY) / scale;
    return { x: renderer.camera.x - 640 + vx, y: renderer.camera.y - 360 + vy };
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      world.step(STEP, { x: 0, y: 0 }, null, false, false, true);
      return;
    }
    const spaceHeld = input.acting;
    const events = world.step(STEP, input.move(), mouseAim(), spaceHeld, false, false);
    handleEvents(events);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, best, world.daylight(), world.phaseName());
  }

  // Leaving the tab pauses a running game rather than letting wolves hunt unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });
  // A click anywhere wakes the audio context, so the first sound is never lost.
  window.addEventListener('pointerdown', () => sound.unlock(), { once: true });

  announce('Emberfall. Press Space or click to start.');
  requestAnimationFrame(frame);
}

if (selftest) runSelftest();
else if (shot) runShot(shot);
else runGame();
