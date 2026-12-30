import * as THREE from 'three';
import { SIDEWALK_Y } from './config.js';
import { WEAR } from './lawn.js';
import { THINGS, SOLID, spotOf } from './yardThings.js';
import { Mesher, Leaves, COL, detailMaterial, loadLaundry, washLine, washRack, acUnit, dish, gasDrop, carpet, flowers, gardenFence, swan, table, oddment } from './detailKit.js';

// Lived-in details of the upper city. A house (genUp in sovietHouses.js) only says where things could hang: windows, balconies,
// entrances, strips of free ground. The table below decides what hangs there, from the house number, its side of the world and
// how well its yard is kept, so every yard differs and is always the same. All of one house is ONE mesh, built ahead in slices of
// a few ms: full up to FULL metres, simplified up to LITE, nothing behind.

const FULL = 46, LITE = 125, SLICE = 1.6, KEEP = 26;
const POOL = [];            // Meshers to use again: a house fills a few megabytes, geometry() copies them out
const mesher = () => { const M = POOL.pop() || new Mesher(24000); M.n = M.ni = 0; M.pat = 0; return M; };

// chance per place. k: 0 = neglected .. 1 = cared for, sun: 0..1 of the wall, f: floor
export const RULES = {
  rack: ({ k, sun, f }) => (f < 1 ? 0 : (0.10 + 0.5 * sun) * (1.05 - 0.3 * k)),            // washing on a frame before an open balcony
  inner: () => 0.55,                                                                        // a line inside a loggia
  sill: ({ sun, f, k }) => (f < 1 ? 0 : 0.10 * sun * (1.2 - 0.6 * k)),                      // a small frame under a window
  carpet: ({ sun }) => 0.07 * sun,
  ac: ({ f, k, sun }) => (f ? 0.17 + 0.16 * sun + 0.08 * k : 0.10),
  dish: ({ k }) => 0.13 - 0.05 * k,
  pots: ({ k }) => 0.05 + 0.32 * k,
  garden: ({ k }) => 0.45 + 0.5 * k,
  vine: ({ k }) => 0.12 + 0.22 * k,
};

