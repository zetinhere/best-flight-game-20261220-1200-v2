// Still Air — Soar the Ridge. Director: input, the frame loop, task
// flow, and deterministic screenshot staging (?shot=cover|ridge|final|
// title) so the hand-in images are real renders of staged flight, not
// mock-ups. The physics lives in flight.js, the valley in world.js.

import { newFlight, resetFlight, stepFlight, relaunch } from './flight.js';
import { Renderer } from './render.js';
import { drawHud } from './hud.js';
import { CockpitAudio } from './audio.js';
import { WORLD } from './world.js';

const canvas = document.getElementById('sky');
const ctx = canvas.getContext('2d');
const renderer = new Renderer(canvas);
const audio = new CockpitAudio();
const flight = newFlight(0);
const keys = new Set();
const mouse = { down: false, x: 0, y: 0 };
let lastObjective = 0, lastState = flight.state;
let stagedInput = null; // held controls for screenshot staging moments
const hint = document.getElementById('hint');

function fitCanvas() {
  // Fixed 1280x720 logical stage, scaled by CSS to the window.
  canvas.width = 1280; canvas.height = 720;
  renderer.W = 1280; renderer.H = 720;
}
fitCanvas();
addEventListener('resize', fitCanvas);

function input() {
  if (stagedInput) return stagedInput;
  let bank = 0, pitch = 0;
  if (keys.has('a') || keys.has('arrowleft')) bank -= 1;
  if (keys.has('d') || keys.has('arrowright')) bank += 1;
  if (keys.has('w') || keys.has('arrowup')) pitch += 1;    // pull: climb, slow
  if (keys.has('s') || keys.has('arrowdown')) pitch -= 1;  // push: dive, run
  if (mouse.down && flight.state === 'flying') {
    const rect = canvas.getBoundingClientRect();
    const nx = ((mouse.x - rect.left) / rect.width) * 2 - 1;
    const ny = ((mouse.y - rect.top) / rect.height) * 2 - 1;
    bank = Math.max(-1, Math.min(1, nx * 1.6));
    pitch = Math.max(-1, Math.min(1, -ny * 1.4));
  }
  return { bank, pitch, brake: keys.has(' ') || keys.has('shift') };
}

function startTask(index) {
  resetFlight(flight, index);
  lastObjective = 0; lastState = flight.state;
}

addEventListener('keydown', (e) => {
  stagedInput = null;
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  audio.ensure();
  if (e.repeat) { keys.add(k); return; }
  keys.add(k);
  if (k === 'm') audio.toggleMute();
  if (k === '1' || k === '2' || k === '3') startTask(Number(k) - 1);
  else if (k === 'r' && flight.state !== 'title') startTask(flight.taskIndex);
  else if (k === 'p') {
    if (flight.state === 'flying') flight.state = 'paused';
    else if (flight.state === 'paused') flight.state = 'flying';
  } else if (k === 'enter') {
    if (flight.state === 'title' || flight.state === 'paused') {
      if (flight.state === 'title') startTask(flight.taskIndex);
      else flight.state = 'flying';
    } else if (flight.state === 'landed') relaunch(flight);
    else if (flight.state === 'won') startTask(Math.min(2, flight.taskIndex + 1));
    else if (flight.state === 'lost') startTask(flight.taskIndex);
  }
});
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
canvas.addEventListener('mousedown', (e) => {
  audio.ensure();
  mouse.down = true; mouse.x = e.clientX; mouse.y = e.clientY;
  if (flight.state === 'title') startTask(flight.taskIndex);
});
addEventListener('mouseup', () => { mouse.down = false; });
addEventListener('mousemove', (e) => { mouse.x = e.clientX; mouse.y = e.clientY; });

// Screenshot staging: place the sailplane in a real, flyable moment of
// each task and let the normal renderer and HUD draw it. Physics keeps
// running from there, so a staged shot is a moment of actual flight.
function stageShot(name) {
  if (name === 'title') { Object.assign(flight, newFlight(0)); return; }
  if (name === 'cover') {
    // Circling in the strong thermal over the meadow, cumulus ahead,
    // vario singing, rings and village below.
    startTask(0);
    stagedInput = { bank: 0.74, pitch: 0.15, brake: false };
    Object.assign(flight, {
      x: -510, y: -300, alt: 1330, heading: 0.55, speed: 21, bank: 0.72,
      pitch: 0.1, vario: 3.1, varioSmooth: 3.0, lift: 3.9, liftLabel: 'THERMAL CORE',
      time: 214, distance: 6100, score: 0, centredTime: 38, bestClimb: 3.4,
    });
  } else if (name === 'ridge') {
    // Running the ridge-lift band north, turnpoint cylinder ahead.
    startTask(1);
    stagedInput = { bank: -0.18, pitch: -0.12, brake: false };
    Object.assign(flight, {
      x: 1520, y: 1250, alt: 820, heading: 0.14, speed: 34, bank: -0.22,
      pitch: -0.15, vario: 1.4, varioSmooth: 1.5, lift: 2.6, liftLabel: 'RIDGE LIFT',
      time: 326, distance: 12400, score: 0, bestClimb: 2.8,
    });
  } else if (name === 'final') {
    // Final approach into the rings, airbrakes out, evening light.
    startTask(2);
    stagedInput = { bank: 0.04, pitch: -0.08, brake: true };
    flight.objective = 2; flight.score = 1300;
    Object.assign(flight, {
      x: 60, y: -980, alt: 640, heading: 0.04, speed: 24, bank: 0.08,
      pitch: -0.2, brake: 0.85, vario: -2.4, varioSmooth: -2.3, lift: 0,
      liftLabel: '', time: 498, distance: 16900, bestClimb: 2.6, centredTime: 44,
    });
  }
}

const params = new URLSearchParams(location.search);
const shot = params.get('shot');
if (shot) stageShot(shot);

// Hooks for headless playtests: read state, drive keys, stage moments.
window.__stillair = {
  flight, startTask, stageShot,
  press: (k) => keys.add(k), release: (k) => keys.delete(k),
  step: (seconds, inp) => {
    const dt = 1 / 60;
    for (let t = 0; t < seconds; t += dt) stepFlight(flight, inp || input(), dt);
    return flight;
  },
};

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (flight.state === 'flying') {
    // Sub-step so fast dives and tight thermal turns stay stable.
    const inp = input();
    const steps = 3;
    for (let i = 0; i < steps; i++) stepFlight(flight, inp, dt / steps);
    if (flight.objective > lastObjective) { audio.chime(); lastObjective = flight.objective; }
  }
  if (flight.state !== lastState) {
    if (flight.state === 'won' || flight.state === 'landed') audio.thud(false);
    if (flight.state === 'lost') audio.thud(true);
    lastState = flight.state;
  }
  audio.update(flight);
  if (hint) hint.style.display = flight.state === 'title' ? '' : 'none';
  renderer.draw(flight, dt);
  drawHud(ctx, 1280, 720, flight, audio.muted);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
