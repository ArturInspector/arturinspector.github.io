import { Mesher, COL } from './detailKit.js';

// What makes one kind of yard differ from another (kinds: yardPlan.js). Everything draws itself into a Mesher at the current frame,
// leaves go into Lv in the world axes of the yard (lx, lz = where the thing stands from the middle of the yard).
const RED = COL.red, YEL = COL.yellow, BLU = COL.blue, GRN = COL.green, SLATE = [0.24, 0.245, 0.25], OLD = COL.woodOld;
const cap = (M, x, y, z, r, n) => { const f = M.n; M.v(x, y, z, 0, 1, 0); for (let i = 0; i <= n; i++) { const a = (i / n) * 6.2832; M.v(x + Math.cos(a) * r, y, z + Math.sin(a) * r, 0, 1, 0); } for (let i = 0; i < n; i++) M.t(f, f + 1 + i, f + 2 + i); };
const crown = (Lv, x, y, z, rx, ry, m, R, s0) => { for (let k = 0; k < m; k++) { const b = R() * 6.2832, v = R() * 2 - 1, g = Math.sqrt(1 - v * v), s = s0 * (0.8 + R() * 0.5), o = R() * 6.2832, d = 0.72 + 0.28 * R(), N = [Math.cos(b) * g, v * 0.8 + 0.25, Math.sin(b) * g]; Lv.card([x + Math.cos(b) * g * rx * d, y + v * ry * d, z + Math.sin(b) * g * rx * d], s, s, [Math.cos(o), 0, Math.sin(o)], [-Math.sin(o) * 0.4, 0.9, Math.cos(o) * 0.4], N, 0.55 + 0.4 * (v * 0.5 + 0.5), R()); } };

