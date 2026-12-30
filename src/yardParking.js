import { SIDEWALK_Y } from './config.js';
import { Field, putXf } from './field.js';
import { Mesher, COL } from './detailKit.js';

// What stands on the bays of the yard parkings (yardPlan.js): tin garages, a roof over the row, cars under covers, home-made
// guards of an empty place. The frame of a bay: x across, z towards the driveway, 2.65 x 5.2 m. One instanced mesh per thing.
const I = { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] };
const M0 = (n = 3000) => new Mesher(n).frame(I);
const GREEN = [0.085, 0.13, 0.085], RUST = [0.20, 0.085, 0.045], BLUE = [0.10, 0.17, 0.24], GREY = [0.27, 0.28, 0.28];

function garage(col, q) {
  const M = M0(), w = 1.22, h = 2.0, top = 2.32, z0 = -2.45, z1 = 2.2, dark = col.map((v) => v * 0.78);
  M.paint(col, 1).box(-w, w, -0.12, h, z0, z1, 'duf');
  M.paint(col, 1).quad([[-w, h, z0], [w, h, z0], [0, top, z0], [0, top, z0]], [0, 0, -1]); M.quad([[-w, h, z1], [w, h, z1], [0, top, z1], [0, top, z1]], [0, 0, 1]);
  for (const s of [-1, 1]) M.paint(dark, 1).quad([[s * (w + 0.1), h - 0.03, z0 - 0.08], [s * (w + 0.1), h - 0.03, z1 + 0.16], [0, top + 0.02, z1 + 0.16], [0, top + 0.02, z0 - 0.08]], [s * 0.26, 1, 0]);
  M.paint(col, 1, 1.12).box(-w + 0.05, w - 0.05, 0.03, h - 0.03, z1 - 0.02, z1 + 0.015, 'db');
  if (q) return M.geometry();
  // ribs of the sheets, the frame of the gate with its two leaves, hinges, a bar with a padlock, a vent
  for (const s of [-1, 1]) for (let k = 0; k < 6; k++) { const z = z0 + 0.15 + k * 0.86; M.paint(dark, 1).box(s > 0 ? w : -w - 0.035, s > 0 ? w + 0.035 : -w, -0.1, h, z, z + 0.045, 'du'); }
  for (let k = 0; k < 3; k++) M.paint(dark, 1).box(-1.1 + k * 1.07, -1.05 + k * 1.07, -0.1, h, z0 - 0.035, z0, 'du');
  M.paint(dark, 1).box(-w, -w + 0.07, 0, h, z1, z1 + 0.05).box(w - 0.07, w, 0, h, z1, z1 + 0.05).box(-w, w, h - 0.07, h, z1, z1 + 0.05).box(-0.035, 0.035, 0, h, z1, z1 + 0.035);
  for (const s of [-1, 1]) { for (const y of [0.35, 1.6]) M.paint(COL.iron, 1).box(s * 1.13 - 0.06, s * 1.13 + 0.06, y, y + 0.1, z1 + 0.01, z1 + 0.06); M.paint(dark, 1).box(s * 0.6 - 0.45, s * 0.6 + 0.45, 0.95, 1.0, z1 + 0.01, z1 + 0.035); for (let k = 0; k < 3; k++) M.paint(COL.black, 0).box(s * 0.6 - 0.14, s * 0.6 + 0.14, 1.66 + k * 0.05, 1.68 + k * 0.05, z1 + 0.012, z1 + 0.019); }
  M.paint(COL.iron, 1).box(-0.28, 0.28, 1.1, 1.15, z1 + 0.035, z1 + 0.06); M.paint(COL.gasOld, 4).box(-0.05, 0.05, 0.98, 1.09, z1 + 0.05, z1 + 0.085);
  M.paint(COL.conc, 0).box(-w - 0.12, w + 0.12, -0.12, 0.03, z1 - 0.1, z1 + 0.4, 'd');
  return M.geometry();
}

