// Starward Survey — the renderer.
//
// Everything on screen is drawn in code: a deep-space backdrop of layered
// starfields and nebulae lit by one hard sun, biome worlds with their own
// weather, the rotating station, and a life-support console of a HUD —
// segmented gauges, a discovery log, a system map, and the galaxy chart.
// The renderer only ever reads the game state; it never changes it, so the
// frame loop can draw the same state twice (staged screenshots do exactly
// that) and see the same picture.
//
// The frame function takes the 2D context, the game state, and the canvas
// size in pixels. The camera lives on the state (the loop keeps it glued to
// the ship); when it is missing the view centres on the ship instead.
import { WORLD_W, WORLD_H, STAR, RADIATION_RADIUS, BELT_RADIUS, SYSTEMS, systemDistance, distanceFromVesper } from './world.js';
import {
  promptFor, BUYABLES, itemOwned, cruiseRange, currentObjective, panelLayout, galaxyLayout,
  ENGINES, zoneName, currentSystem, modulesBuilt, scanSeconds,
} from './game.js';

// ---- palette: deep space, cold consoles, one warm sun --------------------
const INK = '#d9e0ea';
const SOFT = '#aeb8c6';
const DIM = '#7f8a9c';
const FAINT = '#5a6474';
const AMBER = '#e8b34d';
const SKY = '#6fb7e8';
const CYAN = '#5fd4e0';
const LEAF = '#7ec850';
const RUST = '#e05a4e';
const PANEL = 'rgba(7, 11, 20, 0.84)';
const PANEL_SOLID = '#0a0f1c';
const EDGE = 'rgba(148, 168, 198, 0.32)';
const FUEL_C = '#e8a33d';
const O2_C = '#57c8d8';
const HULL_C = '#7ec850';

