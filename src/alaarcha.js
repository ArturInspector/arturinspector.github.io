import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshBuf } from './meshBuf.js';
import { NOISE_GLSL } from './shaders.js';
import { RANGE_AIR, HILL_GLSL, airUniforms } from './mountains.js';
import { hash2, makeRng } from './config.js';
import { Field, putXf } from './field.js';

// The road to Ala-Archa: Aitmatov avenue leaves the city, narrows to two lanes and climbs a gorge to the mountain camp.
// The way is shortened (5 km of gorge instead of 25). Everything is a function of z along the road and d = metres to the
// side of it, so the valley follows every bend. Heights here are on top of the general relief (terrain.js).
export const Z_ROAD = 7338, Z_GORGE = 8091, Z_END = 12560;
const Z_TOP = 14200, W = 1700, RIVER = 32, PARK_R = 27;
// centre line of the avenue south of the city map (OSM way 186794221)
const OSM = [[7162.3, -1581.5], [7503.2, -1597.5], [7512.8, -1598.2], [7655.1, -1602.6], [7793.1, -1605.5], [7808, -1605.2], [8009.1, -1599.3], [8091, -1596.8]];
const sstep = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

export function roadX(z) {
  if (z < Z_GORGE) {
    let i = 1;
    while (i < OSM.length - 1 && OSM[i][0] < z) i++;
    const [z0, x0] = OSM[i - 1], [z1, x1] = OSM[i];
    return x0 + (x1 - x0) * Math.max(0, (z - z0) / (z1 - z0));
  }
  const u = z - Z_GORGE, k = sstep(0, 900, u);
  return -1596.8 + 0.02 * Math.min(u, 300) + k * (95 * Math.sin(u / 390) + 52 * Math.sin(u / 128));
}
export const inGorge = (x, z, m = 0) => z > 8000 + Math.min(m, 100) && z < Z_TOP - m && Math.abs(x - roadX(z)) < W - m;

const half = (z) => mix(12.6, 4.7, sstep(8080, 8240, z));      // half width of the asphalt
function vnoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz, u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  return mix(mix(hash2(ix, iz), hash2(ix + 1, iz), u), mix(hash2(ix, iz + 1), hash2(ix + 1, iz + 1), u), v);
}
const fbm = (x, z) => vnoise(x, z) * 0.55 + vnoise(x * 2.1 + 7, z * 2.1 + 3) * 0.28 + vnoise(x * 4.3 + 1, z * 4.3 + 9) * 0.17;
const ridge = (x, z) => { let s = 0, a = 0.6, f = 1; for (let i = 0; i < 4; i++) { s += a * (1 - Math.abs(2 * vnoise(x * f + i * 13, z * f + i * 5) - 1)); a *= 0.5; f *= 2.05; } return s; };

// half width of the valley floor on each side
const floorW = (z, side) => (side > 0 ? 46 : 24) + 26 * vnoise(z / 260, side * 9 + 20) + 34 * sstep(170, 0, Math.abs(z - 10180)) + 30 * sstep(120, 20, Math.abs(z - Z_END));

function relief(z, d) {
  const side = d < 0 ? -1 : 1, a = Math.abs(d), x = roadX(z) + d;
  const grow = sstep(8150, 10100, z), fade = sstep(Z_TOP, 13500, z);
  let h = a < half(z) + 2.5 ? -0.12 : -0.05;
  if (side > 0 && z > 8300) h -= 1.75 * sstep(6.5, 4, Math.abs(a - RIVER)) * sstep(8300, 8420, z);
  const t = Math.max(0, a - floorW(z, side)), R = 620 + 260 * vnoise(z / 700, side * 3 + 40), p = t / R;
  let up = p < 1 ? 1 - (1 - p) ** 1.8 : 1 - sstep(1, (W - 60) / R, p);
  const top = (330 + 420 * vnoise(z / 820, side * 5 + 60)) * grow;
  up *= top * (0.72 + 0.5 * ridge(x / 520, z / 520));
  up += sstep(0, 90, t) * sstep(W, W - 400, a) * grow * (130 * (ridge(x / 210, z / 210) - 0.55) * Math.min(1, t / 320) + 14 * (fbm(x / 38, z / 38) - 0.4));
  // the valley closes above the camp
  const back = sstep(Z_END + 45, 13400, z);
  up = Math.max(up, back * (520 + 260 * ridge(x / 480, z / 480)) * sstep(W, 500, a));
  return h + Math.max(0, up) * fade;
}

