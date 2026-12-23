// Logic tests for Lantern Drift. Run: node test/logic.test.mjs
// Drives the real simulation headlessly: track geometry, countdown,
// laps, items, drift boost, slicks, ranking and three full autopilot
// races that must all reach a winner with sane lap times.

import { TRACK, pointAt, locate, locateAnywhere } from '../game/src/track.js';
import {
  createRace, stepRace, autopilotInput, standings, formatTime, TOTAL_LAPS,
} from '../game/src/race.js';

let passed = 0;
let failed = 0;
function check(name, cond, detail = '') {
  if (cond) { passed++; console.log(`ok   ${name}`); }
  else { failed++; console.log(`FAIL ${name} ${detail}`); }
}
const DT = 1 / 60;

function runSeconds(state, seconds, inputFn) {
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) {
    stepRace(state, inputFn(state), DT);
  }
}
const auto = (state) => autopilotInput(state, state.karts[0]);

// --- track geometry -------------------------------------------------------
check('track length is a real circuit', TRACK.length > 4200 && TRACK.length < 7200,
  `len=${TRACK.length.toFixed(0)}`);
check('track samples closed loop', TRACK.count === 768, `count=${TRACK.count}`);
{
  const p = pointAt(TRACK, 0, 0);
  const q = pointAt(TRACK, TRACK.length, 0);
  check('pointAt wraps at lap length', Math.hypot(p.x - q.x, p.y - q.y) < 0.01);
  const loc = locateAnywhere(TRACK, p.x, p.y);
  check('locate finds start line', loc.s < 40 || loc.s > TRACK.length - 40, `s=${loc.s.toFixed(0)}`);
  const off = pointAt(TRACK, 900, 60);
  const loc2 = locate(TRACK, off.x, off.y, off.index);
  check('lateral offset round-trips', Math.abs(loc2.lat - 60) < 6, `lat=${loc2.lat.toFixed(1)}`);
}

// --- countdown and grid -----------------------------------------------------
{
  const state = createRace(3);
  check('eight karts on the grid', state.karts.length === 8);
  check('player starts P5', state.karts[0].place === 5, `place=${state.karts[0].place}`);
  check('countdown phase first', state.phase === 'countdown');
  runSeconds(state, 2, auto);
  check('still counting down at 2s', state.phase === 'countdown');
  const before = state.karts.map((k) => [k.x, k.y]);
  runSeconds(state, 1.5, auto);
  check('racing after countdown', state.phase === 'racing');
  check('karts launched off the grid',
    state.karts.some((k, i) => Math.hypot(k.x - before[i][0], k.y - before[i][1]) > 30));
}

// --- full autopilot races ---------------------------------------------------
for (const seed of [7, 42, 1234]) {
  const state = createRace(seed);
  let guard = 0;
  while (state.phase !== 'results' && guard < 60 * 420) {
    stepRace(state, auto(state), DT);
    guard++;
  }
  const rows = standings(state);
  const player = state.karts[0];
  check(`seed ${seed}: race reaches results`, state.phase === 'results',
    `phase=${state.phase} t=${state.time.toFixed(0)}`);
  check(`seed ${seed}: winner finished 3 laps`, rows[0].finished && rows[0].lapTimes.length === TOTAL_LAPS,
    `winner=${rows[0].name} laps=${rows[0].lapTimes.length}`);
  check(`seed ${seed}: race time sane (38-240s)`,
    rows[0].finishTime > 38 && rows[0].finishTime < 240,
    `finish=${rows[0].finishTime?.toFixed(1)}`);
  check(`seed ${seed}: player best lap sane (11-70s)`,
    player.bestLap > 11 && player.bestLap < 70, `best=${player.bestLap?.toFixed(1)}`);
  check(`seed ${seed}: most of the field finishes`,
    state.karts.filter((k) => k.finished).length >= 6,
    `finished=${state.karts.filter((k) => k.finished).length}`);
  check(`seed ${seed}: no NaN positions`,
    state.karts.every((k) => Number.isFinite(k.x) && Number.isFinite(k.y) && Number.isFinite(k.progress)));
}

