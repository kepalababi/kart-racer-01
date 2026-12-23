// Race simulation for Lantern Drift: kart physics, drift boost, items,
// AI rivals, laps and ranking. No DOM and no rendering — main.js feeds
// it input and draws what it returns, and the node tests drive whole
// races through stepRace with the autopilot below.

import {
  TRACK, TRACK_HALF_WIDTH, SHOULDER, pointAt, locate,
  curvatureAhead, ITEM_ROWS, ITEM_LATS, BOOST_PADS, mulberry32,
} from './track.js';

export const TOTAL_LAPS = 4;
export const RACERS = [
  { name: 'YOU', color: '#ffd23f', suit: '#e4572e', helmet: '#fff3d6' },
  { name: 'MIRA', color: '#ef476f', suit: '#8e2a4e', helmet: '#ffe5ec' },
  { name: 'JUN', color: '#06d6a0', suit: '#0b6e4f', helmet: '#d8fff3' },
  { name: 'SABLE', color: '#9b5de5', suit: '#4a2a7a', helmet: '#efe6ff' },
  { name: 'OTTO', color: '#f15bb5', suit: '#7a2a5c', helmet: '#ffe0f2' },
  { name: 'WREN', color: '#00bbf9', suit: '#075a7a', helmet: '#dcf6ff' },
  { name: 'BASIL', color: '#8ac926', suit: '#43610f', helmet: '#f0ffd8' },
  { name: 'NOOR', color: '#ff8c42', suit: '#8a4416', helmet: '#ffe9d6' },
];

const PLAYER_MAX = 452;
const BOOST_MAX = 612;
const OFFROAD_MAX = 205;
const ACCEL = 395;
const BRAKE = 560;
const REVERSE_MAX = 130;
const KART_R = 17;

export const ITEMS = {
  ember: { label: 'EMBER BOOST', icon: 'flame' },
  bubble: { label: 'BUBBLE SHIELD', icon: 'bubble' },
  slick: { label: 'OIL SLICK', icon: 'slick' },
  comet: { label: 'COMET SURGE', icon: 'comet' },
};

function makeKart(i, rng) {
  // Two-wide grid behind the start line, player in P5 with work to do.
  const order = [4, 0, 1, 2, 3, 5, 6, 7];
  const slot = order[i];
  const row = Math.floor(slot / 2);
  const side = slot % 2 === 0 ? -34 : 34;
  const s = -46 - row * 58;
  const p = pointAt(TRACK, s, side);
  const loc = locate(TRACK, p.x, p.y, p.index);
  return {
    id: i,
    isPlayer: i === 0,
    name: RACERS[i].name,
    color: RACERS[i].color,
    suit: RACERS[i].suit,
    helmet: RACERS[i].helmet,
    x: p.x, y: p.y, angle: p.angle,
    vx: 0, vy: 0, speed: 0,
    steerVis: 0,
    index: loc.index, s: loc.s, lat: loc.lat,
    lap: 1, progress: s, crossedStart: false, nextCheckpoint: 1,
    lapStart: 0, lapTimes: [], bestLap: null,
    finished: false, finishTime: null, place: slot + 1,
    item: null, itemRoll: 0, itemTimer: 0,
    boost: 0, boostKind: null,
    drifting: 0, driftCharge: 0, driftDir: 0,
    spin: 0, shield: 0, invuln: 0,
    offroad: false, wallHit: 0,
    skill: i === 0 ? 1 : 0.9 + rng() * 0.085,
    laneBias: (rng() - 0.5) * 56,
    lanePhase: rng() * Math.PI * 2,
    aggression: 0.4 + rng() * 0.6,
    aiItemAt: 0,
  };
}

