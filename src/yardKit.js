import * as THREE from 'three';
import { Mesher, COL } from './detailKit.js';

// Close-up courtyard equipment (yards.js draws the plain version further away). Same footprints as there: collisions agree.
const I4 = new THREE.Matrix4();
const M0 = (n = 4096) => new Mesher(n).frame(I4);
const RED = COL.red, BLU = COL.blue, YEL = COL.yellow, GRN = COL.green, SAND = [0.50, 0.40, 0.24], EARTH = [0.235, 0.185, 0.125];
const plank = (M, c, x0, x1, y0, y1, z0, z1, k) => M.paint(c, 0, 0.78 + ((k * 37) % 11) / 25).box(x0, x1, y0, y1, z0, z1);
const heap = (M, col, x, y, z, r, h, n = 16) => {      // low mound
  M.paint(col, 0); const f = M.n; M.v(x, y + h, z, 0, 1, 0);
  for (const k of [0.45, 1]) for (let i = 0; i <= n; i++) { const a = (i / n) * 6.2832, q = r * k * (1 + 0.13 * Math.sin(a * 3 + x) + 0.07 * Math.sin(a * 7)); M.v(x + Math.cos(a) * q, y + h * (1 - k * k) * (0.9 + 0.2 * Math.sin(a * 5)), z + Math.sin(a) * q, Math.cos(a) * 0.5 * k, 1, Math.sin(a) * 0.5 * k); }
  for (let i = 0; i < n; i++) { const a = f + 1 + i, b = a + n + 1; M.t(f, a, a + 1); M.t(a, b, b + 1); M.t(a, b + 1, a + 1); }
};
const seat = (M, x, z, c, s) => {                      // bench with a back, z towards the middle of the yard
  M.paint(COL.iron, 1); for (const k of [-0.72, 0.72]) M.tube([[x + k, 0, z], [x + k, 0.42, z], [x + k, 0.42, z + s * 0.36], [x + k, 0, z + s * 0.36]], 0.022, 6, 0.05).tube([[x + k, 0.42, z], [x + k, 0.86, z - s * 0.12]], 0.02, 6);
  for (let k = 0; k < 3; k++) plank(M, c, x - 0.95, x + 0.95, 0.44, 0.475, z + s * (k * 0.13) - 0.055 + s * 0.05, z + s * (k * 0.13) + 0.055 + s * 0.05, k + 1);
  for (let k = 0; k < 2; k++) plank(M, c, x - 0.95, x + 0.95, 0.58 + k * 0.16, 0.69 + k * 0.16, z - s * (0.06 + k * 0.03) - 0.015, z - s * (0.06 + k * 0.03) + 0.015, k + 5);
};

