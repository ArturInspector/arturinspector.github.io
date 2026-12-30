import { soften, addTwin, fadeAttr } from './fade.js';
import * as THREE from 'three';
import { NOISE_GLSL } from './shaders.js';
import { msUniforms, MS_PARS, MIRROR_PARS, mirrorGlass } from './weather.js';
import { stalBars, stalColumn, stalPlain, stalRail, stalShut } from './stalinka.js';

// The high new houses of Bishkek (the "elitka", 9 floors and more). A facade is cut into columns one cell wide; every column is ONE
// rectangle from the first floor to the roof. Its cells were modelled in Blender (scripts/blender/towers/cells.py) and photographed
// square on; the shader follows each ray into the hole of the cell (reveal, loggia) or onto the box that stands out of it (AC unit,
// canopy) and finds where the sun gets in. So a house of 16 floors is some 150 rectangles near and far alike, without a change of model
// on the way. Only the ground floor close by is built from the modules of sovietHouses.js: doors, steps, shop windows with their goods.
// The Soviet houses, from the stalinkas to the nine floors of the series 105 and 106, are drawn this way from fifty metres on; closer
// they are put together from modules and Blender cells, with the laundry, benches and porches that details.js hangs on them.
export const TW = { ready: false, N: {}, cells: [] };
const U = { tTwA: { value: null }, tTwB: { value: null }, uTwHole: { value: [] }, uTwOut: { value: [] }, uTwInf: { value: [] } };
const MAXC = 56;                       // at most 62: 62 and 63 mean something else in the cell code

export async function loadTowers(small = false, aniso = 8) {
  const at = '/web-assets/towers/';
  const T = await (await fetch(`${at}cells.json`)).json(), n = T.cells.length;
  const sheet = async (f, k) => {
    const im = await createImageBitmap(await (await fetch(at + f)).blob(), { colorSpaceConversion: 'none' });
    const w = Math.round(T.cw * k), h = Math.round(T.ch * k), c = new OffscreenCanvas(w * T.cols, h * T.rows), g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(im, 0, 0, c.width, c.height); im.close();
    return { w, h, d: g.getImageData(0, 0, c.width, c.height).data, W: c.width };
  };
  const q = small ? 0.5 : 1, [a, b, c] = await Promise.all([sheet('a.webp', q), sheet('b.webp', q / 2), sheet('c.webp', q)]);
  const stack = (s, alpha, srgb) => {                    // rows from below, one layer a cell
    const o = new Uint8Array(s.w * s.h * 4 * n);
    for (let i = 0, p = 0; i < n; i++) for (let y = s.h - 1; y >= 0; y--) {
      let r = ((Math.floor(i / T.cols) * s.h + y) * s.W + (i % T.cols) * s.w) * 4;
      if (!alpha) { o.set(s.d.subarray(r, r + s.w * 4), p); p += s.w * 4; continue; }
      for (let x = 0; x < s.w; x++, r += 4, p += 4) { o[p] = s.d[r]; o[p + 1] = s.d[r + 1]; o[p + 2] = s.d[r + 2]; o[p + 3] = alpha.d[r]; }
    }
    const t = new THREE.DataArrayTexture(o, s.w, s.h, n);
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true;
    return t;
  };
  U.tTwA.value = stack(a, c, true); U.tTwB.value = stack(b, null, false);
  const V = (f) => Array.from({ length: MAXC }, (_, i) => new THREE.Vector4(...(T.cells[i] ? f(T.cells[i]) : [0, 0, 0, 0])));
  U.uTwHole.value = V((e) => e.hole || [9, 9, 9, 9]);
  U.uTwOut.value = V((e) => e.out?.slice(0, 4) || [9, 9, 9, 9]);
  U.uTwInf.value = V((e) => [e.hole ? e.d : 0, e.out ? e.out[4] : 0, e.over, e.room]);
  T.cells.forEach((e, i) => { TW.N[e.n] = i; });
  TW.cells = T.cells; TW.ready = true;
}

// ------------------------------------------------------------------------------------------------ which house wears what
const lin = (c) => c.map((x) => Math.pow(x, 2.2));
const pal = (a, q) => a[Math.min(a.length - 1, Math.floor(q * a.length))];
const BRICK = [[0.77, 0.66, 0.48], [0.51, 0.31, 0.23], [0.85, 0.78, 0.65], [0.44, 0.30, 0.23], [0.80, 0.68, 0.46], [0.62, 0.38, 0.27]];
const CREAM = [[0.82, 0.74, 0.58], [0.81, 0.76, 0.66], [0.78, 0.67, 0.53], [0.76, 0.73, 0.68]];
const CASS = [[[0.79, 0.78, 0.75], [0.21, 0.22, 0.24]], [[0.63, 0.61, 0.58], [0.24, 0.25, 0.27]], [[0.80, 0.72, 0.61], [0.31, 0.22, 0.17]], [[0.79, 0.78, 0.76], [0.48, 0.31, 0.22]], [[0.40, 0.41, 0.43], [0.77, 0.76, 0.73]]];
const PLAST = [[0.80, 0.77, 0.70], [0.76, 0.67, 0.54], [0.70, 0.71, 0.71], [0.80, 0.72, 0.60]];
const WHITE = lin([0.82, 0.81, 0.78]), DECK = [0.05, 0.048, 0.046], STONE = lin([0.48, 0.47, 0.44]), CONC = lin([0.56, 0.55, 0.52]);

// true: a block of nine or ten floors that is not Soviet. The panel series are long, 11 to 13 m deep and were on the map from the start
export function newBuild(b, o) {
  if (/общежит/i.test(b.name || '')) return false;
  if (Number(b.id) > 1.2e8 || o.D >= 16) return true;
  return o.D >= 14.5 && o.L < 45;
}

export const soviet9 = (h) => TW.ready && h.kind === 'p105' && h.levels >= 9 && !h.slate;
// every house of a known series, and the stalinkas where the city has the cells to build them close by
export const inCells = (h) => TW.ready && !h.tw && (soviet9(h) || Boolean(h.series) || (h.kind === 'stal' && TW.low));

export function towerLook(h, hashN) {
  if (h.kind !== 'elit' || !TW.ready) return false;
  // houses of one complex look alike: the same place and about the same height
  const cx = Math.floor(h.cx / 150), cz = Math.floor(h.cz / 150), H = (n) => hashN(cx, cz, h.levels >> 2, n), rec = h.rec || {};
  const q = H(401), hi = h.levels >= 14;
  const st = rec.look === 1 ? 'c' : rec.look === 2 ? 'b' : h.levels <= 13 && q < 0.2 ? 'c' : q < (hi ? 0.36 : 0.56) ? 'b' : q < (hi ? 0.74 : 0.82) ? 'm' : 'g';
  h.look = 0; h.cass = null;
  const fh0 = 4.0, P = 0.3, fh = 3.0;
  h.tw = { st, bay: H(402) < (st === 'c' ? 0.25 : 0.6), alt: H(403), crown: H(404), ents: [] };
  h.S = { ...h.S, cell: 3.4, fh, fh0, P, parapet: st === 'c' ? 0.5 : 1.0 };
  h.floorY = (f) => P + (f ? fh0 + (f - 1) * fh : 0);
  h.floorH = (f) => (f ? fh : fh0);
  h.wallTop = h.floorY(h.levels);
  h.top = h.wallTop + h.S.parapet;
  const c = st === 'b' ? [pal(BRICK, H(405)), [0.81, 0.80, 0.77]] : st === 'c' ? [pal(CREAM, H(405)), [0.81, 0.79, 0.73]] : st === 'm' ? pal(CASS, H(405)) : [pal(PLAST, H(405)), [0.30, 0.33, 0.35]];
  [h.tint, h.tint2] = (rec.tints || c).map(lin);
  return true;
}