const COLS = (() => {
  const s = [4.6, 8, 12, 17, 22, 25.5, 28, 32, 36, 38.5, 44, 52, 62, 75, 92, 115, 145, 185, 235, 300, 375, 460, 560, 670, 800, 940, 1100, 1280, 1480, W];
  return [...s.map((v) => -v).reverse(), 0, ...s];
})();
const ZA = 8000, DZ = 20, ROWS = (Z_TOP - ZA) / DZ + 1;

export class AlaArcha {
  constructor() {
    const S = [], N = [], c = (z, off) => { const e = (roadX(z + 1) - roadX(z - 1)) / 2, l = Math.hypot(1, e); return [roadX(z) + off / l, z - (off * e) / l]; };
    for (let z = 8106; z < Z_END - 14; z += 12) { S.push(c(z, -1.9)); N.push(c(z, 1.9)); }
    // the last lane goes round the car park and comes back
    const [ex] = c(Z_END, 0), turn = [];
    for (let k = 0; k <= 16; k++) { const a = Math.PI * (1.12 - 1.24 * (k / 16)) - Math.PI / 2; turn.push([ex + Math.sin(a) * 14, Z_END + Math.cos(a) * 14]); }
    const lane = (pts, speed) => ({ road: 99000001, hw: 'tertiary', pts, speed, nbr: [], next: [], gorge: true });
    this.lanes = [lane(S, 16), lane(turn[0][0] < ex ? turn : turn.reverse(), 5), lane(N.reverse(), 16)];
    this.streetPts = [];
    for (let z = Z_ROAD; z < Z_END + 30; z += 35) this.streetPts.push([roadX(z), z, z < 8380 ? 'Дорога в Ала-Арчу' : z < Z_END - 60 ? 'Ущелье Ала-Арча' : 'Альплагерь Ала-Арча']);
  }

  // called when the lanes of the city are already in the common list (indices are final)
  link(lanes) {
    const [s, t, n] = this.lanes.map((l) => lanes.indexOf(l));
    this.lanes[0].next = [t]; this.lanes[1].next = [n];
    lanes.forEach((l, i) => {
      if (l.road !== 186794221) return;
      const a = l.pts[0], b = l.pts[l.pts.length - 1];
      if (b[1] > 8085) l.next = [...(l.next || []), s];
      else if (a[1] > 8085) this.lanes[2].next.push(i);
    });
  }

  height(x, z) {      // the same triangles as the mesh
    const fz = (z - ZA) / DZ, j = Math.floor(fz);
    if (j < 0 || j >= ROWS - 1) return 0;
    const v = fz - j, d = x - mix(this.cx[j], this.cx[j + 1], v), n = COLS.length;
    if (Math.abs(d) >= W) return 0;
    let i = 0;
    while (COLS[i + 1] <= d) i++;
    const u = (d - COLS[i]) / (COLS[i + 1] - COLS[i]), H = this.H, a = H[j * n + i], b = H[j * n + i + 1], c = H[(j + 1) * n + i], e = H[(j + 1) * n + i + 1];
    return u + v < 1 ? a + (b - a) * u + (c - a) * v : e + (c - e) * (1 - u) + (b - e) * (1 - v);
  }

