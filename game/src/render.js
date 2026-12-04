// Rendering — a muted, cinematic Vesper: deep-space blacks, desaturated
// worlds, hard light from one star, and EVENTIDE's bright accretion disk
// bending its glow around a perfect dark.
//
// All art is drawn in code: layered parallax starfields and nebulae, biome
// worlds, the rotating VESPER STATION, and a HUD built like a life-support
// console — segmented FUEL / O₂ / HULL gauges with caution states — beside
// the discovery log and the system map.
import { WORLD_W, WORLD_H, STAR, RADIATION_RADIUS, BELT_RADIUS, SYSTEMS, systemDistance, distanceFromVesper } from './world.js';
import {
  promptFor, BUYABLES, itemOwned, cruiseRange, currentObjective, panelLayout, galaxyLayout,
  ENGINES, zoneName, currentSystem, modulesBuilt, scanSeconds,
} from './game.js';

const INK = '#d7dee9';
const DIM = '#8b96a8';
const PANEL = 'rgba(8, 12, 22, 0.78)';
const EDGE = 'rgba(150, 170, 200, 0.35)';

const BIOMES = {
  lava: ['#7a2d1a', '#451708'],
  barren: ['#7b7268', '#3e3a34'],
  ice: ['#b9c9d8', '#5f748c'],
  ocean: ['#33608c', '#14293f'],
  desert: ['#a97a52', '#5d3d24'],
  jungle: ['#47663f', '#1e3319'],
  gas: ['#9a7f5c', '#4c3a26'],
  crystal: ['#7d90b4', '#35435e'],
  ruins: ['#6b6250', '#332e22'],
};

function circle(ctx, x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); }

