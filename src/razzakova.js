// Razzakov street at its crossing with Abdumomunov, after a street photo (Mapillary 350042286631054, vbombaerts, CC-BY-SA 4.0, 2019).
// The Ministry of Economy (three floors, pilasters, a heavy cornice) on the left, the constructivist block with a white portico on
// the right, old oaks, blue spruces, cars parked across both kerbs, yellow and white zebras. Footprints are OSM's, the rest is
// measured off the photo; scripts/blender/vision/razzakova.py renders the same corner as the reference picture.
import * as THREE from 'three';
import { SIDEWALK_Y, hash2, makeRng, pointInPolygon } from './config.js';

const ON = new URLSearchParams(globalThis.location?.search || '').get('razzakova') !== '0';
const MINISTRY = 410365, BLOCK = 49830667;
const O = [100, -338.5], TH = 0.040, C = Math.cos(TH), S = Math.sin(TH);   // middle of the crossing; X to the east, Y up the street
export const rzXZ = (X, Y) => [O[0] + X * C + Y * S, O[1] + X * S - Y * C];
// true on the carriageway drawn here: nothing may be put there
export const onRazzakovaRoad = (x, z) => { if (!rings) return false; const [X, Y] = rzLocal(x, z); return Y > S1 && Y < N1 && Math.abs(X) < WX && [[0, 0], [1.6, 0], [-1.6, 0], [0, 1.6], [0, -1.6]].some(([a, b]) => !rings.pave.some((r) => pointInPolygon(x + a, z + b, r))); };
export const rzLocal = (x, z) => { const a = x - O[0], b = z - O[1]; return [a * C + b * S, a * S - b * C]; };
const N1 = 101, S1 = -128, WX = 78;                                        // how far the new surface goes north, south and to the sides
const RW = 8.9, RS = 6.4, CW = 7;                                          // half widths: north part with the parking, south part, cross street
let rings = null, firs = [];

const arc = (cx, cy, r, a0, a1) => Array.from({ length: 9 }, (_, i) => { const a = (a0 + (a1 - a0) * i / 8) * Math.PI / 180; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; });

// before CityBuilder.build
export function prepareRazzakova(data) {
  if (!ON) return;
  const byId = (id) => data.ctx_buildings?.find((b) => Number(b.id) === id);
  rings = { left: byId(MINISTRY)?.outer, right: byId(BLOCK)?.outer };
  if (!rings.left || !rings.right) { rings = null; return; }
  data.ctx_buildings = data.ctx_buildings.filter((b) => ![MINISTRY, BLOCK].includes(Number(b.id)));
  const mine = (x, z) => { const [X, Y] = rzLocal(x, z); return Math.abs(X) < WX && Y > S1 && Y < N1; };
  for (const k of ['trees', 'ctx_trees']) data[k] = (data[k] || []).filter((t) => !mine(t[0], t[1]));

  // four corners with kerbs
  const R = 5, L = (p) => p.map(([X, Y]) => rzXZ(X, Y));
  rings.pave = [
    L([[-WX, CW], ...arc(-RW - R, CW + R, R, -90, 0), [-RW, N1], [-WX, N1]]),
    L([...arc(RW + R, CW + R, R, 180, 270), [WX, CW], [WX, N1], [RW, N1]]),
    L([...arc(-RS - R, -CW - R, R, 0, 90), [-WX, -CW], [-WX, S1], [-RS, S1]]),
    L([[WX, S1], [WX, -CW], ...arc(RS + R, -CW - R, R, 90, 180), [RS, S1]]),
  ];
  for (const outer of rings.pave) data.block_rings.push({ outer, holes: [] });

  // trees: [x, z, height, 0, model]
  firs = [];
  const tree = (X, Y, h, spruce = 0, k = 0) => { const [x, z] = rzXZ(X, Y); if (!pointInPolygon(x, z, rings.left) && !pointInPolygon(x, z, rings.right)) (spruce ? firs : data.trees).push([x, z, h, 0, k]); };
  for (const [X, Y, h] of [[12.4, 25, 23], [13.4, 34.5, 21], [12.5, 44, 20], [45, 15.5, 18], [66, 15, 17]]) tree(X, Y, h, 0, 5);
  for (let i = 0; i < 6; i++) tree(12.6 + hash2(i, 3) * 0.6, 53 + i * 8.6, 16 + 3 * hash2(i, 5), 0, i % 3);
  for (let i = 0; i < 6; i++) tree(-12.3 - hash2(i, 9) * 0.6, 55 + i * 8.6, 15 + 3 * hash2(i, 6), 0, (i + 1) % 3);
  for (const [X, Y, h] of [[-24.6, 18.5, 12], [-30.5, 19.8, 13.5], [-36.2, 18.2, 12.4], [-43, 20.4, 13.2], [-50, 18.6, 12], [-58, 20, 13], [37.5, 14.4, 11.5], [55, 15, 12], [-14.2, -13.4, 11], [15.2, -14, 12]]) tree(X, Y, h, 1);
  for (let i = 0; i < 13; i++) for (const s of [-1, 1]) {
    const j = hash2(i * 1.7, s + 4), Y = -21 - i * 8.4;
    tree(s * (12.6 + j * 0.5), Y + j, 16 + 5 * j, 0, j > 0.55 ? 5 : i % 3);
    if (i % 2) tree(s * (24 + j * 9), Y + 3 * j, 15 + 5 * j, 0, i % 3);
    if (i % 3 === 1) tree(s * (45 + j * 14), Y, 14 + 6 * j, 0, 5);
  }

  // cars across the kerbs
  for (let i = 0; i < 32; i++) for (const s of [-1, 1]) {
    const Y = 13.6 + i * 2.72, j = hash2(i * 3.1, s * 2.7);
    if (j < 0.12 || Y > N1 - 2) continue;
    const [x, z] = rzXZ(s * (6.45 + (j - 0.5) * 0.4), Y);
    data.parked.push([x, z, Math.PI / 2 - TH + (j - 0.5) * 0.09 + (j > 0.3 === s > 0 ? Math.PI : 0)]);
  }

  // paint
  const mark = (k, X0, X1, Y0, Y1) => data.marks.push({ k, q: [[X0, Y0], [X1, Y0], [X1, Y1], [X0, Y1]].flatMap(([X, Y]) => rzXZ(X, Y)) });
  const zeb = (i) => (i % 2 ? 'zebra' : 'zebra_y');
  data.marks = data.marks.filter((m) => { const [X, Y] = rzLocal(m.q[0], m.q[1]); return !(Math.abs(X) < WX && Y > S1 && Y < N1); });
  for (let i = 0; i < 19; i++) mark(zeb(i), -8.6 + i * 0.94, -8.15 + i * 0.94, 8.1, 11.1);
  for (let i = 0; i < 14; i++) mark(zeb(i), -6.3 + i * 0.94, -5.85 + i * 0.94, -11.6, -8.6);
  for (let i = 0; i < 14; i++) { mark(zeb(i), -14.4, -10.6, -6.7 + i * 0.96, -6.25 + i * 0.96); mark(zeb(i), 11, 15, -6.7 + i * 0.96, -6.25 + i * 0.96); }
  for (let Y = 13; Y < N1 - 3; Y += 4.4) mark('dash', -0.07, 0.07, Y, Y + 3);
  for (let Y = -14; Y > S1 + 3; Y -= 4.4) mark('dash', -0.07, 0.07, Y - 3, Y);
  for (let X = 18; X < WX - 3; X += 4.4) { mark('dash', X, X + 3, -0.07, 0.07); mark('dash', -X - 3, -X, -0.07, 0.07); }

  for (const [X, Y] of [[-9.9, 12.2], [12.2, 9.4], [-15.4, 7.6]]) { const [x, z] = rzXZ(X, Y); data.signs.push([x, z, -TH, 'crossing']); }
  for (const [X, Y] of [[-7.2, -12.4], [11.6, -7.6]]) { const [x, z] = rzXZ(X, Y); data.signs.push([x, z, Math.PI - TH, 'crossing']); }
  for (let i = 0; i < 7; i++) for (const s of [-1, 1]) {
    const Y = [17, 49, 81, -30, -62, -94, -122][i] + (s < 0 ? 9 : 0), [x, z] = rzXZ(s * (Y > 0 ? 9.7 : 7.2), Y);
    data.lamps.push([x, z, (s > 0 ? -1 : 1) * Math.PI / 2 - TH, 0]);
  }
  const path = (...p) => data.ped_paths.push(p.map(([X, Y]) => rzXZ(X, Y)));
  for (const s of [-1, 1]) { path([s * 14.6, 98], [s * 14.6, 60], [s * 14.6, 30], [s * 14.2, 10]); path([s * 14.6, -124], [s * 14.6, -70], [s * 14.2, -10]); path([s * 14.2, 10], [s * 40, 10.4], [s * 74, 10.4]); path([s * 12.8, 10], [s * 12.8, -10]); }
  path([-14.2, 10], [0, 9.6], [14.2, 10]); path([-14.2, -10], [0, -10], [14.2, -10]);
}

