import * as THREE from 'three';
import { paint, box, rod, rnd } from './dressing.js';
import { cyl, ball, join, pick } from './busy.js';

// What stands in the yards of the microdistricts, as seen from a few steps: the simple shapes of yards.js serve from afar.
const PI = Math.PI, lin = (hex) => new THREE.Color(hex), O = new THREE.Color();
const RED = 0xb8301f, BLUE = 0x275c9e, YEL = 0xdba520, GRN = 0x2f7a3e, STEEL = 0x8e9396, WOOD = 0x8a5c30, DARK = 0x2c2e31, WHITE = 0xe2e0d8;
const rot = (x = 0, y = 0, z = 0) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(x, y, z));
const swing = (g, k = 2) => { const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setX(i, u.getX(i) + k); return g; };
// a flat field of cells, each of its own colour (null: no cell)
function cells(w, d, nx, nz, y, f, rough = 0.95) {
  const pos = [], nor = [], col = [], idx = [];
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const x0 = -w / 2 + i * w / nx, z0 = -d / 2 + j * d / nz, c = f(x0 + w / nx / 2, z0 + d / nz / 2, i, j); if (c === null) continue;
    const o = pos.length / 3; for (const [a, b] of [[0, 0], [0, 1], [1, 1], [1, 0]]) { pos.push(x0 + a * w / nx, y, z0 + b * d / nz); nor.push(0, 1, 0); col.push(c.r, c.g, c.b); } idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
  paint(g, 0xffffff, rough); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return g;
}
// a sheet hanging from y = top: nx by ny cells, cut by `keep(u, v)`, coloured by `f(u, v)`, u and v from 0 to 1 (v down)
function sheet(w, h, nx, ny, x, top, z, f, keep = null, wind = true, fold = 0.05) {
  const pos = [], nor = [], col = [], idx = [], P = (u, v) => [x + (u - 0.5) * w, top - v * h, z + fold * (0.25 + v) * Math.sin(u * 9 + x * 3) + fold * 0.5 * v * Math.sin(u * 21 + x)];
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const u = (i + 0.5) / nx, v = (j + 0.5) / ny; if (keep && !keep(u, v)) continue; const c = f(u, v, i, j), o = pos.length / 3, q = [[0, 0], [0, 1], [1, 1], [1, 0]].map(([a, b]) => P((i + a) / nx, (j + b) / ny));
    const s = fold * (0.25 + v) * 9 * Math.cos(u * 9 + x * 3) / w, l = Math.hypot(s, 1); for (const p of q) { pos.push(...p); nor.push(-s / l, 0.12, 1 / l); col.push(c.r, c.g, c.b); } idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
  paint(g, 0xffffff, wind ? 4.95 : 0.95); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return g;
}

// the felt rug of the country: a border of triangles, rams' horns in the middle
const horn = (x, y) => { const a = Math.abs(x), r1 = Math.hypot(a - 0.17, y + 0.10), r2 = Math.hypot(a - 0.17, y - 0.12); return (Math.abs(r1 - 0.105) < 0.035 && !(a < 0.17 && y > -0.10)) || (Math.abs(r2 - 0.09) < 0.03 && !(a < 0.17 && y < 0.12)) || (a < 0.035 && Math.abs(y) < 0.27) || (Math.abs(a + Math.abs(y) - 0.08) < 0.04); };
export function shyrdak(u, v, A, B, C) {
  const w = 1.5, x = u * w, e = Math.min(x, w - x, v, 1 - v); if (e < 0.03) return C;
  if (e < 0.13) { const t = (Math.min(v, 1 - v) < Math.min(x, w - x) ? x : v) * 10, k = Math.abs((t - Math.floor(t)) - 0.5) * 2; return (e - 0.03) / 0.10 < k ? A : B; }
  if (e < 0.16) return C;
  const px = (x - 0.16) / (w - 0.32) * 2, i = Math.floor(px), X = (px - i - 0.5) * 0.9, Y = (v - 0.5) * 0.95; return horn(X, Y) ? (i % 2 ? A : B) : i % 2 ? B : A;
}