  async build(up) {
    this.up = up;
    const root = this.root = new THREE.Group();
    root.name = 'AlaArcha';
    up.root.add(root);
    const n = COLS.length, H = this.H = new Float32Array(ROWS * n), P = new Float32Array(ROWS * n * 3), idx = [];
    this.cx = new Float32Array(ROWS);
    for (let j = 0; j < ROWS; j++) {
      const z = ZA + j * DZ, x = this.cx[j] = roadX(z);
      for (let i = 0; i < n; i++) {
        const k = j * n + i;
        H[k] = Math.abs(COLS[i]) === W || !j || j === ROWS - 1 ? -0.5 : relief(z, COLS[i]);
        P[k * 3] = x + COLS[i]; P[k * 3 + 1] = H[k]; P[k * 3 + 2] = z;
        if (i && j) { const a = k - n - 1; idx.push(a, k - 1, k - n, k - n, k - 1, k); }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const land = new THREE.Mesh(g, landMaterial(up.b.shared));
    land.name = 'GorgeLand'; land.receiveShadow = true;
    root.add(land);

    this._physics();
    this._road();
    this._river();
    this._trees();
    this._camp();
  }

  _physics() {
    const ph = this.up.b.physics, ground = ph.groundHeight.bind(ph), solve = ph.resolveCircle.bind(ph);
    ph.groundHeight = (x, z, y) => (z < 8040 || !inGorge(x, z) ? ground(x, z, y) : Math.abs(x - roadX(z)) < half(z) + 1.5 || Math.hypot(x - roadX(Z_END), z - Z_END) < PARK_R ? 0 : this.height(x, z));
    // steep slopes stop everybody: the valley floor plus a few metres
    ph.resolveCircle = (x, z, r, y) => {
      const c = solve(x, z, r, y);
      if (c.z < 8300 || !inGorge(c.x, c.z)) return c;
      const d = c.x - roadX(c.z), lim = floorW(c.z, d < 0 ? -1 : 1) + 14 + 300 * sstep(9300, 8300, c.z) - r;
      if (Math.abs(d) > lim) { c.x -= d - Math.sign(d) * lim; c.hit = true; c.nx = -Math.sign(d); c.nz = 0; }
      if (c.z > Z_END + 50 - r) { c.z = Z_END + 50 - r; c.hit = true; c.nx = 0; c.nz = -1; }
      return c;
    };
  }

  _strip(mb, z0, z1, d0, d1, y, step = 10) {
    const L = (z, d) => { const e = (roadX(z + 1) - roadX(z - 1)) / 2, l = Math.hypot(1, e), o = typeof d === 'function' ? d(z) : d; return [roadX(z) + o / l, y, z - (o * e) / l]; };
    for (let z = z0; z < z1 - 0.01; z += step) {
      const e = Math.min(z1, z + step);
      mb.quad(L(z, d0), L(z, d1), L(e, d1), L(e, d0), [0, 1, 0], [1, 0, 0], [0, z], [1, z], [1, e], [0, e]);
    }
  }

  _road() {
    const { up, root } = this, b = up.b, road = new MeshBuf(), edge = new MeshBuf(), mid = new MeshBuf(), rail = new MeshBuf();
    const Z = Z_END - 20, cx = roadX(Z_END);
    this._strip(road, Z_ROAD - 2, Z, (z) => -half(z), (z) => half(z), 0);
    for (let k = 0; k < 32; k++) {      // car park
      const a = (k / 32) * 6.2832, c = ((k + 1) / 32) * 6.2832, p = (t, r) => [cx + Math.sin(t) * r, 0.005, Z_END + Math.cos(t) * r];
      road.quad(p(a, 0), p(a, PARK_R), p(c, PARK_R), p(c, 0.01), [0, 1, 0], [1, 0, 0], [0, 0], [1, 0], [1, 1], [0, 1]);
    }
    for (const s of [-1, 1]) this._strip(edge, Z_ROAD, Z, (z) => s * (half(z) - 0.42), (z) => s * (half(z) - 0.3), 0.025);
    for (const s of [-2, -1, 1, 2]) for (let z = Z_ROAD; z < 8080; z += 9) this._strip(edge, z, z + 3, s * 3.66 + Math.sign(s) * 0.35 - 0.06, s * 3.66 + Math.sign(s) * 0.35 + 0.06, 0.025);
    this._strip(mid, Z_ROAD, 8080, -0.2, -0.08, 0.025); this._strip(mid, Z_ROAD, 8080, 0.08, 0.2, 0.025);
    for (let z = 8090; z < Z; z += 10) this._strip(mid, z, z + 6, -0.06, 0.06, 0.025, 6);
    // guard rail on the river side, with gaps
    const beam = (z0, z1) => {
      for (let z = z0; z < z1; z += 10) {
        const d = half(z) + 0.55, A = [roadX(z) + d, z], B = [roadX(z + 10) + d, z + 10];
        for (const [y0, y1, o] of [[0.42, 0.74, 0], [0.74, 0.76, 0.05]]) for (const s of [1, -1]) rail.quad([A[0] - o, y0, A[1]], [B[0] - o, y0, B[1]], [B[0], y1, B[1]], [A[0], y1, A[1]], [s, 0, 0], [0, 0, 1], [0, 0], [1, 0], [1, 1], [0, 1]);
        for (let k = 0; k < 10; k += 5) { const x = mix(A[0], B[0], k / 10) + 0.08, w = 0.05, zz = z + k; for (const s of [1, -1]) { rail.quad([x, -0.1, zz - w], [x, -0.1, zz + w], [x, 0.72, zz + w], [x, 0.72, zz - w], [s, 0, 0], [0, 0, 1], [0, 0], [1, 0], [1, 1], [0, 1]); rail.quad([x - w, -0.1, zz], [x + w, -0.1, zz], [x + w, 0.72, zz], [x - w, 0.72, zz], [0, 0, s], [1, 0, 0], [0, 0], [1, 0], [1, 1], [0, 1]); } }
        b.physics.addBox((A[0] + B[0]) / 2, z + 5, 0.2, 10.2, Math.atan2(B[0] - A[0], 10), 0.8);
      }
    };
    for (let z = 8460; z < Z - 60; z += 160) if (vnoise(z / 210, 3.3) > 0.42 && Math.abs(z - 10180) > 190) beam(z, z + 140);
    const asphalt = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.94 });
    asphalt.customProgramCacheKey = () => 'gorge-road';
    asphalt.onBeforeCompile = (sh) => {
      sh.uniforms.uSnow = b.shared.uSnow; sh.uniforms.uWetness = b.shared.uWetness;
      worldPos(sh, `diffuseColor.rgb = vec3(0.085, 0.085, 0.088) * (0.75 + 0.4 * fbm(vWP.xz * 0.35) + 0.25 * vnoise(vWP.xz * 9.0));
diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 - 0.45 * uWetness), vec3(0.87, 0.89, 0.93), uSnow * smoothstep(0.35, 0.6, fbm(vWP.xz * 0.5)) * 0.75);`);
    };
    const parts = [[road, asphalt, 'GorgeRoad'], [edge, b.mats.marking, 'GorgePaint'], [mid, b.mats.marking, 'GorgePaintMid'],
      [rail, new THREE.MeshStandardMaterial({ color: 0x9a9ea2, metalness: 0.6, roughness: 0.45, side: THREE.DoubleSide }), 'GorgeRail']];
    for (const [mb, mat, name] of parts) b._addMeshBuf(mb, mat, name, root, false);
  }