// ---------------------------------------------------------------- boxes with a facade coordinate in uv: (metres along the wall, height)
class Buf {
  constructor() { this.p = []; this.n = []; this.c = []; this.uv = []; this.k = []; this.i = []; }
  quad(P, n, c, uv, k = 0) {
    const b = this.p.length / 3;
    for (let j = 0; j < 4; j++) { this.p.push(...P[j]); this.n.push(...n); this.c.push(...c); this.uv.push(...uv[j]); this.k.push(k); }
    this.i.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  mesh(mat, name, cast) {
    const g = new THREE.BufferGeometry(), f = (a, s) => new THREE.Float32BufferAttribute(a, s);
    g.setAttribute('position', f(this.p, 3)); g.setAttribute('normal', f(this.n, 3)); g.setAttribute('color', f(this.c, 3)); g.setAttribute('uv', f(this.uv, 2)); g.setAttribute('kind', f(this.k, 1)); g.setIndex(this.i);
    const m = new THREE.Mesh(g, mat); m.name = name; m.castShadow = cast; m.receiveShadow = true; return m;
  }
}
const PLAIN = 0, ASHLAR = 1, BRICKS = 2, SMOOTH = 3;
const WALL_L = [0.41, 0.355, 0.255], TRIM_L = [0.45, 0.395, 0.295], WALL_R = [0.265, 0.215, 0.155], TRIM_R = [0.30, 0.247, 0.183], WHITE = [0.76, 0.77, 0.755], PLINTH = [0.27, 0.115, 0.08],
  METAL = [0.56, 0.57, 0.57], CONC = [0.44, 0.43, 0.40], FRAME_W = [0.76, 0.76, 0.74], FRAME_D = [0.10, 0.065, 0.045], DOOR = [0.085, 0.038, 0.022], AC = [0.66, 0.66, 0.62], DARK = [0.03, 0.03, 0.033];

class Wall {   // u along the wall, z up, d out of it; k scales all three
  constructor(B, a, b, k = 1, from = 0) {
    this.B = B; this.k = k; this.a = a; const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz);
    this.e = [dx / L, dz / L]; this.n = [-dz / L, dx / L]; this.from = from; this.L = (L - from) / k;
  }
  p(u, z, d) { const s = this.from + u * this.k, q = d * this.k; return [this.a[0] + this.e[0] * s + this.n[0] * q, z * this.k, this.a[1] + this.e[1] * s + this.n[1] * q]; }
  face(to, c, kind, a, b, z0, z1, d, dir) {
    if (dir === 'out' && to === this.B.wall && (b - a) * this.k > 2.6) { const n = Math.ceil((b - a) * this.k / 1.9); for (let i = 0; i < n; i++) this.face(to, c, kind, a + (b - a) * i / n, a + (b - a) * (i + 1) / n, z0, z1, d, dir); return; }   // flat pieces; dir: out, left, right, up, down; b is the far end of whichever axis runs across
    const P = (u, z, q) => this.p(u, z, q), [ex, ez] = this.e, [nx, nz] = this.n, k = this.k, uv = (u, z) => [(this.from + u * k), z * k];
    if (dir === 'out') to.quad([P(a, z0, d), P(b, z0, d), P(b, z1, d), P(a, z1, d)], [nx, 0, nz], c, [uv(a, z0), uv(b, z0), uv(b, z1), uv(a, z1)], kind);
    else if (dir === 'left') to.quad([P(d, z0, a), P(d, z0, b), P(d, z1, b), P(d, z1, a)], [-ex, 0, -ez], c, [uv(a, z0), uv(b, z0), uv(b, z1), uv(a, z1)], kind);
    else if (dir === 'right') to.quad([P(d, z0, b), P(d, z0, a), P(d, z1, a), P(d, z1, b)], [ex, 0, ez], c, [uv(b, z0), uv(a, z0), uv(a, z1), uv(b, z1)], kind);
  }
  flat(to, c, kind, u0, u1, d0, d1, z, up) {
    if (to === this.B.wall && (u1 - u0) * this.k > 2.6) { const n = Math.ceil((u1 - u0) * this.k / 1.9); for (let i = 0; i < n; i++) this.flat(to, c, kind, u0 + (u1 - u0) * i / n, u0 + (u1 - u0) * (i + 1) / n, d0, d1, z, up); return; }
    const P = (u, d) => this.p(u, z, d), k = this.k, q = [P(u0, d1), P(u1, d1), P(u1, d0), P(u0, d0)], t = [[u0 * k, z * k], [u1 * k, z * k], [u1 * k, z * k + 0.3], [u0 * k, z * k + 0.3]];
    to.quad(up ? q : q.slice().reverse(), [0, up ? 1 : -1, 0], c, t, kind);
  }
  box(c, u0, u1, z0, z1, d0, d1, fine = false, kind = PLAIN) {
    const to = fine ? this.B.fine : this.B.wall;
    this.face(to, c, kind, u0, u1, z0, z1, d1, 'out'); this.face(to, c, kind, d0, d1, z0, z1, u0, 'left'); this.face(to, c, kind, d0, d1, z0, z1, u1, 'right');
    this.flat(to, c, kind, u0, u1, d0, d1, z1, true); if (z0 > 0.7) this.flat(to, c, kind, u0, u1, d0, d1, z0, false);
  }
  // a wall with holes; windows: [u0, u1, z0, z1, frame colour]
  holes(c, kind, u0, u1, z0, z1, wins, rev, trim) {
    const cut = (lo, hi, i) => [...new Set([lo, hi, ...wins.flatMap((w) => [w[i], w[i + 1]])])].filter((v) => v >= lo && v <= hi).sort((p, q) => p - q), us = cut(u0, u1, 0), zs = cut(z0, z1, 2).flatMap((z, i, a) => { const n = i ? Math.ceil((z - a[i - 1]) * this.k / 1.3) : 1; return Array.from({ length: n }, (_, j) => (i ? a[i - 1] + (z - a[i - 1]) * (j + 1) / n : z)); }), { wall, glass } = this.B;
    for (let i = 1; i < us.length; i++) for (let j = 1; j < zs.length; j++) {
      const m = (us[i - 1] + us[i]) / 2, q = (zs[j - 1] + zs[j]) / 2;
      if (!wins.some((w) => w[0] < m && w[1] > m && w[2] < q && w[3] > q)) this.face(wall, c, kind, us[i - 1], us[i], zs[j - 1], zs[j], 0, 'out');
    }
    for (const w of wins) {
      const [a, b, lo, hi, fr] = w, r = this.B.rng.next(), f = 0.075, q = -rev;
      this.face(wall, trim, PLAIN, -rev, 0, lo, hi, b, 'left'); this.face(wall, trim, PLAIN, -rev, 0, lo, hi, a, 'right'); this.flat(wall, trim, PLAIN, a, b, -rev, 0, hi, false); this.flat(wall, trim, PLAIN, a, b, -rev, 0, lo, true);
      this.face(glass, r < 0.62 ? [0.012, 0.014, 0.016] : r < 0.8 ? [0.04, 0.041, 0.04] : [0.26, 0.25, 0.22], r, a, b, lo, hi, q, 'out');
      if (fr === DOOR) continue;
      const bars = [[a, a + f, lo, hi], [b - f, b, lo, hi], [a, b, lo, lo + f], [a, b, hi - f, hi], [(a + b) / 2 - f / 2, (a + b) / 2 + f / 2, lo, hi], [a, b, lo + (hi - lo) * 0.68, lo + (hi - lo) * 0.68 + f]];
      for (const x of bars) this.face(this.B.fine, fr, SMOOTH, ...x, q + 0.05, 'out');
      this.box(trim, a - 0.08, b + 0.08, lo - 0.1, lo, 0, 0.13, true);
    }
  }
  ac(u, z) {
    this.box(AC, u, u + 0.82, z, z + 0.56, 0.1, 0.4, true, SMOOTH); this.face(this.B.fine, DARK, SMOOTH, u + 0.1, u + 0.52, z + 0.07, z + 0.49, 0.41, 'out'); this.face(this.B.fine, DARK, SMOOTH, u + 0.9, u + 0.93, z - 1.6, z + 0.3, 0.02, 'out');
  }
}