export function playground() {
  const out = [], tile = [lin(0x7c2f24), lin(0x7c2f24), lin(0x2c6a45), lin(0x2a5a86), lin(0xb58a28)], blob = [[-4.0, -3.0, 2.6, 2], [2.4, -2.6, 2.3, 3], [4.2, 1.8, 1.9, 4], [0.6, 2.4, 1.7, 3], [-3.4, 1.6, 2.4, 4]];
  // rubber tiles half a metre wide, some lifted, some gone
  out.push(cells(12, 9.5, 48, 38, 0.034, (x, z, i, j) => { const I = i >> 1, J = j >> 1; if (rnd(I * 1.7, J * 2.3) < 0.012) return null; let k = 0; for (const [a, b, r, c] of blob) if (Math.hypot(x - a, z - b) < r) k = c; const n = 0.80 + 0.22 * rnd(I, J) - ((i + j) % 2) * 0.02; return O.clone().copy(tile[k]).multiplyScalar(n); }));
  out.push(cells(12.02, 9.52, 12, 10, 0.012, () => lin(0x4a463e))); for (const s of [-1, 1]) out.push(box(12.2, 0.07, 0.09, 0, 0.022, s * 4.8, 0x8d897f, 0.95), box(0.09, 0.07, 9.7, s * 6.05, 0.022, 0, 0x8d897f, 0.95));
  // the swings: a bar on two pairs of legs, planks on chains
  for (const x of [-5, -2.2]) for (const z of [-3.95, -2.25]) out.push(rod([x, 0, z], [x, 2.24, -3.1], 0.042, RED, 0.5, 0.35, 9), cyl(0.075, 0.09, 0.05, x, 0.05, z, DARK, 0.8, 0, 8)); for (const x of [-5, -2.2]) out.push(rod([x, 1.1, -3.52], [x, 1.1, -2.68], 0.026, RED, 0.5, 0.35, 7));
  out.push(rod([-5.12, 2.24, -3.1], [-2.08, 2.24, -3.1], 0.048, BLUE, 0.5, 0.35, 9));
  for (const x of [-4.3, -2.9]) { const s = []; for (const e of [-0.22, 0.22]) { s.push(rod([x + e, 0.52, -3.1], [x + e, 2.2, -3.1], 0.0105, 0x6e7274, 0.4, 0.8, 5)); for (let k = 0; k < 12; k++) s.push(box(0.03, 0.045, 0.012, x + e, 0.62 + k * 0.135, -3.1, 0x7e8284, 0.4, 0.8, k % 2 ? rot(0, PI / 2) : null)); } for (const z of [-0.09, 0, 0.09]) s.push(box(0.52, 0.03, 0.08, x, 0.5, -3.1 + z, YEL, 0.7)); s.push(box(0.52, 0.02, 0.03, x, 0.475, -3.1, DARK, 0.6, 0.6)); out.push(swing(join(s))); }
  // the tower: four posts with caps, a plank floor, railings, a gable of boards, a ladder, a steel chute with a lip
  for (const x of [1.15, 2.45]) for (const z of [-3.65, -2.35]) out.push(cyl(0.05, 0.05, 2.45, x, 1.225, z, BLUE, 0.5, 0.35, 9), ball(0.07, x, 2.47, z, YEL, 0.5, 0.7));
  for (let k = 0; k < 9; k++) out.push(box(1.34, 0.04, 0.135, 1.8, 1.34, -3.6 + k * 0.15, WOOD, 0.85));
  for (const x of [1.15, 2.45]) { out.push(rod([x, 1.95, -3.65], [x, 1.95, -2.35], 0.028, RED, 0.5, 0.35, 7)); for (let k = 1; k < 8; k++) out.push(rod([x, 1.36, -3.65 + k * 0.1625], [x, 1.95, -3.65 + k * 0.1625], 0.013, k % 2 ? YEL : RED, 0.5, 0.35, 5)); }
  for (const s of [-1, 1]) for (let k = 0; k < 5; k++) out.push(box(0.24, 0.03, 1.72, 1.8 + s * (0.12 + k * 0.205), 3.02 - k * 0.135, -3, s < 0 ? (k % 2 ? RED : 0xa82a1c) : (k % 2 ? YEL : 0xcb981c), 0.75, 0, rot(0, 0, -s * 0.58))); for (const z of [-3.66, -2.34]) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([1.0, 2.46, z, 2.6, 2.46, z, 1.8, 2.98, z], 3)); g.computeVertexNormals(); g.setIndex([0, 1, 2]); out.push(paint(g, WHITE, 0.8)); }
  { // chute: a trough along a curve
    const n = 16, prof = [[-0.31, 0.20], [-0.29, 0.02], [-0.22, 0], [0.22, 0], [0.29, 0.02], [0.31, 0.20]], pos = [], idx = [], C = (t) => { const z = -2.32 + t * 3.0; return [z, 1.36 - 1.12 * (t < 0.08 ? 0 : (t - 0.08) / 0.92 < 0.8 ? ((t - 0.08) / 0.92) / 0.8 : 1) + 0.03 * Math.cos(t * PI)]; };
    for (let i = 0; i <= n; i++) { const [z, y] = C(i / n); for (const [a, b] of prof) pos.push(1.8 + a, y + b, z); } const m = prof.length; for (let i = 0; i < n; i++) for (let k = 0; k < m - 1; k++) { const o = i * m + k; idx.push(o, o + m, o + 1, o + 1, o + m, o + m + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); out.push(paint(g, 0xb4b9bb, 0.22, 0.9));
    for (const s of [-1, 1]) { let p = null; for (let i = 0; i <= 8; i++) { const [z, y] = C(i / 8), q = [1.8 + s * 0.32, y + 0.21, z]; if (p) out.push(rod(p, q, 0.022, RED, 0.5, 0.35, 6)); p = q; } } for (const z of [-0.9, 0.35]) out.push(rod([1.55, 0, z], [1.55, C((z + 2.32) / 3)[1], z], 0.025, BLUE, 0.5, 0.35, 6), rod([2.05, 0, z], [2.05, C((z + 2.32) / 3)[1], z], 0.025, BLUE, 0.5, 0.35, 6));
  }
  for (const x of [1.5, 2.1]) out.push(rod([x, 0, -4.35], [x, 1.95, -3.68], 0.024, RED, 0.5, 0.35, 7)); for (let k = 0; k < 5; k++) out.push(rod([1.5, 0.27 + k * 0.265, -4.26 + k * 0.091], [2.1, 0.27 + k * 0.265, -4.26 + k * 0.091], 0.018, YEL, 0.5, 0.35, 6));
  // the sand: planks with a seat in each corner, a heap with prints, somebody's bucket and moulds under a toadstool
  for (const s of [-1, 1]) for (let k = 0; k < 2; k++) out.push(box(2.62, 0.13, 0.05, -3.4, 0.10 + k * 0.14, 1.6 + s * 1.27, k ? YEL : GRN, 0.8), box(0.05, 0.13, 2.62, -3.4 + s * 1.27, 0.10 + k * 0.14, 1.6, k ? RED : BLUE, 0.8)); for (const a of [-1, 1]) for (const b of [-1, 1]) out.push(box(0.55, 0.035, 0.55, -3.4 + a * 1.08, 0.325, 1.6 + b * 1.08, WOOD, 0.85));
  { const g = new THREE.PlaneGeometry(2.46, 2.46, 22, 22).rotateX(-PI / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, 0.13 + 0.16 * Math.exp(-((x - 0.45) ** 2 + (z + 0.35) ** 2) * 2.4) + 0.05 * (rnd(Math.round(x * 5), Math.round(z * 5)) - 0.5) + 0.03 * Math.sin(x * 7 + z * 4)); } g.computeVertexNormals(); out.push(paint(g.translate(-3.4, 0, 1.6), 0xb89a62, 1)); }
  out.push(cyl(0.11, 0.08, 0.17, -2.75, 0.27, 2.15, 0xc8281c, 0.4), cyl(0.05, 0.06, 0.07, -3.8, 0.2, 2.0, 0x2a7ac8, 0.4, 0, 6), cyl(0.05, 0.06, 0.07, -3.55, 0.2, 2.25, 0xe0b020, 0.4, 0, 5), box(0.05, 0.02, 0.26, -3.1, 0.2, 2.3, 0x2f9a4a, 0.4, 0, rot(0.2, 0.7)));
  out.push(cyl(0.065, 0.085, 2.15, -3.4, 1.075, 1.6, WHITE, 0.7, 0.1, 10)); { const pts = [[1.42, 0], [1.40, 0.05], [1.18, 0.30], [0.75, 0.52], [0.3, 0.63], [0, 0.65]].map((q) => new THREE.Vector2(...q)); out.push(paint(new THREE.LatheGeometry(pts, 20).translate(-3.4, 2.05, 1.6), RED, 0.55, 0.13), paint(new THREE.CylinderGeometry(1.40, 0.10, 0.10, 20, 1, true).translate(-3.4, 2.03, 1.6), 0xd8d2c2, 0.8)); for (let k = 0; k < 11; k++) { const a = k * 2.4, r = 0.35 + 0.8 * rnd(k, 2), y = 2.05 + 0.65 * (1 - (r / 1.42) ** 1.7); out.push(ball(0.11 + 0.06 * rnd(k, 1), -3.4 + Math.sin(a) * r, y - 0.02, 1.6 + Math.cos(a) * r, WHITE, 0.6, 0.35, 8)); } }
  // the arch, the roundabout with handles, two horses on springs, a beam
  for (let i = 0; i < 8; i++) { const a = i / 7 * PI, y = Math.sin(a) * 1.95, z = 2.2 + Math.cos(a) * 1.55; if (y > 0.05) out.push(rod([0.2, y, z], [1.5, y, z], 0.024, [YEL, BLUE][i % 2], 0.5, 0.35, 7)); } for (const x of [0.2, 0.85, 1.5]) { let p = null; for (let i = 0; i <= 14; i++) { const a = i / 14 * PI, q = [x, Math.sin(a) * 1.95, 2.2 + Math.cos(a) * 1.55]; if (p) out.push(rod(p, q, 0.032, x === 0.85 ? BLUE : RED, 0.5, 0.35, 7)); p = q; } }
  for (let k = 0; k < 8; k++) { const g = new THREE.CylinderGeometry(1.02, 1.02, 0.05, 3, 1, false, k * PI / 4, PI / 4 * 0.98); out.push(paint(g.translate(4.2, 0.34, 1.8), k % 2 ? 0xa5743c : YEL, 0.8)); } out.push(cyl(0.12, 0.16, 0.32, 4.2, 0.17, 1.8, DARK, 0.6, 0.5), cyl(0.045, 0.045, 0.62, 4.2, 0.66, 1.8, STEEL, 0.4, 0.8), paint(new THREE.TorusGeometry(0.30, 0.022, 7, 18).rotateX(PI / 2).translate(4.2, 0.98, 1.8), RED, 0.5, 0.35), paint(new THREE.TorusGeometry(0.92, 0.026, 7, 26).rotateX(PI / 2).translate(4.2, 0.92, 1.8), RED, 0.5, 0.35));
  for (let i = 0; i < 6; i++) { const a = i * PI / 3, s = Math.sin(a), c = Math.cos(a); out.push(rod([4.2 + s * 0.92, 0.36, 1.8 + c * 0.92], [4.2 + s * 0.92, 0.92, 1.8 + c * 0.92], 0.02, YEL, 0.5, 0.35), rod([4.2, 0.92, 1.8], [4.2 + s * 0.92, 0.92, 1.8 + c * 0.92], 0.018, YEL, 0.5, 0.35), box(0.3, 0.03, 0.2, 4.2 + s * 0.62, 0.52, 1.8 + c * 0.62, BLUE, 0.6, 0, rot(0, a))); }
  [[-0.9, 3.5, RED, 0.5], [4.9, -2.6, BLUE, -0.7]].forEach(([x, z, c, ry]) => { const s = []; let p = null; for (let i = 0; i <= 30; i++) { const a = i * 0.75, q = [Math.sin(a) * 0.085, 0.05 + i * 0.0115, Math.cos(a) * 0.085]; if (p) s.push(rod(p, q, 0.011, DARK, 0.4, 0.7, 5)); p = q; } for (const e of [-0.09, 0.09]) { const h = new THREE.Shape([[-0.36, 0.42], [-0.30, 0.68], [0.02, 0.60], [0.16, 0.92], [0.36, 0.94], [0.42, 0.80], [0.28, 0.78], [0.30, 0.42]].map((q) => new THREE.Vector2(...q))); s.push(paint(new THREE.ExtrudeGeometry(h, { depth: 0.03, bevelEnabled: false }).translate(0, 0, e - 0.015).rotateY(-PI / 2), c, 0.45)); } s.push(box(0.26, 0.035, 0.26, 0, 0.61, -0.12, YEL, 0.6), rod([-0.2, 0.80, 0.14], [0.2, 0.80, 0.14], 0.014, STEEL, 0.4, 0.8), box(0.3, 0.02, 0.3, 0, 0.42, 0, DARK, 0.7)); out.push(join(s).rotateY(ry).translate(x, 0.03, z)); });
  // benches of slats with cast legs, one with a forgotten jacket; hoops round it all
  for (const x of [-4, 3.6]) { for (let k = 0; k < 4; k++) out.push(box(1.85, 0.035, 0.085, x, 0.455, 4.13 + k * 0.105, k % 2 ? GRN : 0x3a8a4a, 0.75)); for (let k = 0; k < 3; k++) out.push(box(1.85, 0.085, 0.03, x, 0.62 + k * 0.115, 4.525 + k * 0.02, k % 2 ? GRN : 0x3a8a4a, 0.75)); for (const s of [-0.72, 0.72]) out.push(box(0.05, 0.44, 0.06, x + s, 0.22, 4.16, DARK, 0.6, 0.5), box(0.05, 0.92, 0.05, x + s, 0.46, 4.56, DARK, 0.6, 0.5), box(0.05, 0.05, 0.46, x + s, 0.42, 4.34, DARK, 0.6, 0.5)); }
  out.push(box(0.42, 0.05, 0.34, 3.1, 0.50, 4.3, 0x31507a, 0.95, 0, rot(0.05, 0.3)), cyl(0.17, 0.14, 0.5, 4.85, 0.27, 4.25, 0x2f5f3a, 0.6, 0.4, 12), paint(new THREE.TorusGeometry(0.17, 0.018, 5, 14).rotateX(PI / 2).translate(4.85, 0.52, 4.25), 0x2f5f3a, 0.5, 0.4));
  const hoop = (x, z, i, turned) => { const c = [RED, YEL, BLUE, GRN][i % 4], P = (a, y) => (turned ? [x, y, z + a] : [x + a, y, z]); out.push(rod(P(0.08, 0), P(0.08, 0.52), 0.02, c, 0.5, 0.35), rod(P(1.42, 0), P(1.42, 0.52), 0.02, c, 0.5, 0.35)); let p = null; for (let k = 0; k <= 6; k++) { const a = k / 6 * PI, q = P(0.75 - Math.cos(a) * 0.67, 0.52 + Math.sin(a) * 0.12); if (p) out.push(rod(p, q, 0.02, c, 0.5, 0.35)); p = q; } };
  for (let i = 0; i < 8; i++) for (const z of [-4.78, 4.78]) { const x = -6 + i * 1.5; if (z > 0 && Math.abs(x + 0.75) < 1) continue; hoop(x, z, i); } for (let i = 0; i < 6; i++) for (const x of [-6, 6]) hoop(x, -4.75 + i * 1.55, i + 1, true);
  return join(out);
}

