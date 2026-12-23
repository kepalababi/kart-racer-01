# Lantern Drift — Ember Bay Grand Prix

[![make.fun · best-kart-racer-game-20261222-1600](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/kepalababi/kart-racer-01/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/kepalababi/kart-racer-01/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)

Eight karts, four laps, one harbour circuit at dusk. Lantern Drift is an
original top-down kart racer that plays offline in a desktop browser
from its own static files — no build step, no libraries, no network
requests, every pixel and every sound drawn and synthesized in code.

You start fifth on the grid at Ember Bay, under a string of paper
lanterns, with seven named rivals — Mira, Jun, Sable, Otto, Wren, Basil
and Noor — between you and the Lantern Cup. The circuit mixes a fast
harbour sweep, a lantern-hill hairpin, a dockside chicane and a long
back straight, and the whole field is close enough that a clean final
lap still has somebody to beat.

## How it plays

- **Drive** with WASD or the arrow keys. Touch pedals appear on
  coarse-pointer devices.
- **Drift** with SHIFT held through a corner: the kart slides, sparks
  change colour as the charge builds (gold, then blue, then pink), and
  releasing a charged drift fires a boost. Drift long, boost late.
- **Items** come from the glowing ? boxes, five rows of them around the
  lap. A short roulette lands one of four: Ember Boost, Comet Surge
  (longer, and untouchable), Bubble Shield, or an Oil Slick to drop
  behind you. Trailing racers draw the stronger cards; the leader
  mostly gets a slick to defend with. Fire with SPACE.
- **Boost pads** on the asphalt, grass that drags you down, barriers
  that scrape rather than park you, and a marshal push if you do end up
  stuck at walking pace.
- **Race structure**: title screen, grid countdown, four laps with
  sector checkpoints (cutting the infield earns nothing), lap and best
  lap timing, live position, a minimap with the whole field on it, a
  final-lap call, and a results board with every finisher's time.
  R restarts, P pauses, M mutes.

The AI rivals each have their own pace, lane habits and aggression.
They brake for the hairpin, lift off rather than rear-end you, recover
from the grass, pick up items and use them, spin on slicks unless
shielded, and rubber-band just enough to stay in the same postcode.

## Running it

Serve the `game/` folder with any static file server and open it:

```sh
python3 -m http.server 8000 --directory game
# then visit http://127.0.0.1:8000/
```

`main.ts` at the repository root is the hand-in program for the
[make.fun kart racer bounty](https://make.fun/bounty/best-kart-racer-game-20261222-1600):
it copies `game/` and `screenshots/` into the output folder and writes
the dossier with the kit's vendored builder. For a local rehearsal:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Layout

- `game/index.html`, `game/style.css` — the page shell.
- `game/src/track.js` — the Ember Bay spline, sampled centreline,
  arc-distance lookup, item rows and boost pads. Pure math.
- `game/src/race.js` — kart physics, drift boost, items, AI, laps,
  checkpoints and ranking. No DOM; the tests drive whole races here.
- `game/src/render.js` — everything you see, drawn on canvas: dusk
  harbour, curbs, lanterns, karts with helmets and numbers, HUD,
  minimap, title and results.
- `game/src/audio.js` — WebAudio engine note and synthesized cues.
- `game/src/main.js` — input, camera, fixed-step loop, and the staged
  `?shot=` poses the screenshots were taken from.
- `test/logic.test.mjs` — 44 checks: geometry, countdown, three full
  autopilot races to a winner, items, slicks, drift, barriers, pads.
  Run with `node test/logic.test.mjs`.
- `screenshots/` — four real 1280×720 renders of the running game.

MIT licensed. Built for the make.fun bounty "Make the best kart racer
game" — the badges above track the entry live.