function ministry(w, front) {
  const { rng } = w.B, n = Math.max(1, Math.floor((w.L - 1.6) / 3.25)), st = (w.L - 1.6) / n, wins = [], L = w.L, fr = () => (rng.next() < 0.72 ? FRAME_W : FRAME_D);
  if (L < 3) { w.box(WALL_L, 0, L, 0, 17.9, -0.2, 0); return; }
  for (let i = 0; i < n; i++) {
    const c = 0.8 + st * (i + 0.5);
    wins.push([c - 0.62, c + 0.62, 2.45, 4.55, fr()], [c - 0.62, c + 0.62, 6.55, 8.75, fr()], [c - 0.62, c + 0.62, 10.6, 13.1, fr()]);
    if (rng.next() < 0.28) w.ac(c - 1.45, rng.pick ? rng.pick([5.8, 9.3, 3.9]) : [5.8, 9.3, 3.9][Math.floor(rng.next() * 2.99)]);
    if (!front) continue;
    w.box(TRIM_L, c - 0.8, c + 0.8, 8.92, 9.08, 0, 0.2, true); w.box(TRIM_L, c - 0.86, c - 0.68, 10.5, 13.25, 0, 0.09, true); w.box(TRIM_L, c + 0.68, c + 0.86, 10.5, 13.25, 0, 0.09, true); w.box(TRIM_L, c - 0.95, c + 0.95, 13.25, 13.48, 0, 0.24, true);
    if (front > 1 && i < n - 1) {
      const u = c + st / 2 - 0.36;
      w.box(TRIM_L, u, u + 0.72, 5.75, 13.7, 0, 0.2); w.box(TRIM_L, u - 0.1, u + 0.82, 13.1, 13.75, 0, 0.3, true); w.box(TRIM_L, u - 0.08, u + 0.8, 5.7, 6.1, 0, 0.28, true);
      for (let k = 0; k < 4; k++) w.box(TRIM_L, u + 0.09 + k * 0.16, u + 0.15 + k * 0.16, 6.2, 12.9, 0.2, 0.23, true);
    }
  }
  w.holes(WALL_L, ASHLAR, 0, L, 1.35, 14.3, wins, 0.24, TRIM_L);
  w.box(PLINTH, 0, L, 0, 1.35, -0.2, 0.14, false, BRICKS); w.box(TRIM_L, 0, L, 1.35, 1.52, -0.2, 0.2); w.box(TRIM_L, 0, L, 5.35, 5.62, 0, 0.17); w.box(TRIM_L, 0, L, 5.62, 5.7, 0, 0.24);
  w.box(TRIM_L, -0.2, L + 0.2, 13.75, 14.05, -0.1, 0.24); w.box(TRIM_L, -0.1, L + 0.1, 14.05, 15.05, -0.3, 0.1); w.box(TRIM_L, -0.3, L + 0.3, 15.05, 15.25, -0.3, 0.36);
  if (front) for (let k = 0; k < L / 0.62 - 1; k++) w.box(TRIM_L, k * 0.62, k * 0.62 + 0.3, 15.25, 15.55, 0, 0.74, true);
  w.box(TRIM_L, -0.8, L + 0.8, 15.55, 15.85, -0.5, 0.9); w.box(TRIM_L, -0.95, L + 0.95, 15.85, 16.08, -0.5, 1.05); w.box(METAL, -0.1, L + 0.1, 16.08, 17.95, -0.3, 0.12, false, SMOOTH);
  for (let k = 0; k < L / 1.1; k++) w.box(METAL, k * 1.1, k * 1.1 + 0.03, 16.1, 17.97, 0.12, 0.15, true, SMOOTH);
}

