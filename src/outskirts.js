import * as THREE from 'three';
import { hash2, makeRng, SIDEWALK_Y } from './config.js';
import { inGorge, roadX } from './alaarcha.js';
import { footprintObb } from './typicalHouses.js';

// Around the city built in detail there was one bare plain up to the mountains. Streets, houses and big buildings here are the
// real ones from OpenStreetMap (scripts/build_outskirts.py) in simple shapes, drawn in tiles; fences, trees and window rows are
// made up. Where the map is empty there are fields with poplar belts. `?outskirts=0` turns it off.
const ON = new URLSearchParams(globalThis.location?.search || '').get('outskirts') !== '0';
const Y = -0.15, C = 40, X0 = -4400, X1 = 6000, Z0 = -3200, Z1 = 9360, NX = (X1 - X0) / C, NZ = (Z1 - Z0) / C, TILE = 1100;
const CITY = [[-1000, -1250, 1620, 330]];
const lin = (c) => new THREE.Color().setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace);
const LITE = new URLSearchParams(globalThis.location?.search || '').get('lite') === '1';
const YARDS = !LITE && new URLSearchParams(globalThis.location?.search || '').get('outyard') !== '0';   // ?outyard=0: grass round the houses, as before
const RICH = !LITE && new URLSearchParams(globalThis.location?.search || '').get('outwall') !== '0';   // ?outwall=0: bare walls and roads, as before
// walls in metres: plaster or brick, a plinth, windows with frames, sills and curtains, a door; sheet metal on the roof
const HOUSE = `
float oW = vS.x, oZ = vS.y, oFar = fwidth(vG.x) + fwidth(vG.y) + fwidth(vG.z);
if (vP.x == 1.0) {
  vec3 tin = vId < 0.42 ? vec3(0.235, 0.235, 0.23) : vId < 0.68 ? vec3(0.21, 0.072, 0.052) : vId < 0.84 ? vec3(0.062, 0.125, 0.092) : vec3(0.085, 0.135, 0.22);
  float x = vP.y * oW, wave = vId < 0.30 ? 0.5 + 0.5 * sin(x * 42.0) : smoothstep(0.0, 0.10, abs(fract(x / 0.55) - 0.5) - 0.40), thin = 1.0 - smoothstep(0.02, 0.09, oFar);
  tin *= 1.0 - (vId < 0.30 ? 0.30 : 0.38) * wave * thin;
  tin = mix(tin, vec3(0.16, 0.085, 0.045), 0.55 * smoothstep(0.62, 0.85, oN(vec2(x * 1.4, vP.z * 2.2) + vId * 90.0)) * step(0.35, fract(vId * 13.7)));   // rust runs down
  diffuseColor.rgb = tin * (0.82 + 0.30 * oN(vec2(x * 0.5, vP.z * 3.0) + vId * 40.0)) * (1.0 - 0.25 * smoothstep(0.03, 0.0, vP.z));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.87, 0.89, 0.93), smoothstep(0.2, 0.7, uSnow));
} else {
  bool gable = vP.x == 2.0, side = gable || vS.z < 2.5; float x = side ? vG.z : vG.x, xw = vP.y * oW, y = gable ? vG.y : (vP.z * 1.3 - 0.3) * oZ, kind = fract(vId * 7.31), near1 = 1.0 - smoothstep(0.008, 0.035, oFar), near2 = 1.0 - smoothstep(0.03, 0.16, oFar);
  float hue = fract(vId * 17.3); vec3 wall = hue < 0.30 ? vec3(0.66, 0.65, 0.61) : hue < 0.50 ? vec3(0.58, 0.49, 0.35) : hue < 0.63 ? vec3(0.36, 0.49, 0.60) : hue < 0.73 ? vec3(0.42, 0.53, 0.43) : hue < 0.86 ? vec3(0.54, 0.38, 0.20) : vec3(0.35, 0.34, 0.32);   // whitewash, cream, pale blue and green, ochre, bare shotcrete
  bool shed = oZ < 2.4; if (shed) { float pl = floor(x / 0.17); wall = mix(vec3(0.20, 0.135, 0.085), vec3(0.23, 0.22, 0.20), step(0.45, fract(vId * 5.9))) * (0.75 + 0.5 * oH(vec2(pl, vId * 77.0))) * (1.0 - 0.6 * step(fract(x / 0.17), 0.07)); kind = 0.9; }   // boards
  float a = oN(vec2(x, y) * 0.55 + vId * 60.0), b = oN(vec2(x, y) * 3.1 + vId * 20.0), c = oN(vec2(x, y) * 17.0);
  if (kind < 0.27) {   // burnt brick, light joints
    vec2 q = vec2(x / 0.26, y / 0.088); q.x += 0.5 * mod(floor(q.y), 2.0); vec2 f = fract(q); float h = oH(floor(q) + floor(vId * 99.0));
    wall = mix(vec3(0.285, 0.138, 0.094), vec3(0.345, 0.215, 0.150), fract(vId * 31.0)) * mix(0.94, 0.72 + 0.46 * h, near1);
    wall = mix(wall, vec3(0.36, 0.33, 0.29), near1 * max(step(f.x, 0.05), step(f.y, 0.14)));
  } else if (kind < 0.44) wall *= 1.0 - near2 * 0.30 * step(fract(y / 0.19), 0.10);   // siding
  wall *= 0.80 + 0.22 * a + 0.13 * b + 0.10 * (c - 0.5) * near2;
  wall = mix(wall, wall * vec3(0.60, 0.52, 0.43), 0.75 * smoothstep(0.9 + 0.5 * a, 0.25, y));                                      // splashes of mud
  wall *= 1.0 - 0.28 * smoothstep(0.62, 0.9, oN(vec2(x * 2.6 + vId * 50.0, y * 0.22))) * smoothstep(oZ * 0.35, oZ, y) * (side ? 0.0 : 1.0);              // runs under the eaves
  if (y < 0.42 && !shed) wall = vec3(0.185, 0.178, 0.165) * (0.75 + 0.4 * b);
  if (!gable) {
    float two = step(4.5, oZ), fh = mix(oZ, oZ * 0.5, two), fy = mod(max(y, 0.0), fh), n = max(1.0, floor((oW - 0.6) / 2.9)), step1 = oW / n, id = floor(xw / step1), s = oH(vec2(id + vS.z * 17.0, vId * 531.0 + floor(y / fh) * 7.0));
    vec2 p = vec2((fract(xw / step1) - 0.5) * step1, fy - (0.92 + 0.62)); bool door = vS.z == 3.0 && y < fh && id == floor(n * fract(vId * 5.3));
    vec2 half2 = door ? vec2(0.46, 1.04) : vec2(s < 0.35 ? 0.50 : 0.72, 0.62); if (door) p.y = fy - (shed ? 0.96 : 1.40);
    vec2 e = abs(p) - half2; float d = max(e.x, e.y), aa = max(oFar * 0.5, 0.004), in1 = 1.0 - smoothstep(-aa, aa, d), blank = door ? 0.0 : shed ? 1.0 : step(0.86, s);
    wall *= 1.0 - 0.30 * (1.0 - blank) * (1.0 - in1) * smoothstep(0.16, 0.0, d) * step(p.y, 0.0);                                   // shade of the sill
    float trim = (1.0 - blank) * (1.0 - smoothstep(0.09 - aa, 0.09 + aa, d)); wall = mix(wall, fract(vId * 3.7) < 0.3 ? vec3(0.13, 0.20, 0.27) : vec3(0.58, 0.57, 0.54), trim * near2);
    if (in1 * (1.0 - blank) > 0.0) {
      vec3 g;
      if (door) g = mix(vec3(0.10, 0.060, 0.038), vec3(0.055, 0.090, 0.075), step(0.5, fract(vId * 23.0))) * (0.8 + 0.3 * step(0.05, abs(abs(p.x) - 0.23)) * step(0.05, abs(p.y + 0.2)));
      else {
        float fr = min(min(abs(p.x - (s < 0.35 ? 9.0 : half2.x * 0.33)), abs(d)), abs(p.y - 0.30) + step(p.x, half2.x * 0.33 - 9.0 * step(s, 0.35)) * 9.0);
        g = mix(vec3(0.030, 0.038, 0.046), vec3(0.15, 0.20, 0.26), smoothstep(-0.7, 0.8, p.y + 0.35 * p.x + 0.3 * (s - 0.5)));      // the sky in the glass
        g = mix(g, vec3(0.42, 0.40, 0.36) * (0.72 + 0.28 * abs(sin(p.x * 21.0 + s * 9.0))), 0.55 * step(0.42, fract(s * 7.0)) * step(0.10 + 0.4 * fract(s * 3.0), abs(p.x) / half2.x));   // curtains
        g = mix(g, vec3(0.62, 0.62, 0.60), near2 * (1.0 - smoothstep(0.032 - aa, 0.032 + aa, fr))); g *= 1.0 - 0.45 * smoothstep(0.16, 0.0, half2.y - p.y);
        oEmit = vec3(1.0, 0.68, 0.36) * in1 * uNight * step(0.52, fract(s * 91.7)) * 0.85 * (0.6 + 0.4 * abs(sin(p.x * 21.0)));
      }
      wall = mix(wall, g, in1 * (1.0 - blank));
    }
    if (!side) wall *= 1.0 - 0.42 * smoothstep(0.42, 0.02, oZ - y);                                                                            // under the eaves
  }
  diffuseColor.rgb = mix(wall, vec3(0.87, 0.89, 0.93), 0.8 * smoothstep(0.2, 0.7, uSnow) * smoothstep(0.32, 0.12, y));
}`;
const SUN = new URLSearchParams(globalThis.location?.search || '').get('outsun') !== '0';   // ?outsun=0: no shadows here, as before
const WALL = [[0.90, 0.88, 0.83], [0.86, 0.80, 0.68], [0.80, 0.84, 0.86], [0.66, 0.44, 0.34], [0.78, 0.70, 0.58], [0.88, 0.86, 0.80]].map(lin);
const FIELD = [[0.50, 0.47, 0.34], [0.38, 0.43, 0.27], [0.43, 0.39, 0.32], [0.45, 0.46, 0.31], [0.33, 0.40, 0.24]].map(lin), GARDEN = [[0.46, 0.46, 0.34], [0.50, 0.47, 0.35], [0.43, 0.44, 0.32]].map(lin), LANE = lin([0.58, 0.55, 0.50]);
const FENCE = [[0.24, 0.36, 0.29], [0.42, 0.27, 0.22], [0.56, 0.56, 0.54], [0.60, 0.42, 0.33], [0.26, 0.33, 0.44], [0.62, 0.58, 0.50]].map(lin), BLOCK = [[0.74, 0.72, 0.67], [0.66, 0.65, 0.62], [0.80, 0.76, 0.66], [0.62, 0.46, 0.38], [0.72, 0.75, 0.77], [0.84, 0.81, 0.75]].map(lin);

