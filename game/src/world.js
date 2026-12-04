// The worlds of STARWARD SURVEY: one home system, fourteen named planets,
// and the galaxy beyond it.
//
// Everything is placed from the seed, so a system is the same on every
// visit: the screenshot scenes, the balance test and a ?seed=N flight all
// meet the same Vesper. Yields are what a harvest takes — fuel from volatile
// ice and gas, ore from rock, O₂ cracked out of water, and at most one data
// core or artifact per world.
import { createRng } from './random.js';

export const WORLD_W = 6600;
export const WORLD_H = 5000;
export const STAR = { x: 1500, y: 2500, r: 120 };
export const BELT_RADIUS = 1560; // measured from the star
export const RADIATION_RADIUS = 760; // hull drains inside this ring

// name, biome, and the flavour a scan reveals.
const PLANET_DEFS = [
  { name: 'CINDER', biome: 'lava', note: 'a lava world veined with glowing fissures' },
  { name: 'ASHFALL', biome: 'barren', note: 'a cratered rock, rich in heavy ore' },
  { name: 'VESPER-3', biome: 'ice', note: 'an ice world over a dark ammonia sea' },
  { name: 'MERIDIAN', biome: 'ocean', note: 'a warm ocean world, storms like continents' },
  { name: 'DUSTVEIL', biome: 'desert', note: 'a desert of red glass dunes' },
  { name: 'THORNFIELD', biome: 'jungle', note: 'a jungle world, spores thick as weather' },
  { name: 'HALCYON', biome: 'gas', note: 'a banded gas giant, scooping weather for fuel' },
  { name: 'OBSIDIAN', biome: 'crystal', note: 'a crystal world that rings when scanned' },
  { name: 'PALE REACH', biome: 'ice', note: 'a pale ice giant at the cold rim' },
  { name: 'THE FOUNDRY', biome: 'ruins', note: 'ruined machines the size of cities' },
  { name: 'SOLACE', biome: 'ocean', note: 'a gentle ocean world, bioluminescent tides' },
  { name: 'GRIMHOLLOW', biome: 'barren', note: 'a hollow world; something echoes inside' },
  { name: 'EMBERWATCH', biome: 'lava', note: 'a young lava world, still being born' },
  { name: 'LASTLIGHT', biome: 'crystal', note: 'a crystal world catching the rim light' },
];

// ---------------------------------------------------------------------------
// The galaxy. Vesper is one system among many: a local sector of the Milky
// Way strung along a route that bends away toward the galactic core.
// Positions are in LIGHT-YEARS on the galactic plane, so every distance the
// game quotes — hop lengths, cruise ranges, the log's milestones — is
// computed from these coordinates and agrees with the galaxy map. Sagittarius
// A*, the galactic centre, lies ~26,000 ly beyond the last marker: a scale
// reference, not a destination. The far frontier — THE FAR SIGNAL — is
// 524 ly out. Each system also carries its star's hue, so far suns do not
// all burn the same colour as Vesper's.
// id, name, gx, gy (ly from Vesper), kind, note, hue (star colour, degrees)
export const SYSTEMS = [
  { id: 0, name: 'VESPER', gx: 0, gy: 0, kind: 'home', note: 'Home. VESPER STATION and the only shipyard.', hue: 38 },
  { id: 1, name: 'CENTAURI REACH', gx: 3.4, gy: 2.8, kind: 'system', note: 'The nearest star. A 4.4 ly first crossing.', hue: 32 },
  { id: 2, name: 'BARNARD EMBER', gx: 7.5, gy: 5.0, kind: 'system', note: 'An old red ember of a star, rich in ore.', hue: 12 },
  { id: 3, name: 'TAU HARBOUR', gx: 15, gy: 9, kind: 'depot', note: 'An automated depot: fuel, air, patching. No shipyard.', hue: 45 },
  { id: 4, name: 'EVENTIDE REACH', gx: 26, gy: 22, kind: 'bh', note: 'A black hole system. EVENTIDE waits here now.', hue: 28 },
  { id: 5, name: 'SABLE EXPANSE', gx: 52, gy: 40, kind: 'system', note: 'Dark, sparse worlds under a dim sun.', hue: 210 },
  { id: 6, name: 'ORRERY DEEP', gx: 105, gy: 78, kind: 'system', note: 'A clockwork system of resonant worlds.', hue: 48 },
  { id: 7, name: 'GALACTIC SHORE', gx: 200, gy: 145, kind: 'depot', note: 'The last depot. Beyond it, the long dark.', hue: 190 },
  { id: 8, name: 'LAST ANCHORAGE', gx: 305, gy: 215, kind: 'system', note: 'Uncharted worlds. No one has filed a survey.', hue: 260 },
  { id: 9, name: 'THE FAR SIGNAL', gx: 410, gy: 285, kind: 'signal', note: 'Something out here is transmitting. 524 ly from home.', hue: 42 },
];