export const towerStair = (n, i) => n > 2 && i % 6 === Math.min(3, n >> 1);
// one column of a facade: cell, its variant and how often that comes, stands out as a bay, wears the second colour
const col = (a, b = a, p = 0, bay = 0, two = 0) => ({ a, b, p, bay, two });
// nine floors of the old centre: sections of four cells as sovietHouses.js lays them out, 1 = the stair
function sovietColumns(h, side, n) {
  const ns = Math.max(1, Math.floor(n / 4)), off = Math.max(0, Math.floor((n - ns * 4) / 2));
  const at = (i) => { const k = i - off; return k < 0 || k >= ns * 4 ? -1 : k % 4; };
  const log = (bay) => ({ a: 'p_log1', b: 'any', p: 0, bay, two: 0 });
  return Array.from({ length: n }, (_, i) => {
    if (side > 1) return col('p_blank');
    const c = at(i);
    if (side === 0 && c === 1) return { ...col('p_stair'), stair: 1 };
    if (side === 1 ? (i + (h.seed < 0.5 ? 0 : 1)) % 3 !== 2 : i % 3 === 1 && at(i - 1) !== 1 && at(i + 1) !== 1) return log(side === 1 ? 0 : 1);
    return col('p_win', 'p_win_ac', 0.2);
  });
}
function columns(h, tw, side, n) {
  const { st, bay, alt } = tw, B = bay ? 1 : 0, out = [];
  for (let i = 0; i < n; i++) {
    const m = Math.min(i, n - 1 - i), stair = side === 0 && towerStair(n, i), end = side > 1;
    if (st === 'b') {
      if (stair) out.push(col('b_stair'));
      else if (end) out.push(m === 0 && n > 3 && alt < 0.5 ? col('b_blank') : col('b_win', 'b_win_ac', 0.2));
      else if (m % 3 === 1) out.push(alt < 0.35 ? col('b_logf', 'b_logf', 0, B) : col('b_log', B ? 'b_log' : 'b_open', 0.2, B));
      else out.push(col('b_win', 'b_win_ac', 0.33));
    } else if (st === 'c') {
      if (stair) out.push(col('c_stair'));
      else if (end) out.push(m === 0 && n > 3 ? col('c_blank') : col('c_win', 'c_win_ac', 0.15));
      else if (m % 4 === 2 || (n < 5 && m === 1)) out.push(col('c_bal'));
      else out.push(m % 4 === 1 ? col('c_tall') : col('c_win', 'c_win_ac', 0.25));
    } else if (st === 'm') {
      const two = m % 4 > 1 ? 1 : 0;
      if (stair) out.push(col('m_stair', 'm_stair', 0, 0, 1));
      else if (end) out.push(n > 3 && m === 0 ? col('m_slim', 'm_slim', 0, 0, alt < 0.5 ? 1 : 0) : col('m_win', 'm_win_ac', 0.4));
      else out.push([col('m_pan', 'm_pan', 0, 0, two), col('m_log', 'm_log', 0, 0, two), col('m_win', 'm_win_ac', 0.5, 0, two), col('m_slim', 'm_win_ac', 0.3, 0, two)][alt < 0.5 ? m % 4 : (m + 1) % 4]);
    } else {
      if (stair) out.push(col('b_stair'));
      else if (end) out.push(m === 0 && n > 2 ? col('g_full', 'g_leaf', 0.4) : col('b_win', 'b_win_ac', 0.2));
      else if (m === 0 || m % 4 === 2) out.push(col('g_leaf', 'g_full', 0.5, m ? B : 0));
      else out.push(col('b_win', 'b_win_ac', 0.33));
    }
  }
  return out;
}

const FL = { up: 1, down: 2, brick: 4, plaster: 8, cass: 16, deck: 32, plain: 64, old: 128 };
const pack3 = (c) => c.reduce((s, v) => s * 256 + Math.round(255 * Math.sqrt(Math.min(1, Math.max(0, v)))), 0);

