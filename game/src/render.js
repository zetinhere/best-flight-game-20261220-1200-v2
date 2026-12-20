// Chase-view renderer for the Aurel Valley. The terrain is a real
// projected mesh sampled around the camera, coloured by altitude and
// land use: meadow patchwork on the floor, pine on the slopes, rock and
// snow above, the lake flat and bright. Cumulus mark the thermals,
// birds circle in the strongest cores, and the sailplane — long white
// wings, red tips, T-tail — flies large in the middle of the frame.

import { WORLD, terrainHeight, hash2, inLake, onStrip } from './world.js';

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;

function hexRgb(hex) {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}
function mix(c1, c2, t) {
  return 'rgb(' + Math.round(lerp(c1[0], c2[0], t)) + ',' + Math.round(lerp(c1[1], c2[1], t)) + ',' + Math.round(lerp(c1[2], c2[2], t)) + ')';
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas; this.ctx = canvas.getContext('2d');
    this.W = canvas.width; this.H = canvas.height;
    this.t = 0;
  }

  // Camera basis from the flight state; title screen orbits the valley.
  camera(f) {
    if (f.state === 'title') {
      const a = this.t * 0.045;
      return {
        x: Math.sin(a) * 1500, y: -500 + Math.cos(a) * 1500, z: 1560,
        heading: a + Math.PI, pitchDown: 0.16,
      };
    }
    const back = 46, up = 13;
    return {
      x: f.x - Math.sin(f.heading) * back,
      y: f.y - Math.cos(f.heading) * back,
      z: f.alt + up,
      heading: f.heading, pitchDown: 0.135 - f.pitch * 0.05,
    };
  }

  project(cam, x, y, z) {
    const rx = x - cam.x, ry = y - cam.y;
    const sin = Math.sin(cam.heading), cos = Math.cos(cam.heading);
    const depth = rx * sin + ry * cos;
    const side = rx * cos - ry * sin;
    if (depth < 4) return null;
    const focal = this.H * 1.28;
    return {
      x: this.W / 2 + (side / depth) * focal,
      y: this.H * 0.46 - ((z - cam.z) / depth + cam.pitchDown) * focal,
      depth, scale: focal / depth,
    };
  }

  draw(f, dt) {
    this.t += dt;
    const ctx = this.ctx, pal = f.task.palette;
    const cam = this.camera(f);
    this.drawSky(pal, cam);
    this.drawTerrain(f, cam, pal);
    this.drawStripAndTarget(f, cam);
    this.drawVillage(cam);
    this.drawTrees(f, cam);
    this.drawTurnpoint(f, cam);
    this.drawThermals(f, cam);
    if (f.state !== 'title') {
      this.drawGliderShadow(f, cam);
      this.drawGlider(f);
    }
  }

  drawSky(pal, cam) {
    const ctx = this.ctx;
    const g = ctx.createLinearGradient(0, 0, 0, this.H * 0.72);
    g.addColorStop(0, pal.skyTop); g.addColorStop(0.55, pal.skyMid); g.addColorStop(1, pal.horizon);
    ctx.fillStyle = g; ctx.fillRect(0, 0, this.W, this.H);
    // Sun disc with a soft halo, fixed in the west.
    const sunBearing = -1.15;
    let rel = sunBearing - cam.heading;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    if (Math.abs(rel) < 1.5) {
      const sx = this.W / 2 + Math.tan(rel) * this.H * 1.28;
      const sy = this.H * 0.30;
      const halo = ctx.createRadialGradient(sx, sy, 8, sx, sy, 210);
      halo.addColorStop(0, 'rgba(255,244,200,0.85)');
      halo.addColorStop(0.25, 'rgba(255,230,170,0.28)');
      halo.addColorStop(1, 'rgba(255,230,170,0)');
      ctx.fillStyle = halo; ctx.fillRect(sx - 220, sy - 220, 440, 440);
      ctx.fillStyle = pal.sun;
      ctx.beginPath(); ctx.arc(sx, sy, 30, 0, Math.PI * 2); ctx.fill();
    }
    // Distant snow range silhouette on the horizon.
    ctx.fillStyle = 'rgba(226,236,244,0.34)';
    ctx.beginPath(); ctx.moveTo(0, this.H * 0.52);
    for (let i = 0; i <= 24; i++) {
      const px = (i / 24) * this.W;
      const peak = Math.sin(i * 2.7 + cam.heading * 3) * 26 + Math.sin(i * 6.1) * 14;
      ctx.lineTo(px, this.H * 0.52 - 44 - Math.abs(peak));
    }
    ctx.lineTo(this.W, this.H * 0.52); ctx.closePath(); ctx.fill();
  }

  groundColour(x, y, h, pal) {
    if (inLake(x, y) && h < WORLD.lake.elev + 4) {
      const sparkle = 0.5 + 0.5 * Math.sin(x * 0.05 + y * 0.03 + this.t * 1.4);
      return mix([52, 116, 158], [126, 184, 214], 0.35 + sparkle * 0.3);
    }
    let c;
    if (h > 1430) c = [238, 242, 246];                       // snow
    else if (h > 1160) c = [148, 142, 138];                  // rock
    else if (h > 860) c = hash2(Math.floor(x / 180), Math.floor(y / 180)) > 0.45 ? [74, 96, 70] : [126, 122, 112];
    else if (h > 560) c = hash2(Math.floor(x / 150), Math.floor(y / 150)) > 0.3 ? [52, 92, 58] : [88, 118, 66]; // pine
    else {
      // Meadow patchwork on the valley floor.
      const patch = hash2(Math.floor(x / 190), Math.floor(y / 190));
      c = patch > 0.78 ? [178, 168, 104] : patch > 0.45 ? [112, 160, 84] : patch > 0.2 ? [96, 150, 80] : [132, 172, 94];
    }
    if (pal.name === 'evening') c = [c[0] * 1.03, c[1] * 0.88, c[2] * 0.8];
    return c;
  }

  drawTerrain(f, cam, pal) {
    const ctx = this.ctx;
    const fog = hexRgb(pal.fog);
    const sin = Math.sin(cam.heading), cos = Math.cos(cam.heading);
    // Rows of the mesh step away exponentially; columns fan with depth.
    const rows = [];
    let depth = 26;
    for (let i = 0; i < 44; i++) { rows.push(depth); depth *= 1.155; }
    const cols = 54;
    const grid = rows.map((d) => {
      const half = d * 1.45 + 60;
      const pts = [];
      for (let j = 0; j <= cols; j++) {
        const side = -half + (2 * half * j) / cols;
        const x = cam.x + sin * d + cos * side;
        const y = cam.y + cos * d - sin * side;
        const h = terrainHeight(x, y);
        pts.push({ x, y, h, p: this.project(cam, x, y, h) });
      }
      return pts;
    });
    for (let i = grid.length - 2; i >= 0; i--) {
      const near = grid[i], far = grid[i + 1];
      const d = rows[i];
      const fogT = clamp((d - 900) / 5200, 0, 0.82);
      for (let j = 0; j < cols; j++) {
        const a = near[j], b = near[j + 1], c = far[j + 1], e = far[j];
        if (!a.p || !b.p || !c.p || !e.p) continue;
        const mx = (a.x + c.x) / 2, my = (a.y + c.y) / 2, mh = (a.h + c.h) / 2;
        let col = this.groundColour(mx, my, mh, pal);
        if (typeof col !== 'string') {
          // Sun shading from the east-west height step.
          const jitter = 0.95 + hash2(Math.floor(mx / 90), Math.floor(my / 90)) * 0.1;
          const shade = clamp(0.88 + (b.h - a.h) * 0.006, 0.66, 1.12) * jitter;
          col = [col[0] * shade, col[1] * shade, col[2] * shade];
          col = mix(col, fog, fogT);
        } else if (fogT > 0.05) {
          col = mix(hexRgb('#5d94b8'), fog, fogT);
        }
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(a.p.x, a.p.y); ctx.lineTo(b.p.x, b.p.y);
        ctx.lineTo(c.p.x, c.p.y); ctx.lineTo(e.p.x, e.p.y);
        ctx.closePath(); ctx.fill();
      }
    }
  }

  poly(cam, points, fill, stroke, width) {
    const ctx = this.ctx;
    const ps = points.map(([x, y, z]) => this.project(cam, x, y, z));
    if (ps.some((p) => !p)) return false;
    ctx.beginPath();
    ps.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width || 2; ctx.stroke(); }
    return true;
  }

  drawStripAndTarget(f, cam) {
    const s = WORLD.strip, z = s.elev + 1.5;
    // Mown strip with pale edges and threshold bars.
    this.poly(cam, [
      [s.x - s.halfW, s.y - s.halfL, z], [s.x + s.halfW, s.y - s.halfL, z],
      [s.x + s.halfW, s.y + s.halfL, z], [s.x - s.halfW, s.y + s.halfL, z],
    ], '#7fae5e', 'rgba(255,255,255,0.85)', 2);
    for (const endY of [s.y - s.halfL + 26, s.y + s.halfL - 26]) {
      for (let i = -2; i <= 2; i++) {
        this.poly(cam, [
          [s.x + i * 13 - 4, endY - 16, z + 0.4], [s.x + i * 13 + 4, endY - 16, z + 0.4],
          [s.x + i * 13 + 4, endY + 16, z + 0.4], [s.x + i * 13 - 4, endY + 16, z + 0.4],
        ], 'rgba(255,255,255,0.9)');
      }
    }
    // The landing target: concentric rings the whole task points at.
    const t = WORLD.target;
    for (const [r, col] of [[t.r, 'rgba(255,120,60,0.95)'], [t.r * 0.62, 'rgba(255,255,255,0.95)'], [t.r * 0.3, 'rgba(255,60,50,0.95)']]) {
      const pts = [];
      for (let i = 0; i <= 28; i++) {
        const a = (i / 28) * Math.PI * 2;
        pts.push([t.x + Math.cos(a) * r, t.y + Math.sin(a) * r, z + 0.8]);
      }
      this.poly(cam, pts, null, col, 3);
    }
    // Windsock beside the strip, streaming with the task wind.
    const wx = s.x + 70, wy = s.y - 120, wz = terrainHeight(wx, wy);
    const top = this.project(cam, wx, wy, wz + 16);
    const base = this.project(cam, wx, wy, wz);
    if (top && base && top.depth < 2600) {
      const ctx = this.ctx;
      ctx.strokeStyle = '#e8e8e8'; ctx.lineWidth = Math.max(1, top.scale * 0.35);
      ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(top.x, top.y); ctx.stroke();
      const wlen = Math.hypot(f.task.wind.x, f.task.wind.y);
      const dirx = f.task.wind.x / (wlen || 1), diry = f.task.wind.y / (wlen || 1);
      const tip = this.project(cam, wx + dirx * (10 + wlen * 2.2), wy + diry * (10 + wlen * 2.2), wz + 14.6);
      if (tip) {
        ctx.strokeStyle = '#ff7a30'; ctx.lineWidth = Math.max(2, top.scale * 1.1);
        ctx.beginPath(); ctx.moveTo(top.x, top.y); ctx.lineTo(tip.x, tip.y); ctx.stroke();
      }
    }
  }

  drawVillage(cam) {
    const ctx = this.ctx;
    const houses = [];
    for (let i = 0; i < 26; i++) {
      const hx = WORLD.village.x + (hash2(i, 3) - 0.5) * 430;
      const hy = WORLD.village.y + (hash2(i, 9) - 0.5) * 430;
      houses.push({ x: hx, y: hy, w: 16 + hash2(i, 5) * 14, hgt: 10 + hash2(i, 6) * 8, hue: hash2(i, 8) });
    }
    houses.sort((a, b) => Math.hypot(b.x - cam.x, b.y - cam.y) - Math.hypot(a.x - cam.x, a.y - cam.y));
    for (const hs of houses) {
      const gz = terrainHeight(hs.x, hs.y);
      const p = this.project(cam, hs.x, hs.y, gz);
      if (!p || p.depth > 3400 || p.x < -80 || p.x > this.W + 80) continue;
      const w = hs.w * p.scale, hgt = hs.hgt * p.scale;
      ctx.fillStyle = hs.hue > 0.5 ? '#e6dcc8' : '#d8c6a8';
      ctx.fillRect(p.x - w / 2, p.y - hgt, w, hgt);
      ctx.fillStyle = hs.hue > 0.35 ? '#9a4a38' : '#6e4a3a';
      ctx.beginPath();
      ctx.moveTo(p.x - w * 0.62, p.y - hgt); ctx.lineTo(p.x, p.y - hgt * 1.55);
      ctx.lineTo(p.x + w * 0.62, p.y - hgt); ctx.closePath(); ctx.fill();
    }
    // Church spire, the village landmark.
    const cx = WORLD.village.x + 40, cy = WORLD.village.y + 30;
    const gz = terrainHeight(cx, cy);
    const p = this.project(cam, cx, cy, gz);
    if (p && p.depth < 3400) {
      const w = 15 * p.scale, hgt = 52 * p.scale;
      ctx.fillStyle = '#efe6d4'; ctx.fillRect(p.x - w / 2, p.y - hgt * 0.62, w, hgt * 0.62);
      ctx.fillStyle = '#44586e';
      ctx.beginPath(); ctx.moveTo(p.x - w * 0.6, p.y - hgt * 0.62);
      ctx.lineTo(p.x, p.y - hgt); ctx.lineTo(p.x + w * 0.6, p.y - hgt * 0.62);
      ctx.closePath(); ctx.fill();
    }
  }

  drawTrees(f, cam) {
    const ctx = this.ctx;
    const trees = [];
    const cell = 150;
    const x0 = Math.floor((f.x - 1900) / cell), x1 = Math.floor((f.x + 1900) / cell);
    const y0 = Math.floor((f.y - 1900) / cell), y1 = Math.floor((f.y + 1900) / cell);
    for (let gx = x0; gx <= x1; gx++) for (let gy = y0; gy <= y1; gy++) {
      const r = hash2(gx, gy);
      if (r < 0.42) continue;
      const x = gx * cell + hash2(gx, gy + 40) * cell;
      const y = gy * cell + hash2(gx + 40, gy) * cell;
      const h = terrainHeight(x, y);
      if (h < 540 || h > 1020 || inLake(x, y) || onStrip(x, y)) continue;
      const p = this.project(cam, x, y, h);
      if (!p || p.depth > 2400 || p.depth < 30 || p.x < -40 || p.x > this.W + 40) continue;
      trees.push({ p, s: (13 + r * 10) * p.scale });
    }
    trees.sort((a, b) => b.p.depth - a.p.depth);
    for (const tr of trees.slice(0, 260)) {
      const { x, y } = tr.p, s = tr.s;
      ctx.fillStyle = '#5a4030'; ctx.fillRect(x - s * 0.05, y - s * 0.22, s * 0.1, s * 0.22);
      ctx.fillStyle = '#2e5a3a';
      ctx.beginPath();
      ctx.moveTo(x, y - s); ctx.lineTo(x - s * 0.34, y - s * 0.18); ctx.lineTo(x + s * 0.34, y - s * 0.18);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(70,130,80,0.8)';
      ctx.beginPath();
      ctx.moveTo(x, y - s); ctx.lineTo(x - s * 0.2, y - s * 0.45); ctx.lineTo(x + s * 0.2, y - s * 0.45);
      ctx.closePath(); ctx.fill();
    }
  }

  drawTurnpoint(f, cam) {
    const obj = f.task.objectives[f.objective];
    if (!obj || obj.type !== 'turn' || f.state === 'title') return;
    const ctx = this.ctx;
    const base = terrainHeight(obj.x, obj.y);
    // A translucent cylinder of airspace, the way soaring tasks are drawn.
    for (const [z, alpha] of [[base + 40, 0.5], [WORLD.cloudBase - 120, 0.75]]) {
      const pts = [];
      for (let i = 0; i <= 36; i++) {
        const a = (i / 36) * Math.PI * 2;
        pts.push([obj.x + Math.cos(a) * obj.r, obj.y + Math.sin(a) * obj.r, z]);
      }
      this.poly(cam, pts, null, 'rgba(255,190,70,' + alpha + ')', 2.5);
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + this.t * 0.05;
      const x = obj.x + Math.cos(a) * obj.r, y = obj.y + Math.sin(a) * obj.r;
      const p1 = this.project(cam, x, y, base + 40);
      const p2 = this.project(cam, x, y, WORLD.cloudBase - 120);
      if (p1 && p2) {
        ctx.strokeStyle = 'rgba(255,190,70,0.28)'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
      }
    }
  }

  drawThermals(f, cam) {
    const ctx = this.ctx;
    const sorted = [...f.thermals].sort((a, b) =>
      Math.hypot(b.x - cam.x, b.y - cam.y) - Math.hypot(a.x - cam.x, a.y - cam.y));
    for (const th of sorted) {
      const ground = terrainHeight(th.x, th.y);
      const centre = this.project(cam, th.x, th.y, WORLD.cloudBase);
      if (!centre || centre.depth > 6500) continue;
      // Rising spiral of warm air, faint enough to read as air, not a beam.
      if (centre.depth < 3200) {
        ctx.strokeStyle = 'rgba(255,255,255,0.20)'; ctx.lineWidth = 2;
        ctx.beginPath();
        let started = false;
        for (let i = 0; i <= 42; i++) {
          const frac = i / 42;
          const a = frac * Math.PI * 5 + this.t * 0.7 + th.phase;
          const r = th.r * (0.25 + frac * 0.5);
          const p = this.project(cam, th.x + Math.cos(a) * r, th.y + Math.sin(a) * r,
            ground + 60 + frac * (WORLD.cloudBase - ground - 160));
          if (!p) continue;
          if (!started) { ctx.moveTo(p.x, p.y); started = true; } else ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();
      }
      // Cumulus: flat base, cauliflower top, grey belly.
      const cw = Math.min(250, th.cloudR * centre.scale);
      if (cw > 6 && centre.x > -cw * 2 && centre.x < this.W + cw * 2) {
        const puffs = 9;
        for (let i = 0; i < puffs; i++) {
          const px = centre.x + (hash2(th.phase * 10, i) - 0.5) * cw * 1.7;
          const py = centre.y - hash2(i, th.phase * 10) * cw * 0.42;
          const pr = cw * (0.34 + hash2(i * 3, th.phase) * 0.3);
          const g = ctx.createRadialGradient(px, py - pr * 0.35, pr * 0.1, px, py, pr);
          g.addColorStop(0, 'rgba(255,255,255,0.96)');
          g.addColorStop(0.7, 'rgba(244,248,252,0.88)');
          g.addColorStop(1, 'rgba(205,216,228,0)');
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(px, py, pr, 0, Math.PI * 2); ctx.fill();
        }
        ctx.fillStyle = 'rgba(150,165,182,0.16)';
        ctx.beginPath(); ctx.ellipse(centre.x, centre.y + cw * 0.1, cw * 0.92, cw * 0.14, 0, 0, Math.PI * 2); ctx.fill();
      }
      // Birds know where the lift is: a kettle circling in strong cores.
      if (th.strength > 3.1 && centre.depth < 2600) {
        ctx.strokeStyle = 'rgba(30,40,55,0.85)'; ctx.lineWidth = 2;
        for (let i = 0; i < 5; i++) {
          const a = this.t * 0.55 + i * 1.26 + th.phase;
          const bx = th.x + Math.cos(a) * th.r * 0.42;
          const by = th.y + Math.sin(a) * th.r * 0.42;
          const bz = ground + 420 + i * 55 + Math.sin(this.t + i) * 12;
          const p = this.project(cam, bx, by, bz);
          if (!p) continue;
          const w = clamp(7 * p.scale, 3, 15);
          const flap = Math.sin(this.t * 6 + i * 2) * w * 0.35;
          ctx.beginPath();
          ctx.moveTo(p.x - w, p.y - flap); ctx.quadraticCurveTo(p.x, p.y + w * 0.3, p.x + w, p.y - flap);
          ctx.stroke();
        }
      }
    }
  }

  drawGliderShadow(f, cam) {
    const ground = terrainHeight(f.x, f.y);
    const agl = f.alt - ground;
    if (agl > 700) return;
    const p = this.project(cam, f.x + agl * 0.35, f.y, ground + 2);
    if (!p) return;
    const ctx = this.ctx;
    const w = clamp(18 * p.scale, 4, 130);
    ctx.fillStyle = 'rgba(20,35,25,' + clamp(0.34 - agl / 2600, 0.05, 0.34) + ')';
    ctx.beginPath(); ctx.ellipse(p.x, p.y, w, w * 0.16, -f.bank * 0.4, 0, Math.PI * 2); ctx.fill();
  }

  // The sailplane, large in frame: 18 m of wing is the whole point.
  drawGlider(f) {
    const ctx = this.ctx;
    const cx = this.W / 2;
    const cy = this.H * 0.60 + f.pitch * 16 + Math.sin(this.t * 2.1) * (f.stall ? 5 : 1.6);
    const span = this.W * 0.62;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-f.bank * 0.82);
    const flex = Math.abs(f.bank) * 14 + Math.max(0, f.varioSmooth) * 3;
    // Wings: long, tapered, slight dihedral and load flex, red tips.
    for (const side of [-1, 1]) {
      const tipX = side * span / 2, tipY = -26 - flex;
      const grad = ctx.createLinearGradient(0, 0, tipX, tipY);
      grad.addColorStop(0, '#f4f7f9'); grad.addColorStop(0.82, '#e8eef2'); grad.addColorStop(1, '#d8433a');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(side * 26, -14);
      ctx.quadraticCurveTo(side * span * 0.3, -30 - flex * 0.6, tipX, tipY);
      ctx.lineTo(tipX - side * 6, tipY + 13);
      ctx.quadraticCurveTo(side * span * 0.3, 2 - flex * 0.4, side * 30, 16);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(90,110,130,0.45)'; ctx.lineWidth = 1.5; ctx.stroke();
      // Aileron line.
      ctx.strokeStyle = 'rgba(90,110,130,0.35)';
      ctx.beginPath();
      ctx.moveTo(side * span * 0.31, -16 - flex * 0.55);
      ctx.quadraticCurveTo(side * span * 0.42, -22 - flex * 0.8, tipX - side * 14, tipY + 8);
      ctx.stroke();
      // Airbrake panels stand up out of the wing when braking.
      if (f.brake > 0.05) {
        const bx = side * span * 0.2, by = -26 - flex * 0.45;
        ctx.fillStyle = '#c33b32';
        ctx.fillRect(bx - 26, by - 30 * f.brake, 52, 30 * f.brake);
        ctx.fillStyle = 'rgba(255,255,255,0.75)';
        ctx.fillRect(bx - 26, by - 30 * f.brake, 52, 5);
      }
    }
    // Fuselage, seen from behind and slightly above.
    const fus = ctx.createLinearGradient(-34, 0, 34, 0);
    fus.addColorStop(0, '#cfd9e0'); fus.addColorStop(0.5, '#ffffff'); fus.addColorStop(1, '#c3cfd8');
    ctx.fillStyle = fus;
    ctx.beginPath();
    ctx.moveTo(0, -88);
    ctx.quadraticCurveTo(30, -70, 34, -6);
    ctx.quadraticCurveTo(30, 66, 13, 118);
    ctx.lineTo(-13, 118);
    ctx.quadraticCurveTo(-30, 66, -34, -6);
    ctx.quadraticCurveTo(-30, -70, 0, -88);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(90,110,130,0.4)'; ctx.stroke();
    // Red cheatline and registration.
    ctx.fillStyle = '#d8433a';
    ctx.beginPath();
    ctx.moveTo(-31, 30); ctx.quadraticCurveTo(0, 44, 31, 30);
    ctx.lineTo(28, 52); ctx.quadraticCurveTo(0, 66, -28, 52);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(40,60,80,0.85)';
    ctx.font = 'bold 15px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('D-AUREL', 0, 78);
    // Canopy: dark glass with a sky reflection streak.
    const can = ctx.createLinearGradient(-20, -84, 20, -20);
    can.addColorStop(0, '#7fb6d9'); can.addColorStop(0.45, '#22465e'); can.addColorStop(1, '#101f2c');
    ctx.fillStyle = can;
    ctx.beginPath();
    ctx.moveTo(0, -84);
    ctx.quadraticCurveTo(22, -72, 24, -34);
    ctx.quadraticCurveTo(18, -8, 0, -4);
    ctx.quadraticCurveTo(-18, -8, -24, -34);
    ctx.quadraticCurveTo(-22, -72, 0, -84);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.65)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-13, -76); ctx.quadraticCurveTo(-17, -48, -12, -22); ctx.stroke();
    // T-tail: fin and tailplane at the top, the sailplane signature.
    ctx.fillStyle = '#eef3f6';
    ctx.beginPath();
    ctx.moveTo(-7, 92); ctx.lineTo(0, 138); ctx.lineTo(7, 92); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#d8433a';
    ctx.beginPath();
    ctx.moveTo(-58, 132); ctx.quadraticCurveTo(0, 120, 58, 132);
    ctx.lineTo(52, 146); ctx.quadraticCurveTo(0, 136, -52, 146);
    ctx.closePath(); ctx.fill();
    ctx.restore();

    // Wingtip vortices when pulling hard in lift.
    if (Math.abs(f.bank) > 0.55 && f.varioSmooth > 1.2) {
      ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 2.5;
      for (const side of [-1, 1]) {
        const tx = cx + Math.cos(-f.bank * 0.82) * side * span / 2;
        const ty = cy + Math.sin(-f.bank * 0.82) * side * span / 2 - 26;
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.quadraticCurveTo(tx - side * 30, ty + 46, tx - side * 12, ty + 104);
        ctx.stroke();
      }
    }
  }
}