export function playgroundNear() {
  const M = M0(16000), T = (c, p, r = 0.042, b = 0, n = 9) => M.paint(c, 1).tube(p, r, n, b);
  M.paint(EARTH, 0).box(-6, 6, -0.05, 0.022, -4.75, 4.75, 'd');
  M.paint(COL.conc, 0); for (const z of [-4.8, 4.72]) for (let i = 0; i < 12; i++) M.paint(COL.conc, 0, 0.8 + ((i * 7) % 5) * 0.07).box(-6 + i, -5.015 + i, -0.05, 0.075, z, z + 0.08, 'd');
  for (const x of [-6.05, 5.97]) for (let i = 0; i < 9; i++) M.paint(COL.conc, 0, 0.8 + ((i * 3) % 5) * 0.07).box(x, x + 0.08, -0.05, 0.075, -4.7 + i * 1.04, -3.68 + i * 1.04, 'd');
  // swing: welded pipe, chains, rubber seats, hollows under the feet
  for (const x of [-5, -2.2]) { T(RED, [[x, 0, -3.95], [x, 2.25, -3.1], [x, 0, -2.25]], 0.045, 0.12, 10); T(RED, [[x, 0.8, -3.65], [x, 0.8, -2.55]], 0.025); }
  T(BLU, [[-5.12, 2.22, -3.1], [-2.08, 2.22, -3.1]], 0.05, 0, 10);
  [[-4.3, 0.12, 0], [-2.9, -0.05, 1]].forEach(([x, lean, k]) => {
    for (const s of [-0.22, 0.22]) { M.paint(COL.steel, 4); for (let i = 0; i < 17; i++) { const a = i / 17, b = (i + 1) / 17, y = (q) => 2.2 - q * 1.68, z = (q) => -3.1 + lean * q; if (i & 1) M.box(x + s - 0.004, x + s + 0.004, y(b), y(a), z(a) - 0.013, z(a) + 0.013); else M.box(x + s - 0.013, x + s + 0.013, y(b), y(a), z(a) - 0.004, z(a) + 0.004); } M.paint(COL.iron, 1).disc(x + s, 2.22, -3.03, 0.03, 8); }
    M.paint(k ? COL.tyre : YEL, k ? 3 : 0).box(x - 0.27, x + 0.27, 0.5, 0.53, -3.1 + lean - 0.12, -3.1 + lean + 0.12);
    heap(M, [0.17, 0.13, 0.085], x, 0.026, -3.0, 0.42, 0.012, 12);
  });
  // slide: a bent polished sheet between pipe rails, planked deck, tin roof
  for (const [x, z] of [[1.2, -3.6], [2.4, -3.6], [1.2, -2.4], [2.4, -2.4]]) T(BLU, [[x, 0, z], [x, 2.55, z]], 0.045);
  for (let i = 0; i < 9; i++) plank(M, COL.wood, 1.17, 2.43, 1.33, 1.37, -3.62 + i * 0.138, -3.5 + i * 0.138, i);
  for (const y of [1.75, 2.1]) for (const x of [1.2, 2.4]) T(YEL, [[x, y, -3.6], [x, y, -2.4]], 0.02, 0, 7);
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) { const a = -3.95 + i * 0.32, u = [1.8, 3.05], e = [1.8 + s * 0.95, 2.5], c = i % 2 ? RED : YEL; M.paint(c, 1).quad([[u[0], u[1], a], [e[0], e[1], a], [e[0], e[1], a + 0.31], [u[0], u[1], a + 0.31]], [s * 0.5, 0.85, 0]); }
  { const P = []; for (let i = 0; i <= 12; i++) { const t = i / 12, e = t < 0.08 ? 0 : t > 0.86 ? 1 : (t - 0.08) / 0.78; P.push([1.38 - 1.16 * (e * e * (3 - 2 * e) * 0.35 + e * 0.65), -2.42 + t * 2.95]); }
    for (let i = 0; i < 12; i++) { const [a, b] = [P[i], P[i + 1]], dy = b[0] - a[0], dz = b[1] - a[1]; M.paint([0.62, 0.64, 0.66], 4).quad([[1.5, a[0], a[1]], [2.1, a[0], a[1]], [2.1, b[0], b[1]], [1.5, b[0], b[1]]], [0, dz, -dy]);
      for (const x of [1.5, 2.1]) M.paint(RED, 1).quad([[x, a[0], a[1]], [x, a[0] + 0.17, a[1]], [x, b[0] + 0.17, b[1]], [x, b[0], b[1]]], [x < 1.8 ? -1 : 1, 0, 0]); }
    for (const x of [1.5, 2.1]) T(RED, P.map(([y, z]) => [x, y + 0.18, z]), 0.018, 0, 6); T(COL.iron, [[1.55, 0, -0.35], [1.55, P[8][0], -0.35], [2.05, P[8][0], -0.35], [2.05, 0, -0.35]], 0.025, 0, 6); heap(M, SAND, 1.8, 0.026, 0.9, 0.75, 0.05); }
  for (const x of [1.45, 2.15]) T(BLU, [[x, 0, -4.35], [x, 1.4, -3.65], [x, 2.05, -3.62]], 0.024, 0.08, 7); for (let i = 1; i < 6; i++) T(YEL, [[1.45, i * 0.24, -4.35 + i * 0.12], [2.15, i * 0.24, -4.35 + i * 0.12]], 0.017, 0, 6);
  // sandbox under the mushroom, toys forgotten in it
  for (const s of [-1, 1]) for (let k = 0; k < 2; k++) { plank(M, GRN, -4.72, -2.08, k * 0.15, 0.14 + k * 0.15, 1.6 + s * 1.25 - 0.02, 1.6 + s * 1.25 + 0.02, k + (s > 0 ? 3 : 0)); plank(M, YEL, -3.4 + s * 1.25 - 0.02, -3.4 + s * 1.25 + 0.02, k * 0.15, 0.14 + k * 0.15, 0.36, 2.84, k + 6); }
  for (const s of [-1, 1]) plank(M, RED, -4.75, -2.05, 0.3, 0.33, 1.6 + s * 1.25 - 0.1, 1.6 + s * 1.25 + 0.1, 4);
  M.paint(SAND, 0).box(-4.62, -2.18, 0, 0.15, 0.38, 2.82, 'dlrfb'); heap(M, SAND, -3.9, 0.156, 1.1, 0.55, 0.16); heap(M, SAND, -2.8, 0.156, 2.2, 0.45, 0.11);
  T(COL.white, [[-3.4, 0, 1.6], [-3.4, 2.15, 1.6]], 0.07, 0, 12);
  { const n = 18, f = M.n; M.paint(RED, 1); M.v(-3.4, 2.72, 1.6, 0, 1, 0); for (const [r, y] of [[0.7, 2.5], [1.2, 2.2], [1.35, 2.02]]) for (let i = 0; i <= n; i++) { const a = (i / n) * 6.2832; M.v(-3.4 + Math.cos(a) * r, y, 1.6 + Math.sin(a) * r, Math.cos(a) * 0.6, 0.8, Math.sin(a) * 0.6); }
    for (let i = 0; i < n; i++) { M.t(f, f + 1 + i, f + 2 + i); for (let k = 0; k < 2; k++) { const a = f + 1 + i + k * (n + 1), b = a + n + 1; M.t(a, b, b + 1); M.t(a, b + 1, a + 1); } }
    M.paint(COL.white, 0); for (let i = 0; i < 9; i++) { const a = i * 2.4, r = 0.35 + (i % 3) * 0.32, y = 2.72 - r * 0.33 - r * r * 0.1 + 0.02, o = M.n, w = 0.11; M.v(-3.4 + Math.cos(a) * r, y + 0.015, 1.6 + Math.sin(a) * r, 0, 1, 0); for (let s = 0; s <= 8; s++) { const g = s * 0.7854; const R = r + Math.cos(g) * w; M.v(-3.4 + Math.cos(a) * R - Math.sin(a) * Math.sin(g) * w, 2.735 - R * 0.33 - R * R * 0.1, 1.6 + Math.sin(a) * R + Math.cos(a) * Math.sin(g) * w, Math.cos(a) * 0.4, 1, Math.sin(a) * 0.4); } for (let s = 0; s < 8; s++) M.t(o, o + 1 + s, o + 2 + s); } }
  M.paint(COL.basin, 3).tube([[-2.9, 0.15, 1.2], [-2.9, 0.32, 1.2]], 0.075, 10); M.paint(YEL, 3).box(-3.7, -3.5, 0.17, 0.24, 2.3, 2.4).box(-3.62, -3.52, 0.24, 0.3, 2.31, 2.39);
  // climbing arch, carousel, benches
  const arc = (x) => { const P = []; for (let i = 0; i <= 14; i++) { const a = (i / 14) * Math.PI; P.push([x, Math.sin(a) * 1.9, 2.2 + Math.cos(a) * 1.5]); } return P; };
  for (const x of [0.2, 1.5]) T(RED, arc(x), 0.036); for (let i = 1; i < 10; i++) { const a = (i / 10) * Math.PI; T([YEL, BLU, GRN][i % 3], [[0.2, Math.sin(a) * 1.9, 2.2 + Math.cos(a) * 1.5], [1.5, Math.sin(a) * 1.9, 2.2 + Math.cos(a) * 1.5]], 0.02, 0, 7); }
  { const n = 20, x = 4.2, z = 1.8, ring = (r, y) => { const P = []; for (let i = 0; i <= n; i++) P.push([x + Math.cos((i / n) * 6.2832) * r, y, z + Math.sin((i / n) * 6.2832) * r]); return P; };
    T(COL.iron, [[x, 0, z], [x, 0.95, z]], 0.06, 0, 10); T(BLU, ring(1.0, 0.35), 0.03, 0, 7); T(RED, ring(0.85, 0.95), 0.028, 0, 7);
    for (let i = 0; i < 8; i++) { const w = Math.sqrt(Math.max(0.05, 1 - ((i - 3.5) * 0.25) ** 2)); plank(M, COL.wood, x - w, x + w, 0.345, 0.38, z - 1 + i * 0.25, z - 0.765 + i * 0.25, i); }
    for (let i = 0; i < 6; i++) { const a = i * 1.047, c = Math.cos(a), s = Math.sin(a); T(YEL, [[x + c * 0.88, 0.35, z + s * 0.88], [x + c * 0.85, 0.95, z + s * 0.85], [x, 0.95, z]], 0.018, 0.06, 6); }
    heap(M, [0.17, 0.13, 0.085], x, 0.026, z, 1.45, 0.006, 20); }
  seat(M, -4, 4.35, GRN, -1); seat(M, 3.6, 4.35, BLU, -1);
  const C = [RED, YEL, BLU, GRN];
  for (let x = -6; x < 6; x += 1.5) for (const z of [-4.75, 4.75]) { if (z > 0 && Math.abs(x) < 1) continue; const c = C[Math.abs(Math.round(x / 1.5)) % 4]; T(c, [[x + 0.1, 0, z], [x + 0.1, 0.62, z], [x + 1.4, 0.62, z], [x + 1.4, 0, z]], 0.024, 0.18, 7); T(c, [[x + 0.1, 0.32, z], [x + 1.4, 0.32, z]], 0.014, 0, 5); }
  return M.geometry();
}

