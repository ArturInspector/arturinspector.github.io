import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SIDEWALK_Y } from './config.js';
import { Field, putXf } from './field.js';
import { vertexMat, lights } from './dressing.js';
import { courtNear } from './courtNear.js';
import { FX_CFG } from './config.js';
import { detailMaterial } from './detailKit.js';
import { playgroundNear, linesNear, gazeboNear, binsNear } from './yardKit.js';
import { playgroundModern } from './yardThings.js';

// Courtyard equipment of the microdistricts (data `yards`): Soviet pipe playgrounds repainted every spring, a boarded
// football court, clothes lines with a carpet-beating frame, a gazebo, waste bins behind a sheet-metal screen.
// One vertex-coloured geometry per kind, instanced round the camera.
const C = { red: 0xc23a2c, blue: 0x2f68b0, yellow: 0xe3b62e, green: 0x3f8a4c, white: 0xe6e4dc, steel: 0x8b8f92, wood: 0x8a6238, dark: 0x3b3d40, sand: 0xc9ad78, turf: 0x4c7a3a, rubber: FX_CFG.details ? 0x857659 : 0x7c3b34, conc: 0x9a968e, tile: 0x6b2f22, faded: 0x7f9aa5 };

class Kit {
  constructor() { this.list = []; }
  add(geo, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.deleteAttribute('uv');
    g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z));
    const c = new THREE.Color(C[color]), n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(a, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    this.list.push(g);
  }
  box(c, sx, sy, sz, x, y, z, rx, ry, rz) { this.add(new THREE.BoxGeometry(sx, sy, sz), c, x, y, z, rx, ry, rz); }
  // pipe from a to b
  pipe(c, a, b, r = 0.035) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), len = d.length();
    const g = new THREE.CylinderGeometry(r, r, len, 5, 1, true);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
    const m = A.add(B).multiplyScalar(0.5);
    this.add(g, c, m.x, m.y, m.z);
  }
  done() { return mergeGeometries(this.list); }
}

