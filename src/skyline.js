import * as THREE from 'three';
import { NOISE_GLSL, HEIGHT_SMOG_GLSL } from './shaders.js';
import { LIFT_FN } from './terrain.js';
import { RANGE_AIR, HILL_GLSL, airUniforms } from './mountains.js';
import { footprintObb } from './typicalHouses.js';
import { SIDEWALK_Y, hash2 } from './config.js';
import { box, bar, merge } from './shapes.js';

// What stands behind the square, after the drone photo of September 2026: towers with their real heights and colours, two
// building sites with cranes (and a few invented ones further off), dry foothills. `?skyline=0` turns all of it off.
export const SKYLINE = new URLSearchParams(globalThis.location?.search || '').get('skyline') !== '0';

// --- houses -----------------------------------------------------------------------------------------------------------
// measured on the photo: floors, paint [wall, second]
const REAL = {
  52455300: { type: 'admin', levels: 18, skin: { v: 'pil' }, paint: [0.62, 0.57, 0.57] },                 // the tall business centre in the middle
  620981276: { levels: 15, tints: [[0.83, 0.82, 0.78], [0.42, 0.42, 0.44]] },
  620981278: { levels: 15, tints: [[0.82, 0.80, 0.76], [0.52, 0.50, 0.49]] },
  26454805: { levels: 19, look: 1, tints: [[0.91, 0.87, 0.77], [0.40, 0.34, 0.30]] },                    // cream tower with a dark mansard
  36781804: { levels: 11, tints: [[0.72, 0.79, 0.83], [0.88, 0.90, 0.90]] },                             // pale blue one next to the crane
  37078964: { levels: 11, look: 1, tints: [[0.84, 0.81, 0.73], [0.62, 0.57, 0.50]] },
  170412444: { levels: 11, look: 1, tints: [[0.86, 0.83, 0.76], [0.62, 0.57, 0.50]] },
};
const WALLS = [[0.88, 0.85, 0.77], [0.84, 0.82, 0.78], [0.91, 0.89, 0.85], [0.80, 0.76, 0.68], [0.77, 0.75, 0.73], [0.87, 0.80, 0.68], [0.79, 0.81, 0.82], [0.90, 0.86, 0.79]];
const SECOND = [[0.62, 0.56, 0.48], [0.56, 0.54, 0.53], [0.74, 0.65, 0.53], [0.48, 0.45, 0.44], [0.60, 0.42, 0.33]];
// houses under construction: floors, brick infill 0..1, cranes [along, across the house in metres, height, turn]
const SITE = {
  36781803: { n: 11, brick: 0.12, cranes: [[4, 13, 50, 0.5]], real: true },
  249163989: { n: 16, brick: 0.85, cranes: [[-9, 14, 66, 2.4]], real: true },
  781981529: { n: 15, brick: 0.5, cranes: [[6, 14, 64, 1.2]] },
  342921060: { n: 14, brick: 0.3, cranes: [[0, 14, 60, 3.9]] },
  88543153: { n: 17, brick: 0.6, cranes: [[0, 15, 72, 5.3]] },
  1580373976: { n: 16, brick: 0.4, cranes: [[-6, 15, 68, 0.9]] },
  327914808: { n: 18, brick: 0.7, cranes: [[8, 15, 76, 2.0]] },
};
const sites = new Map();

// before anything reads the footprints; returns the list without the houses that became building sites
export function skylineData(list) {
  if (!SKYLINE || !list) return list;
  return list.filter((b) => {
    const id = Number(b.id), s = SITE[id], z = b.outer?.[0]?.[1];
    if (s) { sites.set(id, { ...s, o: footprintObb(b.outer) }); return false; }
    if (REAL[id]) { Object.assign(b, REAL[id]); b.top = b.levels * 3 + 1.2; return true; }
    if (!(z > 294 && z < 2600) || b.look || b.tints || !(b.levels >= 8 || b.type === 'glass')) return true;
    const h = hash2(id % 9973, 3.0), h2 = hash2(id % 7919, 11.0);
    if (b.type === 'glass' && !b.name) b.type = 'admin';
    b.tints = [WALLS[Math.floor(h * WALLS.length)], SECOND[Math.floor(h2 * h2 * 0.999 * SECOND.length)]];
    b.col = b.tints[0]; b.paint ??= b.tints[0];
    return true;
  });
}