  _river() {
    const mb = new MeshBuf();
    this._strip(mb, 8330, Z_END + 60, RIVER - 6.4, RIVER + 6.4, -0.95);
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.12, metalness: 0 });
    m.customProgramCacheKey = () => 'gorge-river';
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = this.up.b.shared.uTime;
      worldPos(sh, `vec2 fl = vec2(vWP.x * 0.55, vWP.z * 0.16 + uTime * 0.85);
float foam = smoothstep(0.60, 0.82, fbm(fl * 1.7) * 0.7 + 0.45 * vnoise(vec2(vWP.x * 1.9, vWP.z * 0.9 + uTime * 3.0)));
diffuseColor.rgb = mix(vec3(0.10, 0.20, 0.21), vec3(0.72, 0.80, 0.82), foam * 0.85);`, 'uniform float uTime;');
    };
    this.up.b._addMeshBuf(mb, m, 'GorgeRiver', this.root, false);
  }

  _trees() {
    const rng = makeRng(8848), T = [], R = [], ph = this.up.b.physics;
    for (let i = 0; i < 60000 && T.length < 7000; i++) {
      const z = rng.range(8650, Z_END + 500), s = rng.next() < 0.5 ? -1 : 1, d = s * (13 + 640 * rng.next() ** 1.9), x = roadX(z) + d;
      if (s > 0 && Math.abs(d - RIVER) < 9) continue;
      const h = this.height(x, z), sl = Math.hypot(this.height(x + 6, z) - h, this.height(x, z + 6) - h) / 6;
      // Tian-Shan spruce: patches on the shaded side, thin near the entrance, none on cliffs and above the tree line
      const wood = vnoise(x / 110, z / 110) + (s < 0 ? 0.12 : -0.08) + 0.35 * sstep(8650, 10800, z) - 0.25;
      if (sl > 1.15 || h > 330 || wood < 0.36 + 0.4 * rng.next()) continue;
      if (Math.abs(d) < 60 && (Math.hypot(x - roadX(Z_END), z - Z_END) < PARK_R + 8 || Math.abs(z - 10180) < 60)) continue;
      T.push([x, h, z, rng.range(7, 17)]);
      if (Math.abs(d) < 110) ph.addCircle(x, z, 0.35, 8);
    }
    for (let i = 0; i < 9000 && R.length < 1500; i++) {
      const z = rng.range(8450, Z_END + 60), bed = rng.next() < 0.45, d = bed ? RIVER + rng.range(-7, 7) : (rng.next() < 0.5 ? -1 : 1) * rng.range(11, 130), x = roadX(z) + d;
      if (Math.hypot(x - roadX(Z_END), z - Z_END) < PARK_R + 4 || Math.abs(z - 10180) < 55 && !bed) continue;
      const s = bed ? rng.range(0.4, 1.3) : 0.35 + 2.2 * rng.next() ** 3;
      R.push([x, this.height(x, z), z, s]);
      if (s > 0.7) ph.addCircle(x, z, s * 0.8, s);
    }
    const M = new Float32Array(T.length * 16), Q = new Float32Array(R.length * 16);
    T.forEach(([x, y, z, h], i) => putXf(M, i, x, y - 0.4, z, hash2(x, z) * 6.28, h * (0.85 + 0.35 * hash2(z, x)), h, h * (0.85 + 0.35 * hash2(z, x))));
    R.forEach(([x, y, z, s], i) => putXf(Q, i, x, y - s * 0.25, z, hash2(x, z) * 6.28, s * 1.2, s * (0.7 + 0.5 * hash2(z, x)), s));
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), F = this.up.fields, sn = this.up.b.shared.uSnow;
    mat.customProgramCacheKey = () => 'gorge-spruce';
    mat.onBeforeCompile = (sh) => { sh.uniforms.uSnow = sn; worldPos(sh, 'diffuseColor.rgb *= 0.7 + 0.6 * vnoise(vWP.xz * 0.21); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.87, 0.89, 0.93), uSnow * smoothstep(0.35, 0.65, vnoise(vWP.xz * 2.3 + vWP.y)) * 0.8);'); };
    F.push(new Field(this.root, 'Spruce', M, [{ parts: [{ geometry: spruce(13, 8), material: mat }], maxDist: 110, castShadow: true }, { parts: [{ geometry: spruce(4, 4), material: mat }], maxDist: 420 }, { parts: [{ geometry: spruce(2, 2), material: mat }], maxDist: 2200 }], { step: 8 }));
    const rock = new THREE.IcosahedronGeometry(1, 1), p = rock.attributes.position;
    for (let i = 0; i < p.count; i++) { const k = 0.75 + 0.45 * hash2(Math.round(p.getX(i) * 9) + 3, Math.round(p.getY(i) * 9) * 7 + Math.round(p.getZ(i) * 9)); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k); }
    rock.computeVertexNormals();
    const rm = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, flatShading: true });
    rm.customProgramCacheKey = () => 'gorge-rock';
    rm.onBeforeCompile = (sh) => { sh.uniforms.uSnow = sn; worldPos(sh, 'diffuseColor.rgb = mix(vec3(0.20, 0.195, 0.185), vec3(0.36, 0.35, 0.33), fbm(vWP.xz * 1.3 + vWP.y));'); };
    F.push(new Field(this.root, 'GorgeRock', Q, [{ parts: [{ geometry: rock, material: rm }], maxDist: 70, castShadow: true }, { parts: [{ geometry: rock, material: rm }], maxDist: 380 }], { step: 8 }));
  }

  // gate of the park, yurts by the river, the camp house at the end
  _camp() {
    const { root, up } = this, ph = up.b.physics, col = [], put = (geo, c, x, y, z, ry = 0) => {
      const g = geo.index ? geo.toNonIndexed() : geo; g.deleteAttribute('uv');
      g.rotateY(ry).translate(x, y, z);
      const k = new THREE.Color(c), a = new Float32Array(g.attributes.position.count * 3);
      for (let i = 0; i < a.length; i += 3) k.toArray(a, i);
      g.setAttribute('color', new THREE.BufferAttribute(a, 3)); col.push(g);
    };
    const box = (w, h, d) => new THREE.BoxGeometry(w, h, d), cyl = (a, b, h, n = 16) => new THREE.CylinderGeometry(a, b, h, n);
    const gz = 8420, gx = roadX(gz);
    for (const s of [-1, 1]) { put(box(1.7, 7, 1.7), 0x8c8478, gx + s * 7.2, 3.5, gz); put(box(2.1, 0.4, 2.1), 0x5e574c, gx + s * 7.2, 7.2, gz); ph.addBox(gx + s * 7.2, gz, 1.7, 1.7, 0, 7); }
    put(box(17.5, 0.5, 0.7), 0x5a3a22, gx, 6.1, gz); put(box(17.5, 0.5, 0.7), 0x5a3a22, gx, 8.0, gz);
    for (const s of [-1, 1]) put(box(9.2, 0.14, 2.6), 0x7a2f24, gx + s * 4.3, 8.95, gz);
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 128;
    const q = cv.getContext('2d'); q.fillStyle = '#3d2716'; q.fillRect(0, 0, 1024, 128); q.fillStyle = '#f2e3bd'; q.font = 'bold 92px "DejaVu Sans", Arial, sans-serif'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillText('АЛА-АРЧА', 512, 68);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const sign = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7 });
    for (const s of [-1, 1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(11, 1.375), sign); m.position.set(gx, 7.05, gz + s * 0.36); if (s < 0) m.rotation.y = Math.PI; m.name = 'GorgeSign'; root.add(m); }
    put(box(2.4, 2.6, 2.4), 0xb9ab8c, gx - 9.8, 1.3, gz + 3); put(box(2.9, 0.2, 2.9), 0x7a2f24, gx - 9.8, 2.7, gz + 3); ph.addBox(gx - 9.8, gz + 3, 2.4, 2.4, 0, 2.6);

    const yurt = (x, z, r, face) => {
      const y = this.height(x, z) - 0.1;
      put(cyl(r, r * 1.03, 1.9, 20), 0xe9e2d0, x, y + 0.95, z);
      put(cyl(r * 1.045, r * 1.045, 0.28, 20), 0x9c2b25, x, y + 1.75, z); put(cyl(r * 1.05, r * 1.05, 0.12, 20), 0x2a5a8c, x, y + 1.45, z);
      put(cyl(r * 0.24, r * 1.06, r * 0.52, 20), 0xded5bf, x, y + 1.9 + r * 0.26, z);
      put(cyl(r * 0.2, r * 0.25, 0.22, 12), 0x8f2a22, x, y + 1.95 + r * 0.55, z);
      const fx = Math.sin(face), fz = Math.cos(face);
      put(box(1.15, 1.65, 0.16), 0x8a3f1f, x + fx * r * 1.03, y + 0.85, z + fz * r * 1.03, face);
      ph.addCircle(x, z, r * 1.05, 3);
    };
    for (const [d, z, r] of [[-22, 10140, 3.1], [-33, 10152, 2.7], [-24, 10168, 3.1], [-36, 10182, 2.7], [-22, 10198, 3.4], [-34, 10212, 2.7]]) yurt(roadX(z) + d, z, r, Math.PI / 2);
    for (const [d, z] of [[-14, 10150], [-14, 10176], [-15, 10206]]) {      // topchans with a table
      const x = roadX(z) + d, y = this.height(x, z);
      put(box(2.6, 0.12, 2.6), 0x7b5433, x, y + 0.5, z); put(box(0.9, 0.1, 0.9), 0xa5794c, x, y + 0.85, z);
      for (const s of [-1, 1]) { put(box(2.6, 0.45, 0.08), 0x7b5433, x, y + 0.78, z + s * 1.26); for (const t of [-1, 1]) put(box(0.12, 2.3, 0.12), 0x5a3a22, x + s * 1.24, y + 1.15, z + t * 1.24); }
      put(box(3.0, 0.08, 3.0), 0x9c2b25, x, y + 2.32, z); ph.addBox(x, z, 2.6, 2.6, 0, 1);
    }
    // camp house: stone ground floor, timber upper one, steep green roof
    const cx = roadX(Z_END) - 4, cz = Z_END + 37;
    put(box(26, 3.6, 10), 0x8c8478, cx, 1.7, cz); put(box(26.4, 3.2, 10.4), 0x8a5a34, cx, 5.0, cz);
    const roof = new THREE.CylinderGeometry(7.6, 7.6, 28, 3).toNonIndexed(); roof.rotateZ(Math.PI / 2).scale(1, 0.62, 1);
    put(roof, 0x33533f, cx, 8.9, cz);
    for (let k = -5; k <= 5; k++) { put(box(1.3, 1.4, 0.1), 0x27323a, cx + k * 2.3, 5.1, cz - 5.22); if (k) put(box(1.3, 1.5, 0.1), 0x27323a, cx + k * 2.3, 1.9, cz - 5.02); }
    put(box(1.8, 2.4, 0.14), 0x4a2a18, cx, 1.2, cz - 5.02); put(box(26.4, 0.14, 1.8), 0x6b4427, cx, 3.6, cz - 5.9); put(box(26.4, 0.9, 0.08), 0x6b4427, cx, 4.1, cz - 6.75);
    ph.addBox(cx, cz, 26, 10, 0, 7);
    yurt(roadX(Z_END) - 34, Z_END - 6, 3.1, Math.PI / 2); yurt(roadX(Z_END) - 33, Z_END + 9, 2.7, Math.PI / 2);
    const g = mergeGeometries(col), m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 }));
    m.name = 'GorgeCamp'; m.castShadow = m.receiveShadow = true;
    root.add(m);
  }
}

