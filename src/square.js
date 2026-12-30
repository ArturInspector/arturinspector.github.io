// The two Chuy crossings at Ala-Too square, after the 2021 street panorama and the present satellite picture:
// an old asphalt pocket between Chuy and the square, three rows of pink granite kerb stones around it, the grey and pink
// "clover" pavers on the corners and between the rows, pale granite slabs on the square itself (relaid in 2024),
// black lamps with five hanging lanterns, storm grates, tarred cracks, flower drums. One zebra per crossing, at the tower.
import * as THREE from 'three';
import { SIDEWALK_Y, makeRng } from './config.js';
import { box, cyl, tint, merge } from './shapes.js';

const ON = new URLSearchParams(globalThis.location?.search || '').get('square') !== '0';
const Z0 = 58.416, K = 0.02674;                       // the south kerb of Chuy: z = Z0 + K x
const X0 = -48.4, X1 = 57.2, DEPTH = 5.0;             // the pocket
const ROW = 1.0;                                     // between the rows of granite
const zAt = (x, d) => Z0 + K * x + d;

// the parade ground (alatoo.js): asphalt from Chuy north to the monument, no kerb in between
const PARADE = ON && new URLSearchParams(globalThis.location?.search || '').get('alatoo') !== '0';
export const PARADE_Z = 9.3, PARADE_K = 0.047;
const inParade = (x, z) => PARADE && x > -59 && x < 76.5 && z < 39.6 && z > PARADE_Z + PARADE_K * x;
export const paradeRing = () => [[-56.2, 6.66], [-56.9, 11.1], [-57.55, 27.8], [-57.4, 29.3], [-56.8, 31.4], [-55.5, 33.2], [-53.7, 34.5], [-51.7, 35.3], [-50.3, 35.4], [65.5, 38.6], [67.7, 38.3], [69.1, 37.8], [70.8, 36.7], [71.7, 35.6], [72.9, 33.1], [74.5, 13.6], [74.55, 12.8]];
export const inApron = (x, z) => { const d = z - Z0 - K * x; return ON && ((x > X0 && x < X1 && d > -0.4 && d < DEPTH) || inParade(x, z)); };
const inSquare = (x, z) => x > -116 && x < 116 && z > -185 && z < 200;

