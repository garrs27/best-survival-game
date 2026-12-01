// Keyboard and pointer input for Emberfall. Held keys give a movement vector; one-shot
// presses (build/eat, pause, mute, hotbar) are queued as bit flags and taken once by the
// loop, so a press between two frames is never lost and never counted twice. The mouse
// position is kept in screen pixels and converted to world coordinates by the caller,
// which knows the camera.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_MUTE = 4;
export const ACTION_USE = 8;
export const ACTION_EAT = 16;

const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const MUTE = new Set(['KeyM']);
const USE = new Set(['KeyB']);
const EAT = new Set(['KeyE']);
const SLOTS = new Map([
  ['Digit1', 0], ['Digit2', 1], ['Digit3', 2],
  ['Digit4', 3], ['Digit5', 4], ['Digit6', 5],
  ['Numpad1', 0], ['Numpad2', 1], ['Numpad3', 2],
  ['Numpad4', 3], ['Numpad5', 4], ['Numpad6', 5],
]);

export function createInput(canvas) {
  const keys = { up: false, down: false, left: false, right: false };
  let actions = 0;
  let slotPressed = -1;
  let mouseDown = false;
  let confirmHeld = false;
  let mouseX = 0;
  let mouseY = 0;
  let mouseSeen = false;

  function onKeyDown(event) {
    if (UP.has(event.code)) keys.up = true;
    else if (DOWN.has(event.code)) keys.down = true;
    else if (LEFT.has(event.code)) keys.left = true;
    else if (RIGHT.has(event.code)) keys.right = true;
    else if (CONFIRM.has(event.code)) {
      confirmHeld = true;
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (MUTE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_MUTE;
    } else if (USE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_USE;
    } else if (EAT.has(event.code)) {
      if (!event.repeat) actions |= ACTION_EAT;
    } else if (SLOTS.has(event.code)) {
      if (!event.repeat) slotPressed = SLOTS.get(event.code);
    } else return;
    event.preventDefault();
  }
  function onKeyUp(event) {
    if (UP.has(event.code)) keys.up = false;
    else if (DOWN.has(event.code)) keys.down = false;
    else if (LEFT.has(event.code)) keys.left = false;
    else if (RIGHT.has(event.code)) keys.right = false;
    else if (CONFIRM.has(event.code)) confirmHeld = false;
  }
  function onBlur() {
    keys.up = false; keys.down = false; keys.left = false; keys.right = false;
    mouseDown = false;
    confirmHeld = false;
  }
  function onPointerDown(event) {
    mouseDown = true;
    mouseX = event.clientX;
    mouseY = event.clientY;
    mouseSeen = true;
    actions |= ACTION_CONFIRM;
  }
  function onPointerUp() {
    mouseDown = false;
  }
  function onPointerMove(event) {
    mouseX = event.clientX;
    mouseY = event.clientY;
    mouseSeen = true;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointermove', onPointerMove);

  return {
    /** Movement vector from the held keys, each component -1, 0 or 1. */
    move() {
      return {
        x: (keys.right ? 1 : 0) - (keys.left ? 1 : 0),
        y: (keys.down ? 1 : 0) - (keys.up ? 1 : 0),
      };
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    /** The hotbar slot pressed since the last call, or -1. */
    takeSlot() {
      const taken = slotPressed;
      slotPressed = -1;
      return taken;
    },
    /** True while the gather/attack button (mouse or Space) is held. */
    get acting() {
      return mouseDown || confirmHeld;
    },
    /** Last mouse position in screen pixels, or null before the mouse moves. */
    mouse() {
      return mouseSeen ? { x: mouseX, y: mouseY } : null;
    },
    /** Test hook: pretend a key is held, for scripted play tests. */
    _testSet(key, value) {
      if (key in keys) keys[key] = value;
    },
  };
}
