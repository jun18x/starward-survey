// Seeded chance for STARWARD SURVEY.
//
// A mulberry32 generator: one integer of state, one pure function of it.
// The same seed always deals the same system, so a screenshot scene and any
// ?seed=N flight are reproducible, and the balance test can replay a whole
// expedition leg without the browser.
export function createRng(seed) {
  let state = seed >>> 0;

  function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  return {
    next,
    // A float in [min, max).
    range(min, max) {
      return min + next() * (max - min);
    },
    // An integer in [min, max], both ends included.
    int(min, max) {
      return Math.floor(min + next() * (max - min + 1));
    },
    // One member of a list, uniformly.
    pick(list) {
      return list[Math.floor(next() * list.length)];
    },
    // True with probability p.
    chance(p) {
      return next() < p;
    },
  };
}
