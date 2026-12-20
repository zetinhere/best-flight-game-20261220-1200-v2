// Still Air world: the Aurel Valley. A long alpine trough running north,
// a lake in the south-west, a meadow landing strip beside the village of
// Brunn, pine slopes, rock and snow above. Everything is a deterministic
// function of position, so the valley is identical on every load and the
// screenshots are honest renders of the same place the player flies.

export const WORLD = {
  minX: -2800, maxX: 2800, minY: -2800, maxY: 3600,
  cloudBase: 1780,          // metres; cumulus sit here, thermals top out below
  strip: { x: 0, y: -320, halfW: 34, halfL: 330, elev: 430 },
  target: { x: 0, y: -210, r: 55 },   // landing target rings on the strip
  lake: { x: -1020, y: -1250, rx: 680, ry: 430, elev: 412 },
  village: { x: 470, y: -820 },
};

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function smooth(a, b, v) {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
function lerp(a, b, t) { return a + (b - a) * t; }

// Small deterministic hash noise for meadow patchwork and tree scatter.
export function hash2(x, y) {
  let h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return h - Math.floor(h);
}

export function valleyCentre(y) { return 320 * Math.sin(y * 0.00034) + 120 * Math.sin(y * 0.00011 + 1.7); }

// Terrain height in metres. Valley floor ~430, ridges to ~1500, the
// northern headwall higher still. The lake basin and the strip are
// flattened into the shape so landings there are fair.
export function terrainHeight(x, y) {
  const d = Math.abs(x - valleyCentre(y));
  const rise = Math.pow(smooth(620, 2350, d), 1.55);
  let h = 428 + 26 * Math.sin(y * 0.0011 + x * 0.0004) + rise * 1080;
  // Rocky detail grows with height so the floor stays smooth to land on.
  h += rise * (150 * Math.sin(x * 0.0016 + y * 0.0009) + 95 * Math.sin(x * 0.0037 - y * 0.0021 + 2.0));
  h += rise * 60 * Math.sin(x * 0.009 + y * 0.006);
  // Northern headwall closes the valley.
  h += smooth(2350, 3450, y) * 620 * (0.55 + 0.45 * Math.sin(x * 0.0012 + 0.6));
  // Southern shoulder, gentler.
  h += smooth(-1900, -2750, y) * 380;
  // Lake basin.
  const lx = (x - WORLD.lake.x) / WORLD.lake.rx, ly = (y - WORLD.lake.y) / WORLD.lake.ry;
  const ld = lx * lx + ly * ly;
  if (ld < 1.35) h = lerp(WORLD.lake.elev - 14, h, smooth(0.72, 1.35, ld));
  // Meadow strip: flat, with a soft apron.
  const sx = Math.abs(x - WORLD.strip.x), sy = Math.abs(y - WORLD.strip.y);
  const sd = Math.max(sx / (WORLD.strip.halfW + 130), sy / (WORLD.strip.halfL + 130));
  if (sd < 1.4) h = lerp(WORLD.strip.elev, h, smooth(0.55, 1.4, sd));
  // Village bench.
  const vd = Math.hypot(x - WORLD.village.x, y - WORLD.village.y);
  if (vd < 420) h = lerp(452, h, smooth(150, 420, vd));
  return h;
}

export function terrainSlope(x, y) {
  const e = 26;
  const dx = (terrainHeight(x + e, y) - terrainHeight(x - e, y)) / (2 * e);
  const dy = (terrainHeight(x, y + e) - terrainHeight(x, y - e)) / (2 * e);
  return { dx, dy, mag: Math.hypot(dx, dy) };
}

export function inLake(x, y) {
  const lx = (x - WORLD.lake.x) / WORLD.lake.rx, ly = (y - WORLD.lake.y) / WORLD.lake.ry;
  return lx * lx + ly * ly < 0.86;
}
export function onStrip(x, y) {
  return Math.abs(x - WORLD.strip.x) < WORLD.strip.halfW + 26 &&
         Math.abs(y - WORLD.strip.y) < WORLD.strip.halfL + 30;
}

// --- Tasks -----------------------------------------------------------------
// Three soaring tasks over the same valley. No engine anywhere: height is
// earned from thermals under the cumulus and from wind deflected up the
// sunlit ridge, then spent on distance and a landing in the target rings.
export const TASKS = [
  {
    name: 'First Thermal', sub: 'Midday over Brunn meadow',
    brief: 'Release from the tow, find a cumulus, circle in its thermal to 4,700 ft, then land in the rings.',
    start: { x: -260, y: -1250, alt: 1180, heading: 0.25 },
    wind: { x: 2.2, y: 0.6 }, thermalScale: 1.32, ridgeScale: 0.7,
    par: 300,
    objectives: [
      { type: 'alt', alt: 1440, label: 'Climb in a thermal to 4,700 ft' },
      { type: 'land', label: 'Land gently in the target rings' },
    ],
    palette: { skyTop: '#2e6fb8', skyMid: '#79b4dd', horizon: '#dceef2', sun: '#fff3cf', fog: '#cfe4ec', name: 'midday' },
  },
  {
    name: 'Ridge Runner', sub: 'Afternoon west wind',
    brief: 'A fresh west wind is pouring up the east ridge. Run the lift band north to the turnpoint, then come home.',
    start: { x: 180, y: -1050, alt: 1120, heading: 0.5 },
    wind: { x: 7.5, y: 1.2 }, thermalScale: 0.85, ridgeScale: 1.5,
    par: 420,
    objectives: [
      { type: 'turn', x: 1260, y: 2050, r: 360, label: 'Reach the north turnpoint cylinder' },
      { type: 'land', label: 'Land gently in the target rings' },
    ],
    palette: { skyTop: '#35679f', skyMid: '#8fb6cf', horizon: '#f2e3c2', sun: '#ffe9b0', fog: '#d8dfd2', name: 'afternoon' },
  },
  {
    name: 'Evening Glass', sub: 'Last lift before dusk',
    brief: 'The thermals are dying with the light. Round the lake turnpoint, top up to 4,600 ft, and slip home.',
    start: { x: 320, y: -700, alt: 1210, heading: -0.7 },
    wind: { x: 1.4, y: -0.8 }, thermalScale: 0.62, ridgeScale: 0.55,
    par: 540,
    objectives: [
      { type: 'turn', x: -1020, y: -1250, r: 380, label: 'Round the lake turnpoint' },
      { type: 'alt', alt: 1405, label: 'Top up to 4,600 ft' },
      { type: 'land', label: 'Land gently in the target rings' },
    ],
    palette: { skyTop: '#3b4a7d', skyMid: '#c47a63', horizon: '#f7c489', sun: '#ffb36b', fog: '#e8b48f', name: 'evening' },
  },
];

// Thermal columns: seeded over sunlit meadows and the lower slopes, each
// capped by a cumulus. Strength pulses slowly so a street of lift is a
// living thing, not a lift shaft bolted to the map.
const THERMAL_SEEDS = [
  [-420, -150, 250, 3.6], [520, 420, 230, 3.2], [-680, 780, 270, 3.9],
  [760, 1180, 240, 3.4], [-240, 1520, 260, 4.1], [980, 1780, 220, 3.0],
  [-1150, -420, 240, 2.9], [300, -1750, 250, 3.3], [1250, 260, 210, 2.8],
  [-900, 2050, 250, 3.5], [60, 2350, 280, 3.8], [-1550, 1150, 230, 2.7],
];
export function makeThermals(task) {
  return THERMAL_SEEDS.map(([x, y, r, s], i) => ({
    x, y, seedX: x, seedY: y, drift: 0, r, strength: s * task.thermalScale, phase: i * 1.37,
    cloudR: r * (1.25 + hash2(i, 7) * 0.5),
  }));
}

// Lift at a point: thermal cores, ridge deflection, and the sink that
// waits on the lee side and between streets. Returns m/s of rising air
// plus a label for the HUD ("THERMAL CORE", "RIDGE LIFT", ...).
export function liftAt(task, thermals, x, y, alt, t) {
  let lift = 0, label = '';
  for (const th of thermals) {
    const d = Math.hypot(x - th.x, y - th.y);
    if (d < th.r * 1.45 && alt < WORLD.cloudBase + 60) {
      const core = Math.exp(-(d * d) / (th.r * th.r * 0.85));
      const pulse = 0.82 + 0.28 * Math.sin(t * 0.11 + th.phase);
      const topFade = smooth(WORLD.cloudBase + 60, WORLD.cloudBase - 260, alt);
      const v = th.strength * core * pulse * (0.35 + 0.65 * topFade);
      if (v > lift) { lift = v; label = d < th.r * 0.45 ? 'THERMAL CORE' : 'THERMAL'; }
      // A ring of sink hugs every thermal.
      if (d > th.r && d < th.r * 1.45) lift -= 0.55 * Math.sin((d / th.r - 1) / 0.45 * Math.PI);
    }
  }
  // Ridge lift: wind from the west climbs the west-facing east ridge.
  const ground = terrainHeight(x, y);
  const agl = alt - ground;
  if (agl < 340 && task.wind.x > 1) {
    const slope = terrainSlope(x, y);
    const facing = slope.dx; // ground rising to the east faces the west wind
    if (facing > 0.12) {
      const v = Math.min(3.4, facing * task.wind.x * 0.85) * task.ridgeScale *
        (1 - agl / 380) * smooth(0.12, 0.4, facing);
      if (v > lift) { lift = v; label = 'RIDGE LIFT'; }
    } else if (facing < -0.18) {
      lift -= Math.min(1.6, -facing * task.wind.x * 0.4) * task.ridgeScale * (1 - agl / 380);
      if (!label) label = 'LEE SINK';
    }
  }
  return { lift, label };
}
