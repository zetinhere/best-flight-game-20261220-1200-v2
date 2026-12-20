// Instruments and overlays. A glider cockpit is a variometer, an
// altimeter, an airspeed indicator and a compass — so those are lit
// large, with a task card, a valley minimap (cumulus, ridge, rings) and
// an energy readout: height plus speed, the only currency up here.

import { WORLD, terrainHeight } from './world.js';
import { FT, KT, formatTime, currentObjective, objectivePoint } from './flight.js';

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

function panel(ctx, x, y, w, h, r = 12) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = 'rgba(8,22,36,0.62)'; ctx.fill();
  ctx.strokeStyle = 'rgba(140,210,240,0.35)'; ctx.lineWidth = 1.2; ctx.stroke();
}
function text(ctx, s, x, y, size, colour = '#eaf6ff', align = 'left', weight = '600') {
  ctx.font = weight + ' ' + size + 'px system-ui, sans-serif';
  ctx.fillStyle = colour; ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillText(s, x, y);
}

export function drawHud(ctx, W, H, f, muted) {
  if (f.state === 'title') { drawTitle(ctx, W, H, f); return; }
  drawCompass(ctx, W, f);
  drawTapes(ctx, W, H, f);
  drawVario(ctx, W, H, f);
  drawTaskCard(ctx, W, H, f);
  drawMinimap(ctx, W, H, f);
  drawObjectiveArrow(ctx, W, H, f);
  if (f.messageT > 0 && f.state === 'flying') {
    panel(ctx, W / 2 - 330, 92, 660, 42, 21);
    text(ctx, f.message, W / 2, 114, 17, '#ffe9b0', 'center');
  }
  if (f.stall && f.state === 'flying') {
    text(ctx, 'STALL — PUSH THE NOSE DOWN', W / 2, H * 0.34, 26, '#ff6b5e', 'center', '800');
  }
  if (muted) text(ctx, 'MUTED (M)', W - 18, H - 18, 12, 'rgba(255,255,255,0.6)', 'right');
  if (f.state === 'paused') drawPaused(ctx, W, H, f);
  if (f.state === 'won' || f.state === 'lost' || f.state === 'landed') drawEnd(ctx, W, H, f);
}

function drawCompass(ctx, W, f) {
  const cx = W / 2, y = 34, half = 230;
  panel(ctx, cx - half - 14, 10, (half + 14) * 2, 48, 10);
  const headingDeg = ((f.heading * 180 / Math.PI) % 360 + 360) % 360;
  const names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  for (let d = -70; d <= 70; d += 5) {
    const deg = Math.round((headingDeg + d) / 5) * 5;
    const off = ((deg - headingDeg + 540) % 360) - 180;
    const x = cx + off * (half / 70);
    const norm = ((deg % 360) + 360) % 360;
    ctx.strokeStyle = 'rgba(220,240,255,0.75)'; ctx.lineWidth = norm % 45 === 0 ? 2.4 : 1.2;
    ctx.beginPath(); ctx.moveTo(x, y - 12); ctx.lineTo(x, y - (norm % 45 === 0 ? 2 : 6)); ctx.stroke();
    if (Math.abs(off) > 56) continue;
    if (names[norm] !== undefined) text(ctx, names[norm], x, y + 11, 15, norm === 0 ? '#ffd166' : '#eaf6ff', 'center', '800');
    else if (norm % 30 === 0) text(ctx, String(norm / 10), x, y + 11, 11, 'rgba(220,240,255,0.7)', 'center');
  }
  ctx.fillStyle = '#ffd166';
  ctx.beginPath(); ctx.moveTo(cx - 7, 14); ctx.lineTo(cx + 7, 14); ctx.lineTo(cx, 24); ctx.closePath(); ctx.fill();
  text(ctx, String(Math.round(headingDeg)).padStart(3, '0') + '°', cx + half + 6, y, 14, '#ffd166', 'right', '800');
}