// ---- tiny drawing helpers -------------------------------------------------
function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function box(ctx, x, y, w, h, fill, edge) {
  rr(ctx, x, y, w, h, 3);
  ctx.fillStyle = fill;
  ctx.fill();
  if (edge) {
    ctx.strokeStyle = edge;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

function txt(ctx, s, x, y, font, color, align = 'left') {
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(s, x, y);
}

function wrapText(ctx, s, maxW) {
  const words = String(s).split(/\s+/);
  const lines = [];
  let cur = '';
  for (const word of words) {
    const test = cur ? `${cur} ${word}` : word;
    if (ctx.measureText(test).width > maxW && cur) {
      lines.push(cur);
      cur = word;
    } else {
      cur = test;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

// Expedition clock for the log: game seconds as MM:SS.
function clock(t) {
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

// A deterministic wobble from one number — used for rock shapes and cloud
// patches so the same world always draws the same way.
function wob(n) {
  const h = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return h - Math.floor(h);
}

function starTone(hue) {
  return `hsl(${hue}, 72%, 66%)`;
}

// Light and shade for a world's disc, by biome.
function biomeTones(biome) {
  switch (biome) {
    case 'lava': return ['#93401f', '#2c1106'];
    case 'barren': return ['#8d8272', '#38332b'];
    case 'ice': return ['#b3c4d6', '#44586c'];
    case 'ocean': return ['#41769f', '#10273c'];
    case 'desert': return ['#b78a58', '#57371f'];
    case 'jungle': return ['#4f7348', '#1c2f17'];
    case 'gas': return ['#ab8c64', '#463420'];
    case 'crystal': return ['#8ea3c6', '#303c58'];
    case 'ruins': return ['#7d7359', '#2b271c'];
    default: return ['#7a8290', '#2e333c'];
  }
}

// ---- backdrop: starfield, nebulae, the sun, the rings ---------------------
function drawBackdrop(ctx, game, w, h, cam) {
  ctx.fillStyle = '#04060c';
  ctx.fillRect(0, 0, w, h);

  const world = game.world;
  // Nebulae first: huge, soft, barely there.
  for (const neb of world.nebulae) {
    const sx = neb.x - cam.x + w / 2;
    const sy = neb.y - cam.y + h / 2;
    if (sx < -neb.r || sx > w + neb.r || sy < -neb.r || sy > h + neb.r) continue;
    const grad = ctx.createRadialGradient(sx, sy, 0, sx, sy, neb.r);
    grad.addColorStop(0, `hsla(${neb.hue}, 60%, 55%, 0.07)`);
    grad.addColorStop(1, 'hsla(220, 60%, 50%, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(sx, sy, neb.r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Parallax starfield: each layer drifts at its own fraction of the camera.
  for (const s of world.stars) {
    const f = 0.22 + s.layer * 0.26;
    let sx = (s.x - cam.x * f) % w;
    let sy = (s.y - cam.y * f) % h;
    if (sx < 0) sx += w;
    if (sy < 0) sy += h;
    const tw = 0.35 + 0.65 * Math.abs(Math.sin(game.time * 0.6 * s.tw + s.s * 9));
    ctx.globalAlpha = tw * (0.35 + s.layer * 0.3);
    ctx.fillStyle = s.layer === 2 ? '#cfe0f2' : '#8fa2bd';
    ctx.beginPath();
    ctx.arc(sx, sy, s.s, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // The sun: a hard disc with a wide glow and slow corona rays.
  const sunX = STAR.x - cam.x + w / 2;
  const sunY = STAR.y - cam.y + h / 2;
  if (sunX > -420 && sunX < w + 420 && sunY > -420 && sunY < h + 420) {
    const glow = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, 420);
    glow.addColorStop(0, `hsla(${world.starHue}, 95%, 62%, 0.34)`);
    glow.addColorStop(0.35, `hsla(${world.starHue}, 90%, 55%, 0.10)`);
    glow.addColorStop(1, 'hsla(40, 90%, 50%, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 420, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `hsla(${world.starHue}, 90%, 70%, 0.16)`;
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 12; i += 1) {
      const a = (i / 12) * Math.PI * 2 + game.time * 0.02;
      ctx.beginPath();
      ctx.moveTo(sunX + Math.cos(a) * (STAR.r + 12), sunY + Math.sin(a) * (STAR.r + 12));
      ctx.lineTo(sunX + Math.cos(a) * (STAR.r + 52 + wob(i * 7) * 40), sunY + Math.sin(a) * (STAR.r + 52 + wob(i * 7) * 40));
      ctx.stroke();
    }
    const disc = ctx.createRadialGradient(sunX - 30, sunY - 30, 8, sunX, sunY, STAR.r);
    disc.addColorStop(0, '#fff6d8');
    disc.addColorStop(0.55, starTone(world.starHue));
    disc.addColorStop(1, `hsl(${world.starHue}, 85%, 42%)`);
    ctx.fillStyle = disc;
    ctx.beginPath();
    ctx.arc(sunX, sunY, STAR.r, 0, Math.PI * 2);
    ctx.fill();
  }

  // The radiation ring and the belt: dashed circles the pilot learns to read.
  ctx.setLineDash([9, 11]);
  ctx.strokeStyle = 'rgba(224, 90, 78, 0.30)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(STAR.x - cam.x + w / 2, STAR.y - cam.y + h / 2, RADIATION_RADIUS, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([4, 12]);
  ctx.strokeStyle = 'rgba(150, 162, 178, 0.22)';
  ctx.beginPath();
  ctx.arc(STAR.x - cam.x + w / 2, STAR.y - cam.y + h / 2, BELT_RADIUS, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
}

// ---- the world: planets, station, rocks, the black hole, the signal ------
function drawPlanet(ctx, game, p, cam, w, h) {
  const sx = p.x - cam.x + w / 2;
  const sy = p.y - cam.y + h / 2;
  const r = p.r;
  if (sx < -r - 80 || sx > w + r + 80 || sy < -r - 80 || sy > h + r + 80) return;
  const [light, dark] = biomeTones(p.biome);
  // Light falls from the star, so the lit side faces it.
  const lx = STAR.x - p.x;
  const ly = STAR.y - p.y;
  const ll = Math.hypot(lx, ly) || 1;
  const gx = sx + (lx / ll) * r * 0.38;
  const gy = sy + (ly / ll) * r * 0.38;
  const shade = ctx.createRadialGradient(gx, gy, r * 0.1, sx, sy, r * 1.05);
  shade.addColorStop(0, light);
  shade.addColorStop(0.7, light);
  shade.addColorStop(1, dark);
  ctx.fillStyle = shade;
  ctx.beginPath();
  ctx.arc(sx, sy, r, 0, Math.PI * 2);
  ctx.fill();

  // Biome weather, clipped to the disc.
  ctx.save();
  ctx.beginPath();
  ctx.arc(sx, sy, r, 0, Math.PI * 2);
  ctx.clip();
  if (p.biome === 'gas') {
    for (let i = 0; i < 5; i += 1) {
      ctx.fillStyle = i % 2 ? 'rgba(255, 235, 200, 0.16)' : 'rgba(40, 24, 10, 0.20)';
      ctx.fillRect(sx - r, sy - r + ((i + 0.5) / 5) * 2 * r - 5 - wob(p.id * 3 + i) * 8, r * 2, 10 + wob(p.id + i) * 6);
    }
  } else if (p.biome === 'ice') {
    ctx.fillStyle = 'rgba(235, 244, 252, 0.75)';
    ctx.beginPath();
    ctx.ellipse(sx, sy - r * 0.82, r * 0.62, r * 0.22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(sx, sy + r * 0.84, r * 0.5, r * 0.18, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (p.biome === 'lava') {
    ctx.strokeStyle = 'rgba(255, 120, 40, 0.75)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i += 1) {
      const ay = sy - r * 0.5 + i * r * 0.5;
      ctx.beginPath();
      ctx.moveTo(sx - r * 0.7, ay + wob(p.id + i) * 12);
      ctx.lineTo(sx - r * 0.2, ay + wob(p.id + i * 5) * 14 - 8);
      ctx.lineTo(sx + r * 0.3, ay + wob(p.id + i * 9) * 10 + 6);
      ctx.lineTo(sx + r * 0.75, ay - wob(p.id + i * 2) * 10);
      ctx.stroke();
    }
  } else if (p.biome === 'ocean') {
    ctx.strokeStyle = 'rgba(230, 244, 255, 0.35)';
    ctx.lineWidth = 5;
    for (let i = 0; i < 3; i += 1) {
      ctx.beginPath();
      ctx.arc(sx + (wob(p.id * 11 + i) - 0.5) * r, sy + (wob(p.id * 7 + i) - 0.5) * r * 0.8, r * (0.25 + wob(p.id + i * 3) * 0.2), Math.PI * 0.15, Math.PI * 0.85);
      ctx.stroke();
    }
  } else if (p.biome === 'crystal') {
    ctx.strokeStyle = 'rgba(220, 235, 255, 0.5)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 4; i += 1) {
      const a = wob(p.id * 13 + i) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(sx + Math.cos(a) * r * 0.2, sy + Math.sin(a) * r * 0.2);
      ctx.lineTo(sx + Math.cos(a + 1.1) * r * 0.85, sy + Math.sin(a + 1.1) * r * 0.85);
      ctx.stroke();
    }
  } else {
    // Barren, desert, jungle, ruins: soft blotches and a few craters.
    for (let i = 0; i < 4; i += 1) {
      ctx.fillStyle = i % 2 ? 'rgba(0, 0, 0, 0.18)' : 'rgba(255, 255, 255, 0.10)';
      ctx.beginPath();
      ctx.ellipse(
        sx + (wob(p.id * 17 + i * 3) - 0.5) * r * 1.1,
        sy + (wob(p.id * 19 + i * 7) - 0.5) * r * 1.1,
        r * (0.2 + wob(p.id + i) * 0.25), r * (0.14 + wob(p.id + i * 5) * 0.16),
        wob(p.id + i * 11) * 3, 0, Math.PI * 2,
      );
      ctx.fill();
    }
  }
  ctx.restore();

  // A ringed giant wears its ring proud of the disc.
  if (p.ring) {
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(-0.32);
    ctx.strokeStyle = 'rgba(214, 200, 170, 0.55)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.65, r * 0.42, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Name above, and what the survey knows about it below.
  txt(ctx, p.name, sx, sy - r - 12, 'bold 12px monospace', INK, 'center');
  if (game.scanning === p) {
    txt(ctx, `${p.scanT.toFixed(1)}s · unscanned`, sx, sy + r + 22, '11px monospace', CYAN, 'center');
  } else if (p.scanned) {
    txt(ctx, `surveyed · hazard ${p.hazard}/5`, sx, sy + r + 22, '11px monospace', DIM, 'center');
  } else {
    txt(ctx, 'unscanned', sx, sy + r + 22, '11px monospace', FAINT, 'center');
  }

  // The scan ring: a cyan arc that fills as the survey runs.
  if (game.scanning === p) {
    const frac = Math.max(0, Math.min(1, p.scanT / scanSeconds(game)));
    ctx.strokeStyle = 'rgba(95, 212, 224, 0.22)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(sx, sy, r + 24, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = CYAN;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(sx, sy, r + 24, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
    ctx.stroke();
  } else if (game.near === p) {
    ctx.setLineDash([5, 7]);
    ctx.strokeStyle = 'rgba(217, 224, 234, 0.28)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(sx, sy, r + 24, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

function drawStation(ctx, game, st, cam, w, h) {
  const sx = st.x - cam.x + w / 2;
  const sy = st.y - cam.y + h / 2;
  const mods = game.modules;
  const big = !st.depot;
  const ringR = big ? 64 : 46;
  const wingL = big ? (mods.solar ? 235 : 190) : 120;
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(st.angle);
  // Solar wings, drawn first so the ring sits over their roots.
  ctx.fillStyle = big && mods.solar ? '#3a6a9a' : '#2a4a6a';
  ctx.fillRect(-wingL, -11, wingL - ringR - 6, 22);
  ctx.fillRect(ringR + 6, -11, wingL - ringR - 6, 22);
  ctx.strokeStyle = 'rgba(180, 210, 240, 0.35)';
  ctx.lineWidth = 1;
  for (let x = -wingL + 12; x < -ringR; x += 14) {
    ctx.beginPath();
    ctx.moveTo(x, -11);
    ctx.lineTo(x, 11);
    ctx.stroke();
  }
  for (let x = ringR + 18; x < wingL; x += 14) {
    ctx.beginPath();
    ctx.moveTo(x, -11);
    ctx.lineTo(x, 11);
    ctx.stroke();
  }
  // The ring, in eight bolted segments.
  ctx.strokeStyle = '#7d8aa0';
  ctx.lineWidth = 10;
  for (let i = 0; i < 8; i += 1) {
    const a0 = (i / 8) * Math.PI * 2 + 0.06;
    ctx.beginPath();
    ctx.arc(0, 0, ringR, a0, a0 + (Math.PI * 2) / 8 - 0.12);
    ctx.stroke();
  }
  ctx.strokeStyle = '#5a6678';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, 0, ringR - 26, 0, Math.PI * 2);
  ctx.stroke();
  // Spokes and hub.
  ctx.strokeStyle = '#8b96a8';
  ctx.lineWidth = 5;
  for (let i = 0; i < 4; i += 1) {
    const a = (i / 4) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 16, Math.sin(a) * 16);
    ctx.lineTo(Math.cos(a) * ringR, Math.sin(a) * ringR);
    ctx.stroke();
  }
  ctx.fillStyle = '#aab4c4';
  ctx.beginPath();
  ctx.arc(0, 0, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#3a4354';
  ctx.beginPath();
  ctx.arc(0, 0, 7, 0, Math.PI * 2);
  ctx.fill();
  // Built modules change the silhouette: tanks, garden dome, crane, dish.
  if (big && mods.refinery) {
    ctx.fillStyle = '#c98a3a';
    ctx.beginPath();
    ctx.arc(Math.cos(0.8) * ringR, Math.sin(0.8) * ringR, 12, 0, Math.PI * 2);
    ctx.arc(Math.cos(0.8) * ringR - 16, Math.sin(0.8) * ringR + 10, 9, 0, Math.PI * 2);
    ctx.fill();
  }
  if (big && mods.garden) {
    ctx.fillStyle = 'rgba(126, 200, 80, 0.85)';
    ctx.beginPath();
    ctx.arc(Math.cos(2.4) * ringR, Math.sin(2.4) * ringR, 13, 0, Math.PI * 2);
    ctx.fill();
  }
  if (big && mods.bay) {
    ctx.strokeStyle = '#d9b34d';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(Math.cos(-0.9) * ringR, Math.sin(-0.9) * ringR);
    ctx.lineTo(Math.cos(-0.9) * (ringR + 34), Math.sin(-0.9) * (ringR + 34));
    ctx.stroke();
    ctx.fillStyle = '#d9b34d';
    ctx.fillRect(Math.cos(-0.9) * (ringR + 34) - 5, Math.sin(-0.9) * (ringR + 34) - 5, 10, 10);
  }
  if (big && mods.lab) {
    ctx.strokeStyle = '#cfe0f2';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(Math.cos(3.9) * ringR, Math.sin(3.9) * ringR, 12, -0.6, Math.PI + 0.6);
    ctx.stroke();
  }
  ctx.restore();
  if (game.phase !== 'title') {
    txt(ctx, st.name, sx, sy - ringR - 34, 'bold 12px monospace', INK, 'center');
  }
}

function drawRocks(ctx, game, cam, w, h) {
  const world = game.world;
  ctx.fillStyle = '#6f6a63';
  ctx.strokeStyle = 'rgba(20, 22, 28, 0.6)';
  ctx.lineWidth = 1;
  for (const rock of world.asteroids) {
    const sx = rock.x - cam.x + w / 2;
    const sy = rock.y - cam.y + h / 2;
    if (sx < -40 || sx > w + 40 || sy < -40 || sy > h + 40) continue;
    const spin = rock.a + game.time * rock.speed * 8;
    ctx.beginPath();
    for (let i = 0; i < rock.jag; i += 1) {
      const a = spin + (i / rock.jag) * Math.PI * 2;
      const rad = rock.r * (0.68 + 0.5 * wob(rock.x * 0.31 + i * 3.7));
      const px = sx + Math.cos(a) * rad;
      const py = sy + Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  // Comets: a bright head with a short tail against their motion.
  for (const c of world.comets) {
    const sx = c.x - cam.x + w / 2;
    const sy = c.y - cam.y + h / 2;
    if (sx < -80 || sx > w + 80 || sy < -80 || sy > h + 80) continue;
    const tail = ctx.createLinearGradient(sx, sy, sx - c.vx * 1.1, sy - c.vy * 1.1);
    tail.addColorStop(0, 'rgba(200, 225, 255, 0.85)');
    tail.addColorStop(1, 'rgba(200, 225, 255, 0)');
    ctx.strokeStyle = tail;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx - c.vx * 1.1, sy - c.vy * 1.1);
    ctx.stroke();
    ctx.fillStyle = '#e8f2ff';
    ctx.beginPath();
    ctx.arc(sx, sy, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawAnomaly(ctx, game, cam, w, h) {
  const an = game.world.anomaly;
  if (!an) return;
  const sx = an.x - cam.x + w / 2;
  const sy = an.y - cam.y + h / 2;
  if (sx < -an.disk - 60 || sx > w + an.disk + 60 || sy < -an.disk - 60 || sy > h + an.disk + 60) return;
  const glow = ctx.createRadialGradient(sx, sy, 0, sx, sy, an.disk * 1.5);
  glow.addColorStop(0, 'rgba(255, 170, 80, 0.20)');
  glow.addColorStop(1, 'rgba(255, 170, 80, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(sx, sy, an.disk * 1.5, 0, Math.PI * 2);
  ctx.fill();
  // The accretion disk: a tilted bright ellipse, brighter on one side.
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(0.42 + Math.sin(game.time * 0.1) * 0.02);
  ctx.strokeStyle = 'rgba(255, 196, 110, 0.9)';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.ellipse(0, 0, an.disk, an.disk * 0.3, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255, 240, 210, 0.85)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.ellipse(0, 0, an.disk * 0.72, an.disk * 0.22, 0, Math.PI * 0.1, Math.PI * 0.9);
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = '#000';
  ctx.beginPath();
  ctx.arc(sx, sy, an.r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 200, 120, 0.5)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(sx, sy, an.r + 2, 0, Math.PI * 2);
  ctx.stroke();
  txt(ctx, an.name, sx, sy - an.disk * 0.42 - 16, 'bold 12px monospace', AMBER, 'center');
  if (!an.scanned) txt(ctx, 'unscanned', sx, sy + an.disk * 0.42 + 22, '11px monospace', FAINT, 'center');
}

function drawSignal(ctx, game, cam, w, h) {
  const sig = game.world.signal;
  if (!sig) return;
  const sx = sig.x - cam.x + w / 2;
  const sy = sig.y - cam.y + h / 2;
  if (sx < -220 || sx > w + 220 || sy < -220 || sy > h + 220) return;
  for (let i = 0; i < 3; i += 1) {
    const ph = ((game.time * 0.55 + i / 3) % 1);
    ctx.strokeStyle = `rgba(232, 179, 77, ${0.5 * (1 - ph)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(sx, sy, 20 + ph * 170, 0, Math.PI * 2);
    ctx.stroke();
  }
  const core = ctx.createRadialGradient(sx, sy, 0, sx, sy, 60);
  core.addColorStop(0, 'rgba(255, 230, 170, 0.9)');
  core.addColorStop(1, 'rgba(255, 230, 170, 0)');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(sx, sy, 60, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffe9b0';
  ctx.beginPath();
  ctx.arc(sx, sy, 7, 0, Math.PI * 2);
  ctx.fill();
  txt(ctx, sig.name, sx, sy - 78, 'bold 12px monospace', AMBER, 'center');
}

function drawShip(ctx, game, cam, w, h) {
  const ship = game.ship;
  const sx = ship.x - cam.x + w / 2;
  const sy = ship.y - cam.y + h / 2;
  // A velocity streak, so speed reads at a glance.
  const sp = Math.hypot(ship.vx, ship.vy);
  if (sp > 40) {
    const bx = sx - (ship.vx / sp) * Math.min(110, sp * 0.32);
    const by = sy - (ship.vy / sp) * Math.min(110, sp * 0.32);
    const grad = ctx.createLinearGradient(sx, sy, bx, by);
    grad.addColorStop(0, 'rgba(217, 224, 234, 0.55)');
    grad.addColorStop(1, 'rgba(217, 224, 234, 0)');
    ctx.strokeStyle = grad;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(bx, by);
    ctx.stroke();
  }
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(ship.angle);
  if (ship.thrusting) {
    ctx.fillStyle = 'rgba(255, 150, 60, 0.9)';
    ctx.beginPath();
    ctx.moveTo(-10, 5);
    ctx.lineTo(-24 - wob(game.time * 40) * 8, 0);
    ctx.lineTo(-10, -5);
    ctx.closePath();
    ctx.fill();
  }
  ctx.shadowColor = 'rgba(220, 230, 245, 0.8)';
  ctx.shadowBlur = 10;
  ctx.fillStyle = '#eef2f8';
  ctx.beginPath();
  ctx.moveTo(15, 0);
  ctx.lineTo(-10, 8);
  ctx.lineTo(-5, 0);
  ctx.lineTo(-10, -8);
  ctx.closePath();
  ctx.fill();
  ctx.shadowBlur = 0;
  // Cockpit glass and navigation lights, so the dart reads as a ship.
  ctx.fillStyle = '#9fd8e8';
  ctx.beginPath();
  ctx.ellipse(6, 0, 3.4, 2.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#e05a4e';
  ctx.beginPath();
  ctx.arc(-8, -7, 1.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#7ec850';
  ctx.beginPath();
  ctx.arc(-8, 7, 1.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  txt(ctx, 'KESTREL', sx, sy - 24, 'bold 10px monospace', SOFT, 'center');
}

function drawParticles(ctx, game, cam, w, h) {
  for (const p of game.particles) {
    const sx = p.x - cam.x + w / 2;
    const sy = p.y - cam.y + h / 2;
    if (sx < 0 || sx > w || sy < 0 || sy > h) continue;
    ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 3));
    ctx.fillStyle = '#ffd9a0';
    ctx.beginPath();
    ctx.arc(sx, sy, p.s, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// ---- the console: gauges, resources, log, objective, map, prompts --------
function drawGauges(ctx, game) {
  const rows = [
    ['FUEL', game.fuel, game.fuelMax, FUEL_C],
    ['O₂', game.oxygen, game.o2Max, O2_C],
    ['HULL', game.hull, 100, HULL_C],
  ];
  const segs = 14;
  rows.forEach(([label, val, max, color], i) => {
    const y = 14 + i * 34;
    box(ctx, 14, y, 236, 28, 'rgba(7, 11, 20, 0.7)', EDGE);
    const frac = Math.max(0, Math.min(1, val / max));
    const low = frac < 0.25;
    txt(ctx, label, 22, y + 19, 'bold 11px monospace', low ? RUST : SOFT);
    const lit = Math.round(frac * segs);
    for (let s = 0; s < segs; s += 1) {
      const bx = 56 + s * 10.4;
      ctx.fillStyle = s < lit ? (low ? RUST : color) : 'rgba(120, 132, 150, 0.22)';
      ctx.fillRect(bx, y + 9, 8, 11);
    }
    txt(ctx, `${Math.ceil((frac * 100))}%`, 212, y + 19, 'bold 11px monospace', low ? RUST : INK);
  });
}

function drawResources(ctx, game, w) {
  const label = `ORE ${Math.floor(game.ore)}    DATA CORES ${game.data}    ARTIFACTS ${game.artifacts}    CATALOGUE ${game.catalog}    STATION ${modulesBuilt(game)}/5`;
  ctx.font = 'bold 13px monospace';
  const tw = ctx.measureText(label).width;
  const cx = (w - tw) / 2 - 16;
  box(ctx, cx, 14, tw + 32, 28, 'rgba(7, 11, 20, 0.7)', EDGE);
  txt(ctx, label, cx + tw / 2 + 16, 33, 'bold 13px monospace', INK, 'center');
}

function drawLog(ctx, game, w) {
  const px = w - 362;
  const pw = 348;
  const ph = 252;
  box(ctx, px, 14, pw, ph, PANEL, EDGE);
  txt(ctx, 'DISCOVERY LOG', px + 12, 34, 'bold 11px monospace', SOFT);
  ctx.strokeStyle = EDGE;
  ctx.beginPath();
  ctx.moveTo(px + 12, 42);
  ctx.lineTo(px + pw - 12, 42);
  ctx.stroke();
  ctx.font = '11px monospace';
  const timeW = ctx.measureText('00:00 ').width;
  const lines = [];
  for (const entry of game.log) {
    const wrapped = wrapText(ctx, entry.text, pw - 24 - timeW);
    wrapped.forEach((line, i) => {
      lines.push({ t: i === 0 ? clock(entry.t) : '', text: line });
    });
  }
  const shown = lines.slice(-13);
  let y = 60;
  for (const line of shown) {
    if (line.t) txt(ctx, line.t, px + 12, y, '11px monospace', DIM);
    txt(ctx, line.text, px + 12 + timeW, y, '11px monospace', INK);
    y += 15;
  }
}

function drawPhase(ctx, game) {
  const obj = currentObjective(game);
  const sys = currentSystem(game);
  const x = 14;
  const pw = 452;
  ctx.font = '12px monospace';
  const body = wrapText(ctx, obj.text, pw - 24);
  const y = 112;
  const ph = 30 + body.length * 16 + 34;
  box(ctx, x, y, pw, ph, 'rgba(7, 11, 20, 0.7)', EDGE);
  txt(ctx, obj.title, x + 12, y + 20, 'bold 13px monospace', AMBER);
  let ly = y + 40;
  for (const line of body) {
    txt(ctx, line, x + 12, ly, '12px monospace', SOFT);
    ly += 16;
  }
  txt(ctx, `${sys.name} · ${distanceFromVesper(sys).toFixed(1)} LY FROM VESPER · ${zoneName(game)}`, x + 12, ly + 4, '11px monospace', DIM);
  txt(ctx, `DRIVE ${ENGINES[game.engineTier].name} · CRUISE RANGE ~${cruiseRange(game).toFixed(0)} LY · TANKS ${game.fuelMax}/${game.o2Max}`, x + 12, ly + 20, '11px monospace', DIM);
}

function drawMinimap(ctx, game) {
  const x = 14;
  const y = 514;
  const pw = 236;
  const ph = 172;
  box(ctx, x, y, pw, ph, 'rgba(7, 11, 20, 0.7)', EDGE);
  const sys = currentSystem(game);
  txt(ctx, `SYSTEM MAP — ${sys.name}`, x + 10, y + 16, 'bold 10px monospace', DIM);
  const ix = x + 8;
  const iy = y + 24;
  const iw = pw - 16;
  const ih = ph - 32;
  const s = Math.min(iw / WORLD_W, ih / WORLD_H);
  const ox = ix + (iw - WORLD_W * s) / 2;
  const oy = iy + (ih - WORLD_H * s) / 2;
  const mx = (wx) => ox + wx * s;
  const my = (wy) => oy + wy * s;
  // Radiation ring, then worlds, then the ship and the station.
  ctx.strokeStyle = 'rgba(224, 90, 78, 0.35)';
  ctx.setLineDash([3, 4]);
  ctx.beginPath();
  ctx.arc(mx(STAR.x), my(STAR.y), RADIATION_RADIUS * s, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.arc(mx(STAR.x), my(STAR.y), 3, 0, Math.PI * 2);
  ctx.fill();
  for (const p of game.world.planets) {
    ctx.fillStyle = p.scanned ? LEAF : '#9aa4b2';
    ctx.beginPath();
    ctx.arc(mx(p.x), my(p.y), 2, 0, Math.PI * 2);
    ctx.fill();
  }
  if (game.world.station) {
    ctx.fillStyle = '#eef2f8';
    ctx.fillRect(mx(game.world.station.x) - 2.5, my(game.world.station.y) - 2.5, 5, 5);
  }
  const cam = game.camera ?? { x: game.ship.x, y: game.ship.y };
  ctx.strokeStyle = 'rgba(217, 224, 234, 0.5)';
  ctx.strokeRect(mx(cam.x - 640), my(cam.y - 360), 1280 * s, 720 * s);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(mx(game.ship.x), my(game.ship.y), 2.5, 0, Math.PI * 2);
  ctx.fill();
}

function drawFooter(ctx) {
  txt(ctx, 'WASD FLY · E SCAN/HARVEST · G GALAXY MAP · M SOUND', 16, 706, '10px monospace', FAINT);
}

function drawPrompt(ctx, game, w) {
  const prompt = promptFor(game);
  if (!prompt) return;
  ctx.font = 'bold 14px monospace';
  const tw = ctx.measureText(prompt).width;
  box(ctx, (w - tw) / 2 - 18, 652, tw + 36, 30, 'rgba(7, 11, 20, 0.85)', 'rgba(232, 179, 77, 0.35)');
  txt(ctx, prompt, w / 2, 672, 'bold 14px monospace', AMBER, 'center');
}

function drawBanner(ctx, game, w) {
  if (!game.banner || game.bannerT <= 0) return;
  ctx.font = 'bold 16px monospace';
  const tw = ctx.measureText(game.banner).width;
  box(ctx, (w - tw) / 2 - 26, 58, tw + 52, 38, 'rgba(7, 11, 20, 0.88)', EDGE);
  txt(ctx, game.banner, w / 2, 83, 'bold 16px monospace', INK, 'center');
}

function drawCruise(ctx, game, w) {
  if (!game.cruise) return;
  const target = SYSTEMS[game.cruise.to];
  const done = game.cruise.done;
  const total = game.cruise.total;
  const label = `CRUISE — ${target.name} · ${done.toFixed(1)} / ${total.toFixed(1)} LY`;
  ctx.font = 'bold 13px monospace';
  const tw = ctx.measureText(label).width;
  const bw = Math.max(tw + 36, 340);
  const bx = (w - bw) / 2;
  box(ctx, bx, 606, bw, 40, 'rgba(7, 11, 20, 0.85)', EDGE);
  txt(ctx, label, w / 2, 622, 'bold 13px monospace', AMBER, 'center');
  const frac = Math.max(0, Math.min(1, done / total));
  ctx.fillStyle = 'rgba(120, 132, 150, 0.25)';
  ctx.fillRect(bx + 18, 630, bw - 36, 6);
  ctx.fillStyle = AMBER;
  ctx.fillRect(bx + 18, 630, (bw - 36) * frac, 6);
}

// ---- title and endings ----------------------------------------------------
function drawTitle(ctx, game, w, h) {
  txt(ctx, 'STARWARD SURVEY', w / 2, 208, 'bold 64px monospace', '#eef2f8', 'center');
  txt(ctx, 'One harbour. Ten systems. A signal 524 light-years out. Build your way there.', w / 2, 248, 'bold 17px monospace', SKY, 'center');
  const lines = [
    'Pilot the survey ship KESTREL out of VESPER STATION. Explore, scan, harvest.',
    'Haul ore and data cores home and EXPAND the station — refinery, garden, shipyard, lab.',
    'UPGRADE the drive: CHEMICAL, ION, PLASMA, FUSION. Each tier survives longer dark.',
    'Stock, this ship cannot cross the 4.4 ly to the nearest star. Earn the crossing.',
    'Then hop the chain — depots, a black hole, uncharted worlds — and answer the FAR SIGNAL.',
  ];
  let y = 322;
  for (const line of lines) {
    txt(ctx, line, w / 2, y, '15px monospace', INK, 'center');
    y += 26;
  }
  const pulse = 0.75 + 0.25 * Math.sin(game.time * 2.2);
  ctx.globalAlpha = pulse;
  txt(ctx, 'PRESS ENTER TO UNDOCK', w / 2, 512, 'bold 18px monospace', AMBER, 'center');
  ctx.globalAlpha = 1;
  txt(ctx, 'WASD fly · E scan & harvest · G galaxy map · 1–9 build at the station · M sound · P pause', w / 2, 542, '13px monospace', SOFT, 'center');
}

function drawEnding(ctx, game, w, h) {
  ctx.fillStyle = 'rgba(3, 5, 10, 0.72)';
  ctx.fillRect(0, 0, w, h);
  if (game.phase === 'won') {
    txt(ctx, 'THE FAR SIGNAL ANSWERS', w / 2, 300, 'bold 42px monospace', AMBER, 'center');
    txt(ctx, 'Five hundred and twenty-four light-years from home, something is listening.', w / 2, 348, '16px monospace', INK, 'center');
    txt(ctx, `The expedition flew ${game.totalLy.toFixed(0)} light-years and catalogued ${game.catalog} worlds to get here.`, w / 2, 378, '16px monospace', INK, 'center');
    txt(ctx, 'PRESS ENTER TO FLY AGAIN', w / 2, 440, 'bold 16px monospace', SOFT, 'center');
  } else {
    txt(ctx, 'THE EXPEDITION ENDS', w / 2, 280, 'bold 42px monospace', RUST, 'center');
    ctx.font = '15px monospace';
    const lines = wrapText(ctx, game.loseReason || 'The ship is lost.', w - 320);
    let y = 330;
    for (const line of lines) {
      txt(ctx, line, w / 2, y, '15px monospace', INK, 'center');
      y += 24;
    }
    txt(ctx, 'PRESS ENTER TO TRY AGAIN', w / 2, y + 40, 'bold 16px monospace', SOFT, 'center');
  }
}

// ---- the construction panel (docked at the shipyard) -----------------------
function drawConstruction(ctx, game) {
  const st = game.world.station;
  if (!game.docked || !st || st.depot) return;
  const L = panelLayout();
  box(ctx, L.x, L.y, L.w, L.h, PANEL_SOLID, EDGE);
  txt(ctx, `${st.name} — CONSTRUCTION`, L.x + 14, L.y + 24, 'bold 13px monospace', AMBER);
  txt(ctx, `IN THE HOLD — ORE ${Math.floor(game.ore)} · DATA CORES ${game.data} · 1–9 / CLICK TO BUILD`, L.x + 14, L.y + 40, '11px monospace', DIM);
  ctx.strokeStyle = EDGE;
  ctx.beginPath();
  ctx.moveTo(L.x + 14, L.y + 50);
  ctx.lineTo(L.x + L.w - 14, L.y + 50);
  ctx.stroke();
  L.rows.forEach((row, i) => {
    const item = BUYABLES[i];
    const owned = itemOwned(game, item.id);
    const req = item.requires ? BUYABLES.find((b) => b.id === item.requires) : null;
    const blocked = req && !itemOwned(game, req.id);
    const y = row.y;
    ctx.strokeStyle = 'rgba(148, 168, 198, 0.14)';
    ctx.beginPath();
    ctx.moveTo(L.x + 14, y + L.rowH - 1);
    ctx.lineTo(L.x + L.w - 14, y + L.rowH - 1);
    ctx.stroke();
    txt(ctx, `[${i + 1}] ${item.name}`, L.x + 14, y + 15, 'bold 12px monospace', owned ? SOFT : INK);
    txt(ctx, item.desc, L.x + 14, y + 30, '11px monospace', DIM);
    let status = '';
    let color = AMBER;
    if (owned) {
      status = 'BUILT';
      color = LEAF;
    } else if (blocked) {
      status = `NEEDS ${req.name}`;
      color = FAINT;
    } else {
      status = `${item.cost.ore} ORE${item.cost.cores ? ` + ${item.cost.cores} CORE` : ''}`;
      color = (game.ore >= item.cost.ore && game.data >= item.cost.cores) ? AMBER : FAINT;
    }
    txt(ctx, status, L.x + L.w - 14, y + 15, 'bold 11px monospace', color, 'right');
  });
  // The dockside line, centred under the station itself.
  const stSx = st.x - (game.camera ?? { x: game.ship.x }).x + 640;
  txt(ctx, 'DOCK FOR AIR · FUEL · REPAIRS · CONSTRUCTION', stSx, 532, '11px monospace', DIM, 'center');
}

// ---- the galaxy map ---------------------------------------------------------
function drawGalaxy(ctx, game, w, h) {
  ctx.fillStyle = 'rgba(3, 5, 10, 0.78)';
  ctx.fillRect(0, 0, w, h);

  // The Milky Way, top right: a spiral of stars around the galactic core.
  const gx0 = 1085;
  const gy0 = 62;
  ctx.fillStyle = '#e8eef8';
  for (let i = 0; i < 90; i += 1) {
    const t = i / 90;
    const a = t * Math.PI * 5.2;
    const rad = 4 + t * 46;
    const px = gx0 + Math.cos(a) * rad * 1.25;
    const py = gy0 + Math.sin(a) * rad * 0.42;
    ctx.globalAlpha = 0.25 + 0.75 * (1 - t);
    ctx.beginPath();
    ctx.arc(px, py, 1.1 + (1 - t) * 1.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  const core = ctx.createRadialGradient(gx0, gy0, 0, gx0, gy0, 16);
  core.addColorStop(0, 'rgba(255, 240, 200, 0.95)');
  core.addColorStop(1, 'rgba(255, 240, 200, 0)');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(gx0, gy0, 16, 0, Math.PI * 2);
  ctx.fill();
  txt(ctx, 'SAGITTARIUS A*', 1030, 52, 'bold 13px monospace', INK, 'right');
  txt(ctx, 'GALACTIC CORE · 26,000 LY', 1030, 70, '11px monospace', DIM, 'right');

  const L = galaxyLayout();
  box(ctx, L.x, L.y, L.w, L.h, PANEL_SOLID, EDGE);
  txt(ctx, 'LOCAL SECTOR — DISTANCES IN LIGHT-YEARS', L.x + 16, L.y + 24, 'bold 12px monospace', INK);

  // The chain: one faint line through every system in order.
  ctx.strokeStyle = 'rgba(200, 80, 70, 0.30)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  L.markers.forEach((m, i) => {
    if (i === 0) ctx.moveTo(m.x, m.y);
    else ctx.lineTo(m.x, m.y);
  });
  ctx.stroke();

  // The cruise range ring around the current system.
  const cur = L.markers[game.systemId];
  const range = cruiseRange(game);
  ctx.setLineDash([6, 8]);
  ctx.strokeStyle = 'rgba(126, 200, 80, 0.45)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(cur.x, cur.y, range * L.scale, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Markers first: a dot for every system, ringed for the current and the
  // selected one. Labels come after, so no label hides a marker.
  const clusterOf = new Map();
  const clusters = [];
  L.markers.forEach((m) => {
    let found = null;
    for (const c of clusters) {
      if (c.some((q) => Math.hypot(q.x - m.x, q.y - m.y) < 62)) { found = c; break; }
    }
    if (!found) { found = []; clusters.push(found); }
    found.push(m);
    clusterOf.set(m.id, found);
  });
  L.markers.forEach((m) => {
    const sys = SYSTEMS[m.id];
    const isSel = m.id === game.mapSel;
    const isCur = m.id === game.systemId;
    const visited = game.visited.includes(m.id);
    ctx.fillStyle = visited || isCur ? starTone(sys.hue) : `hsl(${sys.hue}, 45%, 55%)`;
    ctx.beginPath();
    ctx.arc(m.x, m.y, isCur ? 6 : 4.5, 0, Math.PI * 2);
    ctx.fill();
    if (isCur) {
      ctx.strokeStyle = '#eef2f8';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(m.x, m.y, 9, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (isSel) {
      ctx.strokeStyle = AMBER;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(m.x, m.y, 11, 0, Math.PI * 2);
      ctx.stroke();
    }
  });
  // Labels: a lone system gets its name above and its distance below; a
  // crowded cluster gets one tidy list to its right, a row per system,
  // each row joined to its star by a leader line.
  const listed = new Set();
  L.markers.forEach((m) => {
    const sys = SYSTEMS[m.id];
    const cluster = clusterOf.get(m.id);
    if (cluster.length >= 3) {
      if (listed.has(cluster)) return;
      listed.add(cluster);
      const right = Math.max(...cluster.map((q) => q.x)) + 26;
      const top = cluster.reduce((a, q) => a + q.y, 0) / cluster.length - ((cluster.length - 1) * 18) / 2;
      cluster.forEach((q, i) => {
        const s2 = SYSTEMS[q.id];
        const rowY = top + i * 18;
        const isSel = q.id === game.mapSel;
        const isCur = q.id === game.systemId;
        const label = `${s2.name} — ${distanceFromVesper(s2).toFixed(1)} LY${isCur ? ' · YOU ARE HERE' : ''}`;
        ctx.strokeStyle = 'rgba(148, 168, 198, 0.4)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(q.x, q.y);
        ctx.lineTo(right - 6, rowY - 3);
        ctx.stroke();
        txt(ctx, label, right, rowY, 'bold 11px monospace', isSel ? AMBER : INK);
      });
      return;
    }
    const isSel = m.id === game.mapSel;
    const isCur = m.id === game.systemId;
    txt(ctx, sys.name, m.x, m.y - 17, 'bold 11px monospace', isSel ? AMBER : INK, 'center');
    txt(ctx, `${distanceFromVesper(sys).toFixed(1)} LY`, m.x, m.y + 21, '10px monospace', DIM, 'center');
    if (isCur) txt(ctx, 'YOU ARE HERE', m.x, m.y + 37, '10px monospace', SOFT, 'center');
  });

  // The selected-system readout, clear of the engage button below it.
  const sel = SYSTEMS[game.mapSel];
  const leg = systemDistance(SYSTEMS[game.systemId], sel);
  const inRange = leg <= range;
  const fuelCost = Math.round(leg * ENGINES[game.engineTier].cruiseBurn);
  const o2Cost = Math.round(leg * ENGINES[game.engineTier].cruiseO2);
  txt(ctx, `${sel.name} · ${leg.toFixed(1)} LY · ${distanceFromVesper(sel).toFixed(1)} LY FROM VESPER`, w / 2, h - 104, 'bold 13px monospace', INK, 'center');
  txt(ctx, `${sel.note} · EST. COST ${fuelCost} FUEL + ${o2Cost} O₂ · YOUR RANGE ~${range.toFixed(0)} LY · ${inRange ? 'IN RANGE' : 'BEYOND RANGE'}`, w / 2, h - 86, '12px monospace', AMBER, 'center');

  // The engage button, from the layout the game itself publishes.
  const b = L.engage;
  box(ctx, b.x, b.y, b.w, b.h, inRange ? 'rgba(232, 179, 77, 0.14)' : 'rgba(20, 26, 38, 0.85)', inRange ? AMBER : 'rgba(148, 168, 198, 0.4)');
  txt(ctx, 'ENGAGE CRUISE', b.x + b.w / 2, b.y + 27, 'bold 14px monospace', inRange ? AMBER : DIM, 'center');
  txt(ctx, '↑↓ / CLICK — SELECT · ENTER — ENGAGE · G — CLOSE', w / 2, h - 16, '11px monospace', DIM, 'center');
}

// ---- the frame ---------------------------------------------------------------
export function render(ctx, game, w, h) {
  const cam = game.camera ?? { x: game.ship.x, y: game.ship.y };
  const view = { x: cam.x, y: cam.y };
  if (game.shake > 0) {
    view.x += (Math.random() - 0.5) * game.shake;
    view.y += (Math.random() - 0.5) * game.shake;
  }
  const world = game.world;

  drawBackdrop(ctx, game, w, h, view);
  for (const p of world.planets) drawPlanet(ctx, game, p, view, w, h);
  drawAnomaly(ctx, game, view, w, h);
  drawSignal(ctx, game, view, w, h);
  drawRocks(ctx, game, view, w, h);
  if (world.station) drawStation(ctx, game, world.station, view, w, h);
  drawParticles(ctx, game, view, w, h);
  drawShip(ctx, game, view, w, h);

  if (game.phase === 'title') {
    ctx.fillStyle = 'rgba(4, 6, 12, 0.30)';
    ctx.fillRect(0, 0, w, h);
  }

  drawGauges(ctx, game);
  drawResources(ctx, game, w);
  drawLog(ctx, game, w);
  drawPhase(ctx, game);
  drawMinimap(ctx, game);
  drawFooter(ctx);
  drawBanner(ctx, game, w);
  drawPrompt(ctx, game, w);
  drawCruise(ctx, game, w);
  drawConstruction(ctx, game);

  if (game.phase === 'title') drawTitle(ctx, game, w, h);
  if (game.phase === 'won' || game.phase === 'lost') drawEnding(ctx, game, w, h);
  if (game.mapOpen) drawGalaxy(ctx, game, w, h);
}
