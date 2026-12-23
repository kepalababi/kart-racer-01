// Canvas renderer for Lantern Drift. Everything is drawn from code:
// the dusk harbour, the asphalt ribbon with its red-white curbs, the
// lanterns that give the cup its name, and eight little karts with
// helmets, numbers and drift sparks. No images, no fonts off the wire.

import { TRACK, TRACK_HALF_WIDTH, pointAt, mulberry32 } from './track.js';
import { TOTAL_LAPS, ITEMS, formatTime, standings } from './race.js';

export const VIEW_W = 1280;
export const VIEW_H = 720;

// --- scenery, scattered once with a fixed seed ---------------------------
const decor = (() => {
  const rng = mulberry32(20261223);
  const items = [];
  const clearOfTrack = (x, y, margin) => {
    for (let i = 0; i < TRACK.count; i += 6) {
      const dx = x - TRACK.pts[i][0];
      const dy = y - TRACK.pts[i][1];
      if (dx * dx + dy * dy < margin * margin) return false;
    }
    return true;
  };
  for (let tries = 0; tries < 2600 && items.length < 240; tries++) {
    const x = -260 + rng() * 2900;
    const y = -260 + rng() * 2100;
    if (!clearOfTrack(x, y, TRACK_HALF_WIDTH + 74)) continue;
    const roll = rng();
    items.push({
      x, y,
      kind: roll < 0.52 ? 'pine' : roll < 0.72 ? 'lantern' : roll < 0.86 ? 'rock' : 'crate',
      scale: 0.75 + rng() * 0.8,
      phase: rng() * 6.28,
    });
  }
  // Lantern posts hugging the circuit edge — the cup's signature.
  const posts = [];
  for (let i = 0; i < TRACK.count; i += 18) {
    const side = (i / 18) % 2 === 0 ? 1 : -1;
    const p = pointAt(TRACK, TRACK.cum[i], side * (TRACK_HALF_WIDTH + 42));
    posts.push({ x: p.x, y: p.y, phase: i * 0.37 });
  }
  // Grandstand + start gantry dressing near the line.
  const gantry = pointAt(TRACK, 0, 0);
  return { items, posts, gantry };
})();

function ribbon(ctx, width, style, dash = null) {
  ctx.beginPath();
  const pts = TRACK.pts;
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < TRACK.count; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
  ctx.lineWidth = width;
  ctx.strokeStyle = style;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (dash) ctx.setLineDash(dash);
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawGround(ctx, cam) {
  // Dusk gradient over the whole world, then harbour water to the south
  // and east where the headland falls away.
  const g = ctx.createLinearGradient(0, -300, 0, 1800);
  g.addColorStop(0, '#2c4a3e');
  g.addColorStop(0.55, '#35604a');
  g.addColorStop(1, '#274a44');
  ctx.fillStyle = g;
  ctx.fillRect(cam.x - 900, cam.y - 700, 1800 + VIEW_W, 1400 + VIEW_H);
  const water = ctx.createLinearGradient(0, 1250, 0, 2100);
  water.addColorStop(0, '#1d4e63');
  water.addColorStop(1, '#123447');
  ctx.fillStyle = water;
  ctx.beginPath();
  ctx.moveTo(-500, 1420);
  ctx.bezierCurveTo(500, 1330, 1300, 1460, 2100, 1360);
  ctx.bezierCurveTo(2600, 1300, 2900, 1420, 3000, 1500);
  ctx.lineTo(3000, 2300);
  ctx.lineTo(-500, 2300);
  ctx.closePath();
  ctx.fill();
  // Moonlit wave strokes.
  ctx.strokeStyle = 'rgba(190,230,255,0.16)';
  ctx.lineWidth = 3;
  const t = cam.time;
  for (let i = 0; i < 26; i++) {
    const x = -300 + ((i * 173 + Math.sin(t * 0.4 + i) * 14) % 3000);
    const y = 1480 + (i % 7) * 95 + Math.sin(t * 0.7 + i * 2) * 5;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + 34, y - 7, x + 72, y);
    ctx.stroke();
  }
  // Mown stripes on the infield grass.
  ctx.save();
  ctx.globalAlpha = 0.07;
  ctx.fillStyle = '#ffffff';
  for (let x = -400; x < 2800; x += 190) ctx.fillRect(x, -400, 95, 2300);
  ctx.restore();
}