function tape(ctx, x, y, h, value, step, fmt, label, colour) {
  panel(ctx, x, y, 86, h, 10);
  text(ctx, label, x + 43, y + 17, 11, 'rgba(190,225,250,0.85)', 'center', '800');
  const midY = y + h / 2 + 8;
  ctx.save();
  ctx.beginPath(); ctx.rect(x + 3, y + 26, 80, h - 32); ctx.clip();
  const base = Math.round(value / step) * step;
  for (let v = base - step * 6; v <= base + step * 6; v += step) {
    if (v < 0) continue;
    const yy = midY - (v - value) * (h / (step * 7));
    ctx.strokeStyle = 'rgba(220,240,255,0.55)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(x + 8, yy); ctx.lineTo(x + 26, yy); ctx.stroke();
    if (Math.abs(yy - midY) > 24 && yy > y + 36 && yy < y + h - 12) text(ctx, fmt(v), x + 54, yy, 13, 'rgba(234,246,255,0.92)', 'center');
  }
  ctx.restore();
  ctx.fillStyle = colour;
  ctx.beginPath(); ctx.moveTo(x + 84, midY - 9); ctx.lineTo(x + 96, midY); ctx.lineTo(x + 84, midY + 9); ctx.closePath(); ctx.fill();
  panel(ctx, x + 8, midY - 17, 70, 34, 7);
  text(ctx, fmt(Math.round(value)), x + 43, midY, 19, colour, 'center', '800');
}

function drawTapes(ctx, W, H, f) {
  const y = H * 0.26, h = 232;
  tape(ctx, 18, y, h, f.speed * KT, 10, (v) => String(v), 'KNOTS', '#8fe3ff');
  tape(ctx, W - 104, y, h, f.alt * FT, 500, (v) => v.toLocaleString('en-US'), 'ALT FT', '#ffd166');
  // Height above ground, the number that decides landings.
  const agl = Math.max(0, (f.alt - terrainHeight(f.x, f.y)) * FT);
  panel(ctx, W - 104, y + h + 10, 86, 44, 10);
  text(ctx, 'AGL FT', W - 61, y + h + 24, 10, 'rgba(190,225,250,0.85)', 'center', '800');
  text(ctx, Math.round(agl).toLocaleString('en-US'), W - 61, y + h + 42, 17,
    agl < 500 ? '#ff9d6b' : '#eaf6ff', 'center', '800');
  if (f.brake > 0.05) {
    panel(ctx, 18, y + h + 10, 86, 44, 10);
    text(ctx, 'AIRBRAKE', 61, y + h + 24, 10, '#ffb3a0', 'center', '800');
    ctx.fillStyle = '#ff7a55';
    ctx.fillRect(28, y + h + 38, 66 * f.brake, 8);
  }
}

// The variometer: a big round dial, needle up is money in the bank.
function drawVario(ctx, W, H, f) {
  const cx = 92, cy = H - 108, r = 74;
  ctx.beginPath(); ctx.arc(cx, cy, r + 8, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(8,22,36,0.68)'; ctx.fill();
  ctx.strokeStyle = 'rgba(140,210,240,0.4)'; ctx.lineWidth = 1.4; ctx.stroke();
  for (let v = -5; v <= 5; v++) {
    const a = Math.PI * 0.75 + ((v + 5) / 10) * Math.PI * 1.5;
    const inner = v === 0 ? r - 20 : r - 13;
    ctx.strokeStyle = v > 0 ? '#7ee2a0' : v < 0 ? '#ff9d6b' : '#ffffff';
    ctx.lineWidth = v % 5 === 0 || v === 0 ? 3 : 1.6;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
    ctx.lineTo(cx + Math.cos(a) * (r - 3), cy + Math.sin(a) * (r - 3));
    ctx.stroke();
    if (v % 2 === 0 || v === 5 || v === -5) {
      text(ctx, String(Math.abs(v)), cx + Math.cos(a) * (r - 30), cy + Math.sin(a) * (r - 30), 13,
        v > 0 ? '#7ee2a0' : '#ffb3a0', 'center', '800');
    }
  }
  text(ctx, 'VARIO m/s', cx, cy + 40, 10, 'rgba(190,225,250,0.85)', 'center', '800');
  const v = clamp(f.varioSmooth, -5.4, 5.4);
  const a = Math.PI * 0.75 + ((v + 5) / 10) * Math.PI * 1.5;
  ctx.strokeStyle = v >= 0 ? '#7ee2a0' : '#ff8a5e'; ctx.lineWidth = 4.5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(a) * (r - 12), cy + Math.sin(a) * (r - 12)); ctx.stroke();
  ctx.lineCap = 'butt';
  ctx.beginPath(); ctx.arc(cx, cy, 7, 0, Math.PI * 2); ctx.fillStyle = '#eaf6ff'; ctx.fill();
  text(ctx, (v >= 0 ? '+' : '') + v.toFixed(1), cx, cy - 38, 19, v >= 0 ? '#7ee2a0' : '#ff9d6b', 'center', '800');
  if (f.liftLabel && f.state === 'flying') {
    const col = f.liftLabel.includes('SINK') ? '#ff9d6b' : '#7ee2a0';
    panel(ctx, cx - 66, cy - r - 44, 132, 30, 15);
    text(ctx, f.liftLabel, cx, cy - r - 29, 12.5, col, 'center', '800');
  }
}