// unit house: x along the front, 1 x 1 x 1 to the eaves, roof 0.55 above; aP = (part, u): part 1 = roof
function houseGeo() {
  const p = [], a = [], q = (A, B, D, E, part) => { for (const [v, u, w] of [[A, 0, 0], [B, 1, 0], [D, 1, 1], [A, 0, 0], [D, 1, 1], [E, 0, 1]]) { p.push(...v); a.push(part, u, w); } }, t = (A, B, D) => { for (const v of [A, B, D]) { p.push(...v); a.push(2, 0, 0); } };
  const x = 0.5, z = 0.5, r = 1.55, o = 0.56;
  q([-x, -0.3, z], [x, -0.3, z], [x, 1, z], [-x, 1, z], 0); q([x, -0.3, -z], [-x, -0.3, -z], [-x, 1, -z], [x, 1, -z], 0); q([x, -0.3, z], [x, -0.3, -z], [x, 1, -z], [x, 1, z], 0); q([-x, -0.3, -z], [-x, -0.3, z], [-x, 1, z], [-x, 1, -z], 0);
  q([-o, 0.93, o], [o, 0.93, o], [o, r, 0], [-o, r, 0], 1); q([o, 0.93, -o], [-o, 0.93, -o], [-o, r, 0], [o, r, 0], 1); t([x, 1, z], [x, 1, -z], [x, r, 0]); t([-x, 1, -z], [-x, 1, z], [-x, r, 0]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('aP', new THREE.Float32BufferAttribute(a, 3)); g.computeVertexNormals(); return g;
}
function treeGeo() {   // a crown of two rings, unit height
  const p = [], n = 4, ring = (k, y, r, o) => { const a = ((k + o) / n) * 2 * Math.PI; return [Math.cos(a) * r, y, Math.sin(a) * r]; };
  for (let k = 0; k < n; k++) {
    const a = ring(k, 0.34, 0.46, 0), b = ring(k + 1, 0.34, 0.46, 0), c = ring(k, 0.72, 0.42, 0.5), d = ring(k + 1, 0.72, 0.42, 0.5);
    p.push(...b, ...a, ...c, ...b, ...c, ...d, ...d, ...c, 0, 1, 0, ...a, ...b, 0, 0.1, 0);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(p.map((v, i) => (i % 3 === 1 ? (v - 0.45) * 1.3 : v * 1.7)), 3)); return g;
}
const NOISE = `
float oH(vec2 p) { vec3 q = fract(p.xyx * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float oN(vec2 p) { vec2 i = floor(p), f = p - i; f = f * f * (3.0 - 2.0 * f); return mix(mix(oH(i), oH(i + vec2(1.0, 0.0)), f.x), mix(oH(i + vec2(0.0, 1.0)), oH(i + 1.0), f.x), f.y); }`;
function material(shared, key, vert, frag, params = {}) {
  const m = new THREE.MeshLambertMaterial(params);
  m.customProgramCacheKey = () => `outskirts-${key}`;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uSnow: shared.uSnow, uNight: shared.uNight, uAutumn: shared.uAutumn });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec3 aP;\nvarying vec3 vP, vS, vG;\nvarying float vId, vUp;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n\n#ifdef USE_INSTANCING\nvId = fract(sin(dot(instanceMatrix[3].xz, vec2(12.99, 78.23))) * 43758.5);\n#else\nvId = 0.5;\n#endif\n vUp = objectNormal.y; vS = vec3(1.0); vG = position; ${vert}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uSnow, uNight, uAutumn;\nvarying vec3 vP;\nvarying float vId, vUp;\nvarying vec3 vS, vG;\nvec3 oEmit = vec3(0.0);\n${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${frag}`).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += oEmit;');
  };
  return m;
}

