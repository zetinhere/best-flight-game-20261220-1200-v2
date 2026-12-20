// Glider flight model: an energy game. There is no throttle to hide
// behind — pitch trades speed for height and back, the polar curve taxes
// every knot away from best glide, bank loads the wing and raises the
// sink, and the only income is rising air. Airbrakes are how you spend
// height on purpose, on final approach into the rings.

import { WORLD, TASKS, makeThermals, terrainHeight, terrainSlope, liftAt, inLake, onStrip } from './world.js';

export const FT = 3.28084, KT = 1.94384;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

export function newFlight(taskIndex) {
  const task = TASKS[taskIndex];
  return {
    taskIndex, task, thermals: makeThermals(task),
    x: task.start.x, y: task.start.y, alt: task.start.alt,
    heading: task.start.heading, speed: 25, bank: 0, pitch: 0,
    vario: 0, varioSmooth: 0, lift: 0, liftLabel: '', sink: 0.8,
    brake: 0, time: 0, distance: 0, maxAlt: task.start.alt,
    objective: 0, score: 0, centredTime: 0, bestClimb: 0,
    state: 'title', message: '', messageT: 0, stall: false,
    landing: null, relaunches: 0, trail: [],
  };
}

export function resetFlight(f, taskIndex) {
  const fresh = newFlight(taskIndex ?? f.taskIndex);
  Object.assign(f, fresh);
  f.state = 'flying';
  return f;
}

// Sink polar of a clean 18 m sailplane, m/s at a given airspeed, bank
// and airbrake. Best glide sits near 47 kt; slow flight near the stall
// and fast flight both pay for it, and a steep turn always pays.
export function sinkPolar(speed, bank, brake) {
  let sink = 0.62 + 0.0011 * Math.pow(speed - 23, 2);
  if (speed < 16) sink += (16 - speed) * 0.55;          // mushing toward the stall
  const load = 1 / Math.max(0.35, Math.cos(bank));
  sink *= 1 + (load - 1) * 1.35;
  sink += brake * 1.75;
  return sink;
}

export function stepFlight(f, input, dt) {
  if (f.state !== 'flying') return;
  f.time += dt;
  const task = f.task;

  // Bank: ailerons roll toward the commanded bank, the turn follows.
  const bankTarget = input.bank * 0.98;
  f.bank += (bankTarget - f.bank) * Math.min(1, dt * 2.6);
  const turnRate = 9.81 * Math.tan(f.bank) / Math.max(13, f.speed);
  f.heading += turnRate * dt;

  // Pitch trades energy: pull to climb and slow, push to dive and run.
  f.pitch += (input.pitch - f.pitch) * Math.min(1, dt * 3.2);
  f.brake += ((input.brake ? 1 : 0) - f.brake) * Math.min(1, dt * 4);
  f.stall = f.speed < 15.5;
  const pitchEff = f.stall ? Math.min(f.pitch, -0.35) : f.pitch; // nose drops itself
  f.speed += (-pitchEff * 2.0 - (f.speed - 24) * 0.055 - f.brake * 3.2) * dt;
  f.speed = clamp(f.speed, 11, 50);

  // Rising air is the income; the polar is the tax.
  const { lift, label } = liftAt(task, f.thermals, f.x, f.y, f.alt, f.time);
  f.lift = lift; f.liftLabel = label;
  f.sink = sinkPolar(f.speed, f.bank, f.brake);
  f.vario = lift - f.sink + pitchEff * f.speed * 0.11;
  f.varioSmooth += (f.vario - f.varioSmooth) * Math.min(1, dt * 1.8);
  f.alt += f.vario * dt;
  f.maxAlt = Math.max(f.maxAlt, f.alt);
  f.bestClimb = Math.max(f.bestClimb, f.varioSmooth);
  if (lift > 2.2 && Math.abs(f.bank) > 0.35) f.centredTime += dt; // circling in the core

  // Ground track: airspeed along heading, plus the wind's quiet push.
  const vx = Math.sin(f.heading) * f.speed + task.wind.x;
  const vy = Math.cos(f.heading) * f.speed + task.wind.y;
  f.x += vx * dt; f.y += vy * dt;
  f.distance += Math.hypot(vx, vy) * dt;
  f.x = clamp(f.x, WORLD.minX + 60, WORLD.maxX - 60);
  f.y = clamp(f.y, WORLD.minY + 60, WORLD.maxY - 60);

  // Thermals drift downwind from their ground trigger, then anchor:
  // the pilot circling in one drifts with it, as in real soaring.
  for (const th of f.thermals) {
    th.drift = Math.min(850, (th.drift || 0) + Math.hypot(task.wind.x, task.wind.y) * dt);
    const total = Math.hypot(task.wind.x, task.wind.y) || 1;
    th.x = th.seedX + (task.wind.x / total) * th.drift;
    th.y = th.seedY + (task.wind.y / total) * th.drift;
  }
  if (f.messageT > 0) f.messageT -= dt;
  checkObjective(f);
  checkGround(f);
}

function say(f, text) { f.message = text; f.messageT = 4.2; }