// --- building sites ---------------------------------------------------------------------------------------------------
const YEL = 0xf39a08, CON = 0xb1ada3;
function mast(H) {
  const P = [[box(6.4, 1.6, 6.4, 0, 0.8), 0x8e8b83]], t = 1.0;
  for (const [u, v] of [[-t, -t], [t, -t], [t, t], [-t, t]]) P.push([box(0.38, H, 0.38, u, H / 2, v), YEL]);
  for (let y = 1.6, k = 0; y < H - 2; y += 2.6, k++) {
    const s = k % 2 ? -1 : 1;
    for (const z of [-t, t]) P.push([bar([-t * s, y, z], [t * s, y + 2.6, z], 0.2), YEL]);
    for (const x of [-t, t]) P.push([bar([x, y, -t * s], [x, y + 2.6, t * s], 0.2), YEL]);
  }
  return P;
}
// the turning part: 46 m jib to +x, counterweight, cab, peak with ties, trolley with a load on ropes
function jib() {
  const P = [], K = 0x2c2c2c;
  for (const s of [-0.8, 0.8]) P.push([box(60, 0.26, 0.26, 17, 0.6, s), YEL]);
  P.push([box(46, 0.26, 0.26, 23, 2.3), YEL], [box(4.0, 2.8, 2.0, -11, -0.6), 0x9a978e], [box(1.8, 2.2, 1.8, 1.9, -0.9, 1.8), 0xf0f0ec], [box(1.2, 1.1, 0.1, 2.2, -0.8, 2.72), 0x2a3338], [box(2.6, 1.0, 2.6, 0, -0.2), YEL]);
  for (const s of [-0.5, 0.5]) P.push([bar([s, 0.6, 0], [0, 9, 0], 0.26), YEL]);
  P.push([bar([0, 9, 0], [40, 2.4, 0], 0.13), K], [bar([0, 9, 0], [20, 2.4, 0], 0.13), K], [bar([0, 9, 0], [-12, 0.8, 0], 0.13), K]);
  for (let u = 0; u < 45; u += 2.6) P.push([bar([u, 0.6, -0.8], [u + 1.3, 2.3, 0], 0.13), YEL], [bar([u + 1.3, 2.3, 0], [u + 2.6, 0.6, 0.8], 0.13), YEL]);
  P.push([box(1.6, 0.6, 1.8, 28, 0.2), 0x6b6b6b], [box(0.1, 20, 0.1, 27.7, -10), K], [box(0.1, 20, 0.1, 28.3, -10), K], [box(0.5, 0.9, 0.5, 28, -20.4), 0xd8321f], [box(5.2, 0.35, 1.3, 28, -22), 0xb7b2a6]);
  return merge(P);
}
function frame({ n, brick, o }, seed) {
  const P = [], fh = 3.3, L = o.L, D = o.D, nx = Math.max(2, Math.round(L / 5.6)), nz = Math.max(2, Math.round(D / 5.6)), H = n * fh, at = (i, m, len) => (i / m - 0.5) * (len - 0.7);
  for (let f = 0; f <= n; f++) P.push([box(L + 0.5, 0.32, D + 0.5, 0, f * fh + 0.1), f % 2 ? CON : 0xa9a59b]);
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) {
    const h = H + (hash2(i + seed, j) < 0.55 ? 1.5 : 0.1);
    P.push([box(0.6, h, 0.6, at(i, nx, L), h / 2, at(j, nz, D)), 0x9d998f]);
    if (h > H + 1) for (const k of [-0.2, 0.2]) P.push([box(0.07, 1.1, 0.07, at(i, nx, L) + k, h + 0.5, at(j, nz, D) + k), 0x6e4a35]);   // rods for the next floor
  }
  P.push([box(4.2, H + 3.4, 4.2, L * 0.08, (H + 3.4) / 2, 0), 0xa39f95]);   // the lift shaft runs ahead
  const wallC = (a, b) => [0xb8704a, 0xc07c55, 0xcfcac0, 0xb3673f][Math.floor(hash2(a, b + seed) * 4)], solid = (a, f) => hash2(a * 3.1 + f * 17.3 + seed, 7) < brick * 1.35 - (f / n) * 0.75;
  for (let f = 0; f < n; f++) {
    for (let i = 0; i < nx; i++) for (const s of [-1, 1]) if (solid(i + s * 20, f)) { const w = L / nx - 0.6, x = (at(i, nx, L) + at(i + 1, nx, L)) / 2, c = wallC(i, f); P.push([box(w, 1.0, 0.3, x, f * fh + 0.75, s * (D / 2 - 0.35)), c], [box(w, 0.6, 0.3, x, f * fh + 3.0, s * (D / 2 - 0.35)), c], [box(w * 0.3, 1.5, 0.3, x - w * 0.35, f * fh + 2.0, s * (D / 2 - 0.35)), c], [box(w * 0.3, 1.5, 0.3, x + w * 0.35, f * fh + 2.0, s * (D / 2 - 0.35)), c]); }
    for (let j = 0; j < nz; j++) for (const s of [-1, 1]) if (solid(j + 50 + s * 9, f)) P.push([box(0.3, 2.9, D / nz - 0.6, s * (L / 2 - 0.35), f * fh + 1.75, (at(j, nz, D) + at(j + 1, nz, D)) / 2), wallC(j + 9, f)]);
    if (f > n * 0.35 && hash2(f, seed + 5) < 0.3) P.push([box(L * 0.45, 2.6, 0.08, L * (hash2(f, seed) - 0.5) * 0.4, f * fh + 1.7, (hash2(f, 2) < 0.5 ? -1 : 1) * (D / 2 + 0.35)), hash2(f, 4) < 0.6 ? 0x3f7f58 : 0x3b6fa8]);   // safety net
  }
  for (const s of [-1, 1]) P.push([box(L + 9, 2.2, 0.12, 0, 1.1, s * (D / 2 + 5)), 0x3f77a6], [box(0.12, 2.2, D + 10, s * (L / 2 + 4.5), 1.1), 0x3f77a6]);   // fence
  return P;
}