export function gazebo() {
  const out = [], R = 1.9, V = (k, r) => { const a = k / 6 * PI * 2; return [Math.sin(a) * r, Math.cos(a) * r]; };
  out.push(paint(new THREE.CylinderGeometry(R + 0.34, R + 0.40, 0.13, 6), 0x918d84, 0.95).translate(0, 0.065, 0)); for (let k = -10; k <= 10; k++) { const x = k * 0.18, h = Math.sqrt(Math.max(0, (R * 0.90) ** 2 - x * x)) * 0.99; if (h > 0.2) out.push(box(0.165, 0.025, h * 2, x, 0.142, 0, k % 3 ? 0x7d5530 : 0x8c6238, 0.9)); }
  for (let i = 0; i < 6; i++) {
    const p = V(i, R), q = V(i + 1, R), m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], a = Math.atan2(m[0], m[1]), W = R - 0.12, part = [];
    out.push(cyl(0.055, 0.065, 2.2, p[0], 1.2, p[1], WOOD, 0.85, 0, 8), cyl(0.085, 0.085, 0.10, p[0], 0.2, p[1], 0x6a4526, 0.85, 0, 8), ball(0.075, p[0], 2.3, p[1], 0x6a4526, 0.8, 0.8));
    part.push(box(W, 0.09, 0.07, 0, 2.22, 0, 0x6f4a28, 0.85));
    for (const s of [-1, 1]) part.push(rod([s * W * 0.48, 1.9, 0], [s * W * 0.28, 2.2, 0], 0.028, 0x6f4a28, 0.85));
    if (i) {   // a side: rails, a lattice, a bench behind it
      part.push(box(W, 0.06, 0.05, 0, 0.92, 0, 0x7a5230, 0.85), box(W, 0.05, 0.05, 0, 0.30, 0, 0x7a5230, 0.85)); for (let k = 0; k <= 9; k++) { const x = -W / 2 + k * W / 9; for (const s of [-1, 1]) { const x1 = x + s * 0.58; if (Math.abs(x1) <= W / 2 + 0.02) part.push(rod([x, 0.32, s * 0.012], [x1, 0.90, s * 0.012], 0.011, 0x9a6d3c, 0.85, 0, 4)); } }
      for (let k = 0; k < 3; k++) part.push(box(W - 0.16 - k * 0.09, 0.035, 0.105, 0, 0.475, -0.10 - k * 0.115, k % 2 ? WOOD : 0x966a38, 0.8)); for (const s of [-0.6, 0.6]) part.push(box(0.05, 0.34, 0.28, s, 0.30, -0.2, 0x5a3c22, 0.85));
    }
    out.push(join(part).rotateY(a).translate(m[0], 0, m[1]));
    // the roof: rows of shingles, each over the lower one
    const n = 7; for (let k = 0; k < n; k++) { const r0 = (R + 0.62) * (1 - k / n), r1 = (R + 0.62) * (1 - (k + 1.25) / n), y0 = 2.30 + k * 0.155, y1 = y0 + 0.155 * 1.25 - 0.03, c = Math.max(1, Math.round((n - k) * 0.9)); for (let e = 0; e < c; e++) { const t0 = e / c, t1 = (e + 0.97) / c, L = (r, t) => { const A = V(i, Math.max(0, r)), B = V(i + 1, Math.max(0, r)); return [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t]; }, [a0, a1, b0, b1] = [L(r0, t0), L(r0, t1), L(r1, t0), L(r1, t1)], g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([a0[0], y0 + 0.02, a0[1], a1[0], y0 + 0.02, a1[1], b1[0], y1, b1[1], b0[0], y1, b0[1]], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.computeVertexNormals(); out.push(paint(g, [0x245c34, 0x2b6a3c, 0x1f5230, 0x347445][Math.floor(rnd(i * 9 + k, e) * 4)], 0.7, 0.13)); } }
    out.push(rod([...[V(i, R + 0.6)].map(([x, z]) => [x, 2.33, z])[0]], [0, 3.42, 0], 0.032, 0x1c4426, 0.7));
  }
  out.push(cyl(0.02, 0.09, 0.3, 0, 3.5, 0, 0xb8902c, 0.4, 0.5, 8), ball(0.06, 0, 3.68, 0, 0xc8a030, 0.35));
  // the table: oilcloth in checks, a teapot, bowls, bread, a game of draughts
  out.push(cyl(0.06, 0.08, 0.72, 0, 0.5, 0, 0x4a3420, 0.8, 0, 8), box(1.22, 0.045, 0.86, 0, 0.86, 0, WOOD, 0.8), cells(1.14, 0.80, 16, 12, 0.8845, (x, z, i, j) => lin((i + j) % 2 ? 0xc4503c : (i % 2 ? 0xe6dccb : 0xf0eadc)), 0.4));
  out.push(cells(0.34, 0.34, 8, 8, 0.8975, (x, z, i, j) => lin((i + j) % 2 ? 0x2a1c12 : 0xd8bf90), 0.6).translate(-0.28, 0, 0.05), box(0.37, 0.012, 0.37, -0.28, 0.890, 0.05, 0x5a3a20, 0.7)); for (let k = 0; k < 11; k++) out.push(cyl(0.015, 0.015, 0.01, -0.28 + (Math.floor(rnd(k, 3) * 8) - 3.5) * 0.0425, 0.904, 0.05 + (Math.floor(rnd(3, k) * 8) - 3.5) * 0.0425, k % 2 ? 0x15100c : 0xeae2d0, 0.5, 0, 8));
  out.push(ball(0.075, 0.22, 0.955, -0.12, 0xf0ece0, 0.25, 0.85, 12), cyl(0.012, 0.03, 0.05, 0.22, 1.03, -0.12, 0x2a5a9a, 0.3, 0, 8), rod([0.28, 0.94, -0.12], [0.36, 1.0, -0.12], 0.011, 0xf0ece0, 0.25)); for (const [x, z] of [[0.38, 0.12], [0.08, 0.26], [0.42, -0.26], [-0.45, -0.28]]) out.push(cyl(0.045, 0.024, 0.045, x, 0.91, z, 0x2f62a8, 0.25, 0, 10), cyl(0.037, 0.037, 0.004, x, 0.928, z, 0x7a3a12, 0.2, 0, 10)); out.push(cyl(0.12, 0.11, 0.035, 0.12, 0.905, 0.02, 0xb47a34, 0.9, 0, 12), cyl(0.05, 0.05, 0.02, 0.12, 0.922, 0.02, 0x8a5420, 0.9, 0, 10));
  return join(out);
}

