// A tiny seeded random number generator (mulberry32): the same seed deals the same
// valley, the same wolves and the same shots, which is what makes the scripted
// screenshot scenes repeatable from one run to the next.

export function createRandom(seed) {
  let state = (seed >>> 0) || 0x9e3779b9;
  return function random() {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/** Pick one entry of `list` with the seeded stream. */
export function pick(random, list) {
  return list[Math.floor(random() * list.length)];
}

/** A value in [min, max) from the seeded stream. */
export function range(random, min, max) {
  return min + random() * (max - min);
}