function drawTaskCard(ctx, W, H, f) {
  const x = W / 2 - 250, y = H - 96;
  panel(ctx, x, y, 500, 82, 12);
  text(ctx, 'TASK ' + (f.taskIndex + 1) + ' · ' + f.task.name.toUpperCase(), x + 18, y + 20, 13, '#ffd166', 'left', '800');
  text(ctx, formatTime(f.time) + '  ·  par ' + formatTime(f.task.par), x + 482, y + 20, 13, 'rgba(220,240,255,0.85)', 'right');
  const obj = currentObjective(f);
  text(ctx, '▸ ' + obj.label, x + 18, y + 46, 16.5, '#ffffff', 'left', '700');
  const energy = Math.round((f.alt + (f.speed * f.speed) / (2 * 9.81)) * FT);
  text(ctx, 'Energy height ' + energy.toLocaleString('en-US') + ' ft   ·   flown ' +
    (f.distance / 1000).toFixed(1) + ' km   ·   score ' + f.score,
    x + 18, y + 69, 12.5, 'rgba(190,225,250,0.9)');
  // Objective pips.
  f.task.objectives.forEach((o, i) => {
    ctx.beginPath(); ctx.arc(x + 430 + i * 24, y + 46, 7, 0, Math.PI * 2);
    ctx.fillStyle = i < f.objective ? '#7ee2a0' : i === f.objective ? '#ffd166' : 'rgba(255,255,255,0.25)';
    ctx.fill();
  });
}

