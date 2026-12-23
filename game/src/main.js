// Lantern Drift shell: input, camera, the fixed-step loop, and the
// staged ?shot= poses the screenshots are taken from. The race itself
// lives in race.js; this file only feeds it and draws the result.

import { TRACK, pointAt, locate } from './track.js';
import { createRace, stepRace, autopilotInput } from './race.js';
import { drawRace, drawTitle, drawResults, VIEW_W, VIEW_H } from './render.js';
import { SoundBank } from './audio.js';

const canvas = document.getElementById('game');
canvas.width = VIEW_W;
canvas.height = VIEW_H;
const ctx = canvas.getContext('2d');
const sound = new SoundBank();

const params = new URLSearchParams(location.search);
const shot = params.get('shot');
const seed = Number(params.get('seed') || 7);

let mode = 'title'; // title -> race -> results (mirrors race phase)
let state = createRace(seed);
let paused = false;
let cam = { x: 900, y: 800, zoom: 0.62, time: 0 };
let raceClock = 0;

const keys = new Set();
const touch = { left: false, right: false, gas: false, brake: false, drift: false, item: false };
let itemQueued = false;

function startRace() {
  state = createRace((Math.random() * 1e9) | 0);
  mode = 'race';
  paused = false;
  raceClock = 0;
  const p = state.karts[0];
  cam = { x: p.x, y: p.y, zoom: 0.94, time: cam.time };
}

function playerInput() {
  const left = keys.has('ArrowLeft') || keys.has('KeyA') || touch.left;
  const right = keys.has('ArrowRight') || keys.has('KeyD') || touch.right;
  const gas = keys.has('ArrowUp') || keys.has('KeyW') || touch.gas;
  const brake = keys.has('ArrowDown') || keys.has('KeyS') || touch.brake;
  const drift = keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('KeyK') || touch.drift;
  const useItem = itemQueued || touch.item;
  itemQueued = false;
  return {
    throttle: gas ? 1 : brake ? -1 : 0,
    steer: (right ? 1 : 0) - (left ? 1 : 0),
    drift,
    useItem,
  };
}

addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  sound.unlock();
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === 'Space' || e.code === 'KeyE' || e.code === 'KeyJ') itemQueued = true;
  if (e.code === 'KeyM') sound.toggleMute();
  if (e.code === 'KeyP' && mode === 'race') paused = !paused;
  if (mode === 'title' && (e.code === 'Enter' || e.code === 'Space')) startRace();
  else if (mode === 'results' && (e.code === 'KeyR' || e.code === 'Enter')) startRace();
  else if (mode === 'race' && e.code === 'KeyR') startRace();
});
addEventListener('keyup', (e) => keys.delete(e.code));
canvas.addEventListener('pointerdown', () => {
  sound.unlock();
  if (mode === 'title' || mode === 'results') startRace();
});

// Touch pedals (only shown on coarse pointers via CSS).
for (const btn of document.querySelectorAll('[data-touch]')) {
  const name = btn.dataset.touch;
  const on = (e) => { e.preventDefault(); sound.unlock(); touch[name] = true; if (name === 'item') itemQueued = true; };
  const off = (e) => { e.preventDefault(); touch[name] = false; };
  btn.addEventListener('pointerdown', on);
  btn.addEventListener('pointerup', off);
  btn.addEventListener('pointerleave', off);
  btn.addEventListener('pointercancel', off);
}

// --- screenshot staging ----------------------------------------------------
// Each pose is a real race state built with the game's own simulation,
// frozen for the camera: grid countdown, a mid-pack drift, an item run
// through the boxes, and the results board after a win.
function placeKart(kart, frac, lat, speed) {
  const p = pointAt(TRACK, frac * TRACK.length, lat);
  kart.x = p.x;
  kart.y = p.y;
  kart.angle = p.angle;
  kart.vx = Math.cos(p.angle) * speed;
  kart.vy = Math.sin(p.angle) * speed;
  kart.speed = speed;
  const loc = locate(TRACK, p.x, p.y, p.index);
  kart.index = loc.index;
  kart.s = loc.s;
  kart.lat = lat;
  kart.crossedStart = true;
  kart.nextCheckpoint = frac < 0.25 ? 1 : frac < 0.5 ? 2 : frac < 0.75 ? 3 : 4;
  kart.progress = (kart.lap - 1) * TRACK.length + kart.s;
}

