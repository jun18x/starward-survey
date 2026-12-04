// Starward Survey — the long way out.
//
// KESTREL starts as a chemical survey ship that cannot cross even the
// 4.4 light-years to the nearest star. The loop that changes that: explore,
// haul ore and data cores home, EXPAND VESPER STATION module by module,
// UPGRADE the ship's drive tier by tier — and each tier opens legs the last
// one could not survive, system by system, out to THE FAR SIGNAL, 524
// light-years from home. The discovery log records everything; it is the
// expedition's memory.
import {
  createWorld, createSystemWorld, SYSTEMS, systemDistance, distanceFromVesper,
  WORLD_W, WORLD_H, STAR, RADIATION_RADIUS,
} from './world.js';

export const FUEL_MAX = 100; // base tank; AUX TANKS raise game.fuelMax
const SCAN_RANGE = 150;
const HARVEST_RANGE = 105;
const SCAN_SECONDS = 2.4;
const SCAN_COST = 3;
const HIT_COOLDOWN = 0.9; // seconds of grace after a belt strike
const RAD_WARN_EVERY = 6; // seconds between radiation warnings in the log

// Drive tiers. In-system: accel / burn per second / speed cap. Between the
// stars: cruiseBurn and cruiseO2 are spent PER LIGHT-YEAR, cruiseSpeed is
// ly per second. The numbers are the game's real gate: a stock CHEMICAL
// drive holds 100/30 ≈ 3.3 ly of cruise fuel — less than the 4.4 ly to
// Centauri Reach. ION reaches ~18 ly, PLASMA ~62, FUSION ~118, and the long
// 126 ly legs of the far chain need FUSION + AUX TANKS (~176 ly).
export const ENGINES = [
  { name: 'CHEMICAL', accel: 120, burn: 2.2, cap: 250, cruiseBurn: 30, cruiseO2: 6.0, cruiseSpeed: 0.35 },
  { name: 'ION DRIVE', accel: 170, burn: 2.0, cap: 380, cruiseBurn: 5.5, cruiseO2: 2.2, cruiseSpeed: 0.9 },
  { name: 'PLASMA DRIVE', accel: 230, burn: 1.45, cap: 460, cruiseBurn: 1.6, cruiseO2: 1.2, cruiseSpeed: 2.2 },
  { name: 'FUSION LATTICE', accel: 290, burn: 1.1, cap: 560, cruiseBurn: 0.85, cruiseO2: 0.64, cruiseSpeed: 4.5 },
];

// How far this ship, today, can cruise and still breathe at the far end:
// the tighter of the fuel limit and the air limit, in light-years.
export function cruiseRange(game) {
  const e = ENGINES[game.engineTier];
  return Math.min(game.fuelMax / e.cruiseBurn, game.o2Max / e.cruiseO2);
}

// Everything the station can build, in panel order. Modules change the
// station's drawn shape; drive and tank items change the ship. Costs are ore
// and data cores, hauled home from the worlds.
export const BUYABLES = [
  { id: 'refinery', kind: 'module', name: 'REFINERY', cost: { ore: 25, cores: 0 }, requires: null, desc: 'Fuel harvest +50% · station fuel flow ×2' },
  { id: 'solar', kind: 'module', name: 'SOLAR WING', cost: { ore: 20, cores: 0 }, requires: null, desc: 'Station power — unlocks LAB & high-tier builds' },
  { id: 'garden', kind: 'module', name: 'O₂ SCRUBBER GARDEN', cost: { ore: 30, cores: 1 }, requires: 'solar', desc: 'Ship O₂ capacity +40 · station air flow ×2' },
  { id: 'bay', kind: 'module', name: 'CONSTRUCTION BAY', cost: { ore: 35, cores: 1 }, requires: null, desc: 'The shipyard — required for drive & tank work' },
  { id: 'lab', kind: 'module', name: 'SCIENCE LAB', cost: { ore: 30, cores: 1 }, requires: 'solar', desc: 'Scan range 150→250 · scan time 2.4s→1.5s' },
  { id: 'engine_ion', kind: 'ship', name: 'ION DRIVE', cost: { ore: 30, cores: 1 }, requires: 'bay', desc: 'Tier 2 drive — cruise range ~18 ly' },
  { id: 'engine_plasma', kind: 'ship', name: 'PLASMA DRIVE', cost: { ore: 45, cores: 1 }, requires: 'engine_ion', desc: 'Tier 3 drive — cruise range ~62 ly' },
  { id: 'engine_fusion', kind: 'ship', name: 'FUSION LATTICE', cost: { ore: 55, cores: 2 }, requires: 'engine_plasma', desc: 'Tier 4 drive — cruise range ~118 ly' },
  { id: 'tanks', kind: 'ship', name: 'AUX TANKS', cost: { ore: 25, cores: 0 }, requires: 'bay', desc: 'Fuel capacity 100→150 · O₂ capacity +20' },
];