const K = 0.79;     // the right block stands nearer than the photo first suggests
function wing(w, front, u1 = w.L) {
  const { rng } = w.B, H = 18.6;
  if (u1 < 2.6) { w.box(WALL_R, 0, u1, 0, H, -0.2, 0); return; }
  const n = Math.max(1, Math.floor(u1 / 3.3)), st = u1 / n, wins = [];
  for (let i = 0; i < n; i++) {
    const c = st * (i + 0.5);
    for (const [a, b] of [[1.9, 4.5], [6.1, 8.6], [10.2, 12.7], [14.2, 16.4]]) wins.push([c - 0.72, c + 0.72, a, b, rng.next() < 0.7 ? FRAME_W : FRAME_D]);
    if (rng.next() < 0.3) w.ac(c - 1.5, [5, 9, 13][Math.floor(rng.next() * 2.99)]);
    if (front) w.box(TRIM_R, st * i - (i ? 0.3 : 0), st * i + 0.3, 5.4, H - 0.9, 0, 0.14);
  }
  w.holes(WALL_R, PLAIN, 0, u1, 0.7, H, wins, 0.28, TRIM_R);
  w.box(CONC, 0, u1, 0, 0.7, -0.3, 0.1); w.box(TRIM_R, 0, u1, 5, 5.25, 0, 0.16); w.box(TRIM_R, -0.2, u1 + 0.2, H - 0.7, H - 0.35, -0.2, 0.35); w.box(TRIM_R, -0.2, u1 + 0.2, H - 0.35, H, -0.4, 0.5);
}