const f = (v) => v.toFixed(4);
export const SQUARE_GLSL = `
float sqD(vec2 p) { return p.y - ${f(Z0)} - ${f(K)} * p.x; }
bool inApron(vec2 p) { float d = sqD(p); return ${ON} && ((p.x > ${f(X0)} && p.x < ${f(X1)} && d > -0.4 && d < ${f(DEPTH)}) || (${PARADE} && p.x > -59.0 && p.x < 76.5 && p.y < 39.6 && p.y > ${f(PARADE_Z)} + ${f(PARADE_K)} * p.x)); }
// lawns round the museum, a walk of slabs left along its podium; two more in the court of «Агропром»
bool squareLawn(vec2 p) {
  if (!${PARADE}) return false;
  if (p.x > -60.0 && p.x < 49.0 && p.y > 204.0 && p.y < 214.0) { float cx = abs(p.x + 6.0); return cx > 22.0 && cx < 22.0 + (p.y - 204.0) * 1.6; }
  if (p.x < -43.0 || p.x > 71.0 || p.y < -181.0 || p.y > -112.0) return false;
  vec2 q = p - vec2(18.7, -147.0); q = vec2(q.x * 0.9976 + q.y * 0.0694, q.y * 0.9976 - q.x * 0.0694);
  float d = max(abs(q.x) - 26.8, abs(q.y) - 27.3);
  return d > 11.0 && abs(p.x - 14.0) > 40.0;
}
// slabs from the monument to the museum: no blade grows between them, whatever the map says
bool slabbed(vec2 p) { return ${PARADE} && p.x > -48.0 && p.x < 75.0 && p.y > -183.0 && p.y < 9.0 && !squareLawn(p); }
bool pinkKerb(vec2 p) { return ${ON} && p.x > -76.0 && p.x < 77.0 && p.y > 20.0 && p.y < 72.0; }
`;
// needs h21, vnoise, fbm3
export const PAVE_GLSL = `
vec3 pinkGranite(vec2 p, float id) {
  float g = vnoise(p * 60.0) * 0.6 + vnoise(p * 140.0) * 0.4;
  return vec3(0.30, 0.205, 0.175) * (0.82 + 0.3 * h21(vec2(id, 7.0))) * (0.82 + 0.36 * g);
}
// big grey tiles with bitten corners, a small pink or dark star locked between every four of them
vec3 cloverPave(vec2 p, out vec2 nrm) {
  vec2 q = p / 0.26, nd = floor(q + 0.5), du = q - nd;
  float aa = clamp(fwidth(q.x) + fwidth(q.y), 0.001, 1.0);
  float s = sin(3.14159 * q.x) * sin(3.14159 * q.y) + 0.20 - 0.10 * cos(6.2832 * q.x) * cos(6.2832 * q.y);
  float even = 1.0 - mod(nd.x + nd.y, 2.0);
  float t = even > 0.5 ? du.x + du.y : du.x - du.y;                          // which of the two grey tiles at this node
  vec2 gid = nd + (even > 0.5 ? (t > 0.0 ? vec2(0.0) : vec2(-1.0)) : (t > 0.0 ? vec2(0.0, -1.0) : vec2(-1.0, 0.0)));
  vec2 pid = floor(q);
  vec3 grey = vec3(0.315, 0.30, 0.275) * (0.84 + 0.26 * h21(gid + 3.7));
  float rp = h21(pid + 9.1), patchy = smoothstep(0.35, 0.65, vnoise(p * 0.45));
  vec3 pink = mix(vec3(0.335, 0.205, 0.18) * (0.85 + 0.3 * rp), vec3(0.13, 0.09, 0.08), step(0.80, h21(pid + 19.0)));
  pink = mix(grey * 0.94, pink, 0.6 + 0.4 * patchy);
  vec3 c = mix(pink, grey, smoothstep(-aa, aa, s));
  float w = 0.05 + aa, near = 1.0 - smoothstep(0.25, 0.9, aa);
  float joint = max(1.0 - smoothstep(0.03, w + 0.06, abs(s)), (1.0 - smoothstep(0.015, w, abs(t) * 0.707)) * step(0.0, s) * step(max(abs(du.x), abs(du.y)), 0.3)) * near;
  c = mix(c, vec3(0.10, 0.085, 0.07), joint * 0.75);
  c = mix(c, vec3(0.285, 0.255, 0.23), smoothstep(0.35, 1.0, aa));
  nrm = vec2(0.0);
  if (p.y > 60.0 && p.y < 175.0 && abs(p.x) < 80.0) c = c * vec3(1.62, 1.30, 1.12) + vec3(0.02, 0.006, 0.0);   // the salmon strip along the arcades
  return c * (0.86 + 0.2 * vnoise(p * 7.0)) * (0.92 + 0.14 * vnoise(p * 90.0) * near) * (0.88 + 0.2 * fbm3(p * 0.3));
}
// long sawn slabs laid with a shift: three granites, crystals, a bevel at the edge, no two slabs quite level or equally worn
float slabRough = 0.66;
vec3 slabPave(vec2 p, out vec2 nrm) {
  vec2 S = vec2(1.2, 0.6), q = p / S; float row = floor(q.y); q.x += 0.5 * mod(row, 2.0);
  vec2 id = vec2(floor(q.x), row), f = fract(q), e = min(f, 1.0 - f) * S;
  float aa = clamp(fwidth(p.x) + fwidth(p.y), 0.0005, 1.0), r = h21(id + 5.0), k = h21(id + 31.0), near = 1.0 - smoothstep(0.012, 0.09, aa);
  vec3 c = mix(vec3(0.440, 0.425, 0.395), vec3(0.500, 0.478, 0.436), r);
  c = mix(c, vec3(0.455, 0.392, 0.345), step(0.92, k)); c = mix(c, vec3(0.335, 0.330, 0.322), step(k, 0.05)); c *= mix(1.0, 0.84, step(mod(row + 3.0, 12.0), 0.5));
  float v = 0.5, g = 0.5;   // crystals: three sizes, each turned its own way, or the grid of the noise shows
  if (near > 0.0) {
    v = 0.46 * vnoise(mat2(0.921, 0.390, -0.390, 0.921) * p * 27.0 + r * 9.0) + 0.32 * vnoise(mat2(0.515, 0.857, -0.857, 0.515) * p * 58.0 + k * 7.0) + 0.22 * vnoise(mat2(0.990, -0.139, 0.139, 0.990) * p * 121.0);
    float fine = 1.0 - smoothstep(0.002, 0.012, aa); if (fine > 0.0) g = vnoise(mat2(0.707, 0.707, -0.707, 0.707) * p * 190.0);
    c *= mix(1.0, 0.86 + 0.28 * v + fine * (0.20 * smoothstep(0.72, 0.88, g) - 0.24 * smoothstep(0.30, 0.14, g)), near);
  }
  float m = min(e.x, e.y), wide = 0.0035 + 0.55 * aa, joint = (1.0 - smoothstep(0.0015, 0.0015 + wide, m)) * min(1.0, 0.0065 / wide) * (1.0 - smoothstep(0.25, 0.7, aa));
  float wear = fbm3(p * 0.19 + 4.0), stain = smoothstep(0.56, 0.76, fbm3(p * 0.6 + 9.0));
  vec2 way = e.x < e.y ? vec2(f.x < 0.5 ? -1.0 : 1.0, 0.0) : vec2(0.0, f.y < 0.5 ? 1.0 : -1.0);
  nrm = (way * 0.30 * (1.0 - smoothstep(0.003, 0.014 + aa, m)) + (vec2(r, fract(k * 7.7)) - 0.5) * 0.020 + (vec2(v, g) - 0.5) * 0.018) * near;
  slabRough = clamp(0.40 + 0.20 * fract(r * 13.7) + 0.26 * (wear - 0.3) + 0.18 * stain + 0.5 * joint, 0.30, 0.95);
  return mix(c, vec3(0.115, 0.105, 0.095), joint * 0.9) * (0.60 + 0.36 * wear) * (1.0 - 0.14 * stain);
}
// 0 nothing, 1 clover, 2 slabs, 3 and 3.2 slabs whatever the map says
float squareKind(vec2 p) {
  // the court of «Агропром» across the street: slabs, a pink terrace at the arches, two lawns in front of the slabs
  if (${ON} && p.x > -60.0 && p.x < 49.0 && p.y > 198.5 && p.y < 268.0) {
    float cx = p.x + 6.0;
    return abs(cx) < 30.0 && p.y > 236.0 + 3.4 * (1.0 - cx * cx / 520.0) ? 1.0 : p.y > 203.5 ? 3.0 : 0.0;
  }
  if (${ON} && ((p.x > -352.0 && p.x < -214.0 && p.y > -72.0 && p.y < 26.0) || (p.x > 655.0 && p.x < 768.0 && p.y > -262.0 && p.y < -118.0))) return 2.7;   // White House and the opera: slabs wherever the map has paving
  if (${ON} && ((p.x > 832.0 && p.x < 962.0 && p.y > 28.0 && p.y < 92.0) || (p.x > 700.0 && p.x < 800.0 && p.y > 84.0 && p.y < 136.0) || (p.x > 284.0 && p.x < 376.0 && p.y > 26.0 && p.y < 66.0))) return 2.65;   // TSUM, the clock tower, the cinema: the same in a darker grey
  if (!${ON} || p.x < -78.0 || p.x > 79.0 || p.y < -185.0 || p.y > 190.0) return 0.0;
  if (squareLawn(p)) return 0.0;
  if (p.x > -48.0 && p.x < 75.0 && p.y > -183.0 && p.y < 9.0) return 3.2;   // no old brick or bare soil between the monument and the museum
  float d = sqD(p);
  if (d > 12.0 && d < 113.0 && (p.x > 58.0 || p.x < -58.0)) return 1.0;
  return 2.0;
}
`;