const ENGINE_TIER_OF = { engine_ion: 1, engine_plasma: 2, engine_fusion: 3 };

export function itemOwned(game, id) {
  if (id.startsWith('engine_')) return game.engineTier >= ENGINE_TIER_OF[id];
  if (id === 'tanks') return game.tanks;
  return !!game.modules[id];
}

export function buyItem(game, id) {
  const item = BUYABLES.find((b) => b.id === id);
  if (!item || itemOwned(game, id)) return false;
  if (item.requires && !itemOwned(game, item.requires)) return false;
  if (game.ore < item.cost.ore || game.data < item.cost.cores) return false;
  game.ore -= item.cost.ore;
  game.data -= item.cost.cores;
  if (item.kind === 'module') game.modules[id] = true;
  else if (id === 'tanks') { game.tanks = true; game.fuelMax += 50; game.o2Max += 20; }
  else game.engineTier = ENGINE_TIER_OF[id];
  if (id === 'garden') game.o2Max += 40;
  logLine(game, `CONSTRUCTED — ${item.name}. ${item.desc}.`);
  if (item.kind === 'module') logLine(game, 'VESPER STATION grows. From the dock, you can see the new silhouette.');
  banner(game, `${item.name} ONLINE`, 3.4);
  game.audio?.discovered();
  return true;
}

export function createGame(seed, audio) {
  const world = createWorld(seed);
  const game = {
    seed,
    world,
    worlds: { 0: world },
    audio,
    phase: 'title', // title | flying | won | lost
    loseReason: '',
    time: 0,
    ship: { x: 2080, y: 3060, vx: 0, vy: 0, angle: -Math.PI / 2, thrusting: false },
    fuel: 88,
    fuelMax: 100,
    oxygen: 84,
    o2Max: 100,
    oxygenT: 0,
    o2Warned: false,
    docked: false,
    dockLogged: false,
    hull: 100,
    hitT: 0, // grace after a belt strike — one rock, one hit
    radWarnT: 0, // throttle for the radiation warning in the log
    ore: 0,
    data: 0,
    artifacts: 0,
    catalog: 0,
    // Progression: station modules, drive tier, tanks, and the road out.
    modules: { refinery: false, solar: false, garden: false, bay: false, lab: false },
    engineTier: 0,
    tanks: false,
    systemId: 0,
    visited: [0],
    totalLy: 0,
    milestones: [],
    cruise: null, // { to, from, total, done }
    mapOpen: false,
    mapSel: 1,
    signalT: 0,
    anomalyT: 0,
    scanning: null,
    harvestT: 0,
    near: null,
    inRadiation: false,
    deepWarned: false,
    strandedT: 0,
    banner: '',
    bannerT: 0,
    shake: 0,
    particles: [],
    log: [],
    logSeq: 0,
  };
  logLine(game, 'Expedition begun — undocked from VESPER STATION.');
  logLine(game, 'The FAR SIGNAL is transmitting, 524 ly out toward the galactic core. Sagittarius A* lies 26,000 ly beyond it.');
  logLine(game, 'This ship cannot cross even the 4.4 ly to Centauri Reach. Build the station, build the drive — then go.');
  return game;
}

export function logLine(game, text) {
  game.logSeq += 1;
  game.log.push({ seq: game.logSeq, t: game.time, text });
  if (game.log.length > 40) game.log.shift();
}

function banner(game, text, seconds = 3.2) {
  game.banner = text;
  game.bannerT = seconds;
}

function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }

export function currentSystem(game) { return SYSTEMS[game.systemId]; }

export function modulesBuilt(game) { return Object.values(game.modules).filter(Boolean).length; }

// The mission, in three phases. The objective is always the next true thing.
export function currentObjective(game) {
  if (game.phase === 'won') return { phase: 3, title: 'EXPEDITION COMPLETE', text: 'The Far Signal has been answered.' };
  if (modulesBuilt(game) === 0) return { phase: 1, title: 'PHASE 1 — SURVEY & STOCKPILE', text: 'Harvest ORE and DATA CORES, then dock at VESPER STATION and build a module (keys 1–9).' };
  if (!game.modules.bay) return { phase: 2, title: 'PHASE 2 — EXPAND & UPGRADE', text: 'Build the CONSTRUCTION BAY at Vesper Station — drive work needs a shipyard.' };
  if (game.engineTier < 1) return { phase: 2, title: 'PHASE 2 — EXPAND & UPGRADE', text: 'Fit the ION DRIVE at Vesper Station. Then G — galaxy map, and cross 4.4 ly to CENTAURI REACH.' };
  if (!game.visited.includes(1)) return { phase: 2, title: 'PHASE 2 — FIRST CROSSING', text: 'Open the galaxy map (G) and cruise 4.4 ly to CENTAURI REACH.' };
  if (game.engineTier < 3 || !game.tanks) return { phase: 2, title: 'PHASE 2 — EXPAND & UPGRADE', text: 'The long legs need the FUSION LATTICE and AUX TANKS. Hop outward, harvest, haul home, build.' };
  if (game.systemId !== 9) return { phase: 3, title: 'PHASE 3 — THE FAR PUSH', text: 'Hop the chain — depots at TAU HARBOUR and GALACTIC SHORE — to THE FAR SIGNAL, 524 ly out.' };
  return { phase: 3, title: 'PHASE 3 — THE FAR PUSH', text: 'Hold E at the beacon — answer THE FAR SIGNAL.' };
}

export function zoneName(game) {
  const d = dist(game.ship, STAR);
  if (d < RADIATION_RADIUS) return 'RADIATION RING';
  if (d < 1400) return 'INNER SYSTEM';
  if (d < 1900) return 'THE BELT';
  return 'OUTER SYSTEM';
}

// --- galaxy map & construction panel geometry (shared with the renderer) ---
function viewW() { return typeof innerWidth === 'number' ? innerWidth : 1280; }
function viewH() { return typeof innerHeight === 'number' ? innerHeight : 720; }

export function panelLayout() {
  const w = viewW();
  const x = w - 452; const y = 138; const pw = 436; const headerH = 40; const rowH = 35;
  const rows = BUYABLES.map((b, i) => ({ id: b.id, x, y: y + headerH + i * rowH, w: pw, h: rowH }));
  return { x, y, w: pw, h: headerH + rows.length * rowH + 8, headerH, rowH, rows };
}

export function galaxyLayout() {
  const w = viewW(); const h = viewH();
  const x = 56; const y = 104; const pw = w - 112; const ph = h - 216;
  const px = (gx) => x + ((gx + 30) / 490) * pw;
  const py = (gy) => y + ph - ((gy + 40) / 370) * ph;
  const markers = SYSTEMS.map((s) => ({ id: s.id, x: px(s.gx), y: py(s.gy) }));
  const scale = pw / 490; // px per ly
  const engage = { x: w / 2 - 140, y: h - 88, w: 280, h: 42 };
  return { x, y, w: pw, h: ph, markers, scale, engage };
}

export function startCruise(game, targetId) {
  if (game.cruise || targetId === game.systemId || game.phase !== 'flying') return false;
  const from = currentSystem(game);
  const to = SYSTEMS[targetId];
  const total = systemDistance(from, to);
  const e = ENGINES[game.engineTier];
  game.cruise = { to: targetId, from: game.systemId, total, done: 0 };
  game.mapOpen = false;
  game.docked = false; // undock cleanly — a stale dock flag must not survive the jump
  game.scanning = null;
  logLine(game, `CRUISE ENGAGED — ${to.name}, ${total.toFixed(1)} ly. ${e.name} burning ${e.cruiseBurn} fuel and ${e.cruiseO2} O₂ per light-year.`);
  if (game.fuel < total * e.cruiseBurn) logLine(game, 'WARNING — the tanks do not hold the fuel for this leg. The dark is patient.');
  if (game.oxygen < total * e.cruiseO2) logLine(game, 'WARNING — the air does not last this leg at present capacity.');
  banner(game, `CRUISE — ${to.name} · ${total.toFixed(1)} LY`, 3.4);
  return true;
}