function tower(w, physics) {
  const wins = [], B = w.B, rnd = (...a) => w.box(...a);
  for (let i = 0; i < 4; i++) {
    const c = 5.05 + i * 1.62;
    wins.push([c - 0.47, c + 0.47, 8.5, 9.6, FRAME_W], [c - 0.47, c + 0.47, 10.3, 16.7, FRAME_W], [c - 0.47, c + 0.47, 17.5, 18.6, FRAME_W]);
    for (let z = 11.1; z < 16.5; z += 0.8) w.face(B.fine, FRAME_W, SMOOTH, c - 0.47, c + 0.47, z, z + 0.07, -0.27, 'out');
  }
  wins.push([1, 2.5, 2, 4.9, FRAME_W], [12.6, 14, 2, 4.9, FRAME_W], [5, 10, 0.75, 5.1, DOOR]);
  w.holes(WALL_R, PLAIN, 0, 15, 0.7, 19.3, wins, 0.34, TRIM_R);
  rnd(WALL_R, 3.3, 11.7, 19.3, 23.8, -6, 0.05); rnd(TRIM_R, 3.15, 11.85, 23.65, 23.95, -6, 0.22); rnd(TRIM_R, 3.2, 11.8, 19.2, 19.45, 0, 0.16);
  for (const s of [0, 11.7]) {
    rnd(WALL_R, s, s + 3.3, 19.3, 22.6, -6, -0.25); rnd(TRIM_R, s - 0.12, s + 3.42, 22.6, 22.85, -6, -0.05);
    for (let k = 0; k < 5; k++) rnd(TRIM_R, s + 0.25 + k * 0.64, s + 0.55 + k * 0.64, 19.3, 22.6, -0.25, 0.02);
  }
  for (const s of [3.35, 10.6]) { rnd(TRIM_R, s, s + 1.05, 8.2, 19.2, 0, 0.26); rnd(TRIM_R, s - 0.12, s + 1.17, 16.9, 17.5, 0, 0.36); }
  for (const s of [0, 14.2]) rnd(TRIM_R, s, s + 0.8, 0.7, 19.3, 0, 0.2);
  rnd(CONC, 0, 15, 0, 0.7, -1, 0.12); rnd(TRIM_R, 0, 15, 19, 19.3, 0, 0.3); rnd(TRIM_R, 0, 3.3, 8, 8.25, 0, 0.18); rnd(TRIM_R, 11.7, 15, 8, 8.25, 0, 0.18);
  w.ac(1.6, 10.8); w.ac(12.4, 11); w.ac(2, 13.6);
  for (let k = 0; k < 8; k++) w.box(DOOR, 5.15 + k * 0.6, 5.6 + k * 0.6, 0.8, 3.7, -0.33, -0.27, true, SMOOTH);
  // portico
  rnd(WHITE, 1.3, 14.6, 5.4, 5.95, -0.1, 4.3); rnd(WHITE, 1.1, 14.8, 5.95, 6.2, -0.1, 4.5); rnd(WHITE, 1.3, 14.6, 6.2, 6.4, 3.95, 4.25); rnd(WHITE, 1.2, 14.7, 7.45, 7.65, 3.9, 4.3);
  for (let k = 0; k < 48; k++) rnd(WHITE, 1.5 + k * 0.27, 1.6 + k * 0.27, 6.4, 7.45, 4.03, 4.15, true);
  for (const u of [1.3, 4.6, 7.7, 10.8, 14.2]) rnd(WHITE, u, u + 0.42, 6.2, 7.7, 3.88, 4.32);
  for (const u of [1.2, 14.45]) { rnd(WHITE, u, u + 0.2, 7.45, 7.65, 0, 4.2); for (let k = 0; k < 14; k++) rnd(WHITE, u + 0.05, u + 0.15, 6.3, 7.45, 0.2 + k * 0.28, 0.3 + k * 0.28, true); }
  for (let k = 0; k < 4; k++) rnd(CONC, 0.6 - 0.3 * k, 15.3 + 0.3 * k, 0, 0.62 - 0.155 * k, 0, 4.7 + 0.34 * k);
  for (const u of [2.1, 3.9, 12, 13.8]) {
    const pt = w.p(u, 0, 3.75); physics.addCircle(pt[0], pt[2], 0.36, 5);
    rnd(WHITE, u - 0.5, u + 0.5, 5.25, 5.4, 3.25, 4.25);
    for (const [r0, r1, z0, z1] of [[0.4, 0.33, 0.95, 5.05], [0.5, 0.5, 0.62, 0.95], [0.33, 0.52, 5.05, 5.25]]) for (let i = 0; i < 18; i++) {
      const a = i / 18 * 6.2832, b = (i + 1) / 18 * 6.2832, q = (t, r, z) => [pt[0] + Math.cos(t) * r * K, z * K, pt[2] - Math.sin(t) * r * K], m = (a + b) / 2;
      B.wall.quad([q(a, r0, z0), q(b, r0, z0), q(b, r1, z1), q(a, r1, z1)], [Math.cos(m), 0, -Math.sin(m)], WHITE, [[a, z0], [b, z0], [b, z1], [a, z1]], SMOOTH);
    }
  }
  const at = (u, d) => { const q = w.p(u, 0, d); return [q[0], q[2]]; };
  physics.addPlatform([at(0.3, 0), at(15.3, 0), at(15.3, 4.7), at(0.3, 4.7)], 0.62 * K, at(0.3, 4.7), w.e, 15 * K, 1.02 * K);
}

// ---------------------------------------------------------------- materials
const NOISE = `
float rzH(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float rzN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(rzH(i), rzH(i + vec2(1, 0)), f.x), mix(rzH(i + vec2(0, 1)), rzH(i + vec2(1, 1)), f.x), f.y); }
float rzF(vec2 p) { return rzN(p) * 0.5 + rzN(p * 2.1 + 7.0) * 0.28 + rzN(p * 4.3 + 3.0) * 0.15 + rzN(p * 9.1) * 0.07; }
`;
function patch(mat, shared, key, color, rough = '') {
  mat.customProgramCacheKey = () => `rz-${key}`;
  mat.onBeforeCompile = (s) => {
    s.uniforms.uSnow = shared.uSnow; s.uniforms.uNight = shared.uNight;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float kind;\nvarying float vK;\nvarying vec2 vFa;\nvarying vec3 vWp;\nvarying float vUp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvK = kind; vFa = uv; vUp = normal.y; vWp = (modelMatrix * vec4(position, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uSnow, uNight;\nvarying float vK;\nvarying vec2 vFa;\nvarying vec3 vWp;\nvarying float vUp;${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${color}`).replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${rough}`)
      .replace('#include <emissivemap_fragment>', key === 'glass' ? '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(1.0, 0.72, 0.40) * step(0.55, fract(vK * 37.0)) * uNight * (0.35 + 0.5 * fract(vK * 91.0));' : '#include <emissivemap_fragment>');
  };
  return mat;
}
const SNOW = 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.87, 0.89, 0.93), uSnow * smoothstep(0.5, 0.9, vUp) * 0.92);';
const WALL_GLSL = `
{ vec3 c = diffuseColor.rgb; vec2 f = vFa; float px = max(fwidth(f.x) + fwidth(f.y), 0.0005), near = 1.0 - smoothstep(0.03, 0.14, px);
  if (vK < 2.5) {
    c *= 0.86 + 0.30 * rzF(f * 0.32 + vK * 9.0);
    float run = rzF(vec2(f.x * 2.2, f.y * 0.13));                                   // rain runs down
    c *= mix(1.0, 0.80, smoothstep(0.50, 0.80, run));
    c = mix(c, c * vec3(0.84, 0.86, 0.90), smoothstep(0.60, 0.63, rzN(f * 0.55 + 21.0)) * 0.6);   // repairs in another mix
    c *= mix(1.0, 0.84 + 0.32 * rzN(f * 34.0), near);
    c *= mix(0.62, 1.0, smoothstep(0.0, 2.4, f.y + 0.7 * rzN(f * vec2(1.7, 0.4))));
    if (vK > 0.5) {
      vec2 sz = vK > 1.5 ? vec2(0.27, 0.09) : vec2(1.25, 0.52), q = f / sz; q.x += 0.5 * mod(floor(q.y), 2.0);
      vec2 e = min(fract(q), 1.0 - fract(q)) * sz; float w = vK > 1.5 ? 0.007 : 0.013;
      c *= mix(1.0, 0.86 + 0.24 * rzH(floor(q) + 4.0), vK > 1.5 ? near : 0.8);
      c *= 1.0 - 0.42 * (1.0 - smoothstep(w, w + px, min(e.x, e.y))) * clamp(w * 3.0 / px, 0.0, 1.0);
    }
  } else c *= 0.90 + 0.14 * rzF(f * 0.8);
  diffuseColor.rgb = c; ${SNOW} }`;