// before anything reads the map data
export function squareData(data) {
  if (!ON) return;
  const inner = (x) => Math.abs(x - 62) < 8 || Math.abs(x + 48.5) < 4;   // zebras that are not there any more
  data.marks = data.marks.filter((m) => !(m.k.startsWith('zebra') && m.q[1] > 34 && m.q[1] < 62 && inner(m.q[0]) && inner(m.q[2])));
  data.crossings = data.crossings.filter((c) => !(c[3] > 15 && c[1] > 40 && c[1] < 56 && inner(c[0])));
  data.signs = data.signs.filter((s) => !(s[3] === 'crossing' && s[1] > 55 && s[1] < 62 && inner(s[0])));
  data.lamps = data.lamps.filter(([x, z, , k]) => !(k !== 2 && x > X0 && x < X1 && z > 56 && z < 62) && !(k === 2 && z > 60 && z < 90 && x > -65 && x < 72));
  // paved over: the grass ditches along both kerbs and four dry little basins under the arcades
  const ditch = (o) => o.every(([x, z]) => x > -80 && x < 80 && z > 32.5 && z < 64);
  const basin = (o) => o.every(([x, z]) => Math.abs(x) > 62 && x > -72 && x < 76 && z > 86 && z < 124);
  const pave = (rings, meshes, over) => {
    data[rings] = data[rings].filter((r) => !over(r.outer) || !data.block_rings.push({ outer: r.outer, holes: [] }));
    data[meshes] = data[meshes].filter((m) => {
      const pts = Array.isArray(m.v[0]) ? m.v : Array.from({ length: m.v.length / 2 }, (_, i) => [m.v[i * 2], m.v[i * 2 + 1]]);
      return !over(pts) || !data.block_mesh.push(m);
    });
  };
  pave('aryk_rings', 'aryk_mesh', ditch);
  pave('water_rings', 'water_mesh', basin);
  for (const x of [-34, -9, 16, 41]) data.drains.push([x, zAt(x, DEPTH - 0.75), Math.PI / 2]);
}