// vWP = flat world position in the fragment shader + a colour rule
function worldPos(sh, color, extra = '') {
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;')
    .replace('#include <project_vertex>', `#include <project_vertex>
vec4 _wp = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
_wp = instanceMatrix * _wp;
#endif
vWP = (modelMatrix * _wp).xyz - vec3(-1600.0, 0.0, 10000.0);   // near zero: the hash loses precision far out`);
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWP;\n${Object.keys(sh.uniforms).includes('uSnow') ? 'uniform float uSnow;' : ''}${sh.uniforms.uWetness ? 'uniform float uWetness;' : ''}${sh.uniforms.uNight ? 'uniform float uNight;' : ''}${extra}\n${NOISE_GLSL}`)
    .replace('#include <color_fragment>', `#include <color_fragment>\n${color}`);
}

function landMaterial(shared) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.97, fog: false });
  m.customProgramCacheKey = () => 'gorge-land';
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uSnow = shared.uSnow; sh.uniforms.uNight = shared.uNight;
    worldPos(sh, `vec3 gn = normalize(cross(dFdx(vWP), dFdy(vWP))); float sl = 1.0 - abs(gn.y);
float n1 = fbm(vWP.xz * 0.012), n2 = fbm(vWP.xz * 0.11), n3 = vnoise(vWP.xz * 1.7);
vec3 grass = mix(vec3(0.105, 0.135, 0.045), vec3(0.22, 0.20, 0.085), smoothstep(0.3, 0.7, n1 * 0.6 + n2 * 0.4)) * (0.75 + 0.5 * n3);
vec3 scree = mix(vec3(0.24, 0.225, 0.20), vec3(0.36, 0.34, 0.31), n2) * (0.8 + 0.4 * n3);
float st = fbm(vec2(vWP.y * 0.09 + vWP.x * 0.01, vWP.z * 0.012));
vec3 rock = mix(vec3(0.13, 0.125, 0.12), vec3(0.31, 0.285, 0.26), st) * (0.7 + 0.6 * n2);
float alt = smoothstep(210.0, 480.0, vWP.y + (n1 - 0.5) * 200.0);
vec3 lc = mix(grass, scree, clamp(alt * 0.8 + smoothstep(0.62, 0.8, n2) * 0.5, 0.0, 1.0));
lc = mix(lc, rock, smoothstep(0.20, 0.42, sl + (n2 - 0.5) * 0.22));
lc = mix(lc, scree, smoothstep(-0.25, -0.9, vWP.y));
float snowy = max(uSnow * smoothstep(0.62, 0.3, sl), smoothstep(520.0, 640.0, vWP.y + (n1 - 0.5) * 240.0 + (n2 - 0.5) * 80.0) * smoothstep(0.55, 0.25, sl) * smoothstep(5000.0, 2500.0, length(vViewPosition)));   // the skyline keeps its snow on the crest
lc = mix(lc, vec3(0.30, 0.255, 0.17) * (0.8 + 0.4 * n2), smoothstep(-1300.0, -1900.0, vWP.z + (n1 - 0.5) * 500.0));   // dry plain at the mouth
diffuseColor.rgb = mix(lc, vec3(0.87, 0.89, 0.93), snowy);`);
    // the 25 km of the way are only 5 here, so from the city the slopes would tower over the snowy crest: they keep the angle
    // they have in life and reach their full height before the first tree of the gorge comes into sight
    sh.vertexShader = sh.vertexShader.replace('vWP = (modelMatrix * _wp).xyz', `vec2 _q = vec2(max(abs(cameraPosition.x + 1597.0) - ${W.toFixed(1)}, 0.0), max(${Z_GORGE.toFixed(1)} - cameraPosition.z, 0.0));
gl_Position += projectionMatrix * viewMatrix * vec4(0.0, 0.62 * (smoothstep(700.0, 1700.0, length(_q)) * -(modelMatrix * _wp).y), 0.0, 0.0);
vWP = (modelMatrix * _wp).xyz`);
    // the air of the big range behind it, not the city fog: they stand side by side on the skyline
    Object.assign(sh.uniforms, airUniforms, { uAutumn: shared.uAutumn, uSunDir: shared.uSunDir });
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${RANGE_AIR}\n${HILL_GLSL}\nuniform float uAutumn;\nuniform vec3 uSunDir;`)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
// from the city the block is one more hill of the range
vec3 fn = inverseTransformDirection(normalize(vNormal), viewMatrix);
vec3 far = mix(hillCol(smoothstep(0.42, 0.66, n2 * 0.5 + n1 * 0.3 + sl * 0.5), n1, 0.95, uAutumn), vec3(0.80, 0.85, 0.93), smoothstep(0.2, 0.8, uSnow)) * hillLight(fn, uSunDir, uNight);
gl_FragColor.rgb = mix(gl_FragColor.rgb, far, smoothstep(1500.0, 4200.0, length(vViewPosition)));
gl_FragColor.rgb = rangeAir(gl_FragColor.rgb, length(vViewPosition), vWP.y + 400.0, uNight, normalize(vWP - cameraPosition));`);
  };
  return m;
}