const NEAR_TREES = 1085;   // nearer than this the same trees come from the usual tree fields of uptown.js
const pairs = (f) => { const o = []; for (let i = 0; i < f.length; i += 2) o.push([f[i], f[i + 1]]); return o; };
export async function loadOutskirts() {
  if (!ON) return null;
  try {
    const buf = await (await fetch('/web-assets/uptown/outskirts.json.gz')).arrayBuffer(), h = new Uint8Array(buf, 0, 2);
    if (h[0] !== 0x1f || h[1] !== 0x8b) return JSON.parse(new TextDecoder().decode(buf));   // already unpacked by the browser
    return await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
  } catch (e) { console.warn('outskirts data:', e.message); return null; }
}
// cells of 40 m where the map has nothing
const at = (x, z) => { const i = Math.floor((x - X0) / C), j = Math.floor((z - Z0) / C); return i < 0 || j < 0 || i >= NX || j >= NZ ? -1 : j * NX + i; };
function mapped(buildings, city, osm) {
  const busy = new Uint8Array(NX * NZ);
  const mark = (x, z, r) => { for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) { const k = at(x + dx * C, z + dz * C); if (k >= 0) busy[k] = 1; } };
  const line = (pts, r, closed) => { for (let i = closed ? 0 : 1; i < pts.length; i++) { const a = pts[(i || pts.length) - 1], b = pts[i], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / C) || 1; for (let k = 0; k <= n; k++) mark(a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n, r); } };
  for (const l of [buildings, city.buildings]) for (const b of l) line(b.outer, 1, true);
  for (const l of city.lanes) line(l.pts, 1);
  for (const l of city.rails || []) line(l, 1);
  for (const l of city.ped_paths || []) line(l, 0);
  for (const w of city.water || []) for (let i = 0; i < w.v.length; i += 2) mark(w.v[i], w.v[i + 1], 1);
  for (const p of [...(city.parked || []), ...(city.fences || [])]) mark(p[0], p[1], 0);
  for (const h of osm?.houses || []) mark(h[0], h[1], 1);
  for (const b of osm?.big || []) for (let i = 0; i < b[1].length; i += 2) mark(b[1][i], b[1][i + 1], 1);
  for (const w of osm?.roads || []) line(pairs(w[3]), 1);
  // mapped groves and parks stay as they are
  const grove = new Uint8Array(NX * NZ); for (const t of city.trees || []) { const k = at(t[0], t[1]); if (k >= 0 && ++grove[k] === 3) busy[k] = 1; }
  return busy;
}

// small bare patches between the houses get the usual trees of the game (call before they are built); big ones are left to buildOutskirts
export function plantGaps({ buildings, city, rect }) {
  if (!ON) return;
  const busy = mapped(buildings, city), seen = new Uint8Array(NX * NZ), rnd = makeRng(77), R = () => rnd.next();
  const inside = (k) => { const x = X0 + ((k % NX) + 0.5) * C, z = Z0 + (Math.floor(k / NX) + 0.5) * C; return x > rect[0] + 20 && x < rect[2] - 20 && z > rect[1] + 60 && z < rect[3] - 20; };
  for (let k0 = 0; k0 < busy.length; k0++) {
    if (busy[k0] || seen[k0] || !inside(k0)) continue;
    const cells = [k0]; seen[k0] = 1;
    for (let q = 0; q < cells.length; q++) for (const n of [cells[q] - 1, cells[q] + 1, cells[q] - NX, cells[q] + NX]) if (n >= 0 && n < busy.length && !busy[n] && !seen[n] && inside(n)) { seen[n] = 1; cells.push(n); }
    if (cells.length > 40) continue;
    for (const k of cells) for (let n = 3 + Math.floor(2.5 * R()); n > 0; n--) { const p = R() < 0.25 ? 1 + Math.floor(2 * R()) : 0; city.trees.push([X0 + ((k % NX) + R()) * C, Z0 + (Math.floor(k / NX) + R()) * C, (p ? 10 : 6) + 7 * R(), p]); }
  }
}