export function linesNear() {
  const M = M0(4000);
  for (const x of [-3, 3]) { M.paint(GRN, 1).tube([[x, 0, 0], [x, 2.13, 0]], 0.045, 10).tube([[x, 2.07, -0.92], [x, 2.07, 0.92]], 0.032, 8).tube([[x, 1.6, 0], [x, 2.05, 0.5]], 0.018, 6).tube([[x, 1.6, 0], [x, 2.05, -0.5]], 0.018, 6); M.paint(COL.conc, 0).box(x - 0.16, x + 0.16, -0.02, 0.07, -0.16, 0.16, 'd'); }
  M.paint(BLU, 1).tube([[-1.2, 0, 2.8], [-1.2, 1.7, 2.8], [1.2, 1.7, 2.8], [1.2, 0, 2.8]], 0.045, 10, 0.12).tube([[-1.2, 1.0, 2.8], [1.2, 1.0, 2.8]], 0.03, 8);
  return M.geometry();
}

export function gazeboNear(roof = GRN) {
  const M = M0(9000), R = 1.9;
  const P = (i, r) => { const a = (i / 6) * 6.2832; return [Math.sin(a) * r, Math.cos(a) * r]; };
  { M.paint(COL.conc, 0); const f = M.n; M.v(0, 0.12, 0, 0, 1, 0); for (let i = 0; i <= 6; i++) { const [x, z] = P(i, R + 0.3); M.v(x, 0.12, z, 0, 1, 0); } for (let i = 0; i < 6; i++) { M.t(f, f + 1 + i, f + 2 + i); const [a, b] = [P(i, R + 0.3), P(i + 1, R + 0.3)]; M.quad([[a[0], -0.05, a[1]], [b[0], -0.05, b[1]], [b[0], 0.12, b[1]], [a[0], 0.12, a[1]]], [a[0] + b[0], 0, a[1] + b[1]]); } }
  for (let i = 0; i < 6; i++) {
    const [a, b] = [P(i, R), P(i + 1, R)], L = Math.hypot(b[0] - a[0], b[1] - a[1]), at = (t, k = 1) => [(a[0] + (b[0] - a[0]) * t) * k, (a[1] + (b[1] - a[1]) * t) * k], n = [a[0] + b[0], 0, a[1] + b[1]];
    M.paint(COL.brown, 0).tube([[a[0], 0.1, a[1]], [a[0], 2.35, a[1]]], 0.055, 8).tube([[a[0], 2.33, a[1]], [b[0], 2.33, b[1]]], 0.05, 6);
    const e = [P(i, R + 0.65), P(i + 1, R + 0.65)];                    // ribbed tin roof
    for (let k = 0; k < 8; k++) { const q = (t) => [e[0][0] + (e[1][0] - e[0][0]) * t, 2.22, e[0][1] + (e[1][1] - e[0][1]) * t], u = q(k / 8), v = q((k + 1) / 8), m = (p, s) => [p[0] * s, p[1] + (1 - s) * 1.15, p[2] * s], s = k & 1 ? 0.25 : -0.25, ex = (b[0] - a[0]) / L, ez = (b[1] - a[1]) / L; M.paint(roof, 1, k & 1 ? 0.92 : 1.05).quad([u, v, m(v, 0.02), m(u, 0.02)], [n[0] * 0.18 + ex * s, 0.85, n[2] * 0.18 + ez * s]); }
    if (!i) continue;
    M.paint(COL.wood, 0); for (const y of [0.42, 0.95]) M.tube([[a[0], y, a[1]], [b[0], y, b[1]]], 0.03, 5);
    for (let k = 1; k < 11; k++) { const p = at(k / 11); M.paint(COL.wood, 0, 0.75 + ((k * 5 + i) % 7) * 0.07).box(p[0] - 0.028, p[0] + 0.028, 0.42, 0.95, p[1] - 0.028, p[1] + 0.028, 'du'); }
    for (let k = 0; k < 3; k++) { const s = 0.94 - k * 0.075, p = at(0, s), q = at(1, s), r = at(1, s - 0.065), t = at(0, s - 0.065); M.paint(COL.wood, 0, 0.8 + ((k * 3 + i) % 5) * 0.08).quad([[p[0], 0.5, p[1]], [q[0], 0.5, q[1]], [r[0], 0.5, r[1]], [t[0], 0.5, t[1]]], [0, 1, 0]); }
  }
  M.paint(COL.iron, 1).tube([[0, 0.1, 0], [0, 0.76, 0]], 0.05, 8); for (let k = 0; k < 5; k++) plank(M, COL.wood, -0.6, 0.6, 0.76, 0.8, -0.45 + k * 0.18, -0.28 + k * 0.18, k);
  M.paint(COL.white, 3); for (let i = 0; i < 9; i++) M.box(-0.3 + i * 0.05, -0.255 + i * 0.05, 0.8, 0.808, (i % 3) * 0.03, 0.022 + (i % 3) * 0.03, 'd'); M.paint([0.10, 0.22, 0.08], 3).tube([[0.4, 0.8, 0.2], [0.4, 0.96, 0.2], [0.4, 1.05, 0.2]], 0.03, 8);
  return M.geometry();
}