function playground() {
  const k = new Kit();
  k.box('rubber', 12, 0.06, 9.5, 0, 0.0, 0);
  // swing
  for (const x of [-5, -2.2]) { k.pipe('red', [x, 0, -3.9], [x, 2.2, -3.1], 0.045); k.pipe('red', [x, 0, -2.3], [x, 2.2, -3.1], 0.045); }
  k.pipe('blue', [-5, 2.2, -3.1], [-2.2, 2.2, -3.1], 0.045);
  for (const x of [-4.3, -2.9]) { for (const s of [-0.22, 0.22]) k.pipe('steel', [x + s, 0.5, -3.1], [x + s, 2.2, -3.1], 0.015); k.box('yellow', 0.5, 0.05, 0.25, x, 0.5, -3.1); }
  // slide with a little house on top
  for (const [x, z] of [[1.2, -3.6], [2.4, -3.6], [1.2, -2.4], [2.4, -2.4]]) k.pipe('blue', [x, 0, z], [x, 2.5, z], 0.05);
  k.box('wood', 1.3, 0.08, 1.3, 1.8, 1.35, -3);
  for (const s of [-1, 1]) k.box(s < 0 ? 'red' : 'yellow', 1.0, 0.06, 1.7, 1.8 + s * 0.4, 2.75, -3, 0, 0, -s * 0.6);
  k.box('steel', 0.6, 0.04, 2.9, 1.8, 0.75, -1.2, 0.47);
  for (const s of [-1, 1]) k.box('red', 0.05, 0.22, 2.9, 1.8 + s * 0.31, 0.85, -1.2, 0.47);
  for (let i = 0; i < 4; i++) k.box('yellow', 0.7, 0.05, 0.08, 1.8, 0.3 + i * 0.32, -4.0 + i * 0.09);
  // sandbox under a mushroom
  for (const s of [-1, 1]) { k.box('green', 2.6, 0.3, 0.14, -3.4, 0.15, 1.6 + s * 1.25); k.box('yellow', 0.14, 0.3, 2.6, -3.4 + s * 1.25, 0.15, 1.6); }
  k.box('sand', 2.4, 0.2, 2.4, -3.4, 0.1, 1.6);
  k.pipe('white', [-3.4, 0, 1.6], [-3.4, 2.1, 1.6], 0.07);
  k.add(new THREE.ConeGeometry(1.35, 0.6, 10), 'red', -3.4, 2.35, 1.6);
  // climbing arch, carousel, benches
  for (let i = 0; i < 6; i++) { const a = (i / 5) * Math.PI, y = Math.sin(a) * 1.9, z = 2.2 + Math.cos(a) * 1.5; k.pipe(i % 2 ? 'yellow' : 'blue', [0.2, y, z], [1.5, y, z], 0.03);
    if (i < 5) { const b = ((i + 1) / 5) * Math.PI; for (const x of [0.2, 1.5]) k.pipe('red', [x, y, z], [x, Math.sin(b) * 1.9, 2.2 + Math.cos(b) * 1.5], 0.04); } }
  k.add(new THREE.CylinderGeometry(1.0, 1.0, 0.07, 14), 'wood', 4.2, 0.35, 1.8);
  k.add(new THREE.TorusGeometry(0.85, 0.035, 5, 14), 'red', 4.2, 0.95, 1.8, Math.PI / 2);
  for (let i = 0; i < 4; i++) k.pipe('yellow', [4.2 + Math.cos(i * 1.57) * 0.85, 0.35, 1.8 + Math.sin(i * 1.57) * 0.85], [4.2 + Math.cos(i * 1.57) * 0.85, 0.95, 1.8 + Math.sin(i * 1.57) * 0.85], 0.025);
  for (const x of [-4, 3.6]) { k.box('green', 1.8, 0.06, 0.4, x, 0.45, 4.3); k.box('green', 1.8, 0.3, 0.05, x, 0.8, 4.52); for (const s of [-0.7, 0.7]) k.box('dark', 0.08, 0.45, 0.4, x + s, 0.22, 4.3); }
  // low fence of coloured hoops
  for (let x = -6; x < 6; x += 1.5) for (const z of [-4.75, 4.75]) { if (z > 0 && Math.abs(x) < 1) continue; const c = ['red', 'yellow', 'blue', 'green'][Math.abs(Math.round(x / 1.5)) % 4]; k.pipe(c, [x + 0.1, 0, z], [x + 0.1, 0.6, z], 0.025); k.pipe(c, [x + 0.1, 0.6, z], [x + 1.4, 0.6, z], 0.025); k.pipe(c, [x + 1.4, 0.6, z], [x + 1.4, 0, z], 0.025); }
  return k.done();
}

function court() {
  const k = new Kit(), X = 11, Z = 6;
  k.box('turf', X * 2, 0.05, Z * 2, 0, 0.0, 0);
  for (const x of [-X + 0.3, 0, X - 0.3]) k.box('white', 0.08, 0.02, Z * 2 - 0.6, x, 0.035, 0);
  for (const s of [-1, 1]) k.box('white', X * 2 - 0.6, 0.02, 0.08, 0, 0.035, s * (Z - 0.3));
  k.add(new THREE.RingGeometry(1.75, 1.83, 24), 'white', 0, 0.045, 0, -Math.PI / 2);
  const post = (x, z) => k.pipe('blue', [x, 0, z], [x, 3, z], 0.04);
  for (let x = -X; x <= X; x += 2.75) for (const s of [-1, 1]) { post(x, s * Z); if (x < X && !(s > 0 && x > -1 && x < 2)) { k.box('blue', 2.7, 0.95, 0.04, x + 1.375, 0.5, s * Z); } }
  for (const s of [-1, 1]) for (let z = -Z; z < Z; z += 3) { post(s * X, z); k.box('blue', 0.04, 0.95, 2.95, s * X, 0.5, z + 1.5); }
  for (const y of [1.6, 2.3, 3]) { for (const s of [-1, 1]) { k.pipe('steel', [-X, y, s * Z], [X, y, s * Z], 0.018); k.pipe('steel', [s * X, y, -Z], [s * X, y, Z], 0.018); } }
  for (const s of [-1, 1]) {
    for (const z of [-1.5, 1.5]) k.pipe('white', [s * (X - 0.5), 0, z], [s * (X - 0.5), 2, z], 0.05);
    k.pipe('white', [s * (X - 0.5), 2, -1.5], [s * (X - 0.5), 2, 1.5], 0.05);
    k.pipe('steel', [s * (X - 0.1), 0, 0], [s * (X - 0.1), 3.5, 0], 0.06); k.box('white', 0.05, 0.9, 1.4, s * (X - 0.4), 3.3, 0);
    k.add(new THREE.TorusGeometry(0.23, 0.02, 4, 10), 'red', s * (X - 0.7), 3.0, 0, Math.PI / 2);
  }
  return k.done();
}

