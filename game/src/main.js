// Bootstrap: two ways to run the game.
//
// With ?shot=start|play|station|galaxy&seed=N the page stages one fixed
// scene — the ship, the scanned worlds, the resources, the log — from the
// seed, renders it twice, and raises window.__shotReady for the screenshot
// harness. Without it, the page runs the live expedition: ENTER undocks and
// restarts, P pauses, M mutes. ?seed=N also fixes a normal game's system, so
// a flight is reproducible.
import { createGame, updateGame, panelLayout, galaxyLayout } from './game.js';
import { render } from './render.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';
import { WORLD_W, WORLD_H } from './world.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const status = document.getElementById('status');

function fit() {
  canvas.width = innerWidth;
  canvas.height = innerHeight;
}
addEventListener('resize', fit);
fit();

// Keep the ship framed: the camera follows it, clamped to the world's edges.
function followCamera(game) {
  const x = Math.max(640, Math.min(WORLD_W - 640, game.ship.x));
  const y = Math.max(360, Math.min(WORLD_H - 360, game.ship.y));
  game.camera = { x, y };
}

if (shot) {
  const seed = Number.isInteger(seedParam) ? seedParam : 1;
  const game = stageShot(shot, seed);
  if (!game.camera) followCamera(game);
  render(ctx, game, canvas.width, canvas.height);
  render(ctx, game, canvas.width, canvas.height);
  window.__shotReady = true;
  // A read-only hook so a smoke test can see the staged scene.
  window.__sg = { game: () => game, panelLayout, galaxyLayout };
} else {
  const audio = createAudio();
  const input = createInput(canvas);
  let seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);
  let game = createGame(seed, audio);
  let paused = false;
  let last = performance.now();
  let announced = '';

  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (input.tapped('Enter')) {
      audio.unlock();
      if (game.phase === 'title') game.phase = 'flying';
      else if (game.phase === 'won' || game.phase === 'lost') {
        seed = Math.floor(Math.random() * 4294967296);
        game = createGame(seed, audio);
        game.phase = 'flying';
      }
    }
    if (input.tapped('KeyM')) audio.setMuted(!audio.isMuted());
    if (input.tapped('KeyP') && game.phase === 'flying') paused = !paused;
    if (!paused) updateGame(game, dt, input);
    followCamera(game);
    render(ctx, game, canvas.width, canvas.height);
    const line = `System ${game.systemId}. Catalogue ${game.catalog}. Fuel ${Math.ceil(game.fuel)} of ${game.fuelMax}. Oxygen ${Math.ceil(game.oxygen)} of ${game.o2Max}. Hull ${Math.ceil(game.hull)} percent. ${game.totalLy.toFixed(1)} light-years flown.`;
    if (line !== announced) {
      announced = line;
      if (status) status.textContent = line;
    }
    input.endFrame();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  window.__sg = { game: () => game, panelLayout, galaxyLayout };
}