// one mesh of frames, one of masts, one instanced turning part, one cloud of lamps
export function buildSites(builder, mat) {
  if (!SKYLINE || !sites.size) return;
  const g = new THREE.Group(), all = [], tops = [], lamps = [], up = new THREE.Vector3(0, 1, 0);
  g.name = 'BuildingSites';
  const place = (list, x, z, yaw) => { for (const [q, c] of list) all.push([(q.index ? q.toNonIndexed() : q).rotateY(yaw).translate(x, SIDEWALK_Y, z), c]); };
  let k = 0;
  for (const s of sites.values()) {
    const { o } = s, c = Math.cos(o.ang), t = Math.sin(o.ang), H = s.n * 3.3, W = (u, v) => [o.cx + u * c - v * t, o.cz + u * t + v * c];
    place(frame(s, ++k * 7), o.cx, o.cz, -o.ang);
    builder.physics.addBox(o.cx, o.cz, o.L, o.D, -o.ang, H);
    for (const [u, v] of [[-o.L / 2, -o.D / 2], [o.L / 2, o.D / 2]]) { const [x, z] = W(u, v); lamps.push([x, H + 2.4, z, 0.6, hash2(k, u), 0]); }
    for (let f = 1; f < s.n; f += 1) for (let i = 0; i < 2; i++) if (hash2(f + i * 31, k) < 0.34) { const [x, z] = W((hash2(f, k + i) - 0.5) * o.L * 0.9, (hash2(i, f) < 0.5 ? -1 : 1) * (o.D / 2 - 0.6)); lamps.push([x, f * 3.3 + 2.7, z, 0.5, 0, 2]); }   // work lights
    for (const [u, v, h, a] of s.cranes) {
      const V = v + Math.max(0, o.D / 2 - 7), A = W(u, V), B = W(u, -V), [x, z] = Math.hypot(...A) < Math.hypot(...B) ? A : B;   // the side that faces the square
      place(mast(h), x, z, -o.ang); builder.physics.addBox(x, z, 6.4, 6.4, -o.ang, h);
      tops.push({ x, y: h + SIDEWALK_Y, z, a, w: 0.5 + hash2(k, 9) * 0.5, p: hash2(k, 17) * 6.28 });
    }
  }
  const body = new THREE.Mesh(merge(all), mat); body.castShadow = body.receiveShadow = true; body.name = 'SiteFrames'; g.add(body);
  const jibs = new THREE.InstancedMesh(jib(), mat, tops.length); jibs.castShadow = true; jibs.name = 'CraneJibs'; g.add(jibs);
  const m4 = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1), q = new THREE.Quaternion(), p = new THREE.Vector3();
  // red lamps ride on the jib: tip, end of the counterweight, peak
  const n0 = lamps.length; for (const c of tops) for (const [u, y] of [[46.4, 2.9], [-13.2, 1.3], [0, 9.5]]) lamps.push([c.x, c.y + y, c.z, u === 0 ? 1.15 : 0.95, c.p / 6.28, u === 0 ? 1 : 0]);
  const pos = new Float32Array(lamps.length * 3), par = new Float32Array(lamps.length * 3); lamps.forEach((l, i) => { pos.set(l.slice(0, 3), i * 3); par.set(l.slice(3), i * 3); });
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); pg.setAttribute('aL', new THREE.BufferAttribute(par, 3));
  const pts = new THREE.Points(pg, lampMaterial(builder.shared)); pts.frustumCulled = false; pts.renderOrder = 12; pts.name = 'CraneLamps'; g.add(pts);
  const turn = () => {
    const T = builder.shared.uTime.value;
    tops.forEach((c, i) => {   // a slow swing there, a pause, back
      const s = Math.sin(T * 0.045 * c.w + c.p), a = c.a + 1.5 * Math.sign(s) * Math.min(1, Math.abs(s) * 1.35);
      jibs.setMatrixAt(i, m4.compose(p.set(c.x, c.y, c.z), q.setFromAxisAngle(up, a), one));
      for (let j = 0; j < 2; j++) { const u = j ? -13.2 : 46.4; pos[(n0 + i * 3 + j) * 3] = c.x + Math.cos(a) * u; pos[(n0 + i * 3 + j) * 3 + 2] = c.z - Math.sin(a) * u; }
    });
    jibs.instanceMatrix.needsUpdate = true; pg.attributes.position.needsUpdate = true;
  };
  turn(); jibs.computeBoundingSphere(); jibs.boundingSphere.radius += 60; body.matrixAutoUpdate = false;
  let last = -1; pts.onBeforeRender = () => { const T = builder.shared.uTime.value; if (Math.abs(T - last) > 0.03) { last = T; turn(); } };
  builder.root.add(g);
  builder.stats.cranes = tops.length;
}