// house -> rectangles [x y z angle | w h cell seed | colour, cells side by side, floor, flags]
function strips(h, look, out) {
  const { facades, jointOf, hashN, balcony } = look;
  const tw = h.tw || { st: 'p', ents: [], crown: 1 }, { N } = TW, S = h.S, wt = h.wallTop, { st } = tw, y1 = h.floorY(1), nf = h.levels - 1, tall = nf * S.fh, R = Math.PI / 2;
  const skin = st === 'b' ? FL.brick : st === 'm' ? FL.cass : st === 'p' ? (h.series === 'brick' ? FL.brick : FL.plaster) | FL.old : FL.plaster, T1 = pack3(st === 'p' ? h.tint.map((v) => v * 0.88) : h.tint), T2 = pack3(h.tint2 || h.tint);
  const wings = h.mates?.length > 0;
  const put = (W, x, y, z, rot, w, hh, kind, a, b, fh, fl, seed) => {
    const e = W.elements;
    out.push(e[0] * x + e[8] * z + e[12], e[13] + y, e[2] * x + e[10] * z + e[14], Math.atan2(-e[2], e[0]) + rot, w, hh, kind, seed, a, b, fh, fl);
  };
  const plain = (W, x, y, z, rot, w, hh, c, fl = 0) => { if (w > 0.01 && hh > 0.01) put(W, x, y, z, rot, w, hh, 63, pack3(c), 0, 3, FL.plain | fl, 0); };
  const box = (W, x0, x1, ya, yb, z0, z1, c, fl = 0, bottom = true) => {
    plain(W, x0, ya, z1, 0, x1 - x0, yb - ya, c, fl); plain(W, x1, ya, z0, Math.PI, x1 - x0, yb - ya, c, fl);
    plain(W, x0, ya, z0, -R, z1 - z0, yb - ya, c, fl); plain(W, x1, ya, z1, R, z1 - z0, yb - ya, c, fl);
    plain(W, x0, yb, z1, 0, x1 - x0, z1 - z0, c, fl | FL.up);
    if (bottom) plain(W, x0, ya, z0, 0, x1 - x0, z1 - z0, c, fl | FL.down);
  };
  if (h.kind === 'stal') { stalStrips(h, look, { put, plain, box }); return; }
  if (h.series) { panelStrips(h, look, { put, plain, box }, skin, wings); return; }
  const code = (c) => N[c.a] + 64 * (c.b === 'any' ? 62 : N[c.b]) + 4096 * Math.round(c.p * 15);
  const BZ = 1.05;
  for (const fw of facades(h)) {
    const W = fw.W, n = Math.max(1, Math.round(fw.len / S.cell)), w = fw.len / n, J = Array.from({ length: n }, (_, i) => (wings ? jointOf(h, W, i * w, w) : 0)), C = st === 'p' ? sovietColumns(h, fw.side, n) : columns(h, tw, fw.side, n);
    for (let i = 0; i < n; i++) {
      const x = i * w, c = C[i], sd = hashN(h.id, fw.side, i);
      if (J[i] === 2) continue;
      if (J[i] === 1) { put(W, x, -0.6, 0, 0, w, wt + 0.6 + S.parapet, 63, T1, 0, 3, FL.plain | skin, sd); continue; }
      const stair = st === 'p' ? c.stair : fw.side === 0 && towerStair(n, i), t = c.two ? T2 : T1, bay = c.bay && (st === 'p' || (i > 0 && i < n - 1 && !C[i - 1].bay && !J[i - 1] && !J[i + 1]));
      if (stair) tw.ents.push(x + w / 2);
      // ground floor a hand behind the wall: close by the modules stand in front of it
      const g = stair ? N.s_door : fw.side === 1 || (fw.side > 1 && st !== 'b') ? N.s_shop : N.s_base;
      if (st !== 'p' || stair || (fw.side === 1 && !J[i] && h.seed < 0.6)) put(W, x, -0.5, st === 'p' ? 0 : -0.32, 0, w, y1 + 0.5, g + 64 * g, T1, 1, y1 + 0.5, skin, sd);
      else { const q = fw.side > 1 ? N.p_blank : N.p_win; plain(W, x, -0.6, 0, 0, w, S.P + 0.6, STONE); put(W, x, S.P, 0, 0, w, S.fh, q + 64 * q, T1, 1, S.fh, skin, sd); }
      if (!bay) put(W, x, y1, 0, 0, w, tall, code(c), t, 1, S.fh, skin, sd);
      else {
        put(W, x, y1, BZ, 0, w, tall, code(c), t, 1, S.fh, skin, sd);
        const s = st === 'g' ? N.g_full : N[c.a], k = s + 64 * (c.b === 'any' ? 62 : s);
        put(W, x, y1, 0, -R, BZ, tall, k, t, 1, S.fh, skin, sd + 0.31); put(W, x + w, y1, BZ, R, BZ, tall, k, t, 1, S.fh, skin, sd + 0.62);
        plain(W, x, y1, 0, 0, w, BZ, st === 'p' ? CONC : WHITE, FL.down);
        box(W, x - 0.02, x + w + 0.02, wt, wt + (st === 'p' ? 0.1 : 0.22), 0, BZ + 0.10, st === 'b' ? WHITE : h.tint);
      }
      put(W, x, wt, 0, 0, w, S.parapet, 63, t, 0, 3, FL.plain | skin, sd);
    }
    if (wings) continue;
    const e = fw.side < 2 ? 1 : 0, L = fw.len;
    if (st === 'c') {                                               // cornices
      for (const [ya, yb, o] of [[y1 - 0.30, y1, 0.16], [wt - 0.55, wt - 0.25, 0.22], [wt - 0.25, wt, 0.48], [wt + S.parapet - 0.1, wt + S.parapet, 0.08]]) box(W, -o * e, L + o * e, ya, yb, 0, o, h.tint2);
    } else if (st === 'p') box(W, -0.05 * e, L + 0.05 * e, wt + S.parapet - 0.02, wt + S.parapet + 0.05, -0.3, 0.05, CONC);
    else {
      box(W, -0.12 * e, L + 0.12 * e, y1 - 0.22, y1, 0, 0.12, st === 'm' ? h.tint2 : WHITE);
      box(W, -0.07 * e, L + 0.07 * e, wt + S.parapet - 0.02, wt + S.parapet + 0.06, -0.3, 0.07, st === 'm' ? h.tint2 : WHITE);
    }
  }
  // roof: deck, lift rooms, then an open frame over the edge or a set-back top floor
  const L2 = h.L / 2, D2 = h.D / 2, H = h.H;
  plain(H, -L2, wt + 0.05 + (h.wing || 0) * 0.03, D2, 0, h.L, h.D, DECK, FL.up | FL.deck);
  for (const c of tw.ents) {
    const x = -L2 + c, z1 = D2 - 2.2, z0 = Math.max(-D2 + 2, z1 - 6);
    if (z1 - z0 < 2) continue;
    box(H, x - 1.9, x + 1.9, wt, wt + 3.0, z0, z1, h.tint, skin, false);
    box(H, x - 2.1, x + 2.1, wt + 3.0, wt + 3.2, z0 - 0.2, z1 + 0.2, st === 'm' ? h.tint2 : WHITE);
  }
  if (wings || st === 'c' || st === 'p') return;
  if (tw.crown < 0.55 && h.L > 14) {
    const yb = wt + S.parapet + 2.4, cc = st === 'b' ? WHITE : st === 'm' ? h.tint2 : h.tint;
    for (const s of tw.crown < 0.25 ? [1] : [1, -1]) {
      const z = s * (D2 - 0.25), n = Math.max(2, Math.round(h.L / 5));
      for (let i = 0; i <= n; i++) { const x = -L2 + 0.2 + (i * (h.L - 0.4)) / n; box(H, x - 0.2, x + 0.2, wt + S.parapet, yb, z - 0.2, z + 0.2, cc, 0, false); }
      box(H, -L2 - 0.3, L2 + 0.3, yb, yb + 0.4, z - (s > 0 ? 1.8 : 0.5), z + (s > 0 ? 0.5 : 1.8), cc);
    }
  } else if (h.L > 16 && h.D > 11) {
    const a = Math.min(4, h.L * 0.18), W2 = h.L - 2 * a, y = wt + 0.05, F = new THREE.Matrix4(), A = new THREE.Matrix4();
    for (const [rot, len, dx, dz] of [[0, W2, -W2 / 2, D2 - 2.4], [Math.PI, W2, W2 / 2, -D2 + 2.4], [R, h.D - 4.8, W2 / 2, D2 - 2.4], [-R, h.D - 4.8, -W2 / 2, -D2 + 2.4]]) {
      F.copy(H).multiply(A.makeTranslation(dx, 0, dz)).multiply(A.makeRotationY(rot));
      const n = Math.max(1, Math.round(len / 3.4)), k = st === 'm' ? N.m_pan : N.g_leaf;
      for (let i = 0; i < n; i++) put(F, (i * len) / n, y, 0, 0, len / n, 3.0, k + 64 * k, T1, 1, 3.0, skin, hashN(h.id, i, rot + 5));
    }
    box(H, -W2 / 2 - 0.5, W2 / 2 + 0.5, y + 3.0, y + 3.25, -D2 + 1.9, D2 - 1.9, st === 'b' ? WHITE : h.tint2);
  }
}

