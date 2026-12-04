// The screenshot scenes behind ?shot=start|play|station|galaxy.
//
// Each stages the real game state directly — ship position, scanned worlds,
// resources, station modules, the log — from the seed, so the frame is
// exactly what play looks like at that moment and the same seed always
// gives the same frame. Nothing here is drawn for the screenshot alone:
// every staged value is one the live game can reach.
import { createGame, logLine } from './game.js';
import { createSystemWorld, SYSTEMS } from './world.js';

// A scan as the live game would log it, without the scan timer. Each scan
// takes its own stretch of expedition time, so the log reads as a timeline.
function scanEntry(game, planet, extra = '') {
  game.time += 38;
  planet.scanned = true;
  game.catalog += 1;
  const y = planet.yield;
  const parts = [];
  if (y.fuel) parts.push(`fuel +${Math.round(y.fuel)}`);
  if (y.o2) parts.push(`O₂ from its waters +${Math.round(y.o2)}`);
  if (y.ore) parts.push(`ore +${Math.round(y.ore)}`);
  if (y.data) parts.push('a DATA CORE sleeps here');
  if (planet.artifact) parts.push('an ARTIFACT signature');
  logLine(game, `Scanned ${planet.name} — ${planet.note}.`);
  logLine(game, `  Survey: ${parts.length ? parts.join(', ') : 'nothing to harvest'} · hazard ${planet.hazard}/5.${extra}`);
}

export function stageShot(name, seed) {
  const game = createGame(seed, null);
  const P = game.world.planets;
  const byName = (n) => P.find((p) => p.name === n);

  if (name === 'play') {
    // Mid-survey: six worlds catalogued, a core in the hold, a scan running
    // on VESPER-3, and the hull still showing the last belt strike.
    game.phase = 'flying';
    for (const n of ['CINDER', 'ASHFALL', 'MERIDIAN', 'DUSTVEIL', 'THORNFIELD', 'HALCYON']) scanEntry(game, byName(n));
    game.data = 1; game.ore = 17;
    game.time += 30;
    logLine(game, 'DATA CORE recovered from HALCYON\u2019s scoop (1 in the hold).');
    game.time += 25;
    logLine(game, 'Hull strike on a belt rock. Careful in there.');
    const target = byName('VESPER-3');
    game.ship.x = target.x - target.r - 105;
    game.ship.y = target.y + 30;
    game.ship.angle = -0.4;
    game.scanning = target;
    target.scanT = 1.5;
    game.fuel = 57; game.oxygen = 63; game.hull = 88;
    game.time = 60 * 6 + 12;
    game.camera = { x: game.ship.x + 60, y: game.ship.y };
    return game;
  }

  if (name === 'station') {
    // The expansion moment: four modules up, the yard panel live, the ring
    // visibly grown — longer wings, a green dome, tanks, a crane, ring arcs.
    game.phase = 'flying';
    for (const n of ['CINDER', 'ASHFALL', 'VESPER-3', 'MERIDIAN', 'DUSTVEIL', 'THORNFIELD', 'HALCYON']) scanEntry(game, byName(n));
    game.modules.refinery = true;
    game.modules.solar = true;
    game.modules.garden = true;
    game.modules.bay = true;
    game.o2Max = 140;
    game.data = 1; game.ore = 42;
    game.time += 45;
    logLine(game, 'CONSTRUCTED — REFINERY. Fuel harvest +50% · station fuel flow ×2.');
    game.time += 45;
    logLine(game, 'CONSTRUCTED — O₂ SCRUBBER GARDEN. Ship O₂ capacity +40 · station air flow ×2.');
    game.time += 45;
    logLine(game, 'CONSTRUCTED — CONSTRUCTION BAY. The shipyard — required for drive & tank work.');
    game.time += 45;
    logLine(game, 'VESPER STATION grows. From the dock, you can see the new silhouette.');
    game.time += 45;
    logLine(game, 'Docked at VESPER STATION — air, fuel and patching, all flowing. The construction panel is live.');
    const st = game.world.station;
    game.ship.x = st.x + st.r + 58;
    game.ship.y = st.y - 20;
    game.ship.angle = Math.PI * 0.95;
    game.ship.vx = 0; game.ship.vy = 0;
    game.docked = true;
    game.fuel = 34; game.oxygen = 27; game.hull = 72;
    game.time = 60 * 9 + 41;
    game.banner = 'CONSTRUCTION BAY ONLINE — THE YARD IS OPEN';
    game.bannerT = 99;
    game.camera = { x: st.x + 120, y: st.y };
    return game;
  }

  if (name === 'galaxy') {
    // The far push, planned: standing off TAU HARBOUR with the galaxy map
    // open — ten systems in light-years, the range ring of a PLASMA drive
    // drawn honestly too small, and THE FAR SIGNAL selected.
    game.phase = 'flying';
    game.systemId = 3;
    game.world = createSystemWorld(SYSTEMS[3], seed);
    game.worlds[3] = game.world;
    game.visited = [0, 1, 2, 3];
    game.engineTier = 2;
    game.modules.refinery = true;
    game.modules.solar = true;
    game.modules.bay = true;
    game.totalLy = 17.5;
    game.milestones = [10];
    game.data = 2; game.ore = 51; game.catalog = 19;
    game.time += 150;
    logLine(game, 'CONSTRUCTED — ION DRIVE. Tier 2 drive — cruise range ~18 ly.');
    game.time += 150;
    logLine(game, 'CRUISE ENGAGED — CENTAURI REACH, 4.4 ly. ION DRIVE burning 5.5 fuel and 2.2 O₂ per light-year.');
    game.time += 150;
    logLine(game, 'ARRIVAL — CENTAURI REACH, 4.4 ly from Vesper. The nearest star. A 4.4 ly first crossing.');
    game.time += 150;
    logLine(game, 'Crossed 10 ly from Vesper. The home star is a bright point astern now.');
    game.time += 150;
    logLine(game, 'ARRIVAL — TAU HARBOUR, 17.5 ly from Vesper. An automated depot: fuel, air, patching. No shipyard.');
    game.time += 150;
    logLine(game, 'CONSTRUCTED — PLASMA DRIVE. Tier 3 drive — cruise range ~62 ly.');
    game.fuel = 64; game.oxygen = 71; game.hull = 93;
    game.time = 60 * 21 + 7;
    game.mapOpen = true;
    game.mapSel = 9;
    game.ship.x = 900; game.ship.y = 2400;
    game.camera = { x: game.ship.x, y: game.ship.y };
    return game;
  }

  // start: the title over the harbour — ship, station, and the inner system.
  game.phase = 'title';
  game.ship.x = 1600;
  game.ship.y = 2990;
  game.ship.angle = -0.5;
  game.camera = { x: 2080, y: 3180 };
  return game;
}