// kind 0 steady red, 1 blinking red, 2 white work light. Never smaller than a couple of pixels, so they are seen across the city
function lampMaterial(shared) {
  return new THREE.ShaderMaterial({
    uniforms: { uNight: shared.uNight, uTime: shared.uTime, uSmog: shared.uSmog }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    vertexShader: /* glsl */ `${LIFT_FN}
attribute vec3 aL; uniform float uNight, uTime, uSmog; varying vec3 vC;
void main() {
  vec4 mv = terrainLift(modelViewMatrix * vec4(position, 1.0)); gl_Position = projectionMatrix * mv; float d = -mv.z;
  float on = aL.z == 1.0 ? smoothstep(0.35, 0.5, abs(fract(uTime * 0.42 + aL.y) - 0.5) * 1.6) : 1.0;
  vC = (aL.z == 2.0 ? vec3(1.0, 0.86, 0.62) * 0.75 : vec3(1.0, 0.07, 0.04) * 1.7) * on * (aL.z == 2.0 ? uNight : 0.03 + 0.97 * uNight) * exp(-d * (0.00016 + 0.0012 * uSmog));
  gl_PointSize = clamp(aL.x * 9.0 * projectionMatrix[1][1] * 420.0 / max(d, 1.0), 5.0 + 3.0 * aL.x, 64.0);
}`,
    fragmentShader: 'varying vec3 vC; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vC * (smoothstep(0.34, 0.12, r) * 1.6 + pow(max(0.0, 1.0 - r), 2.5) * 0.7), 1.0); }',
  });
}