export function lines() {
  const out = [], z3 = [-0.8, 0, 0.8], sag = (x) => 2.05 - 0.07 * (1 - (x / 3) ** 2);
  for (const x of [-3, 3]) { out.push(rod([x, 0, 0], [x, 2.12, 0], 0.045, GRN, 0.55, 0.35, 9), rod([x, 2.06, -0.95], [x, 2.06, 0.95], 0.032, GRN, 0.55, 0.35, 8), cyl(0.12, 0.16, 0.06, x, 0.03, 0, 0x8a867c, 0.95), rod([x, 1.7, 0], [x, 2.04, -0.5], 0.018, GRN, 0.55, 0.35), rod([x, 1.7, 0], [x, 2.04, 0.5], 0.018, GRN, 0.55, 0.35)); for (const z of z3) { let p = null; for (let k = 0; k <= 8; k++) { const X = -3 + k * 0.75, q = [X, sag(X), z]; if (p && x > 0) out.push(rod(p, q, 0.005, 0xc8ccd0, 0.5, 0.2, 4)); p = q; } } }
  const one = (hex, k = 0.12) => { const c = lin(hex); return (u, v, i, j) => O.clone().copy(c).multiplyScalar(1 - k * rnd(i, j)); }, white = one(0xe8e6de, 0.05);
  const stripes = (a, b, n) => { const A = lin(a), B = lin(b); return (u, v) => (Math.floor(v * n) % 2 ? A : B); }, dots = (a, b) => { const A = lin(a), B = lin(b); return (u, v) => { const x = u * 9, y = v * 9, o = Math.floor(y) % 2 * 0.5; return Math.hypot((x + o) % 1 - 0.5, y % 1 - 0.5) < 0.26 ? B : A; }; }, check = (a, b, c, n) => (u, v) => { const i = Math.floor(u * n) % 2, j = Math.floor(v * n) % 2; return lin(i && j ? a : i || j ? b : c); };
  const shirt = (u, v) => (v < 0.72 || (v < 0.98 && true)) && (Math.abs(u - 0.5) < 0.27 || (v > 0.60 && v < 0.92 && Math.abs(u - 0.5) < 0.5)) && !(v > 0.94 && Math.abs(u - 0.5) < 0.09), jeans = (u, v) => v < 0.28 || Math.abs(u - 0.5) > 0.05, sock = (u, v) => u % 0.25 < 0.12 && (v < 0.72 || u % 0.25 < 0.17);
  const hang = (w, h, nx, ny, x, z, f, keep) => { const t = sag(x) - 0.005; out.push(sheet(w, h, nx, ny, x, t, z, f, keep)); for (const e of [-0.42, 0.42]) out.push(box(0.014, 0.07, 0.024, x + e * w, t + 0.005, z, pick([0xd8a020, 0xc83020, 0x2a7ac8, 0xc8a878], x + e), 0.6)); };
  hang(1.55, 1.25, 18, 10, -1.75, -0.8, dots(0xe6e2d8, 0x6a8fc0)); hang(1.45, 1.2, 16, 14, 0.15, -0.8, white); hang(0.62, 1.05, 10, 12, 1.45, -0.8, one(0x27406a), jeans); hang(0.55, 0.95, 10, 10, 2.25, -0.8, one(0x3a3c40), jeans);
  hang(0.8, 0.74, 22, 16, -2.2, 0, stripes(0xe8e6de, 0x2a5a9a, 11), shirt); hang(0.8, 0.74, 22, 16, -1.2, 0, one(0xb83024), shirt); hang(0.8, 0.74, 22, 16, -0.2, 0, check(0x7a2018, 0xb84030, 0xe0d8c8, 12), shirt); hang(0.9, 0.34, 34, 10, 0.95, 0, one(0x50565c), sock); hang(0.5, 0.9, 8, 12, 2.0, 0, stripes(0xe0c040, 0xf0ead8, 9));
  hang(1.6, 1.15, 16, 12, -1.9, 0.8, check(0x3f7f5a, 0x8fb89a, 0xe8ece0, 10)); hang(0.7, 0.55, 10, 8, -0.35, 0.8, stripes(0xc06a8a, 0xf0e4e8, 7)); hang(0.7, 0.55, 10, 8, 0.55, 0.8, one(0xe0a040)); hang(0.62, 1.05, 10, 12, 1.5, 0.8, one(0x5a4a38), jeans);
  // a frame for beating carpets, with a felt rug and a runner on it, the beater, a basin with a sheet
  for (const x of [-1.25, 1.25]) out.push(rod([x, 0, 2.8], [x, 1.72, 2.8], 0.045, BLUE, 0.55, 0.35, 9), rod([x, 0, 2.45], [x, 0.7, 2.8], 0.026, BLUE, 0.55, 0.35), rod([x, 0, 3.15], [x, 0.7, 2.8], 0.026, BLUE, 0.55, 0.35)); for (const y of [1.72, 1.0]) out.push(rod([-1.25, y, 2.8], [1.25, y, 2.8], 0.042, BLUE, 0.55, 0.35, 9));
  { const A = lin(0x8a1c16), B = lin(0xd8b46a), C = lin(0x241a16), f = (u, v) => shyrdak(u, v, A, B, C); out.push(sheet(1.65, 1.1, 66, 44, 0.12, 1.77, 2.865, f, null, false, 0.012)); const back = sheet(1.65, 0.5, 8, 4, 0.12, 1.77, 2.745, () => lin(0x5a463a), null, false, 0.012); out.push(back, box(1.65, 0.012, 0.13, 0.12, 1.772, 2.805, 0x8a1c16, 0.95)); }
  out.push(cyl(0.27, 0.2, 0.17, 1.9, 0.085, 2.2, 0x4a8ac0, 0.4, 0.13, 16), ball(0.2, 1.9, 0.17, 2.2, 0xe8e6de, 0.9, 0.5, 9), ball(0.12, 2.0, 0.21, 2.28, 0xb8c8d8, 0.9, 0.6, 8));
  return join(out);
}