function lines() {
  const k = new Kit(), cl = ['white', 'red', 'blue', 'yellow', 'white', 'green'];
  for (const x of [-3, 3]) { k.pipe('green', [x, 0, 0], [x, 2.1, 0], 0.045); k.pipe('green', [x, 2.05, -0.9], [x, 2.05, 0.9], 0.035); }
  for (const z of [-0.8, 0, 0.8]) k.pipe('steel', [-3, 2.05, z], [3, 2.05, z], 0.008);
  if (!FX_CFG.details) [-2.3, -1.3, -0.2, 0.7, 1.6, 2.4].forEach((x, i) => k.box(cl[i], i % 3 ? 0.55 : 0.85, i % 2 ? 0.7 : 1.05, 0.02, x, 2.02 - (i % 2 ? 0.35 : 0.52), [-0.8, 0, 0.8][i % 3], 0.05));
  for (const x of [-1.2, 1.2]) k.pipe('blue', [x, 0, 2.8], [x, 1.7, 2.8], 0.05);
  k.pipe('blue', [-1.2, 1.7, 2.8], [1.2, 1.7, 2.8], 0.05); k.pipe('blue', [-1.2, 1.0, 2.8], [1.2, 1.0, 2.8], 0.04);
  if (!FX_CFG.details) k.box('red', 1.6, 1.3, 0.05, 0.1, 1.06, 2.85, -0.04); if (!FX_CFG.details) k.box('yellow', 1.1, 0.8, 0.052, 0.1, 1.06, 2.853, -0.04);
  return k.done();
}

function gazebo(roof = 'green') {
  const k = new Kit(), R = 1.9;
  k.add(new THREE.CylinderGeometry(R + 0.3, R + 0.3, 0.12, 6), 'conc', 0, 0.06, 0);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2, b = ((i + 1) / 6) * Math.PI * 2, p = [Math.sin(a) * R, Math.cos(a) * R], q = [Math.sin(b) * R, Math.cos(b) * R];
    k.pipe('wood', [p[0], 0, p[1]], [p[0], 2.3, p[1]], 0.06);
    if (!i) continue;
    const m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], ry = Math.atan2(m[0], m[1]);
    k.box('wood', R - 0.1, 0.5, 0.04, m[0], 0.65, m[1], 0, ry); k.box('wood', R - 0.2, 0.05, 0.35, m[0] * 0.88, 0.45, m[1] * 0.88, 0, ry);
  }
  k.add(new THREE.ConeGeometry(R + 0.6, 1.0, 6), roof, 0, 2.8, 0);
  k.box('wood', 1.1, 0.06, 0.8, 0, 0.78, 0); k.pipe('dark', [0, 0, 0], [0, 0.78, 0], 0.07);
  return k.done();
}