export function systemDistance(a, b) {
  return Math.hypot(a.gx - b.gx, a.gy - b.gy);
}

export function distanceFromVesper(sys) {
  return Math.hypot(sys.gx, sys.gy);
}

// Hand-placed so every screenshot framing has somewhere worth looking; the
// seed still decides radii, yields, hazards and which worlds hide data cores.
const SPOTS = [
  [760, 1560], [2360, 1180], [3050, 2680], [3560, 1560], [2920, 3980],
  [4180, 3080], [4520, 1180], [5080, 2380], [5660, 3680], [3920, 4280],
  [4860, 4280], [5760, 1480], [1150, 3560], [6120, 2680],
];

// One planet's harvestable yield, from its biome.
function rollYield(rng, biome) {
  return {
    fuel: rng.int(0, 26) + (biome === 'ice' || biome === 'gas' ? 22 : 0),
    ore: rng.int(4, 26) + (biome === 'barren' || biome === 'desert' ? 16 : 0),
    // Ice and ocean worlds carry water: cracked and split, it breathes as O₂.
    o2: (biome === 'ice' || biome === 'ocean') ? rng.int(12, 26) : 0,
    data: 0,
  };
}

export function createWorld(seed) {
  const rng = createRng(seed ^ 0x57a2);
  const planets = PLANET_DEFS.map((def, i) => {
    const [x, y] = SPOTS[i];
    return {
      ...def,
      id: i,
      x, y,
      r: rng.range(52, 86),
      hue: rng.range(0, 360),
      spin: rng.range(0, Math.PI * 2),
      ring: def.biome === 'gas',
      hazard: rng.int(1, 5),
      yield: rollYield(rng, def.biome),
      artifact: def.biome === 'ruins',
      scanned: false,
      depleted: false,
      scanT: 0,
    };
  });
  // Six worlds hide data cores — the currency of every serious upgrade.
  for (const id of [2, 5, 6, 9, 12, 13]) planets[id].yield.data = 1;
  // The belt: rocks on a ring around the star, each with a slow drift.
  const asteroids = [];
  for (let i = 0; i < 110; i += 1) {
    const a = rng.range(0, Math.PI * 2);
    const rr = BELT_RADIUS + rng.range(-120, 120);
    asteroids.push({
      x: STAR.x + Math.cos(a) * rr, y: STAR.y + Math.sin(a) * rr,
      r: rng.range(7, 22), a, rr, speed: rng.range(0.004, 0.012) * (rng.chance(0.5) ? 1 : -1),
      spin: rng.range(0, 6), jag: rng.int(5, 8),
    });
  }
  const comets = [];
  for (let i = 0; i < 3; i += 1) {
    comets.push({
      x: rng.range(0, WORLD_W), y: rng.range(0, WORLD_H),
      vx: rng.range(-46, -30), vy: rng.range(18, 34), r: 9,
    });
  }
  // Background stars and nebulae, in three parallax layers.
  const stars = [];
  for (let layer = 0; layer < 3; layer += 1) {
    const count = [240, 150, 80][layer];
    for (let i = 0; i < count; i += 1) {
      stars.push({ x: rng.range(0, WORLD_W), y: rng.range(0, WORLD_H), layer, s: rng.range(0.7, layer === 2 ? 2.6 : 1.7), tw: rng.range(0, 6) });
    }
  }
  const nebulae = [];
  for (let i = 0; i < 9; i += 1) {
    nebulae.push({ x: rng.range(0, WORLD_W), y: rng.range(0, WORLD_H), r: rng.range(420, 980), hue: rng.pick([262, 288, 205, 330, 190]) });
  }
  return {
    planets, asteroids, comets, stars, nebulae,
    systemId: 0,
    starName: 'VESPER',
    starHue: SYSTEMS[0].hue,
    // EVENTIDE has moved out into the dark — it is a destination now, in its
    // own system 61 ly from home, not the end of anything.
    anomaly: null,
    signal: null,
    // VESPER STATION: the expedition's harbour. A great rotating ring with
    // spokes and docking arms; come alongside to take on fuel, air and repairs.
    station: { x: 2080, y: 3380, r: 96, name: 'VESPER STATION', angle: 0.4, depot: false },
  };
}

