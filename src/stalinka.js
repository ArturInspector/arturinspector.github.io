// Stalinkas of the old centre close by: three or four floors of plaster over a rusticated ground floor, put together from the cells
// that scripts/blender/flats/walls.py modelled and baked. Which windows wear a cornice, where the balconies hang and whether they
// have a balustrade or a plain railing goes by the house. From afar towers.js draws the same columns.
import * as THREE from 'three';
import { KIT_W } from './panelKit.js';

const lin = (c) => c.map((x) => Math.pow(x, 2.2));
const WOOD = [[0.86, 0.85, 0.80], [0.80, 0.78, 0.70], [0.42, 0.26, 0.14], [0.36, 0.22, 0.13]].map(lin), PVC = lin([0.92, 0.92, 0.90]), IRON = lin([0.22, 0.22, 0.22]), PALE = lin([0.80, 0.80, 0.76]), TIN = lin([0.52, 0.53, 0.53]);
const OAK = [[0.36, 0.22, 0.12], [0.30, 0.20, 0.14], [0.25, 0.28, 0.22], [0.42, 0.30, 0.20]].map(lin), RAIL = [[0.74, 0.73, 0.66], [0.50, 0.41, 0.33], [0.70, 0.66, 0.58], [0.52, 0.53, 0.50]].map(lin);

// what near and far must agree on: 'stair', 'bal' or 'win' for a column of the long sides
export function stalColumn(h, side, n, i) {
  if (side > 1) return 'win';
  const ns = Math.max(1, Math.floor(n / 4)), off = Math.floor((n - ns * 4) / 2), k = i - off;
  if (side === 0) { for (let s = 0; s < ns; s++) if (i === Math.min(n - 1, off + 4 * s + 2)) return 'stair'; }
  if (k < 0 || k >= ns * 4 || i === 0 || i === n - 1) return 'win';
  return k % 4 === (side ? 1 : 0) && (side || h.seed < 0.5) ? 'bal' : 'win';
}
// the plain ones of the fifties (four floors, most of them) have no mouldings and iron railings
export const stalPlain = (h) => h.levels > 3 && (h.seed * 7.3) % 1 < 0.55;
// 0 open, 1 old sashes, 2 plastic: people have glazed the half of them
export const stalShut = (h, hashN, side, f, i) => { const q = hashN(h.id, side * 100 + i, f, 6); return q < 0.55 ? 0 : q < 0.75 ? 1 : 2; };
// colour of the sheet round a balcony, and whether an open one on a plain house has iron bars instead
export const stalRail = (h, hashN, side, f, i) => (stalPlain(h) ? RAIL[Math.floor(hashN(h.id, side * 1000 + f * 100 + i, 2) * 4)] : h.trim);
export const stalBars = (h, hashN, side, f, i) => hashN(h.id, side * 1000 + f * 100 + i, 61) < 0.6;