function drawMinimap(ctx, W, H, f) {
  const w = 196, h = 196, x = W - w - 18, y = H - h - 14;
  panel(ctx, x, y, w, h, 12);
  const mx = (wx) => x + 10 + ((wx - WORLD.minX) / (WORLD.maxX - WORLD.minX)) * (w - 20);
  const my = (wy) => y + h - 12 - ((wy - WORLD.minY) / (WORLD.maxY - WORLD.minY)) * (h - 40);
  text(ctx, 'AUREL VALLEY', x + w / 2, y + 15, 11, 'rgba(190,225,250,0.9)', 'center', '800');
  // Valley floor, lake, ridges as shaded strokes.
  ctx.strokeStyle = 'rgba(150,190,140,0.5)'; ctx.lineWidth = 15; ctx.lineCap = 'round';
  ctx.beginPath();
  for (let wy = -2400; wy <= 3000; wy += 300) {
    const cxv = 320 * Math.sin(wy * 0.00034);
    const px = mx(cxv), py = my(wy);
    wy === -2400 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
  }
  ctx.stroke(); ctx.lineCap = 'butt';
  ctx.fillStyle = 'rgba(90,160,210,0.85)';
  ctx.beginPath(); ctx.ellipse(mx(WORLD.lake.x), my(WORLD.lake.y), 24, 16, 0, 0, Math.PI * 2); ctx.fill();
  // Cumulus dots sized by strength.
  for (const th of f.thermals) {
    ctx.beginPath(); ctx.arc(mx(th.x), my(th.y), 3 + th.strength, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fill();
    ctx.strokeStyle = 'rgba(140,200,240,0.8)'; ctx.lineWidth = 1; ctx.stroke();
  }
  // Landing rings and the current objective.
  ctx.beginPath(); ctx.arc(mx(WORLD.target.x), my(WORLD.target.y), 6, 0, Math.PI * 2);
  ctx.strokeStyle = '#ff7a30'; ctx.lineWidth = 2.4; ctx.stroke();
  const pt = objectivePoint(f);
  ctx.beginPath(); ctx.arc(mx(pt.x), my(pt.y), 8 + Math.sin(performance.now() / 300) * 2, 0, Math.PI * 2);
  ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2; ctx.stroke();
  // Glider arrow.
  const gx = mx(f.x), gy = my(f.y);
  ctx.save(); ctx.translate(gx, gy); ctx.rotate(f.heading);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(5, 7); ctx.lineTo(0, 3.5); ctx.lineTo(-5, 7);
  ctx.closePath(); ctx.fill(); ctx.restore();
  text(ctx, 'N', x + w - 16, y + 34, 12, '#ffd166', 'center', '800');
}

function drawObjectiveArrow(ctx, W, H, f) {
  if (f.state !== 'flying') return;
  const pt = objectivePoint(f);
  const dx = pt.x - f.x, dy = pt.y - f.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 220) return;
  const bearing = Math.atan2(dx, dy);
  let rel = bearing - f.heading;
  while (rel > Math.PI) rel -= Math.PI * 2;
  while (rel < -Math.PI) rel += Math.PI * 2;
  const cx = W / 2, cy = 150;
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(rel);
  ctx.fillStyle = 'rgba(255,209,102,0.92)';
  ctx.beginPath(); ctx.moveTo(0, -16); ctx.lineTo(9, 8); ctx.lineTo(0, 3); ctx.lineTo(-9, 8);
  ctx.closePath(); ctx.fill(); ctx.restore();
  text(ctx, pt.label + ' ' + (dist / 1000).toFixed(1) + ' km', cx, cy + 30, 12.5, '#ffd166', 'center', '800');
}

function overlayBox(ctx, W, H, w, h) {
  ctx.fillStyle = 'rgba(6,18,30,0.45)'; ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - w / 2, H / 2 - h / 2, w, h, 18);
  return { x: W / 2 - w / 2, y: H / 2 - h / 2 };
}

function drawTitle(ctx, W, H, f) {
  const { x, y } = overlayBox(ctx, W, H, 760, 520);
  text(ctx, 'STILL AIR', W / 2, y + 74, 72, '#ffffff', 'center', '900');
  text(ctx, 'S O A R   T H E   R I D G E', W / 2, y + 126, 19, '#ffd166', 'center', '800');
  text(ctx, 'No engine. No throttle. Height is earned from thermals under the cumulus', W / 2, y + 168, 16.5, '#d8ecfa', 'center');
  text(ctx, 'and wind pouring up the ridge — then spent on distance and the landing rings.', W / 2, y + 192, 16.5, '#d8ecfa', 'center');
  const lines = [
    ['A / D or ← →', 'bank and turn (circle inside a thermal to climb)'],
    ['W / S or ↑ ↓', 'pull to climb and slow · push to dive and run'],
    ['SPACE (hold)', 'airbrakes — spend height on final approach'],
    ['Mouse hold', 'steer toward the pointer'],
    ['P · R · 1–3 · M', 'pause · restart · pick task · mute'],
  ];
  lines.forEach(([k, v], i) => {
    text(ctx, k, x + 210, y + 238 + i * 30, 15, '#8fe3ff', 'right', '800');
    text(ctx, v, x + 228, y + 238 + i * 30, 15, '#eaf6ff');
  });
  text(ctx, 'Task ' + (f.taskIndex + 1) + ': ' + f.task.name + ' — ' + f.task.sub, W / 2, y + 408, 17, '#ffd166', 'center', '800');
  text(ctx, f.task.brief, W / 2, y + 436, 14.5, 'rgba(216,236,250,0.92)', 'center');
  const pulse = 0.72 + 0.28 * Math.sin(performance.now() / 420);
  ctx.globalAlpha = pulse;
  text(ctx, 'PRESS ENTER TO RELEASE FROM THE TOW', W / 2, y + 482, 19, '#7ee2a0', 'center', '900');
  ctx.globalAlpha = 1;
}