export const THINGS = {
  // tall grass nobody mows: burdock, dry stalks
  weeds(M, Lv, R, q) {
    // wormwood and couch in clumps, plantain at the foot
    const DRY = [0.25, 0.19, 0.095], G = [[0.070, 0.105, 0.032], [0.105, 0.130, 0.060], [0.085, 0.115, 0.040]];
    for (let g = 0, n = q ? 5 : 8; g < n; g++) {
      const a = R() * 6.2832, r = Math.sqrt(R()) * 1.7, gx = Math.cos(a) * r, gz = Math.sin(a) * r, dry = R() < 0.35, C = dry ? DRY : G[(R() * 3) | 0], H = 0.28 + R() * R() * 0.75, S = 0.10 + R() * 0.16;
      for (let i = 0, m = q ? 5 : 13; i < m; i++) {
        const b = R() * 6.2832, d = Math.sqrt(R()) * S, x = gx + Math.cos(b) * d, z = gz + Math.sin(b) * d, h = H * (0.6 + R() * 0.55), l = (0.15 + R() * 0.45) * h * 0.6, lx = Math.cos(b) * l, lz = Math.sin(b) * l, k = R() * 3.1416, w = q ? 0.022 : 0.0045, c = Math.cos(k) * w, e = Math.sin(k) * w, N = [-e * 40, 0.8, c * 40], v = 0.75 + R() * 0.5;
        M.paint(C, 5, v).quad([[x - c, 0, z - e], [x + c, 0, z + e], [x + lx + c * 0.4, h, z + lz + e * 0.4], [x + lx - c * 0.4, h, z + lz - e * 0.4]], N);
        if (q) continue;
        for (let t = dry ? 0.7 : 0.18; t < 1; t += dry ? 0.09 : 0.13 + R() * 0.05) {      // narrow leaves up the stem, seeds on the dry ones
          const o = R() * 6.2832, L = dry ? 0.03 : 0.045 + 0.075 * (1 - t), W = dry ? 0.008 : 0.007, cx = Math.cos(o), cz = Math.sin(o), px = x + lx * t, py = h * t, pz = z + lz * t;
          M.paint(C, 5, v * (0.9 + R() * 0.35)).quad([[px, py, pz], [px + cx * L * 0.5 - cz * W, py + L * 0.45, pz + cz * L * 0.5 + cx * W], [px + cx * L, py + L * 0.5, pz + cz * L], [px + cx * L * 0.5 + cz * W, py + L * 0.45, pz + cz * L * 0.5 - cx * W]], [cx * 0.3, 1, cz * 0.3]);
        }
      }
    }
    if (!q) for (let i = 0; i < 9; i++) {
      const a = R() * 6.2832, r = Math.sqrt(R()) * 1.9, x = Math.cos(a) * r, z = Math.sin(a) * r, m = 5 + ((R() * 4) | 0), o0 = R() * 6.2832, L0 = 0.07 + R() * 0.08;
      for (let k = 0; k < m; k++) { const o = o0 + (k / m) * 6.2832 + R() * 0.4, L = L0 * (0.8 + R() * 0.4), W = L * 0.17, c = Math.cos(o), e = Math.sin(o); M.paint(G[1], 5, 0.7 + R() * 0.45).quad([[x + c * 0.01, 0.005, z + e * 0.01], [x + c * L * 0.55 - e * W, 0.032, z + e * L * 0.55 + c * W], [x + c * L, 0.012, z + e * L], [x + c * L * 0.55 + e * W, 0.032, z + e * L * 0.55 - c * W]], [c * 0.2, 1, e * 0.2]); }
    }
  },
  junk(M, Lv, R, q) {
    M.paint([0.21, 0.13, 0.10], 0).box(-1.0, 0.75, 0, 0.42, -0.75, -0.05, 'd').box(-1.0, 0.75, 0.42, 0.84, -0.78, -0.55, 'd'); for (const x of [-1.05, 0.62]) M.paint([0.17, 0.10, 0.08], 0).box(x, x + 0.2, 0, 0.6, -0.75, -0.02, 'd');      // a sofa
    if (q) return; M.paint([0.24, 0.16, 0.12], 0).box(-0.8, 0.0, 0.42, 0.52, -0.55, 0.02, 'd');
    M.paint(COL.white, 1).box(1.0, 1.55, 0, 1.25, -0.5, 0.05, 'd'); M.paint(COL.dark, 0).box(0.995, 1.555, 0.82, 0.835, -0.505, 0.055).box(1.05, 1.07, 0.9, 1.1, 0.05, 0.08);                                                                    // a fridge
    for (let k = 0; k < 7; k++) { const a = R() * 0.7 - 0.35, y = 0.03 + k * 0.035, x = -0.9 + R() * 0.4, l = 1.2 + R() * 0.8; M.paint(OLD, 0, 0.7 + R() * 0.6).quad([[x, y, 0.5 + a], [x + l, y + 0.02, 0.5 - a], [x + l, y + 0.02, 0.62 - a], [x, y, 0.62 + a]], [0, 1, 0]); }
    { const P = []; for (let i = 0; i <= 18; i++) { const a = (i / 18) * 6.2832; P.push([0.5 + Math.cos(a) * 0.26, 0.09, 1.1 + Math.sin(a) * 0.26]); } M.paint(COL.tyre, 3).tube(P, 0.09, 8); }
  },
  // renewed yards: a new bench with a litter bin on a paved patch
  bench(M, Lv, R, q) {
    const n = q ? 1 : 6, m = q ? 1 : 3; for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) M.paint([0.33, 0.30, 0.27], 0, 0.82 + R() * 0.3).box(-1.5 + (i * 3) / n, -1.5 + ((i + 1) * 3) / n - (q ? 0 : 0.015), -0.05, 0.035, -0.75 + (j * 1.5) / m, -0.75 + ((j + 1) * 1.5) / m - (q ? 0 : 0.015), 'd');
    M.paint(COL.dark, 3); for (const x of [-1.0, 0.45]) M.tube([[x, 0.03, 0.2], [x, 0.44, 0.24], [x, 0.44, -0.2], [x, 0.03, -0.24]], 0.03, q ? 4 : 7, 0.08).tube([[x, 0.44, -0.18], [x, 0.9, -0.36]], 0.025, q ? 4 : 7);
    for (let k = 0; k < 5; k++) M.paint([0.27, 0.13, 0.055], 0, 0.88 + R() * 0.24).box(-1.15, 0.6, 0.46, 0.495, -0.2 + k * 0.088, -0.125 + k * 0.088); for (let k = 0; k < 3; k++) { const y = 0.6 + k * 0.105, z = -0.235 - k * 0.042; M.paint([0.27, 0.13, 0.055], 0, 0.88 + R() * 0.24).box(-1.15, 0.6, y, y + 0.08, z - 0.015, z + 0.015); }
    M.paint(COL.dark, 3).tube([[1.05, 0.1, 0], [1.05, 0.72, 0]], 0.17, q ? 6 : 14); cap(M, 1.05, 0.7, 0, 0.16, q ? 6 : 14); M.paint(COL.dark, 3).box(1.02, 1.08, 0, 0.1, -0.03, 0.03, 'd');
  },
  // clipped round bush in a ring of mulch
  ball(M, Lv, R, q, x, z) { const r = 0.5 + R() * 0.25; M.paint([0.13, 0.075, 0.045], 0); cap(M, 0, 0.03, 0, r + 0.25, q ? 8 : 18); crown(Lv, x, r * 0.95, z, r * 0.9, r * 0.82, q ? 16 : 46, R, r * 0.85); },
  // a sapling tied to its stakes
  young(M, Lv, R, q, x, z) {
    const h = 2.6 + R() * 0.8; M.paint([0.11, 0.08, 0.055], 0).tube([[0, 0, 0], [0.03, h * 0.6, 0.02], [0, h, 0]], 0.03, q ? 4 : 7); M.paint([0.085, 0.06, 0.04], 0); cap(M, 0, 0.03, 0, 0.55, q ? 8 : 16);
    for (const s of [-1, 1]) M.paint(COL.wood, 0).tube([[s * 0.38, 0, 0], [s * 0.38, 1.35, 0]], 0.03, q ? 4 : 7); M.paint(COL.wood, 0).box(-0.42, 0.42, 1.16, 1.23, -0.02, 0.02); M.paint(COL.white, 2).box(-0.05, 0.05, 1.12, 1.27, -0.05, 0.05);
    crown(Lv, x, h * 0.86, z, 0.62, 0.78, q ? 12 : 34, R, 0.62);
  },
  // winter fuel of the old houses
  firewood(M, Lv, R, q) {
    const w = 1.9, rows = q ? 0 : 7; M.paint(OLD, 0, 0.75).box(-w / 2, w / 2, 0, 1.12, -0.28, 0.24, 'd');
    for (let j = 0; j < rows; j++) for (let i = 0; i < 12; i++) { const r = 0.062 + R() * 0.022, x = -w / 2 + 0.08 + i * 0.158 + (j & 1) * 0.07, y = 0.09 + j * 0.15; M.paint([0.40, 0.27, 0.14], 0, 0.65 + R() * 0.55).disc(x, y, 0.25 + R() * 0.05, r, 7); }
    for (const s of [-1, 1]) M.paint(OLD, 0).box(s * (w / 2 + 0.05) - 0.04, s * (w / 2 + 0.05) + 0.04, 0, 1.35, -0.05, 0.05, 'd'); M.paint(SLATE, 0).quad([[-w / 2 - 0.15, 1.3, 0.45], [w / 2 + 0.15, 1.3, 0.45], [w / 2 + 0.15, 1.16, -0.45], [-w / 2 - 0.15, 1.16, -0.45]], [0, 1, -0.15]);
  },
  // a wide low bed to drink tea on, with a rug and pillows
  tapchan(M, Lv, R, q) {
    const c = R() < 0.5 ? BLU : GRN, w = 1.0, d = 0.85; M.paint(c, 1); for (const x of [-w, w]) for (const z of [-d, d]) M.tube([[x, 0, z], [x, z < 0 ? 0.95 : 0.55, z]], 0.035, q ? 4 : 7);
    for (let k = 0; k < (q ? 1 : 9); k++) { const s = q ? 1.7 : 1.7 / 9; M.paint(COL.wood, 0, 0.8 + R() * 0.3).box(-w, w, 0.42, 0.46, -d + k * s, -d + (k + 1) * s - 0.012); }
    M.paint(c, 1).box(-w, w, 0.9, 0.95, -d - 0.02, -d + 0.02); if (!q) for (let k = 0; k < 11; k++) M.box(-w + 0.1 + k * 0.18, -w + 0.125 + k * 0.18, 0.46, 0.9, -d - 0.012, -d + 0.012, 'du');
    M.pat = 4; M.paint([0.30, 0.035, 0.03], 2).quad([[-0.9, 0.468, -0.75], [0.9, 0.468, -0.75], [0.9, 0.468, 0.75], [-0.9, 0.468, 0.75]], [0, 1, 0], [[0, 0], [1.8, 0], [1.8, 1.5], [0, 1.5]]); M.pat = 0;
    if (!q) { for (const x of [-0.55, 0.5]) M.paint(R() < 0.5 ? [0.35, 0.05, 0.12] : [0.06, 0.16, 0.30], 0).box(x - 0.24, x + 0.24, 0.47, 0.6, -0.72, -0.42, 'd'); M.paint(COL.white, 3).tube([[0.1, 0.47, 0.1], [0.1, 0.56, 0.1]], 0.07, 9); for (const [x, z] of [[-0.15, 0.2], [0.3, 0.3]]) M.tube([[x, 0.47, z], [x, 0.51, z]], 0.035, 8); }
  },
  // grapes over a frame of pipes, the tea bed in the shade under them
  pergola(M, Lv, R, q, x, z, a) {
    const w = 1.45, d = 1.25, h = 2.25; THINGS.tapchan(M, Lv, R, q); M.paint(COL.iron, 1); for (const s of [-w, w]) for (const t of [-d, d]) M.tube([[s, 0, t], [s, h, t]], 0.028, q ? 4 : 7); for (const s of [-w, w]) M.tube([[s, h, -d], [s, h, d]], 0.022, q ? 4 : 6); for (let k = 0; k < (q ? 2 : 6); k++) M.tube([[-w, h, -d + (k * 2 * d) / (q ? 1 : 5)], [w, h, -d + (k * 2 * d) / (q ? 1 : 5)]], 0.014, 4);
    const ca = Math.cos(a), sa = Math.sin(a), at = (u, v) => [x + u * ca + v * sa, z - u * sa + v * ca];
    if (!q) for (const [s, t] of [[-w, -d], [w, d], [-w, d]]) M.paint([0.12, 0.085, 0.06], 0).tube([[s, 0, t], [s * 0.97, h * 0.5, t * 0.94], [s, h, t]], 0.026, 6);
    for (let k = 0, m = q ? 34 : 110; k < m; k++) { const e = R(), u = (R() * 2 - 1) * (w + 0.2), v = (R() * 2 - 1) * (d + 0.2), side = e > 0.72, [X, Z] = side ? at((R() < 0.5 ? -1 : 1) * (w + 0.05), v) : at(u, v), y = side ? h - R() * R() * 1.7 : h + 0.02 + R() * 0.18, s = 0.36 + R() * 0.22, o = R() * 6.2832; Lv.card([X, y, Z], s, s, [Math.cos(o), 0.1, Math.sin(o)], side ? [0, 1, 0] : [-Math.sin(o), 0.25, Math.cos(o)], [side ? ca : 0, side ? 0.2 : 1, 0], 0.6 + 0.35 * R(), R()); }
  },
  // a shed of whatever was at hand
  shed(M, Lv, R, q) {
    const w = 1.1, d = 0.8, h = 1.85, n = q ? 1 : 12, tone = R() < 0.5 ? OLD : [0.10, 0.17, 0.13];
    for (let k = 0; k < n; k++) { const a = -w + (2 * w * k) / n, b = -w + (2 * w * (k + 1)) / n - (q ? 0 : 0.012); M.paint(tone, 0, 0.72 + R() * 0.5).quad([[a, 0, d], [b, 0, d], [b, h + 0.12, d], [a, h + 0.12, d]], [0, 0, 1]); M.quad([[a, 0, -d], [b, 0, -d], [b, h - 0.12, -d], [a, h - 0.12, -d]], [0, 0, -1]); }
    for (const s of [-w, w]) for (let k = 0, m = q ? 1 : 9; k < m; k++) { const a = -d + (2 * d * k) / m, b = -d + (2 * d * (k + 1)) / m - (q ? 0 : 0.012); M.paint(tone, 0, 0.72 + R() * 0.5).quad([[s, 0, a], [s, 0, b], [s, h + (b / d) * 0.12, b], [s, h + (a / d) * 0.12, a]], [Math.sign(s), 0, 0]); }
    const m = q ? 1 : 16; for (let k = 0; k < m; k++) { const a = -w - 0.15 + ((2 * w + 0.3) * k) / m, b = a + (2 * w + 0.3) / m, y = (i) => (q ? 0 : (i & 1) * 0.035); M.paint(SLATE, 0, k % 5 ? 1 : 0.8).quad([[a, h - 0.14 + y(k), -d - 0.15], [b, h - 0.14 + y(k + 1), -d - 0.15], [b, h + 0.17 + y(k + 1), d + 0.25], [a, h + 0.17 + y(k), d + 0.25]], [q ? 0 : k & 1 ? 0.5 : -0.5, 1, -0.2]); }
    M.paint([0.16, 0.10, 0.06], 0).box(-0.35, 0.35, 0.05, 1.7, d, d + 0.03); M.paint(COL.iron, 1).box(0.18, 0.3, 0.85, 0.93, d + 0.03, d + 0.06); if (!q) { for (const y of [0.35, 1.4]) M.box(-0.35, 0.05, y, y + 0.05, d + 0.03, d + 0.042); for (const [x, r] of [[-0.6, 0.12], [0.75, 0.2], [0.2, 0.15]]) M.paint(COL.conc, 0).box(x - r, x + r, h + 0.1, h + 0.2, -0.1, 0.12, 'd'); }
  },
};
// what stands on the free spots of a yard, by its kind: green, cars, renewed, neglected, old houses
export const SPOTS = [
  [['lilac', 0.40], ['bloom', 0.66], ['table', 0.74], [0, 0.86], [1, 0.92], [2, 0.945], [3, 1]],
  [['lilac', 0.20], ['table', 0.32], [0, 0.54], [1, 0.60], [2, 0.68], [3, 0.82], ['junk', 0.90], ['weeds', 1]],
  [['ball', 0.36], ['bench', 0.62], ['young', 0.88], [3, 1]],
  [['weeds', 0.52], ['junk', 0.66], ['lilac', 0.78], [1, 0.88], [2, 0.96], [3, 1]],
  [['lilac', 0.20], ['bloom', 0.32], ['firewood', 0.48], ['pergola', 0.68], ['tapchan', 0.80], ['shed', 1]],
];
export const spotOf = (type, t) => SPOTS[type || 0].find((s) => t < s[1])[0];
// half sizes of what one cannot walk through
export const SOLID = { shed: [2.2, 1.6, 2], firewood: [2, 0.6, 1.2], tapchan: [2.0, 1.7, 0.5], pergola: [2.0, 1.7, 0.5], bench: [1.8, 0.6, 0.9], junk: [1.8, 0.8, 0.8], table: [1.9, 0.8, 0.8] };