function arrive(game) {
  const { to } = game.cruise;
  const sys = SYSTEMS[to];
  game.cruise = null;
  game.systemId = to;
  if (!game.worlds[to]) game.worlds[to] = to === 0 ? createWorld(game.seed) : createSystemWorld(sys, game.seed);
  game.world = game.worlds[to];
  game.ship.x = 520; game.ship.y = WORLD_H / 2;
  game.ship.vx = 0; game.ship.vy = 0;
  game.ship.angle = 0;
  if (!game.visited.includes(to)) game.visited.push(to);
  logLine(game, `ARRIVAL — ${sys.name}, ${distanceFromVesper(sys).toFixed(1)} ly from Vesper. ${sys.note}`);
  banner(game, `ARRIVAL — ${sys.name}`, 3.6);
  game.audio?.discovered();
}

function updateCruise(game, dt) {
  const c = game.cruise;
  const e = ENGINES[game.engineTier];
  const rate = e.cruiseSpeed * (1 + 1.5 * (c.done / c.total));
  const dLy = Math.min(rate * dt, c.total - c.done);
  c.done += dLy;
  game.totalLy += dLy;
  game.fuel = Math.max(0, game.fuel - e.cruiseBurn * dLy);
  game.oxygen = Math.max(0, game.oxygen - e.cruiseO2 * dLy);
  for (const m of [10, 50, 100, 250, 500]) {
    if (game.totalLy >= m && !game.milestones.includes(m)) {
      game.milestones.push(m);
      logLine(game, `Crossed ${m} ly from Vesper. The home star is a bright point astern now.`);
    }
  }
  if (game.fuel <= 0 && c.done < c.total) {
    game.phase = 'lost';
    game.loseReason = `The tanks ran dry ${Math.max(0, c.total - c.done).toFixed(1)} light-years from anywhere. KESTREL cruises on, dark and silent, at a fraction of light — forever, give or take.`;
    game.audio?.lost();
    return;
  }
  if (game.oxygen <= 0) {
    game.oxygenT += dt;
    if (game.oxygenT > 10) {
      game.phase = 'lost';
      game.loseReason = 'The air gave out between the stars, where no rescue has ever flown. The log\u2019s last entry is a single, careful breath.';
      game.audio?.lost();
      return;
    }
  } else game.oxygenT = 0;
  if (c.done >= c.total) arrive(game);
}

function nearestPlanet(game, extra) {
  let best = null; let bestD = Infinity;
  for (const p of game.world.planets) {
    const d = dist(game.ship, p) - p.r;
    if (d < bestD) { bestD = d; best = p; }
  }
  return bestD <= extra ? best : null;
}

function scanRange(game) { return game.modules.lab ? 250 : SCAN_RANGE; }

// The scan takes this long, in seconds — the renderer draws its progress
// ring from the same number, so the ring and the scan always agree.
export function scanSeconds(game) { return game.modules.lab ? 1.5 : SCAN_SECONDS; }

function finishScan(game, planet) {
  planet.scanned = true;
  planet.scanT = 0;
  game.catalog += 1;
  const y = planet.yield;
  const parts = [];
  if (y.fuel) parts.push(`fuel +${Math.round(y.fuel)}`);
  if (y.o2) parts.push(`O₂ from its waters +${Math.round(y.o2)}`);
  if (y.ore) parts.push(`ore +${Math.round(y.ore)}`);
  if (y.data) parts.push('a DATA CORE sleeps here');
  if (planet.artifact) parts.push('an ARTIFACT signature');
  logLine(game, `Scanned ${planet.name} — ${planet.note}.`);
  logLine(game, `  Survey: ${parts.length ? parts.join(', ') : 'nothing to harvest'} · hazard ${planet.hazard}/5.`);
  banner(game, `CATALOGUED — ${planet.name}`);
  game.audio?.discovered();
}