const fr = (v) => v - Math.floor(v);
const hash = (...a) => { let h = 2166136261; for (const v of a) { h ^= Math.floor(v * 16) | 0; h = Math.imul(h, 16777619); h ^= h >>> 13; } h = Math.imul(h ^ (h >>> 16), 2246822519); h ^= h >>> 13; return (h >>> 0) / 4294967296; };
const rng = (s0) => { let s = Math.floor(s0 * 4294967295) >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const smooth = (x, z) => { const a = Math.floor(x), b = Math.floor(z), u = x - a, v = z - b, s = u * u * (3 - 2 * u), t = v * v * (3 - 2 * v), h = (i, j) => hash(a + i, b + j, 77); return (h(0, 0) * (1 - s) + h(1, 0) * s) * (1 - t) + (h(0, 1) * (1 - s) + h(1, 1) * s) * t; };
const SAT = [0.36, 0.93];       // where the television satellites hang, seen from Bishkek (south is +z)
const _q = new THREE.Matrix4();

function* buildHouse(h, an, q) {
  const id = h.rec.id, M = mesher(), Lv = new Leaves(), base = h.y0, c = [h.cx, base, h.cz];
  M.org = c;
  const kept = 0.55 * smooth(h.cx / 140, h.cz / 140) + 0.45 * hash(id, 5), taken = new Map(), fac = an.fac;
  const slot = (a, x0, x1) => { const k = a.side * 100 + a.f, l = taken.get(k) || []; if (l.some((s) => x0 < s[1] && x1 > s[0])) return false; l.push([x0, x1]); taken.set(k, l); return true; };
  const wall = fac.map((fw) => { const e = fw.W.elements; return { sun: Math.max(0, Math.min(1, 0.15 + e[10] * 0.85 + e[8] * 0.1)), yaw: Math.atan2(SAT[0] * e[0] + SAT[1] * e[2], SAT[0] * e[8] + SAT[1] * e[10]) }; });
  let n = 0;
  for (const a of an.list) {
    if (++n % (q ? 24 : 5) === 0) yield;
    const w = wall[a.side], R = rng(hash(id, a.key, 11)), T = { k: kept, sun: w.sun, f: a.f }, face = Math.abs(w.yaw) < 1.25;
    M.frame(fac[a.side].W);
    if (a.t === 'bal') {
      const { x0, x1, y, z } = a;
      if (!a.how) {
        if (a.log) { if (R() < RULES.inner(T)) { const kd = R(); for (const d of q ? [0.25] : [0.2, 0.45]) washLine(M, x0 + 0.1, x1 - 0.1, y + 2.15, z - d, R, q, kd, 0.8); } }
        else if (!a.over && R() < RULES.rack(T)) washRack(M, x0 + 0.05, x1 - 0.05, y + 1.02, z, 0.75 + R() * 0.25, R, q);
        else if (R() < RULES.carpet(T) * 1.6) { const s = x0 + 0.2 + R() * 0.5; carpet(M, s, s + 1.3 + R() * 0.5, y + 1.02, z - 0.02, R, q); }
        else if (R() < RULES.pots(T)) for (let i = 0; i < 3; i++) if (R() < 0.75) { const x = x0 + 0.35 + i * ((x1 - x0 - 0.7) / 2); M.paint(R() < 0.7 ? COL.terra : COL.brown, 0).box(x - 0.24, x + 0.24, y + 0.8, y + 0.96, z + 0.01, z + 0.17); if (!q) flowers(M, x, y + 0.95, z + 0.09, 0.48, 0.12, R, q, 0.24); }
      } else if (R() < RULES.sill(T) * 1.3 && !a.over) washRack(M, x0 + 0.2, x1 - 0.2, y + 1.02, z, 0.6, R, q, true);
      if (R() < RULES.ac(T) * (a.log ? 0.5 : 1.2)) acUnit(M, R() < 0.5 ? x0 + 0.1 : x1 - 0.95, y + 0.2, z, R, q, 0.4 + R());
      else if (face && R() < RULES.dish(T)) dish(M, x1 - 0.4, y + 1.3 + R() * 0.3, z, w.yaw, R, q);
    } else if (a.t === 'win') {
      if (R() < RULES.ac(T)) {
        const s = R(), at = s < 0.45 ? [a.x1 + 0.1, a.y0 - 0.5 + R() * 0.3] : s < 0.7 ? [a.x0 - 0.95, a.y0 - 0.5 + R() * 0.3] : [(a.x0 + a.x1) / 2 - 0.39 + (R() - 0.5) * 0.5, a.y0 - 0.66];
        if (at[0] > 0.1 && slot(a, at[0] - 0.05, at[0] + 0.92)) acUnit(M, at[0], at[1], 0, R, q, 0.3 + R() * 1.2);
      }
      if (face && R() < RULES.dish(T) && slot(a, a.x1 + 0.12, a.x1 + 0.9)) dish(M, a.x1 + 0.5, a.y0 + 0.5 + R() * 0.5, 0, w.yaw, R, q);
      if (!a.over && R() < RULES.sill(T) && slot(a, a.x0 + 0.05, a.x1 - 0.05)) washRack(M, a.x0, a.x1, a.y0 - 0.06, 0, 0.5, R, q, true);
      else if (a.f && !q && R() < RULES.pots(T) * 0.35) { M.paint(COL.terra, 0).box(a.x0 + 0.15, a.x1 - 0.15, a.y0, a.y0 + 0.15, 0.02, 0.18); flowers(M, (a.x0 + a.x1) / 2, a.y0 + 0.14, 0.1, a.x1 - a.x0 - 0.35, 0.1, R, q, 0.22); }
    }
  }
  yield;
  // gas: one main over the ground floor, a П over every porch, risers with a tap on every floor, the drop with its cabinet
  {
    const fw = fac[0], W = fw.W, S = h.S, py = S.P + S.fh - 0.32, hop = 0.62, z = 0.15, col = h.gasCol = hash(id, 21) < 0.72 ? COL.gas : hash(id, 22) < 0.6 ? COL.gasOld : COL.gasBlue, sd = q ? 4 : 8;
    M.frame(W).paint(col, 1);
    const ok = (i) => i >= 0 && i < fw.n && !fw.jt[i] && !h.shopCells.has(i);
    for (let i = 0; i < fw.n; i++) {
      if (!ok(i) || ok(i - 1)) continue;
      let j = i; while (ok(j + 1)) j++;
      const a = i * fw.w + 0.3, b = (j + 1) * fw.w - 0.3, P = [[a, py, z]];
      for (const e of an.ents) if (e * fw.w >= i * fw.w - 0.1 && e <= j) { const m = (e + 0.5) * fw.w; if (m - 1.75 > a && m + 1.75 < b) P.push([m - 1.75, py, z], [m - 1.75, py + hop, z], [m + 1.75, py + hop, z], [m + 1.75, py, z]); }
      P.push([b, py, z]); M.paint(col, 1).tube(P, 0.03, sd, 0.09);
      if (!q) { M.paint(COL.iron, 1); for (let x = a + 0.8; x < b; x += 2.6) if (!an.ents.some((e) => Math.abs((e + 0.5) * fw.w - x) < 1.9)) M.box(x - 0.012, x + 0.012, py - 0.035, py - 0.02, 0, z + 0.04).box(x - 0.012, x + 0.012, py - 0.035, py + 0.05, z + 0.035, z + 0.045); }
      gasDrop(M, a, py, z, col, q);
    }
    yield;
    const top = S.P + (h.levels - 1) * S.fh + 1.35;
    for (const e of an.ents) for (const s of [-1, 1]) {
      yield;
      const i = s > 0 ? e + 1 : e - 1; if (!ok(i)) continue;
      const x = s > 0 ? i * fw.w + 0.24 : (i + 1) * fw.w - 0.24; if (s < 0 && hash(id, e, 23) < 0.4) continue;
      M.paint(col, 1).tube([[x, py, z], [x, top, z]], 0.019, q ? 3 : 7);
      if (q) continue;
      for (let f = 1; f < h.levels; f++) { const y = S.P + f * S.fh + 0.55; M.paint(col, 1).tube([[x, y, z], [x + s * 0.2, y, z], [x + s * 0.2, y, -0.02]], 0.011, 5, 0.04); M.paint(COL.red, 1).box(x + s * 0.09 - 0.03, x + s * 0.09 + 0.03, y + 0.012, y + 0.02, z - 0.008, z + 0.02); }
    }
    // black cables along the porches and down from the roof: every provider pulled its own
    if (!q) for (const [k, e] of an.ents.entries()) {
      const x = e * fw.w + 0.12; M.paint(COL.wire, 3); for (let j = 0; j < 3; j++) M.tube([[x + j * 0.03, S.P + S.fh, 0.02], [x + j * 0.03 + 0.02, h.wallTop * 0.6, 0.015 + j * 0.012], [x + j * 0.02, h.wallTop + 0.1, 0.02]], 0.007, 3);
      M.paint(COL.grey, 1).box(x - 0.1, x + 0.22, S.P + S.fh - 0.02, S.P + S.fh + 0.28, 0, 0.12);
      if (an.ents[k + 1] !== undefined) { const x1 = an.ents[k + 1] * fw.w + 0.12, y = S.P + S.fh + 0.1, P = []; for (let j = 0; j <= 12; j++) { const t = j / 12; P.push([x + (x1 - x) * t, y - Math.abs(Math.sin(t * Math.PI * 4)) * 0.16, 0.03]); } M.paint(COL.wire, 3).tube(P, 0.008, 3); }
    }
    // tin downpipes under a slate roof
    if (h.slate) for (const side of [0, 1]) { const f2 = fac[side]; M.frame(f2.W).paint([0.42, 0.43, 0.43], 1); for (let x = 0.25; x < f2.len; x += (f2.len - 0.5) / Math.max(1, Math.round(f2.len / 16))) { M.tube([[x, h.wallTop - 0.05, 0.3], [x, h.wallTop - 0.4, 0.12], [x, 0.35, 0.12], [x, 0.18, 0.34]], 0.055, q ? 4 : 8, 0.08); } }
  }
  yield;
  // front gardens: one fence for the whole house, what grows is up to whoever lives behind it
  const fence = Math.floor(hash(id, 31) * 3), pal = [[COL.green, COL.green], [COL.blue, COL.white], [COL.sky, COL.yellow], [COL.brown, COL.brown], [COL.red, COL.white]][Math.floor(hash(id, 32) * 5)];
  const grow = (W, x, y, z, w, hh, d, m, R) => {         // a bush of leaf cards; the leaf shader works in the frame of the house
    const e = W.elements, P = (a, b, g) => [e[0] * a + e[8] * g + e[12] - c[0], b, e[2] * a + e[10] * g + e[14] - c[2]];
    for (let i = 0; i < m; i++) { const a = R() * 6.2832, t = Math.sqrt(R()), v = R(), k = Math.sqrt(1 - (v * 0.9) ** 2), p = P(x + Math.cos(a) * t * k * w * 0.36, y + hh * (0.3 + v * 0.45), z + Math.sin(a) * t * k * d * 0.36), o = R() * 6.2832, s = 0.55 + R() * 0.35, N = [Math.cos(a) * t, 0.55 + v, Math.sin(a) * t]; Lv.card(p, w * s, hh * s * 0.9, [Math.cos(o), 0, Math.sin(o)], [0, 1, 0], [N[0] * e[0] + N[2] * e[8], N[1], N[0] * e[2] + N[2] * e[10]], 0.45 + 0.55 * v, R()); }
  };
  for (const g of h.gardens || []) {
    const R = rng(hash(id, g.side, g.x0, 33)), W = fac[g.side].W, w = g.x1 - g.x0, d = g.z1 - g.z0, m = (g.z0 + g.z1) / 2;
    yield;
    M.frame(W);
    M.paint(COL.soil, 0, 0.8).box(g.x0, g.x1, -0.05, 0.035, g.z0 - 0.08, g.z1, 'd');
    gardenFence(M, g.x0, g.x1, g.z0 - 0.05, g.z1, R() < 0.85 ? fence : 1, pal, R, q); yield;
    for (let x = g.x0 + 0.7; x < g.x1 - 0.6; x += 1.1 + R() * 1.5) {
      const t = R();
      if (t < 0.42) { const s = 0.8 + R() * 0.9; grow(W, x, 0.02, m - 0.15, s * 1.15, s * (0.9 + R() * 0.5), Math.min(d, s), q ? 7 : 11, R); x += s * 0.4; }
      else if (t < 0.78) flowers(M, x, 0.03, m + d * 0.12, 1.1, d * 0.6, R, q, R() < 0.5 ? 0.42 : 0.6);
      else if (t < 0.93) flowers(M, x, 0.03, g.z0 + 0.35, 0.9, 0.35, R, q, 1.5);
    }
    if (R() < 0.22 && w > 3) swan(M, Lv, g.x0 + 0.6 + R() * (w - 1.6), g.z1 - 0.55, R, q);
    if (R() < RULES.vine({ k: kept })) {                 // a grapevine on strings up to the first or second balcony
      const x = g.x0 + 0.5 + R() * (w - 1.4), top = h.S.P + h.S.fh * (1 + R() * 1.2);
      M.frame(W).paint([0.09, 0.065, 0.045], 0).tube([[x, 0, g.z0 + 0.1], [x + 0.1, 1.1, g.z0 - 0.1], [x - 0.08, 2.2, 0.5], [x + 0.15, top, 0.16]], 0.03, 5);
      const e = W.elements; for (let i = 0, k = q ? 16 : 30; i < k; i++) { const t = i / k, u = x + (R() - 0.5) * (0.7 + t * 2.0), y = 0.7 + t * (top - 0.5), g1 = 0.2 + (1 - t) * 0.45 + R() * 0.12, o = (R() - 0.5) * 1.1, C = Math.cos(o), S = Math.sin(o), s = 0.6 + R() * 0.4; Lv.card([e[0] * u + e[8] * g1 + e[12] - c[0], y, e[2] * u + e[10] * g1 + e[14] - c[2]], s, s, [e[0] * C + e[8] * S * 0.5, 0, e[2] * C + e[10] * S * 0.5], [0, 1, 0], [e[8], 0.35, e[10]], 0.6 + R() * 0.4, R()); }
    }
  }
  yield;
  // litter and butts by the porches
  if (!q) for (const e of an.ents) { const R = rng(hash(id, e, 41)); M.frame(fac[0].W); scatter(M, (e + 0.5) * fac[0].w, 3.6, 3.2, 1.6, Math.round(14 * (1.3 - kept)), R); }
  return [M, Lv];
}

const PAPER = [COL.white, COL.card, COL.sky, COL.red, COL.yellow, [0.05, 0.05, 0.05], [0.08, 0.2, 0.08]];
function scatter(M, x, z, w, d, n, R) {
  for (let i = 0; i < n; i++) {
    const a = x + (R() - 0.5) * 2 * w, b = z + (R() - 0.5) * 2 * d, o = R() * 6.28, s = 0.025 + R() * R() * 0.09, l = s * (0.4 + R() * 0.8), C = Math.cos(o), S = Math.sin(o), y = 0.035;
    M.paint(PAPER[Math.floor(R() * 7)], 0, 0.7 + R() * 0.3);
    if (R() < 0.12) { M.paint(R() < 0.5 ? [0.3, 0.42, 0.45] : [0.08, 0.16, 0.05], 3).tube([[a, y + 0.03, b], [a + C * 0.2, y + 0.03, b + S * 0.2], [a + C * 0.25, y + 0.03, b + S * 0.25]], 0.032, 6); continue; }
    M.quad([[a - C * s, y, b - S * s], [a + S * l, y + 0.012, b - C * l], [a + C * s, y, b + S * s], [a - S * l, y + 0.02 * R(), b + C * l]], [0, 1, 0]);
  }
}

// what stands or hangs round one piece of courtyard equipment (yards.js): kinds 0 playground, 1 court, 2 lines, 3 gazebo, 4 bins
function* buildYard(y, q) {
  const [x, z, yaw, kind, type] = y, R = rng(hash(x, z, 51)), M = mesher(), Lv = new Leaves(), mess = [1, 1.3, 0.15, 2.2, 1.1][type], litter = (a, b, w, d, n) => scatter(M, a, b, w, d, Math.round(n * mess), R);
  M.org = [x, SIDEWALK_Y, z]; M.frame(new THREE.Matrix4().makeRotationY(yaw).setPosition(x, SIDEWALK_Y, z));
  if (kind === 2) {
    for (const l of [-0.8, 0, 0.8]) { if (R() < 0.8) washLine(M, -2.95, 2.95, 2.1, l, R, q, R(), 0.88); else if (!q) M.paint(COL.wire, 0).tube([[-2.95, 2.1, l], [0, 2.05, l], [2.95, 2.1, l]], 0.004, 3); yield; }
    if (R() < 0.8) { const a = -1.1 + R() * 0.4; M.frame(new THREE.Matrix4().makeRotationY(yaw).setPosition(x, SIDEWALK_Y, z)); carpet(M, a, a + 1.6, 1.74, 2.8, R, q); }
    if (!q) { M.paint(COL.basin, 3).tube([[2.2, 0.03, 1.5], [2.2, 0.2, 1.5]], 0.24, 14); litter(0, 0, 3, 2, 6); }
  } else if (kind === 3) {
    
    if (!q) { M.frame(new THREE.Matrix4().makeRotationY(yaw).setPosition(x, SIDEWALK_Y, z)); litter(0, 0, 4, 4, 26); }
  } else if (kind === 4) { if (!q) { litter(0, 1.6, 4, 1.6, 55); yield; litter(0, 0, 7, 5, 30); } }
  else if (kind === 0) {
    const pal = [COL.red, COL.yellow, COL.blue, COL.green, COL.white];      // half-buried tyres along the short sides
    for (const s of [-1, 1]) for (let i = 0; i < 9; i++) { if (R() < [s > 0 ? 0.1 : 1, 0.35, 1, 0.65, 0.2][type]) continue; const b = -4 + i, P = [], k = q ? 6 : 12, w = 0.27 + R() * 0.05; for (let j = 0; j <= k; j++) { const a = (j / k) * Math.PI; P.push([s * 6.35, Math.sin(a) * w, b + Math.cos(a) * w]); } M.paint(pal[(i + (s > 0 ? 2 : 0)) % 5], 0, 0.8).tube(P, 0.085, q ? 4 : 9); }
    if (!q) litter(0, 0, 7, 5.5, 18);
  } else if (!q) litter(0, 0, 12, 7, 24);
  // the free ground about it (spots were checked against trees, paths and cars): lilac, meadow flowers, a table, what gathers in yards
  if (type === 3 && kind !== 1) for (let i = 0; i < 5; i++) { yield; const a = R() * 6.2832, l = [7.5, 0, 3.6, 3.0, 3.4][kind] + R() * 2; M.frame(new THREE.Matrix4().makeRotationY(R() * 6).setPosition(x + Math.sin(a) * l, SIDEWALK_Y, z + Math.cos(a) * l)); THINGS.weeds(M, Lv, R, q); }
  for (const [sx, sz, a, what] of y.spots) {
    yield;
    M.frame(new THREE.Matrix4().makeRotationY(a).setPosition(sx, SIDEWALK_Y, sz));
    if (what === 'lilac') {
      const n = 1 + Math.floor(R() * 3), hh = 1.3 + R() * 1.4;
      for (let i = 0; i < n; i++) {
        const bx = sx - x + (R() - 0.5) * 1.9 * (n - 1), bz = sz - z + (R() - 0.5) * 1.9 * (n - 1), H1 = hh * (0.75 + R() * 0.4), w = H1 * 0.95;
        for (let k = 0, m = q ? 10 : 20; k < m; k++) { const b = R() * 6.2832, v = R(), g = Math.sqrt(1 - (v * 0.92) ** 2) * Math.sqrt(0.25 + 0.75 * R()), s = 0.42 + R() * 0.3, o = R() * 6.2832; Lv.card([bx + Math.cos(b) * g * w * 0.42, H1 * (0.2 + v * 0.62), bz + Math.sin(b) * g * w * 0.42], w * s * 1.1, H1 * s, [Math.cos(o), 0, Math.sin(o)], [0, 1, 0], [Math.cos(b) * g, 0.4 + v, Math.sin(b) * g], 0.42 + 0.58 * v, R()); }
        if (!q) { M.frame(new THREE.Matrix4().makeTranslation(x + bx, SIDEWALK_Y, z + bz)).paint([0.10, 0.075, 0.05], 0); for (let k = 0; k < 4; k++) { const b = k * 1.6 + R(), c = Math.cos(b), s = Math.sin(b); M.tube([[c * 0.05, 0, s * 0.05], [c * 0.16, H1 * 0.3, s * 0.16], [c * 0.3 * w, H1 * 0.65, s * 0.3 * w]], 0.018, 4); } }
      }
    } else if (what === 'bloom') { if (!q) for (let i = 0; i < 4; i++) flowers(M, (R() - 0.5) * 3.4, 0, (R() - 0.5) * 3.4, 1.5, 1.4, R, 1, 0.13 + R() * 0.08); }
    else if (what === 'table') table(M, R, q);
    else if (THINGS[what]) THINGS[what](M, Lv, R, q, sx - x, sz - z, a);
    else oddment(M, what, R, q);
  }
  return [M, Lv];
}

export class CityDetails {
  constructor(set, d, physics, free) {
    const b = set.builder;
    Object.assign(this, { set, physics, shared: b.shared, items: [], jobs: new Map(), ready: new Map(), scale: 1, stats: { slice: 0, built: 0, tris: 0, meshes: 0, wear: 0 } });
    this.mat = detailMaterial(b.shared); this.leaf = b.mats.leaf; this.leafDepth = b.mats.leafDepth;
    this.root = new THREE.Group(); this.root.name = 'CityDetails'; set.holder.add(this.root);
    set.houses.forEach((h, i) => { if (h.series) this.items.push({ h, i }); });
    this.yards = (d.yards || []).map((y) => [y[0], y[1], y[2], y[3], y[4] || 0]); this.lots = d.lots || [];
    const cell = (x, z) => Math.floor(x / 30) * 10007 + Math.floor(z / 30), grid = new Map(), put = (x, z, r) => { const k = cell(x, z), a = grid.get(k); if (a) a.push([x, z, r]); else grid.set(k, [[x, z, r]]); };
    const open = (x, z, r) => { for (let a = -1; a < 2; a++) for (let c = -1; c < 2; c++) for (const p of grid.get(cell(x + a * 30, z + c * 30)) || []) if (Math.hypot(p[0] - x, p[1] - z) < p[2] + r) return false; return true; };
    for (const y of this.yards) put(y[0], y[1], [8, 13, 4.5, 3, 4.5][y[3]]);
    for (const y of this.yards) {
      const R = rng(hash(y[0], y[1], 52)); y.spots = [];
      for (let i = 0; i < 13 && y.spots.length < 7; i++) { const a = R() * 6.2832, l = [9, 14, 6, 4.5, 6.5][y[3]] + R() * 15, x = y[0] + Math.sin(a) * l, z = y[1] + Math.cos(a) * l, t = R(); if (open(x, z, 1.8) && free(null, x, z) && free(null, x + 1.6, z + 1.2) && free(null, x - 1.6, z - 1.2)) { put(x, z, 1.8); const a = R() * 6.28, what = spotOf(y[4], t), box = SOLID[what]; y.spots.push([x, z, a, what]); if (box) physics.addBox(x, z, box[0], box[1], a, box[2]); else if (typeof what === 'number') physics.addCircle(x, z, 0.5, 0.7); } }
    }
    for (const y of this.yards) this.items.push({ y });
    this.wear = new Wear(this);
    this._x = this._z = 1e9; this.go = false;
    loadLaundry().then(() => { this.go = true; this._x = 1e9; }, () => { this.off = true; });
  }
  setScale(k) { if (k !== this.scale) { this.scale = k; this._x = 1e9; } }
  _dist(it, x, z) { return it.h ? this.set._dist(it.h, x, z) : Math.max(0, Math.hypot(x - it.y[0], z - it.y[1]) - 7); }
  update(x, z) {
    if (!this.go) return;
    this.wear.update(x, z);
    const winter = this.shared.uSnow.value > 0.5;
    if (winter !== this.winter) { this.winter = winter; for (const r of this.ready.values()) if (r.leaf) r.leaf.visible = !winter && r.on; }
    if (Math.hypot(x - this._x, z - this._z) > 2.5) {
      const jump = Math.hypot(x - this._x, z - this._z) > 60; this._x = x; this._z = z;
      for (let k = 0; k < this.items.length; k++) { const it = this.items[k], d = this._dist(it, x, z); it.d = d; const F = FULL * this.scale, L = LITE * this.scale; it.want = d < (it.want === 0 ? F + 8 : F) ? 0 : d < (it.want === 1 ? L + 12 : L) ? 1 : 2; }
      this._plan(); if (jump) { this.stats.jump = 0; }
    }
    const t0 = performance.now();
    if (this.full) { const [j, r] = this.full; this.full = null; this._done(j, r); this.stats.last = Math.max(this.stats.last || 0, performance.now() - t0); return; }      // the upload has a frame of its own
    if (!this.queue?.length) return;
    do {
      const j = this.queue[0], t1 = performance.now(); let r;
      if (!j.gen) { const it = j.it; if (it.h) { const m = this.set._mods(it.i, this.set.want.get(it.i) ?? 1); j.gen = buildHouse(it.h, m.an, j.q); this.stats.mods = Math.max(this.stats.mods || 0, performance.now() - t1); continue; } j.gen = buildYard(it.y, j.q); }
      r = j.gen.next(); if (r.done) { this.queue.shift(); this.full = [j, r.value]; break; }
    } while (this.queue.length && performance.now() - t0 < SLICE);
    this.stats.slice = Math.max(this.stats.slice, performance.now() - t0);
  }
  _key(k, q) { return k * 2 + q; }
  _plan() {
    const old = new Map((this.queue || []).filter((j) => j.gen).map((j) => [j.key, j])); this.queue = [];
    this.items.forEach((it, k) => { if (it.want > 1) return; const key = this._key(k, it.want); if (!this.ready.has(key) && this.full?.[0].key !== key) this.queue.push(old.get(key) || { key, k, it, q: it.want }); });
    // what is close and simple first, so nothing is bare for long
    this.queue.sort((a, b) => a.it.d - b.it.d);
    this._show();
  }
  _done(j, [M, Lv]) {
    const g = M.geometry(), l = Lv.geometry(); if (POOL.length < 3) POOL.push(M);
    const r = { mesh: null, leaf: null, on: false }; this.stats.built++;
    if (g) { const m = r.mesh = new THREE.Mesh(g, this.mat); r.tris = g.index.count / 3; m.position.set(...M.org); m.castShadow = !j.q; m.receiveShadow = true; m.name = 'CityDetail'; }
    if (l) { const m = r.leaf = new THREE.Mesh(l, this.leaf); m.position.set(...M.org); m.castShadow = !j.q; m.receiveShadow = true; if (this.leafDepth) m.customDepthMaterial = this.leafDepth; m.name = 'CityDetailLeaves'; }
    for (const m of [r.mesh, r.leaf]) if (m) { m.updateMatrixWorld(); m.matrixAutoUpdate = false; m.visible = false; this.root.add(m); }
    this.ready.set(j.key, r); this._show();
  }
  _show() {
    let tris = 0, n = 0;
    for (const [key, r] of this.ready) {
      const it = this.items[key >> 1], q = key & 1, on = it.want === q || (it.want < 2 && it.want !== q && !this.ready.has(key ^ 1));
      r.on = on; r.used = on ? this._t = (this._t || 0) + 1 : r.used || 0;
      if (r.mesh) r.mesh.visible = on; if (r.leaf) r.leaf.visible = on && !this.winter;
      if (on) { n++; tris += r.tris || 0; }
    }
    this.stats.tris = tris; this.stats.meshes = n;
    if (this.ready.size > KEEP + n) for (const [key, r] of [...this.ready].filter(([, r]) => !r.on).sort((a, b) => a[1].used - b[1].used).slice(0, this.ready.size - KEEP - n)) { for (const m of [r.mesh, r.leaf]) if (m) { this.root.remove(m); m.geometry.dispose(); } this.ready.delete(key); }
  }
}

// Trodden ground: a map of the 192 m round the player that the lawn rules (lawn.js) read, for the ground and its grass alike.
// Paths go the way people walk: from every porch straight to the bins, the lines, the swings; bald spots where they stand.
const SIZE = 192, PX = 512;
class Wear {
  constructor(D) {
    this.D = D; this.cv = document.createElement('canvas'); this.cv.width = this.cv.height = PX;
    this.g = this.cv.getContext('2d', { willReadFrequently: true });
    this.flip = 0; this.data = [0, 1].map(() => { const t = new THREE.DataTexture(new Uint8Array(PX * PX * 2), PX, PX, THREE.RGFormat); t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; return t; });
    this.ox = 1e9;
  }
  _doors() {
    if (this.doors) return; this.doors = [];
    for (const { h } of this.D.items) if (h) for (const p of h.porches || []) this.doors.push([p[0], p[1], h.rec.id]);
  }
  _clear(ax, az, bx, bz) {
    const ph = this.D.physics, n = Math.ceil(Math.hypot(bx - ax, bz - az) / 1.5);
    for (let i = 1; i < n; i++) { const x = ax + ((bx - ax) * i) / n, z = az + ((bz - az) * i) / n; for (const k of ph._queryGrid(ph._polyGrid, x, z, x, z)) { const r = ph.polys[k].ring; let c = false; for (let a = 0, b = r.length - 1; a < r.length; b = a++) if ((r[a][1] > z) !== (r[b][1] > z) && x < ((r[b][0] - r[a][0]) * (z - r[a][1])) / (r[b][1] - r[a][1]) + r[a][0]) c = !c; if (c) return false; } }
    return true;
  }
  _paths(y) {
    if (y.paths) return y.paths;
    const [x, z, , kind] = y, out = y.paths = [];
    const go = (a, b, w) => { if (this._clear(...a, ...b)) out.push([...a, ...b, w, (hash(a[0], b[1], 61) - 0.5) * 0.22]); };
    const near = this.doors.map((d) => [Math.hypot(d[0] - x, d[1] - z), d]).filter((d) => d[0] < 70).sort((a, b) => a[0] - b[0]);
    let k = 0; const seen = new Map();
    for (const [, d] of near) { const n = seen.get(d[2]) || 0; if (n >= (kind === 4 ? 3 : 1) || k >= (kind === 4 ? 7 : 4)) continue; seen.set(d[2], n + 1); k++; go([d[0], d[1]], [x, z], kind === 4 ? 1.0 : 0.75); }
    for (const o of this.D.yards) { const l = Math.hypot(o[0] - x, o[1] - z); if (o !== y && l < 38 && o[0] > x) go([o[0], o[1]], [x, z], 0.7); }
    return out;
  }
  update(x, z) {
    if (!this.job) { if (Math.abs(x - this.ox - SIZE / 2) < 40 && Math.abs(z - this.oz - SIZE / 2) < 40) return; this.job = this._draw(x, z); }
    const t0 = performance.now();
    while (performance.now() - t0 < 1.2) if (this.job.next().done) { this.job = null; break; }
    this.D.stats.wear = Math.max(this.D.stats.wear, performance.now() - t0);
  }
  *_draw(x, z) {
    this._doors(); yield;
    this.ox = Math.round(x / 8) * 8 - SIZE / 2; this.oz = Math.round(z / 8) * 8 - SIZE / 2;
    const g = this.g, s = PX / SIZE, X = (v) => (v - this.ox) * s, Z = (v) => (v - this.oz) * s;
    g.globalCompositeOperation = 'source-over'; g.fillStyle = '#000'; g.fillRect(0, 0, PX, PX); g.globalCompositeOperation = 'lighten'; g.lineCap = 'round';
    const blob = (a, b, r, k) => { const q = g.createRadialGradient(X(a), Z(b), 0, X(a), Z(b), r * s); q.addColorStop(0, `rgb(${k},0,0)`); q.addColorStop(0.55, `rgb(${k * 0.75 | 0},0,0)`); q.addColorStop(1, '#000'); g.fillStyle = q; g.fillRect(X(a) - r * s, Z(b) - r * s, 2 * r * s, 2 * r * s); };
    const inside = (a, b, m) => a > this.ox - m && a < this.ox + SIZE + m && b > this.oz - m && b < this.oz + SIZE + m;
    for (const y of this.D.yards) {
      if (!inside(y[0], y[1], 60)) continue;
      yield; this._paths(y); yield;
      const paved = y[4] === 2, W = paved ? [[1.9, 0, 255]] : [[2.4, 60], [1.6, 130], [1.0, 205], [0.5, 255]];      // a renewed yard has walks
      for (const [a, b, c, d, w, bow] of this._paths(y)) for (const [k, v, u = 0] of W) { g.lineWidth = w * k * s; g.strokeStyle = `rgb(${v},${u},0)`; g.beginPath(); g.moveTo(X(a), Z(b)); g.quadraticCurveTo(X((a + c) / 2 + (b - d) * bow), Z((b + d) / 2 + (c - a) * bow), X(c), Z(d)); g.stroke(); }
      blob(y[0], y[1], [8.5, 13, 4.6, 4.8, 5.5][y[3]] * [1, 1.25, 0.8, 0.9, 1.1][y[4]], [235, 255, 90, 170, 235][y[4]]);
    }
    // rows of the parkings and the way to them: broken asphalt instead of the lawn
    yield;
    for (const l of this.D.lots) if (inside(l.x, l.z, 20)) { const c = Math.cos(l.yaw), n = Math.sin(l.yaw), P = (u, v) => [X(l.x + u * c + v * n), Z(l.z - u * n + v * c)], w = l.w / 2 + 0.3; g.fillStyle = '#0f0'; g.beginPath(); [[-w, -2.8], [w, -2.8], [w + 0.6, 4], [-w - 0.6, 4]].forEach((q, i) => (i ? g.lineTo(...P(...q)) : g.moveTo(...P(...q)))); g.fill(); }
    for (const d of this.doors) if (inside(d[0], d[1], 5)) blob(d[0], d[1], 3.8, 230);
    yield;
    const px = g.getImageData(0, 0, PX, PX).data; yield;
    const out = this.data[this.flip ^= 1]; const o = out.image.data; for (let h = 0; h < 2; h++) { for (let i = (h * PX * PX) / 2, e = i + (PX * PX) / 2; i < e; i++) { o[i * 2] = px[i * 4]; o[i * 2 + 1] = px[i * 4 + 1]; } yield; }
    out.needsUpdate = true; WEAR.map.value = out; WEAR.at.value.set(this.ox, this.oz, SIZE);
  }
}