function drawTrack(ctx, cam) {
  ribbon(ctx, (TRACK_HALF_WIDTH + 26) * 2, '#8a6b48'); // gravel shoulder
  ribbon(ctx, (TRACK_HALF_WIDTH + 13) * 2, '#e8e3d8'); // curb base
  ribbon(ctx, (TRACK_HALF_WIDTH + 13) * 2, '#c73e3a', [46, 46]); // curb reds
  ribbon(ctx, TRACK_HALF_WIDTH * 2, '#3d4451'); // asphalt
  ribbon(ctx, TRACK_HALF_WIDTH * 2 - 26, '#454e5e'); // worn racing surface
  ribbon(ctx, 5, 'rgba(255,244,214,0.55)', [34, 42]); // centre dashes
  // Tyre-darkened racing line through the bends.
  ctx.save();
  ctx.globalAlpha = 0.16;
  ribbon(ctx, 44, '#14181f');
  ctx.restore();

  // Start / finish checker band + gantry posts.
  const start = pointAt(TRACK, 0, 0);
  ctx.save();
  ctx.translate(start.x, start.y);
  ctx.rotate(start.angle);
  const rows = 3;
  const cols = 10;
  const cellW = 13;
  const cellH = (TRACK_HALF_WIDTH * 2) / cols;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#f5f1e6' : '#1c1f26';
      ctx.fillRect(-rows * cellW / 2 + r * cellW, -TRACK_HALF_WIDTH + c * cellH, cellW, cellH);
    }
  }
  ctx.restore();
  // Gantry banner across the line.
  const left = pointAt(TRACK, 0, -(TRACK_HALF_WIDTH + 30));
  const right = pointAt(TRACK, 0, TRACK_HALF_WIDTH + 30);
  ctx.strokeStyle = '#20242e';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(left.x, left.y);
  ctx.lineTo(right.x, right.y);
  ctx.stroke();
  ctx.save();
  ctx.translate(start.x, start.y);
  ctx.rotate(start.angle + Math.PI / 2);
  ctx.fillStyle = '#ffd23f';
  ctx.font = '900 25px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('★ LANTERN CUP ★', 0, 0);
  ctx.restore();
  void cam;
}