function harvest(game, planet, dt) {
  const y = planet.yield;
  const rate = dt * 3.2;
  let took = false;
  if (y.fuel > 0 && game.fuel < game.fuelMax) {
    const n = Math.min(y.fuel, rate * (game.modules.refinery ? 1.5 : 1), game.fuelMax - game.fuel);
    y.fuel -= n; game.fuel += n; took = true;
  }
  if (y.ore > 0) {
    const n = Math.min(y.ore, rate * 0.8);
    y.ore -= n; game.ore += n; took = true;
  }
  if (y.o2 > 0 && game.oxygen < game.o2Max) {
    const n = Math.min(y.o2, rate * 1.1, game.o2Max - game.oxygen);
    y.o2 -= n; game.oxygen += n; took = true;
  }
  game.harvestT += dt;
  if (game.harvestT > 0.24) { game.harvestT = 0; game.audio?.harvestTick(); }
  if (y.data > 0) {
    y.data = 0; game.data += 1; took = true;
    logLine(game, `DATA CORE recovered from ${planet.name} (${game.data} in the hold).`);
    banner(game, 'DATA CORE RECOVERED');
    game.audio?.discovered();
  }
  if (planet.artifact) {
    planet.artifact = false; game.artifacts += 1; took = true;
    logLine(game, 'ARTIFACT recovered: a foundry key, still warm after ten thousand years.');
    banner(game, 'ARTIFACT RECOVERED');
    game.audio?.artifact();
  }
  if (y.fuel <= 0.01 && y.ore <= 0.01 && y.o2 <= 0.01 && y.data === 0 && !planet.artifact && !planet.depleted) {
    planet.depleted = true;
    logLine(game, `${planet.name} harvested dry.`);
  }
  return took;
}

function handlePanelKeys(game, input) {
  BUYABLES.forEach((b, i) => {
    if (input.tapped(`Digit${i + 1}`)) buyItem(game, b.id);
  });
}

function handleClicks(game, input) {
  const clicks = input.clicks ?? [];
  while (clicks.length) {
    const c = clicks.shift();
    if (game.mapOpen) {
      const L = galaxyLayout();
      // Neighbouring systems sit close together on the sector plot — a click
      // chooses the NEAREST marker, never whichever happens to be drawn last.
      let best = null; let bestD = 18;
      for (const m of L.markers) {
        const d = Math.hypot(c.x - m.x, c.y - m.y);
        if (d < bestD) { bestD = d; best = m.id; }
      }
      if (best !== null) game.mapSel = best;
      const b = L.engage;
      if (c.x >= b.x && c.x <= b.x + b.w && c.y >= b.y && c.y <= b.y + b.h) startCruise(game, game.mapSel);
    } else if (game.docked && game.world.systemId === 0) {
      const L = panelLayout();
      for (const r of L.rows) {
        if (c.x >= r.x && c.x <= r.x + r.w && c.y >= r.y && c.y <= r.y + r.h) buyItem(game, r.id);
      }
    }
  }
}

// --- steering & thrust (keyboard, or hold the mouse to burn toward it) ---
function steerShip(game, dt, input) {
  const { ship } = game;
  const eng = ENGINES[game.engineTier];
  const cam = game.camera ?? { x: ship.x, y: ship.y };
  let wantThrust = false;
  if (input.down('KeyA', 'ArrowLeft')) ship.angle -= 3.4 * dt;
  if (input.down('KeyD', 'ArrowRight')) ship.angle += 3.4 * dt;
  if (input.mouse.down) {
    const wx = cam.x + (input.mouse.x - viewW() / 2);
    const wy = cam.y + (input.mouse.y - viewH() / 2);
    const target = Math.atan2(wy - ship.y, wx - ship.x);
    let diff = target - ship.angle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    ship.angle += Math.max(-3.4 * dt, Math.min(3.4 * dt, diff));
    wantThrust = Math.abs(diff) < 0.6;
  }
  if (input.down('KeyW', 'ArrowUp')) wantThrust = true;
  const braking = input.down('KeyS', 'ArrowDown');
  ship.thrusting = wantThrust && game.fuel > 0;
  if (ship.thrusting) {
    ship.vx += Math.cos(ship.angle) * eng.accel * dt;
    ship.vy += Math.sin(ship.angle) * eng.accel * dt;
    game.fuel = Math.max(0, game.fuel - eng.burn * dt);
    spawnParticles(game, 2);
  }
  if (braking) { ship.vx *= Math.pow(0.12, dt); ship.vy *= Math.pow(0.12, dt); }
  ship.vx *= Math.pow(0.55, dt); ship.vy *= Math.pow(0.55, dt);
  const speed = Math.hypot(ship.vx, ship.vy);
  if (speed > eng.cap) { ship.vx *= eng.cap / speed; ship.vy *= eng.cap / speed; }
  ship.x += ship.vx * dt; ship.y += ship.vy * dt;
  ship.x = Math.max(30, Math.min(WORLD_W - 30, ship.x));
  ship.y = Math.max(30, Math.min(WORLD_H - 30, ship.y));
  game.audio?.thrust(ship.thrusting);
}