// layered boughs with a ragged hanging skirt, unit height; normals point out of the crown, so it shades as one soft body
export function spruce(layers, seg) {
  const pos = [], col = [], nor = [], n = seg * 2, full = layers > 4;
  const add = (q, k, up) => { pos.push(...q); const l = Math.hypot(q[0], q[2]) || 1; nor.push((q[0] / l) * 0.8, up, (q[2] / l) * 0.8); col.push(0.052 * k, 0.088 * k, 0.046 * k); };
  for (let l = 0; l < layers; l++) {
    const t = l / layers, y0 = 0.09 + 0.87 * t, y1 = Math.min(1, y0 + 2.3 / layers), r = 0.185 * (1 - t) ** 0.9 + 0.01;
    const rim = Array.from({ length: n }, (_, k) => {
      const a = (k / n) * 6.2832 + l * 1.9, tip = k % 2 === 0, w = r * (tip ? 0.86 + 0.34 * hash2(k + 3, l + 5) : 0.5 + 0.16 * hash2(k + 1, l + 9));
      return [Math.sin(a) * w, y0 + (tip ? -0.045 * (1 - t) - 0.012 * hash2(k, l) : 0.012), Math.cos(a) * w, tip];
    });
    for (let k = 0; k < n; k++) {
      const p = rim[k], q = rim[(k + 1) % n];
      add(p.slice(0, 3), p[3] ? 1.45 : 0.7, 0.55); add(q.slice(0, 3), q[3] ? 1.45 : 0.7, 0.55); add([0, y1, 0], 0.55, 0.7);
      if (full) { add(q.slice(0, 3), 0.45, -0.3); add(p.slice(0, 3), 0.45, -0.3); add([0, y0 + 0.03, 0], 0.2, -0.3); }
    }
  }
  if (full) for (let i = 0; i < 5; i++) { const p = (k, y) => [Math.sin(k * 1.2566) * 0.013, y, Math.cos(k * 1.2566) * 0.013]; for (const q of [p(i, 0), p(i + 1, 0), p(i + 1, 0.16), p(i, 0), p(i + 1, 0.16), p(i, 0.16)]) { pos.push(...q); nor.push(q[0] * 70, 0, q[2] * 70); col.push(0.10, 0.07, 0.05); } }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}