export function bins() {
  const out = [], wave = (w, h, x, y, z, hex, ry = 0) => { const n = Math.round(w / 0.055), g = new THREE.PlaneGeometry(w, h, n, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, (Math.round((p.getX(i) + w / 2) / w * n) % 4 < 2 ? 0.022 : -0.022)); const f = g.toNonIndexed(); f.computeVertexNormals(); paint(f, hex, 0.5, 0.35); if (ry) f.rotateY(ry); return f.translate(x, y, z); };
  // a slab with cracks and spills, a fence of ribbed sheet on posts
  const slab = cells(5.1, 2.5, 34, 17, 0.082, (x, z, i, j) => { const spill = Math.max(0, 1 - Math.hypot((x - 0.3) / 1.6, (z - 0.55) / 0.55)); return lin(0x86827a).multiplyScalar((0.80 + 0.22 * rnd(i, j)) * (1 - 0.55 * spill * (0.6 + 0.4 * rnd(j, i)))); }); out.push(slab, box(5.1, 0.08, 2.5, 0, 0.04, 0, 0x7d796f, 0.95));
  out.push(wave(5.0, 1.45, 0, 0.92, -1.15, 0x3f6a4c), wave(2.2, 1.45, -2.5, 0.92, -0.05, 0x3f6a4c, PI / 2), wave(2.2, 1.45, 2.5, 0.92, -0.05, 0x3f6a4c, PI / 2)); for (const x of [-2.5, -0.83, 0.83, 2.5]) out.push(box(0.06, 1.72, 0.06, x, 0.86, -1.19, 0x4b4f52, 0.6, 0.5)); for (const s of [-2.5, 2.5]) out.push(box(0.06, 1.72, 0.06, s, 0.86, 1.05, 0x4b4f52, 0.6, 0.5), box(0.05, 0.05, 2.2, s, 1.67, -0.05, 0x4b4f52, 0.6, 0.5)); out.push(box(5.06, 0.05, 0.05, 0, 1.67, -1.17, 0x4b4f52, 0.6, 0.5));
  // two containers: slanting walls with ribs, a rim, pockets for the fork, wheels; one open and more than full
  const can = (x, hex, open, s) => { const q = [], g = new THREE.CylinderGeometry(0.84, 0.70, 0.96, 4, 1, true, PI / 4).toNonIndexed(); g.computeVertexNormals(); g.scale(1.04, 1, 0.86); q.push(paint(g.translate(0, 0.74, 0), hex, 0.5, 0.35), box(1.0, 0.03, 0.8, 0, 0.27, 0, hex, 0.6, 0.35)); for (const z of [-1, 1]) for (let k = -2; k <= 2; k++) q.push(box(0.05, 0.86, 0.045, k * 0.22, 0.74, z * 0.475, hex, 0.5, 0.35, rot(z * 0.09))); for (const z of [-1, 1]) q.push(box(1.32, 0.07, 0.06, 0, 1.22, z * 0.515, hex, 0.5, 0.35)); for (const e of [-1, 1]) q.push(box(0.06, 0.07, 1.06, e * 0.63, 1.22, 0, hex, 0.5, 0.35), rod([e * 0.66, 1.08, -0.2], [e * 0.66, 1.08, 0.2], 0.02, DARK, 0.5, 0.6)); for (const a of [-0.42, 0.42]) for (const b of [-0.32, 0.32]) q.push(paint(new THREE.CylinderGeometry(0.085, 0.085, 0.05, 12).rotateZ(PI / 2).translate(a, 0.17, b), 0x17181a, 0.9), box(0.03, 0.12, 0.09, a + 0.04, 0.22, b, STEEL, 0.5, 0.7));
    if (!open) for (const e of [-1, 1]) q.push(box(0.64, 0.035, 1.06, e * 0.325, 1.29, 0, DARK, 0.55, 0, rot(0, 0, -e * 0.10)), rod([e * 0.2, 1.33, 0.40], [e * 0.45, 1.31, 0.40], 0.012, STEEL, 0.5, 0.7)); else { q.push(box(1.28, 0.035, 0.6, 0, 1.52, -0.62, DARK, 0.55, 0, rot(-1.2))); for (let k = 0; k < 13; k++) q.push(ball(0.15 + 0.12 * rnd(k, s), (rnd(s, k) - 0.5) * 0.95, 1.16 + 0.24 * rnd(k, 5), (rnd(k, 8) - 0.5) * 0.7, pick([0x17181a, 0x1d2024, 0xd6d8d8, 0x2a5a9a, 0x17181a], k + s), 0.35, 0.8, 8)); q.push(box(0.4, 0.3, 0.03, 0.25, 1.42, 0.1, 0x9a7446, 0.95, 0, rot(-0.5, 0.4, 0.3))); } return join(q).translate(x, 0.02, -0.38); };
  out.push(can(-1.62, 0x2f6e3c, false, 1), can(-0.12, 0x2f6e3c, true, 2));
  // a cage for plastic bottles
  { const X = 1.55, Z = -0.4, W = 0.72, D = 0.52, H = 1.5; for (const a of [-1, 1]) for (const b of [-1, 1]) out.push(rod([X + a * W, 0.08, Z + b * D], [X + a * W, H, Z + b * D], 0.022, BLUE, 0.5, 0.35)); for (const y of [0.12, 0.8, H]) { for (const b of [-1, 1]) out.push(rod([X - W, y, Z + b * D], [X + W, y, Z + b * D], 0.018, BLUE, 0.5, 0.35)); for (const a of [-1, 1]) out.push(rod([X + a * W, y, Z - D], [X + a * W, y, Z + D], 0.018, BLUE, 0.5, 0.35)); } for (let k = 1; k < 12; k++) { const x = X - W + k * W * 2 / 12; out.push(rod([x, 0.1, Z + D], [x, H, Z + D], 0.004, 0xa8acb0, 0.4, 0.7, 3)); } for (let k = 1; k < 11; k++) { const y = 0.1 + k * 0.127; out.push(rod([X - W, y, Z + D], [X + W, y, Z + D], 0.004, 0xa8acb0, 0.4, 0.7, 3)); for (const a of [-1, 1]) out.push(rod([X + a * W, y, Z - D], [X + a * W, y, Z + D], 0.004, 0xa8acb0, 0.4, 0.7, 3)); }
    for (let k = 0; k < 74; k++) { const y = 0.16 + 0.78 * rnd(k, 1) ** 1.2, g = new THREE.CylinderGeometry(0.035, 0.045, 0.24, 6).applyMatrix4(rot(rnd(k, 2) * 6, rnd(k, 3) * 6, rnd(k, 4) * 6)); out.push(paint(g.translate(X + (rnd(k, 5) - 0.5) * W * 1.75, y, Z + (rnd(k, 6) - 0.5) * D * 1.7), pick([0xb8d0d8, 0xc8dce0, 0x3f8a4c, 0xa8c4d0, 0x7a4a20, 0x2f7ab0], k), 0.12)); } out.push(box(0.9, 0.2, 0.012, X, 1.26, Z + D + 0.02, YEL, 0.6, 0.13)); }
  // what did not go in: bags by the side, boxes, an old window, a tyre
  for (const [x, z, r, c] of [[-2.15, 0.55, 0.26, 0x17181a], [-1.8, 0.72, 0.2, 0x1d2024], [-0.75, 0.62, 0.24, 0xc8cccc], [0.6, 0.8, 0.22, 0x17181a]]) out.push(ball(r, x, 0.06 + r * 0.72, z, c, 0.32, 0.85, 9), ball(r * 0.3, x + 0.03, 0.06 + r * 1.55, z, c, 0.4, 0.9, 6)); out.push(box(0.52, 0.36, 0.4, 0.15, 0.26, 0.68, 0x9a7446, 0.95, 0, rot(0, 0.4)), box(0.44, 0.03, 0.32, -0.3, 0.10, 0.95, 0xa8824e, 0.95, 0, rot(0, -0.6)));
  { const w = [box(0.06, 1.3, 0.05, -0.42, 0, 0, WHITE, 0.8), box(0.06, 1.3, 0.05, 0.42, 0, 0, WHITE, 0.8), box(0.05, 1.3, 0.05, 0, 0, 0, WHITE, 0.8), box(0.9, 0.06, 0.05, 0, 0.62, 0, WHITE, 0.8), box(0.9, 0.06, 0.05, 0, -0.62, 0, WHITE, 0.8), box(0.9, 0.05, 0.05, 0, 0.2, 0, WHITE, 0.8)]; out.push(join(w).applyMatrix4(rot(0, 0, 0.16)).rotateY(-PI / 2 + 0.1).translate(2.36, 0.76, 0.55)); }
  out.push(paint(new THREE.TorusGeometry(0.24, 0.085, 8, 18).rotateX(PI / 2).translate(2.0, 0.165, 0.95), 0x17181a, 0.9), box(0.62, 0.34, 0.014, -1.6, 1.38, -1.115, WHITE, 0.6, 0.13));
  return join(out);
}