// --- foothills --------------------------------------------------------------------------------------------------------
// Ridges read off the photo: [distance, haze, width, [[x, y] pixels of a 2000 x 1500 frame]]
const EYE = [-30.919, 51.013, -83.838], LOOK = [-15.86, 20.55, 10.21], FL = 750 / Math.tan((56.18 / 2) * Math.PI / 180);
const RIDGES = [
  [8250, 0.50, 1000, [[-3200, 296], [-2400, 291], [-1800, 294], [-1200, 289], [-700, 292], [-200, 288], [200, 291], [600, 288], [1000, 291], [1400, 288], [1800, 291], [2200, 287], [2700, 292], [3300, 288], [3900, 292], [4600, 296]]],
  [8700, 0.40, 1300, [[620, 297], [680, 288], [730, 276], [800, 269], [860, 270], [900, 277], [940, 271], [1000, 268], [1060, 270], [1120, 275], [1200, 270], [1280, 268], [1340, 271], [1420, 280], [1470, 290], [1520, 297]]],
  [9700, 0.38, 1700, [[290, 296], [350, 262], [400, 246], [440, 240], [500, 238], [540, 243], [600, 254], [650, 265], [700, 277], [745, 296]]],
  [10600, 0.52, 2000, [[1470, 297], [1520, 284], [1560, 270], [1620, 252], [1680, 238], [1750, 234], [1800, 238], [1860, 248], [1930, 256], [2000, 262], [2100, 270], [2260, 262], [2420, 268], [2600, 255], [2800, 272], [3100, 262], [3600, 280], [4200, 297]]],
  [11400, 0.55, 2000, [[-2400, 297], [-1700, 276], [-1200, 262], [-900, 270], [-600, 248], [-300, 238], [0, 231], [120, 228], [200, 230], [290, 228], [340, 236], [380, 246], [450, 262], [600, 297]]],
  [13200, 0.74, 2200, [[840, 297], [900, 285], [960, 262], [1010, 235], [1040, 226], [1090, 229], [1180, 222], [1280, 217], [1340, 223], [1400, 240], [1450, 262], [1530, 297]]],
];
const LIFT = new URLSearchParams(globalThis.location?.search || '').get('lite') === '1' ? 25 : 165;   // the city climbs towards the mountains, and they stand on its upper edge
export function buildFoothills(shared) {
  const E = new THREE.Vector3(...EYE), f = new THREE.Vector3(...LOOK).sub(E).normalize(), r = new THREE.Vector3().crossVectors(f, new THREE.Vector3(0, 1, 0)).normalize(), u = new THREE.Vector3().crossVectors(r, f);
  const pos = [], par = [], idx = [], N = (x, s) => { const i = Math.floor(x), t = x - i, w = t * t * (3 - 2 * t); return hash2(i, s) * (1 - w) + hash2(i + 1, s) * w; };
  RIDGES.forEach(([R, haze, W, line], k) => {
    // pixels -> bearing (from +z to the east) and height over the eye at the distance R
    const key = line.map(([x, y]) => { const d = f.clone().multiplyScalar(FL).addScaledVector(r, x - 1000).addScaledVector(u, 750 - y); return [Math.atan2(d.x, d.z), Math.max(0, E.y * (y < 296 ? 1 : 0) + (R * d.y) / Math.hypot(d.x, d.z))]; }).sort((a, b) => a[0] - b[0]);
    const a0 = key[0][0], a1 = key.at(-1)[0], nu = Math.min(520, Math.ceil(((a1 - a0) * R) / 38)), nv = 12, at = pos.length / 3;
    let s = 0;
    for (let i = 0; i <= nu; i++) {
      const a = a0 + ((a1 - a0) * i) / nu, m = a * R; while (s < key.length - 2 && a > key[s + 1][0]) s++;
      const p0 = key[Math.max(0, s - 1)][1], p1 = key[s][1], p2 = key[s + 1][1], p3 = key[Math.min(key.length - 1, s + 2)][1], t = (a - key[s][0]) / (key[s + 1][0] - key[s][0]);
      const H = Math.max(0, 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3)) * (0.95 + 0.07 * N(m / 170, k) + 0.04 * N(m / 60, k + 9)) + LIFT * Math.min(1, 6 * Math.min(i, nu - i) / nu);
      for (let j = 0; j <= nv; j++) {
        const v = j / nv, q = m + 190 * v * (N(m / 900, k + 3) - 0.5), rib = 1 - Math.abs(2 * (N(q / 210, k + 5) - 0.5)) , rib2 = 1 - Math.abs(2 * (N(q / 78, k + 7) - 0.5)), cut = Math.sin(Math.PI * Math.min(1, v * 1.08)) * (0.75 * rib * rib + 0.32 * rib2 * rib2);
        const rr = R - W * (1 - v) + 60 * (rib - 0.5) * (1 - v);
        pos.push(Math.sin(a) * rr, H * Math.pow(v, 1.18) * (1 - 0.42 * cut) - 6 * (1 - v), Math.cos(a) * rr); par.push(haze, cut);
        if (i < nu && j < nv) { const A = at + i * (nv + 1) + j, B = A + nv + 1; idx.push(A, B, A + 1, B, B + 1, A + 1); }
      }
    }
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aH', new THREE.Float32BufferAttribute(par, 2)); g.setIndex(idx); g.computeVertexNormals();
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...airUniforms, uNight: shared.uNight, uSmog: shared.uSmog, uSnow: shared.uSnow, uAutumn: shared.uAutumn, uSunDir: shared.uSunDir }, fog: false, side: THREE.DoubleSide,
    vertexShader: /* glsl */ `${LIFT_FN}
attribute vec2 aH; varying vec3 vWorld, vN; varying vec2 vH;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0); vWorld = wp.xyz; vH = aH; vN = normal;
  float k = 1.0 - smoothstep(1500.0, 3900.0, cameraPosition.z);   // on the way to the gorge the measured relief takes over
  wp.y = wp.y * k - terrainH(cameraPosition.xz) - 260.0 * (1.0 - k);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`,
    fragmentShader: /* glsl */ `${NOISE_GLSL}
${HEIGHT_SMOG_GLSL}
${RANGE_AIR}
${HILL_GLSL}
uniform float uNight, uSmog, uSnow, uAutumn; uniform vec3 uSunDir; varying vec3 vWorld, vN; varying vec2 vH;
void main() {
  vec3 n = normalize(vN); if (n.y < 0.0) n = -n;
  float a = vnoise(vWorld.xz * 0.0045), b = vnoise(vWorld.xz * vec2(0.021, 0.013)), c = vnoise(vWorld.xz * vec2(0.06, 0.045));
  vec3 col = mix(vec3(0.255, 0.232, 0.170), vec3(0.350, 0.312, 0.240), a) * (0.86 + 0.28 * c) * mix(1.30, 0.62, smoothstep(0.05, 0.80, vH.y));          // burnt grass and bare clay
  col = mix(col, vec3(0.140, 0.135, 0.075), smoothstep(0.45, 0.85, vH.y + (b - 0.5) * 0.5) * 0.62);     // scrub in the gullies
  float w = smoothstep(0.1, 0.7, uSnow); col = mix(col, vec3(0.70, 0.74, 0.80), w * mix(0.72, 1.0, smoothstep(0.10, 0.50, n.y + (b - 0.5) * 0.35)));
  col *= hillLight(n, uSunDir, uNight) * mix(0.80, 0.42, uNight);
  vec3 ray = normalize(vWorld - cameraPosition), air = uAir;
  if (uAirSun.w > 0.5) air += hazeGlow(ray, uAirSun.xyz);
  float k = 1.0 - pow(1.0 - vH.x, clamp(uAirK / 2.5, 0.35, 3.0));
  k = mix(k, 1.0, 0.10 * exp(-max(vWorld.y - 150.0, 0.0) / 60.0));
  k = mix(k, 1.0, 0.45 * w);   // winter air is thicker
  col = mix(col, air, k);
  gl_FragColor = vec4(applyHeightSmog(col, vWorld, uSmog, uNight, uSunDir), 1.0);
}`,
  });
  const m = new THREE.Mesh(g, mat); m.name = 'Foothills'; m.renderOrder = 5; m.frustumCulled = false;
  return m;
}