function checkObjective(f) {
  const obj = f.task.objectives[f.objective];
  if (!obj) return;
  if (obj.type === 'alt' && f.alt >= obj.alt) {
    f.score += 600; f.objective++;
    say(f, 'Height made — ' + Math.round(f.alt * FT).toLocaleString('en-US') + ' ft. Now bring her home.');
  } else if (obj.type === 'turn') {
    const d = Math.hypot(f.x - obj.x, f.y - obj.y);
    if (d < obj.r) {
      f.score += 700; f.objective++;
      say(f, 'Turnpoint rounded. The valley home is yours to spend.');
    }
  }
}

// Touchdown judgement: sink rate, speed, bank, slope and surface decide
// whether this was a landing, an outlanding, or a bent sailplane.
function checkGround(f) {
  const ground = terrainHeight(f.x, f.y);
  if (f.alt > ground + 1.1) return;
  f.alt = ground + 1.1;
  const slope = terrainSlope(f.x, f.y).mag;
  const sinkRate = -f.vario;
  const gentle = sinkRate < 2.9 && f.speed < 30 && Math.abs(f.bank) < 0.32;
  const firm = sinkRate < 4.3 && f.speed < 38 && Math.abs(f.bank) < 0.72 && slope < 0.5;
  const distTarget = Math.hypot(f.x - WORLD.target.x, f.y - WORLD.target.y);
  const inRings = distTarget < WORLD.target.r && onStrip(f.x, f.y);
  const objectivesDone = f.objective >= f.task.objectives.length - 1;

  let kind, title, detail;
  if (inLake(f.x, f.y)) {
    kind = 'lose'; title = 'Ditched in the lake';
    detail = 'The sailplane floats, the pilot swims. The lake is not a runway.';
  } else if (!firm || slope >= 0.65) {
    kind = 'lose'; title = slope >= 0.65 ? 'Into the mountainside' : 'A very hard arrival';
    detail = 'Sink ' + sinkRate.toFixed(1) + ' m/s at ' + Math.round(f.speed * KT) +
      ' kt. The wing spar files a formal complaint.';
  } else if (inRings && objectivesDone) {
    kind = 'win';
    const accuracy = Math.max(0, 500 - distTarget * 7);
    const timeBonus = Math.max(0, (f.task.par - f.time)) * 2;
    f.score += Math.round(800 + accuracy + timeBonus + f.centredTime * 6);
    title = distTarget < 18 ? 'Dead centre in the rings' : 'Home in the rings';
    detail = 'Touchdown ' + Math.round(distTarget) + ' m from the centre spot, ' +
      formatTime(f.time) + ' aloft, best climb ' + f.bestClimb.toFixed(1) + ' m/s.';
  } else if (onStrip(f.x, f.y) && !objectivesDone) {
    kind = 'relaunch'; title = 'Back on the meadow, task unfinished';
    detail = 'The winch crew is already walking the cable out. Relaunch and go find the lift.';
  } else if (gentle || firm) {
    kind = 'lose'; title = 'Outlanding in a field';
    detail = 'A tidy field landing, ' + (distTarget / 1000).toFixed(1) +
      ' km from the rings. The retrieve crew brings the trailer and the teasing.';
  } else {
    kind = 'lose'; title = 'Bent on arrival'; detail = 'Too fast, too steep, too late.';
  }
  f.landing = { kind, title, detail, distTarget, sinkRate };
  f.state = kind === 'win' ? 'won' : kind === 'relaunch' ? 'landed' : 'lost';
}

export function relaunch(f) {
  // Winch launch back to circuit height over the strip, clock keeps running.
  f.x = WORLD.strip.x; f.y = WORLD.strip.y - 520; f.alt = WORLD.strip.elev + 430;
  f.heading = 0; f.speed = 26; f.bank = 0; f.pitch = 0; f.brake = 0;
  f.relaunches++; f.score = Math.max(0, f.score - 150);
  f.state = 'flying'; f.landing = null;
  say(f, 'Winch launch — cable away at 1,400 ft. Go earn it back.');
}

export function formatTime(s) {
  const m = Math.floor(s / 60), sec = Math.floor(s % 60);
  return m + ':' + String(sec).padStart(2, '0');
}

export function currentObjective(f) {
  return f.task.objectives[Math.min(f.objective, f.task.objectives.length - 1)];
}

// Where the pilot should look next, for the HUD arrow and minimap.
export function objectivePoint(f) {
  const obj = currentObjective(f);
  if (obj.type === 'turn') return { x: obj.x, y: obj.y, label: 'TURNPOINT' };
  if (obj.type === 'alt') {
    // Nearest strong thermal is the honest suggestion.
    let best = null, bd = 1e9;
    for (const th of f.thermals) {
      const d = Math.hypot(f.x - th.x, f.y - th.y) - th.strength * 160;
      if (d < bd) { bd = d; best = th; }
    }
    return { x: best.x, y: best.y, label: 'NEAREST CUMULUS' };
  }
  return { x: WORLD.target.x, y: WORLD.target.y, label: 'LANDING RINGS' };
}