// Expedition clock for the log: game seconds as MM:SS.
function clock(t) {
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function render(ctx, game, w, h) {
  const cam = game.camera ?? { x: game.ship.x, y: game.ship.y };
  const t = game.time;

  // Between the stars there is no map to fly — only the counter and the dark.
  if (game.cruise) {
    drawCruiseView(ctx, game, w, h, t);
    drawVignette(ctx, w, h);
    drawHud(ctx, game, w, h, t);
    drawLog(ctx, game, w, h);
    const cp = promptFor(game);
    if (cp && game.phase === 'flying') drawPrompt(ctx, cp, w, h);
    if (game.phase === 'lost') drawEnd(ctx, game, w, h, false);
    return;
  }

  ctx.fillStyle = '#04060d';
  ctx.fillRect(0, 0, w, h);
  drawNebulaAndStars(ctx, game, cam, w, h, t);

  ctx.save();
  let sx = 0; let sy = 0;
  if (game.shake > 0) { sx = (Math.random() - 0.5) * 10 * game.shake; sy = (Math.random() - 0.5) * 10 * game.shake; }
  ctx.translate(w / 2 - cam.x + sx, h / 2 - cam.y + sy);
  drawRadiation(ctx, t);
  drawStar(ctx, game.world, t);
  if (game.world.anomaly) drawBlackHole(ctx, game.world.anomaly, t, game.world.anomaly.scanned);
  if (game.world.signal) drawSignal(ctx, game.world.signal, t);
  for (const p of game.world.planets) drawPlanet(ctx, p, t, game);
  if (game.world.station) drawStation(ctx, game.world.station, t, game.docked, game);
  drawAsteroids(ctx, game.world.asteroids);
  drawComets(ctx, game.world.comets, t);
  drawParticles(ctx, game.particles);
  drawShip(ctx, game.ship, t);
  ctx.restore();

  drawVignette(ctx, w, h);
  drawHud(ctx, game, w, h, t);
  drawLog(ctx, game, w, h);
  drawMinimap(ctx, game, w, h, cam);
  if (game.docked && game.world.systemId === 0 && game.phase === 'flying') drawBuildPanel(ctx, game, w, h);
  if (game.bannerT > 0 && game.phase === 'flying') drawBanner(ctx, game, w);
  const prompt = promptFor(game);
  if (prompt && game.phase === 'flying') drawPrompt(ctx, prompt, w, h);
  if (game.mapOpen && game.phase === 'flying') drawGalaxyMap(ctx, game, w, h, t);
  if (game.phase === 'title') drawTitle(ctx, game, w, h);
  if (game.phase === 'won') drawEnd(ctx, game, w, h, true);
  if (game.phase === 'lost') drawEnd(ctx, game, w, h, false);
}

// ---------- space ----------

function drawNebulaAndStars(ctx, game, cam, w, h, t) {
  // Nebulae drift in world space at heavy parallax, wrapped to the screen.
  for (const n of game.world.nebulae) {
    const nx = ((n.x - cam.x * 0.15) % (w + 800) + (w + 800)) % (w + 800) - 400;
    const ny = ((n.y - cam.y * 0.15) % (h + 800) + (h + 800)) % (h + 800) - 400;
    const g = ctx.createRadialGradient(nx, ny, 0, nx, ny, n.r * 0.5);
    g.addColorStop(0, `hsla(${n.hue}, 45%, 32%, 0.16)`);
    g.addColorStop(1, 'hsla(0, 0%, 0%, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(nx - n.r * 0.5, ny - n.r * 0.5, n.r, n.r);
  }
  for (let layer = 0; layer < 3; layer += 1) {
    const par = [0.25, 0.5, 0.8][layer];
    ctx.fillStyle = layer === 2 ? 'rgba(230,238,250,0.95)' : 'rgba(200,212,232,0.6)';
    for (const s of game.world.stars) {
      if (s.layer !== layer) continue;
      const x = ((s.x - cam.x * par) % w + w) % w;
      const y = ((s.y - cam.y * par) % h + h) % h;
      const tw = 0.65 + 0.35 * Math.sin(t * 1.7 + s.tw);
      ctx.globalAlpha = tw * (layer === 0 ? 0.5 : 0.85);
      ctx.fillRect(x, y, s.s, s.s);
    }
  }
  ctx.globalAlpha = 1;
}

function drawRadiation(ctx, t) {
  ctx.save();
  ctx.strokeStyle = `rgba(255, 120, 90, ${0.16 + 0.05 * Math.sin(t * 2)})`;
  ctx.setLineDash([26, 18]);
  ctx.lineWidth = 2;
  circle(ctx, STAR.x, STAR.y, RADIATION_RADIUS);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(255,140,100,0.75)';
  ctx.font = '600 15px ui-monospace, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('— RADIATION —', STAR.x, STAR.y - RADIATION_RADIUS - 12);
  ctx.restore();
}

// The system's sun: a warm body with a slow pulse, a wide glow, and four
// faint corona rays turning with the clock. Its colour follows the system's
// own star hue, so far suns do not all burn Vesper's gold.
function drawStar(ctx, world, t) {
  const hue = world.starHue ?? 38;
  const pulse = 1 + Math.sin(t * 0.9) * 0.015;
  const glow = ctx.createRadialGradient(STAR.x, STAR.y, STAR.r * 0.4, STAR.x, STAR.y, STAR.r * 6.2);
  glow.addColorStop(0, `hsla(${hue}, 90%, 88%, 0.5)`);
  glow.addColorStop(0.25, `hsla(${hue}, 85%, 65%, 0.16)`);
  glow.addColorStop(1, `hsla(${hue}, 80%, 60%, 0)`);
  ctx.fillStyle = glow;
  circle(ctx, STAR.x, STAR.y, STAR.r * 6.2); ctx.fill();
  ctx.save();
  ctx.translate(STAR.x, STAR.y);
  ctx.rotate(t * 0.05);
  ctx.fillStyle = `hsla(${hue}, 90%, 80%, 0.10)`;
  for (let i = 0; i < 4; i += 1) {
    ctx.rotate(Math.PI / 2);
    ctx.beginPath();
    ctx.moveTo(0, -7); ctx.lineTo(STAR.r * 3.4, 0); ctx.lineTo(0, 7);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  const body = ctx.createRadialGradient(STAR.x - 30, STAR.y - 30, 10, STAR.x, STAR.y, STAR.r * pulse);
  body.addColorStop(0, '#fff6dd');
  body.addColorStop(0.7, `hsl(${hue}, 85%, 72%)`);
  body.addColorStop(1, `hsl(${hue}, 75%, 55%)`);
  ctx.fillStyle = body;
  circle(ctx, STAR.x, STAR.y, STAR.r * pulse); ctx.fill();
  ctx.fillStyle = 'rgba(20,16,8,0.85)';
  ctx.font = '700 17px ui-monospace, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.fillText(world.starName ?? 'VESPER', STAR.x, STAR.y + 6);
}

// EVENTIDE — an original black hole: a black core, a bright photon ring, and
// a tilted accretion disk whose far side arcs over and under the core (the
// lens look), the near side brighter and hotter, as if one side rushes
// toward us.
function drawBlackHole(ctx, bh, t, unlocked = false) {
  const { x, y, r, disk } = bh;
  const tilt = 0.34;
  const glow = ctx.createRadialGradient(x, y, r, x, y, disk * 2.1);
  glow.addColorStop(0, 'rgba(255, 214, 150, 0.34)');
  glow.addColorStop(0.4, 'rgba(230, 150, 80, 0.12)');
  glow.addColorStop(1, 'rgba(200,120,60,0)');
  ctx.fillStyle = glow;
  circle(ctx, x, y, disk * 2.1); ctx.fill();

  ctx.save();
  ctx.translate(x, y);
  // Far side of the disk, bent over the top and under the bottom.
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(1, tilt);
    ctx.beginPath();
    ctx.arc(0, 0, disk * 0.98, Math.PI * (side < 0 ? 1.04 : 0.04), Math.PI * (side < 0 ? 1.96 : 0.96), side < 0);
    ctx.strokeStyle = 'rgba(255, 190, 110, 0.5)';
    ctx.lineWidth = 13;
    ctx.stroke();
    ctx.restore();
    ctx.save();
    ctx.translate(0, side * r * 1.02);
    ctx.scale(1, 0.30);
    ctx.beginPath(); ctx.arc(0, 0, r * 1.28, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 205, 140, 0.35)';
    ctx.lineWidth = 7;
    ctx.stroke();
    ctx.restore();
  }
  // The disk body: layered tilted ellipses, hotter within.
  for (let i = 5; i >= 1; i -= 1) {
    const rr = disk * (0.42 + i * 0.115);
    ctx.save();
    ctx.scale(1, tilt);
    const grad = ctx.createLinearGradient(-rr, 0, rr, 0);
    const hot = i <= 2;
    grad.addColorStop(0, hot ? 'rgba(255,240,205,0.95)' : 'rgba(255,196,120,0.75)');
    grad.addColorStop(0.5, hot ? 'rgba(255,178,96,0.55)' : 'rgba(214,130,66,0.4)');
    grad.addColorStop(1, 'rgba(146,74,38,0.5)');
    ctx.strokeStyle = grad;
    ctx.lineWidth = 9 + (5 - i) * 2;
    ctx.beginPath(); ctx.arc(0, 0, rr, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
  // Streaks riding the disk, to sell the spin.
  ctx.save();
  ctx.scale(1, tilt);
  ctx.strokeStyle = 'rgba(255,225,170,0.5)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 7; i += 1) {
    const a0 = t * (0.25 + i * 0.03) + i * 0.9;
    ctx.beginPath(); ctx.arc(0, 0, disk * (0.55 + (i % 3) * 0.16), a0, a0 + 0.5); ctx.stroke();
  }
  ctx.restore();
  // Photon ring and the dark itself.
  ctx.beginPath(); ctx.arc(0, 0, r * 1.14, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255, 236, 190, 0.9)'; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.fillStyle = '#000';
  circle(ctx, 0, 0, r); ctx.fill();
  ctx.restore();

  ctx.fillStyle = 'rgba(240,220,190,0.92)';
  ctx.font = '700 19px ui-monospace, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('EVENTIDE', x, y - disk * tilt - 42);
  ctx.font = '600 13px ui-monospace, Menlo, monospace';
  ctx.fillStyle = 'rgba(230,190,140,0.75)';
  ctx.fillText(unlocked ? 'BLACK HOLE — SURVEYED' : 'BLACK HOLE — HOLD E TO SURVEY', x, y + disk * tilt + 52);
}

// THE FAR SIGNAL — a colony beacon still transmitting after all these
// years: a spar, a blinking eye, and rings of signal going out into the dark.
function drawSignal(ctx, sig, t) {
  const { x, y } = sig;
  ctx.save();
  for (let i = 0; i < 3; i += 1) {
    const rr = ((t * 46 + i * 60) % 190);
    ctx.strokeStyle = `rgba(255, 190, 90, ${0.5 * (1 - rr / 190)})`;
    ctx.lineWidth = 2;
    circle(ctx, x, y, rr + 8); ctx.stroke();
  }
  ctx.strokeStyle = '#aab6c6';
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(x - 16, y + 30); ctx.lineTo(x, y - 34); ctx.lineTo(x + 16, y + 30); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x - 22, y + 12); ctx.lineTo(x + 22, y + 12); ctx.stroke();
  ctx.fillStyle = Math.sin(t * 3.2) > -0.2 ? '#ffc46b' : '#6b4a1d';
  circle(ctx, x, y - 38, 6); ctx.fill();
  const glow = ctx.createRadialGradient(x, y - 38, 0, x, y - 38, 60);
  glow.addColorStop(0, 'rgba(255,196,107,0.35)');
  glow.addColorStop(1, 'rgba(255,196,107,0)');
  ctx.fillStyle = glow;
  circle(ctx, x, y - 38, 60); ctx.fill();
  ctx.restore();
  ctx.textAlign = 'center';
  ctx.font = '700 18px ui-monospace, Menlo, monospace';
  ctx.fillStyle = 'rgba(255,214,150,0.95)';
  ctx.fillText('THE FAR SIGNAL', x, y + 62);
  ctx.font = '600 12px ui-monospace, Menlo, monospace';
  ctx.fillStyle = 'rgba(230,190,140,0.75)';
  ctx.fillText('COLONY BEACON — HOLD E TO ANSWER', x, y + 82);
}

// ---------- bodies ----------

function drawPlanet(ctx, p, t, game) {
  const [hi, lo] = BIOMES[p.biome];
  ctx.save();
  ctx.translate(p.x, p.y);
  // Atmosphere rim.
  const atm = ctx.createRadialGradient(0, 0, p.r * 0.9, 0, 0, p.r * 1.35);
  atm.addColorStop(0, 'rgba(160,190,235,0.14)');
  atm.addColorStop(1, 'rgba(160,190,235,0)');
  ctx.fillStyle = atm;
  circle(ctx, 0, 0, p.r * 1.35); ctx.fill();
  if (p.ring) {
    ctx.save(); ctx.rotate(-0.42); ctx.scale(1, 0.3);
    ctx.strokeStyle = 'rgba(206,186,152,0.55)'; ctx.lineWidth = 9;
    circle(ctx, 0, 0, p.r * 1.7); ctx.stroke();
    ctx.strokeStyle = 'rgba(230,214,178,0.35)'; ctx.lineWidth = 4;
    circle(ctx, 0, 0, p.r * 1.95); ctx.stroke();
    ctx.restore();
  }
  const body = ctx.createRadialGradient(-p.r * 0.4, -p.r * 0.45, p.r * 0.15, 0, 0, p.r * 1.05);
  body.addColorStop(0, hi);
  body.addColorStop(1, lo);
  ctx.fillStyle = body;
  circle(ctx, 0, 0, p.r); ctx.fill();
  ctx.save();
  circle(ctx, 0, 0, p.r); ctx.clip();
  drawBiomeDetail(ctx, p, t);
  // Night side, away from the star.
  const shade = ctx.createLinearGradient(-p.r, 0, p.r * 1.2, 0);
  shade.addColorStop(0.45, 'rgba(0,0,10,0)');
  shade.addColorStop(1, 'rgba(0,0,12,0.55)');
  ctx.fillStyle = shade;
  ctx.fillRect(-p.r, -p.r, p.r * 2, p.r * 2);
  ctx.restore();
  ctx.restore();

  // Scan sweep + progress while a scan runs. The ring fills over the scan's
  // real duration — the lab's faster scan shows a faster ring.
  if (game.scanning === p) {
    const frac = Math.min(1, p.scanT / scanSeconds(game));
    ctx.save();
    ctx.strokeStyle = 'rgba(120, 230, 255, 0.9)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r + 26, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(120, 230, 255, 0.3)';
    ctx.lineWidth = 1.5;
    circle(ctx, p.x, p.y, p.r + 26 + Math.sin(t * 6) * 4); ctx.stroke();
    ctx.restore();
  }
  // Label.
  ctx.textAlign = 'center';
  ctx.font = '700 15px ui-monospace, Menlo, monospace';
  ctx.fillStyle = p.scanned ? 'rgba(190,240,205,0.95)' : 'rgba(215,222,235,0.9)';
  ctx.fillText(p.name, p.x, p.y - p.r - 16);
  ctx.font = '600 11px ui-monospace, Menlo, monospace';
  ctx.fillStyle = 'rgba(160,175,198,0.8)';
  const state = p.scanned ? (p.depleted ? 'catalogued · dry' : 'catalogued') : 'unscanned';
  ctx.fillText(`${p.biome.toUpperCase()} · ${state}`, p.x, p.y + p.r + 22);
}

function drawBiomeDetail(ctx, p, t) {
  const r = p.r;
  ctx.save();
  ctx.rotate(p.spin);
  if (p.biome === 'gas') {
    for (let i = -3; i <= 3; i += 1) {
      ctx.fillStyle = i % 2 ? 'rgba(255,240,210,0.13)' : 'rgba(40,24,10,0.13)';
      ctx.fillRect(-r, i * r * 0.22 - r * 0.07, r * 2, r * 0.14);
    }
    ctx.fillStyle = 'rgba(214,120,70,0.5)';
    ctx.beginPath(); ctx.ellipse(r * 0.3, r * 0.25, r * 0.22, r * 0.11, 0, 0, Math.PI * 2); ctx.fill();
  } else if (p.biome === 'lava') {
    ctx.strokeStyle = 'rgba(255,122,40,0.85)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 6; i += 1) {
      const a = i * 1.13 + p.hue;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r * 0.15, Math.sin(a) * r * 0.15);
      ctx.lineTo(Math.cos(a + 0.4) * r * 0.55, Math.sin(a + 0.4) * r * 0.55);
      ctx.lineTo(Math.cos(a + 0.15) * r * 0.9, Math.sin(a + 0.15) * r * 0.9);
      ctx.stroke();
    }
  } else if (p.biome === 'ice') {
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath(); ctx.ellipse(0, -r * 0.78, r * 0.55, r * 0.24, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(r * 0.2, r * 0.8, r * 0.45, r * 0.2, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(90,120,160,0.5)';
    for (let i = 0; i < 4; i += 1) {
      ctx.beginPath(); ctx.moveTo(-r * 0.7 + i * 8, -r * 0.2 + i * r * 0.16); ctx.lineTo(r * 0.4, -r * 0.05 + i * r * 0.16); ctx.stroke();
    }
  } else if (p.biome === 'ocean') {
    ctx.strokeStyle = 'rgba(230,242,255,0.35)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 3; i += 1) {
      ctx.beginPath(); ctx.arc(-r * 0.3 + i * r * 0.3, -r * 0.4 + i * r * 0.34, r * 0.34, 0.4, 2.2); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath(); ctx.ellipse(-r * 0.35, -r * 0.4, r * 0.16, r * 0.07, -0.6, 0, Math.PI * 2); ctx.fill();
  } else if (p.biome === 'crystal') {
    ctx.fillStyle = 'rgba(220,235,255,0.5)';
    for (let i = 0; i < 7; i += 1) {
      const a = i * 0.9 + p.hue;
      const bx = Math.cos(a) * r * 0.55; const by = Math.sin(a) * r * 0.55;
      ctx.beginPath();
      ctx.moveTo(bx - 6, by + 8); ctx.lineTo(bx, by - r * 0.34); ctx.lineTo(bx + 6, by + 8);
      ctx.closePath(); ctx.fill();
    }
  } else if (p.biome === 'ruins') {
    ctx.strokeStyle = 'rgba(255,196,110,0.65)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 4; i += 1) {
      ctx.strokeRect(-r * 0.6 + i * r * 0.3, -r * 0.5 + (i % 2) * r * 0.4, r * 0.24, r * 0.24);
    }
    ctx.fillStyle = 'rgba(255,210,130,0.8)';
    for (let i = 0; i < 8; i += 1) ctx.fillRect(-r * 0.55 + (i * 37) % (r * 1.1), -r * 0.4 + (i * 53) % (r * 0.8), 3, 3);
  } else if (p.biome === 'jungle') {
    ctx.fillStyle = 'rgba(20,40,16,0.4)';
    for (let i = 0; i < 9; i += 1) {
      ctx.beginPath(); ctx.arc(Math.cos(i * 2.3) * r * 0.55, Math.sin(i * 2.3) * r * 0.55, r * 0.2, 0, Math.PI * 2); ctx.fill();
    }
  } else if (p.biome === 'desert') {
    ctx.strokeStyle = 'rgba(60,36,16,0.35)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 4; i += 1) {
      ctx.beginPath(); ctx.arc(0, r * (0.5 + i * 0.3), r * (0.7 + i * 0.22), 3.4, 5.6); ctx.stroke();
    }
  } else { // barren
    ctx.fillStyle = 'rgba(20,18,14,0.35)';
    for (let i = 0; i < 6; i += 1) {
      ctx.beginPath(); ctx.arc(Math.cos(i * 1.7) * r * 0.5, Math.sin(i * 1.7) * r * 0.45, r * (0.1 + (i % 3) * 0.05), 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
  void t;
}

// VESPER STATION — a great ring on spokes, docking arms, panel wings and
// running lights, turning slowly. As modules are built the silhouette grows:
// longer wings, a green garden dome, refinery tanks, a construction crane
// over a half-built hull, a lab dish — and an outer expansion ring whose
// arcs count the modules. Depots out in the galaxy are the same idea, smaller
// and shippier: no yard, just fuel and air.
function drawStation(ctx, st, t, docked, game) {
  const ang = st.angle + t * 0.07;
  const mods = (!st.depot && game && game.systemId === 0) ? game.modules : null;
  ctx.save();
  ctx.translate(st.x, st.y);
  if (st.depot) ctx.scale(0.74, 0.74);
  const glow = ctx.createRadialGradient(0, 0, st.r * 0.4, 0, 0, st.r * 2.6);
  glow.addColorStop(0, 'rgba(150,190,255,0.13)');
  glow.addColorStop(1, 'rgba(150,190,255,0)');
  ctx.fillStyle = glow;
  circle(ctx, 0, 0, st.r * 2.6); ctx.fill();

  ctx.rotate(ang);
  // Solar wings — the built SOLAR WING module lengthens them and adds a
  // second, vertical pair: the station visibly spreads its wings.
  const wingLen = mods?.solar ? 1.55 : 1.15;
  ctx.fillStyle = '#2c4a72';
  ctx.strokeStyle = 'rgba(160,200,255,0.5)';
  for (const s of [-1, 1]) {
    ctx.fillRect(s * st.r * 0.55, -9, s * st.r * wingLen, 18);
    ctx.strokeRect(s * st.r * 0.55, -9, s * st.r * wingLen, 18);
    ctx.beginPath();
    for (let i = 1; i < 5; i += 1) { ctx.moveTo(s * (st.r * 0.55 + i * st.r * wingLen / 4.4), -9); ctx.lineTo(s * (st.r * 0.55 + i * st.r * wingLen / 4.4), 9); }
    ctx.stroke();
    if (mods?.solar) {
      ctx.fillRect(-9, s * st.r * 0.55, 18, s * st.r * 1.1);
      ctx.strokeRect(-9, s * st.r * 0.55, 18, s * st.r * 1.1);
    }
  }
  // Spokes.
  ctx.strokeStyle = '#8d99ab';
  ctx.lineWidth = 7;
  for (let i = 0; i < 6; i += 1) {
    const a = i * Math.PI / 3;
    ctx.beginPath(); ctx.moveTo(Math.cos(a) * 16, Math.sin(a) * 16);
    ctx.lineTo(Math.cos(a) * st.r, Math.sin(a) * st.r); ctx.stroke();
  }
  // The ring: a shaded torus with panel seams and windows.
  ctx.lineWidth = 21;
  ctx.strokeStyle = '#5b6675';
  circle(ctx, 0, 0, st.r); ctx.stroke();
  ctx.lineWidth = 21;
  ctx.strokeStyle = 'rgba(210,222,238,0.5)';
  ctx.beginPath(); ctx.arc(0, 0, st.r, Math.PI * 0.9, Math.PI * 1.55); ctx.stroke();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(20,26,36,0.8)';
  for (let i = 0; i < 24; i += 1) {
    const a = i * Math.PI / 12;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * (st.r - 11), Math.sin(a) * (st.r - 11));
    ctx.lineTo(Math.cos(a) * (st.r + 11), Math.sin(a) * (st.r + 11));
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255,214,140,0.95)';
  for (let i = 0; i < 36; i += 1) {
    const a = i * Math.PI / 18 + 0.08;
    if (i % 3 === 0) continue;
    ctx.fillRect(Math.cos(a) * st.r - 1.5, Math.sin(a) * st.r - 1.5, 3, 3);
  }
  // Docking arms with guide lights.
  for (let i = 0; i < 4; i += 1) {
    const a = i * Math.PI / 2 + Math.PI / 4;
    ctx.strokeStyle = '#77839a';
    ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(Math.cos(a) * st.r, Math.sin(a) * st.r);
    ctx.lineTo(Math.cos(a) * (st.r + 44), Math.sin(a) * (st.r + 44)); ctx.stroke();
    ctx.fillStyle = (Math.sin(t * 3 + i) > 0) ? '#7dffb0' : '#1d5c38';
    circle(ctx, Math.cos(a) * (st.r + 48), Math.sin(a) * (st.r + 48), 4); ctx.fill();
  }
  // Built modules, riding the ring as it turns.
  if (mods) {
    const onRing = (a, fn) => { ctx.save(); ctx.translate(Math.cos(a) * st.r, Math.sin(a) * st.r); ctx.rotate(a + Math.PI / 2); fn(); ctx.restore(); };
    if (mods.refinery) onRing(2.55, () => {
      // Two squat tanks and a pipe run, with an amber work light.
      ctx.fillStyle = '#7a5a34';
      circle(ctx, -13, 6, 12); ctx.fill();
      circle(ctx, 13, 6, 12); ctx.fill();
      ctx.fillStyle = '#a87f45';
      circle(ctx, -13, 2, 8); ctx.fill();
      circle(ctx, 13, 2, 8); ctx.fill();
      ctx.strokeStyle = '#8d99ab'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(-13, -4); ctx.lineTo(-13, -16); ctx.lineTo(13, -16); ctx.lineTo(13, -4); ctx.stroke();
      ctx.fillStyle = Math.sin(t * 4) > 0 ? '#ffb84d' : '#5c3d14';
      circle(ctx, 0, -18, 3); ctx.fill();
    });
    if (mods.garden) onRing(-0.75, () => {
      // A glass dome full of green — the station breathing.
      const g = ctx.createRadialGradient(0, -2, 2, 0, 0, 19);
      g.addColorStop(0, 'rgba(160,255,180,0.85)');
      g.addColorStop(1, 'rgba(30,90,45,0.75)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(0, 6, 17, Math.PI, 0); ctx.fill();
      ctx.fillStyle = 'rgba(220,255,225,0.5)';
      ctx.beginPath(); ctx.arc(-5, -3, 5, Math.PI, 0); ctx.fill();
      ctx.fillStyle = '#dff5e2';
      for (let i = 0; i < 5; i += 1) ctx.fillRect(-11 + i * 5.5, 2 - (i % 2) * 3, 2.4, 2.4);
    });
    if (mods.lab) onRing(-2.25, () => {
      // A dish on a mast, listening.
      ctx.strokeStyle = '#9fb2c8'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(0, 8); ctx.lineTo(0, -10); ctx.stroke();
      ctx.fillStyle = '#c7d4e4';
      ctx.beginPath(); ctx.ellipse(0, -13, 13, 6, -0.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = Math.sin(t * 2.4) > 0 ? '#7fd0ff' : '#1d4258';
      circle(ctx, 0, -13, 2.6); ctx.fill();
    });
    if (mods.bay) onRing(0.95, () => {
      // A crane over a scaffold, and the bones of a ship being born.
      ctx.strokeStyle = '#c9a44f'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(0, 10); ctx.lineTo(0, -22); ctx.lineTo(26, -22); ctx.stroke();
      ctx.strokeStyle = 'rgba(200,210,225,0.6)'; ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 4]);
      ctx.strokeRect(14, -34, 44, 20);
      ctx.setLineDash([]);
      ctx.strokeStyle = '#d5dde8'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(20, -24); ctx.lineTo(38, -29); ctx.lineTo(52, -24); ctx.lineTo(38, -20); ctx.closePath(); ctx.stroke();
    });
    // The expansion ring: one arc per built module, closing as she grows.
    const built = modulesBuilt(game);
    ctx.strokeStyle = 'rgba(170,190,215,0.75)';
    ctx.lineWidth = 7;
    for (let i = 0; i < built; i += 1) {
      ctx.beginPath(); ctx.arc(0, 0, st.r + 25, i * (Math.PI * 2 / 5) + 0.12, (i + 1) * (Math.PI * 2 / 5) - 0.12); ctx.stroke();
    }
  }
  // Hub.
  const hub = ctx.createRadialGradient(-8, -8, 2, 0, 0, 30);
  hub.addColorStop(0, '#d5dde8'); hub.addColorStop(1, '#59626f');
  ctx.fillStyle = hub;
  circle(ctx, 0, 0, 27); ctx.fill();
  ctx.fillStyle = '#20262f';
  circle(ctx, 0, 0, 10); ctx.fill();
  ctx.restore();

  if (docked) {
    ctx.save();
    ctx.strokeStyle = `rgba(125, 255, 176, ${0.5 + 0.3 * Math.sin(t * 4)})`;
    ctx.setLineDash([8, 7]);
    ctx.lineWidth = 2;
    circle(ctx, st.x, st.y, st.r + 74); ctx.stroke();
    ctx.restore();
  }
  // On the title screen the overlay carries the words; the station's own
  // labels would cross the title text, so they stay quiet until undock.
  if (game && game.phase === 'title') return;
  ctx.textAlign = 'center';
  ctx.font = '700 17px ui-monospace, Menlo, monospace';
  ctx.fillStyle = 'rgba(205,225,250,0.95)';
  ctx.fillText(st.name, st.x, st.y - st.r - 66);
  ctx.font = '600 12px ui-monospace, Menlo, monospace';
  ctx.fillStyle = 'rgba(150,180,220,0.8)';
  ctx.fillText(st.depot ? 'DEPOT — FUEL · AIR · PATCHING · NO SHIPYARD' : 'DOCK FOR AIR · FUEL · REPAIRS · CONSTRUCTION', st.x, st.y + st.r + 78);
}

function drawAsteroids(ctx, asteroids) {
  ctx.fillStyle = '#6d675f';
  for (const a of asteroids) {
    ctx.save();
    ctx.translate(a.x, a.y);
    ctx.rotate(a.spin);
    ctx.beginPath();
    for (let i = 0; i < a.jag; i += 1) {
      const ang = i / a.jag * Math.PI * 2;
      const rr = a.r * (0.75 + ((i * 37) % 10) / 22);
      if (i === 0) ctx.moveTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
      else ctx.lineTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
    }
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }
}

function drawComets(ctx, comets, t) {
  for (const c of comets) {
    const grad = ctx.createLinearGradient(c.x, c.y, c.x - c.vx * 2.6, c.y - c.vy * 2.6);
    grad.addColorStop(0, 'rgba(210,235,255,0.75)');
    grad.addColorStop(1, 'rgba(210,235,255,0)');
    ctx.strokeStyle = grad;
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(c.x - c.vx * 2.6, c.y - c.vy * 2.6); ctx.stroke();
    ctx.fillStyle = '#e8f3ff';
    circle(ctx, c.x, c.y, 3.5 + Math.sin(t * 5 + c.x) * 0.6); ctx.fill();
  }
}

function drawParticles(ctx, particles) {
  for (const p of particles) {
    ctx.fillStyle = `rgba(255, 170, 90, ${Math.max(0, p.life)})`;
    circle(ctx, p.x, p.y, p.s); ctx.fill();
  }
}

// KESTREL — a dart with a glass canopy, red and green running lights, and a
// flame when she burns. At speed she leaves a faint streak astern, so drift
// reads on screen even when the stars are still.
function drawShip(ctx, ship, t) {
  const speed = Math.hypot(ship.vx ?? 0, ship.vy ?? 0);
  if (speed > 60) {
    const back = Math.atan2(ship.vy, ship.vx) + Math.PI;
    const len = Math.min(90, speed * 0.16);
    const grad = ctx.createLinearGradient(ship.x, ship.y, ship.x + Math.cos(back) * len, ship.y + Math.sin(back) * len);
    grad.addColorStop(0, 'rgba(190,220,255,0.28)');
    grad.addColorStop(1, 'rgba(190,220,255,0)');
    ctx.strokeStyle = grad;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(ship.x, ship.y);
    ctx.lineTo(ship.x + Math.cos(back) * len, ship.y + Math.sin(back) * len);
    ctx.stroke();
  }
  ctx.save();
  ctx.translate(ship.x, ship.y);
  ctx.rotate(ship.angle);
  if (ship.thrusting) {
    const flame = 16 + Math.random() * 10;
    const grad = ctx.createLinearGradient(-12, 0, -12 - flame, 0);
    grad.addColorStop(0, 'rgba(255,220,160,0.95)');
    grad.addColorStop(0.4, 'rgba(255,140,60,0.7)');
    grad.addColorStop(1, 'rgba(255,90,40,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(-11, -5); ctx.lineTo(-12 - flame, 0); ctx.lineTo(-11, 5);
    ctx.closePath(); ctx.fill();
  }
  const body = ctx.createLinearGradient(0, -9, 0, 9);
  body.addColorStop(0, '#e8edf4');
  body.addColorStop(0.5, '#9aa7ba');
  body.addColorStop(1, '#4d586a');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(20, 0); ctx.lineTo(4, -6); ctx.lineTo(-12, -10); ctx.lineTo(-8, 0); ctx.lineTo(-12, 10); ctx.lineTo(4, 6);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#bfe3ff';
  ctx.beginPath(); ctx.ellipse(7, 0, 5.5, 3, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = Math.sin(t * 4) > 0 ? '#ff5f4d' : '#5c1710';
  circle(ctx, -10, -9, 2.2); ctx.fill();
  ctx.fillStyle = Math.sin(t * 4) > 0 ? '#69f0ae' : '#14532d';
  circle(ctx, -10, 9, 2.2); ctx.fill();
  ctx.restore();
  ctx.textAlign = 'center';
  ctx.font = '600 11px ui-monospace, Menlo, monospace';
  ctx.fillStyle = 'rgba(200,220,245,0.75)';
  ctx.fillText('KESTREL', ship.x, ship.y - 26);
}

// ---------- screen space ----------

function drawVignette(ctx, w, h) {
  const g = ctx.createRadialGradient(w / 2, h / 2, h * 0.42, w / 2, h / 2, h * 0.95);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(0,0,0,0.5)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

function gauge(ctx, x, y, label, value, max, color, t, warnFrac) {
  const W = 218;
  ctx.fillStyle = PANEL;
  ctx.fillRect(x - 8, y - 15, W + 16, 27);
  const low = value / max < warnFrac;
  ctx.strokeStyle = low && Math.sin(t * 6) > 0 ? 'rgba(255,80,60,0.95)' : EDGE;
  ctx.strokeRect(x - 8, y - 15, W + 16, 27);
  ctx.fillStyle = DIM;
  ctx.font = '700 11px ui-monospace, Menlo, monospace';
  ctx.textAlign = 'left';
  ctx.fillText(label, x, y + 4);
  const segs = 18;
  const filled = Math.round((value / max) * segs);
  for (let i = 0; i < segs; i += 1) {
    ctx.fillStyle = i < filled ? (low ? '#ff5340' : color) : 'rgba(140,155,180,0.18)';
    ctx.fillRect(x + 44 + i * 8.6, y - 6, 6.4, 11);
  }
  ctx.fillStyle = PANEL;
  ctx.fillRect(x + W - 26, y - 7, 34, 13);
  ctx.fillStyle = low ? '#ff7a68' : INK;
  ctx.font = '700 12px ui-monospace, Menlo, monospace';
  ctx.textAlign = 'right';
  ctx.fillText(`${Math.round((value / max) * 100)}%`, x + W + 4, y + 4);
  ctx.textAlign = 'left';
}

function wrapText(text, maxChars) {
  const words = text.split(' ');
  const lines = [];
  let line = '';
  for (const word of words) {
    if ((line + ' ' + word).trim().length > maxChars) { lines.push(line.trim()); line = word; }
    else line += ' ' + word;
  }
  if (line.trim()) lines.push(line.trim());
  return lines;
}

function drawHud(ctx, game, w, h, t) {
  // Life-support cluster, top-left: the three gauges that keep the ship alive.
  gauge(ctx, 22, 30, 'FUEL', game.fuel, game.fuelMax, '#f0a840', t, 0.2);
  gauge(ctx, 22, 62, 'O₂', game.oxygen, game.o2Max, '#59d7f0', t, 0.25);
  gauge(ctx, 22, 94, 'HULL', game.hull, 100, '#7dd069', t, 0.3);
  if (game.oxygen <= 0 && game.phase === 'flying') {
    ctx.fillStyle = Math.sin(t * 7) > 0 ? '#ff5340' : '#ffb0a0';
    ctx.font = '700 14px ui-monospace, Menlo, monospace';
    ctx.fillText('⚠ NO AIR — REACH A HARBOUR', 22, 128);
  }
  // Mission tracker: the phase, the next true objective, where you are and
  // what your drive can reach — the whole loop at a glance.
  const obj = currentObjective(game);
  const sys = currentSystem(game);
  const lines = wrapText(obj.text, 56);
  const PH = 58 + lines.length * 15;
  ctx.fillStyle = PANEL;
  ctx.fillRect(14, 112, 452, PH);
  ctx.strokeStyle = EDGE;
  ctx.strokeRect(14, 112, 452, PH);
  ctx.fillStyle = '#ffc46b';
  ctx.font = '700 12px ui-monospace, Menlo, monospace';
  ctx.fillText(obj.title, 24, 130);
  ctx.fillStyle = INK;
  ctx.font = '12px ui-monospace, Menlo, monospace';
  lines.forEach((line, i) => ctx.fillText(line, 24, 148 + i * 15));
  ctx.fillStyle = DIM;
  ctx.font = '600 11px ui-monospace, Menlo, monospace';
  const where = game.cruise
    ? `BETWEEN THE STARS · ${game.totalLy.toFixed(1)} LY FLOWN`
    : `${sys.name} · ${distanceFromVesper(sys).toFixed(1)} LY FROM VESPER · ${zoneName(game)}`;
  ctx.fillText(where, 24, 130 + 18 + lines.length * 15);
  ctx.fillText(`DRIVE ${ENGINES[game.engineTier].name} · CRUISE RANGE ~${cruiseRange(game).toFixed(0)} LY · TANKS ${game.fuelMax}/${game.o2Max}`, 24, 130 + 33 + lines.length * 15);
  // Stores, top-centre.
  ctx.fillStyle = PANEL;
  const label = `ORE ${Math.floor(game.ore)}    DATA CORES ${game.data}    ARTIFACTS ${game.artifacts}    CATALOGUE ${game.catalog}    STATION ${modulesBuilt(game)}/5`;
  ctx.font = '700 14px ui-monospace, Menlo, monospace';
  const tw = ctx.measureText(label).width;
  ctx.fillRect(w / 2 - tw / 2 - 14, 12, tw + 28, 30);
  ctx.strokeStyle = EDGE; ctx.strokeRect(w / 2 - tw / 2 - 14, 12, tw + 28, 30);
  ctx.fillStyle = INK;
  ctx.textAlign = 'center';
  ctx.fillText(label, w / 2, 32);
  ctx.textAlign = 'left';
  ctx.fillStyle = DIM;
  ctx.font = '600 11px ui-monospace, Menlo, monospace';
  ctx.fillText('WASD FLY · E SCAN/HARVEST · G GALAXY MAP · M SOUND', 22, h - 14);
}

// The construction panel: VESPER STATION's yard manifest, live while docked.
function drawBuildPanel(ctx, game, w, h) {
  void w; void h;
  const L = panelLayout();
  ctx.fillStyle = 'rgba(8, 12, 22, 0.92)';
  ctx.fillRect(L.x, L.y, L.w, L.h);
  ctx.strokeStyle = 'rgba(255,196,107,0.55)';
  ctx.strokeRect(L.x, L.y, L.w, L.h);
  ctx.fillStyle = '#ffc46b';
  ctx.font = '700 13px ui-monospace, Menlo, monospace';
  ctx.fillText('VESPER STATION — CONSTRUCTION', L.x + 14, L.y + 19);
  ctx.fillStyle = DIM;
  ctx.font = '600 11px ui-monospace, Menlo, monospace';
  ctx.fillText(`IN THE HOLD — ORE ${Math.floor(game.ore)} · DATA CORES ${game.data} · press the number or click a row`, L.x + 14, L.y + 34);
  BUYABLES.forEach((b, i) => {
    const r = L.rows[i];
    const owned = itemOwned(game, b.id);
    const locked = b.requires && !itemOwned(game, b.requires);
    const afford = game.ore >= b.cost.ore && game.data >= b.cost.cores;
    ctx.fillStyle = i % 2 ? 'rgba(140,170,210,0.05)' : 'rgba(0,0,0,0)';
    ctx.fillRect(r.x + 6, r.y + 2, r.w - 12, r.h - 4);
    ctx.font = '700 12px ui-monospace, Menlo, monospace';
    ctx.fillStyle = owned ? '#8fe6a8' : locked ? 'rgba(150,160,175,0.55)' : INK;
    ctx.fillText(`[${i + 1}] ${b.name}`, r.x + 14, r.y + 15);
    ctx.font = '600 10.5px ui-monospace, Menlo, monospace';
    ctx.fillStyle = owned ? 'rgba(143,230,168,0.8)' : 'rgba(160,175,198,0.75)';
    ctx.fillText(b.desc, r.x + 14, r.y + 29);
    ctx.font = '700 11px ui-monospace, Menlo, monospace';
    ctx.textAlign = 'right';
    if (owned) { ctx.fillStyle = '#8fe6a8'; ctx.fillText(b.kind === 'module' ? 'BUILT' : 'FITTED', r.x + r.w - 12, r.y + 15); }
    else if (locked) { ctx.fillStyle = 'rgba(150,160,175,0.6)'; ctx.fillText(`NEEDS ${BUYABLES.find((x) => x.id === b.requires).name}`, r.x + r.w - 12, r.y + 15); }
    else {
      ctx.fillStyle = afford ? '#ffc46b' : '#ff8a75';
      ctx.fillText(b.cost.cores ? `${b.cost.ore} ORE + ${b.cost.cores} CORE` : `${b.cost.ore} ORE`, r.x + r.w - 12, r.y + 15);
    }
    ctx.textAlign = 'left';
  });
}

function drawBanner(ctx, game, w) {
  ctx.save();
  ctx.globalAlpha = Math.min(1, game.bannerT);
  ctx.font = '700 21px ui-monospace, Menlo, monospace';
  ctx.textAlign = 'center';
  const tw = ctx.measureText(game.banner).width;
  ctx.fillStyle = 'rgba(10, 16, 28, 0.82)';
  ctx.fillRect(w / 2 - tw / 2 - 18, 58, tw + 36, 38);
  ctx.strokeStyle = 'rgba(140,220,255,0.6)';
  ctx.strokeRect(w / 2 - tw / 2 - 18, 58, tw + 36, 38);
  ctx.fillStyle = '#bfe9ff';
  ctx.fillText(game.banner, w / 2, 84);
  ctx.restore();
  ctx.textAlign = 'left';
}

function drawPrompt(ctx, text, w, h) {
  ctx.font = '700 15px ui-monospace, Menlo, monospace';
  ctx.textAlign = 'center';
  const tw = ctx.measureText(text).width;
  ctx.fillStyle = 'rgba(10, 16, 28, 0.8)';
  ctx.fillRect(w / 2 - tw / 2 - 14, h - 52, tw + 28, 30);
  ctx.fillStyle = '#ffe1a8';
  ctx.fillText(text, w / 2, h - 32);
  ctx.textAlign = 'left';
}

// The discovery log: the expedition's memory, always on screen. Each entry
// opens with its expedition clock, so the log reads as a timeline.
function drawLog(ctx, game, w, h) {
  const PW = 342;
  const PH = 252;
  const x = w - PW - 16;
  const y = 14;
  void h;
  ctx.fillStyle = PANEL;
  ctx.fillRect(x, y, PW, PH);
  ctx.strokeStyle = EDGE;
  ctx.strokeRect(x, y, PW, PH);
  ctx.fillStyle = '#9fd8ff';
  ctx.font = '700 12px ui-monospace, Menlo, monospace';
  ctx.fillText('DISCOVERY LOG', x + 12, y + 20);
  ctx.fillStyle = 'rgba(140,170,210,0.5)';
  ctx.fillRect(x + 12, y + 27, PW - 24, 1);
  ctx.font = '12px ui-monospace, Menlo, monospace';
  const lines = [];
  for (const entry of game.log) {
    for (const line of wrapText(`${clock(entry.t)}  ${entry.text}`, 44)) lines.push(line);
  }
  const shown = lines.slice(-12);
  shown.forEach((line, i) => {
    const fresh = i >= shown.length - 2;
    ctx.fillStyle = fresh ? 'rgba(226,238,252,0.96)' : 'rgba(178,192,212,0.75)';
    ctx.fillText(line, x + 12, y + 48 + i * 16.5);
  });
}

// Between the stars: stars stream past a still ship, and the only numbers
// that matter count down — light-years, fuel, air.
function drawCruiseView(ctx, game, w, h, t) {
  ctx.fillStyle = '#02030a';
  ctx.fillRect(0, 0, w, h);
  const c = game.cruise;
  const progress = c.done / c.total;
  const cx = w / 2; const cy = h / 2;
  for (let i = 0; i < 170; i += 1) {
    const a = (Math.sin(i * 127.1) * 43758.5453) % 1;
    const ang = Math.abs(a) * Math.PI * 2 + i;
    const seedR = ((i * 67) % 100) / 100;
    const rr = ((seedR + game.time * 0.14 * (0.4 + progress)) % 1) * Math.max(w, h) * 0.62;
    const x0 = cx + Math.cos(ang) * rr * 0.92;
    const y0 = cy + Math.sin(ang) * rr * 0.62;
    const len = 6 + rr * 0.12 * (0.5 + progress);
    ctx.strokeStyle = `rgba(200,220,255,${0.25 + 0.6 * (rr / (Math.max(w, h) * 0.62))})`;
    ctx.lineWidth = rr > 320 ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x0 + Math.cos(ang) * len, y0 + Math.sin(ang) * len * 0.68);
    ctx.stroke();
  }
  drawShip(ctx, { x: cx, y: cy, angle: -0.35, thrusting: true, vx: 0, vy: 0 }, t);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#eef3fa';
  ctx.font = '700 44px ui-monospace, Menlo, monospace';
  ctx.fillText(`${(c.total - c.done).toFixed(1)} LY TO GO`, cx, cy - 120);
  ctx.fillStyle = '#9fd8ff';
  ctx.font = '600 17px ui-monospace, Menlo, monospace';
  ctx.fillText(`CRUISE — ${SYSTEMS[c.to].name} · ${ENGINES[game.engineTier].name}`, cx, cy - 92);
  const bw = 420;
  ctx.fillStyle = 'rgba(140,155,180,0.25)';
  ctx.fillRect(cx - bw / 2, cy + 108, bw, 8);
  ctx.fillStyle = '#ffc46b';
  ctx.fillRect(cx - bw / 2, cy + 108, bw * progress, 8);
  ctx.fillStyle = DIM;
  ctx.font = '600 12px ui-monospace, Menlo, monospace';
  ctx.fillText(`${game.totalLy.toFixed(1)} LIGHT-YEARS FLOWN THIS EXPEDITION`, cx, cy + 140);
  ctx.textAlign = 'left';
}

// The galaxy map: the whole Milky Way for scale — Sagittarius A* burning at
// the core, 26,000 ly away — and, magnified, the local sector where the game
// is actually played: ten systems, real light-year distances, and a range
// ring drawn by what your drive and tanks can actually survive.
function drawGalaxyMap(ctx, game, w, h, t) {
  ctx.fillStyle = 'rgba(2, 3, 9, 0.94)';
  ctx.fillRect(0, 0, w, h);
  // The Milky Way, stylised and small, in the free strip at the top-right:
  // two spiral arms of hashed star-dots around a bright core. It used to
  // sit behind the sector panel, where nobody could see it.
  const gx = w - 190; const gy = 58; const GR = 46;
  for (let i = 0; i < 300; i += 1) {
    const f = ((Math.sin(i * 78.233) * 12543.2) % 1 + 1) % 1;
    const f2 = ((Math.sin(i * 12.9898) * 43758.5453) % 1 + 1) % 1;
    const arm = i % 2;
    const tt = f * 5.6;
    const rr = 5 + f * GR;
    const a = arm * Math.PI + tt * 0.62 + (f2 - 0.5) * 0.35;
    const x = gx + Math.cos(a) * rr;
    const y = gy + Math.sin(a) * rr * 0.62;
    ctx.fillStyle = `rgba(200,214,240,${0.10 + f2 * 0.30})`;
    ctx.fillRect(x, y, f2 > 0.8 ? 2.2 : 1.2, f2 > 0.8 ? 2.2 : 1.2);
  }
  const core = ctx.createRadialGradient(gx, gy, 0, gx, gy, 16);
  core.addColorStop(0, 'rgba(255,240,210,0.9)');
  core.addColorStop(1, 'rgba(255,200,120,0)');
  ctx.fillStyle = core;
  circle(ctx, gx, gy, 16); ctx.fill();
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(240,225,195,0.9)';
  ctx.font = '700 12px ui-monospace, Menlo, monospace';
  ctx.fillText('SAGITTARIUS A*', gx - 58, gy - 2);
  ctx.fillStyle = DIM;
  ctx.font = '600 10.5px ui-monospace, Menlo, monospace';
  ctx.fillText('GALACTIC CORE · 26,000 LY', gx - 58, gy + 13);
  ctx.textAlign = 'left';

  const L = galaxyLayout();
  ctx.fillStyle = 'rgba(10, 15, 26, 0.9)';
  ctx.fillRect(L.x, L.y, L.w, L.h);
  ctx.strokeStyle = EDGE;
  ctx.strokeRect(L.x, L.y, L.w, L.h);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#9fd8ff';
  ctx.font = '700 13px ui-monospace, Menlo, monospace';
  ctx.fillText('LOCAL SECTOR — DISTANCES IN LIGHT-YEARS', L.x + 14, L.y + 22);
  const cur = currentSystem(game);
  const curM = L.markers[game.systemId];
  const range = cruiseRange(game);
  // Range ring around the current system: what this ship, today, can survive.
  ctx.strokeStyle = 'rgba(125,255,176,0.4)';
  ctx.setLineDash([6, 6]);
  circle(ctx, curM.x, curM.y, range * L.scale); ctx.stroke();
  ctx.setLineDash([]);
  // Hop lines from the current system.
  for (const m of L.markers) {
    if (m.id === game.systemId) continue;
    const d = systemDistance(cur, SYSTEMS[m.id]);
    ctx.strokeStyle = d <= range ? 'rgba(140,220,255,0.35)' : 'rgba(255,110,90,0.16)';
    ctx.beginPath(); ctx.moveTo(curM.x, curM.y); ctx.lineTo(m.x, m.y); ctx.stroke();
  }
  // Label placement: the home cluster (Vesper, Centauri, Barnard, Tau) sits
  // within a few pixels at sector scale, so labels fan out around their
  // markers by cluster level — each on its own row, each with a leader line
  // back to its star — instead of stacking into one smudge.
  const LABEL_OFF = [
    [0, -16, 0, 22], [48, -38, 48, -16], [-50, 6, -50, 28], [0, 28, 0, 50],
    [54, 50, 54, 72], [-56, -38, -56, -16], [0, -60, 0, -38], [62, -60, 62, -38],
  ];
  const placedAt = [];
  for (const m of L.markers) {
    const s = SYSTEMS[m.id];
    const isCur = m.id === game.systemId;
    const isSel = m.id === game.mapSel;
    const visited = game.visited.includes(m.id);
    if (isSel) {
      ctx.strokeStyle = `rgba(255,196,107,${0.7 + 0.3 * Math.sin(t * 4)})`;
      ctx.lineWidth = 2;
      circle(ctx, m.x, m.y, 13); ctx.stroke();
      ctx.lineWidth = 1;
    }
    ctx.fillStyle = isCur ? '#ffffff' : visited ? '#8fe6a8' : s.kind === 'signal' ? '#ffc46b' : 'rgba(190,200,216,0.85)';
    circle(ctx, m.x, m.y, isCur ? 5.5 : 4.2); ctx.fill();
    if (s.kind === 'signal') { ctx.strokeStyle = '#ffc46b'; circle(ctx, m.x, m.y, 8.5); ctx.stroke(); }
    const level = placedAt.filter((p) => Math.hypot(p.x - m.x, p.y - m.y) < 62).length;
    placedAt.push(m);
    const [ndx, ndy, ddx, ddy] = LABEL_OFF[Math.min(level, LABEL_OFF.length - 1)];
    if (Math.abs(ndx) > 20) {
      ctx.strokeStyle = 'rgba(160,175,198,0.35)';
      ctx.beginPath(); ctx.moveTo(m.x, m.y); ctx.lineTo(m.x + ndx, m.y + ndy - 4); ctx.stroke();
    }
    ctx.font = isSel || isCur ? '700 11.5px ui-monospace, Menlo, monospace' : '600 10.5px ui-monospace, Menlo, monospace';
    ctx.fillStyle = isSel ? '#ffc46b' : 'rgba(215,222,235,0.9)';
    ctx.textAlign = 'center';
    ctx.fillText(s.name, m.x + ndx, m.y + ndy);
    ctx.font = '600 10px ui-monospace, Menlo, monospace';
    ctx.fillStyle = 'rgba(160,175,198,0.8)';
    const d = systemDistance(cur, s);
    ctx.fillText(isCur ? 'YOU ARE HERE' : `${d.toFixed(1)} LY`, m.x + ddx, m.y + ddy);
  }
  // Selected-system readout + the engage button. The readout sits between
  // the sector panel and the button, clear of both — it used to cross the
  // button and print over its label.
  const sel = SYSTEMS[game.mapSel];
  const dSel = systemDistance(cur, sel);
  const e = ENGINES[game.engineTier];
  const fuelNeed = dSel * e.cruiseBurn;
  const o2Need = dSel * e.cruiseO2;
  const inRange = dSel <= range && game.mapSel !== game.systemId;
  ctx.textAlign = 'center';
  ctx.fillStyle = INK;
  ctx.font = '700 14px ui-monospace, Menlo, monospace';
  ctx.fillText(game.mapSel === game.systemId ? `${sel.name} — YOU ARE HERE` : `${sel.name} · ${dSel.toFixed(1)} LY · ${distanceFromVesper(sel).toFixed(1)} LY FROM VESPER`, w / 2, h - 104);
  ctx.font = '600 12px ui-monospace, Menlo, monospace';
  ctx.fillStyle = inRange ? DIM : '#ff8a75';
  ctx.fillText(game.mapSel === game.systemId ? sel.note : `${sel.note}  ·  EST. COST ${fuelNeed.toFixed(0)} FUEL + ${o2Need.toFixed(0)} O₂  ·  YOUR RANGE ~${range.toFixed(0)} LY${inRange ? '' : '  ·  BEYOND RANGE'}`, w / 2, h - 86);
  const b = L.engage;
  ctx.fillStyle = inRange ? 'rgba(255,196,107,0.16)' : 'rgba(120,120,130,0.10)';
  ctx.fillRect(b.x, b.y + 14, b.w, b.h);
  ctx.strokeStyle = inRange ? '#ffc46b' : 'rgba(150,160,175,0.4)';
  ctx.strokeRect(b.x, b.y + 14, b.w, b.h);
  ctx.fillStyle = inRange ? '#ffc46b' : 'rgba(150,160,175,0.6)';
  ctx.font = '700 14px ui-monospace, Menlo, monospace';
  ctx.fillText(inRange ? `ENGAGE CRUISE — ${sel.name}` : 'ENGAGE CRUISE', w / 2, b.y + 41);
  ctx.fillStyle = DIM;
  ctx.font = '600 11px ui-monospace, Menlo, monospace';
  ctx.fillText('↑↓ / CLICK — SELECT · ENTER — ENGAGE · G — CLOSE', w / 2, h - 8);
  ctx.textAlign = 'left';
}

function drawMinimap(ctx, game, w, h) {
  void w;
  const MW = 232; const MH = 176;
  const x = 16; const y = h - MH - 34;
  const sx = MW / WORLD_W; const sy = MH / WORLD_H;
  ctx.fillStyle = PANEL;
  ctx.fillRect(x, y, MW, MH);
  ctx.strokeStyle = EDGE;
  ctx.strokeRect(x, y, MW, MH);
  // Belt + radiation rings.
  ctx.strokeStyle = 'rgba(160,150,140,0.4)';
  circle(ctx, x + STAR.x * sx, y + STAR.y * sy, BELT_RADIUS * sx); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,120,90,0.4)';
  circle(ctx, x + STAR.x * sx, y + STAR.y * sy, RADIATION_RADIUS * sx); ctx.stroke();
  ctx.fillStyle = '#ffd98f';
  circle(ctx, x + STAR.x * sx, y + STAR.y * sy, 4); ctx.fill();
  const st = game.world.station;
  if (st) {
    ctx.strokeStyle = '#a9c6ee';
    ctx.strokeRect(x + st.x * sx - 4, y + st.y * sy - 4, 8, 8);
  }
  const bh = game.world.anomaly;
  if (bh) {
    ctx.strokeStyle = '#ffcf96';
    circle(ctx, x + bh.x * sx, y + bh.y * sy, 6); ctx.stroke();
    ctx.fillStyle = '#000';
    circle(ctx, x + bh.x * sx, y + bh.y * sy, 3); ctx.fill();
  }
  const sig = game.world.signal;
  if (sig) {
    ctx.fillStyle = '#ffc46b';
    ctx.save();
    ctx.translate(x + sig.x * sx, y + sig.y * sy);
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-3.4, -3.4, 6.8, 6.8);
    ctx.restore();
  }
  for (const p of game.world.planets) {
    ctx.fillStyle = p.scanned ? '#8fe6a8' : 'rgba(190,200,216,0.65)';
    circle(ctx, x + p.x * sx, y + p.y * sy, p.scanned ? 3.2 : 2.4); ctx.fill();
  }
  const cam = game.camera ?? game.ship;
  ctx.strokeStyle = 'rgba(200,220,250,0.4)';
  ctx.strokeRect(x + (cam.x - 640) * sx, y + (cam.y - 360) * sy, 1280 * sx, 720 * sy);
  ctx.fillStyle = '#fff';
  circle(ctx, x + game.ship.x * sx, y + game.ship.y * sy, 3.4); ctx.fill();
  ctx.fillStyle = DIM;
  ctx.font = '700 10px ui-monospace, Menlo, monospace';
  ctx.fillText(`SYSTEM MAP — ${game.world.starName ?? 'VESPER'}`, x + 8, y + 14);
}

function drawTitle(ctx, game, w, h) {
  void game;
  ctx.fillStyle = 'rgba(2, 4, 10, 0.45)';
  ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#eef3fa';
  ctx.font = '700 64px ui-monospace, Menlo, monospace';
  ctx.fillText('STARWARD SURVEY', w / 2, h * 0.3);
  ctx.fillStyle = '#9fd8ff';
  ctx.font = '600 19px ui-monospace, Menlo, monospace';
  ctx.fillText('One harbour. Ten systems. A signal 524 light-years out. Build your way there.', w / 2, h * 0.3 + 40);
  ctx.fillStyle = INK;
  ctx.font = '15px ui-monospace, Menlo, monospace';
  const lines = [
    'Pilot the survey ship KESTREL out of VESPER STATION. Explore, scan, harvest.',
    'Haul ore and data cores home and EXPAND the station — refinery, garden, shipyard, lab.',
    'UPGRADE the drive: CHEMICAL, ION, PLASMA, FUSION. Each tier survives longer dark.',
    'Stock, this ship cannot cross the 4.4 ly to the nearest star. Earn the crossing.',
    'Then hop the chain — depots, a black hole, uncharted worlds — and answer the FAR SIGNAL.',
  ];
  lines.forEach((line, i) => ctx.fillText(line, w / 2, h * 0.46 + i * 24));
  ctx.fillStyle = '#ffe1a8';
  ctx.font = '700 18px ui-monospace, Menlo, monospace';
  ctx.fillText('PRESS ENTER TO UNDOCK', w / 2, h * 0.72);
  ctx.fillStyle = DIM;
  ctx.font = '13px ui-monospace, Menlo, monospace';
  ctx.fillText('WASD fly · E scan & harvest · G galaxy map · 1–9 build at the station · M sound · P pause', w / 2, h * 0.72 + 28);
  ctx.textAlign = 'left';
}

function drawEnd(ctx, game, w, h, won) {
  ctx.fillStyle = 'rgba(2, 4, 10, 0.45)';
  ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'center';
  ctx.fillStyle = won ? '#b8f4c8' : '#ff9a8a';
  ctx.font = '700 46px ui-monospace, Menlo, monospace';
  ctx.fillText(won ? 'EXPEDITION COMPLETE' : 'THE LOG ENDS HERE', w / 2, h * 0.3);
  ctx.fillStyle = INK;
  ctx.font = '16px ui-monospace, Menlo, monospace';
  if (won) {
    ctx.fillText('The beacon at THE FAR SIGNAL has an answer at last: a small ship, 524 light-years from home, built larger than it launched.', w / 2, h * 0.3 + 38);
  } else {
    const words = game.loseReason.split(' ');
    let line = ''; let ly = h * 0.3 + 38;
    for (const word of words) {
      if ((line + ' ' + word).length > 72) { ctx.fillText(line.trim(), w / 2, ly); ly += 24; line = word; }
      else line += ' ' + word;
    }
    ctx.fillText(line.trim(), w / 2, ly);
  }
  ctx.font = '700 17px ui-monospace, Menlo, monospace';
  ctx.fillStyle = '#ffe1a8';
  const stats = `LY FLOWN ${game.totalLy.toFixed(0)} · SYSTEMS ${game.visited.length}/10 · STATION ${modulesBuilt(game)}/5 · DRIVE ${ENGINES[game.engineTier].name} · CATALOGUE ${game.catalog} · TIME ${Math.floor(game.time / 60)}:${String(Math.floor(game.time % 60)).padStart(2, '0')}`;
  ctx.fillText(stats, w / 2, h * 0.62);
  ctx.fillStyle = DIM;
  ctx.font = '600 14px ui-monospace, Menlo, monospace';
  ctx.fillText('PRESS ENTER TO FLY AGAIN', w / 2, h * 0.7);
  ctx.textAlign = 'left';
}