// ---------------------------------------------------------------------------
// A local system out in the galaxy: a star, a handful of unsurveyed worlds,
// a belt, maybe a depot, maybe a black hole, maybe the signal. Generated
// from the seed and the system's id, so it is the same on every visit.
// Worlds here are the far frontier's fuel, air and ore — the chain home
// depends on them.
const FAR_BIOMES = ['ice', 'ocean', 'barren', 'desert', 'gas', 'jungle', 'crystal', 'lava'];
const NAME_A = ['KARIS', 'VELUNE', 'OSTARA', 'THREN', 'IBAR', 'SOLENNE', 'MIRATH', 'OKTAV', 'RUUN', 'SELENE', 'VARO', 'ITHIL', 'ANMAR', 'ORIN'];
const NAME_B = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];
const FAR_NOTES = {
  lava: 'a young lava world, cracks full of light', barren: 'a cratered rock, heavy with ore',
  ice: 'an ice world; its seas breathe oxygen', ocean: 'an ocean world under slow storms',
  desert: 'a desert of wind-cut glass', jungle: 'a jungle world, green and loud',
  gas: 'a banded gas giant, made for scooping fuel', crystal: 'a crystal world that rings when scanned',
};

export function createSystemWorld(sys, seed) {
  const rng = createRng((seed ^ 0x9e37) + sys.id * 7919);
  const count = sys.kind === 'signal' ? 5 : rng.int(5, 8);
  const planets = [];
  for (let i = 0; i < count; i += 1) {
    const ang = (i / count) * Math.PI * 2 + rng.range(-0.3, 0.3);
    const rad = rng.range(950, 2500);
    const biome = FAR_BIOMES[rng.int(0, FAR_BIOMES.length - 1)];
    planets.push({
      name: `${NAME_A[rng.int(0, NAME_A.length - 1)]} ${NAME_B[i]}`,
      biome, note: FAR_NOTES[biome],
      id: i,
      x: Math.max(300, Math.min(WORLD_W - 300, STAR.x + Math.cos(ang) * rad * 1.25)),
      y: Math.max(300, Math.min(WORLD_H - 300, STAR.y + Math.sin(ang) * rad)),
      r: rng.range(48, 80),
      hue: rng.range(0, 360),
      spin: rng.range(0, Math.PI * 2),
      ring: biome === 'gas',
      hazard: rng.int(1, 5),
      yield: {
        fuel: rng.int(8, 32) + (biome === 'ice' || biome === 'gas' ? 20 : 0),
        ore: rng.int(4, 24) + (biome === 'barren' || biome === 'desert' ? 14 : 0),
        o2: (biome === 'ice' || biome === 'ocean') ? rng.int(28, 44) : 0,
        data: 0,
      },
      artifact: false,
      scanned: false,
      depleted: false,
      scanT: 0,
    });
  }
  // A few far systems hide one more data core for the road.
  if ([2, 5, 6].includes(sys.id)) planets[rng.int(0, count - 1)].yield.data = 1;
  // Every system on the road can sustain a ship that arrives with sense:
  // at least one world whose waters breathe O₂, at least one worth scooping.
  if (!planets.some((p) => p.yield.o2 > 0)) {
    const p = planets[0];
    p.biome = 'ice'; p.note = FAR_NOTES.ice; p.yield.o2 = rng.int(28, 42); p.yield.fuel += 14;
  }
  // Deep systems are air-poor by nature; the road demands at least two
  // worlds that breathe, or no drive tier makes the long legs survivable.
  if (planets.filter((p) => p.yield.o2 > 0).length < 2) {
    const p = planets[count - 2];
    if (p.yield.o2 <= 0) { p.biome = 'ocean'; p.note = FAR_NOTES.ocean; p.yield.o2 = rng.int(28, 42); }
  }
  if (!planets.some((p) => p.yield.fuel >= 25)) {
    const p = planets[count - 1];
    p.biome = 'gas'; p.note = FAR_NOTES.gas; p.ring = true; p.yield.fuel = rng.int(30, 46);
  }
  // The deep road (systems past SABLE) must be provisioned for ~120 ly legs:
  // guarantee system-wide reserves, folded into the richest worlds so the
  // numbers still read as geology rather than a handout.
  if (sys.id >= 5) {
    const totalFuel = planets.reduce((s, p) => s + p.yield.fuel, 0);
    if (totalFuel < 175) {
      const rich = planets.reduce((a, b) => (b.yield.fuel > a.yield.fuel ? b : a));
      rich.yield.fuel += 175 - totalFuel;
    }
    const totalO2 = planets.reduce((s, p) => s + p.yield.o2, 0);
    if (totalO2 < 120) {
      const rich = planets.reduce((a, b) => (b.yield.o2 > a.yield.o2 ? b : a));
      rich.yield.o2 += 120 - totalO2;
    }
  }
  const asteroids = [];
  const rocks = sys.kind === 'signal' ? 40 : 55;
  for (let i = 0; i < rocks; i += 1) {
    const a = rng.range(0, Math.PI * 2);
    const rr = BELT_RADIUS + rng.range(-120, 120);
    asteroids.push({
      x: STAR.x + Math.cos(a) * rr, y: STAR.y + Math.sin(a) * rr,
      r: rng.range(7, 22), a, rr, speed: rng.range(0.004, 0.012) * (rng.chance(0.5) ? 1 : -1),
      spin: rng.range(0, 6), jag: rng.int(5, 8),
    });
  }
  const comets = [];
  for (let i = 0; i < 2; i += 1) {
    comets.push({ x: rng.range(0, WORLD_W), y: rng.range(0, WORLD_H), vx: rng.range(-46, -30), vy: rng.range(18, 34), r: 9 });
  }
  const stars = [];
  for (let layer = 0; layer < 3; layer += 1) {
    const n = [240, 150, 80][layer];
    for (let i = 0; i < n; i += 1) stars.push({ x: rng.range(0, WORLD_W), y: rng.range(0, WORLD_H), layer, s: rng.range(0.7, layer === 2 ? 2.6 : 1.7), tw: rng.range(0, 6) });
  }
  const nebulae = [];
  for (let i = 0; i < 7; i += 1) nebulae.push({ x: rng.range(0, WORLD_W), y: rng.range(0, WORLD_H), r: rng.range(420, 980), hue: rng.pick([262, 288, 205, 330, 190]) });
  return {
    planets, asteroids, comets, stars, nebulae,
    systemId: sys.id,
    starName: sys.name,
    starHue: sys.hue,
    anomaly: sys.kind === 'bh' ? { x: 5400, y: 950, r: 58, disk: 235, name: 'EVENTIDE', scanned: false } : null,
    signal: sys.kind === 'signal' ? { x: 5050, y: 1250, r: 34, name: 'THE FAR SIGNAL' } : null,
    station: sys.kind === 'depot' ? { x: 2100, y: 3300, r: 70, name: `${sys.name} DEPOT`, angle: 0.4, depot: true } : null,
  };
}
