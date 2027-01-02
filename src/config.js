// Shared configuration matching Godot's ChuyBlock (CLAUDE.md, ChuyLook.gd, ChuyBuilder.gd, ChuyCar.gd)

export const TYPE_ID = {
  admin: 0,
  stalinka: 1,
  khrushchevka: 2,
  panel: 3,
  modern: 4,
  glass: 5,
  low: 6,
  school: 7,
  theatre: 8,
};

export const BAY = [3.0, 3.3, 2.9, 3.0, 3.2, 1.6, 3.4, 3.6, 4.4];

export const WIN_SIZE = [
  [0.82, 0.52],
  [0.44, 0.60],
  [0.50, 0.52],
  [0.52, 0.50],
  [0.62, 0.56],
  [0.94, 0.86],
  [0.42, 0.46],
  [0.64, 0.62],
  [0.36, 0.66],
];

export const REVEAL_DEPTH = [0.30, 0.24, 0.18, 0.14, 0.16, 0.05, 0.20, 0.22, 0.30];

export const MARGIN = 0.6;
export const SIDEWALK_Y = 0.15;
export const ARYK_DEPTH = -0.45;
export const MANAS_POS = [11.8, 0.0, -32.3];
export const HARDCODED_LANDMARK_IDS = new Set([36823758]); // State History Museum

export const PLAYER_CFG = {
  walk: 1.9,
  run: 5.6,
  accel: 14.0,
  gravity: 22.0,
  jump: 5.2,
  mouseSens: 0.0024,
  radius: 0.32,
  height: 1.75,
  stepH: 0.36,
  camSpringFoot: 3.4,
  camSpringBike: 4.3,
  camSpringCar: 6.0,
  camFov: 54.0,
  camFovBoost: 10.0,
};

export const CAR_CFG = {
  mass: 1590.0,           // with the driver
  wheelRadius: 0.331,
  rest: 0.20,
  droop: 0.10,
  kSpring: 42000.0,
  cBump: 2600.0,
  cRebound: 3600.0,
  kArbF: 16000.0,
  kArbR: 11000.0,
  muDry: 0.95,
  muWet: 0.80,
  pMax: 150000.0,
  fDriveMax: 6000.0,
  fReverse: 3600.0,
  vReverseMax: 8.0,
  fBrake: 14000.0,
  cda: 0.5 * 1.2 * 0.28 * 2.25,
  crr: 0.013,
  steerLowRad: (34.0 * Math.PI) / 180.0,
  steerHighRad: (5.5 * Math.PI) / 180.0,
  length: 4.885,
  width: 1.84,
  height: 1.47,
  wheelbase: 2.82,
  halfTrack: 0.8,
  hubsDefault: [
    [0.79, 0.34, 1.41],
    [-0.79, 0.34, 1.41],
    [0.79, 0.34, -1.41],
    [-0.79, 0.34, -1.41],
  ],
};

// Bishkek street car color mix: [r, g, b, metallic, weight]
export const CAR_PALETTE = [
  [0.86, 0.86, 0.84, 0.0, 0.30],
  [0.62, 0.63, 0.64, 1.0, 0.20],
  [0.04, 0.04, 0.045, 0.6, 0.20],
  [0.32, 0.33, 0.35, 1.0, 0.10],
  [0.10, 0.14, 0.24, 1.0, 0.05],
  [0.55, 0.49, 0.40, 1.0, 0.05],
  [0.42, 0.05, 0.05, 1.0, 0.05],
  [0.12, 0.22, 0.16, 1.0, 0.05],
];