// houses of a known series, column for column as genUp in sovietHouses.js puts them together close by: there are a thousand of them,
// so what runs along a whole side is one rectangle
function panelStrips(h, { facades, jointOf, hashN, balcony }, { put, plain, box }, skin, wings) {
  const { N } = TW, S = h.S, wt = h.wallTop, y1 = h.floorY(1), brick = h.series === 'brick', R = Math.PI / 2, BZ = 1.0, L2 = h.L / 2, D2 = h.D / 2, H = h.H, ents = [];
  const T1 = pack3(h.tint.map((v) => v * (brick ? 0.82 : h.series === 'p464' ? 0.88 : 0.80))), win = brick ? N.q_win + 64 * N.q_win_ac + 4096 * 6 : N.p_win + 64 * N.p_win_ac + 4096 * 3, stairs = (brick ? N.q_stair : N.p_stair) * 65;
  for (const fw of facades(h)) {
    const W = fw.W, side = fw.side, n = Math.max(1, Math.round(fw.len / S.cell)), w = fw.len / n, ns = n >= 3 ? Math.max(1, Math.floor(n / 4)) : 0, off = Math.max(0, Math.floor((n - ns * 4) / 2)), mask = side ? h.mask1 : h.mask0;
    const J = Array.from({ length: n }, (_, i) => (wings ? jointOf(h, W, i * w, w) : 0));
    const K = J.map((j, i) => {                                       // j joint, s stair, b balcony, w window, 0 nothing
      const k = (side === 1 ? n - 1 - i : i) - off, c = side > 1 || k < 0 || k >= ns * 4 ? -1 : k % 4;
      if (j) return 'j';
      if (side > 1) return h.endWin && (n < 3 ? i === 0 : i === n >> 1) ? 'w' : '0';
      return side === 0 && c === 1 ? 's' : c >= 0 && (mask >> c) & 1 ? 'b' : 'w';
    });
    const shop = K.map((k, i) => k !== 's' && k !== 'j' && ((side === 1 && h.rec.shops) || h.shopCells.has(side * 1000 + i)));
    const runs = (ok, fn) => { for (let i = 0, a; i < n; i++) if (ok(i)) { for (a = i; i + 1 < n && ok(i + 1);) i++; fn(a * w, (i + 1 - a) * w); } };
    const wall = (x, y, ww, hh) => put(W, x, y, 0, 0, ww, hh, 63, T1, 0, 3, FL.plain | skin, h.seed);
    runs((i) => K[i] !== 'j' && K[i] !== 's' && !shop[i], (x, ww) => plain(W, x, -0.6, 0, 0, ww, S.P + 0.6, STONE));
    if (!h.slate) runs((i) => K[i] !== 'j', (x, ww) => wall(x, wt, ww, S.parapet));
    if (brick) runs((i) => K[i] === '0', (x, ww) => wall(x, S.P, ww, wt - S.P));
    const row = (ok, code, y, hh) => runs(ok, (x, ww) => put(W, x, y, 0, 0, ww, hh, code, T1, Math.round(ww / w), S.fh, skin, hashN(h.id, side, x, y)));
    if (!brick) row((i) => K[i] === '0', N.p_blank * 65, S.P, wt - S.P);
    row((i) => K[i] === 'w' && !shop[i], win, S.P, wt - S.P); row((i) => K[i] === 'w' && shop[i], win, y1, wt - y1);
    row((i) => K[i] === 'b' && !shop[i], win, S.P, S.fh); row((i) => K[i] === 'b' && shop[i], win, y1, S.fh);
    for (let i = 0; i < n; i++) {
      const x = i * w, sd = hashN(h.id, side, i), cells = (code, y, hh) => put(W, x, y, 0, 0, w, hh, code, T1, 0, S.fh, skin, sd);
      if (K[i] === 'j') { if (J[i] === 1) wall(x, -0.6, w, wt + 0.6 + S.parapet); continue; }
      if (shop[i]) put(W, x, -0.5, 0, 0, w, y1 + 0.5, N.s_shop * 65, T1, 0, y1 + 0.5, skin, sd);
      if (K[i] === '0' || K[i] === 'w') continue;
      if (K[i] === 's') { ents.push(x + w / 2); wall(x, -0.6, w, y1 + 0.6); plain(W, x + w / 2 - 0.575, 0.45, 0.02, 0, 1.15, 2.1, h.door.map((v) => v * 0.7)); cells(stairs, y1, wt - y1); continue; }
      // the same balconies that stand there close by, equal ones above each other in one piece
      const z = side === 1 && h.series === 's105' ? 0 : BZ, ends = [[x, 0, -R, i - 1], [x + w, BZ, R, i + 1]].filter(([, , , k]) => K[k] !== 'b' || shop[k] !== shop[i]);
      let f = shop[i] ? 2 : 1;
      if (z) plain(W, x, h.floorY(f), 0, 0, w, z, CONC, FL.down);
      while (f < h.levels) {
        const [nm, tint, own] = balcony(h, side, f, i); let g = f + 1;
        for (; g < h.levels; g++) { const o = balcony(h, side, g, i); if (o[0] !== nm || (tint && o[1].some((v, k) => v !== tint[k]))) break; }
        const y = h.floorY(f), hh = (g - f) * S.fh, c = tint ? pack3(tint) : T1, k = N[nm] * 65, fl = own ? skin : FL.cass;
        put(W, x, y, z, 0, w, hh, k, c, 0, S.fh, fl, sd + f * 0.013);
        if (z) for (const [px, pz, rot] of ends) if (nm === 'k_log4') plain(W, px, y, pz, rot, z, hh, tint.map((v) => v * 0.9)); else put(W, px, y, pz, rot, z, hh, k, c, 0, S.fh, fl, sd + rot * 0.2 + f * 0.013);
        f = g;
      }
      }
    if (!(side === 1 && h.series === 's105')) runs((i) => K[i] === 'b', (x, ww) => { plain(W, x, wt, BZ + 0.08, 0, ww, BZ + 0.08, CONC, FL.up); plain(W, x, wt - 0.08, BZ + 0.08, 0, ww, 0.08, CONC); });
    if (!wings && !h.slate) { const e = side < 2 ? 0.05 : 0, y = wt + S.parapet; plain(W, -e, y, 0.05, 0, fw.len + 2 * e, 0.06, CONC); plain(W, -e, y + 0.06, 0.05, 0, fw.len + 2 * e, 0.35, CONC, FL.up); }
  }
  if (h.slate) { for (const c of ents) box(H, c - L2 - 0.35, c - L2 + 0.35, wt + 0.4, wt + 2.9, -0.9, -0.3, h.tint, skin, false); return; }
  plain(H, -L2, wt + 0.05 + h.wing * 0.03, D2, 0, h.L, h.D, DECK, FL.up | FL.deck);
  // hatches or lift rooms, chimneys
  const lift = !brick && h.series !== 'p464' && h.levels >= 8, tall = lift ? 3.4 : 2.1, z1 = D2 - 1.6;
  for (const c of ents) {
    const x = c - L2;
    box(H, x - 1.4, x + 1.4, wt, wt + tall, z1 - (lift ? 5 : 2.6), z1, h.tint, skin, false);
    for (const k of [-3.2, 3.2]) box(H, x + k - 0.35, x + k + 0.35, wt, wt + S.parapet + 0.6, -D2 * 0.45 - 0.45, -D2 * 0.45 + 0.45, h.tint, skin, false);
  }
}