// a roof of the row, bay by bay: posts of pipe, trusses, corrugated sheet
function canopy(q) {
  const M = M0(), w = 1.325, y = (z) => 2.42 + (z + 2.4) * 0.07, s = q ? 5 : 8;
  M.paint(COL.iron, 1); for (const x of [-w, w]) for (const z of [-2.3, 1.7]) M.tube([[x, -0.1, z], [x, y(z) - 0.02, z]], 0.045, s);
  for (const x of [-w, w]) { M.tube([[x, y(-2.5) - 0.02, -2.5], [x, y(2.6) - 0.02, 2.6]], 0.035, s); if (!q) for (let k = 0; k < 5; k++) M.tube([[x, y(-2.2 + k * 0.9) - 0.2, -2.2 + k * 0.9], [x, y(-1.75 + k * 0.9) - 0.03, -1.75 + k * 0.9], [x, y(-1.3 + k * 0.9) - 0.2, -1.3 + k * 0.9]], 0.014, 5); if (!q) M.tube([[x, y(-2.3) - 0.2, -2.3], [x, y(1.7) - 0.2, 1.7]], 0.02, 5); }
  for (const z of [-2.2, -0.6, 1.0, 2.4]) M.box(-w, w, y(z) - 0.01, y(z) + 0.03, z - 0.02, z + 0.02);
  const n = q ? 1 : 22, dx = (2 * w) / n, col = [0.12, 0.20, 0.30];
  for (let i = 0; i < n; i++) { const a = -w + i * dx, up = (k) => (q ? 0 : (k & 1) * 0.03), sl = q ? 0 : i & 1 ? 0.4 : -0.4; M.paint(col, 1, i & 1 ? 0.95 : 1.05).quad([[a, y(-2.6) + 0.045 + up(i), -2.6], [a + dx, y(-2.6) + 0.045 + up(i + 1), -2.6], [a + dx, y(2.7) + 0.045 + up(i + 1), 2.7], [a, y(2.7) + 0.045 + up(i), 2.7]], [sl, 1, 0]); }
  return M.geometry();
}

// a car that nobody drives, under its cover
function covered(col, q) {
  const M = M0(), Z = [[-2.25, 0.62, 0.70], [-2.1, 0.92, 0.82], [-1.5, 1.04, 0.88], [-0.95, 1.42, 0.84], [0.1, 1.47, 0.84], [0.75, 1.33, 0.86], [1.25, 0.96, 0.90], [2.0, 0.86, 0.86], [2.2, 0.6, 0.72]], n = q ? 6 : 14, f = M.n;
  M.paint(col, 0);
  const at = (t, h, w) => { const a = Math.PI * t, c = Math.cos(a), s = Math.sin(a), k = 1 / Math.max(Math.abs(c), Math.abs(s)) ** 0.72; return [-c * k * w * (1 + 0.10 * (1 - s)), 0.02 + s * k * (h - 0.02)]; };
  Z.forEach(([z, h, w], i) => { for (let k = 0; k <= n; k++) { const t = k / n, [x, y] = at(t, h, w), low = 1 - Math.min(1, y / 0.8), fold = q ? 0 : low * 0.05 * Math.sin(k * 5.1 + i * 2.7), a = Math.PI * t; M.v(x + Math.sign(x) * fold, y, z + fold, -Math.cos(a) + fold * 6, Math.sin(a) * 0.9, (i < 2 ? -0.7 : i > 6 ? 0.7 : 0) + fold * 8); } });
  for (let i = 0; i < Z.length - 1; i++) for (let k = 0; k < n; k++) { const a = f + i * (n + 1) + k, b = a + n + 1; M.t(a, b, b + 1); M.t(a, b + 1, a + 1); }
  for (const [i, nz] of [[0, -1], [Z.length - 1, 1]]) { const o = M.n; M.v(0, 0.05, Z[i][0], 0, 0.1, nz); for (let k = 0; k <= n; k++) { const [x, y] = at(k / n, Z[i][1], Z[i][2]); M.v(x, y, Z[i][0], 0, 0.1, nz); } for (let k = 0; k < n; k++) M.t(o, o + 1 + k, o + 2 + k); }
  if (!q) for (const z of [-1.2, 1.1]) { const P = []; for (let k = 0; k <= 10; k++) { const [x, y] = at(k / 10, z < 0 ? 1.28 : 1.06, 0.89); P.push([x * 1.02, y + 0.02, z]); } M.paint(COL.wire, 0).tube(P, 0.012, 4); }
  return M.geometry();
}