export function buildOutskirts({ root, shared, physics, buildings, city, rect, osm, streetPts }) {
  if (!ON) return null;
  const busy = mapped(buildings, city, osm);
  const boxes = [rect, ...CITY], away = (x, z) => Math.min(...boxes.map(([a, b, c, d]) => Math.hypot(Math.max(a - x, 0, x - c), Math.max(b - z, 0, z - d))));   // metres outside the mapped city
  const deep = (x, z) => (x > CITY[0][0] && x < CITY[0][2] && z > CITY[0][1] && z < CITY[0][3]);
  const free = (x, z) => { const k = at(x, z); return k >= 0 && !busy[k] && !deep(x, z) && !inGorge(x, z, -150) && !(z > 7200 && Math.abs(x - roadX(z)) < 70); };
  const base = (x, z) => (x > rect[0] && x < rect[2] && z > rect[1] + 38 && z < rect[3] ? SIDEWALK_Y : Y);   // the mapped ground lies higher than the plain
  const H = new Map(), T = new Map(), S = [], put = (M, x, z, v) => { const k = `${Math.floor(x / TILE)},${Math.floor(z / TILE)}`; (M.get(k) ?? M.set(k, []).get(k)).push(v); };
  const tree = (x, z, h, w) => { if (free(x, z)) put(T, x, z, [x, z, h, w]); };
  const strip = (x, z, along, len, wid, col) => S.push([x, z, along, len, wid, col]);
  const CW = 480, CH = 400;
  for (let cz = Z0; cz < Z1; cz += CH) for (let cx = X0; cx < X1; cx += CW) {
    const mx = cx + CW / 2, mz = cz + CH / 2, d = away(mx, mz), s = Math.round(cx * 3 + cz * 7) >>> 0, rnd = makeRng(s + 11), R = () => rnd.next(); if (d > 2600 || deep(mx, mz)) continue;
    const near = 1 - THREE.MathUtils.smoothstep(d, 500, 1500), village = hash2(cx / CW, cz / CH) < (osm ? 0 : 0.18 + 0.72 * near), turn = hash2(cz / CH, cx / CW + 5) < 0.5;
    const L = turn ? CH : CW, D = turn ? CW : CH, W = (u, v) => (turn ? [mx + v, mz + u] : [mx + u, mz + v]);
    if (village) for (let v = -D / 2 + 33; v < D / 2 - 20; v += 66) {
      // a lane with a row of lots on both sides, in pieces of 80 m: only where nothing mapped stands
      for (let u = -L / 2 + 40; u < L / 2; u += 80) { const [x, z] = W(u, v); if (!free(x, z)) continue; strip(x, z, turn, 80.5, 62, GARDEN[Math.floor(R() * 3)]); strip(x, z, turn, 80.5, 6, LANE); }
      for (let u = -L / 2 + 10; u < L / 2; u += 19 + 3 * R()) for (const k of [-1, 1]) {
        const back = 9 + 5 * R(), [x, z] = W(u, v + k * back);
        if (R() < 0.84 && free(x, z)) put(H, x, z, [x, z, 8 + 5 * R(), 6.5 + 3 * R(), R() < 0.14 ? 5.6 : 2.7 + 0.7 * R(), (turn ? Math.PI / 2 : 0) + (R() < 0.3 ? Math.PI / 2 : 0), Math.floor(R() * WALL.length)]);
        for (let n = R() < 0.6 ? 2 : 1; n > 0; n--) { const h = 4 + 4.5 * R(); tree(...W(u + 9 * (R() - 0.5), v + k * (17 + 13 * R())), h, h * (0.75 + 0.3 * R())); }
      }
    } else {
      // fields with belts of poplars
      const n = 2 + Math.floor(R() * 2);
      for (let i = 0; i < n; i++) { const v = -D / 2 + ((i + 0.5) * D) / n, col = FIELD[Math.floor(R() * FIELD.length)]; for (let u = -L / 2 + 40; u < L / 2; u += 80) { const [x, z] = W(u, v); if (free(x, z)) strip(x, z, turn, 80.5, D / n - 3, col); } }
      if (R() < 0.45) { const v0 = -D / 2 + D / n / 2, half = D / n / 2 - 12; for (let u = -L / 2 + 12; u < L / 2 - 8; u += LITE ? 20 : 13) for (let q = -half; q < half; q += LITE ? 20 : 13) if (R() < 0.9) { const h = 4.5 + 1.5 * R(); tree(...W(u, v0 + q), h, h * 0.95); } }   // an orchard
      for (const e of [-1, 1, ...(n > 2 ? [1 / 3, -1 / 3] : [0])]) if (R() < (LITE ? 0.6 : 0.9)) for (let u = -L / 2; u < L / 2; u += 6.5 + 2 * R()) { const h = 11 + 7 * R(); if (R() < 0.93) tree(...W(u, e * (D / 2 - 3) + 1.5 * R()), h, h * 0.24); }
    }
  }
  // --- the real suburbs ---
  const F = 4, FX = (X1 - X0) / F, FZ = (Z1 - Z0) / F, fine = new Uint8Array(FX * FZ), fat = (x, z) => { const i = Math.floor((x - X0) / F), j = Math.floor((z - Z0) / F); return i < 0 || j < 0 || i >= FX || j >= FZ ? -1 : j * FX + i; };
  const out = (x, z) => inGorge(x, z, -150) || (z > 7330 && Math.abs(x - roadX(z)) < 24), rr = makeRng(4242), Q1 = () => rr.next(), roads = new Map(), yards = new Map(), blocks = new Map(), fences = new Map(), addF = (x, z, v) => { const k = `${Math.floor(x / TILE)},${Math.floor(z / TILE)}`; (fences.get(k) ?? fences.set(k, []).get(k)).push(v); };
  const treeAt = (x, z, h, w) => { const k = fat(x, z); if (k >= 0 && !fine[k] && !out(x, z)) put(T, x, z, [x, z, h, w]); };
  let net = [];
  if (osm) {
    const ways = net = osm.roads.map(([w, paved, name, f]) => ({ w, paved, name, pts: pairs(f) })).sort((a, b) => a.paved - b.paved || a.w - b.w);
    for (const o of ways) {   // pieces of at most 40 m, so the ribbon follows the relief
      const p = [];
      o.pts.forEach((b, i) => { if (!i) return void p.push(b); const a = o.pts[i - 1], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 40) || 1; for (let k = 1; k <= n; k++) p.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]); });
      o.pts = p;
      for (let i = 1; i < p.length; i++) { const [a, b] = [p[i - 1], p[i]], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / L, nz = (b[0] - a[0]) / L; for (let s = 0; s <= L; s += 3) for (let d = -o.w / 2 - 1; d <= o.w / 2 + 1; d += 3) { const k = fat(a[0] + ((b[0] - a[0]) * s) / L + nx * d, a[1] + ((b[1] - a[1]) * s) / L + nz * d); if (k >= 0) fine[k] = 1; } }
      if (o.name && streetPts) for (let i = 0; i < p.length; i++) if (!out(...p[i])) streetPts.push([p[i][0], p[i][1], o.name]);
    }
    for (const [x, z, a, b, yaw, lv] of osm.houses) {
      if (out(x, z)) continue;
      const c = Math.cos(yaw), s = Math.sin(yaw), h = lv > 1 ? 5.4 + 0.6 * Q1() : 2.7 + 0.7 * Q1();
      for (let u = -a / 2; u <= a / 2 + 1; u += 3) for (let v = -b / 2; v <= b / 2 + 1; v += 3) { const k = fat(x + u * c - v * s, z + u * s + v * c); if (k >= 0 && !fine[k]) fine[k] = 2; }
      put(H, x, z, [x, z, a, b, h, -yaw, Math.floor(Q1() * WALL.length)]);
    }
    for (const [lv, f] of osm.big) {
      const ring = pairs(f), o = footprintObb(ring); if (out(o.cx, o.cz) || ring.length < 3) continue;
      const h = lv ? Math.max(4.2, lv * 3.05 + 0.8) : 5.5 + 3 * Q1(), k = `${Math.floor(o.cx / TILE)},${Math.floor(o.cz / TILE)}`; (blocks.get(k) ?? blocks.set(k, []).get(k)).push([ring, h, Math.floor(Q1() * BLOCK.length), lv ? 0 : 2]);
      for (let u = -o.L / 2; u <= o.L / 2; u += 3) for (let v = -o.D / 2; v <= o.D / 2; v += 3) { const q = fat(o.cx + u * Math.cos(o.ang) - v * Math.sin(o.ang), o.cz + u * Math.sin(o.ang) + v * Math.cos(o.ang)); if (q >= 0) fine[q] = 2; }
      if (physics) { if (physics.addBuildingPoly) physics.addBuildingPoly(ring, -1, h); else physics.addBox(o.cx, o.cz, o.L, o.D, -o.ang, h); }
    }
    for (const o of ways) {
      const pos = [], att = [], p = o.pts;
      for (let i = 0; i < p.length; i++) {
        const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (-(b[1] - a[1]) / L) * o.w * 0.5, nz = ((b[0] - a[0]) / L) * o.w * 0.5;
        pos.push([p[i][0] - nx, p[i][1] - nz, p[i][0] + nx, p[i][1] + nz]); att.push(i ? att[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]) : 0);
      }
      for (let i = 1; i < p.length; i++) {
        const [x, z] = p[i]; if (out(x, z) || out(...p[i - 1])) continue;
        const k = `${Math.floor(x / TILE)},${Math.floor(z / TILE)}`; (roads.get(k) ?? roads.set(k, []).get(k)).push([pos[i - 1], pos[i], att[i - 1], att[i], o.w, o.paved]);
        // fences before the yards, poplars along the wider streets
        const a = p[i - 1], L = Math.hypot(x - a[0], z - a[1]), ux = (x - a[0]) / (L || 1), uz = (z - a[1]) / (L || 1);
        if (L < 3) continue;
        for (const e of [-1, 1]) {
          const n = Math.max(1, Math.round(L / 13)), d = e * (o.w / 2 + 3.2), P2 = (t, q) => [a[0] + ux * t - uz * q, a[1] + uz * t + ux * q];
          if (o.w < 8) for (let m = 0; m < n; m++) {
            const t = ((m + 0.5) * L) / n, [fx, fz] = P2(t, d); let yard = false;
            for (const q of [5, 9, 13, 18, 24, 30]) for (const g of [-7, 0, 7]) { const c = fat(...P2(t + g, d + e * q)); if (c >= 0 && fine[c] === 2) yard = true; }
            if (yard && ![-L / n / 2, 0, L / n / 2].some((g) => { const c = fat(...P2(t + g, d)); return c < 0 || fine[c]; })) addF(fx, fz, [fx, fz, L / n, -Math.atan2(uz, ux), Math.floor(Q1() * FENCE.length), 1.6 + 0.6 * Q1()]);
          } else for (let t = 4; t < L; t += 9) if (Q1() < (LITE ? 0.3 : 0.66)) { const h = 9 + 7 * Q1(); treeAt(...P2(t, d), h, h * (Q1() < 0.6 ? 0.28 : 0.7)); }
        }
      }
    }
    // behind most houses a kitchen garden or a trodden yard, and a shed
    if (YARDS) for (const [x, z, a, b, yaw] of osm.houses) {
      if (out(x, z)) continue; const c = Math.cos(yaw), s = Math.sin(yaw), s0 = Math.floor(4 * Q1());
      for (let t = 0, got = 0; t < 4 && got < 2; t++) {
        // outwards from the wall until something stands in the way; the cells next to the wall are taken by the house itself
        const e = (s0 + t) % 4, side = e < 2, k = e % 2 ? 1 : -1, w = side ? Math.min(14, a + 2 * Q1()) : Math.min(13, b + 3 * Q1()), wall = (side ? b : a) / 2, most = 8 + 7 * Q1(); let d = 0;
        for (let o = 4; o <= most + 2 && d >= 0; o += 2) {
          let clear = true; for (let i = -w / 2; i <= w / 2 + 0.1; i += w / 4) { const u = side ? i : k * (wall + o), v = side ? k * (wall + o) : i, f = fat(x + u * c - v * s, z + u * s + v * c); if (f < 0 || fine[f]) { clear = false; break; } }
          if (!clear) break; d = o - 1;
        }
        const ok = d >= 4, q = wall + 0.8 + d / 2, u = side ? 0 : k * q, v = side ? k * q : 0, hw = (side ? w : d) / 2, hd = (side ? d : w) / 2;
        if (!ok) continue; got++;
        const X = x + u * c - v * s, Z = z + u * s + v * c, tk = `${Math.floor(X / TILE)},${Math.floor(Z / TILE)}`; (yards.get(tk) ?? yards.set(tk, []).get(tk)).push([X, Z, hw * 2, hd * 2, -yaw]);
        for (let i = -hw; i <= hw; i += 2) for (let j = -hd; j <= hd; j += 2) { const f = fat(X + i * c - j * s, Z + i * s + j * c); if (f >= 0 && !fine[f]) fine[f] = 3; }
        if (Q1() < 0.55) { const sw = 2.6 + 1.6 * Q1(), sd = 2.2 + 0.8 * Q1(), i = (hw - sw / 2 - 0.3) * (Q1() < 0.5 ? 1 : -1), j = (hd - sd / 2 - 0.3) * (e % 2 ? 1 : -1); put(H, X, Z, [X + i * c - j * s, Z + i * s + j * c, sw, sd, 1.95 + 0.3 * Q1(), -yaw, 0]); }
      }
    }
    for (const [x, z, a, b, yaw] of osm.houses) for (let n = LITE ? (Q1() < 0.6 ? 1 : 0) : 1 + Math.floor(2.6 * Q1()); n > 0; n--) { const t = 6.283 * Q1(), q = Math.max(a, b) / 2 + 2 + 8 * Q1(), h = 4.5 + 5 * Q1(); treeAt(x + q * Math.cos(t), z + q * Math.sin(t), h, h * (0.75 + 0.3 * Q1())); }
    for (const [kind, f] of osm.green) {   // parks, orchards, graveyards: trees by their kind; meadows stay open
      if (kind > 3) continue;
      const ring = pairs(f), xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]), st = kind === 1 ? 11 : kind === 2 ? 9 : 22;
      for (let z = Math.min(...zs); z < Math.max(...zs); z += st) for (let x = Math.min(...xs); x < Math.max(...xs); x += st) {
        const px = x + (kind === 2 ? 0 : st * 0.8 * Q1()), pz = z + (kind === 2 ? 0 : st * 0.8 * Q1()); let odd = false;
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) if (ring[i][1] > pz !== ring[j][1] > pz && px < ((ring[j][0] - ring[i][0]) * (pz - ring[i][1])) / (ring[j][1] - ring[i][1]) + ring[i][0]) odd = !odd;
        if (odd && Q1() < (LITE ? 0.4 : 0.8) && !(px > rect[0] && px < rect[2] && pz > rect[1] && pz < rect[3])) { const h = kind === 2 ? 4 + Q1() : 8 + 8 * Q1(); treeAt(px, pz, h, h * (kind === 2 ? 0.95 : 0.55)); }
      }
    }
  }
  const group = new THREE.Group(); group.name = 'Outskirts'; root.add(group);
  const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), K = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
  const mesh = (geo, mat, n, name) => { const m = new THREE.InstancedMesh(geo, mat, n); m.name = name; m.matrixAutoUpdate = false; group.add(m); return m; };
  const done = (m) => { m.computeBoundingSphere(); m.boundingSphere.radius += 260; m.instanceMatrix.needsUpdate = true; };   // the relief lifts a tile against the camera
  const hg = houseGeo(), tg = treeGeo();
  const hm = material(shared, 'house', `vP = aP;
#ifdef USE_INSTANCING
vec3 oK = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)); vG = position * oK;
vS = vec3(aP.x == 1.0 || abs(normal.z) > 0.5 ? oK.x : oK.z, oK.y, abs(normal.x) > 0.5 ? (normal.x > 0.0 ? 1.0 : 2.0) : normal.z > 0.0 ? 3.0 : 4.0);
#endif`, RICH ? HOUSE : `
if (vP.x == 1.0) {
  diffuseColor.rgb = vId < 0.42 ? vec3(0.27, 0.27, 0.26) : vId < 0.68 ? vec3(0.25, 0.085, 0.060) : vId < 0.84 ? vec3(0.075, 0.150, 0.110) : vec3(0.10, 0.16, 0.26);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.87, 0.89, 0.93), smoothstep(0.2, 0.7, uSnow));
} else if (vP.x == 0.0) {
  vec2 g = vec2(fract(vP.y * 3.0), vP.z), px = fwidth(vec2(vP.y * 3.0, vP.z));
  float w = smoothstep(0.30 - px.x, 0.30 + px.x, g.x) * smoothstep(0.70 + px.x, 0.70 - px.x, g.x) * smoothstep(0.45 - px.y, 0.45 + px.y, g.y) * smoothstep(0.80 + px.y, 0.80 - px.y, g.y);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.045, 0.055, 0.070), w * 0.85);
  oEmit = vec3(1.0, 0.68, 0.36) * w * uNight * step(0.55, fract(vId * 91.7 + floor(vP.y * 3.0) * 0.37)) * 0.9;
}`), tm = material(shared, 'tree', `vP = position; if (distance(instanceMatrix[3].xz, cameraPosition.xz) < ${NEAR_TREES.toFixed(1)}) transformed = vec3(0.0);`, `
diffuseColor.rgb = mix(vec3(0.060, 0.092, 0.026), vec3(0.120, 0.140, 0.042), vId) * (0.62 + 0.55 * vP.y);
diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.36, 0.25, 0.05), vec3(0.30, 0.13, 0.04), step(0.7, vId)) * (0.6 + 0.5 * vP.y), clamp(uAutumn * 1.3 - 0.3 * vId, 0.0, 1.0));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.29, 0.29), smoothstep(0.2, 0.7, uSnow) * 0.85);`), sm = material(shared, 'strip', 'vP = position;', `
diffuseColor.rgb *= 0.90 + 0.2 * vId;
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.87, 0.89, 0.93), smoothstep(0.2, 0.7, uSnow) * 0.92);`, { depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 });
  let houses = 0, trees = 0;
  for (const l of H.values()) {
    const m = mesh(hg, hm, l.length, 'OutHouses'); houses += l.length;
    l.forEach(([x, z, w, dd, h, a, c], i) => { m.setMatrixAt(i, M4.compose(P.set(x, base(x, z), z), Q.setFromAxisAngle(UP, a), K.set(w, h, dd))); m.setColorAt(i, WALL[c]); physics?.addBox(x, z, w, dd, a, h); }); done(m);
  }
  for (const l of T.values()) for (const [x, z, h, w] of l) city.trees.push([x, z, w < h * 0.35 ? h / 1.2 : h, w < h * 0.35 ? 1 : 0]);
  for (const l of T.values()) { const m = mesh(tg, tm, l.length, 'OutTrees'); trees += l.length; l.forEach(([x, z, h, w], i) => m.setMatrixAt(i, M4.compose(P.set(x, base(x, z), z), Q.setFromAxisAngle(UP, (x * 7) % 6), K.set(w, h, w)))); done(m); }
  // --- meshes of the real streets, fences and big buildings ---
  const geo = (pos, aP, col) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aP', new THREE.Float32BufferAttribute(aP, 3)); if (col) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return g; };
  const solid = (g, mat, name) => { const m = new THREE.Mesh(g, mat); m.name = name; m.matrixAutoUpdate = false; g.computeBoundingSphere(); g.boundingSphere.radius += 260; group.add(m); return m; };
  const rm = material(shared, 'road', 'vP = aP;', `
float hw = abs(vP.z), px = fwidth(vP.x) + 1e-4, wear = 0.965 + 0.07 * fract(sin(floor(vP.y * 0.11) * 12.9 + floor(vP.x * 0.9) * 4.1) * 437.5);
vec3 tar = vec3(0.105, 0.105, 0.108) * wear, dirt = vec3(0.330, 0.285, 0.225) * wear;
${RICH ? `{ vec2 q = vP.xy; float a = oN(q * 0.22), b = oN(q * 1.7), c = oN(vec2(q.x * 9.0, q.y * 9.0)), side = smoothstep(hw - 1.1 - 0.7 * a, hw - 0.05, abs(vP.x));
  tar *= 0.80 + 0.30 * a + 0.12 * b + 0.14 * (c - 0.5) * (1.0 - smoothstep(0.05, 0.4, px));
  tar = mix(tar, vec3(0.074, 0.074, 0.076), 0.6 * step(0.92, oH(floor(q * vec2(0.45, 0.16)))) * step(0.12, fract(q.x * 0.45)) * step(0.05, fract(q.y * 0.16)));   // patches laid by the city in spring
  float jx = q.x + 0.5 * (oN(vec2(q.y * 0.7, 3.0)) - 0.5) + 0.12 * (oN(vec2(q.y * 4.0, 9.0)) - 0.5), cr = min(abs(fract(jx / 3.1 + 0.27) - 0.5) * 3.1, abs(fract((q.y + 0.4 * (oN(vec2(q.x * 1.3, 5.0)) - 0.5)) / 7.3) - 0.5) * 7.3 + 2.0 * step(oH(vec2(floor(q.y / 7.3), 2.0)), 0.6));
  tar *= 1.0 - 0.38 * (1.0 - smoothstep(0.008, 0.022 + px, cr)) * smoothstep(0.35, 0.6, a) * (1.0 - smoothstep(0.03, 0.2, px));   // seams along the lanes, now and then one across
  tar = mix(tar, vec3(0.215, 0.185, 0.145) * (0.8 + 0.4 * b), side * 0.85); dirt *= 0.72 + 0.35 * a + 0.22 * b; dirt = mix(dirt, vec3(0.155, 0.150, 0.075), 0.55 * smoothstep(0.35, 0.12, abs(abs(vP.x) - hw * 0.1)) * a); }` : ''}
float mid = step(4.4, hw) * (1.0 - smoothstep(0.08, 0.08 + px, abs(vP.x))) * (hw > 5.4 ? 1.0 : step(0.5, fract(vP.y / 9.0)));
diffuseColor.rgb = vP.z > 0.0 ? mix(tar, vec3(0.72), mid * 0.8 * (1.0 - smoothstep(0.1, 0.6, px))) : dirt;
float sn = smoothstep(0.2, 0.7, uSnow);
if (sn > 0.0) {   // rolled snow with dark wheel tracks in it, white along the edge
  float lane = hw > 3.2 ? abs(abs(vP.x) - hw * 0.5) : abs(vP.x), n = oN(vP.xy * vec2(1.1, 0.35)) * 0.6 + oN(vP.xy * vec2(4.0, 1.6)) * 0.4;
  float fine = oN(vP.xy * vec2(9.0, 2.2)), trk = exp(-pow((lane - 0.80) / 0.40, 2.0)), cov = clamp(1.05 - trk * (vP.z > 0.0 ? 1.0 : 0.6) + (n - 0.5) * 0.7 + (fine - 0.5) * 0.5, 0.0, 1.0);
  vec3 wt = diffuseColor.rgb * 0.45 + vec3(0.03, 0.03, 0.033), wh = mix(vec3(0.62, 0.62, 0.63), vec3(0.87, 0.89, 0.93), smoothstep(hw * 0.55, hw, abs(vP.x) + n * 0.8));
  diffuseColor.rgb = mix(diffuseColor.rgb, mix(mix(wt, vec3(0.34, 0.33, 0.325), 0.25 + 0.5 * fine), wh, smoothstep(0.22, 0.74, cov)), sn);
}`, { depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -10 });
  let km = 0;
  for (const l of roads.values()) {
    const pos = [], aP = [], nor = [];
    for (const [a, b, s, e, w, paved] of l) {
      const y = Y + 0.12, k = (paved ? 1 : -1) * w / 2, v = [[a[0], a[1], -1, s], [a[2], a[3], 1, s], [b[2], b[3], 1, e], [b[0], b[1], -1, e]];
      for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(v[i][0], y, v[i][1]); aP.push((v[i][2] * w) / 2, v[i][3], k); nor.push(0, 1, 0); }
      km += (e - s) / 1000;
    }
    const g = geo(pos, aP); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); solid(g, rm, 'OutRoads').renderOrder = 4.6;
  }
  const bm = material(shared, 'block', 'vP = aP;', `
if (vP.x == 1.0) diffuseColor.rgb = mix(vec3(0.20, 0.20, 0.205), vec3(0.87, 0.89, 0.93), smoothstep(0.2, 0.7, uSnow));
else if (vP.x == 2.0) {   // sheds and halls: sheet metal, gates
  float pw = fwidth(vP.y);
  diffuseColor.rgb *= 0.90 + 0.14 * step(0.5, fract(vP.y * 1.6)) * (1.0 - smoothstep(0.15, 0.5, pw));
  vec2 g = vec2(mod(vP.y, 24.0) - 12.0, vP.z);
  if (abs(g.x) < 2.0 && g.y < 3.9) diffuseColor.rgb = vec3(0.10, 0.12, 0.14) * (0.85 + 0.3 * step(0.5, fract(vP.z * 2.5)));
} else {
  vec2 q = vec2(vP.y / 3.1, vP.z / 3.05), g = fract(q), px = fwidth(q);
  float w = smoothstep(0.26 - px.x, 0.26 + px.x, g.x) * smoothstep(0.74 + px.x, 0.74 - px.x, g.x) * smoothstep(0.32 - px.y, 0.32 + px.y, g.y) * smoothstep(0.80 + px.y, 0.80 - px.y, g.y);
  vec2 e = abs(g - vec2(0.50, 0.56)) - vec2(0.24, 0.24); float fr = max(e.x * 3.1, e.y * 3.05), thin = 1.0 - smoothstep(0.2, 0.5, max(px.x, px.y));
  diffuseColor.rgb *= 1.0 - thin * (0.22 * (1.0 - smoothstep(0.02, 0.05, g.y)) + 0.35 * step(vP.z, 0.7));   // panel seams, plinth
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62), thin * step(0.0, fr) * step(fr, 0.09));
  if (thin > 0.5 && abs(g.x - 0.5) < 0.012) w = 0.0;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.050, 0.062, 0.080), mix(w, 0.24, smoothstep(0.25, 0.8, max(px.x, px.y))) * 0.88);
  oEmit = vec3(1.0, 0.70, 0.38) * w * uNight * step(0.62, fract(sin(dot(floor(q), vec2(12.9, 78.2))) * 4375.5)) * 0.9;
}`, { vertexColors: true, side: THREE.DoubleSide });
  let big = 0;
  for (const l of blocks.values()) {
    const pos = [], aP = [], c3 = [], put3 = (x, y, z, a, b, c, c0) => { pos.push(x, y, z); aP.push(a, b, c); c3.push(c0.r, c0.g, c0.b); };
    for (const [ring, h, c, kind] of l) {
      const c0 = BLOCK[c], area = THREE.ShapeUtils.area(ring.map((p) => ({ x: p[0], y: p[1] }))), R0 = area > 0 ? ring : [...ring].reverse(); let u = 0; big++;
      for (let i = 0; i < R0.length; i++) {
        const a = R0[i], b = R0[(i + 1) % R0.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), v = [[a, Y - 0.6, u, -0.6], [a, h, u, h], [b, h, u + L, h], [b, Y - 0.6, u + L, -0.6]];
        for (const k of [0, 1, 2, 0, 2, 3]) put3(v[k][0][0], v[k][1], v[k][0][1], kind, v[k][2], v[k][3], c0); u += L;
      }
      const V = R0.map((p) => new THREE.Vector2(p[0], p[1])); for (const t of THREE.ShapeUtils.triangulateShape(V, [])) for (const k of [t[0], t[2], t[1]]) put3(R0[k][0], h, R0[k][1], 1, 0, 0, c0);
    }
    const g = geo(pos, aP, c3); g.computeVertexNormals(); solid(g, bm, 'OutBlocks');
  }
  const yg = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), ym = material(shared, 'yard', `vP = position;
#ifdef USE_INSTANCING
vS = vec3(length(instanceMatrix[0].xyz), 1.0, length(instanceMatrix[2].xyz)); vP = position * vS;
#endif`, `
vec2 q = vP.xz, hf = 0.5 * vS.xz; float k = vId, px = fwidth(q.x) + fwidth(q.y), a = oN(q * 0.5 + k * 90.0), b = oN(q * 2.3 + k * 50.0), c = oN(q * 9.0 + k * 30.0), near1 = 1.0 - smoothstep(0.05, 0.35, px);
vec2 rim = hf - abs(q); float e = min(rim.x, rim.y); if (e < 0.55 * b) discard;
vec3 soil = mix(vec3(0.115, 0.082, 0.054), vec3(0.175, 0.132, 0.090), a) * (0.80 + 0.3 * b + 0.2 * (c - 0.5)), col = soil;
if (k < 0.70) {   // beds: ridges with something else growing every couple of metres, a path between them
  bool turn = fract(k * 9.1) < 0.5; vec2 r = turn ? q.yx : q; float bedW = 2.2 + fract(k * 13.0), bed = floor(r.x / bedW + 40.0), h = oH(vec2(bed, k * 311.0)), path = smoothstep(0.22, 0.16, abs(fract(r.x / bedW + 40.0) - 0.5) * -bedW + 0.5 * bedW);
  float pitch = 0.62, row = r.x / pitch, ridge = 0.5 + 0.5 * cos(6.2832 * row), pl = r.y / (0.34 + 0.3 * h), id = oH(vec2(floor(row + 0.5), floor(pl)) + k * 70.0); vec2 o = vec2((fract(row + 0.5) - 0.5) * pitch, (fract(pl) - 0.5) * (0.34 + 0.3 * h));
  float leaf = smoothstep(0.25, 0.15, length(o) + 0.10 * (c - 0.5)) * step(0.10, id), full = 0.42 * step(0.10, h) ; leaf = mix(full, leaf, near1) * step(0.16, h);
  vec3 g = h < 0.35 ? vec3(0.070, 0.135, 0.035) : h < 0.55 ? vec3(0.130, 0.215, 0.120) : h < 0.75 ? vec3(0.150, 0.200, 0.050) : vec3(0.052, 0.105, 0.040); g *= 0.75 + 0.5 * id;
  if (h > 0.75 && fract(id * 7.0) < 0.35) g = mix(g, vec3(0.45, 0.07, 0.03), smoothstep(0.10, 0.05, length(o - vec2(0.05, 0.04))) * near1);   // tomatoes
  g = mix(g, vec3(0.23, 0.17, 0.07), uAutumn * 0.75);
  col = mix(soil * (0.62 + 0.55 * mix(0.5, ridge, near1)), g, leaf); col = mix(col, vec3(0.215, 0.180, 0.135) * (0.85 + 0.3 * b), path);
} else {          // a trodden yard, a concrete pad, some of it swept
  col = mix(vec3(0.225, 0.190, 0.145), vec3(0.150, 0.150, 0.075), smoothstep(0.55, 0.75, a)) * (0.80 + 0.35 * b); vec2 s = fract(q / 1.6); float slab = step(k, 0.88) * step(max(abs(q.x + hf.x * 0.3) - hf.x * 0.5, abs(q.y) - hf.y * 0.62), 0.0);
  col = mix(col, vec3(0.31, 0.30, 0.28) * (0.8 + 0.3 * b) * (1.0 - 0.45 * near1 * step(min(s.x, s.y), 0.025)), slab);
}
float sn = smoothstep(0.2, 0.7, uSnow); diffuseColor.rgb = mix(col, vec3(0.87, 0.89, 0.93) * (0.93 + 0.08 * a), sn * (0.90 + 0.10 * b));`, { depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 });
  let ny = 0;
  for (const l of yards.values()) { const m = mesh(yg, ym, l.length, 'OutYards'); m.renderOrder = 4.4; ny += l.length; l.forEach(([x, z, w, d, a], i) => m.setMatrixAt(i, M4.compose(P.set(x, base(x, z) + 0.09, z), Q.setFromAxisAngle(UP, a), K.set(w, 1, d)))); done(m); }
  const fg = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), fm = material(shared, 'fence', 'vP = position;', `
diffuseColor.rgb *= (0.86 + 0.2 * step(0.5, fract(vP.x * 34.0)) * (1.0 - smoothstep(0.2, 0.7, fwidth(vP.x * 34.0)))) * (0.82 + 0.2 * vP.y);
if (vId > 0.72 && abs(vP.x - 0.12) < 0.15) diffuseColor.rgb = vec3(0.055, 0.075, 0.095) * (1.0 + step(abs(vP.x - 0.12), 0.004));   // gate`, { side: THREE.DoubleSide });
  let nf = 0;
  for (const l of fences.values()) {
    const m = mesh(fg, fm, l.length, 'OutFences'); nf += l.length;
    l.forEach(([x, z, L, a, c, h], i) => { m.setMatrixAt(i, M4.compose(P.set(x, Y, z), Q.setFromAxisAngle(UP, a), K.set(L, h, 1))); m.setColorAt(i, FENCE[c]); physics?.addBox(x, z, L, 0.25, a, h); }); done(m);
  }
  // from the street the far tiles are behind the houses or smaller than a pixel
  const FAR = { OutFences: [500, 1700], OutRoads: [1000, 5000], OutYards: [500, 2200], OutTrees: [1500, 6500], OutHouses: [1600, 7500], OutBlocks: [2200, 9000] };
  const update = (x, z, low) => { for (const m of group.children) { const far = FAR[m.name], c = m.isInstancedMesh ? m.boundingSphere?.center : m.geometry.boundingSphere?.center; if (far && c) m.visible = Math.hypot(c.x - x, c.z - z) < far[low ? 0 : 1] + 780; } };
  const plane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), order = [...S].sort((a, b) => (a[5] === LANE) - (b[5] === LANE)), m = mesh(plane, sm, S.length, 'OutFields');
  m.renderOrder = 4.5; order.forEach(([x, z, along, len, wid, c], i) => { m.setMatrixAt(i, M4.compose(P.set(x, base(x, z) + (c === LANE ? 0.08 : 0.04), z), Q.setFromAxisAngle(UP, along ? Math.PI / 2 : 0), K.set(len, 1, wid))); m.setColorAt(i, col.copy(c)); }); done(m);
  // the sun knows them too: houses, blocks and fences throw shadows, everything that stands or lies here takes them
  if (SUN && !LITE) for (const m of group.children) { m.castShadow = /^Out(?:Houses|Blocks|Fences)$/.test(m.name); m.receiveShadow = m.name !== 'OutTrees'; }
  return { houses, trees, big, yards: ny, fences: nf, km: Math.round(km), strips: S.length, meshes: group.children.length, update,
    open: (x, z) => THREE.MathUtils.smoothstep(away(x, z), 20, 180),
    life: { roads: net, house: (x, z) => { const k = fat(x, z); return k < 0 || fine[k] >= 2; }, inside: (x, z) => deep(x, z) || out(x, z) || (x > rect[0] - 6 && x < rect[2] + 6 && z > rect[1] && z < rect[3] + 6) } };   // for outerLife.js
}