// stalinkas, column for column as stalinka.js builds them close by
function stalStrips(h, { facades, hashN }, { put, plain, box }) {
  const { N } = TW, S = h.S, wt = h.wallTop, y1 = h.floorY(1), nf = h.levels - 1, bare = stalPlain(h), R = Math.PI / 2, skin = FL.plaster | FL.old, T = h.tint.map((v) => v * 0.9), T1 = pack3(T), TR = h.trim.map((v) => v * 0.85);
  for (const fw of facades(h)) {
    const W = fw.W, side = fw.side, n = Math.max(1, Math.round(fw.len / S.cell)), w = fw.len / n, e = side < 2 ? 1 : 0;
    for (let i = 0; i < n; i++) {
      const x = i * w, c = stalColumn(h, side, n, i), sd = hashN(h.id, side, i), end = side > 1 && n > 3 && (i === 0 || i === n - 1), wall = (y, hh) => put(W, x, y, 0, 0, w, hh, 63, T1, 0, 3, FL.plain | skin, sd);
      const cells = (nm, y, hh, fh) => put(W, x, y, 0, 0, w, hh, N[nm] * 65, T1, 0, fh, skin, sd);
      if (c === 'stair') { cells('t_door', 0, y1, y1); cells('t_stair', y1, nf * S.fh, S.fh); continue; }
      plain(W, x, -0.6, 0, 0, w, S.P + 0.6, STONE);
      if (end) { wall(S.P, wt - S.P); continue; }
      cells('t_gwin', S.P, y1 - S.P, y1 - S.P);
      if (c !== 'bal') { cells(bare ? 't_winp' : 't_win', y1, nf * S.fh, S.fh); continue; }
      cells('t_bdoor', y1, nf * S.fh, S.fh);
      for (let f = 1; f < h.levels; f++) {
        const y = h.floorY(f), how = stalShut(h, hashN, side, f, i), a = x + 0.1, b = x + w - 0.1, z = 1.0;
        box(W, a, b, y - 0.17, y, 0, z, CONC);
        if (!how && !bare) for (const [px, pz, rot, ww] of [[a, z, 0, b - a], [a, 0, -R, z], [b, z, R, z]]) put(W, px, y, pz, rot, ww, 1.12, N.t_rail * 65, T1, 0, 1.12, skin, sd);
        else if (!how) {
          const bars = stalBars(h, hashN, side, f, i), c1 = bars ? [0.04, 0.04, 0.04] : stalRail(h, hashN, side, f, i), y0 = bars ? y + 0.96 : y;
          plain(W, a, y0, z, 0, b - a, y + 1 - y0, c1); plain(W, a, y0, 0, -R, z, y + 1 - y0, c1); plain(W, b, y0, z, R, z, y + 1 - y0, c1);
          if (bars) for (let k = 0; k <= 6; k++) plain(W, a + (k * (b - a - 0.03)) / 6, y, z, 0, 0.03, 1, c1);
        } else {
          const c1 = pack3(stalRail(h, hashN, side, f, i).map((v) => v * 0.8)), k = N[how === 1 ? 'k_log2' : 'k_log1'] * 65;
          for (const [px, pz, rot, ww] of [[a, z, 0, b - a], [a, 0, -R, z], [b, z, R, z]]) put(W, px, y, pz, rot, ww, S.fh - 0.2, k, c1, 0, S.fh - 0.2, FL.cass, sd + f * 0.013);
        }
      }
    }
    if (bare) { box(W, -0.1 * e, fw.len + 0.1 * e, wt - 0.18, wt, 0, 0.1, TR); continue; }
    box(W, -0.12 * e, fw.len + 0.12 * e, wt - 0.88, wt - 0.62, 0, 0.12, TR); box(W, -0.3 * e, fw.len + 0.3 * e, wt - 0.36, wt - 0.2, 0, 0.3, TR); box(W, -0.6 * e, fw.len + 0.6 * e, wt - 0.2, wt + 0.03, 0, 0.6, TR);
    for (let y = y1 + 0.05, k = 0; y < wt - 1.2; y += 0.4, k++) { const q = k % 2 ? 0.62 : 0.42; plain(W, 0, y, 0.05, 0, q, 0.37, TR); plain(W, fw.len - q, y, 0.05, 0, q, 0.37, TR); }
  }
  const nc = Math.max(2, Math.round(h.L / 12)), rh = Math.min(4.5, h.D * 0.32);
  for (let q = 0; q < nc; q++) { const x = -h.L / 2 + ((q + 0.5) * h.L) / nc, z = (q % 2 ? 1 : -1) * h.D * 0.12; box(h.H, x - 0.35, x + 0.35, wt + 1, wt + rh + 0.95, z - 0.3, z + 0.3, h.tint, FL.plaster, false); }
}