// the boarded pitch: turf worn to the ground before the goals, boards with ribs, goals with nets, boards for basketball
export function court() {
  const out = [], X = 11, Z = 6, L = [lin(0x3d6a30), lin(0x44743a), lin(0x6e6040)];
  const line = (x, z) => Math.abs(Math.abs(x) - X + 0.3) < 0.09 || Math.abs(x) < 0.09 || Math.abs(Math.abs(z) - Z + 0.3) < 0.09 || Math.abs(Math.hypot(x, z) - 1.8) < 0.1 || (Math.abs(x) > X - 3.2 && Math.abs(Math.hypot(Math.abs(x) - X + 0.3, z) - 2.6) < 0.09);
  out.push(cells(X * 2, Z * 2, 176, 96, 0.03, (x, z, i, j) => { const worn = Math.max(1 - Math.hypot((Math.abs(x) - X + 1.2) / 2.6, z / 2.1), 0.8 - Math.hypot(x / 2.2, z / 1.6)) + 0.35 * (rnd(i >> 2, j >> 2) - 0.5), n = 0.84 + 0.24 * rnd(i, j); return line(x, z) && worn < 0.62 ? lin(0xd8d8ce).multiplyScalar(n) : O.clone().copy(L[Math.floor((x + X) / 1.375) % 2]).lerp(L[2], Math.min(0.85, Math.max(0, worn - 0.15) * 1.5)).multiplyScalar(n); }));
  const post = (x, z) => out.push(rod([x, 0, z], [x, 3, z], 0.04, BLUE, 0.5, 0.35, 8), ball(0.05, x, 3, z, BLUE, 0.5)), board = (x, z, w, turned) => { const q = [box(w, 0.95, 0.03, 0, 0.52, 0, BLUE, 0.5, 0.35), box(w, 0.06, 0.075, 0, 1.0, 0, 0x1f4a80, 0.5, 0.35), box(w, 0.06, 0.06, 0, 0.08, 0, 0x1f4a80, 0.5, 0.35), box(0.05, 0.92, 0.06, 0, 0.52, 0, 0x1f4a80, 0.5, 0.35)]; const g = join(q); if (turned) g.rotateY(PI / 2); out.push(g.translate(x, 0, z)); };
  for (let k = 0; k <= 8; k++) for (const s of [-1, 1]) { const x = -X + k * 2.75; post(x, s * Z); if (k < 8 && !(s > 0 && x > -1 && x < 2)) board(x + 1.375, s * Z, 2.68, false); }
  for (const s of [-1, 1]) for (let k = 0; k < 4; k++) { post(s * X, -Z + k * 3); board(s * X, -Z + k * 3 + 1.5, 2.92, true); }
  for (let y = 1.35; y <= 3.01; y += 0.33) for (const s of [-1, 1]) out.push(rod([-X, y, s * Z], [X, y, s * Z], y > 2.9 ? 0.022 : 0.006, STEEL, 0.4, 0.7, 4), rod([s * X, y, -Z], [s * X, y, Z], y > 2.9 ? 0.022 : 0.006, STEEL, 0.4, 0.7, 4));
  for (const s of [-1, 1]) { const x = s * (X - 0.5), b = s * (X - 0.12);
    for (const z of [-1.5, 1.5]) out.push(rod([x, 0, z], [x, 2, z], 0.05, WHITE, 0.5, 0.2, 9), rod([b, 0, z], [b, 1.5, z], 0.02, STEEL, 0.4, 0.7), rod([x, 2, z], [b, 1.5, z], 0.02, STEEL, 0.4, 0.7)); out.push(rod([x, 2, -1.5], [x, 2, 1.5], 0.05, WHITE, 0.5, 0.2, 9));
    for (let k = 1; k < 16; k++) out.push(rod([b, 0, -1.5 + k * 0.1875], [b, 1.5, -1.5 + k * 0.1875], 0.004, WHITE, 0.9, 0, 3), rod([b, 1.5, -1.5 + k * 0.1875], [x, 2, -1.5 + k * 0.1875], 0.004, WHITE, 0.9, 0, 3)); for (let k = 0; k < 8; k++) out.push(rod([b, 0.05 + k * 0.19, -1.5], [b, 0.05 + k * 0.19, 1.5], 0.004, WHITE, 0.9, 0, 3));
    out.push(rod([b, 0, 0], [b, 3.6, 0], 0.055, STEEL, 0.45, 0.6, 9), rod([b, 3.2, 0], [s * (X - 0.55), 3.3, 0], 0.03, STEEL, 0.45, 0.6), box(0.04, 0.95, 1.5, s * (X - 0.58), 3.3, 0, WHITE, 0.4)); for (const [w, h, y] of [[0.62, 0.05, 3.02], [0.62, 0.05, 3.45]]) out.push(box(0.012, h, w, s * (X - 0.605), y, 0, RED, 0.5)); for (const z of [-0.29, 0.29]) out.push(box(0.012, 0.45, 0.05, s * (X - 0.605), 3.235, z, RED, 0.5));
    out.push(paint(new THREE.TorusGeometry(0.23, 0.014, 6, 18).rotateX(PI / 2).translate(s * (X - 0.86), 3.0, 0), RED, 0.4, 0.4)); for (let k = 0; k < 10; k++) { const a = k * PI / 5, e = a + PI / 5; out.push(rod([s * (X - 0.86) + Math.sin(a) * 0.23, 3.0, Math.cos(a) * 0.23], [s * (X - 0.86) + Math.sin(e) * 0.13, 2.6, Math.cos(e) * 0.13], 0.004, WHITE, 0.9, 0, 3), rod([s * (X - 0.86) + Math.sin(e) * 0.23, 3.0, Math.cos(e) * 0.23], [s * (X - 0.86) + Math.sin(a) * 0.13, 2.6, Math.cos(a) * 0.13], 0.004, WHITE, 0.9, 0, 3)); } }
  return join(out);
}