export function binsNear() {
  const M = M0(9000);
  M.paint(COL.conc, 0).box(-2.6, 2.6, -0.05, 0.08, -1.25, 1.25, 'd');
  // screen of corrugated sheet on pipe posts, dented and rusty
  const wave = (p, q, n) => { const L = Math.hypot(q[0] - p[0], q[1] - p[1]), N = Math.round(L / 0.11), ux = (q[0] - p[0]) / L, uz = (q[1] - p[1]) / L; for (let i = 0; i < N; i++) { const a = (i / N) * L, b = ((i + 1) / N) * L, o = (k) => ((k & 1) ? 0.028 : 0), A = [p[0] + ux * a - uz * o(i), p[1] + uz * a + ux * o(i)], B = [p[0] + ux * b - uz * o(i + 1), p[1] + uz * b + ux * o(i + 1)], s = i & 1 ? 0.5 : -0.5, k = Math.floor(i / 9); M.paint(n, 1, 0.82 + (k % 3) * 0.1).quad([[A[0], 0.17 + (k % 2) * 0.03, A[1]], [B[0], 0.17 + (k % 2) * 0.03, B[1]], [B[0], 1.62 - (k % 3) * 0.035, B[1]], [A[0], 1.62 - (k % 3) * 0.035, A[1]]], [-uz + ux * s, 0, ux + uz * s]); } };
  const blue = [0.045, 0.13, 0.25]; wave([-2.5, -1.15], [2.5, -1.15], blue); wave([-2.5, 1.0], [-2.5, -1.15], blue); wave([2.5, -1.15], [2.5, 1.0], blue);
  M.paint(COL.iron, 1); for (const [x, z] of [[-2.5, -1.15], [0, -1.18], [2.5, -1.15], [-2.5, 1.0], [2.5, 1.0]]) M.tube([[x, 0, z], [x, 1.68, z]], 0.028, 7); for (const y of [0.4, 1.4]) M.tube([[-2.5, y, 1.0], [-2.5, y, -1.17], [2.5, y, -1.17], [2.5, y, 1.0]], 0.018, 5);
  // steel euro bins: tapered body with ribs, wheels, lids one of which is thrown back
  [[GRN, -1.65, 0], [GRN, -0.1, 1], [BLU, 1.5, 2]].forEach(([c, x, i]) => {
    const w = 0.62, y0 = 0.26, y1 = 1.16, z0 = -0.88, z1 = 0.12, k = 0.09, c1 = [c[0] * 0.8, c[1] * 0.8, c[2] * 0.8];
    M.paint(c1, 1).quad([[x - w + k, y0, z1 - k], [x + w - k, y0, z1 - k], [x + w, y1, z1], [x - w, y1, z1]], [0, -0.1, 1]);
    M.quad([[x + w - k, y0, z0 + k], [x - w + k, y0, z0 + k], [x - w, y1, z0], [x + w, y1, z0]], [0, -0.1, -1]); M.quad([[x - w + k, y0, z0 + k], [x - w + k, y0, z1 - k], [x - w, y1, z1], [x - w, y1, z0]], [-1, -0.1, 0]); M.quad([[x + w - k, y0, z1 - k], [x + w - k, y0, z0 + k], [x + w, y1, z0], [x + w, y1, z1]], [1, -0.1, 0]);
    for (const r of [-0.35, 0, 0.35]) M.quad([[x + r - 0.03, y0 + 0.05, z1 - k + 0.035], [x + r + 0.03, y0 + 0.05, z1 - k + 0.035], [x + r + 0.03, y1 - 0.08, z1 + 0.02], [x + r - 0.03, y1 - 0.08, z1 + 0.02]], [0, 0, 1]);
    M.paint(c, 1).tube([[x - w, y1, z1], [x + w, y1, z1], [x + w, y1, z0], [x - w, y1, z0], [x - w, y1, z1]], 0.03, 6); for (const s of [-1, 1]) M.tube([[x + s * w, 0.95, -0.25], [x + s * (w + 0.1), 0.95, -0.25]], 0.025, 6);
    M.paint(COL.black, 3); for (const a of [-1, 1]) for (const b of [z0 + 0.15, z1 - 0.15]) M.tube([[x + a * 0.45 - 0.02, 0.17, b], [x + a * 0.45 + 0.02, 0.17, b]], 0.085, 10); M.paint(COL.iron, 1); for (const a of [-1, 1]) for (const b of [z0 + 0.15, z1 - 0.15]) M.box(x + a * 0.45 - 0.04, x + a * 0.45 + 0.04, 0.17, y0, b - 0.02, b + 0.02);
    if (i !== 1) { const P = []; for (let s = 0; s <= 6; s++) { const a = (s / 6) * Math.PI; P.push([y1 + 0.03 + Math.sin(a) * 0.17, (z0 + z1) / 2 + Math.cos(a) * 0.53]); } for (let s = 0; s < 6; s++) { const [a, b] = [P[s], P[s + 1]]; M.paint(c, 1, 0.9).quad([[x - w - 0.03, a[0], a[1]], [x + w + 0.03, a[0], a[1]], [x + w + 0.03, b[0], b[1]], [x - w - 0.03, b[0], b[1]]], [0, a[1] - b[1], b[0] - a[0]]); } for (const e of [-1, 1]) { const f = M.n; P.forEach(([y, z]) => M.v(x + e * (w + 0.03), y, z, e, 0, 0)); for (let s = 1; s < 6; s++) M.t(f, f + s, f + s + 1); } }
  });
  // what did not fit: bags, a box, a broken chair, a mattress against the screen
  const bag = (c, x, y, z, r, s) => { const n = 9, f = M.n; M.paint(c, 3); for (let j = 0; j <= 5; j++) for (let i = 0; i <= n; i++) { const a = (i / n) * 6.2832, t = j / 5, q = r * [0.72, 1, 0.98, 0.7, 0.2, 0.16][j] * (1 + 0.14 * Math.sin(a * 3 + s + j) + 0.08 * Math.sin(a * 5 - j * 2 + s)); M.v(x + Math.cos(a) * q, y + [0, 0.3, 0.75, 1.15, 1.4, 1.62][j] * r, z + Math.sin(a) * q, Math.cos(a + 0.4 * Math.sin(a * 6 + s)), t - 0.3, Math.sin(a + 0.4 * Math.sin(a * 6 + s))); }
    for (let j = 0; j < 5; j++) for (let i = 0; i < n; i++) { const a = f + j * (n + 1) + i, b = a + n + 1; M.t(a, b, b + 1); M.t(a, b + 1, a + 1); } };
  const BK = [0.012, 0.012, 0.014], WH = [0.5, 0.5, 0.49], BL = [0.05, 0.16, 0.34];
  bag(BK, -0.35, 0.98, -0.45, 0.27, 1); bag(WH, 0.15, 0.95, -0.25, 0.23, 2); bag(BL, 0.12, 1.0, -0.62, 0.22, 5); bag(BK, -0.15, 1.18, -0.3, 0.2, 7);
  bag(BK, -0.85, 0.08, 0.45, 0.3, 3); bag(WH, -0.4, 0.08, 0.62, 0.22, 4); bag(BL, 0.55, 0.08, 0.55, 0.25, 8); bag(BK, 2.15, 0.08, 0.3, 0.28, 9);
  M.paint(COL.card, 0).box(0.75, 1.2, 0.08, 0.4, 0.35, 0.72, 'd'); M.quad([[0.75, 0.4, 0.72], [1.2, 0.4, 0.72], [1.22, 0.3, 0.93], [0.73, 0.3, 0.93]], [0, 0.9, 0.4]); M.paint(COL.card, 0, 0.8).box(1.3, 1.95, 0.08, 0.11, 0.5, 1.05);
  M.pat = 1; M.paint([0.55, 0.52, 0.45], 2); { const f = [[-2.42, 0.1, 0.9], [-2.42, 0.1, -0.7], [-2.46, 1.35, -0.7], [-2.46, 1.35, 0.9]]; for (const [o, n] of [[0.16, 1], [0, -1]]) { const k = f.map(([x, y, z]) => M.v(x + o + (1.35 - y) * 0.1, y, z, n, 0.1, 0, z, y)); M.t(k[0], k[1], k[2]); M.t(k[0], k[2], k[3]); } } M.pat = 0;
  M.paint(COL.woodOld, 0).box(-1.9, -1.45, 0.5, 0.54, 0.5, 0.92); for (const [a, b] of [[-1.87, 0.53], [-1.5, 0.53], [-1.87, 0.88]]) M.box(a, a + 0.04, 0.08, 0.5, b, b + 0.04); M.box(-1.9, -1.86, 0.54, 0.95, 0.5, 0.92);
  return M.geometry();
}