export const isSquareLamp = inSquare;

// five lanterns on bent arms: [iron parts, glass parts]
export function lanternLamp() {
  const iron = [cyl(0.24, 0.17, 0.75), cyl(0.12, 0.09, 1.1, 0, 0.7), cyl(0.075, 0.055, 4.9, 0, 1.75), cyl(0.05, 0.01, 0.4, 0, 6.6)], glass = [];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2, R = 0.42;
    const arm = new THREE.TorusGeometry(R, 0.026, 4, 9, Math.PI).translate(R, 6.15, 0).rotateY(a);
    const x = Math.cos(a) * R * 2, z = -Math.sin(a) * R * 2;
    iron.push(arm, cyl(0.24, 0.05, 0.2, x, 5.95, z, 9), cyl(0.25, 0.25, 0.03, x, 5.93, z, 9));
    glass.push(new THREE.SphereGeometry(0.17, 9, 4, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).translate(x, 5.93, z));
  }
  return [iron, glass];
}

let steelMat = null;
export const steel = () => (steelMat ??= new THREE.MeshStandardMaterial({ color: 0xc9ccce, metalness: 0.9, roughness: 0.24 }));

export function buildSquare(builder) {
  if (!ON) return;
  const g = new THREE.Group(), rng = makeRng(2024), { physics } = builder;
  g.name = 'SquareCorners';
  builder.root.add(g);
  physics.apron = inApron;

  // the pocket itself: the road surface at road level
  const V = [], idx = [], N = 12;
  for (let i = 0; i <= N; i++) { const x = X0 + (X1 - X0) * (i / N); V.push([x, zAt(x, -0.45)], [x, zAt(x, DEPTH)]); if (i) { const k = i * 2; idx.push([k - 2, k - 1, k], [k, k - 1, k + 1]); } }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(V.flatMap(([x, z]) => [x, 0.002, z]), 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(V.flatMap(() => [0, 1, 0]), 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(V.flatMap(([x, z]) => [x, z]), 2));
  geo.setIndex(idx.flat());
  const pocket = new THREE.Mesh(geo, builder.mats.road); pocket.receiveShadow = true; pocket.name = 'SquarePocket';
  g.add(pocket);

  // three rows of granite around it
  const stones = [], stone = (x, z, yaw, top) => stones.push([x, z, yaw, top]);
  const ang = -Math.atan(K), L = 1.36;
  for (let r = 0; r < 3; r++) {
    const o = r * ROW, top = SIDEWALK_Y + (r ? 0.03 : 0.025), xa = X0 - o, xb = X1 + o, n = Math.round((xb - xa) / L);
    for (let i = 0; i < n; i++) { const x = xa + (i + 0.5) * (xb - xa) / n; stone(x, zAt(x, DEPTH + o + 0.17), ang, top); }
    const m = Math.floor((DEPTH + o) / L);
    for (const x of [xa - 0.17, xb + 0.17]) for (let i = 0; i < m; i++) stone(x, zAt(x, DEPTH + o - (i + 0.5) * L), Math.PI / 2, top);
  }
  const sg = new THREE.BoxGeometry(L - 0.03, 0.32, 0.34).translate(0, -0.16, 0);
  const im = new THREE.InstancedMesh(sg, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72 }), stones.length);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), c = new THREE.Color();
  stones.forEach(([x, z, yaw, top], i) => {
    im.setMatrixAt(i, M.compose(new THREE.Vector3(x, top + rng.range(-0.008, 0.008), z), Q.setFromAxisAngle(up, yaw + rng.range(-0.006, 0.006)), one));
    im.setColorAt(i, c.setHex(0xa38276).multiplyScalar(rng.range(0.82, 1.1)));
  });
  im.receiveShadow = true; im.name = 'SquareGranite'; im.computeBoundingSphere();
  g.add(im);

  // flower drums on the corners: red salvia, floss flowers, yellow marigold round a shrub
  const drums = [], plants = [];
  for (const [x, z] of [[60.2, 74.4], [69.4, 75.1], [72.4, 75.3], [-50.4, 71.6], [-59.6, 71.2], [-62.6, 71.1]]) {   // the footway runs between them
    drums.push(cyl(0.95, 0.95, 0.85, x, 0, z, 36), new THREE.TorusGeometry(0.95, 0.035, 6, 36).rotateX(Math.PI / 2).translate(x, 0.85, z));
    plants.push([cyl(0.9, 0.9, 0.05, x, 0.78, z, 24), 0x33241a]);
    for (let i = 0; i < 46; i++) {
      const a = rng.range(0, 6.283), R = Math.sqrt(rng.next()) * 0.84, h = rng.range(0.16, 0.34) + (0.84 - R) * 0.25, X = x + Math.cos(a) * R, Z = z + Math.sin(a) * R;
      plants.push([new THREE.IcosahedronGeometry(0.13, 0).scale(1, 0.8, 1).translate(X, 0.86 + h * 0.4, Z), i % 3 ? 0x3d6327 : 0x587d33]);
      const hue = R > 0.6 ? 0x7d6aa8 : i % 4 ? 0xa01712 : 0xc98d1c;
      plants.push([hue === 0xa01712 ? new THREE.ConeGeometry(0.05, 0.24, 5).translate(X, 0.92 + h, Z) : new THREE.IcosahedronGeometry(0.065, 0).translate(X, 0.88 + h * 0.8, Z), hue]);
    }
    physics.addCircle(x, z, 1.0, 1.1);
  }
  const add = (geom, mat, name) => { const m = new THREE.Mesh(geom, mat); m.position.y = SIDEWALK_Y; m.castShadow = m.receiveShadow = true; m.name = name; g.add(m); };
  add(merge(drums.map((d) => [d, 0xffffff])), steel(), 'FlowerDrums');
  add(merge(plants.map(([p, h]) => { const q = p.index ? p.toNonIndexed() : p; q.deleteAttribute('uv'); return [q, h]; })), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), 'DrumFlowers');
}