// --- the star's radiation ring, the belt rocks, and the drifting comets ---
function applyHazards(game, dt) {
  const { ship, world } = game;
  if (game.hitT > 0) game.hitT -= dt;
  const starD = dist(ship, STAR);
  game.inRadiation = starD < RADIATION_RADIUS;
  if (game.inRadiation) {
    game.hull -= 3.0 * dt;
    // One warning per stretch in the ring, not one per frame: the log is
    // the expedition's memory, not a spam channel.
    game.radWarnT -= dt;
    if (game.radWarnT <= 0) {
      game.radWarnT = RAD_WARN_EVERY;
      logLine(game, 'WARNING — radiation. Hull is cooking.');
    }
  }
  game.audio?.alarm(game.inRadiation && game.phase === 'flying');
  for (const a of world.asteroids) {
    a.a += a.speed * dt;
    a.x = STAR.x + Math.cos(a.a) * a.rr;
    a.y = STAR.y + Math.sin(a.a) * a.rr;
    if (game.hitT <= 0 && dist(ship, a) < a.r + 13) {
      game.hitT = HIT_COOLDOWN;
      game.hull -= 9;
      game.shake = 1;
      const push = Math.atan2(ship.y - a.y, ship.x - a.x);
      ship.vx = Math.cos(push) * 190; ship.vy = Math.sin(push) * 190;
      logLine(game, 'Hull strike on a belt rock. Careful in there.');
      game.audio?.bump();
    }
  }
  for (const c of world.comets) {
    c.x += c.vx * dt; c.y += c.vy * dt;
    if (c.x < -80) { c.x = WORLD_W + 80; c.y = Math.random() * WORLD_H; }
    if (c.y > WORLD_H + 80) c.y = -80;
  }
}

// --- interaction: scan, then harvest, at the nearest world ---
function updateSurvey(game, dt, input) {
  const near = nearestPlanet(game, scanRange(game));
  game.near = near;
  const interacting = input.down('KeyE', 'Space');
  if (game.scanning) {
    const p = game.scanning;
    if (!interacting || dist(game.ship, p) - p.r > scanRange(game)) {
      game.scanning = null; p.scanT = 0;
    } else {
      p.scanT += dt;
      if (Math.random() < dt * 6) game.audio?.scanPing(p.scanT / scanSeconds(game));
      if (p.scanT >= scanSeconds(game)) { game.scanning = null; finishScan(game, p); }
    }
  } else if (interacting && near) {
    if (!near.scanned) {
      if (game.fuel >= SCAN_COST) {
        game.fuel -= SCAN_COST;
        game.scanning = near; near.scanT = 0;
      }
    } else {
      harvest(game, near, dt);
    }
  }
  // EVENTIDE: survey the black hole itself (far systems only).
  const an = game.world.anomaly;
  if (an && !an.scanned) {
    if (interacting && dist(game.ship, an) < an.r + 170) {
      game.anomalyT += dt;
      if (game.anomalyT >= 3) {
        an.scanned = true;
        game.data += 1; game.artifacts += 1;
        logLine(game, 'EVENTIDE surveyed from a respectful distance. The disk\u2019s light writes a DATA CORE and something older into the hold.');
        banner(game, 'EVENTIDE SURVEYED — CORE + ARTIFACT', 4);
        game.audio?.fanfare();
      }
    } else game.anomalyT = 0;
  }
  // THE FAR SIGNAL: the end of the road.
  const sig = game.world.signal;
  if (sig) {
    if (interacting && dist(game.ship, sig) < sig.r + 130) {
      game.signalT += dt;
      if (game.signalT >= 5) {
        game.phase = 'won';
        logLine(game, 'THE FAR SIGNAL resolves: a colony beacon, still calling a home that never answered — until now. 524 light-years. You came.');
        game.audio?.fanfare(); game.audio?.alarm(false); game.audio?.thrust(false);
      }
    } else game.signalT = 0;
  }
}