// --- items: pickup, roulette, use -------------------------------------------
{
  const state = createRace(9);
  state.phase = 'racing';
  const player = state.karts[0];
  const box = state.boxes[0];
  player.x = box.x; player.y = box.y;
  player.vx = 0; player.vy = 0;
  const loc = locate(TRACK, player.x, player.y, box ? 100 : 0, 400);
  player.index = loc.index; player.s = loc.s;
  stepRace(state, { throttle: 0, steer: 0, drift: false, useItem: false }, DT);
  check('driving over a box starts the roulette', player.itemTimer > 0);
  check('box deactivates after pickup', box.active === false);
  runSeconds(state, 1.2, () => ({ throttle: 0, steer: 0, drift: false, useItem: false }));
  check('roulette lands an item', player.item !== null, `item=${player.item}`);
  player.item = 'ember';
  stepRace(state, { throttle: 1, steer: 0, drift: false, useItem: true }, DT);
  check('ember item boosts and is consumed', player.boost > 1 && player.item === null);
  player.item = 'slick';
  const slicksBefore = state.slicks.length;
  stepRace(state, { throttle: 1, steer: 0, drift: false, useItem: true }, DT);
  check('slick item drops a slick', state.slicks.length === slicksBefore + 1);
  player.item = 'bubble';
  stepRace(state, { throttle: 1, steer: 0, drift: false, useItem: true }, DT);
  check('bubble item shields', player.shield > 8);
}

// --- slick spin + shield block ----------------------------------------------
{
  const state = createRace(5);
  state.phase = 'racing';
  const victim = state.karts[1];
  state.slicks.push({ x: victim.x, y: victim.y, owner: 0, age: 2, life: 22 });
  stepRace(state, auto(state), DT);
  check('slick spins an unshielded rival', victim.spin > 0.8, `spin=${victim.spin}`);
  const shielded = state.karts[2];
  shielded.shield = 5;
  state.slicks.push({ x: shielded.x, y: shielded.y, owner: 0, age: 2, life: 22 });
  stepRace(state, auto(state), DT);
  check('shield blocks the slick', shielded.spin <= 0 && shielded.shield === 0);
}

// --- drift boost --------------------------------------------------------------
{
  const state = createRace(8);
  state.phase = 'racing';
  const player = state.karts[0];
  const p = pointAt(TRACK, 600, 0);
  player.x = p.x; player.y = p.y; player.angle = p.angle;
  player.vx = Math.cos(p.angle) * 380;
  player.vy = Math.sin(p.angle) * 380;
  player.index = locate(TRACK, p.x, p.y, p.index).index;
  // Hold a drift for a second, then release: charge must convert to boost.
  for (let i = 0; i < 45; i++) {
    stepRace(state, { throttle: 1, steer: 0.35, drift: true, useItem: false }, DT);
  }
  check('drift charges while held', player.drifting === 1 && player.driftCharge > 0.6,
    `charge=${player.driftCharge.toFixed(2)}`);
  stepRace(state, { throttle: 1, steer: 0, drift: false, useItem: false }, DT);
  check('releasing a charged drift boosts', player.boost > 0.5, `boost=${player.boost.toFixed(2)}`);
}

// --- offroad + barrier ---------------------------------------------------------
{
  const state = createRace(8);
  state.phase = 'racing';
  const player = state.karts[0];
  const p = pointAt(TRACK, 600, 240); // well past the barrier
  player.x = p.x; player.y = p.y; player.angle = p.angle;
  player.vx = Math.cos(p.angle) * 300;
  player.vy = Math.sin(p.angle) * 300;
  player.index = locate(TRACK, p.x, p.y, p.index).index;
  stepRace(state, { throttle: 1, steer: 0, drift: false, useItem: false }, DT);
  check('barrier pushes kart back to the shoulder', Math.abs(player.lat) <= 109,
    `lat=${player.lat.toFixed(0)}`);
}

// --- boost pad ------------------------------------------------------------------
{
  const state = createRace(8);
  state.phase = 'racing';
  const player = state.karts[0];
  const pad = state.pads[0];
  player.x = pad.x; player.y = pad.y;
  player.index = locate(TRACK, pad.x, pad.y, 0, 400).index;
  player.s = pad.s;
  stepRace(state, { throttle: 1, steer: 0, drift: false, useItem: false }, DT);
  check('boost pad fires', player.boost > 0.5, `boost=${player.boost.toFixed(2)}`);
}

// --- ranking + formatting ---------------------------------------------------------
{
  const state = createRace(2);
  state.phase = 'racing';
  state.karts.forEach((kart, i) => {
    const p = pointAt(TRACK, 400 + i * 260, 0);
    kart.x = p.x; kart.y = p.y; kart.angle = p.angle;
    kart.vx = 0; kart.vy = 0;
    kart.index = locate(TRACK, p.x, p.y, p.index).index;
    kart.crossedStart = true;
  });
  stepRace(state, auto(state), DT);
  check('ranking follows progress', state.karts[7].place === 1 && state.karts[0].place === 8);
  check('formatTime pads seconds', formatTime(74.6) === '1:14.6', formatTime(74.6));
  check('formatTime handles null', formatTime(null) === '--:--.-');
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