function drawDecor(ctx, cam) {
  const t = cam.time;
  for (const d of decor.items) {
    if (Math.abs(d.x - cam.x) > 950 || Math.abs(d.y - cam.y) > 620) continue;
    ctx.save();
    ctx.translate(d.x, d.y);
    ctx.scale(d.scale, d.scale);
    if (d.kind === 'pine') {
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath(); ctx.ellipse(7, 9, 30, 13, 0, 0, 6.29); ctx.fill();
      for (let tier = 0; tier < 3; tier++) {
        ctx.fillStyle = ['#1e4634', '#276149', '#2f7355'][tier];
        ctx.beginPath();
        ctx.arc(0, -tier * 13, 30 - tier * 7, 0, 6.29);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,214,140,0.85)';
      ctx.beginPath(); ctx.arc(Math.sin(d.phase) * 12, -8, 3.2, 0, 6.29); ctx.fill();
    } else if (d.kind === 'lantern') {
      const glow = 0.75 + Math.sin(t * 2.4 + d.phase) * 0.25;
      const halo = ctx.createRadialGradient(0, 0, 2, 0, 0, 46);
      halo.addColorStop(0, `rgba(255,190,90,${0.5 * glow})`);
      halo.addColorStop(1, 'rgba(255,190,90,0)');
      ctx.fillStyle = halo;
      ctx.beginPath(); ctx.arc(0, 0, 46, 0, 6.29); ctx.fill();
      ctx.fillStyle = '#3a2c20';
      ctx.fillRect(-2.5, -4, 5, 22);
      ctx.fillStyle = '#ffb84d';
      ctx.beginPath(); ctx.arc(0, -10, 8, 0, 6.29); ctx.fill();
      ctx.fillStyle = '#fff0c9';
      ctx.beginPath(); ctx.arc(0, -10, 4, 0, 6.29); ctx.fill();
    } else if (d.kind === 'rock') {
      ctx.fillStyle = '#5c6672';
      ctx.beginPath();
      ctx.moveTo(-22, 12); ctx.lineTo(-10, -14); ctx.lineTo(12, -18);
      ctx.lineTo(24, 8); ctx.lineTo(8, 16); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#78838f';
      ctx.beginPath();
      ctx.moveTo(-10, -14); ctx.lineTo(12, -18); ctx.lineTo(6, 2); ctx.lineTo(-6, 2);
      ctx.closePath(); ctx.fill();
    } else {
      ctx.fillStyle = '#8a5a33';
      ctx.fillRect(-17, -17, 34, 34);
      ctx.strokeStyle = '#6d4423';
      ctx.lineWidth = 4;
      ctx.strokeRect(-17, -17, 34, 34);
      ctx.beginPath();
      ctx.moveTo(-17, -17); ctx.lineTo(17, 17);
      ctx.moveTo(17, -17); ctx.lineTo(-17, 17);
      ctx.stroke();
    }
    ctx.restore();
  }
  // Trackside lantern posts.
  for (const p of decor.posts) {
    if (Math.abs(p.x - cam.x) > 950 || Math.abs(p.y - cam.y) > 620) continue;
    const glow = 0.7 + Math.sin(t * 2.8 + p.phase) * 0.3;
    const halo = ctx.createRadialGradient(p.x, p.y, 2, p.x, p.y, 40);
    halo.addColorStop(0, `rgba(255,196,96,${0.45 * glow})`);
    halo.addColorStop(1, 'rgba(255,196,96,0)');
    ctx.fillStyle = halo;
    ctx.beginPath(); ctx.arc(p.x, p.y, 40, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#2c2620';
    ctx.beginPath(); ctx.arc(p.x, p.y, 5.5, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#ffcf7d';
    ctx.beginPath(); ctx.arc(p.x, p.y, 3.4, 0, 6.29); ctx.fill();
  }
}

function drawPadsAndBoxes(ctx, state, cam) {
  const t = cam.time;
  for (const pad of state.pads) {
    ctx.save();
    ctx.translate(pad.x, pad.y);
    ctx.rotate(pad.angle);
    const pulse = 0.75 + Math.sin(t * 6) * 0.25;
    ctx.fillStyle = `rgba(255,122,26,${0.28 * pulse})`;
    ctx.beginPath(); ctx.ellipse(0, 0, 52, 34, 0, 0, 6.29); ctx.fill();
    for (let i = -1; i <= 1; i++) {
      ctx.fillStyle = i === 0 ? '#ffd23f' : '#ff8c42';
      ctx.beginPath();
      ctx.moveTo(i * 26 - 13, -19);
      ctx.lineTo(i * 26 + 13, 0);
      ctx.lineTo(i * 26 - 13, 19);
      ctx.lineTo(i * 26 - 4, 0);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
  for (const box of state.boxes) {
    if (!box.active) continue;
    const bob = Math.sin(t * 3 + box.phase) * 4;
    ctx.save();
    ctx.translate(box.x, box.y + bob);
    const halo = ctx.createRadialGradient(0, 0, 2, 0, 0, 44);
    halo.addColorStop(0, 'rgba(120,220,255,0.5)');
    halo.addColorStop(1, 'rgba(120,220,255,0)');
    ctx.fillStyle = halo;
    ctx.beginPath(); ctx.arc(0, 0, 44, 0, 6.29); ctx.fill();
    ctx.rotate(Math.sin(t * 2 + box.phase) * 0.28);
    const grad = ctx.createLinearGradient(-16, -16, 16, 16);
    grad.addColorStop(0, '#aef1ff');
    grad.addColorStop(0.5, '#37b6ff');
    grad.addColorStop(1, '#7c4dff');
    ctx.fillStyle = grad;
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(-17, -17, 34, 34, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 25px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', 0, 2);
    ctx.restore();
  }
  for (const slick of state.slicks) {
    ctx.save();
    ctx.translate(slick.x, slick.y);
    ctx.fillStyle = 'rgba(18,16,28,0.82)';
    ctx.beginPath(); ctx.ellipse(0, 0, 27, 19, slick.age, 0, 6.29); ctx.fill();
    ctx.fillStyle = 'rgba(150,120,255,0.35)';
    ctx.beginPath(); ctx.ellipse(-7, -5, 12, 6, 0.5, 0, 6.29); ctx.fill();
    ctx.restore();
  }
}

function drawKart(ctx, kart, cam) {
  const t = cam.time;
  ctx.save();
  ctx.translate(kart.x, kart.y);
  // Ground shadow first, unrotated.
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath(); ctx.ellipse(3, 6, 27, 17, kart.angle, 0, 6.29); ctx.fill();
  ctx.rotate(kart.angle);

  // Boost flames behind the exhausts.
  if (kart.boost > 0) {
    const len = 34 + Math.sin(t * 42 + kart.id * 3) * 11 + kart.boost * 8;
    for (const off of [-8, 8]) {
      const grad = ctx.createLinearGradient(-20, off, -20 - len, off);
      grad.addColorStop(0, kart.boostKind === 'comet' ? '#b8f4ff' : '#fff3b0');
      grad.addColorStop(0.45, kart.boostKind === 'comet' ? '#37b6ff' : '#ff8c42');
      grad.addColorStop(1, 'rgba(255,60,40,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-19, off - 6);
      ctx.lineTo(-20 - len, off);
      ctx.lineTo(-19, off + 6);
      ctx.closePath();
      ctx.fill();
    }
  }
  // Drift sparks at the rear wheels, colour tiers with charge.
  if (kart.drifting) {
    const tier = kart.driftCharge > 0.75 ? '#ff5d8f' : kart.driftCharge > 0.4 ? '#37b6ff' : '#ffd23f';
    ctx.fillStyle = tier;
    for (let i = 0; i < 7; i++) {
      const back = 16 + ((t * 260 + i * 37 + kart.id * 61) % 30);
      const spread = ((i * 53) % 17) - 8;
      ctx.beginPath();
      ctx.arc(-back, (i % 2 ? 13 : -13) + spread * 0.4, 2.6 - back / 26, 0, 6.29);
      ctx.fill();
    }
  }
  // Wheels.
  ctx.fillStyle = '#191c22';
  const wheel = (x, y, steer) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(steer);
    ctx.beginPath(); ctx.roundRect(-8, -5.5, 16, 11, 4); ctx.fill();
    ctx.fillStyle = '#454e5e';
    ctx.beginPath(); ctx.arc(0, 0, 3.4, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#191c22';
    ctx.restore();
  };
  wheel(15, -16, kart.steerVis * 0.42);
  wheel(15, 16, kart.steerVis * 0.42);
  wheel(-15, -17, 0);
  wheel(-15, 17, 0);
  // Body: nose cone, side pods, seat and rear wing.
  ctx.fillStyle = kart.color;
  ctx.beginPath();
  ctx.moveTo(27, 0);
  ctx.quadraticCurveTo(24, -11, 10, -13);
  ctx.lineTo(-14, -15);
  ctx.quadraticCurveTo(-23, -15, -23, -6);
  ctx.lineTo(-23, 6);
  ctx.quadraticCurveTo(-23, 15, -14, 15);
  ctx.lineTo(10, 13);
  ctx.quadraticCurveTo(24, 11, 27, 0);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.beginPath();
  ctx.moveTo(26, 0);
  ctx.quadraticCurveTo(20, -8, 8, -9);
  ctx.lineTo(8, 0);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = kart.suit;
  ctx.beginPath(); ctx.roundRect(-24, -19, 9, 38, 3); ctx.fill(); // rear wing
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath(); ctx.roundRect(-13, -10, 17, 20, 6); ctx.fill(); // cockpit
  // Driver: shoulders, arms to the wheel, helmet with visor stripe.
  ctx.fillStyle = kart.suit;
  ctx.beginPath(); ctx.arc(-4, 0, 10.5, 0, 6.29); ctx.fill();
  ctx.strokeStyle = kart.suit;
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(11, -6); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, 8); ctx.lineTo(11, 6); ctx.stroke();
  ctx.fillStyle = kart.helmet;
  ctx.beginPath(); ctx.arc(-3, 0, 8.6, 0, 6.29); ctx.fill();
  ctx.fillStyle = kart.color;
  ctx.beginPath(); ctx.arc(-3, 0, 8.6, -0.85, 0.85); ctx.lineTo(-3, 0); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#20242e';
  ctx.beginPath(); ctx.roundRect(2.5, -6.4, 4.6, 12.8, 2.2); ctx.fill(); // visor
  // Racing number on the nose.
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.save();
  ctx.translate(16, 0);
  ctx.rotate(Math.PI / 2);
  ctx.fillText(String(kart.id + 1), 0, 0);
  ctx.restore();
  ctx.restore();

  // Bubble shield + name plate (screen-aligned).
  if (kart.shield > 0 || kart.invuln > 0) {
    ctx.save();
    ctx.translate(kart.x, kart.y);
    ctx.strokeStyle = kart.invuln > 0 ? 'rgba(140,230,255,0.9)' : 'rgba(120,220,255,0.75)';
    ctx.fillStyle = 'rgba(120,220,255,0.14)';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, 34 + Math.sin(t * 5 + kart.id) * 2, 0, 6.29);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  if (!kart.isPlayer) {
    ctx.save();
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    const w = ctx.measureText(kart.name).width + 14;
    ctx.fillStyle = 'rgba(16,20,28,0.62)';
    ctx.beginPath(); ctx.roundRect(kart.x - w / 2, kart.y - 52, w, 19, 9); ctx.fill();
    ctx.fillStyle = '#f5f1e6';
    ctx.fillText(kart.name, kart.x, kart.y - 38);
    ctx.restore();
  }
}

// --- HUD -------------------------------------------------------------------
function panel(ctx, x, y, w, h, alpha = 0.62) {
  ctx.fillStyle = `rgba(14,18,26,${alpha})`;
  ctx.strokeStyle = 'rgba(255,210,63,0.35)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 14);
  ctx.fill();
  ctx.stroke();
}

function drawMinimap(ctx, state) {
  const x = VIEW_W - 252;
  const y = 18;
  const w = 234;
  const h = 158;
  panel(ctx, x, y, w, h, 0.55);
  const sx = (wx) => x + 14 + ((wx + 220) / 2740) * (w - 28);
  const sy = (wy) => y + 12 + ((wy + 60) / 1620) * (h - 24);
  ctx.beginPath();
  TRACK.pts.forEach((p, i) => {
    if (i === 0) ctx.moveTo(sx(p[0]), sy(p[1]));
    else ctx.lineTo(sx(p[0]), sy(p[1]));
  });
  ctx.closePath();
  ctx.strokeStyle = 'rgba(245,241,230,0.85)';
  ctx.lineWidth = 5;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.strokeStyle = '#3d4451';
  ctx.lineWidth = 2.4;
  ctx.stroke();
  for (const kart of state.karts) {
    ctx.fillStyle = kart.color;
    ctx.strokeStyle = kart.isPlayer ? '#ffffff' : 'rgba(0,0,0,0.5)';
    ctx.lineWidth = kart.isPlayer ? 2.4 : 1.2;
    ctx.beginPath();
    ctx.arc(sx(kart.x), sy(kart.y), kart.isPlayer ? 6 : 4.4, 0, 6.29);
    ctx.fill();
    ctx.stroke();
  }
}

function itemIcon(ctx, item, x, y, scale = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  if (item === 'ember' || item === 'comet') {
    const grad = ctx.createLinearGradient(0, 16, 0, -18);
    grad.addColorStop(0, item === 'comet' ? '#37b6ff' : '#e4572e');
    grad.addColorStop(0.6, item === 'comet' ? '#b8f4ff' : '#ff8c42');
    grad.addColorStop(1, '#fff3b0');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, -19);
    ctx.quadraticCurveTo(13, -4, 10, 7);
    ctx.quadraticCurveTo(7, 17, 0, 17);
    ctx.quadraticCurveTo(-7, 17, -10, 7);
    ctx.quadraticCurveTo(-13, -4, 0, -19);
    ctx.fill();
  } else if (item === 'bubble') {
    ctx.strokeStyle = '#7dd7ff';
    ctx.fillStyle = 'rgba(125,215,255,0.25)';
    ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.arc(0, 0, 15, 0, 6.29); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath(); ctx.arc(-5, -6, 4, 0, 6.29); ctx.fill();
  } else if (item === 'slick') {
    ctx.fillStyle = '#17141f';
    ctx.beginPath(); ctx.ellipse(0, 4, 17, 11, 0, 0, 6.29); ctx.fill();
    ctx.fillStyle = 'rgba(155,93,229,0.65)';
    ctx.beginPath(); ctx.ellipse(-5, 0, 8, 4.4, 0.4, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#2b2438';
    ctx.beginPath(); ctx.arc(2, -8, 4.6, 0, 6.29); ctx.fill();
  }
  ctx.restore();
}

function drawHud(ctx, state, cam) {
  const player = state.karts[0];
  // Position + lap, top-left.
  panel(ctx, 18, 18, 196, 108);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd23f';
  ctx.font = '900 54px system-ui, sans-serif';
  ctx.fillText(`P${player.place}`, 34, 78);
  ctx.fillStyle = 'rgba(245,241,230,0.75)';
  ctx.font = '700 19px system-ui, sans-serif';
  ctx.fillText(`/ ${state.karts.length}`, 118, 78);
  ctx.fillStyle = '#f5f1e6';
  ctx.font = '800 24px system-ui, sans-serif';
  const lapShown = Math.min(TOTAL_LAPS, player.lap);
  ctx.fillText(`LAP ${lapShown}/${TOTAL_LAPS}`, 34, 112);
  // Race clock + best lap under it.
  panel(ctx, 18, 138, 196, 74);
  ctx.fillStyle = '#f5f1e6';
  ctx.font = '800 27px ui-monospace, monospace';
  ctx.fillText(formatTime(state.time), 34, 172);
  ctx.fillStyle = 'rgba(245,241,230,0.72)';
  ctx.font = '600 16px system-ui, sans-serif';
  ctx.fillText(`best ${formatTime(player.bestLap)}`, 34, 198);

  drawMinimap(ctx, state);

  // Item slot, bottom-left.
  panel(ctx, 18, VIEW_H - 128, 110, 110, 0.66);
  ctx.fillStyle = 'rgba(245,241,230,0.65)';
  ctx.font = '700 14px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('ITEM · SPACE', 73, VIEW_H - 104);
  if (player.itemTimer > 0) {
    const spinItems = ['ember', 'bubble', 'slick', 'comet'];
    const shown = spinItems[Math.floor(player.itemRoll) % spinItems.length];
    itemIcon(ctx, shown, 73, VIEW_H - 62, 1.15);
  } else if (player.item) {
    itemIcon(ctx, player.item, 73, VIEW_H - 62, 1.25);
    ctx.fillStyle = '#ffd23f';
    ctx.font = '800 13px system-ui, sans-serif';
    ctx.fillText(ITEMS[player.item].label, 73, VIEW_H - 28);
  } else {
    ctx.fillStyle = 'rgba(245,241,230,0.4)';
    ctx.font = '900 34px system-ui, sans-serif';
    ctx.fillText('?', 73, VIEW_H - 48);
  }

  // Speed + drift charge, bottom-right.
  panel(ctx, VIEW_W - 268, VIEW_H - 128, 250, 110, 0.66);
  const kmh = Math.round(Math.abs(player.speed) * 0.42);
  ctx.textAlign = 'right';
  ctx.fillStyle = player.boost > 0 ? '#ff8c42' : '#f5f1e6';
  ctx.font = '900 52px system-ui, sans-serif';
  ctx.fillText(String(kmh), VIEW_W - 96, VIEW_H - 62);
  ctx.fillStyle = 'rgba(245,241,230,0.65)';
  ctx.font = '700 16px system-ui, sans-serif';
  ctx.fillText('km/h', VIEW_W - 38, VIEW_H - 62);
  // Drift charge bar.
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.beginPath(); ctx.roundRect(VIEW_W - 244, VIEW_H - 44, 206, 13, 6); ctx.fill();
  if (player.drifting || player.driftCharge > 0) {
    const c = player.driftCharge;
    ctx.fillStyle = c > 0.75 ? '#ff5d8f' : c > 0.4 ? '#37b6ff' : '#ffd23f';
    ctx.beginPath(); ctx.roundRect(VIEW_W - 244, VIEW_H - 44, 206 * c, 13, 6); ctx.fill();
  }
  ctx.fillStyle = 'rgba(245,241,230,0.6)';
  ctx.font = '700 12px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('DRIFT · SHIFT', VIEW_W - 244, VIEW_H - 52 + 0);
  void cam;
}

function bigCentreText(ctx, text, y, size, color) {
  ctx.save();
  ctx.textAlign = 'center';
  ctx.font = `900 ${size}px system-ui, sans-serif`;
  ctx.lineWidth = size / 7;
  ctx.strokeStyle = 'rgba(14,18,26,0.85)';
  ctx.strokeText(text, VIEW_W / 2, y);
  ctx.fillStyle = color;
  ctx.fillText(text, VIEW_W / 2, y);
  ctx.restore();
}

export function drawWorld(ctx, state, cam) {
  ctx.save();
  ctx.translate(VIEW_W / 2, VIEW_H / 2);
  ctx.scale(cam.zoom, cam.zoom);
  ctx.translate(-cam.x, -cam.y);
  drawGround(ctx, cam);
  drawTrack(ctx, cam);
  drawDecor(ctx, cam);
  drawPadsAndBoxes(ctx, state, cam);
  const sorted = [...state.karts].sort((a, b) => a.y - b.y);
  for (const kart of sorted) drawKart(ctx, kart, cam);
  ctx.restore();
  // Dusk vignette.
  const v = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, 340, VIEW_W / 2, VIEW_H / 2, 820);
  v.addColorStop(0, 'rgba(10,12,30,0)');
  v.addColorStop(1, 'rgba(10,12,30,0.42)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
}

export function drawRace(ctx, state, cam) {
  drawWorld(ctx, state, cam);
  drawHud(ctx, state, cam);
  if (state.phase === 'countdown') {
    const n = Math.ceil(state.countdown);
    if (n >= 1 && n <= 3) {
      const frac = state.countdown - Math.floor(state.countdown);
      const size = 150 + (1 - frac) * 40;
      bigCentreText(ctx, String(n), 330, size, '#ffd23f');
      bigCentreText(ctx, 'EMBER BAY GRAND PRIX', 430, 34, '#f5f1e6');
    }
  } else if (state.message && state.time < state.messageUntil && state.phase !== 'finished') {
    bigCentreText(ctx, state.message, 250, state.message === 'GO!' ? 130 : 74,
      state.message === 'GO!' ? '#8ac926' : '#ffd23f');
  }
}

export function drawTitle(ctx, state, cam, blink) {
  drawWorld(ctx, state, cam);
  ctx.fillStyle = 'rgba(10,14,24,0.38)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // Lantern string across the top.
  for (let i = 0; i < 13; i++) {
    const x = 70 + i * 95;
    const y = 54 + Math.sin(i * 0.9) * 16;
    const halo = ctx.createRadialGradient(x, y, 2, x, y, 42);
    halo.addColorStop(0, 'rgba(255,196,96,0.55)');
    halo.addColorStop(1, 'rgba(255,196,96,0)');
    ctx.fillStyle = halo;
    ctx.beginPath(); ctx.arc(x, y, 42, 0, 6.29); ctx.fill();
    ctx.fillStyle = i % 2 ? '#ffb84d' : '#ff8c42';
    ctx.beginPath(); ctx.ellipse(x, y, 13, 16, 0, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#fff0c9';
    ctx.beginPath(); ctx.ellipse(x, y, 6, 8, 0, 0, 6.29); ctx.fill();
  }
  bigCentreText(ctx, 'LANTERN DRIFT', 238, 118, '#ffd23f');
  bigCentreText(ctx, 'EMBER BAY GRAND PRIX', 300, 40, '#f5f1e6');
  panel(ctx, VIEW_W / 2 - 330, 348, 660, 196, 0.72);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f5f1e6';
  ctx.font = '600 23px system-ui, sans-serif';
  const lines = [
    '8 karts · 4 laps · one harbour circuit at dusk',
    'WASD / arrows drive · SHIFT drift for boost',
    'SPACE fires your item · grab the glowing ? boxes',
    'Drift long, boost late, cross the line first.',
  ];
  lines.forEach((line, i) => ctx.fillText(line, VIEW_W / 2, 396 + i * 40));
  if (blink) bigCentreText(ctx, 'PRESS ENTER OR CLICK TO RACE', 632, 36, '#8ac926');
}

export function drawResults(ctx, state, cam) {
  drawWorld(ctx, state, cam);
  ctx.fillStyle = 'rgba(10,14,24,0.45)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const rows = standings(state);
  const playerPlace = rows.findIndex((k) => k.isPlayer) + 1;
  bigCentreText(ctx, playerPlace === 1 ? '🏆 LANTERN CUP CHAMPION!' : `FINISH — P${playerPlace} OF ${rows.length}`,
    128, 62, playerPlace === 1 ? '#ffd23f' : '#f5f1e6');
  panel(ctx, VIEW_W / 2 - 320, 168, 640, 66 + rows.length * 46, 0.82);
  ctx.textAlign = 'left';
  rows.forEach((kart, i) => {
    const y = 222 + i * 46;
    if (kart.isPlayer) {
      ctx.fillStyle = 'rgba(255,210,63,0.18)';
      ctx.beginPath(); ctx.roundRect(VIEW_W / 2 - 304, y - 30, 608, 42, 10); ctx.fill();
    }
    ctx.fillStyle = kart.color;
    ctx.beginPath(); ctx.arc(VIEW_W / 2 - 268, y - 9, 13, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#f5f1e6';
    ctx.font = kart.isPlayer ? '900 25px system-ui, sans-serif' : '700 23px system-ui, sans-serif';
    ctx.fillText(`${i + 1}.  ${kart.name}`, VIEW_W / 2 - 238, y);
    ctx.textAlign = 'right';
    ctx.font = '700 22px ui-monospace, monospace';
    ctx.fillText(kart.finished ? formatTime(kart.finishTime) : `lap ${Math.min(TOTAL_LAPS, kart.lap)}`,
      VIEW_W / 2 + 120, y);
    ctx.font = '600 19px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(245,241,230,0.7)';
    ctx.fillText(`best ${formatTime(kart.bestLap)}`, VIEW_W / 2 + 288, y);
    ctx.textAlign = 'left';
  });
  bigCentreText(ctx, 'PRESS R OR CLICK FOR A REMATCH', 168 + 66 + rows.length * 46 + 58, 32, '#8ac926');
}