function drawPaused(ctx, W, H, f) {
  const { y } = overlayBox(ctx, W, H, 520, 300);
  text(ctx, 'PAUSED', W / 2, y + 66, 44, '#ffffff', 'center', '900');
  text(ctx, f.task.name + ' · ' + formatTime(f.time) + ' aloft · ' +
    Math.round(f.alt * FT).toLocaleString('en-US') + ' ft', W / 2, y + 118, 16, '#d8ecfa', 'center');
  text(ctx, 'P or Enter — resume', W / 2, y + 172, 16, '#7ee2a0', 'center', '700');
  text(ctx, 'R — restart task      1 / 2 / 3 — change task', W / 2, y + 206, 15, '#eaf6ff', 'center');
  text(ctx, 'Circle in a thermal core to climb. Airbrakes are for the rings.', W / 2, y + 250, 14, 'rgba(216,236,250,0.85)', 'center');
}

function drawEnd(ctx, W, H, f) {
  const land = f.landing || { kind: 'lose', title: 'Down', detail: '' };
  const { y } = overlayBox(ctx, W, H, 680, 380);
  const col = land.kind === 'win' ? '#7ee2a0' : land.kind === 'relaunch' ? '#ffd166' : '#ff9d6b';
  text(ctx, land.kind === 'win' ? 'TASK COMPLETE' : land.kind === 'relaunch' ? 'ON THE MEADOW' : 'FLIGHT OVER',
    W / 2, y + 58, 20, col, 'center', '900');
  text(ctx, land.title, W / 2, y + 104, 36, '#ffffff', 'center', '900');
  wrapText(ctx, land.detail, W / 2, y + 146, 580, 16, '#d8ecfa');
  const stats = [
    ['Time aloft', formatTime(f.time)], ['Distance', (f.distance / 1000).toFixed(1) + ' km'],
    ['Highest', Math.round(f.maxAlt * FT).toLocaleString('en-US') + ' ft'],
    ['Best climb', f.bestClimb.toFixed(1) + ' m/s'], ['Score', String(f.score)],
  ];
  stats.forEach(([k, v], i) => {
    const sx = W / 2 - 260 + i * 130;
    text(ctx, v, sx, y + 222, 19, '#ffd166', 'center', '800');
    text(ctx, k, sx, y + 248, 12, 'rgba(190,225,250,0.9)', 'center');
  });
  if (land.kind === 'relaunch') {
    text(ctx, 'ENTER — winch relaunch      R — restart task', W / 2, y + 312, 17, '#7ee2a0', 'center', '800');
  } else if (land.kind === 'win' && f.taskIndex < 2) {
    text(ctx, 'ENTER — next task      R — fly it again', W / 2, y + 312, 17, '#7ee2a0', 'center', '800');
  } else {
    text(ctx, 'ENTER / R — fly again      1 / 2 / 3 — change task', W / 2, y + 312, 17, '#7ee2a0', 'center', '800');
  }
}

function wrapText(ctx, s, cx, y, maxW, size, colour) {
  ctx.font = '600 ' + size + 'px system-ui, sans-serif';
  const words = s.split(' '); let line = '', yy = y;
  for (const word of words) {
    if (ctx.measureText(line + word).width > maxW && line) {
      text(ctx, line.trim(), cx, yy, size, colour, 'center'); line = ''; yy += size + 8;
    }
    line += word + ' ';
  }
  if (line.trim()) text(ctx, line.trim(), cx, yy, size, colour, 'center');
}