// ------------------------------------------------------------------------------------------------ the drawing
const VERT_PARS = /* glsl */ `
attribute vec4 iA, iB, iC;
varying vec2 vTq;
varying vec3 vWPos;
flat varying vec3 vTt, vTn, vTv, vTc;
flat varying vec4 vTk;          // cell code, seed, floor height, width of a cell
flat varying int vTf;
vec3 un3(float p) { vec3 c = vec3(floor(p / 65536.0), mod(floor(p / 256.0), 256.0), mod(p, 256.0)) / 255.0; return c * c; }
`;
const FRAG_PARS = /* glsl */ `
float gUp = 1.0, gSun = 1.0;
${NOISE_GLSL}
${MIRROR_PARS}
${MS_PARS}
uniform highp sampler2DArray tTwA, tTwB;
uniform vec4 uTwHole[${MAXC}], uTwOut[${MAXC}], uTwInf[${MAXC}];
uniform float uNight, uSnow;
varying vec2 vTq;
varying vec3 vWPos;
flat varying vec3 vTt, vTn, vTv, vTc;
flat varying vec4 vTk;
flat varying int vTf;
const vec2 TWS = vec2(3.4, 3.0);
float twIn(vec2 p, vec4 r) { return p.x > r.x && p.x < r.z && p.y > r.y && p.y < r.w ? 1.0 : 0.0; }
float twSoft(vec2 p, vec4 r, float s) { vec2 a = smoothstep(-s, s, p - r.xy) * smoothstep(-s, s, r.zw - p); return a.x * a.y; }
float nz(float v) { return abs(v) < 1e-4 ? 1e-4 : v; }

// what is behind a pane: a room or a glazed loggia, curtains; p on the pane, r the ray (z into the house is negative)
vec3 twRoom(vec2 p, vec3 r, float D, vec2 rnd, float nearK) {
  float lit = step(rnd.y, 0.33) * uNight, cs = rnd.x, day = 1.0 - uNight * 0.9;
  vec3 tulle = vec3(0.80, 0.80, 0.76) * day * 0.25 + lit * vec3(0.9, 0.62, 0.36) * 0.9;
  bool lg = D < 1.45;
  vec3 mean = (lg ? vec3(0.075, 0.072, 0.066) : cs < 0.45 ? vec3(0.13) : cs < 0.7 ? vec3(0.085, 0.07, 0.055) : vec3(0.04)) * day + lit * vec3(1.0, 0.7, 0.4) * 0.55;
  if (nearK < 0.01) return mean;
  float tx = ((r.x > 0.0 ? 3.35 : 0.05) - p.x) / nz(r.x), ty = ((r.y > 0.0 ? 2.75 : 0.04) - p.y) / nz(r.y), tz = D / max(-r.z, 1e-4);
  float t = min(tx, min(ty, tz)); vec3 h = vec3(p, 0.0) + r * t;
  vec3 wall = rnd.y < 0.4 ? vec3(0.60, 0.55, 0.46) : rnd.y < 0.7 ? vec3(0.62, 0.62, 0.60) : vec3(0.50, 0.54, 0.52), c;
  if (t == tz) {
    c = wall;
    if (lg) {
      c = vec3(0.50, 0.47, 0.42);
      if ((h.x > 0.4 && h.x < 1.2 && h.y < 2.2) || (h.x > 1.3 && h.x < 2.8 && h.y > 0.85 && h.y < 2.2)) c = vec3(0.06);
      else if (h.y < 0.9 && h21(vec2(floor(h.x * 2.2), rnd.x)) < 0.45) c = mix(vec3(0.32, 0.22, 0.14), vec3(0.5), rnd.y);
    } else if (h.y < 0.85 && h.x > 0.6 && h.x < 2.7) c = mix(vec3(0.30, 0.22, 0.17), vec3(0.24, 0.27, 0.30), step(0.5, rnd.x));
    else if (rnd.x > 0.5 && h.x > 1.9 && h.x < 3.0 && h.y < 2.1) c = vec3(0.24, 0.16, 0.10);
  } else if (t == ty) c = r.y > 0.0 ? vec3(0.76, 0.75, 0.72) : vec3(0.30, 0.20, 0.13);
  else c = wall * 0.85;
  c *= (0.24 / (1.0 - 0.45 * h.z)) * day + lit * vec3(1.05, 0.74, 0.42) * 1.1;
  if (lg) { if (cs < 0.3) c = mix(c, tulle, 0.55); }
  else if (cs < 0.45) c = mix(c, tulle * (0.9 + 0.1 * sin(p.x * 40.0)), 0.6 + 0.2 * vnoise(vec2(p.x * 14.0, rnd.y)));
  else if (cs < 0.7) {
    vec3 cc = mix(vec3(0.42, 0.22, 0.14), vec3(0.36, 0.38, 0.34), step(0.5, rnd.y)) * (0.65 + 0.35 * sin(p.x * 30.0)) * (day * 0.26 + lit * 0.8);
    c = mix(mix(c, tulle, 0.3), cc, step(min(p.x - 0.9, 2.5 - p.x), 0.32));
  } else if (cs < 0.8) c = mix(c, vec3(0.70, 0.69, 0.66) * (0.22 * day + lit * 0.7) * (0.8 + 0.2 * step(0.5, fract(p.y / 0.05))), 0.85);
  return mix(mean, c, nearK);
}

void tower(out vec3 alb, out float rough, out vec3 nW, out vec3 emis) {
  vec3 N = vTn, T = vTt, V = vTv, tn = vec3(0.0); emis = vec3(0.0); rough = 0.86; nW = N;
  vec2 w2 = vec2(dot(vWPos, T), vWPos.y);
  bool brick = (vTf & 4) != 0, cass = (vTf & 16) != 0;
  if ((vTf & 64) != 0) {                                    // plain parts: cornices, parapets, lift rooms, roofs
    alb = vTc;
    if ((vTf & 32) != 0) alb *= 0.8 + 0.5 * vnoise(vWPos.xz * 0.35);
    else if ((vTf & 3) == 0) { if (brick) { msBrick(alb, tn, w2); alb = mix(vTc * 0.92, alb, 0.55); } else msConcrete(alb, tn, w2, 0.35); msAge(alb, w2, vWPos.y, (vTf & 128) != 0 ? 0.55 : 0.22); }
    if (N.y > 0.5) alb = mix(alb, vec3(0.50, 0.54, 0.60), uSnow * 0.95);
    nW = normalize(N + (T * tn.x + V * tn.y) * 0.5);
    return;
  }
  float code = vTk.x, fl = floor(vTq.y / vTk.z), cl = max(0.0, floor(vTq.x / vTk.w - 1e-4)), sd = fract(vTk.y + cl * 0.381);
  vec2 S = TWS / vec2(vTk.w, vTk.z), c = vec2(vTq.x - cl * vTk.w, vTq.y - fl * vTk.z) * S;
  vec2 rnd = vec2(h21(vec2(fl * 1.7 + 0.3, sd * 91.0)), h21(vec2(sd * 57.0, fl * 2.3 + 0.7)));
  int kA = int(mod(code, 64.0) + 0.5), kB = int(mod(floor(code / 64.0), 64.0) + 0.5), k = h21(vec2(fl + 0.5, sd * 33.0)) * 15.0 < floor(code / 4096.0) - 0.01 ? kB : kA;
  if (kB == 62) { float q = h21(vec2(fl + 0.7, sd * 77.0)); k = kA + (q < 0.40 ? 0 : q < 0.72 ? 1 : q < 0.82 ? 2 : 3); }
  vec4 hole = uTwHole[k], box = uTwOut[k], inf = uTwInf[k];
  vec2 gx = dFdx(vTq) * S / TWS, gy = dFdy(vTq) * S / TWS;
  float px = max(length(gx * TWS), length(gy * TWS)), rel = 1.0 - smoothstep(0.045, 0.14, px), nearK = 1.0 - smoothstep(0.03, 0.09, px);
  vec3 e = normalize(vWPos - cameraPosition), r = vec3(dot(e, T) * S.x, dot(e, V) * S.y, min(dot(e, N), -0.02));
#if NUM_DIR_LIGHTS > 0
  vec3 Lw = directionalLights[0].direction * mat3(viewMatrix);
#else
  vec3 Lw = vec3(0.0, 1.0, 0.0);
#endif
  vec3 l = vec3(dot(Lw, T) * S.x, dot(Lw, V) * S.y, dot(Lw, N));
  vec2 p = c; float z = 0.0, d = inf.x * rel, zf = inf.y * rel, shade = 1.0;
  int face = 0;                                             // 0 picture, 1 side of a hole, 2 its floor, 3 its ceiling, 4 side of a box
  if (zf > 0.01) {                                          // onto the box that stands out
    vec2 a = c + r.xy * (zf / r.z), dir = c - a, inv = 1.0 / vec2(nz(dir.x), nz(dir.y));
    if (twIn(a, box) > 0.5) { p = a; z = zf; }
    else {
      vec2 s0 = (box.xy - a) * inv, s1 = (box.zw - a) * inv, lo = min(s0, s1), hi = max(s0, s1);
      float i0 = max(lo.x, lo.y), i1 = min(hi.x, hi.y);
      if (i0 < i1 && i0 > 0.0 && i0 < 1.0) { p = clamp(a + dir * i0, box.xy + 0.02, box.zw - 0.02); z = zf * (1.0 - i0); face = 4; nW = lo.x > lo.y ? T * -sign(dir.x) : V * -sign(dir.y); }
    }
  }
  bool inside = z == 0.0 && twIn(c, hole) > 0.5;
  vec4 rail = vec4(0.0);
  if (inside) {
    if (inf.z >= 0.0) rail = textureGrad(tTwA, vec3(c / TWS, inf.z), gx, gy);
    if (d > 0.01) {
      vec2 t2 = vec2(((r.x > 0.0 ? hole.z : hole.x) - c.x) / nz(r.x), ((r.y > 0.0 ? hole.w : hole.y) - c.y) / nz(r.y)); float tz = d / -r.z;
      if (tz <= min(t2.x, t2.y)) { p = c + r.xy * tz; z = -d; }
      else if (t2.x < t2.y) { p = c + r.xy * t2.x; z = r.z * t2.x; face = 1; nW = T * -sign(r.x); }
      else { p = c + r.xy * t2.y; z = r.z * t2.y; face = r.y > 0.0 ? 3 : 2; nW = V * -sign(r.y); }
      // does the sun reach this point through the opening, and between the bars
      if (l.z < 0.02) shade = 0.0;
      else {
        vec2 q = p + l.xy * (-z / l.z); shade = twSoft(q, hole, 0.012 - z * 0.03);
        if (inf.z >= 0.0 && shade > 0.0) shade *= 1.0 - 0.9 * textureGrad(tTwA, vec3(q / TWS, inf.z), gx * 2.0, gy * 2.0).a;
      }
    }
  } else if (zf > 0.01 && z == 0.0 && l.z > 0.02) {         // shadow of the box on the wall
    vec2 dir = l.xy * (zf / l.z), inv = 1.0 / vec2(nz(dir.x), nz(dir.y)), s0 = (box.xy - c) * inv, s1 = (box.zw - c) * inv, lo = min(s0, s1), hi = max(s0, s1);
    shade = 1.0 - smoothstep(0.0, 0.08, min(min(hi.x, hi.y), 1.0) - max(max(lo.x, lo.y), 0.0));
  }
  gSun = shade;
  vec4 a4 = textureGrad(tTwA, vec3(p / TWS, float(k)), gx, gy); vec3 b3 = textureGrad(tTwB, vec3(p / TWS, float(k)), gx, gy).rgb;
  float glass = a4.a, paint = b3.b, deep = smoothstep(0.0, max(d, 0.4), -z);
  bool lg = inf.x > 0.5;
  if (face == 1) { alb = mix(vTc, vec3(0.62, 0.59, 0.54), lg && !cass ? 0.6 : 0.15) * mix(0.92, 0.50, deep); if (cass && !lg) alb = vec3(0.05); glass = 0.0; }
  else if (face == 2) { alb = vec3(0.30, 0.27, 0.24) * mix(0.9, 0.5, deep); glass = 0.0; }
  else if (face == 3) { alb = (cass && !lg ? vec3(0.05) : vec3(0.62, 0.61, 0.58)) * mix(0.72, 0.42, deep); glass = 0.0; }
  else {
    alb = a4.rgb * mix(vec3(1.0), vTc, paint);
    vec2 m = b3.xy * 2.0 - 1.0; m *= step(0.06, dot(m, m));
    if (face == 4) alb *= 0.8;
    else nW = normalize(T * m.x + V * m.y + N * sqrt(max(0.05, 1.0 - dot(m, m))));
    if (paint > 0.5 && z > -0.5) {
      if (brick) { vec3 c0 = alb; msBrick(alb, tn, w2); alb = mix(c0 * 0.92, alb, 0.55); } else if (!cass) msConcrete(alb, tn, w2, 0.4); else rough = 0.42;
      alb *= 0.93 + 0.12 * vnoise(w2 * vec2(0.17, 0.09));
      msAge(alb, w2, vWPos.y, cass ? 0.10 : (vTf & 128) != 0 ? 0.6 : 0.24);
      nW = normalize(nW + (T * tn.x + V * tn.y) * 0.5 * rel);
    }
  }
  if (glass > 0.75) {
    alb = vec3(0.0); rough = 0.05; gMir = 1.0; gFace = N; emis = twRoom(p, r, inf.w, rnd, nearK) * smoothstep(0.6, 1.0, glass);
    vec2 tl = (vec2(h21(vec2(floor(p.x / 0.8), rnd.x)), h21(vec2(rnd.y, floor(p.x / 0.8)))) - 0.5) * 0.03;
    nW = normalize(N + T * tl.x + V * tl.y);
  } else if (glass > 0.3) { rough = 0.10; gMir = 1.0; gFace = N; nW = N; }
  if (rail.a > 0.004) {                                     // railing in the plane of the wall, before everything behind it
    alb = mix(alb, rail.rgb, rail.a); emis *= 1.0 - rail.a; gSun = mix(gSun, 1.0, rail.a); rough = mix(rough, 0.45, rail.a);
    if (rail.a > 0.5) { nW = N; gMir = 0.0; }
  }
}
`;