const GROUND_GLSL = `
{ vec2 p = vWp.xz; vec3 c;
  if (vK < 0.5) {
    c = mix(texture2D(map, p * 0.29).rgb, texture2D(map, p.yx * 0.113 + 0.37).rgb, 0.45); c = mix(vec3(dot(c, vec3(0.333))), c, 0.35);
    c = c * 0.55 + vec3(0.078, 0.075, 0.069); c *= 0.74 + 0.52 * rzF(p * 0.13); c *= mix(1.0, 0.80, smoothstep(0.56, 0.72, rzF(vec2(p.x * 0.05, p.y * 0.8))));
    c *= mix(1.0, 0.62, smoothstep(0.66, 0.76, rzF(p * 0.75 + 3.0))); c *= mix(0.92, 1.1, rzN(p * 21.0));
  } else if (vK < 1.5) {
    vec2 q = p / vec2(0.40, 0.40), e = min(fract(q), 1.0 - fract(q)) * 0.40; float px = fwidth(q.x) * 0.4 + 0.0005;
    c = mix(vec3(0.235, 0.215, 0.19), vec3(0.255, 0.20, 0.17), step(0.72, rzH(floor(q) + 2.0))) * (0.84 + 0.26 * rzH(floor(q)));
    c *= 1.0 - 0.45 * (1.0 - smoothstep(0.006, 0.006 + px, min(e.x, e.y))) * clamp(0.02 / px, 0.0, 1.0); c *= 0.72 + 0.5 * rzF(p * 0.4); c *= 0.9 + 0.2 * rzN(p * 30.0);
    c = mix(c, vec3(0.15, 0.095, 0.035), smoothstep(0.70, 0.78, rzN(p * 6.0)) * smoothstep(0.42, 0.66, rzF(p * 0.21 + 5.0)) * 0.55);     // last leaves
  } else {
    c = mix(vec3(0.075, 0.115, 0.026), vec3(0.135, 0.150, 0.052), rzF(p * 0.6)); c = mix(c, vec3(0.17, 0.135, 0.085), smoothstep(0.58, 0.74, rzF(p * 0.27 + 9.0)));
    c *= 0.62 + 0.55 * rzN(p * 26.0) + 0.25 * rzN(p * 71.0);
  }
  diffuseColor.rgb = c; ${SNOW} }`;

// a blue spruce: whorls of drooping boughs, each one a bent card with needles painted on it
function sprayTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 512; const g = c.getContext('2d'), r = makeRng(12);
  g.fillStyle = 'rgba(70,92,88,0)'; g.fillRect(0, 0, 256, 512);
  const twig = (x, y, a, L, w) => {
    for (let t = 0; t < L; t += 2.2) {
      const X = x + Math.sin(a) * t, Y = y - Math.cos(a) * t, n = w * (1 - 0.55 * t / L);
      for (const s of [-1, 1]) { const b = a + s * r.range(0.55, 1.15), l = r.range(0.35, 1.2); g.strokeStyle = `rgb(${88 * l + 26 | 0},${110 * l + 28 | 0},${98 * l + 24 | 0})`; g.lineWidth = 1.7; g.beginPath(); g.moveTo(X, Y); g.lineTo(X + Math.sin(b) * n, Y - Math.cos(b) * n); g.stroke(); }
    }
  };
  for (let i = 0; i < 15; i++) { const y = 492 - i * 29, L = 118 * (1 - i / 17) + 14; for (const s of [-1, 1]) twig(128, y, s * r.range(0.75, 1.0), L, 15); }
  twig(128, 510, 0, 496, 16);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function buildFirs(g, physics, shared) {
  const r = makeRng(77), B = new Buf(), H = 12;
  for (let z = 0.5; z < H - 0.3; z += 0.36 * (1 - 0.35 * z / H)) {
    const t = z / H, n = t < 0.75 ? 9 : 6, L0 = 3.5 * Math.pow(1 - t, 0.82) + 0.22, a0 = r.range(0, 6.28);
    for (let i = 0; i < n; i++) {
      const a = a0 + i * 6.283 / n + r.range(-0.2, 0.2), L = L0 * r.range(0.78, 1.12), w = 0.12 + L * 0.27, roll = r.range(-0.5, 0.5), dr = 0.36 * (1 - t) - 0.16, cs = [Math.cos(a), Math.sin(a)], l = r.range(0.72, 1.15);
      const P = (s, e) => { const d = s * L, y = z - dr * d + 0.16 * L * s * s * s - Math.abs(e) * w * 0.35 + e * roll * w; return [cs[0] * d - cs[1] * e * w, y, cs[1] * d + cs[0] * e * w]; };
      for (let k = 0; k < 3; k++) for (const [e0, e1] of [[-1, 0], [0, 1]]) {
        const s0 = k / 3, s1 = (k + 1) / 3, sh = (s) => l * (0.38 + 0.62 * s), N = [cs[0] * 0.55, 0.8, cs[1] * 0.55], b = B.p.length / 3;
        B.quad([P(s0, e0), P(s0, e1), P(s1, e1), P(s1, e0)], N, [1, 1, 1], [[e0 / 2 + 0.5, s0], [e1 / 2 + 0.5, s0], [e1 / 2 + 0.5, s1], [e0 / 2 + 0.5, s1]]);
        [s0, s0, s1, s1].forEach((s, j) => { for (let q = 0; q < 3; q++) B.c[(b + j) * 3 + q] = sh(s); });   // dark near the trunk
      }
    }
  }
  const map = sprayTexture(), mat = new THREE.MeshStandardMaterial({ map, alphaTest: 0.35, vertexColors: true, roughness: 0.85, side: THREE.DoubleSide });
  mat.customProgramCacheKey = () => 'rz-fir';
  mat.onBeforeCompile = (s) => {
    s.uniforms.uSnow = shared.uSnow;
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uSnow;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.87, 0.89, 0.93), uSnow * 0.55 * smoothstep(0.55, 0.95, vColor.r));')
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');       // both sides of a bough are lit alike
  };
  const src = B.mesh(mat, 'x', true), wood = new THREE.CylinderGeometry(0.03, 0.2, H - 0.4, 8).translate(0, H / 2 - 0.2, 0);
  const a = new THREE.InstancedMesh(src.geometry, mat, firs.length), b = new THREE.InstancedMesh(wood, new THREE.MeshStandardMaterial({ color: 0x43372c, roughness: 1 }), firs.length);
  firs.forEach(([x, z, h], i) => { const s = h / H, m = new THREE.Matrix4().makeRotationY(i * 2.3).scale(new THREE.Vector3(s * r.range(0.92, 1.1), s, s)).setPosition(x, SIDEWALK_Y - 0.05, z); a.setMatrixAt(i, m); b.setMatrixAt(i, m); physics.addCircle(x, z, 0.3, 5); });
  a.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: 0.35 });
  a.name = 'RzFirs'; b.name = 'RzFirTrunks'; a.castShadow = b.castShadow = a.receiveShadow = true; a.computeBoundingSphere(); b.computeBoundingSphere(); g.add(a, b);
}