// --- life support: air is spent by living, faster by burning and scanning ---
function updateLifeSupport(game, dt) {
  const { ship } = game;
  let o2Rate = 0.5;
  if (ship.thrusting) o2Rate = 1.0;
  if (game.scanning) o2Rate = 1.7;
  game.oxygen = Math.max(0, game.oxygen - o2Rate * dt);
  if (game.oxygen < 25 && !game.o2Warned) {
    game.o2Warned = true;
    logLine(game, 'O₂ LOW — find ice, water, or a harbour.');
    banner(game, 'O₂ LOW', 2.6);
  }
  if (game.oxygen > 40) game.o2Warned = false;
  if (game.oxygen <= 0) {
    game.oxygenT += dt;
    if (Math.random() < dt * 1.4) logLine(game, 'EMERGENCY — the air is gone. Minutes left.');
    if (game.oxygenT > 14) {
      game.phase = 'lost';
      game.loseReason = 'The air ran out far from harbour. The log\u2019s last entry is a single, careful breath.';
      game.audio?.lost(); game.audio?.alarm(false); game.audio?.thrust(false);
    }
  } else game.oxygenT = 0;
}

// --- harbours: VESPER STATION builds; depots only refuel ---
function updateDocking(game, dt, input) {
  const st = game.world.station;
  game.docked = !!st && dist(game.ship, st) < st.r + 74 && Math.hypot(game.ship.vx, game.ship.vy) < 60;
  if (!game.docked) return;
  const wasLow = game.oxygen < 30 || game.fuel < 30;
  const home = !st.depot;
  const fuelRate = home ? (game.modules.refinery ? 22 : 11) : 8;
  const o2RateDock = home ? 13 * (game.modules.solar ? 1.5 : 1) * (game.modules.garden ? 2 : 1) : 9;
  game.fuel = Math.min(game.fuelMax, game.fuel + fuelRate * dt);
  game.oxygen = Math.min(game.o2Max, game.oxygen + o2RateDock * dt);
  game.hull = Math.min(100, game.hull + 1.6 * dt);
  if (wasLow && !game.dockLogged) {
    game.dockLogged = true;
    logLine(game, home
      ? 'Docked at VESPER STATION — air, fuel and patching, all flowing. The construction panel is live.'
      : `Docked at ${st.name} — fuel, air and patching. No shipyard out here.`);
  }
  if (game.fuel >= game.fuelMax && game.oxygen >= game.o2Max) game.dockLogged = false;
  if (home) handlePanelKeys(game, input);
}

// --- losing: hull, stranded, or out of air ---
function checkLosing(game, dt) {
  const siphon = nearestPlanet(game, HARVEST_RANGE);
  const canSiphon = !!siphon && siphon.scanned && siphon.yield.fuel > 0.01;
  if (game.hull <= 0) {
    game.phase = 'lost'; game.loseReason = 'The hull gave out. KESTREL drifts, silent, among the worlds she named.';
    game.audio?.lost(); game.audio?.alarm(false); game.audio?.thrust(false);
  } else if (game.fuel <= 0 && Math.hypot(game.ship.vx, game.ship.vy) < 5 && !game.docked && !canSiphon) {
    // A ship parked at a world with fuel in its seas is not stranded — she
    // is siphoning. The tanks may touch zero mid-harvest; the log only ends
    // when there is nothing left to drink and nowhere left to drift to.
    game.strandedT += dt;
    if (game.strandedT > 2) {
      game.phase = 'lost'; game.loseReason = 'Out of fuel and out of drift. The log ends here, mid-sentence.';
      game.audio?.lost(); game.audio?.thrust(false);
    }
  } else game.strandedT = 0;
}