function makeMaterial(shared, bounce) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0 });
  mat.customProgramCacheKey = () => 'sov-tower';
  mat.onBeforeCompile = (sh) => {
    msUniforms(sh.uniforms);
    Object.assign(sh.uniforms, U, { uNight: shared.uNight, uSnow: shared.uSnow });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_PARS}`)
      .replace('#include <beginnormal_vertex>', `
  vTf = int(iC.w + 0.5);
  vTt = vec3(cos(iA.w), 0.0, -sin(iA.w)); vTn = vec3(sin(iA.w), 0.0, cos(iA.w)); vTv = vec3(0.0, 1.0, 0.0);
  if ((vTf & 1) != 0) { vTv = -vTn; vTn = vec3(0.0, 1.0, 0.0); } else if ((vTf & 2) != 0) { vTv = vTn; vTn = vec3(0.0, -1.0, 0.0); }
  vec3 objectNormal = vTn;`)
      .replace('#include <begin_vertex>', `
  vTq = position.xy * iB.xy; vTk = vec4(iB.z, iB.w, iC.z, iB.x / max(1.0, iC.y)); vTc = un3(iC.x);
  vec3 transformed = iA.xyz + vTt * vTq.x + vTv * vTq.y;
  vWPos = transformed;`);
    const chunk = THREE.ShaderChunk.lights_fragment_begin, one = chunk.includes('directionalLight = directionalLights[ 0 ]');   // sunlight.js takes the sun alone, without a loop
    const sun = chunk.replace('getDirectionalLightInfo( directionalLight, directLight );', `getDirectionalLightInfo( directionalLight, directLight );\n\t\t${one ? '' : 'if ( UNROLLED_LOOP_INDEX == 0 ) '}directLight.color *= gSun;`);
    if (!sun.includes('gSun')) console.warn('towers: no place for the sun in lights_fragment_begin');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <clipping_planes_pars_fragment>', `#include <clipping_planes_pars_fragment>\n${FRAG_PARS}`)
      .replace('#include <map_fragment>', 'vec3 tAlb, tN, tEm; float tRo;\ntower(tAlb, tRo, tN, tEm);\ndiffuseColor.rgb = tAlb;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = tRo;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(tN, 0.0)).xyz);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += tEm;')
      .replace('#include <lights_fragment_begin>', sun)
      .replace('#include <lights_fragment_maps>', bounce);
    sh.fragmentShader = mirrorGlass(sh.fragmentShader, 'vWPos', 'tN');
  };
  return mat;
}