export const LOOK_CFG = {
  lutSize: 33,
  day: {
    // Punchy golden-afternoon Bishkek daylight: deep asphalt, rich shadows, warm key / cool sky separation
    exposure: 0.86,
    sunAzDeg: 230.0,
    sunElDeg: 35.0,
    sunColor: [1.0, 0.89, 0.74],
    sunEnergy: 3.10,
    envIntensity: 0.78,
    fogColor: [0.55, 0.655, 0.765],   // milky valley air (drone photo of the square, September)
    fogDensity: 0.00022,
    bloomStrength: 0.04,
    bloomThreshold: 2.2,
    bloomRadius: 0.22,
    // no clouds, no smog (look.js): fill = tint of the diffuse sky light, hemi = factor of the hemisphere light
    clear: { sunEnergy: 5.2, exposure: 0.82, hemi: 0.45, fill: [0.53, 0.51, 0.485] },
  },
  // clear frosty afternoon (reference photo of the 12th microdistrict): yards lie in blue shade, the upper floors glow
  // The sun stands as high as on a December noon: it gets into the streets, and open shade is as dark against it as in summer (day.clear)
  winter: {
    exposure: 0.86,
    sunAzDeg: 214.0,
    sunElDeg: 23.0,
    sunColor: [1.0, 0.87, 0.69],
    sunEnergy: 7.2,
    envIntensity: 0.66,
    hemi: 0.27,
    fill: [0.37, 0.42, 0.54],
    fogColor: [0.70, 0.74, 0.80],
    fogDensity: 0.00042,
    bloomStrength: 0.05,
    bloomThreshold: 1.9,
    bloomRadius: 0.30,
  },
  // the sun goes down into the smog (reference photo of a microdistrict street, December)
  golden: {
    exposure: 1.0,
    sunAzDeg: 240.0,
    sunElDeg: 6.5,
    sunColor: [1.0, 0.56, 0.24],
    sunEnergy: 3.6,
    envIntensity: 0.85,
    fogColor: [0.285, 0.292, 0.290],      // HAZE.base in goldenSky.js
    fogDensity: 0.00115,
    bloomStrength: 0.14,
    bloomThreshold: 1.6,
    bloomRadius: 0.60,
  },
  // the same hour without smog: warm light along the streets, blue shade, a painted sky (src/sunsetSky.js)
  sunset: {
    exposure: 0.94,
    sunAzDeg: 240.0,
    sunElDeg: 8.5,
    sunColor: [1.0, 0.53, 0.21],
    sunEnergy: 6.8,
    envIntensity: 0.95,
    fill: [0.80, 0.80, 0.86],
    fogColor: [0.41, 0.31, 0.34],
    fogDensity: 0.00036,
    bloomStrength: 0.085,
    bloomThreshold: 2.6,
    bloomRadius: 0.50,
  },
  // half an hour after sunset: the sky still glows, the streets live on lamps, windows and headlights
  evening: {
    exposure: 1.42,
    sunAzDeg: 250.0,
    sunElDeg: 42.0,                       // no sun any more: a breath of blue from above, so that things keep their shape
    sunColor: [0.50, 0.62, 1.0],
    sunEnergy: 0.16,
    envIntensity: 1.55,
    fogColor: [0.078, 0.088, 0.142],
    fogDensity: 0.00034,
    bloomStrength: 0.22,
    bloomThreshold: 1.25,
    bloomRadius: 0.50,
    glowAzDeg: 243.0,                     // where the sun went down
  },
};

// Rendering upgrades (src/pbr.js, src/fx.js). Defaults here, URL overrides: ?pbr=0, ?fx=0, ?hdri=1, ?wet=1
const _q = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams();
const _flag = (k, d) => (_q.has(k) ? _q.get(k) !== '0' : d);
export const FX_CFG = {
  pbr: _flag('pbr', true),       // CC0 PBR sets on asphalt, lawn, kerbs, OSM facades
  hdri: _flag('hdri', false),    // urban street HDRI for lighting / reflections only (background stays)
  fx: _flag('fx', true),         // N8AO instead of GTAO (fixes the dark shards on foliage cards, half the draws), height fog, grain
  trees: _flag('trees', true),   // crowns of small leaf sprays on grown branches (scripts/blender/vision/trees.py); ?trees=0 = the old clusters
  yard: _flag('yard', true),     // reference yard: blade grass, aryk, leaf-shaped shadows, precise ground noise (src/realYard.js)
  lens: _flag('lens', true),     // eye adaptation, sun shafts and flare, blur at speed (src/lens.js)
  kit: _flag('kit', true),           // panel houses close by from cells made in Blender (src/panelKit.js)
  towers: _flag('towers', true),     // high new houses from facade cells made in Blender (src/towers.js); 0: before
  details: _flag('details', true),   // lived-in details of houses and yards by rules (src/details.js)
  wet: _flag('wet', false),      // wet streets after rain (no rain particles)
  grain: 0.015,
  heightFog: { density: 0.0005, falloff: 0.035 },   // extra fog per metre at y = 0, e-folding 1/falloff m
};

export const SIGN_UV = { crossing: 0, main: 1, giveway: 2, bus: 3 };

export const STORY_BRAND = 'Жаднекс Еда';
export const DEBT_TOTAL = 120000;

export function makeRng(seed) {
  let s = seed >>> 0;
  return {
    next() {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    range(a, b) {
      return a + (b - a) * this.next();
    },
    int(a, b) {
      return Math.floor(this.range(a, b + 0.999999));
    },
  };
}

export function hash2(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

export function lerpAngle(a, b, t) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function fmtMoney(v) {
  const neg = v < 0;
  const s = String(Math.abs(Math.round(v)));
  return (neg ? '-' : '') + s.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

export function pointInPolygon(px, pz, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], zi = ring[i][1];
    const xj = ring[j][0], zj = ring[j][1];
    if ((zi > pz) !== (zj > pz) && px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-12) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

// ?wsun=0: the flat winter light as it was
if (new URLSearchParams(globalThis.location?.search).get('wsun') === '0') { Object.assign(LOOK_CFG.winter, { exposure: 0.94, sunElDeg: 12.5, sunColor: [1.0, 0.70, 0.40], sunEnergy: 5.6, hemi: 0.95, flat: true }); delete LOOK_CFG.winter.fill; }