export function updateGame(game, dt, input) {
  game.time += dt;
  if (game.bannerT > 0) game.bannerT -= dt;
  if (game.shake > 0) game.shake = Math.max(0, game.shake - dt * 2.2);
  if (game.phase !== 'flying') return;

  handleClicks(game, input);

  // --- the galaxy map: the world holds still while you plan the road ---
  if (input.tapped('KeyG')) game.mapOpen = !game.mapOpen;
  if (game.mapOpen) {
    if (input.tapped('ArrowDown') || input.tapped('ArrowRight')) game.mapSel = (game.mapSel + 1) % SYSTEMS.length;
    if (input.tapped('ArrowUp') || input.tapped('ArrowLeft')) game.mapSel = (game.mapSel + SYSTEMS.length - 1) % SYSTEMS.length;
    if (input.tapped('Enter')) startCruise(game, game.mapSel);
    return;
  }

  // --- between the stars: the cruise drive does the flying ---
  if (game.cruise) { updateCruise(game, dt); return; }

  steerShip(game, dt, input);
  applyHazards(game, dt);
  updateSurvey(game, dt, input);
  if (game.phase !== 'flying') return; // the survey may have ended the run
  updateLifeSupport(game, dt);
  if (game.phase !== 'flying') return;
  updateDocking(game, dt, input);
  checkLosing(game, dt);

  // particles
  for (let i = game.particles.length - 1; i >= 0; i -= 1) {
    const p = game.particles[i];
    p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt;
    if (p.life <= 0) game.particles.splice(i, 1);
  }
}

function spawnParticles(game, n) {
  const { ship } = game;
  for (let i = 0; i < n; i += 1) {
    const back = ship.angle + Math.PI + (Math.random() - 0.5) * 0.5;
    game.particles.push({
      x: ship.x + Math.cos(back) * 14, y: ship.y + Math.sin(back) * 14,
      vx: Math.cos(back) * 120 + ship.vx * 0.4, vy: Math.sin(back) * 120 + ship.vy * 0.4,
      life: 0.4 + Math.random() * 0.3, s: 2 + Math.random() * 3,
    });
  }
}

// The one-line hint at the bottom of the screen: what the context key does
// here, now. Empty when there is nothing to do.
export function promptFor(game) {
  if (game.phase !== 'flying' || game.mapOpen) return '';
  if (game.cruise) return `CRUISE — ${SYSTEMS[game.cruise.to].name} · ${(game.cruise.total - game.cruise.done).toFixed(1)} LY TO GO`;
  const p = game.near;
  const { ship, world } = game;
  if (game.scanning) return `SCANNING ${game.scanning.name} — hold position…`;
  const sig = world.signal;
  if (sig && Math.hypot(ship.x - sig.x, ship.y - sig.y) < sig.r + 130) return `Hold E — ANSWER THE FAR SIGNAL (${game.signalT.toFixed(0)}/5s)`;
  const an = world.anomaly;
  if (an && !an.scanned && Math.hypot(ship.x - an.x, ship.y - an.y) < an.r + 170) return 'Hold E — SURVEY EVENTIDE';
  if (game.docked && world.station) return world.station.depot ? `DOCKED — ${world.station.name} is refilling air & fuel` : 'DOCKED — construction panel live (keys 1–9 / click) · G for the galaxy map';
  const st = world.station;
  if (st && Math.hypot(ship.x - st.x, ship.y - st.y) < st.r + 130) return `${st.name} — slow down alongside the ring to dock`;
  if (!p) return '';
  const d = Math.hypot(ship.x - p.x, ship.y - p.y) - p.r;
  if (!p.scanned) return d <= scanRange(game) ? `Hold E — SCAN ${p.name} (fuel −${SCAN_COST})` : '';
  if (d <= HARVEST_RANGE && (p.yield.fuel > 0 || p.yield.ore > 0 || p.yield.o2 > 0 || p.yield.data > 0 || p.artifact)) return `Hold E — HARVEST ${p.name}`;
  return `${p.name} — catalogued`;
}