// guards of an empty place
const GUARDS = [
  (M) => {      // two posts and a chain
    for (const x of [-1.05, 1.05]) { for (let k = 0; k < 4; k++) M.paint(k & 1 ? COL.white : COL.red, 1).tube([[x, k * 0.2 - 0.02, 2.2], [x, k * 0.2 + 0.18, 2.2]], 0.032, 8); }
    const P = (t) => [-1.05 + 2.1 * t, 0.7 - Math.sin(t * Math.PI) * 0.26, 2.2]; for (let k = 0; k < 26; k++) { const a = P(k / 26), b = P((k + 1.15) / 26); M.paint(COL.steel, 4); if (k & 1) M.box(a[0], b[0], Math.min(a[1], b[1]) - 0.012, Math.max(a[1], b[1]) + 0.012, 2.196, 2.204); else M.box(a[0], b[0], Math.min(a[1], b[1]) - 0.003, Math.max(a[1], b[1]) + 0.003, 2.186, 2.214); }
    M.paint(COL.white, 1).box(-0.2, 0.2, 0.2, 0.44, 2.2, 2.208); M.paint(COL.red, 1).box(-0.17, 0.17, 0.29, 0.35, 2.209, 2.212);
  },
  (M) => {      // folding steel barrier
    M.paint(COL.yellow, 1).tube([[-0.45, 0, 1.9], [-0.45, 0.55, 1.75], [0.45, 0.55, 1.75], [0.45, 0, 1.9]], 0.028, 8, 0.08).tube([[0, 0, 1.45], [0, 0.53, 1.75]], 0.02, 7); for (const x of [-0.25, 0, 0.25]) M.paint(COL.black, 1).box(x - 0.05, x + 0.05, 0.518, 0.582, 1.72, 1.78);
    M.paint(COL.iron, 1).box(-0.52, 0.52, -0.02, 0.012, 1.84, 1.96).box(-0.06, 0.06, -0.02, 0.012, 1.38, 1.52); M.paint(COL.gasOld, 4).box(0.38, 0.46, 0.06, 0.15, 1.92, 1.96);
  },
  (M) => {      // tyres filled with concrete, a pipe in one
    const ring = (x, z, y) => { const P = []; for (let i = 0; i <= 18; i++) { const a = (i / 18) * 6.2832; P.push([x + Math.cos(a) * 0.24, y, z + Math.sin(a) * 0.24]); } M.paint(COL.tyre, 3).tube(P, 0.085, 8); M.paint(COL.conc, 0).box(x - 0.17, x + 0.17, y - 0.08, y + 0.05, z - 0.17, z + 0.17, 'd'); };
    ring(-0.6, 2.0, 0.08); ring(0.62, 2.05, 0.08); M.paint(COL.iron, 1).tube([[-0.6, 0.1, 2.0], [-0.57, 1.05, 2.0]], 0.025, 7); M.paint(COL.red, 2).quad([[-0.57, 1.02, 2.0], [-0.57, 0.86, 2.0], [-0.34, 0.84, 2.03], [-0.34, 0.98, 2.03]], [0, 0, 1]);
  },
  (M) => {      // painted stones, a box, a bucket
    for (const [x, z, r] of [[-0.8, 2.1, 0.2], [-0.25, 2.18, 0.16], [0.9, 2.05, 0.22]]) { const n = 9, f = M.n; M.paint(COL.white, 0, 0.85); for (let j = 0; j <= 3; j++) for (let i = 0; i <= n; i++) { const a = (i / n) * 6.2832, q = r * [1, 1.08, 0.75, 0.05][j] * (1 + 0.16 * Math.sin(a * 3 + x * 9)); M.v(x + Math.cos(a) * q, r * [0, 0.4, 0.85, 1.0][j], z + Math.sin(a) * q, Math.cos(a), j * 0.5, Math.sin(a)); } for (let j = 0; j < 3; j++) for (let i = 0; i < n; i++) { const a = f + j * (n + 1) + i, b = a + n + 1; M.t(a, b, b + 1); M.t(a, b + 1, a + 1); } }
    M.paint(COL.woodOld, 0).box(0.2, 0.62, 0, 0.28, 1.95, 2.25, 'd'); M.paint(COL.basin, 3).tube([[-0.5, 0, 1.75], [-0.5, 0.26, 1.75]], 0.13, 12);
  },
];
const kerb = () => { const M = M0(200); for (let i = 0; i < 3; i++) M.paint(COL.conc, 0, 0.85 + ((i * 5) % 3) * 0.1).box(-1.325 + i * 0.8833, -0.4517 + i * 0.8833, -0.1, 0.13, -2.86, -2.72, 'd'); return M.geometry(); };