function bins() {
  const k = new Kit();
  k.box('conc', 5, 0.08, 2.4, 0, 0.04, 0);
  k.box('steel', 5, 1.5, 0.05, 0, 0.8, -1.15);
  for (const s of [-1, 1]) k.box('steel', 0.05, 1.5, 2.2, s * 2.5, 0.8, -0.05);
  [['green', -1.6], ['green', 0], ['blue', 1.6]].forEach(([c, x], i) => { k.box(c, 1.25, 1.0, 1.0, x, 0.68, -0.35); if (i !== 1) k.box('dark', 1.3, 0.07, 1.05, x, 1.22, -0.35); else k.box('white', 1.0, 0.25, 0.7, x, 1.2, -0.35, 0.1, 0.3, 0.12); });
  return k.done();
}

const LITE = new URLSearchParams(globalThis.location?.search).get('lite') === '1' || new URLSearchParams(globalThis.location?.search).get('yardkit') === '0';   // phones and ?yardkit=0: the simple shapes alone
export function buildYards(up) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.05, side: THREE.DoubleSide });
  const ph = up.b.physics, D = FX_CFG.details, nearMat = D && detailMaterial(up.b.shared), old = (...t) => (y) => t.includes(y[4] || 0);
  if (!LITE) lights(up.b.shared); const fine = !LITE && vertexMat();   // the sports ground close by (courtNear.js)
  // kind, what is drawn near by and further away, how far, which kinds of yard (yardPlan.js)
  const sets = D ? [[0, playgroundNear(), playground(), 260, old(0, 1, 3, 4)], [0, playgroundModern(0), playgroundModern(1), 260, old(2), true], [1, LITE ? null : courtNear(), court(), 320, null, false, fine], [2, linesNear(), lines(), 160],
    [3, gazeboNear(), gazebo(), 220, old(0, 1)], [3, gazeboNear([0.13, 0.035, 0.022]), gazebo('tile'), 220, old(2)], [3, gazeboNear([0.17, 0.26, 0.30]), gazebo('faded'), 220, old(3, 4)], [4, binsNear(), bins(), 180]]
    : [[0, null, playground(), 260], [1, null, court(), 320], [2, null, lines(), 160], [3, null, gazebo(), 220], [4, null, bins(), 180]];
  sets.forEach(([k, near, plain, far, only, same, own], n) => {
    const L = (up.d.yards || []).filter((y) => y[3] === k && (!only || only(y)));
    if (!L.length) return;
    const M = new Float32Array(L.length * 16), parts = [{ geometry: plain, material: same ? nearMat : mat }];
    L.forEach(([x, z, yaw], i) => {
      putXf(M, i, x, SIDEWALK_Y, z, yaw);
      const c = Math.cos(yaw), s = Math.sin(yaw), at = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
      const box = (lx, lz, w, l, h) => { const [a, b] = at(lx, lz); ph.addBox(a, b, w, l, yaw, h); };
      const dot = (lx, lz, r, h) => { const [a, b] = at(lx, lz); ph.addCircle(a, b, r, h); };
      if (k === 0) { box(1.8, -2.2, 1.4, 4, 2.5); box(-3.4, 1.6, 2.6, 2.6, 0.4); dot(4.2, 1.8, 1.0, 1); box(-3.6, -3.1, 3, 0.4, 2); }
      else if (k === 1) { box(0, -6, 22, 0.15, 1); box(-6, 6, 10, 0.15, 1); box(6.5, 6, 9, 0.15, 1); box(-11, 0, 0.15, 12, 1); box(11, 0, 0.15, 12, 1); }
      else if (k === 2) { dot(-3, 0, 0.1, 2); dot(3, 0, 0.1, 2); box(0, 2.8, 2.4, 0.2, 1.7); }
      else if (k === 3) dot(0, 0, 1.9, 2.4);
      else box(0, -0.4, 5, 1.7, 1.5);
    });
    up.fields.push(new Field(up.root, `UpYard${k}_${n}`, M, [{ parts: near ? [{ geometry: near, material: own || nearMat }] : parts, maxDist: 55, castShadow: true }, { parts, maxDist: far }], { step: 8 }));
  });
}
