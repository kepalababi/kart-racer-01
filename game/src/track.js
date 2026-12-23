// Ember Bay circuit geometry: a closed Catmull-Rom spline through the
// harbour headland, sampled into a ribbon the physics and the renderer
// both read. Pure math, no DOM — the node tests import this file as-is.

export const TRACK_HALF_WIDTH = 78; // asphalt half-width, world px
export const SHOULDER = 30; // grass strip before the barrier bites

// Control points, clockwise from the start straight on the south shore.
// The loop mixes a fast harbour sweep, a lantern-hill hairpin, a dockside
// chicane and a long back straight so drift boost actually pays off.
const CONTROL = [
  [420, 1180], [900, 1240], [1400, 1220], [1830, 1120],
  [2080, 900], [2030, 640], [1760, 520], [1560, 660],
  [1380, 560], [1240, 330], [980, 240], [700, 330],
  [560, 560], [760, 760], [620, 980], [380, 1040],
];

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t
      + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2
      + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t
      + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2
      + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

export function buildTrack(samplesPerSpan = 48) {
  const pts = [];
  const n = CONTROL.length;
  for (let i = 0; i < n; i++) {
    const p0 = CONTROL[(i - 1 + n) % n];
    const p1 = CONTROL[i];
    const p2 = CONTROL[(i + 1) % n];
    const p3 = CONTROL[(i + 2) % n];
    for (let j = 0; j < samplesPerSpan; j++) {
      pts.push(catmull(p0, p1, p2, p3, j / samplesPerSpan));
    }
  }
  const count = pts.length;
  const cum = new Float64Array(count + 1);
  for (let i = 0; i < count; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % count];
    cum[i + 1] = cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  const length = cum[count];
  const tangent = [];
  const normal = [];
  for (let i = 0; i < count; i++) {
    const a = pts[(i - 1 + count) % count];
    const b = pts[(i + 1) % count];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const m = Math.hypot(dx, dy) || 1;
    tangent.push([dx / m, dy / m]);
    normal.push([-dy / m, dx / m]);
  }
  // Curvature estimate per sample (angle change over a short window);
  // the AI uses it to lift off before the hairpin instead of binning it.
  const curve = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    const a = tangent[(i - 6 + count) % count];
    const b = tangent[(i + 6) % count];
    curve[i] = Math.abs(Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]));
  }
  return { pts, tangent, normal, curve, cum, length, count };
}

export const TRACK = buildTrack();

// Point on the centreline at arc distance s (wraps), shifted sideways by
// `lat` px along the normal. Returns position plus the heading angle.
export function pointAt(track, s, lat = 0) {
  const L = track.length;
  const wrapped = ((s % L) + L) % L;
  // Binary search the cumulative table for the segment holding `wrapped`.
  let lo = 0;
  let hi = track.count;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (track.cum[mid + 1] < wrapped) lo = mid + 1;
    else hi = mid;
  }
  const i = lo % track.count;
  const segLen = track.cum[i + 1] - track.cum[i] || 1;
  const f = Math.min(1, Math.max(0, (wrapped - track.cum[i]) / segLen));
  const a = track.pts[i];
  const b = track.pts[(i + 1) % track.count];
  const nrm = track.normal[i];
  const tan = track.tangent[i];
  return {
    x: a[0] + (b[0] - a[0]) * f + nrm[0] * lat,
    y: a[1] + (b[1] - a[1]) * f + nrm[1] * lat,
    angle: Math.atan2(tan[1], tan[0]),
    index: i,
  };
}

// Nearest centreline sample to (x, y), searching a window around the
// kart's last known index so a hairpin's far leg never steals the match.
// Returns arc distance s, signed lateral offset and the sample index.
export function locate(track, x, y, hintIndex = 0, window = 30) {
  const count = track.count;
  let best = hintIndex;
  let bestD = Infinity;
  for (let k = -window; k <= window; k++) {
    const i = ((hintIndex + k) % count + count) % count;
    const dx = x - track.pts[i][0];
    const dy = y - track.pts[i][1];
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  const p = track.pts[best];
  const nrm = track.normal[best];
  const lat = (x - p[0]) * nrm[0] + (y - p[1]) * nrm[1];
  return { s: track.cum[best], lat, index: best, dist: Math.sqrt(bestD) };
}

// Full scan used once at spawn / staging time, when there is no hint yet.
export function locateAnywhere(track, x, y) {
  return locate(track, x, y, 0, track.count >> 1);
}

export function curvatureAhead(track, index, aheadSamples = 26) {
  let worst = 0;
  for (let k = 0; k < aheadSamples; k += 4) {
    const c = track.curve[(index + k) % track.count];
    if (c > worst) worst = c;
  }
  return worst;
}

// Item-box rows and boost pads sit at fixed fractions of the lap so every
// racer learns the same circuit. Lat offsets spread a row across the road.
export const ITEM_ROWS = [0.16, 0.38, 0.58, 0.79, 0.93];
export const ITEM_LATS = [-46, 0, 46];
export const BOOST_PADS = [
  { frac: 0.27, lat: -30 },
  { frac: 0.5, lat: 34 },
  { frac: 0.7, lat: -34 },
  { frac: 0.985, lat: 0 },
];

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