// ---------------------------------------------------------------- build
export async function buildRazzakova(builder) {
  if (!ON || !rings) return;
  const g = new THREE.Group(), { physics, shared, root } = builder, rng = makeRng(1936); g.name = 'Razzakova';
  const B = { wall: new Buf(), fine: new Buf(), glass: new Buf(), rng };
  const std = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, ...o });
  const wallMat = patch(std({ roughness: 0.92 }), shared, 'wall', WALL_GLSL), glassMat = patch(std({ roughness: 0.07, metalness: 0.25, envMapIntensity: 1.25 }), shared, 'glass', '');

  // every edge of a footprint, turned so that the wall looks outwards
  const edges = (ring) => ring.map((p, i) => { const q = ring[(i + 1) % ring.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, n = [-(q[1] - p[1]) / L, (q[0] - p[0]) / L]; return pointInPolygon((p[0] + q[0]) / 2 + n[0] * 0.3, (p[1] + q[1]) / 2 + n[1] * 0.3, ring) ? [q, p] : [p, q]; });
  const looks = ([a, b]) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / L, (b[0] - a[0]) / L]; };
  for (const e of edges(rings.left)) { const n = looks(e); ministry(new Wall(B, e[0], e[1]), n[0] > 0.8 && e[0][0] > 80 ? 2 : n[1] > 0.8 ? 1 : 0); }
  for (const e of edges(rings.right)) {
    const n = looks(e), w = new Wall(B, e[0], e[1], K), main = n[1] > 0.8 && Math.min(e[0][0], e[1][0]) < 118;
    if (main) { const s = w.L - 15; wing(w, true, s); tower(new Wall(B, e[0], e[1], K, s * K), physics); } else wing(w, n[1] > 0.8 || n[0] < -0.8);
  }
  const roof = (ring, y, c) => {
    const pts = ring.map((p) => new THREE.Vector2(p[0], p[1])), f = THREE.ShapeUtils.triangulateShape(pts, []), W = B.wall, b = W.p.length / 3;
    for (const p of ring) { W.p.push(p[0], y, p[1]); W.n.push(0, 1, 0); W.c.push(...c); W.uv.push(p[0], 9); W.k.push(SMOOTH); }
    for (const t of f) { const [i, j, k] = t, up = (pts[j].x - pts[i].x) * (pts[k].y - pts[i].y) - (pts[j].y - pts[i].y) * (pts[k].x - pts[i].x) < 0; W.i.push(b + i, b + (up ? j : k), b + (up ? k : j)); }
  };
  roof(rings.left, 17.2, CONC); roof(rings.right, 18.3 * K, CONC);
  physics.addBuildingPoly(rings.left, 0, 17.9); physics.addBuildingPoly(rings.right, 0, 14.7);

  buildFirs(g, physics, shared);

  // the round juniper and signs with P
  const [jx, jz] = rzXZ(-20.2, 16), J = new Buf(), v = new THREE.Vector3(), t = new THREE.Vector3(), s = new THREE.Vector3();
  for (let i = 0; i < 5200; i++) {
    v.set(rng.range(-1, 1), rng.range(-0.8, 1), rng.range(-1, 1)); if (v.lengthSq() > 1 || v.lengthSq() < 0.05) continue; v.normalize();
    const r = rng.range(0.9, 1.02), x = v.x * 2.1 * r, y = 1.85 + v.y * 1.8 * r, z = v.z * 2.1 * r, l = rng.range(0.5, 1.25); t.set(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)).cross(v).normalize().multiplyScalar(0.05); s.copy(v).addScaledVector(t, 9).normalize().multiplyScalar(0.2);
    J.quad([[x - t.x, y - t.y, z - t.z], [x + t.x, y + t.y, z + t.z], [x + s.x, y + s.y, z + s.z], [x + s.x - t.x, y + s.y - t.y, z + s.z - t.z]], [v.x, v.y, v.z], [0.030 * l, 0.062 * l, 0.022 * l], [[0, 0], [1, 0], [1, 1], [0, 1]], SMOOTH);
  }
  const jm = J.mesh(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }), 'RzJuniper', true); jm.position.set(jx, SIDEWALK_Y, jz);
  const core = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14).scale(1.9, 1.62, 1.9), new THREE.MeshStandardMaterial({ color: 0x0e1a0b, roughness: 1 })); core.position.set(jx, SIDEWALK_Y + 1.85, jz);
  g.add(jm, core); physics.addCircle(jx, jz, 1.9, 3.6);
  const cv = document.createElement('canvas'); cv.width = cv.height = 128; const x2 = cv.getContext('2d'); x2.fillStyle = '#f3f3f0'; x2.fillRect(0, 0, 128, 128); x2.fillStyle = '#1550a8'; x2.fillRect(6, 6, 116, 116); x2.fillStyle = '#fff'; x2.font = 'bold 96px sans-serif'; x2.textAlign = 'center'; x2.fillText('P', 64, 98);
  const pt = new THREE.CanvasTexture(cv); pt.colorSpace = THREE.SRGBColorSpace; const pm = new THREE.MeshStandardMaterial({ map: pt, roughness: 0.45, side: THREE.DoubleSide }), iron = new THREE.MeshStandardMaterial({ color: 0x8b8f92, metalness: 0.6, roughness: 0.45 });
  for (const [X, Y] of [[-9.9, 12.2], [10.4, 14.2]]) { const [x, z] = rzXZ(X, Y), q = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.7), pm), pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 3.9, 8), iron); q.position.set(x, 3.5, z + 0.06); q.rotation.y = -TH; pole.position.set(x, 1.95, z); g.add(q, pole); if (X > 0) physics.addCircle(x, z, 0.05, 3.9); }

  // ground
  const G = new Buf(), poly = (P, y, k) => { const b = G.p.length / 3; for (const [x, z] of P) { G.p.push(x, y, z); G.n.push(0, 1, 0); G.c.push(1, 1, 1); G.uv.push(x, z); G.k.push(k); }
    const V = P.map((p) => new THREE.Vector2(p[0], p[1])); for (const [i, j, k2] of THREE.ShapeUtils.triangulateShape(V, [])) { const up = (V[j].x - V[i].x) * (V[k2].y - V[i].y) - (V[j].y - V[i].y) * (V[k2].x - V[i].x) < 0; G.i.push(b + i, b + (up ? j : k2), b + (up ? k2 : j)); } };
  const rect = (X0, X1, Y0, Y1, y, k) => poly([[X0, Y0], [X1, Y0], [X1, Y1], [X0, Y1]].map(([X, Y]) => rzXZ(X, Y)), y, k);
  rect(-15, 15, S1, N1, 0.004, 0); rect(-WX, -15, -CW - 0.2, CW + 0.2, 0.004, 0); rect(15, WX, -CW - 0.2, CW + 0.2, 0.004, 0);
  for (const r of rings.pave) poly(r, SIDEWALK_Y + 0.002, 1);
  const LY = SIDEWALK_Y + 0.02;
  rect(-WX, -17.6, 14.2, 27, LY, 2); rect(34, WX, 13, 17.4, LY, 2); for (const s of [-1, 1]) rect(Math.min(s * 17, s * WX), Math.max(s * 17, s * WX), S1, -14.5, LY, 2);
  for (const s of [-1, 1]) for (let Y = -20; Y > S1 + 4; Y -= 8.4) rect(s * 12.8 - 0.8, s * 12.8 + 0.8, Y - 2.2, Y - 0.4, LY, 2);
  const tex = await new THREE.TextureLoader().loadAsync('/web-assets/materials/asphalt_cracked/albedo.webp').catch(() => null);
  if (tex) { tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; }
  const gm = G.mesh(patch(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.93 }), shared, 'ground', GROUND_GLSL), 'RzGround', false); g.add(gm);

  // cracks: a wandering line with side branches, laid on the asphalt
  const T = new Buf(), crack = (X, Y, dir, len, w0) => {
    let a = dir;
    for (let l = 0; l < len; l += 0.28) {
      a += rng.range(-0.75, 0.75); a += (dir - a) * 0.3; const nX = X + Math.cos(a) * 0.3, nY = Y + Math.sin(a) * 0.3, w = w0 * rng.range(0.35, 1.2) * Math.min(1, (len - l) / 2), sx = -Math.sin(a) * w, sy = Math.cos(a) * w;
      if (!(Math.abs(nX) < (nY > 0 ? RW : RS) - 0.3 || (Math.abs(nY) < CW - 0.3 && Math.abs(nX) < WX))) break;
      const P = [[X - sx, Y - sy], [nX - sx, nY - sy], [nX + sx, nY + sy], [X + sx, Y + sy]].map(([p, q]) => { const [x, z] = rzXZ(p, q); return [x, 0.012, z]; });
      T.quad(P, [0, 1, 0], [0.022, 0.021, 0.020], [[0, 0], [1, 0], [1, 1], [0, 1]], SMOOTH); X = nX; Y = nY;
      if (len > 5 && rng.next() < 0.07) crack(X, Y, a + (rng.next() < 0.5 ? -1 : 1) * rng.range(0.6, 1.3), rng.range(1.2, 4.5), w0 * 0.65);
    }
  };
  for (let i = 0; i < 34; i++) crack(rng.range(-22, 22), rng.range(-6, 6), rng.range(-0.5, 0.5) + (i % 3 ? 0 : 1.4), rng.range(4, 14), rng.range(0.012, 0.026));
  for (let i = 0; i < 46; i++) crack(rng.range(-6, 6), rng.range(S1 + 5, N1 - 5), 1.57 + rng.range(-0.5, 0.5) + (i % 3 ? 0 : 1.5), rng.range(4, 13), rng.range(0.011, 0.024));
  g.add(T.mesh(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 'RzCracks', false));

  const fine = B.fine.mesh(wallMat, 'RzFine', false);
  g.add(B.wall.mesh(wallMat, 'RzWalls', true), fine, B.glass.mesh(glassMat, 'RzGlass', false));
  root.add(g);
  builder.lodSets.push({ update: (x, z) => { const [X, Y] = rzLocal(x, z), d = Math.max(Math.abs(X) - 60, Math.abs(Y - 40) - 60); fine.visible = d < 130; gm.visible = d < 700; } });
}