export function createRace(seed = 7) {
  const rng = mulberry32(seed);
  const karts = RACERS.map((_, i) => makeKart(i, rng));
  const boxes = [];
  for (const frac of ITEM_ROWS) {
    for (const lat of ITEM_LATS) {
      const p = pointAt(TRACK, frac * TRACK.length, lat);
      boxes.push({ x: p.x, y: p.y, s: frac * TRACK.length, lat, active: true, respawn: 0, phase: rng() * 6.28 });
    }
  }
  const pads = BOOST_PADS.map((pad) => {
    const p = pointAt(TRACK, pad.frac * TRACK.length, pad.lat);
    return { x: p.x, y: p.y, angle: p.angle, s: pad.frac * TRACK.length, lat: pad.lat };
  });
  return {
    seed, rng,
    phase: 'countdown', // countdown -> racing -> finished
    countdown: 3.05,
    time: 0,
    karts, boxes, pads, slicks: [],
    events: [],
    message: '', messageUntil: 0,
    playerPlace: 5,
    winner: null,
  };
}

function emit(state, type, kart, extra = {}) {
  state.events.push({ type, kart: kart ? kart.id : -1, ...extra });
}

function angleWrap(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

// What the AI (and the test autopilot) wants this tick: aim at a point on
// the centreline a little ahead, shifted to the kart's wandering lane,
// and lift off when the road bends hard or a rival fills the windscreen.
export function autopilotInput(state, kart) {
  const lookAhead = 120 + Math.abs(kart.speed) * 0.42;
  const laneWander = Math.sin(state.time * 0.35 + kart.lanePhase) * 22;
  // Pinned on the barrier or deep in the grass: aim back at the middle
  // of the road just ahead instead of the far racing line.
  const recovering = Math.abs(kart.lat) > 88;
  const target = recovering
    ? pointAt(TRACK, kart.s + 95, 0)
    : pointAt(TRACK, kart.s + lookAhead, kart.laneBias + laneWander);
  const want = Math.atan2(target.y - kart.y, target.x - kart.x);
  const diff = angleWrap(want - kart.angle);
  const curve = curvatureAhead(TRACK, kart.index, 30);
  let throttle = 1;
  if (curve > 0.5 && kart.speed > 275) throttle = 0.2;
  else if (curve > 0.36 && kart.speed > 350) throttle = 0.5;
  if (recovering) throttle = Math.min(throttle, 0.75);
  // Spun around: a short reverse to swing the nose, then drive out —
  // holding reverse forever just parks the kart backwards at the cap.
  if (Math.abs(diff) > 1.15) throttle = kart.speed > -28 ? -0.4 : 0.65;
  // Do not rear-end the kart ahead at full chat.
  for (const other of state.karts) {
    if (other === kart) continue;
    const dx = other.x - kart.x;
    const dy = other.y - kart.y;
    const d2 = dx * dx + dy * dy;
    if (d2 < 62 * 62) {
      const ahead = dx * Math.cos(kart.angle) + dy * Math.sin(kart.angle);
      if (ahead > 18 && kart.speed > other.speed + 26) throttle = Math.min(throttle, 0.35);
    }
  }
  const steer = Math.max(-1, Math.min(1, diff * 2.1));
  const drift = Math.abs(diff) > 0.62 && kart.speed > 300 && curve > 0.4;
  return { throttle, steer, drift, useItem: false };
}

function rollItem(state, kart) {
  // Trailing racers draw the strong cards; the leader mostly gets a slick
  // to defend with. Keeps the pack honest without rubber-band magic.
  const place = kart.place;
  const r = state.rng();
  if (place === 1) return r < 0.55 ? 'slick' : r < 0.85 ? 'bubble' : 'ember';
  if (place <= 3) return r < 0.4 ? 'ember' : r < 0.65 ? 'bubble' : r < 0.9 ? 'slick' : 'comet';
  return r < 0.38 ? 'ember' : r < 0.62 ? 'comet' : r < 0.82 ? 'bubble' : 'slick';
}

function useItem(state, kart) {
  if (!kart.item || kart.itemTimer > 0 || kart.finished) return;
  const item = kart.item;
  kart.item = null;
  if (item === 'ember') {
    kart.boost = Math.max(kart.boost, 1.5);
    kart.boostKind = 'ember';
    emit(state, 'boost', kart);
  } else if (item === 'comet') {
    kart.boost = Math.max(kart.boost, 2.6);
    kart.boostKind = 'comet';
    kart.invuln = Math.max(kart.invuln, 2.6);
    emit(state, 'boost', kart, { big: true });
  } else if (item === 'bubble') {
    kart.shield = 9;
    emit(state, 'shield', kart);
  } else if (item === 'slick') {
    const bx = kart.x - Math.cos(kart.angle) * 34;
    const by = kart.y - Math.sin(kart.angle) * 34;
    state.slicks.push({ x: bx, y: by, owner: kart.id, age: 0, life: 22 });
    emit(state, 'slick', kart);
  }
}

function stepKart(state, kart, input, dt) {
  const fx = Math.cos(kart.angle);
  const fy = Math.sin(kart.angle);
  let fwd = kart.vx * fx + kart.vy * fy;
  let side = -kart.vx * fy + kart.vy * fx;
  kart.speed = fwd;

  if (kart.spin > 0) {
    kart.spin -= dt;
    kart.angle += dt * 11 * (kart.spinDir || 1);
    fwd *= Math.max(0, 1 - 3.2 * dt);
    side *= Math.max(0, 1 - 3.2 * dt);
    input = { throttle: 0, steer: 0, drift: false };
  }

  const boosting = kart.boost > 0;
  if (boosting) kart.boost -= dt;
  let top = boosting ? BOOST_MAX : PLAYER_MAX * (kart.isPlayer ? 1 : kart.skill);
  if (!kart.isPlayer && state.phase === 'racing') {
    // Gentle rubber band: the pack stays in the same postcode as the
    // player, so a clean final lap still has someone to beat.
    const player = state.karts[0];
    const gap = player.progress - kart.progress;
    top *= 1 + Math.max(-0.045, Math.min(0.06, gap / 9000));
  }
  if (kart.offroad && !boosting) top = Math.min(top, OFFROAD_MAX);

  if (input.throttle > 0) {
    const headroom = Math.max(0, 1 - fwd / top);
    fwd += ACCEL * input.throttle * (0.35 + 0.65 * headroom) * dt;
    if (boosting) fwd += 330 * dt;
  } else if (input.throttle < 0) {
    if (fwd > 24) fwd -= BRAKE * dt;
    else fwd = Math.max(-REVERSE_MAX, fwd - 240 * dt);
  } else {
    fwd -= fwd * 0.55 * dt; // engine braking
  }
  // Rolling drag, stronger off the asphalt.
  fwd -= fwd * (kart.offroad ? 0.9 : 0.16) * dt;
  if (fwd > top && !boosting) fwd = Math.max(top, fwd - 260 * dt);
  if (boosting && fwd > BOOST_MAX) fwd = BOOST_MAX;

  // Steering: authority grows with speed, then eases at the top end.
  const speedFactor = Math.min(1, Math.abs(fwd) / 150)
    * (1 - 0.32 * Math.min(1, Math.abs(fwd) / PLAYER_MAX));
  const wantDrift = input.drift && Math.abs(input.steer) > 0.25
    && fwd > 185 && kart.spin <= 0;
  if (wantDrift && kart.drifting === 0) {
    kart.drifting = 1;
    kart.driftDir = Math.sign(input.steer);
    kart.driftCharge = 0;
  }
  if (kart.drifting) {
    if (!input.drift || fwd < 130 || kart.spin > 0) {
      if (kart.driftCharge > 0.38) {
        kart.boost = Math.max(kart.boost, 0.55 + kart.driftCharge * 1.15);
        kart.boostKind = 'drift';
        emit(state, 'driftBoost', kart, { charge: kart.driftCharge });
      }
      kart.drifting = 0;
      kart.driftCharge = 0;
    } else {
      kart.driftCharge = Math.min(1, kart.driftCharge + dt / 1.05);
    }
  }
  const turnRate = (kart.drifting ? 3.05 : 2.15) * speedFactor;
  kart.angle += input.steer * turnRate * dt * (fwd < 0 ? -1 : 1);
  kart.steerVis += (input.steer - kart.steerVis) * Math.min(1, dt * 12);

  // Grip: sideways velocity bleeds off fast on asphalt, slower in a
  // drift (that slide is the whole point) and slower still on grass.
  const grip = kart.drifting ? 2.6 : kart.offroad ? 4.2 : 8.5;
  side *= Math.exp(-grip * dt);

  const nfx = Math.cos(kart.angle);
  const nfy = Math.sin(kart.angle);
  kart.vx = nfx * fwd - nfy * side;
  kart.vy = nfy * fwd + nfx * side;
  kart.x += kart.vx * dt;
  kart.y += kart.vy * dt;
  kart.speed = fwd;

  // Where are we on the circuit now? A kart moves at most ~11px a tick,
  // so an arc-distance jump bigger than 60px means a nearby leg of the
  // circuit (the hairpin passes close to the start straight) tried to
  // steal the match — re-locate in a tight window and stay continuous.
  const prevS = kart.s;
  let loc = locate(TRACK, kart.x, kart.y, kart.index);
  let delta = loc.s - prevS;
  if (delta > TRACK.length / 2) delta -= TRACK.length;
  if (delta < -TRACK.length / 2) delta += TRACK.length;
  if (Math.abs(delta) > 60) loc = locate(TRACK, kart.x, kart.y, kart.index, 8);
  kart.index = loc.index;
  kart.s = loc.s;
  kart.lat = loc.lat;
  kart.offroad = Math.abs(loc.lat) > TRACK_HALF_WIDTH;

  // Barrier: the shoulder ends in lantern posts and harbour railings.
  const limit = TRACK_HALF_WIDTH + SHOULDER;
  if (Math.abs(loc.lat) > limit) {
    const p = pointAt(TRACK, loc.s, Math.sign(loc.lat) * limit);
    kart.x = p.x;
    kart.y = p.y;
    const reloc = locate(TRACK, kart.x, kart.y, kart.index);
    kart.index = reloc.index;
    kart.s = reloc.s;
    kart.lat = reloc.lat;
    if (Math.abs(fwd) > 200 && kart.wallHit <= 0) {
      emit(state, 'wall', kart);
      kart.wallHit = 0.5;
    }
    // Slide along the barrier: kill only the outward velocity, keep the
    // tangential part so a scrape costs speed but never parks the kart.
    const nx = -Math.sin(p.angle) * Math.sign(loc.lat);
    const ny = Math.cos(p.angle) * Math.sign(loc.lat);
    const outward = kart.vx * nx + kart.vy * ny;
    if (outward > 0) {
      kart.vx -= nx * outward * 1.25;
      kart.vy -= ny * outward * 1.25;
    }
    kart.vx *= 0.92;
    kart.vy *= 0.92;
  }
  // Marshal push: a kart stuck at walking pace with the throttle down
  // for over a second gets pointed down the road and rolling again.
  if ((state.phase === 'racing' || state.phase === 'finished') && !kart.finished && input.throttle !== 0
    && kart.speed < 42 && kart.speed > -60 && kart.spin <= 0) {
    kart.stuckTime = (kart.stuckTime || 0) + dt;
    if (kart.stuckTime > 1.4) {
      const p = pointAt(TRACK, kart.s + 30, 0);
      kart.angle = p.angle;
      kart.vx = Math.cos(p.angle) * 155;
      kart.vy = Math.sin(p.angle) * 155;
      kart.stuckTime = 0;
      emit(state, 'recover', kart);
    }
  } else {
    kart.stuckTime = 0;
  }
  if (kart.wallHit > 0) kart.wallHit -= dt;
  if (kart.shield > 0) kart.shield -= dt;
  if (kart.invuln > 0) kart.invuln -= dt;

  // Lap bookkeeping: crossing the line forwards after most of a lap.
  const L = TRACK.length;
  if ((state.phase === 'racing' || state.phase === 'finished') && !kart.finished) {
    // Sector checkpoints in order: a lap only counts after the kart has
    // genuinely visited the far side of the circuit.
    if (kart.crossedStart && kart.nextCheckpoint >= 1 && kart.nextCheckpoint <= 3) {
      const gate = L * kart.nextCheckpoint * 0.25;
      if (prevS < gate && kart.s >= gate && kart.s - prevS < L * 0.2) {
        kart.nextCheckpoint += 1;
      }
    }
    if (prevS > L * 0.8 && kart.s < L * 0.2) {
      if (kart.crossedStart && kart.nextCheckpoint > 3 && state.time - kart.lapStart > 12) {
        kart.nextCheckpoint = 1;
        const lapTime = state.time - kart.lapStart;
        kart.lapTimes.push(lapTime);
        if (kart.bestLap === null || lapTime < kart.bestLap) kart.bestLap = lapTime;
        kart.lapStart = state.time;
        if (kart.lap >= TOTAL_LAPS) {
          kart.finished = true;
          kart.finishTime = state.time;
          emit(state, 'finish', kart);
          if (!state.winner) state.winner = kart.id;
          if (kart.isPlayer) {
            state.phase = 'finished';
            state.message = kart.place === 1 ? 'YOU WIN THE LANTERN CUP!' : `FINISH — P${kart.place}`;
            state.messageUntil = state.time + 999;
          }
        } else {
          kart.lap += 1;
          emit(state, 'lap', kart, { lap: kart.lap });
          if (kart.isPlayer && kart.lap === TOTAL_LAPS) {
            state.message = 'FINAL LAP!';
            state.messageUntil = state.time + 2.4;
          }
        }
      } else if (!kart.crossedStart) {
        kart.crossedStart = true;
        kart.lapStart = state.time;
      }
    } else if (prevS < L * 0.2 && kart.s > L * 0.8 && kart.crossedStart && kart.lap > 1) {
      kart.lap -= 1; // reversed back over the line: no free laps
    }
  }
  const lapBase = (kart.lap - 1) * L;
  kart.progress = kart.crossedStart || kart.s < L * 0.5
    ? lapBase + kart.s
    : lapBase + kart.s - L;
  if (kart.finished) kart.progress = TOTAL_LAPS * L + (1000 - kart.finishTime);
}

function interact(state, dt) {
  // Item boxes.
  for (const box of state.boxes) {
    if (!box.active) {
      box.respawn -= dt;
      if (box.respawn <= 0) box.active = true;
      continue;
    }
    for (const kart of state.karts) {
      if (kart.finished || kart.item || kart.itemTimer > 0) continue;
      const dx = kart.x - box.x;
      const dy = kart.y - box.y;
      if (dx * dx + dy * dy < 34 * 34) {
        box.active = false;
        box.respawn = 6;
        kart.itemTimer = 0.85; // roulette spin before the item lands
        kart.pendingItem = rollItem(state, kart);
        emit(state, 'pickup', kart);
        break;
      }
    }
  }
  for (const kart of state.karts) {
    if (kart.itemTimer > 0) {
      kart.itemTimer -= dt;
      kart.itemRoll += dt * 14;
      if (kart.itemTimer <= 0) {
        kart.item = kart.pendingItem;
        kart.pendingItem = null;
        emit(state, 'itemReady', kart, { item: kart.item });
        if (!kart.isPlayer) kart.aiItemAt = state.time + 1.2 + state.rng() * 3.4 / kart.aggression;
      }
    }
  }
  // Boost pads.
  for (const pad of state.pads) {
    for (const kart of state.karts) {
      if (kart.finished) continue;
      const dx = kart.x - pad.x;
      const dy = kart.y - pad.y;
      if (dx * dx + dy * dy < 46 * 46 && kart.boost < 0.7) {
        kart.boost = 0.95;
        kart.boostKind = 'pad';
        emit(state, 'pad', kart);
      }
    }
  }
  // Oil slicks.
  for (let i = state.slicks.length - 1; i >= 0; i--) {
    const slick = state.slicks[i];
    slick.age += dt;
    if (slick.age > slick.life) {
      state.slicks.splice(i, 1);
      continue;
    }
    if (slick.age < 0.8) continue; // the dropper gets clear first
    for (const kart of state.karts) {
      if (kart.id === slick.owner || kart.finished || kart.spin > 0) continue;
      const dx = kart.x - slick.x;
      const dy = kart.y - slick.y;
      if (dx * dx + dy * dy < 30 * 30) {
        if (kart.shield > 0 || kart.invuln > 0) {
          kart.shield = 0;
          state.slicks.splice(i, 1);
          emit(state, 'shieldBlock', kart);
        } else {
          kart.spin = 1.15;
          kart.spinDir = state.rng() < 0.5 ? -1 : 1;
          kart.drifting = 0;
          kart.driftCharge = 0;
          state.slicks.splice(i, 1);
          emit(state, 'spin', kart);
        }
        break;
      }
    }
  }
  // Kart-to-kart: soft bodywork, no teleporting through rivals.
  for (let i = 0; i < state.karts.length; i++) {
    for (let j = i + 1; j < state.karts.length; j++) {
      const a = state.karts[i];
      const b = state.karts[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      const min = KART_R * 2;
      if (d2 > 0.01 && d2 < min * min) {
        const d = Math.sqrt(d2);
        const push = (min - d) / 2;
        const nx = dx / d;
        const ny = dy / d;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
        const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (rel < 0) {
          a.vx += nx * rel * 0.42;
          a.vy += ny * rel * 0.42;
          b.vx -= nx * rel * 0.42;
          b.vy -= ny * rel * 0.42;
          if (rel < -120) emit(state, 'bump', a);
        }
      }
    }
  }
}

function rank(state) {
  const sorted = [...state.karts].sort((a, b) => b.progress - a.progress);
  sorted.forEach((kart, i) => { kart.place = i + 1; });
  state.playerPlace = state.karts[0].place;
  return sorted;
}

export function standings(state) {
  return [...state.karts].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
}

export function stepRace(state, playerInput, dt) {
  state.events.length = 0;
  if (state.phase === 'countdown') {
    const before = Math.ceil(state.countdown);
    state.countdown -= dt;
    const after = Math.ceil(state.countdown);
    if (after !== before && after >= 0) emit(state, 'count', null, { n: after });
    if (state.countdown <= 0) {
      state.phase = 'racing';
      state.time = 0;
      for (const kart of state.karts) kart.lapStart = 0;
      state.message = 'GO!';
      state.messageUntil = 1.1;
      emit(state, 'go', null);
    }
    return state;
  }
  if (state.phase === 'racing' || state.phase === 'finished') {
    state.time += dt;
    for (const kart of state.karts) {
      let input;
      if (kart.finished) {
        // Victory lap: cruise the racing line, never reverse.
        const cruise = autopilotInput(state, kart);
        input = { throttle: 0.32, steer: cruise.steer, drift: false, useItem: false };
      } else if (kart.isPlayer && state.phase === 'racing') {
        input = playerInput;
        if (input.useItem) useItem(state, kart);
      } else {
        input = autopilotInput(state, kart);
        if (!kart.isPlayer && kart.item && state.time >= kart.aiItemAt) {
          useItem(state, kart);
        }
      }
      stepKart(state, kart, input, dt);
    }
    interact(state, dt);
    rank(state);
    if (state.phase === 'finished') {
      // Let the field roll home behind the results, but never wait
      // forever on a rival parked in the scenery.
      const allDone = state.karts.every((k) => k.finished);
      const playerDoneAt = state.karts[0].finishTime ?? state.time;
      if (allDone || state.time - playerDoneAt > 35) state.phase = 'results';
    }
  }
  return state;
}

export function formatTime(sec) {
  if (sec === null || sec === undefined || !Number.isFinite(sec)) return '--:--.-';
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}