const fr = (v) => v - Math.floor(v), pick = (x, z, k) => fr(Math.sin(x * 12.9898 + z * 78.233 + k * 3.7) * 43758.5453);

export function buildLots(up, mat) {
  const put = {}, add = (k, x, z, yaw) => (put[k] ??= []).push([x, z, yaw]), ph = up.b.physics;
  for (const l of up.d.lots || []) {
    const ux = Math.cos(l.yaw), uz = -Math.sin(l.yaw);        // x of the bays
    for (const [t, what] of l.bays) {
      const x = l.x + ux * t, z = l.z + uz * t, r = pick(x, z, 1), sn = Math.sin(l.yaw), cs = Math.cos(l.yaw), at = (a, b) => [x + ux * a + sn * b, z + uz * a + cs * b];
      if (what === 2) { add(`g${Math.floor(pick(l.x, l.z, 2) * 2 + pick(x, z, 3) * 1.6) % 4}`, x, z, l.yaw); ph.addBox(x, z, 2.5, 4.7, l.yaw, 2.2); continue; }
      if (l.type !== 3) add('kerb', x, z, l.yaw);
      if (l.roof) { add('roof', x, z, l.yaw); for (const a of [-1.325, 1.325]) for (const b of [-2.3, 1.7]) ph.addCircle(...at(a, b), 0.07, 2.4); }
      if (what === 3) { add(r < 0.5 ? 'c0' : 'c1', x, z, l.yaw); ph.addBox(x, z, 1.75, 4.4, l.yaw, 1.45); continue; }
      if (what === 0 && r < [0.35, 0.62, 0.4, 0.25, 0.45][l.type]) { const k = l.type === 2 ? Math.floor(pick(x, z, 4) * 2) : Math.floor(pick(x, z, 4) * 4); add(`b${k}`, x, z, l.yaw); for (const a of k === 1 ? [0] : [-0.8, 0.8]) ph.addCircle(...at(a, k === 1 ? 1.8 : 2.1), 0.2, 0.6); }
    }
  }
  const F = (k, near, far, d0, d1) => {
    const L = put[k]; if (!L) return; const m = new Float32Array(L.length * 16); L.forEach(([x, z, yaw], i) => putXf(m, i, x, SIDEWALK_Y, z, yaw));
    up.fields.push(new Field(up.root, `UpLot_${k}`, m, [{ parts: [{ geometry: near, material: mat }], maxDist: d0, castShadow: true }, ...(far ? [{ parts: [{ geometry: far, material: mat }], maxDist: d1 }] : [])], { step: 6 }));
  };
  [GREEN, RUST, BLUE, GREY].forEach((c, i) => F(`g${i}`, garage(c, 0), garage(c, 1), 50, 260));
  F('roof', canopy(0), canopy(1), 50, 240);
  [[0.30, 0.31, 0.33], [0.075, 0.12, 0.21]].forEach((c, i) => F(`c${i}`, covered(c, 0), covered(c, 1), 45, 200));
  GUARDS.forEach((f, i) => { const M = M0(); f(M); F(`b${i}`, M.geometry(), null, 85); });
  F('kerb', kerb(), null, 90);
  return Object.fromEntries(Object.entries(put).map(([k, v]) => [k, v.length]));
}