// playground of a renewed yard: soft two-coloured floor, plastic and powder paint. Collisions of the old one (yards.js) fit it.
export function playgroundModern(q) {
  const M = new Mesher(q ? 4000 : 16000).frame({ elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }), n = q ? 5 : 10, T = (c, p, r = 0.05, b = 0, sf = 3) => M.paint(c, sf).tube(p, r, n, b);
  const TERRA = [0.24, 0.085, 0.055], MINT = [0.10, 0.20, 0.13], SUN = [0.72, 0.42, 0.03], SEA = [0.03, 0.22, 0.36], RASP = [0.50, 0.04, 0.09], LIME = [0.28, 0.45, 0.05];
  M.paint(TERRA, 0).box(-6, 6, -0.05, 0.03, -4.75, 4.75, 'd'); M.paint(COL.conc, 0, 1.1); for (const z of [-4.83, 4.75]) M.box(-6.08, 6.08, -0.05, 0.07, z, z + 0.08, 'd'); for (const x of [-6.08, 6]) M.box(x, x + 0.08, -0.05, 0.07, -4.75, 4.75, 'd');
  M.paint(MINT, 0); cap(M, -3.4, 0.036, 1.6, 2.4, q ? 14 : 36); cap(M, 4.2, 0.036, 1.8, 1.6, q ? 12 : 30); M.paint([0.30, 0.22, 0.06], 0); cap(M, 1.4, 0.036, -2.4, 2.1, q ? 14 : 36);
  // tower: four posts with caps, deck, bubble panel, two-pitched plastic roof, a slide and a net
  for (const [x, z] of [[1.15, -3.7], [2.45, -3.7], [1.15, -2.4], [2.45, -2.4]]) { T(SEA, [[x, 0, z], [x, 2.75, z]], 0.065); M.paint(SUN, 3); cap(M, x, 2.76, z, 0.08, n); }
  M.paint(COL.dark, 3).box(1.1, 2.5, 1.3, 1.37, -3.75, -2.35); for (const s of [-1, 1]) { M.paint(RASP, 3).quad([[1.8, 3.35, -3.95], [1.8 + s * 0.95, 2.72, -3.95], [1.8 + s * 0.95, 2.72, -2.15], [1.8, 3.35, -2.15]], [s * 0.6, 0.8, 0]); M.paint(s > 0 ? LIME : SUN, 3).box(1.8 + s * 0.66 - 0.02, 1.8 + s * 0.66 + 0.02, 1.37, 2.1, -3.65, -2.45); }
  M.paint(SUN, 3).box(1.2, 2.4, 1.37, 2.05, -3.73, -3.69); M.paint(SEA, 3); if (!q) for (const x of [1.55, 2.05]) M.disc(x, 1.72, -3.735, 0.13, 14);
  const S = (t) => [1.36 * (1 - t) ** 1.35 + 0.2, -2.36 + t * 2.9], k = q ? 5 : 12; for (let i = 0; i < k; i++) { const [a, b] = [S(i / k), S((i + 1) / k)], N = [0, a[1] - b[1] < 0 ? b[1] - a[1] : 1, a[0] - b[0]]; M.paint(SUN, 3).quad([[1.53, a[0], a[1]], [2.07, a[0], a[1]], [2.07, b[0], b[1]], [1.53, b[0], b[1]]], N); for (const x of [1.5, 2.1]) M.quad([[x, a[0] - 0.03, a[1]], [x, a[0] + 0.2, a[1]], [x, b[0] + 0.2, b[1]], [x, b[0] - 0.03, b[1]]], [x < 1.8 ? -1 : 1, 0.2, 0]); }
  // swing with a rubber seat and a nest
  for (const x of [-5.1, -2.1]) T(LIME, [[x, 0, -3.95], [x, 2.35, -3.15], [x, 2.35, -3.05], [x, 0, -2.25]], 0.055, 0.1); T(SEA, [[-5.2, 2.36, -3.1], [-2.0, 2.36, -3.1]], 0.06);
  for (const s of [-0.22, 0.22]) T(COL.steel, [[-4.5 + s, 0.52, -3.1], [-4.5 + s, 2.33, -3.1]], 0.008, 0, 4); M.paint(COL.tyre, 3).box(-4.75, -4.25, 0.49, 0.53, -3.22, -2.98);
  { const P = []; for (let i = 0; i <= (q ? 8 : 20); i++) { const a = (i / (q ? 8 : 20)) * 6.2832; P.push([-3.0 + Math.cos(a) * 0.5, 0.5, -3.1 + Math.sin(a) * 0.5]); } T(RASP, P, 0.045); if (!q) for (let i = -3; i < 4; i++) { const l = Math.sqrt(0.23 - (i * 0.14) ** 2 * 0.98 + 0.02) || 0.1; T(COL.wire, [[-3 - l, 0.5, -3.1 + i * 0.14], [-3 + l, 0.5, -3.1 + i * 0.14]], 0.008, 0, 0); T(COL.wire, [[-3 + i * 0.14, 0.5, -3.1 - l], [-3 + i * 0.14, 0.5, -3.1 + l]], 0.008, 0, 0); } for (const s of [-1, 1]) for (const t of [-1, 1]) T(COL.steel, [[-3 + s * 0.35, 0.5, -3.1 + t * 0.35], [-3 + s * 0.12, 2.33, -3.1]], 0.007, 0, 4); }
  // sandpit with seats, riders on springs, round about
  for (const s of [-1, 1]) { M.paint(LIME, 3).box(-4.7, -2.1, 0, 0.32, 1.6 + s * 1.25 - 0.08, 1.6 + s * 1.25 + 0.08, 'd'); M.paint(SEA, 3).box(-3.4 + s * 1.25 - 0.08, -3.4 + s * 1.25 + 0.08, 0, 0.32, 0.4, 2.8, 'd'); } M.paint([0.50, 0.40, 0.24], 0).box(-4.6, -2.2, 0, 0.18, 0.4, 2.8, 'dlrfb');
  for (const [x, z, c] of [[0.4, 2.6, RASP], [1.9, 3.1, SEA]]) { const P = []; for (let i = 0; i <= (q ? 6 : 28); i++) { const a = (i / (q ? 6 : 28)) * 6.2832 * (q ? 0 : 4); P.push([x + Math.cos(a) * 0.09, 0.03 + (i / (q ? 6 : 28)) * 0.36, z + Math.sin(a) * 0.09]); } T(COL.dark, P, 0.014, 0, 1); M.paint(c, 3).box(x - 0.42, x + 0.36, 0.4, 0.62, z - 0.07, z + 0.07).box(x + 0.2, x + 0.48, 0.6, 0.95, z - 0.06, z + 0.06); T(COL.dark, [[x + 0.22, 0.8, z - 0.2], [x + 0.22, 0.8, z + 0.2]], 0.016); }
  M.paint(COL.steel, 4); cap(M, 4.2, 0.16, 1.8, 0.98, q ? 10 : 26); T(COL.steel, [[4.2, 0, 1.8], [4.2, 0.95, 1.8]], 0.05, 0, 4); for (let i = 0; i < 4; i++) { const a = i * 1.571 + 0.4; T(RASP, [[4.2 + Math.cos(a) * 0.88, 0.16, 1.8 + Math.sin(a) * 0.88], [4.2 + Math.cos(a) * 0.85, 0.95, 1.8 + Math.sin(a) * 0.85], [4.2, 0.95, 1.8]], 0.024, 0.08); }
  // bars for the older ones along the edge, benches
  for (const x of [3.7, 5.1]) T(COL.dark, [[x, 0, -4.2], [x, 2.35, -4.2]], 0.05); T(SUN, [[3.7, 2.3, -4.2], [5.1, 2.3, -4.2]], 0.022); T(COL.dark, [[5.1, 0, -2.9], [5.1, 1.9, -2.9]], 0.05); T(SUN, [[5.1, 1.85, -4.2], [5.1, 1.85, -2.9]], 0.022); for (const z of [-3.9, -3.4]) T(SUN, [[4.0, 0, z], [4.0, 1.2, z], [4.9, 1.2, z], [4.9, 0, z]], 0.022, 0.06);
  for (const x of [-4, 3.6]) { for (const s of [-0.7, 0.7]) T(COL.dark, [[x + s, 0, 4.45], [x + s, 0.42, 4.45], [x + s, 0.42, 4.1], [x + s, 0, 4.05]], 0.025, 0.05); for (let i = 0; i < 4; i++) M.paint([0.27, 0.13, 0.055], 0, 0.85 + (i % 3) * 0.12).box(x - 0.95, x + 0.95, 0.44, 0.475, 4.06 + i * 0.11, 4.155 + i * 0.11); }
  return M.geometry();
}