function stageShot(name) {
  state = createRace(11);
  if (name === 'cover') {
    mode = 'race';
    state.countdown = 2.55;
    const p = pointAt(TRACK, -120, 0);
    cam = { x: p.x + 130, y: p.y - 40, zoom: 0.8, time: 1.2 };
    return;
  }
  state.phase = 'racing';
  state.time = 27.4;
  mode = 'race';
  if (name === 'race') {
    const spots = [
      [0.315, -18, 402], [0.332, 30, 415], [0.326, -44, 408], [0.304, 42, 396],
      [0.298, -30, 390], [0.34, -6, 420], [0.29, 8, 384], [0.285, -48, 378],
    ];
    state.karts.forEach((kart, i) => {
      kart.lap = 2;
      kart.bestLap = 12.9 + i * 0.3;
      placeKart(kart, ...spots[i]);
    });
    for (let i = 0; i < 110; i++) stepRace(state, autopilotInput(state, state.karts[0]), 1 / 60);
    const player = state.karts[0];
    player.drifting = 1;
    player.driftCharge = 0.84;
    player.item = 'ember';
    state.message = '';
    cam = { x: player.x + 60, y: player.y, zoom: 0.96, time: 2.4 };
  } else if (name === 'items') {
    const spots = [
      [0.565, 6, 430], [0.583, -38, 418], [0.578, 44, 412], [0.55, -42, 402],
      [0.545, 30, 396], [0.592, 4, 424], [0.536, -6, 390], [0.53, 48, 384],
    ];
    state.karts.forEach((kart, i) => {
      kart.lap = 2;
      kart.bestLap = 12.7 + i * 0.3;
      placeKart(kart, ...spots[i]);
    });
    for (let i = 0; i < 70; i++) stepRace(state, autopilotInput(state, state.karts[0]), 1 / 60);
    const player = state.karts[0];
    player.item = 'comet';
    player.boost = 1.4;
    player.boostKind = 'comet';
    state.karts[1].shield = 6;
    state.slicks.push({ x: player.x - 120, y: player.y + 46, owner: 2, age: 3, life: 22 });
    state.message = '';
    cam = { x: player.x + 40, y: player.y - 10, zoom: 0.96, time: 3.1 };
  } else if (name === 'finish') {
    mode = 'results';
    state.phase = 'results';
    state.time = 56.8;
    const order = [0, 5, 1, 2, 6, 3, 7, 4];
    order.forEach((kartId, place) => {
      const kart = state.karts[kartId];
      kart.lap = 4;
      kart.finished = place < 5;
      kart.finishTime = place < 5 ? 54.2 + place * 1.4 : null;
      kart.bestLap = 12.6 + place * 0.25;
      placeKart(kart, 0.012 - place * 0.012, (place % 2 ? 36 : -36), 330 - place * 14);
      kart.progress = 3 * TRACK.length + (1000 - (kart.finishTime ?? 200 + place));
    });
    state.karts[0].boost = 1.2;
    state.karts[0].boostKind = 'ember';
    const p = state.karts[0];
    cam = { x: p.x + 30, y: p.y, zoom: 0.9, time: 4.2 };
  }
}

if (shot) stageShot(shot);

// --- main loop ---------------------------------------------------------------
let last = performance.now();
let accumulator = 0;
const STEP = 1 / 60;

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  cam.time += dt;

  if (shot) {
    if (mode === 'results') drawResults(ctx, state, cam);
    else drawRace(ctx, state, cam);
    return;
  }

  if (mode === 'title') {
    // Slow aerial pan around the circuit behind the title.
    const p = pointAt(TRACK, (cam.time * 130) % TRACK.length, 0);
    cam.x += (p.x - cam.x) * Math.min(1, dt * 0.7);
    cam.y += (p.y - cam.y) * Math.min(1, dt * 0.7);
    cam.zoom += (0.6 - cam.zoom) * Math.min(1, dt);
    drawTitle(ctx, state, cam, Math.floor(cam.time * 1.6) % 2 === 0);
    sound.setEngine(0, false);
    return;
  }

  if (!paused) {
    accumulator += dt;
    let guard = 0;
    while (accumulator >= STEP && guard < 6) {
      stepRace(state, playerInput(), STEP);
      for (const event of state.events) sound.play(event);
      accumulator -= STEP;
      guard++;
    }
    if (guard === 6) accumulator = 0;
  }

  const player = state.karts[0];
  const lookX = player.x + player.vx * 0.32;
  const lookY = player.y + player.vy * 0.32;
  const follow = Math.min(1, dt * 4.2);
  cam.x += (lookX - cam.x) * follow;
  cam.y += (lookY - cam.y) * follow;
  const targetZoom = state.phase === 'countdown' ? 0.86 : 0.94 - Math.min(0.08, Math.abs(player.speed) / 9000);
  cam.zoom += (targetZoom - cam.zoom) * Math.min(1, dt * 1.6);

  if (state.phase === 'finished' || state.phase === 'results') {
    raceClock += dt;
    if (raceClock > 2.6 || state.phase === 'results') {
      mode = 'results';
      drawResults(ctx, state, cam);
    } else {
      drawRace(ctx, state, cam);
    }
  } else {
    raceClock = 0;
    drawRace(ctx, state, cam);
  }
  if (paused) {
    ctx.fillStyle = 'rgba(10,14,24,0.55)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.fillStyle = '#f5f1e6';
    ctx.font = '900 64px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PAUSED', VIEW_W / 2, VIEW_H / 2);
    ctx.font = '600 24px system-ui, sans-serif';
    ctx.fillText('P to resume · R to restart · M mute', VIEW_W / 2, VIEW_H / 2 + 48);
  }
  sound.setEngine(player.speed / 612, state.phase === 'racing' && !paused);
}

requestAnimationFrame(frame);