export class Towers {
  constructor(holder, houses, shared, bounce, look) {
    const list = houses.filter((h) => h.tw || inCells(h)), mat = soften(makeMaterial(shared, bounce)), tiles = new Map(), SZ = 520;
    this.meshes = []; this.count = list.length; this.quads = 0; this.slots = new Map();
    for (const [i, h] of houses.entries()) {
      if (!h.tw && !inCells(h)) continue;
      const k = `${Math.floor(h.cx / SZ)},${Math.floor(h.cz / SZ)}`;
      if (!tiles.has(k)) tiles.set(k, []);
      const a = tiles.get(k), at = a.length;
      strips(h, look, a);
      if (!h.tw) this.slots.set(i, { a, at, n: a.length - at });
    }
    const base = new THREE.PlaneGeometry(1, 1), v = new THREE.Vector3(); base.translate(0.5, 0.5, 0);
    for (const a of tiles.values()) {
      const g = new THREE.InstancedBufferGeometry(); g.index = base.index; g.setAttribute('position', base.attributes.position); g.setAttribute('normal', base.attributes.normal);
      const b = new THREE.InstancedInterleavedBuffer(new Float32Array(a), 12), box = new THREE.Box3();
      const fade = fadeAttr(a.length / 12); g.setAttribute('aF', fade);
      for (const s of this.slots.values()) if (s.a === a) Object.assign(s, { a: null, f: fade, at: s.at / 12, n: s.n / 12 });
      ['iA', 'iB', 'iC'].forEach((s, i) => g.setAttribute(s, new THREE.InterleavedBufferAttribute(b, 4, i * 4)));
      g.instanceCount = a.length / 12;
      for (let i = 0; i < a.length; i += 12) { box.expandByPoint(v.set(a[i], a[i + 1], a[i + 2])); if (a[i + 5] > 3) box.expandByPoint(v.set(a[i], a[i + 1] + a[i + 5], a[i + 2])); }
      g.boundingBox = box; g.boundingSphere = box.getBoundingSphere(new THREE.Sphere()); g.boundingSphere.radius += 8;
      const m = new THREE.Mesh(g, mat); m.name = 'Towers'; m.receiveShadow = true; m.matrixAutoUpdate = false; addTwin(m);
      holder.add(m); this.meshes.push(m); this.quads += g.instanceCount;
    }
    if (!list.length) return;
    // for the shadow map a house is a box, a hand smaller than its walls, so that it never shades itself
    const sm = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), I = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), sm, list.length), M = new THREE.Matrix4(), S = new THREE.Matrix4();
    list.forEach((h, i) => { const t = h.wallTop + (h.slate ? 0 : h.S.parapet), q = h.tw ? 0 : 0.95; I.setMatrixAt(i, M.copy(h.H).multiply(S.makeTranslation(0, t / 2, q / 2)).multiply(S.makeScale(h.L - 0.7, t, h.D - 0.7 - q))); });
    I.name = 'TowerShadows'; I.castShadow = true; I.frustumCulled = false; I.matrixAutoUpdate = false;
    holder.add(I); this.meshes.push(I);
  }
  // a panel house whose modules stand there takes its columns away
  fade(i, f) {
    const s = this.slots.get(i);
    if (!s) return;
    s.f.array.fill(f, s.at, s.at + s.n);
    s.f.addUpdateRange(s.at, s.n); s.f.needsUpdate = true;
  }
}

// ------------------------------------------------------------------------------------------------ ground floor close by
const C = Object.fromEntries(Object.entries({ step: [0.55, 0.54, 0.52], alu: [0.20, 0.21, 0.22], pvc: [0.93, 0.93, 0.91], white: [0.90, 0.89, 0.86], lamp: [0.85, 0.85, 0.80], dark: [0.16, 0.16, 0.17] }).map(([k, v]) => [k, lin(v)]));
export function genGround(h, k, hashN, jointOf) {
  const { panel, box, quad, fac } = k, S = h.S, st = h.tw.st, U64 = 64, top = S.P + 0.6 + S.fh0;
  const stone = h.seed < 0.5 ? STONE : lin([0.62, 0.57, 0.50]);
  const H = (...v) => hashN(h.id, ...v);
  for (const fw of fac) {
    const n = Math.max(1, Math.round(fw.len / S.cell)), w = fw.len / n;
    for (let i = 0; i < n; i++) {
      const x = i * w;
      if (h.up && h.mates.length && jointOf(h, fw.W, x, w)) continue;
      if (fw.side === 0 && towerStair(n, i)) {
        const cx = x + w / 2, dy = 0.45, dh = 2.3;
        panel(fw, x, -0.6, w, top, 0.25, 5, [w / 2 - 0.85, dy + 0.6, w / 2 + 0.85, dy + 0.6 + dh], stone, 4);
        quad(fw, cx - 0.85, dy, -0.23, 1.7, dh, 6, C.alu, 2, 0, 0.7, 2.5, 0);
        box(fw, cx - 1.6, cx + 1.6, -0.3, dy, 0, 1.6, 7 + U64, C.step);
        for (let s = 1; s < 3; s++) box(fw, cx - 1.2, cx + 1.2, -0.3, dy - s * 0.15, 1.6 + (s - 1) * 0.3, 1.6 + s * 0.3, 7 + U64, C.step);
        box(fw, cx - 1.7, cx + 1.7, dy + dh + 0.25, dy + dh + 0.43, 0, 1.7, 5 + U64, st === 'c' ? C.white : C.dark);
        box(fw, cx - 0.1, cx + 0.1, dy + dh + 0.05, dy + dh + 0.22, 0.12, 0.3, 17, C.lamp);
      } else if (fw.side === 1 || (fw.side > 1 && st !== 'b')) {
        panel(fw, x, -0.6, w, top, 0.25, 5, [0.22, 0.7, w - 0.22, 3.55], stone, 4);
        quad(fw, x + 0.22, 0.1, -0.23, w - 0.44, 2.85, 6, C.alu, w, H(i, 88, fw.side), 1.0, 5.0, 0.05);
        if (i % 2 === 0) box(fw, x + 0.2, Math.min(fw.len, x + 2 * w) - 0.2, 3.1, 3.8, 0, 0.12, 15, C.white, H(i, 15, fw.side), 0);
        if (i % 3 === 1) box(fw, x + w / 2 - 0.9, x + w / 2 + 0.9, -0.3, 0.12, 0, 1.0, 7 + U64, C.step);
      } else {
        const a = w / 2 - 0.8, y0 = S.P + 1.1;
        panel(fw, x, -0.6, w, top, 0.2, 5, [a, y0 + 0.6, a + 1.6, y0 + 2.2], stone, 4);
        quad(fw, x + a, y0, -0.18, 1.6, 1.6, 1, C.pvc, w, H(i, 5, fw.side), H(i, 9, fw.side), 3.5, 1.1);
        box(fw, x + a - 0.06, x + a + 1.66, y0 - 0.08, y0, 0, 0.07, 10 + U64, C.white);
      }
    }
  }
}
