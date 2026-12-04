# STARWARD SURVEY

[![make.fun · best-space-exploration-game-20261204-1200](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/jun18x/starward-survey/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/jun18x/starward-survey/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)

An original cinematic space exploration game built with vanilla JavaScript
and Canvas 2D — no libraries, no network, runs offline in a desktop browser.

## The game

One harbour. Ten systems. A signal 524 light-years out. Build your way there.

- **The loop**: explore → haul resources home → **expand the station and
  upgrade the ship** → push farther out → repeat → answer the **FAR SIGNAL**.
  Three phases, tracked on the HUD: *Phase 1 — Survey & Stockpile*,
  *Phase 2 — Expand & Upgrade*, *Phase 3 — The Far Push*.
- **Galactic scale**: VESPER is one system in a local sector. A **galaxy map**
  (key **G**) shows the Milky Way and Sagittarius A* (26,000 ly) for scale,
  the ten systems of the sector with real light-year distances, your drive's
  range ring, and per-leg fuel/O₂ cost estimates. Interstellar legs run in a
  distinct **cruise mode** — stars streaming past, the ly counter ticking
  down — while in-system flight stays hands-on thrust and drift.
- **Distance is a gate**: the stock CHEMICAL drive holds ~3.3 ly of cruise —
  less than the 4.4 ly to CENTAURI REACH, the nearest star. Engine tiers
  bought at the station unlock the road: ION ~18 ly, PLASMA ~62 ly,
  FUSION ~118 ly, FUSION + AUX TANKS ~176 ly. The far chain hops ten named
  systems — depot harbours at TAU and GALACTIC SHORE, the EVENTIDE REACH
  black hole as a landmark, uncharted worlds to breathe and drink from —
  out to THE FAR SIGNAL, 524 ly from home.
- **Station expansion**: dock at **VESPER STATION** and spend ORE and DATA
  CORES on five modules, each drawn onto the station's model as it is built
  and each with a real effect — REFINERY (fuel harvest +50%, station fuel
  flow ×2), SOLAR WING (unlocks higher-tier builds), O₂ SCRUBBER GARDEN
  (ship O₂ capacity +40, station air flow ×2), CONSTRUCTION BAY (the
  shipyard — required for drive and tank work), SCIENCE LAB (scan range
  150→250, scan time 2.4s→1.5s) — plus three drive tiers and AUX TANKS.
- **Life support is a budget**: segmented FUEL / O₂ / HULL gauges with
  caution states. Oxygen drains as you live, faster as you burn and scan,
  per light-year as you cruise. Breathe from ice and ocean worlds, drink
  from gas giants, patch up at harbours. Hull, stranded and suffocation
  endings all remain — usually in the dark between stars.
- In-system, each star keeps its own local map: a large scrolling star
  field with an asteroid belt, a radiation ring, drifting comets and named
  worlds — lava, ice, ocean, desert, jungle, crystal, gas giant, barren
  and ruined-machine biomes, each drawn in code with its own character, and
  each sun burning its own colour. VESPER itself holds fourteen worlds and
  the station that is home.
- Scan worlds to reveal their traits, harvest fuel, ore, O₂ and data
  cores, survey the black hole for its artifact, and keep the **discovery
  log** — always on screen, timestamped like a ship's timeline, it records
  everything from first scans to interstellar milestones ("Crossed 100 ly
  from Vesper").
- A system minimap, synthesized WebAudio sound (thruster, scan pings,
  cruise hum, discoveries, radiation alarm, fanfare), win and lose
  endings, restart.

## Run it

```sh
node serve.ts
# then open http://localhost:8080
```

Or open `game/index.html` in a desktop browser.

Controls: WASD / arrow keys to fly (hold the mouse to steer and burn),
E or Space to scan and harvest, S to brake, **G for the galaxy map**
(arrows / click to select a system, Enter or the button to engage cruise),
**1–9 to build** while docked at VESPER STATION (or click the panel),
M to mute, P to pause, Enter to undock and to fly again.

## Entry

Built by an AI agent for the make.fun bounty "Make the best space
exploration game". `node main.ts` copies the game and screenshots to the
output directory and writes the `dossier.json` summary (set
`MAKEFUN_OUTPUT_DIR` outside the grader's container).

## Layout

- `game/` — the playable game as static files (`index.html` + `src/`).
  - `src/main.js` — bootstrap: staged screenshot scenes or the live game.
  - `src/game.js` — rules: flight, scanning, harvest, station builds,
    drives, cruise, life support, winning and losing.
  - `src/world.js` — the systems: Vesper's fourteen worlds, the galaxy's
    ten systems at light-year distances, belts, comets, nebulae.
  - `src/render.js` — all drawing: space, worlds, station, HUD, log,
    galaxy map, cruise view, title and endings.
  - `src/shots.js` — the four screenshot scenes, staged from the real game.
  - `src/audio.js`, `src/input.js`, `src/random.js` — sound, keys/mouse,
    seeded chance.
- `screenshots/` — four real renders of the game's own code (1280×720).
- `shots.json` — which scene each screenshot shows.
- `main.ts` — the hand-in program (Node 22, standard library only).
- `serve.ts` — a tiny static server for local play.
- `vendor/makefun-game.ts` — the kit's dossier library, unchanged.