export function genStal(h, k, Acc, hashN) {
  const { box, quad, hbox, band, dish, grid, fac } = k, S = h.S, K = {}, wt = h.wallTop, plain = stalPlain(h), g0 = h.y0;
  const H = (...v) => hashN(h.id, ...v), dirt = 0.5 + h.seed * 0.5, M = new THREE.Matrix4(), T = new THREE.Matrix4();
  const cell = (name, W, x, y, w, acc = h.trim, frm = PVC, sy = 1, tint = h.tint) => {
    M.multiplyMatrices(W, T.makeTranslation(x, y, 0)).multiply(T.makeScale(w / KIT_W, sy, 1));
    (K[name] ??= new Acc(4)).push(M, [tint[0], tint[1], tint[2], dirt], [0, 0, H(x, y, W.elements[12]), g0], [acc[0], acc[1], acc[2], 0], [frm[0], frm[1], frm[2], 0]);
  };
  const gz = -0.255;
  for (const fw of fac) {
    const { W, side } = fw, long = side < 2, n = Math.max(1, Math.round(fw.len / S.cell)), w = fw.len / n, kk = w / KIT_W;
    for (let i = 0; i < n; i++) {
      const x = i * w, c = stalColumn(h, side, n, i), X = (v) => x + v * kk;
      // ground floor: portal or window between the stones
      if (c === 'stair') {
        const d = OAK[Math.floor(H(1, 12) * 4)];
        cell('s_entr', W, x, 0, w, h.trim, d); cell('s_door', W, x, 0, w, h.trim, d);
        quad(fw, X(0.92), 2.66, -0.32, 1.36 * kk, 0.48, 11, d, 2, 0.97, 0.9, 2.5, 2.2);
        box(fw, X(0.88), X(2.32), 3.32, 3.46, 0.16, 0.30, 17, lin([0.85, 0.85, 0.80]));
        box(fw, X(2.75), X(2.75) + 0.34, 1.9, 2.15, 0, 0.03, 8, lin([0.20, 0.35, 0.60]), 0.1);
      } else {
        cell(long && i % 2 === 0 ? 'plinth_v' : 'plinth', W, x, 0, w);
        const key = side * 1000 + i, wd = H(key, 1) < 0.35, fr = wd ? WOOD[Math.floor(H(key, 3) * 4)] : PVC;
        if (!long && (i === 0 || i === n - 1) && n > 3) cell('s_gblank', W, x, S.P, w);
        else {
          cell(wd ? 's_gwin_w' : 's_gwin_p', W, x, S.P, w, h.trim, fr);
          quad(fw, X(0.9), S.P + 0.95, gz, 1.4 * kk, 1.95, 11, fr, w, H(key, 5), H(key, 9), 3.8, 0.95);
          if (H(key, 31) < 0.7) grid(fw, X(0.86), S.P + 0.90, 0.05, 1.48 * kk, 2.04, H(32) < 0.6 ? IRON : PALE, H(key, 34) < 0.5 ? 6 : 7);
        }
      }
      for (let f = 1; f < h.levels; f++) {
        const y = h.floorY(f), key = side * 1000 + f * 100 + i, apt = side * 1000 + f * 100 + (i >> 1), wd = H(apt, 1) < 0.35, fr = wd ? WOOD[Math.floor(H(apt, 3) * 4)] : PVC, lit = H(apt, 9), cur = H(key, 5);
        if (c === 'stair') { cell('s_stair', W, x, y, w, h.trim, WOOD[0]); quad(fw, X(1.0), y + 1.2, gz + 0.01, 1.2 * kk, 1.6, 11, WOOD[0], w, 0.97, 0.95, 2.5, 1.2); continue; }
        if (!long && (i === 0 || i === n - 1) && n > 3) { cell('s_blank', W, x, y, w); continue; }
        if (c === 'bal') {
          const how = stalShut(h, hashN, side, f, i), rc = stalRail(h, hashN, side, f, i);
          cell(wd ? 's_bdoor_w' : 's_bdoor_p', W, x, y, w, h.trim, fr);
          quad(fw, X(0.9), y + 0.1, gz, 1.4 * kk, 2.6, 11, fr, w, cur, lit, 3.8, 0.1);
          if (!how) { const bars = plain && stalBars(h, hashN, side, f, i); cell(!plain ? 's_bal' : bars ? 'bal_bars' : 'bal_sheet', W, x, y, w, bars ? IRON : rc); }
          else {
            const sy = 3.12 / 2.8, z = how === 1 ? 0.905 : 0.935, e = how === 1 ? 0.2 : 0.18, y0 = y + 1.04 * sy, hh = 1.55 * sy, sash = how === 1 ? WOOD[Math.floor(H(key, 7) * 2)] : PVC;
            cell(how === 1 ? 'bal_wood' : 'bal_pvc', W, x, y, w, rc, sash, sy);
            quad(fw, X(e), y0, z, (KIT_W - 2 * e) * kk, hh, 12, sash, w, H(key, 7), lit, z, 1.0);
            quad(fw, X(e), y0, 0, z, hh, 12, sash, z, 0.9, lit, 0.6, 1.0, -1); quad(fw, X(KIT_W - e), y0, z, z, hh, 12, sash, z, 0.9, lit, 0.6, 1.0, 1);
          }
          if (how && f === h.levels - 1) box(fw, X(0.08), X(3.12), y + 2.90, y + 2.95, 0, 1.1, 10, TIN, 0.6, 1);
          continue;
        }
        cell(wd ? 's_win_w' : 's_win_p', W, x, y, w, h.trim, fr);
        quad(fw, X(0.9), y + 0.8, gz, 1.4 * kk, 1.95, 11, fr, w, cur, lit, 3.8, 0.8);
        if (!plain) cell(f === 1 ? 's_trim2' : 's_trim', W, x, y, w);
        if (H(key, 2) < (long ? 0.2 : 0.08)) { const ax = H(key, 8) < 0.5 ? X(2.42) : X(0.78) - 0.8; if (ax > x - 0.05 && ax + 0.8 < x + w + 0.05) box(fw, ax, ax + 0.8, y + 0.15, y + 0.7, 0.05, 0.32, 11, lin([0.86, 0.86, 0.84]), 0.15); }
        else if (H(key, 43) < 0.05) dish(fw, X(2.5), y + 1.2, 0, 0.8);
      }
      if (!plain) cell('s_corn', W, x, wt, w);
    }
    // corners: every one is the right end of one side
    if (!plain) {
      cell('s_ccorn', W, fw.len, wt, KIT_W);
      for (let f = 1; f < h.levels; f++) cell('s_quoin', W, fw.len, h.floorY(f), KIT_W);
    }
    // downpipes
    if (long) {
      const xs = [0.95 * kk * 0.4, fw.len - 0.38];
      for (let i = 4; i < n - 2; i += 4) xs.push(i * w);
      for (const px of xs) {
        const z = plain ? 0.1 : 0.17;
        box(fw, px - 0.055, px + 0.055, 0.35, wt - 0.3, z, z + 0.11, 10, TIN, 0.35);
        box(fw, px - 0.055, px + 0.055, 0.12, 0.35, z, z + 0.4, 10, TIN, 0.5);
        box(fw, px - 0.13, px + 0.13, wt - 0.32, wt - 0.05, z - 0.05, z + 0.2, 10, TIN, 0.4);
        for (let y = 1.5; y < wt - 0.5; y += 2.2) box(fw, px - 0.01, px + 0.01, y, y + 0.04, 0, z + 0.02, 12, IRON, 0.6);
      }
    }
  }
  if (plain) { band(wt - 0.18, wt, 0.10, 0.3, 2, h.trim, 0, 1); band(wt - 0.06, wt + 0.03, 0.42, 0.3, 16, lin([0.46, 0.30, 0.18])); }
  const nc = Math.max(2, Math.round(h.L / 12)), rh = Math.min(4.5, h.D * 0.32);
  for (let q = 0; q < nc; q++) {
    const x = -h.L / 2 + ((q + 0.5) * h.L) / nc, z = (q % 2 ? 1 : -1) * h.D * 0.12;
    hbox(x - 0.35, x + 0.35, wt + 1.0, wt + rh + 0.9, z - 0.3, z + 0.3, 2, h.tint);
    hbox(x - 0.42, x + 0.42, wt + rh + 0.9, wt + rh + 1.0, z - 0.37, z + 0.37, 10, TIN, 0.5);
  }
  const out = k.pack();
  out.kit = Object.fromEntries(Object.entries(K).map(([q, a]) => [q, a.pack()]));
  return out;
}
