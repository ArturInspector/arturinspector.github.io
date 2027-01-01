import { fit } from './phoneMem.js';
import { newTower } from './publicHouses.js';
import { FARWALL_GLSL } from './farWall.js';
import { eliteLook, genLook, mansard, FAR_LOOK } from './eliteLooks.js';
import { soften, addTwin, fadeAttr, Swaps, clock, SPAN, GONE } from './fade.js';
import { TW, loadTowers, newBuild, inCells, towerLook, Towers, genGround } from './towers.js';
import * as THREE from 'three';
import { primeLater } from './prime.js';
import { NOISE_GLSL } from './shaders.js';
import { frontWall } from './shopFronts.js';
import { msUniforms, MS_PARS, MIRROR_PARS, mirrorGlass } from './weather.js';
import { SIDEWALK_Y, FX_CFG } from './config.js';
import { CityDetails } from './details.js';
import { footprintObb } from './typicalHouses.js';
import { KIT, KIT_W, KIT_BOX, KIT_ATTR, loadPanelKit, makeKitMaterial } from './panelKit.js';
import { genStal } from './stalinka.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Procedural typical houses on plain OSM footprints (replaces the image-to-3D meshes of typicalHouses.js):
//   khr   khrushchevka 1-464 / 1-447, 4-5 floors x 2.8 m, room-size panels, balconies, entrances every 4 cells
//   p105  panel series 105, 9-10 floors, uniform panels, recessed loggias, lift rooms on the roof
//   stal  stalinka, 3-4 floors, plaster, rusticated ground floor, pilasters, cornice, hipped tin roof
//   elit  "elitka" (Bishkek housing complexes 2005-2024), 9-16 floors, facing brick, aluminium glazing,
//         shop windows on the ground floor, glass oriels, corner towers and a crown, yard barrier
//
// Shape grammar (CityEngine style): house -> facades (2 long, 2 ends) -> floors -> cells of the type's bay width,
// stretched so that a whole number of cells fills the OSM side exactly -> modules. Modules are three instanced
// geometries shared by every house of every type: a holed panel (9-slice: the vertex shader places the hole,
// its reveal, the sill and the back cap from per-instance numbers), a box (slabs, railings, canopies, pilasters,
// cornices, roof exits, antennas, AC units, barrier) and a quad (glass: frames, curtains and an interior-mapped
// room are drawn by the shader). Near LOD (< 150 m): the modules of the houses around the camera, rebuilt when
// that set changes: 3 draws. Far: one instanced quad per facade with the same grid drawn by the shader,
// which fades into a plain tinted box past ~400 m: 1 draw. Hipped roofs: one merged mesh.

const NEAR_IN = 150, NEAR_OUT = 165;
const RES_NAME = /ЖК|резид|resident|tower|тауэр|элит|сити|city|plaza|плаза|park|парк|авангард/i;

// ---------------------------------------------------------------- selection

function ringArea(r) {
  let a = 0;
  for (let i = 0; i < r.length; i++) {
    const p = r[i], q = r[(i + 1) % r.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return Math.abs(a) / 2;
}

// -> 'khr' | 'p105' | 'stal' | 'elit' | null
export function houseKind(b, o) {
  const lv = Number(b.levels), t = String(b.type), nm = String(b.name || '');
  if (nm) return (lv >= 8 && lv <= 16 && RES_NAME.test(nm) && o.D >= 11 && o.D <= 30) ? 'elit' : null;
  if (lv >= 9 && lv <= 10 && (t === 'panel' || t === 'admin')) {
    if (o.D >= 10 && o.D <= 15.5 && o.L >= 24 && !(TW.ready && newBuild(b, o))) return 'p105';
    return o.D >= (TW.ready ? 9.5 : 12) && o.D <= 30 ? 'elit' : null;
  }
  if (lv >= 11 && lv <= 16 && (t === 'panel' || t === 'admin') && o.D >= 12 && o.D <= 30) return 'elit';
  if (((lv === 5 && (t === 'stalinka' || t === 'khrushchevka' || t === 'admin')) || (t === 'khrushchevka' && lv === 4))
    && o.D >= 9 && o.D <= 15.5) return 'khr';
  if (t === 'stalinka' && (lv === 4 || (lv === 3 && b.src === 'osm')) && o.D >= 10 && o.D <= 20) return 'stal';
  return null;
}

function fitHouse(b) {
  if (!b.outer || b.outer.length < 4 || (b.holes && b.holes.length) || b.shops) return null;
  const o = footprintObb(b.outer);
  if (o.L < 16 || ringArea(b.outer) / o.area < 0.93) return null;
  const kind = houseKind(b, o);
  return kind ? { kind, o } : null;
}

// ---------------------------------------------------------------- random

function rngOf(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hashN = (...v) => {
  let h = 2166136261;
  for (const x of v) { h ^= Math.floor(x * 1000) | 0; h = Math.imul(h, 16777619); }
  h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
};
const pick = (r, arr) => arr[Math.floor(r() * arr.length) % arr.length];
const lin = (c) => c.map((x) => Math.pow(x, 2.2));
const jit = (r, c, a) => { const k = 1 + (r() - 0.5) * a; return c.map((x) => Math.min(1, x * k * (1 + (r() - 0.5) * a * 0.3))); };

// ---------------------------------------------------------------- type specs

const SPEC = {
  khr: { cell: 3.2, fh: 2.8, fh0: 2.8, P: 0.9, parapet: 0.45, win: [1.5, 1.4], sill: 0.85, rev: 0.15 },
  p105: { cell: 3.2, fh: 2.8, fh0: 2.8, P: 1.1, parapet: 0.9, win: [1.8, 1.5], sill: 0.8, rev: 0.16 },
  stal: { cell: 3.0, fh: 3.2, fh0: 3.5, P: 0.9, parapet: 0, win: [1.4, 1.95], sill: 0.8, rev: 0.28 },
  elit: { cell: 3.4, fh: 3.0, fh0: 4.4, P: 0.15, parapet: 1.3, win: [1.6, 1.6], sill: 0.8, rev: 0.2 },
};

// wall kinds (wall shader): 0 khr panel, 1 105 panel, 2 plaster, 3 rusticated plaster, 4 brick, 5 vent facade / bands,
// 6 plinth, 7 raw concrete, 8 painted metal sheet, 9 roofing felt, 10 galvanized tin, 11 AC unit, 12 rusty steel,
// 13 granite, 14 barrier boom
// glass styles (glass shader): 0 old wood 3-leaf, 1 PVC white, 2 PVC brown, 3 balcony door + window, 4 stair window,
// 5 metal door, 6 shop window / glass door, 7 aluminium glazing with spandrel, 8 home-made balcony glazing,
// 9 stalinka tall wood window, 10 roof-exit door

const PAL = {
  khr: [[0.71, 0.65, 0.56], [0.67, 0.63, 0.57], [0.74, 0.68, 0.58], [0.68, 0.59, 0.51], [0.65, 0.63, 0.59], [0.77, 0.72, 0.63]],
  p105: [[0.80, 0.80, 0.78], [0.76, 0.77, 0.76], [0.82, 0.79, 0.72], [0.74, 0.76, 0.78]],
  stal: [[0.88, 0.64, 0.36], [0.90, 0.70, 0.50], [0.84, 0.58, 0.50], [0.70, 0.74, 0.56], [0.86, 0.76, 0.52], [0.80, 0.68, 0.58]],
  elit: [[0.80, 0.68, 0.52], [0.64, 0.36, 0.25], [0.88, 0.86, 0.82], [0.36, 0.36, 0.38], [0.72, 0.56, 0.42]],
};
const RAIL = [[0.64, 0.66, 0.61], [0.58, 0.61, 0.64], [0.80, 0.80, 0.78], [0.50, 0.41, 0.33], [0.70, 0.66, 0.58], [0.66, 0.56, 0.46], [0.76, 0.73, 0.65], [0.52, 0.53, 0.50]];
const FRAME_WOOD = [[0.86, 0.85, 0.80], [0.80, 0.78, 0.70], [0.42, 0.26, 0.14], [0.70, 0.72, 0.68]];
const UP_DOORS = [[0.46, 0.28, 0.16], [0.24, 0.42, 0.32], [0.48, 0.49, 0.50], [0.52, 0.20, 0.16], [0.24, 0.38, 0.54], [0.56, 0.42, 0.26]];
const DOORS = [[0.30, 0.18, 0.11], [0.20, 0.28, 0.22], [0.36, 0.36, 0.38], [0.40, 0.14, 0.12], [0.18, 0.18, 0.20]];

// ---------------------------------------------------------------- module accumulators

class Acc {
  constructor(nAttr) { this.n = 0; this.cap = 64; this.mat = new Float32Array(1024); this.attr = Array.from({ length: nAttr }, () => new Float32Array(256)); }
  push(m, ...vs) {
    if (this.n === this.cap) {
      this.cap *= 2;
      const g = (a) => { const b = new Float32Array(a.length * 2); b.set(a); return b; };
      this.mat = g(this.mat); this.attr = this.attr.map(g);
    }
    const n = this.n++, e = m.elements;
    for (let i = 0, o = n * 16; i < 16; i++) this.mat[o + i] = e[i];
    for (let k = 0, o = n * 4; k < vs.length; k++) { const a = this.attr[k], v = vs[k]; a[o] = v[0]; a[o + 1] = v[1]; a[o + 2] = v[2]; a[o + 3] = v[3]; }
  }
  pack() { return { n: this.n, mat: this.mat.slice(0, this.n * 16), attr: this.attr.map((a) => a.slice(0, this.n * 4)) }; }
}

const _m = new THREE.Matrix4(), _t = new THREE.Matrix4(), _r = new THREE.Matrix4(), _s = new THREE.Matrix4();

// ---------------------------------------------------------------- house description

function describe(b, fit, y0) {
  const { kind, o } = fit;
  const S = SPEC[kind];
  const id = Number(b.id) || 1;
  const r = rngOf(id * 2654435761);
  let levels = Math.round(Number(b.levels));
  if (kind === 'p105') levels = Math.max(9, Math.min(10, levels));
  const flip = r() < 0.5;             // which long side is the entrance (yard) side
  const ang = o.ang + (flip ? Math.PI : 0);
  const H = new THREE.Matrix4().makeTranslation(o.cx, y0, o.cz).multiply(new THREE.Matrix4().makeRotationY(-ang));
  const tint = lin(jit(r, pick(r, PAL[kind]), 0.06));
  const floorY = (f) => S.P + (f === 0 ? 0 : S.fh0 + (f - 1) * S.fh);
  const floorH = (f) => (f === 0 ? S.fh0 : S.fh);
  const wallTop = floorY(levels);
  const top = wallTop + S.parapet + (kind === 'stal' ? Math.min(4.5, o.D * 0.32) : 0) + (kind === 'elit' ? 1.0 : 0);
  return {
    id, kind, S, o, L: o.L, D: o.D, levels, H, y0, tint, seed: r(), r, flip0: flip,
    floorY, floorH, wallTop, top,
    cx: o.cx, cz: o.cz, cos: Math.cos(o.ang), sin: Math.sin(o.ang),
    trim: lin(jit(r, [0.93, 0.91, 0.86], 0.04)),
    bothBalc: r() < 0.35,
    roofTint: lin(pick(r, [[0.52, 0.53, 0.52], [0.40, 0.46, 0.40], [0.50, 0.30, 0.24], [0.58, 0.58, 0.56]])),
    brick2: lin(pick(r, [[0.42, 0.26, 0.18], [0.88, 0.86, 0.82], [0.30, 0.30, 0.32]])),
    // 40 % of the new complexes wear composite cassettes: grey, graphite or a light warm grey
    cass: kind === 'elit' && r() < 0.4 ? lin(pick(r, [[0.55, 0.56, 0.57], [0.22, 0.23, 0.25], [0.70, 0.69, 0.66], [0.38, 0.39, 0.41]])) : null,
  };
}

// facade frames in house space: origin at the facade's left end seen from outside, x along it, z outward
function facades(h) {
  const L = h.L, D = h.D;
  return [
    { side: 0, len: L, F: new THREE.Matrix4().makeTranslation(-L / 2, 0, D / 2) },                                   // entrance
    { side: 1, len: L, F: new THREE.Matrix4().makeTranslation(L / 2, 0, -D / 2).multiply(_r.makeRotationY(Math.PI)) },
    { side: 2, len: D, F: new THREE.Matrix4().makeTranslation(L / 2, 0, D / 2).multiply(_r.makeRotationY(Math.PI / 2)) },
    { side: 3, len: D, F: new THREE.Matrix4().makeTranslation(-L / 2, 0, -D / 2).multiply(_r.makeRotationY(-Math.PI / 2)) },
  ].map((f) => ({ ...f, W: new THREE.Matrix4().multiplyMatrices(h.H, f.F) }));
}

// ---------------------------------------------------------------- near modules of one house

// a brand sign (brands.js) hangs over this stretch of the wall
const HUNG = [];
export function hangBrands(signs) { HUNG.length = 0; HUNG.push(...signs); }
const branded = (e, x, w) => HUNG.some((s) => { const dx = s[1] - e[12], dz = s[2] - e[14]; return Math.abs(dx * e[8] + dz * e[10]) < 1.2 && Math.abs(dx * e[0] + dz * e[2] - x) < (w + s[5]) / 2; });

// the module helpers of one house
function kit(h) {
  const panels = new Acc(4), boxes = new Acc(2), glass = new Acc(3), dishes = new Acc(0), bars = new Acc(2);
  const r = rngOf(h.id * 7 + 13), g0 = h.y0;
  const fac = facades(h);
  const dirt = h.look ? 0.25 + h.seed * 0.25 : 0.6 + h.seed * 0.6;

  const panel = (fw, x, y, W, Hh, depth, kind, hole, tint, flags = 2) => {
    _m.multiplyMatrices(fw.W, _t.makeTranslation(x, y, 0));
    const hl = hole || [W / 2, Hh / 2, W / 2, Hh / 2];
    if (h.cass && kind === 4) { kind = 18; tint = h.cass; }
    panels.push(_m, [W, Hh, hole ? depth : 0.001, kind], hl, [tint[0], tint[1], tint[2], dirt], [hole ? flags : flags & ~1, g0 + h.wallTop, r(), g0]);
  };
  // box by facade-local extents (x along, y up, z outward)
  const box = (fw, x0, x1, y0, y1, z0, z1, kind, tint, rust = 0, pattern = 0) => {
    _m.multiplyMatrices(fw.W, _t.makeTranslation((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2));
    _m.multiply(_s.makeScale(Math.max(0.005, x1 - x0), Math.max(0.005, y1 - y0), Math.max(0.005, z1 - z0)));
    if (h.cass && kind === 4) { kind = 18; tint = h.cass; }
    boxes.push(_m, [tint[0], tint[1], tint[2], rust], [kind, pattern, r(), g0]);
  };
  // box rotated about its own x axis (sloped covers)
  const tbox = (fw, cx, cy, cz, sx, sy, sz, rotX, kind, tint, rust = 0, pattern = 0) => {
    _m.multiplyMatrices(fw.W, _t.makeTranslation(cx, cy, cz)).multiply(_r.makeRotationX(rotX)).multiply(_s.makeScale(sx, sy, sz));
    boxes.push(_m, [tint[0], tint[1], tint[2], rust], [kind, pattern, r(), g0]);
  };
  // the outer frame of a window as a real 6 cm box ring in the reveal, so the glass sits deep and the reveal shades it
  const ring = (fw, x0, y0, ww, wh, zb, col) => {
    const t = 0.065, d = 0.075;
    box(fw, x0, x0 + ww, y0, y0 + t, zb, zb + d, 16, col);
    box(fw, x0, x0 + ww, y0 + wh - t, y0 + wh, zb, zb + d, 16, col);
    box(fw, x0, x0 + t, y0 + t, y0 + wh - t, zb, zb + d, 16, col);
    box(fw, x0 + ww - t, x0 + ww, y0 + t, y0 + wh - t, zb, zb + d, 16, col);
  };
  const dish = (fw, x, y, z, s = 1) => {
    _m.multiplyMatrices(fw.W, _t.makeTranslation(x, y, z)).multiply(_r.makeRotationY((r() - 0.5) * 0.8)).multiply(_s.makeScale(s, s, s));
    dishes.push(_m);
  };
  // box in house space
  const hbox = (x0, x1, y0, y1, z0, z1, kind, tint, rust = 0, pattern = 0) => {
    _m.multiplyMatrices(h.H, _t.makeTranslation((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2));
    _m.multiply(_s.makeScale(x1 - x0, y1 - y0, z1 - z0));
    boxes.push(_m, [tint[0], tint[1], tint[2], rust], [kind, pattern, r(), g0]);
  };
  // glass quad, origin bottom-left, in facade space; rot: 0 facing out, -1 facing facade-left, +1 facing facade-right
  const quad = (fw, x, y, z, w, hh, style, frame, roomW, curtain, lit, roomD, sill, rot = 0) => {
    _m.multiplyMatrices(fw.W, _t.makeTranslation(x, y, z));
    if (rot) _m.multiply(_r.makeRotationY(rot * Math.PI / 2));
    _m.multiply(_s.makeScale(w, hh, 1));
    glass.push(_m, [w, hh, style, r()], [frame[0], frame[1], frame[2], roomW], [curtain, lit, roomD, sill]);
  };
  // band all around the house (cornices, parapets, belts): long sides cover the corners, ends fit between
  const band = (y0, y1, proud, inner, kind, tint, rust = 0, pattern = 0) => {
    for (const fw of fac) {
      if (fw.side < 2) box(fw, -proud, fw.len + proud, y0, y1, -inner, proud, kind, tint, rust, pattern);
      else box(fw, inner, fw.len - inner, y0, y1, -inner, proud, kind, tint, rust, pattern);
    }
  };

  // alpha-cut sheet of bars: rot 0 facing out, 1 along z from the wall outwards
  const grid = (fw, x, y, z, w, hh, tint, pat, rot = 0) => {
    _m.multiplyMatrices(fw.W, _t.makeTranslation(x, y, z));
    if (rot) _m.multiply(_r.makeRotationY(-Math.PI / 2));
    bars.push(_m.multiply(_s.makeScale(w, hh, 1)), [tint[0], tint[1], tint[2], 0.1], [8, pat, r(), g0]);
  };
  const pack = () => ({ panels: panels.pack(), boxes: boxes.pack(), glass: glass.pack(), dishes: dishes.pack(), bars: bars.pack() });
  return { panel, box, tbox, ring, dish, hbox, quad, band, grid, fac, r, glass, pack };
}

function genModules(h, tier) {
  const k = kit(h), S = h.S;
  if (h.tw) { genGround(h, k, hashN, jointOf); return k.pack(); }
  if (h.look) { genLook(h, k, hashN, tier); return k.pack(); }
  if (h.kind === 'stal' && KIT.walls) return genStal(h, k, Acc, hashN);
  const { panel, box, tbox, ring, dish, hbox, quad, band, fac, r, glass } = k;

  const frameFor = (key) => {
    const q = hashN(h.id, key);
    if (h.kind === 'elit') return { style: 1, col: lin(q < 0.8 ? [0.9, 0.9, 0.88] : [0.30, 0.30, 0.32]) };
    if (q < 0.42) return { style: 0, col: lin(FRAME_WOOD[Math.floor(hashN(key, 3) * 4)]) };
    if (q < 0.86) return { style: 1, col: lin([0.92, 0.92, 0.90]) };
    return { style: 2, col: lin([0.34, 0.22, 0.14]) };
  };
  const winCurtain = (key) => hashN(h.id, key, 5);
  const winLit = (key) => hashN(h.id, key, 9);

  const ent = [];        // entrance cell indexes on side 0
  for (const fw of fac) {
    const long = fw.side < 2;
    const n = Math.max(1, Math.round(fw.len / S.cell));
    const w = fw.len / n;
    fw.n = n; fw.w = w;
    // entrance (stair) cells: one per section of 4 cells on the yard side
    const stairs = new Set();
    if (fw.side === 0) {
      const ns = Math.max(1, Math.floor(n / 4));
      const off = Math.floor((n - ns * 4) / 2);
      for (let k = 0; k < ns; k++) { const c = Math.min(n - 1, off + 4 * k + 1 + (h.kind === 'stal' ? 1 : 0)); stairs.add(c); ent.push(c); }
    }
    const elitPat = h.kind === 'elit' ? (h.seed < 0.5 ? [1, 0, 0] : [1, 0]) : null;
    // oriels (elitka): pairs of cells on the street side
    const oriel = new Set();
    if (h.kind === 'elit' && fw.side === 1 && n >= 8 && h.seed > 0.3) {
      for (const c of [Math.floor(n / 4), Math.floor((3 * n) / 4) - 1]) { oriel.add(c); oriel.add(c + 1); }
    }
    const endWindows = h.kind === 'stal' || h.kind === 'elit';
    const shopRow = fw.side === 1 && (h.kind === 'elit' || (h.kind === 'p105' && h.seed < 0.6));

    // plinth row (from below grade, flush) with vents
    for (let i = 0; i < n; i++) {
      if (fw.side === 0 && stairs.has(i)) continue;
      if (shopRow) continue;                                         // shop windows go down to the pavement
      if (h.kind === 'stal') continue;                               // granite band instead
      const kind = h.kind === 'stal' ? 13 : 6;
      const vh = h.kind === 'elit' ? null : [w / 2 - 0.2, S.P * 0.5 + 0.45, w / 2 + 0.2, S.P * 0.5 + 0.65];
      panel(fw, i * w, -0.6, w, S.P + 0.6, 0.3, kind, (long || endWindows) && vh && S.P > 0.5 ? vh : null,
        h.kind === 'stal' ? lin([0.46, 0.30, 0.28]) : lin([0.40, 0.39, 0.37]), 2);
    }

    for (let f = 0; f < h.levels; f++) {
      const y = h.floorY(f), fh = h.floorH(f);
      for (let i = 0; i < n; i++) {
        const x = i * w;
        if (h.up && h.mates.length) {
          const j = jointOf(h, fw.W, x, w);
          if (j) { if (j === 1) panel(fw, x, f ? y : -0.6, w, f ? fh : S.P + 0.6 + fh, 0, 4, null, h.tint, 0); continue; }
        }
        const key = fw.side * 100000 + f * 1000 + i;
        // ---------------- ends without windows (khrushchevka, 105): plain panels with seams
        if (!long && !endWindows) {
          panel(fw, x, y, w, fh, 0, h.kind === 'p105' ? 1 : 0, null, h.tint, 2);
          continue;
        }
        const wallKind = h.kind === 'khr' ? 0 : h.kind === 'p105' ? 1 : h.kind === 'stal' ? (f === 0 ? 3 : 2) : 4;
        const seams = (h.kind === 'khr' || h.kind === 'p105') ? 2 : 0;
        const sillF = h.kind === 'stal' ? 0 : 1;
        // ---------------- entrance column
        if (fw.side === 0 && stairs.has(i)) {
          if (f === 0) {
            const dw = h.kind === 'stal' ? 1.5 : 1.1, dh = h.kind === 'stal' ? 2.6 : 2.15, dy = h.kind === 'stal' ? S.P + 0.02 : 0.45;
            const ph = S.P + 0.6 + fh;
            panel(fw, x, -0.6, w, ph, 0.25, wallKind === 3 ? 3 : (h.kind === 'elit' ? 5 : wallKind),
              [w / 2 - dw / 2, dy + 0.6, w / 2 + dw / 2, dy + 0.6 + dh], h.kind === 'elit' ? lin([0.82, 0.82, 0.80]) : h.tint, seams);
            const dc = lin(h.kind === 'stal' ? pick(r, [[0.36, 0.22, 0.12], [0.30, 0.20, 0.14], [0.25, 0.28, 0.22]]) : pick(r, DOORS));
            quad(fw, x + w / 2 - dw / 2, dy, -0.23, dw, dh, h.kind === 'elit' ? 6 : 5, h.kind === 'elit' ? lin([0.7, 0.7, 0.7]) : dc, 2, 0, 0.7, 2.5, 0);
            // porch, steps, canopy
            const pw = dw + 1.2;
            box(fw, x + w / 2 - pw / 2, x + w / 2 + pw / 2, -0.3, dy, 0, 1.5, 7, lin([0.55, 0.54, 0.52]));
            for (let k = 1; dy - k * 0.15 > -0.05; k++) {
              box(fw, x + w / 2 - pw / 2 + 0.2, x + w / 2 + pw / 2 - 0.2, -0.3, dy - k * 0.15, 1.5 + (k - 1) * 0.3, 1.5 + k * 0.3, 7, lin([0.55, 0.54, 0.52]));
            }
            const cy = dy + dh + 0.25;
            if (h.kind === 'stal') box(fw, x + w / 2 - pw / 2, x + w / 2 + pw / 2, cy, cy + 0.06, 0, 1.3, 8, lin(pick(r, RAIL)), 0.7, 1);
            else box(fw, x + w / 2 - pw / 2 - 0.1, x + w / 2 + pw / 2 + 0.1, cy, cy + 0.19, 0, 1.55, h.kind === 'elit' ? 5 : 7, lin([0.58, 0.57, 0.54]), 0, 1);
            // lamp over the door: a bracket and a frosted shade, lit at night
            box(fw, x + w / 2 - 0.03, x + w / 2 + 0.03, cy - 0.12, cy - 0.06, 0, 0.22, 12, lin([0.25, 0.25, 0.25]), 0.6);
            box(fw, x + w / 2 - 0.1, x + w / 2 + 0.1, cy - 0.34, cy - 0.12, 0.12, 0.3, 17, lin([0.85, 0.85, 0.80]));
            if (h.kind !== 'elit') box(fw, x + w / 2 + dw / 2 + 0.15, x + w / 2 + dw / 2 + 0.45, dy + 1.3, dy + 1.55, 0, 0.03, 8, lin([0.20, 0.35, 0.60]), 0.1);   // house number plate
            continue;
          }
          if (h.kind === 'elit') {
            // stair/lift column: narrow window
            panel(fw, x, y, w, fh, S.rev, 4, [w / 2 - 0.5, 1.2, w / 2 + 0.5, 2.5], h.tint, 1);
            quad(fw, x + w / 2 - 0.5, y + 1.2, -S.rev + 0.02, 1.0, 1.3, 1, lin([0.9, 0.9, 0.88]), w, 0.95, 0.9, 2.5, 1.2);
            continue;
          }
          // landing window, set higher than the room windows
          const sw = h.kind === 'stal' ? 1.2 : 1.1, sh = h.kind === 'stal' ? 1.6 : 1.1, sy = h.kind === 'stal' ? 1.3 : 1.45;
          panel(fw, x, y, w, fh, S.rev, wallKind, [w / 2 - sw / 2, sy, w / 2 + sw / 2, sy + sh], h.tint, seams | 1);
          quad(fw, x + w / 2 - sw / 2, y + sy, -S.rev + 0.02, sw, sh, 4, lin(FRAME_WOOD[1]), w, 0.97, 0.95, 2.5, sy);
          ring(fw, x + w / 2 - sw / 2, y + sy, sw, sh, -S.rev, lin(FRAME_WOOD[1]));
          continue;
        }
        if (shopRow && f === 0) {
          // shop windows down to the pavement, stone-faced piers, signboards, a sheet canopy
          panel(fw, x, -0.6, w, S.P + 0.6 + fh, 0.25, 5, [0.25, 0.6 + 0.05, w - 0.25, 0.6 + 3.5], lin([0.30, 0.30, 0.31]), 0);
          quad(fw, x + 0.25, 0.05, -0.23, w - 0.5, 3.45, 6, lin([0.70, 0.71, 0.72]), w, hashN(h.id, key), 1.0, 5.0, 0.05);
          if (i % 2 === 0 && !branded(fw.W.elements, x + w, 2 * w)) {
            const sc = lin(pick(rngOf(h.id + i * 7), [[0.80, 0.12, 0.10], [0.10, 0.30, 0.65], [0.12, 0.50, 0.25], [0.92, 0.75, 0.10], [0.92, 0.92, 0.90], [0.15, 0.15, 0.16], [0.85, 0.40, 0.10]]));
            box(fw, x + 0.2, Math.min(fw.len, x + 2 * w) - 0.2, 3.62, 4.3, 0, 0.12, 15, sc, hashN(h.id, i, 15), 0);
          }
          continue;
        }
        // ---------------- elitka
        if (h.kind === 'elit') {
          if (f === 0) {
            panel(fw, x, y, w, fh, S.rev, 5, [w / 2 - 0.8, 1.2, w / 2 + 0.8, 3.2], lin([0.78, 0.78, 0.76]), 0);
            quad(fw, x + w / 2 - 0.8, y + 1.2, -S.rev + 0.02, 1.6, 2.0, 1, lin([0.9, 0.9, 0.88]), w, winCurtain(key), winLit(key), 3.5, 1.2);
            continue;
          }
          if (oriel.has(i)) {
            panel(fw, x, y, w, fh, 0, 4, null, h.tint, 0);
            if (oriel.has(i - 1)) continue;
            const ow = 2 * w - 0.4, od = 0.9, x0 = x + 0.2;
            if (f >= 1 && f < h.levels - 1) {
              quad(fw, x0, y + 0.15, od, ow, fh - 0.3, 7, lin([0.75, 0.76, 0.78]), ow, winCurtain(key), winLit(key), 3.5 + od, 0.9);
              quad(fw, x0, y + 0.15, 0, od, fh - 0.3, 7, lin([0.75, 0.76, 0.78]), od, 0.9, winLit(key), 2.0, 0.9, -1);
              quad(fw, x0 + ow, y + 0.15, od, od, fh - 0.3, 7, lin([0.75, 0.76, 0.78]), od, 0.9, winLit(key + 1), 2.0, 0.9, 1);
              box(fw, x0 - 0.05, x0 + ow + 0.05, y - 0.25, y + 0.15, 0, od + 0.05, 5, h.trim);
              if (f === h.levels - 2) box(fw, x0 - 0.05, x0 + ow + 0.05, y + fh - 0.15, y + fh + 0.15, 0, od + 0.05, 5, h.trim);
            }
            continue;
          }
          const glazed = elitPat[i % elitPat.length] === 1;
          if (glazed) {
            const hw = w - 0.3;
            panel(fw, x, y, w, fh, 0.9, 4, [0.15, 0.0, w - 0.15, fh - 0.3], h.tint, 1);
            // loggia back wall with a door-window, aluminium glazing flush with the facade
            quad(fw, x + 0.35, y + 0.05, -0.88, w - 0.7, 2.2, 3, lin([0.9, 0.9, 0.88]), w, winCurtain(key), winLit(key), 3.5, 0.0);
            quad(fw, x + 0.15, y, -0.08, hw, fh - 0.3, 7, lin(h.seed < 0.6 ? [0.78, 0.79, 0.80] : [0.30, 0.30, 0.32]), hw, 0.98, winLit(key), 0.85, 0.0);
          } else {
            const ww = S.win[0], wh = S.win[1];
            panel(fw, x, y, w, fh, S.rev, 4, [w / 2 - ww / 2, S.sill, w / 2 + ww / 2, S.sill + wh], h.tint, 1);
            quad(fw, x + w / 2 - ww / 2, y + S.sill, -S.rev + 0.02, ww, wh, 1, lin([0.9, 0.9, 0.88]), w, winCurtain(key), winLit(key), 3.8, S.sill);
            if (hashN(h.id, key, 2) < 0.3) box(fw, x + w / 2 + ww / 2 + 0.15, x + w / 2 + ww / 2 + 0.95, y + 1.7, y + 2.25, 0, 0.26, 11, lin([0.86, 0.86, 0.84]));
          }
          continue;
        }
        // ---------------- loggias (105 series)
        const aptKey = fw.side * 100000 + f * 1000 + Math.floor((i + 1) / 2);
        const fr = frameFor(aptKey);
        // owners who insulated their flat from outside: smooth plaster over the panel, no joints, nearly the paint of the house
        let wTint = h.tint, wKind = wallKind, wSeams = seams;
        if ((h.kind === 'khr' || h.kind === 'p105') && f > 0 && hashN(h.id, aptKey, 21) < 0.09) {
          const v = 0.90 + hashN(h.id, aptKey, 22) * 0.14; wTint = h.tint.map((t) => t * v);
          wKind = 2; wSeams = 0;
        }
        const ww = S.win[0], wh = S.win[1];
        const sill = h.kind === 'stal' && f === 0 ? 1.0 : S.sill;
        const hx0 = w / 2 - ww / 2;             // every window of a column sits at the same x: one module, one grid
        // ---------------- 105 series: bands of loggias on the yard side, 2 of 3 cells, each flat glazed its own way
        if (h.kind === 'p105' && f > 0 && long && fw.side === 1 && (i + (h.seed < 0.5 ? 0 : 1)) % 3 !== 2) {
          const lw = w - 0.3, ld = 1.2;
          panel(fw, x, y, w, fh, ld, 1, [0.15, 0.0, w - 0.15, fh - 0.25], h.tint, seams);
          const dB = Math.min(0.74, hx0 - 0.1);
          quad(fw, x + hx0 - dB, y + 0.1, -ld + 0.02, ww + dB, 2.15, 3, fr.col, w, winCurtain(aptKey), winLit(aptKey), 3.5, dB);
          // ribbed concrete rail panel flush with the facade, its top edge reads as a band along the house
          box(fw, x + 0.15, x + w - 0.15, y, y + 1.05, -0.12, -0.02, 7, lin([0.72, 0.72, 0.70]), 0, 2);
          const gq = hashN(h.id, key, 4);
          const gh = fh - 0.25 - 1.05;
          if (gq < 0.38) quad(fw, x + 0.15, y + 1.05, -0.1, lw, gh, 8, lin(pick(r, FRAME_WOOD.concat([[0.9, 0.9, 0.88]]))), lw, 0.9, winLit(key), 1.2, 1.05);
          else if (gq < 0.62) quad(fw, x + 0.15, y + 1.05, -0.1, lw, gh, 7, lin(gq < 0.55 ? [0.92, 0.92, 0.90] : [0.75, 0.76, 0.78]), lw, 0.9, winLit(key), 1.2, 1.05);
          else if (gq < 0.72) {
            // open loggia with a little washing on a line, set back in the shade
            for (let k = 0; k < 3; k++) {
              if (r() < 0.35) continue;
              const lx = x + 0.5 + k * (w - 1.0) / 3 + r() * 0.15, lwid = 0.15 + r() * 0.15;
              box(fw, lx, lx + lwid, y + 2.05 - 0.3 - r() * 0.25, y + 2.05, -0.65, -0.64, 8, lin(pick(r, [[0.88, 0.88, 0.85], [0.80, 0.78, 0.72], [0.62, 0.68, 0.76], [0.78, 0.66, 0.62], [0.70, 0.72, 0.64]])), 0, 0);
            }
            box(fw, x + 0.15, x + w - 0.15, y + 2.06, y + 2.07, -0.65, -0.64, 12, lin([0.4, 0.4, 0.4]));
          }
          if (hashN(h.id, key, 41) < 0.12) dish(fw, x + w - 0.5, y + 1.25, -0.02, 0.9);
          continue;
        }
        // ---------------- balconies (khrushchevka; 105 street side): slab with its edge, steel railing or cladding
        const balSide = h.kind === 'khr'
          ? (fw.side === 1 || (h.bothBalc && fw.side === 0 && !stairs.has(i - 1) && !stairs.has(i + 1)))
          : (fw.side === 0 && !stairs.has(i - 1) && !stairs.has(i + 1) && i % 3 === 1);
        if ((h.kind === 'khr' || h.kind === 'p105') && f > 0 && long && balSide && (h.kind === 'p105' || (i + (h.seed < 0.5 ? 0 : 1)) % 2 === 0)) {
          const dB = Math.min(0.74, hx0 - 0.1), hb0 = hx0 - dB;   // door to the left; the window part keeps the column's x
          panel(fw, x, y, w, fh, S.rev, wKind, [hb0, 0.1, hx0 + ww, sill + wh], wTint, wSeams);
          quad(fw, x + hb0, y + 0.1, -S.rev + 0.02, ww + dB, sill + wh - 0.1, 3, fr.col, w, winCurtain(aptKey), winLit(aptKey), 3.6, dB);
          ring(fw, x + hb0, y + 0.1, ww + dB, sill + wh - 0.1, -S.rev, fr.col);
          const bw = w - 0.35, bd = 0.95, bx0 = x + 0.175, bx1 = x + w - 0.175;
          box(fw, bx0, bx1, y - 0.18, y, 0, bd, 7, lin([0.58, 0.57, 0.54]), 0.2, 3);
          const glazedB = hashN(h.id, key, 6) < 0.8;
          const rc = hashN(h.id, key, 46) < 0.5 ? h.tint : lin(pick(r, RAIL)), rust = r() * r() * (glazedB ? 0.6 : 1.0);
          const pat = Math.floor(r() * 4);
          const steel = lin(pick(r, [[0.22, 0.22, 0.22], [0.30, 0.38, 0.32], [0.78, 0.78, 0.74], [0.35, 0.25, 0.20]]));
          // corner posts and the top rail, always steel
          for (const px of [bx0, bx1 - 0.04]) for (const pz of [0.0, bd - 0.04]) if (pz > 0) box(fw, px, px + 0.04, y, y + 1.02, pz, pz + 0.04, 8, steel, 0.5);
          box(fw, bx0, bx1, y + 0.98, y + 1.03, bd - 0.05, bd, 8, steel, 0.5);
          box(fw, bx0, bx0 + 0.04, y + 0.98, y + 1.03, 0, bd - 0.05, 8, steel, 0.5);
          box(fw, bx1 - 0.04, bx1, y + 0.98, y + 1.03, 0, bd - 0.05, 8, steel, 0.5);
          const bars = !glazedB && hashN(h.id, key, 61) < 0.55;
          if (bars) {
            box(fw, bx0, bx1, y + 0.08, y + 0.11, bd - 0.04, bd - 0.01, 8, steel, 0.5);
            const nb = Math.round(bw / 0.13);
            for (let k = 1; k < nb; k++) { const bx = bx0 + (k * bw) / nb; box(fw, bx - 0.008, bx + 0.008, y + 0.11, y + 0.98, bd - 0.035, bd - 0.02, 8, steel, 0.5); }
            for (const sx of [bx0, bx1 - 0.02]) for (let k = 1; k < 7; k++) { const bz = (k * bd) / 7; box(fw, sx, sx + 0.016, y + 0.11, y + 0.98, bz - 0.008, bz + 0.008, 8, steel, 0.5); }
            // open balcony: washing, a box or two
            const wash = hashN(h.id, key, 62) < 0.25;
            if (wash) box(fw, bx0 + 0.05, bx1 - 0.05, y + 1.85, y + 1.86, bd * 0.5, bd * 0.5 + 0.008, 12, lin([0.4, 0.4, 0.4]));
            if (wash) for (let k = 0; k < 3; k++) {
              if (r() < 0.35) continue;
              const lx = bx0 + 0.3 + k * 0.75 + r() * 0.15;
              box(fw, lx, lx + 0.15 + r() * 0.15, y + 1.85 - 0.3 - r() * 0.25, y + 1.85, bd * 0.5, bd * 0.5 + 0.01, 8, lin(pick(r, [[0.88, 0.88, 0.85], [0.80, 0.78, 0.72], [0.62, 0.68, 0.76], [0.78, 0.66, 0.62], [0.70, 0.72, 0.64]])), 0, 0);
            }
          } else {
            box(fw, bx0 + 0.04, bx1 - 0.04, y, y + 0.98, bd - 0.035, bd - 0.005, 8, rc, rust, pat);
            box(fw, bx0 + 0.005, bx0 + 0.035, y, y + 0.98, 0, bd - 0.04, 8, rc, rust, pat);
            box(fw, bx1 - 0.035, bx1 - 0.005, y, y + 0.98, 0, bd - 0.04, 8, rc, rust, pat);
          }
          if (glazedB) {
            const gc = lin(pick(r, FRAME_WOOD.concat([[0.92, 0.92, 0.90], [0.92, 0.92, 0.90]])));
            const gh = fh - 0.18 - 1.03 - 0.02;
            quad(fw, bx0, y + 1.03, bd, bw, gh, 8, gc, bw, hashN(h.id, key, 7), winLit(key), bd, 1.0);
            quad(fw, bx0, y + 1.03, 0, bd, gh, 8, gc, bd, 0.9, winLit(key), 0.6, 1.0, -1);
            quad(fw, bx1, y + 1.03, bd, bd, gh, 8, gc, bd, 0.9, winLit(key), 0.6, 1.0, 1);
            if (f === h.levels - 1) box(fw, bx0 - 0.05, bx1 + 0.05, y + fh - 0.18, y + fh - 0.12, -0.02, bd + 0.1, 12, lin([0.45, 0.30, 0.22]), 0.8);
          } else if (f === h.levels - 1 && r() < 0.5) {
            box(fw, bx0 - 0.05, bx1 + 0.05, y + fh - 0.3, y + fh - 0.25, -0.02, bd + 0.1, 8, rc, 0.7, 1);   // home-made roof
          }
          if (hashN(h.id, key, 42) < 0.1) dish(fw, bx1 - 0.35, y + 1.05, bd - 0.1, 0.85);
          if (hashN(h.id, key, 44) < 0.3) box(fw, bx1 - 0.95, bx1 - 0.15, y + 0.2, y + 0.75, bd + 0.03, bd + 0.3, 11, lin([0.86, 0.86, 0.84]), 0.15);
          continue;
        }
        // ---------------- regular window cell
        panel(fw, x, y, w, fh, S.rev, wKind, [hx0, sill, hx0 + ww, sill + wh], wTint, wSeams | sillF);
        const style = h.kind === 'stal' ? 9 : fr.style;
        const fcol = h.kind === 'stal' ? lin(FRAME_WOOD[hashN(aptKey, 1) < 0.6 ? 0 : 2]) : fr.col;
        quad(fw, x + hx0, y + sill, -S.rev + 0.02, ww, wh, style, fcol, w, winCurtain(aptKey * 3 + i), winLit(aptKey), 3.8, sill);
        ring(fw, x + hx0, y + sill, ww, wh, -S.rev, fcol);
        if (h.kind !== 'stal' && f > 0 && hashN(h.id, key, 43) < 0.05) dish(fw, x + hx0 + ww + 0.45, y + sill + 0.3, 0.0, 0.8);
        if (h.kind === 'stal') {
          // window surround, and a sandrik over the first upper floor
          const tw = 0.13;
          box(fw, x + hx0 - tw, x + hx0, y + sill - 0.06, y + sill + wh + tw, 0, 0.05, 2, h.trim, 0, 1);
          box(fw, x + hx0 + ww, x + hx0 + ww + tw, y + sill - 0.06, y + sill + wh + tw, 0, 0.05, 2, h.trim, 0, 1);
          box(fw, x + hx0, x + hx0 + ww, y + sill + wh, y + sill + wh + tw, 0, 0.05, 2, h.trim, 0, 1);
          box(fw, x + hx0 - tw - 0.05, x + hx0 + ww + tw + 0.05, y + sill - 0.12, y + sill - 0.02, 0, 0.09, 2, h.trim, 0, 1);
          if (f === 1) box(fw, x + hx0 - tw - 0.08, x + hx0 + ww + tw + 0.08, y + sill + wh + tw, y + sill + wh + tw + 0.14, 0, 0.14, 2, h.trim, 0, 1);
          // basement pit under the ground-floor window with a sloped iron cover
          if (f === 0 && long) {
            box(fw, x + hx0 - 0.1, x + hx0 + ww + 0.1, -0.3, 0.32, 0.0, 0.85, 13, lin([0.46, 0.30, 0.28]), 0, 0);
            tbox(fw, x + hx0 + ww / 2, 0.62, 0.5, ww + 0.35, 0.025, 1.05, 0.42, 8, lin([0.24, 0.12, 0.09]), 0.2, 1);
          }
        }
        if (f === 0 && hashN(h.id, aptKey, 31) < (h.kind === 'stal' ? 1.01 : 0.5)) {
          // ground-floor window bars, painted over and rusting
          const bc = lin(hashN(aptKey, 32) < 0.6 ? [0.20, 0.20, 0.20] : [0.80, 0.80, 0.76]);
          const bx0 = x + hx0 - 0.06, bx1 = x + hx0 + ww + 0.06, by0 = y + sill - 0.06, by1 = y + sill + wh + 0.06;
          const zb = h.kind === 'stal' ? 0.07 : 0;
          const nb = Math.round((bx1 - bx0) / 0.16);
          for (let k = 1; k < nb; k++) { const bx = bx0 + (k * (bx1 - bx0)) / nb; box(fw, bx - 0.008, bx + 0.008, by0, by1, 0.03 + zb, 0.046 + zb, 8, bc, 0.4); }
          for (const by of [by0, (by0 + by1) / 2, by1]) box(fw, bx0, bx1, by - 0.012, by + 0.012, 0.025 + zb, 0.05 + zb, 8, bc, 0.4);
          box(fw, bx0 - 0.012, bx0 + 0.012, by0, by1, 0.025 + zb, 0.05 + zb, 8, bc, 0.4);
          box(fw, bx1 - 0.012, bx1 + 0.012, by0, by1, 0.025 + zb, 0.05 + zb, 8, bc, 0.4);
        }
        if (h.kind !== 'stal' && hashN(h.id, key, 2) < (h.kind === 'p105' ? 0.3 : 0.22)) {
          // AC unit next to the window, with a dark drip stain under it drawn by the wall shader
          const side = hashN(key, 8) < 0.5 ? -1 : 1;
          const ax = side > 0 ? x + hx0 + ww + 0.12 : x + hx0 - 0.92;
          if (ax > x + 0.05 && ax + 0.8 < x + w - 0.05) box(fw, ax, ax + 0.8, y + sill + 0.7, y + sill + 1.25, 0, 0.27, 11, lin([0.86, 0.86, 0.84]), r() * 0.3);
        }
      }
    }
  }

  // ---------------- yellow gas pipe along the yard facade, looping over the entrances, risers to the kitchens
  if (h.kind === 'khr' || h.kind === 'p105') {
    const fw = fac[0], gc = lin([0.86, 0.68, 0.14]);
    const py = h.floorY(1) - 0.3, z0 = 0.12, z1 = 0.19;
    box(fw, 0.3, fw.len - 0.3, py, py + 0.07, z0, z1, 8, gc, 0.25);
    for (let x = 0.6; x < fw.len - 0.3; x += 3.0) box(fw, x - 0.02, x + 0.02, py - 0.03, py + 0.03, 0, z0, 12, lin([0.3, 0.3, 0.3]), 0.7);
    for (const c of ent) {
      const rx = (c + 1) * fw.w + 0.25;
      if (rx > fw.len - 0.5) continue;
      box(fw, rx, rx + 0.05, py, h.floorY(h.levels - 1) + 1.2, z0 + 0.01, z1 - 0.01, 8, gc, 0.25);
    }
  }

  // ---------------- tops
  const wt = h.wallTop;
  if (h.kind === 'stal') {
    // belt course over the rusticated floor, pilasters, quoins, cornice; the hipped roof is a merged mesh
    band(h.floorY(1) - 0.22, h.floorY(1), 0.1, 0.3, 2, h.trim, 0, 1);
    band(-0.6, S.P, 0.05, 0.3, 13, lin([0.46, 0.30, 0.28]));
    for (const fw of fac) {
      if (fw.n < 3) continue;
      // giant-order pilasters between all windows of the long sides, every other on the ends
      const step = fw.side < 2 ? 1 : 2;
      for (let i = step; i < fw.n; i += step) {
        const px = i * fw.w;
        const pb = S.P;                    // from the top of the granite plinth, full height
        box(fw, px - 0.3, px + 0.3, pb, wt - 0.95, 0, 0.3, 2, h.trim, 0, 1);
        box(fw, px - 0.38, px + 0.38, pb, pb + 0.55, 0, 0.38, 2, h.trim, 0, 1);       // base
        box(fw, px - 0.36, px + 0.36, pb + 0.55, pb + 0.65, 0, 0.34, 2, h.trim, 0, 1);
        box(fw, px - 0.4, px + 0.4, wt - 0.95, wt - 0.75, 0, 0.4, 2, h.trim, 0, 1);                     // capital
        box(fw, px - 0.34, px + 0.34, wt - 1.1, wt - 0.95, 0, 0.34, 2, h.trim, 0, 1);
      }
      // rusticated quoins: blocks alternating long / short, wrapping each corner
      let k = 0;
      for (let y = S.P; y < wt - 1.0; y += 0.56, k++) {
        const qa = k % 2 ? 0.38 : 0.6, qb = k % 2 ? 0.6 : 0.38;
        const q = fw.side < 2 ? qa : qb;
        if (fw.side < 2) {
          box(fw, -0.16, q, y, y + 0.5, 0, 0.16, 2, h.trim, 0, 1);
          box(fw, fw.len - q, fw.len + 0.16, y, y + 0.5, 0, 0.16, 2, h.trim, 0, 1);
        } else {
          box(fw, 0, q, y, y + 0.5, 0, 0.16, 2, h.trim, 0, 1);
          box(fw, fw.len - q, fw.len, y, y + 0.5, 0, 0.16, 2, h.trim, 0, 1);
        }
      }
      // dentils under the cornice
      const x0 = fw.side < 2 ? 0.2 : 0.4, x1 = fw.len - x0;
      for (let x = x0; x < x1 - 0.1; x += 0.3) box(fw, x, x + 0.12, wt - 0.57, wt - 0.45, 0, 0.27, 2, h.trim, 0, 1);
    }
    // drainpipes: galvanized, from the eave to a splash elbow
    for (const fw of fac) {
      if (fw.side >= 2) continue;
      const xs = [0.3, fw.len - 0.3];
      for (let i = 4; i < fw.n - 2; i += 4) xs.push(i * fw.w + 0.62);
      for (const px of xs) {
        box(fw, px - 0.055, px + 0.055, 0.35, wt - 0.2, 0.19, 0.3, 10, lin([0.52, 0.53, 0.53]), 0.35);
        box(fw, px - 0.055, px + 0.055, 0.12, 0.35, 0.19, 0.55, 10, lin([0.52, 0.53, 0.53]), 0.5);
        for (let y = 1.5; y < wt - 0.5; y += 2.2) box(fw, px - 0.01, px + 0.01, y, y + 0.04, 0.0, 0.2, 12, lin([0.3, 0.3, 0.3]), 0.6);
      }
    }
    band(wt - 0.75, wt - 0.45, 0.16, 0.3, 2, h.trim, 0, 1);
    band(wt - 0.45, wt - 0.2, 0.32, 0.3, 2, h.trim, 0, 1);
    band(wt - 0.2, wt, 0.55, 0.3, 2, h.trim, 0, 1);
    // chimneys
    const nc = Math.max(2, Math.round(h.L / 12));
    for (let k = 0; k < nc; k++) {
      const x = -h.L / 2 + (k + 0.5) * h.L / nc;
      const zz = (k % 2 ? 1 : -1) * h.D * 0.12;
      hbox(x - 0.35, x + 0.35, wt + 1.0, wt + Math.min(4.5, h.D * 0.32) + 0.9, zz - 0.3, zz + 0.3, 2, h.tint);
      hbox(x - 0.42, x + 0.42, wt + Math.min(4.5, h.D * 0.32) + 0.9, wt + Math.min(4.5, h.D * 0.32) + 1.0, zz - 0.37, zz + 0.37, 10, lin([0.5, 0.5, 0.5]), 0.5);
    }
  } else {
    const ph = S.parapet;
    const pk = h.kind === 'elit' ? 5 : (h.kind === 'khr' ? 0 : 1);
    band(wt, wt + ph, 0, 0.22, pk, h.kind === 'elit' ? h.trim : h.tint, 0, 0);
    band(wt + ph, wt + ph + 0.05, 0.05, 0.27, 10, lin([0.55, 0.55, 0.54]), 0.5);
    if (h.kind === 'elit') {
      band(wt - 0.3, wt, 0.3, 0.25, 5, h.trim);     // crown cornice
      for (let f = 1; f < h.levels; f++) band(h.floorY(f) - 0.11, h.floorY(f) + 0.11, 0.03, 0.2, 5, h.brick2);
    }
    // roof deck
    hbox(-h.L / 2 + 0.21, h.L / 2 - 0.21, wt - 0.2, wt + 0.12, -h.D / 2 + 0.21, h.D / 2 - 0.21, 9, lin([0.22, 0.21, 0.20]));
    // roof exits / lift rooms over the stairs, vents, antennas
    for (const c of ent) {
      const x = -h.L / 2 + (c + 0.5) * fac[0].w;
      const z1 = h.D / 2 - 1.2, z0 = z1 - 2.6;
      const tall = h.kind === 'khr' ? 1.9 : 3.0;
      const rk = h.kind === 'elit' ? 5 : (h.kind === 'khr' ? 0 : 1);
      hbox(x - 1.4, x + 1.4, wt, wt + tall, z0, z1, rk, h.kind === 'elit' ? h.trim : h.tint);
      hbox(x - 1.5, x + 1.5, wt + tall, wt + tall + 0.08, z0 - 0.1, z1 + 0.1, 10, lin([0.5, 0.5, 0.5]), 0.6);
      _m.multiplyMatrices(h.H, _t.makeTranslation(x - 0.45, wt + 0.12, z1 + 0.005));
      _m.multiply(_s.makeScale(0.9, 1.75, 1));
      glass.push(_m, [0.9, 1.75, 10, r()], [0.42, 0.42, 0.42, 1], [0, 0, 1, 0]);
      // antennas
      const na = h.kind === 'elit' ? 0 : 1 + Math.floor(r() * 3);
      for (let a = 0; a < na; a++) {
        const ax = x + (r() - 0.5) * 6, az = (r() - 0.5) * (h.D - 3), hh = 2 + r() * 2.5;
        hbox(ax - 0.025, ax + 0.025, wt + 0.12, wt + hh, az - 0.025, az + 0.025, 12, lin([0.35, 0.30, 0.26]), 0.8);
        for (let k = 0; k < 3; k++) {
          const yy = wt + hh - 0.25 - k * 0.32, l = 0.9 - k * 0.2;
          hbox(ax - l / 2, ax + l / 2, yy, yy + 0.02, az - 0.012, az + 0.012, 12, lin([0.40, 0.38, 0.36]), 0.6);
        }
      }
      // vent stacks
      for (let k = 0; k < 2; k++) {
        const vx = x + (k ? 3.2 : -3.2), vz = -h.D / 4;
        hbox(vx - 0.3, vx + 0.3, wt, wt + 0.9, vz - 0.4, vz + 0.4, h.kind === 'khr' ? 0 : 7, h.tint);
        hbox(vx - 0.36, vx + 0.36, wt + 0.9, wt + 0.96, vz - 0.46, vz + 0.46, 10, lin([0.5, 0.5, 0.5]), 0.6);
      }
    }
    if (h.kind === 'elit') {
      // corner towers over the street side, with a glazed top floor
      const fw = fac[1];
      for (const end of [0, 1]) {
        const x0 = end ? fw.len - fw.w * 1.2 : 0, x1 = end ? fw.len : fw.w * 1.2;
        const th = 3.4;
        box(fw, x0, x1, wt + ph, wt + ph + th, -4.5, 0, 4, h.tint);
        box(fw, x0 - 0.15, x1 + 0.15, wt + ph + th, wt + ph + th + 0.35, -4.65, 0.15, 5, h.trim);
        quad(fw, x0 + 0.3, wt + ph + 0.4, 0.005, x1 - x0 - 0.6, th - 0.8, 7, lin([0.75, 0.76, 0.78]), x1 - x0, 0.9, 0.8, 3.0, 0.4);
      }
      // yard barrier at the entrance-side end
      const e = fac[3];
      const bz = 4.0;
      box(e, e.len - 0.3, e.len + 0.0, 0, 1.0, bz - 0.15, bz + 0.15, 12, lin([0.25, 0.25, 0.26]), 0.2);
      box(e, e.len - 0.6, e.len + 0.3, 0, 0.9, bz - 0.25, bz + 0.25, 8, lin([0.75, 0.75, 0.72]), 0.1);
      box(e, e.len - 4.6, e.len - 0.3, 0.86, 0.94, bz - 0.04, bz + 0.04, 14, lin([0.85, 0.85, 0.85]));
    }
  }
  return k.pack();
}

// ---------------------------------------------------------------- far facade quads (one per facade + roof)

function genFar(h, out) {
  if (h.tw) return;                    // towers.js draws it, near and far
  const S = h.S;
  const fac = facades(h);
  const T = h.look ? 8 + h.look : { khr: 0, p105: 1, stal: 2, elit: 3 }[h.kind];
  const q5 = (v) => Math.round(Math.min(1, v) * 31), acc = h.look ? q5(h.tint2[0]) * 1024 + q5(h.tint2[1]) * 32 + q5(h.tint2[2]) : h.wallTop + 0.6;
  const topY = h.kind === 'stal' ? h.wallTop : h.wallTop + S.parapet + 0.05;
  for (const fw of fac) {
    const n = Math.max(1, Math.round(fw.len / S.cell));
    const w = fw.len / n;
    const blank = fw.side >= 2 && (h.kind === 'khr' || h.kind === 'p105');
    const flags = (fw.side === 0 ? 1 : 0) + (fw.side === 1 || (fw.side === 0 && h.bothBalc && !h.look) ? 2 : 0) + (blank ? 4 : 0);
    _m.multiplyMatrices(fw.W, _t.makeTranslation(0, -0.6, 0)).multiply(_s.makeScale(fw.len, topY + 0.6, 1));
    const hx0 = w / 2 - S.win[0] / 2;
    out.push(_m, [w, S.fh, S.P + 0.6, h.levels + (h.look ? 32 * n : 0)], [hx0, S.sill, hx0 + S.win[0], S.sill + S.win[1]], [T, h.seed, flags, S.fh0],
      [h.tint[0], h.tint[1], h.tint[2], acc]);
  }
  if (h.kind !== 'stal' && h.look !== 1) {
    _m.multiplyMatrices(h.H, _t.makeTranslation(-h.L / 2, h.wallTop + 0.12, h.D / 2));
    _m.multiply(_r.makeRotationX(-Math.PI / 2)).multiply(_s.makeScale(h.L, h.D, 1));
    out.push(_m, [h.L, h.D, 0, 0], [0, 0, 0, 0], [h.look ? 4 : T, h.seed, 8, 0], [0.05, 0.05, 0.05, 0]);
  }
}

// hipped tin roof (stalinka), merged for all houses
function hipRoof(h, pos, nor, uv) {
  const ov = 0.6;
  const a = h.L / 2 + ov, b = h.D / 2 + ov, y0 = h.wallTop, rh = h.slate ? 2.6 : Math.min(4.5, h.D * 0.32);
  const ridge = Math.max(0, a - b);
  const P = (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(h.H);
  const c = [P(-a, y0, b), P(a, y0, b), P(a, y0, -b), P(-a, y0, -b)];
  const r0 = P(-ridge, y0 + rh, 0), r1 = P(ridge, y0 + rh, 0);
  const tri = (p, q, s) => {
    const n = new THREE.Vector3().subVectors(q, p).cross(new THREE.Vector3().subVectors(s, p)).normalize();
    for (const v of [p, q, s]) {
      pos.push(v.x, v.y, v.z); nor.push(n.x, n.y, n.z);
      // uv: along the eave and up the slope, metres
      const hl = Math.hypot(n.x, n.z) || 1;
      uv.push((v.x * -n.z + v.z * n.x) / hl, v.y);
    }
  };
  if (h.look === 1) { mansard(h, (p, q, t) => tri(P(...p), P(...q), P(...t))); return; }
  tri(c[0], c[1], r1); tri(c[0], r1, r0);          // front
  tri(c[2], c[3], r0); tri(c[2], r0, r1);          // back
  tri(c[1], c[2], r1);                             // right
  tri(c[3], c[0], r0);                             // left
  // eave soffit (underside), so the roof is closed from below
  for (const [p, q, s] of [[c[0], c[2], c[1]], [c[0], c[3], c[2]]]) tri(p, q, s);
}

// ================================================================ the upper city (records with `up`)
//
// Same modules and shaders, its own generator: series by quarter (1-464, brick 1-447 with a slate roof, 104, 105, 106),
// L / U / bent footprints cut into rectangular wings, shops and home-made extensions on the ground floor, painted ends.
// Two near tiers: < 48 m everything, up to 150 m panels without sills and frame profiles, no shadow detail.

const UP_T0 = 48, UP_T0_OUT = 55;
const UP_FAR = { p464: 4, brick: 5, s104: 6, s105: 7, s106: 8 };
// quarter name -> [style, painted label]; the rest take a style by the hash of their name
const Q_STYLE = { '3': 0, '4': 1, '5': 2, '6': 4, '7': 3, '8': 4, '9': 1, '10': 0, '11': 2, '12': 5, 'Асанбай': 6, 'Восток-5': 3, 'Кок-Жар': 1 };

// one look per quarter: wall colours, accent (canopies, stair strips, screens), what was built there, how much was redone since
const QUARTERS = [
  { walls: [[0.72, 0.69, 0.62], [0.66, 0.65, 0.62], [0.74, 0.70, 0.60]], accent: [[0.20, 0.42, 0.60], [0.24, 0.46, 0.40]], brick: 0.30, imp: 0.35, s106: 0.25, scheme: [0, 1, 0, 3], art: 0 },
  { walls: [[0.76, 0.72, 0.64], [0.72, 0.64, 0.56], [0.70, 0.69, 0.66]], accent: [[0.62, 0.30, 0.20], [0.70, 0.46, 0.20]], brick: 0.45, imp: 0.25, s106: 0.2, scheme: [0, 0, 2, 1], art: 2 },
  { walls: [[0.78, 0.78, 0.75], [0.70, 0.72, 0.73], [0.76, 0.73, 0.66]], accent: [[0.24, 0.50, 0.36], [0.72, 0.60, 0.24]], brick: 0.15, imp: 0.55, s106: 0.5, scheme: [2, 0, 1, 0], art: 4 },
  { walls: [[0.80, 0.74, 0.60], [0.76, 0.66, 0.58], [0.74, 0.72, 0.68]], accent: [[0.66, 0.24, 0.20], [0.26, 0.40, 0.58]], brick: 0.35, imp: 0.4, s106: 0.35, scheme: [0, 3, 0, 2], art: 6 },
  { walls: [[0.68, 0.70, 0.70], [0.76, 0.75, 0.71], [0.70, 0.66, 0.60]], accent: [[0.78, 0.52, 0.18], [0.30, 0.50, 0.62]], brick: 0.2, imp: 0.6, s106: 0.6, scheme: [1, 0, 2, 0], art: 1 },
  // 12: the last big panel quarter of the eighties, pale blocks of the 105 and 106 series with painted stairs, attics and ends
  { walls: [[0.80, 0.80, 0.77], [0.74, 0.76, 0.77], [0.80, 0.75, 0.66], [0.72, 0.70, 0.66]], accent: [[0.20, 0.46, 0.56], [0.74, 0.46, 0.22], [0.30, 0.50, 0.34], [0.62, 0.28, 0.24]], brick: 0.2, imp: 0.6, s106: 0.5, scheme: [1, 2, 3, 0], art: 1, ends: 0.8 },
  { walls: [[0.80, 0.77, 0.70], [0.70, 0.71, 0.70], [0.78, 0.70, 0.60]], accent: [[0.58, 0.26, 0.30], [0.26, 0.44, 0.62], [0.72, 0.56, 0.22]], brick: 0.25, imp: 0.5, s106: 0.65, scheme: [2, 1, 0, 3], art: 3, ends: 0.6 },
];
const BRICKS = [[0.70, 0.67, 0.60], [0.55, 0.385, 0.32], [0.74, 0.71, 0.65], [0.62, 0.47, 0.385]];
const INSUL = [[0.86, 0.76, 0.60], [0.84, 0.70, 0.62], [0.82, 0.81, 0.76], [0.74, 0.79, 0.71], [0.70, 0.76, 0.82], [0.88, 0.82, 0.66]];
const RES_UP = /^\s*\d|микрорайон|мкр|общежит|жил|\bЖК\b|\bЖД\b|ТЖК|дом\b|резид|resid/i;

// khrushchevkas of the old centre: panel and brick, the colours of describe()
const CENTRE = { walls: PAL.khr, accent: [[0.20, 0.42, 0.60], [0.62, 0.30, 0.20], [0.24, 0.46, 0.40]], brick: 0.5, imp: 0, s106: 0, art: 0, label: null };

function quarterOf(quarters, x, z) {
  const q = quarters.find((a) => pointIn(a.ring, x, z));
  if (!q) return { ...QUARTERS[Math.floor(hashN(Math.floor(x / 420), Math.floor(z / 420), 5) * 5)], label: null };
  const key = /^\d+/.exec(q.name)?.[0] ?? q.name.replace(/\s*микрорайон\s*/i, '').trim();
  const st = Q_STYLE[key] ?? Math.floor(hashN(...[...key].map((c) => c.charCodeAt(0))) * 5);
  return { ...QUARTERS[st], label: key in Q_STYLE ? key : null };
}

function pointIn(r, x, z) {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[i], b = r[j];
    if ((a[1] > z) !== (b[1] > z) && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}

// cut a footprint into near-rectangles: from every inner corner along its edges or to another vertex, best total fill wins
function splitRects(ring) {
  const out = [];
  const clean = (r) => {
    const p = r.filter((a, i) => { const b = r[(i + 1) % r.length]; return Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.25; });
    return p.filter((b, i) => {
      const a = p[(i + p.length - 1) % p.length], c = p[(i + 1) % p.length];
      return Math.abs((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) > 0.02 * Math.hypot(b[0] - a[0], b[1] - a[1]) * Math.hypot(c[0] - b[0], c[1] - b[1]);
    });
  };
  const sgn = (r) => { let a = 0; for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; a += p[0] * q[1] - q[0] * p[1]; } return a; };
  const rec = (r0, depth) => {
    const r = clean(r0), n = r.length;
    if (n < 3) return;
    const A = ringArea(r);
    if (A < 14) return;
    const o = footprintObb(r), fill = A / o.area;
    if (fill > 0.9 || depth > 5 || n < 5) { out.push({ o, A, fill }); return; }
    const s = Math.sign(sgn(r));
    let best = null;
    const tryCut = (i, k, p) => {      // vertex i -> point p on edge k (or vertex k when p is null)
      const a = [], b = [];
      for (let q = i; ; q = (q + 1) % n) { a.push(r[q]); if (q === k) break; }
      if (p) a.push(p); else p = r[k];
      b.push(p);
      for (let q = (k + 1) % n; ; q = (q + 1) % n) { b.push(r[q]); if (q === i) break; }
      const A1 = ringArea(a), A2 = ringArea(b);
      if (A1 < 6 || A2 < 6 || Math.abs(A1 + A2 - A) > A * 0.01) return;
      const f1 = A1 / footprintObb(a).area, f2 = A2 / footprintObb(b).area;
      const cut = Math.hypot(p[0] - r[i][0], p[1] - r[i][1]);
      const score = (A1 * f1 + A2 * f2) / A - cut * 0.002 - (Math.min(A1, A2) < 40 ? 0.03 : 0);
      if (!best || score > best.score) best = { score, a, b };
    };
    for (let i = 0; i < n; i++) {
      const p = r[(i + n - 1) % n], c = r[i], q = r[(i + 1) % n];
      if (((c[0] - p[0]) * (q[1] - c[1]) - (c[1] - p[1]) * (q[0] - c[0])) * s >= 0) continue;     // not an inner corner
      for (const [dx, dz] of [[c[0] - p[0], c[1] - p[1]], [c[0] - q[0], c[1] - q[1]]]) {
        let bt = Infinity, bk = -1;
        for (let k = 0; k < n; k++) {
          if (k === i || (k + 1) % n === i) continue;
          const a = r[k], b = r[(k + 1) % n], ex = b[0] - a[0], ez = b[1] - a[1], den = dx * ez - dz * ex;
          if (Math.abs(den) < 1e-6) continue;
          const t = ((a[0] - c[0]) * ez - (a[1] - c[1]) * ex) / den, u = ((a[0] - c[0]) * dz - (a[1] - c[1]) * dx) / den;
          if (t > 1e-4 && u >= 0 && u <= 1 && t < bt) { bt = t; bk = k; }
        }
        if (bk >= 0) tryCut(i, bk, [c[0] + dx * bt, c[1] + dz * bt]);
      }
      for (let k = 0; k < n; k++) if (k !== i && k !== (i + 1) % n && (k + 1) % n !== i) tryCut(i, k, null);
    }
    if (!best) { out.push({ o, A, fill }); return; }
    rec(best.a, depth + 1); rec(best.b, depth + 1);
  };
  rec(ring, 0);
  return out;
}

// -> [{ kind, series, o, wing }] or null
function fitUp(b) {
  const t = String(b.type), lv = Math.round(Number(b.levels)), nm = String(b.name || '');
  if (!b.outer || b.outer.length < 4 || (b.holes && b.holes.length)) return null;
  if (t === 'admin' ? lv < 5 || (nm && !RES_UP.test(nm)) : t !== 'khrushchevka' && t !== 'panel') return null;
  if (lv < 4 || lv > 25) return null;
  const A = ringArea(b.outer), o0 = footprintObb(b.outer);
  let ps = A / o0.area >= 0.9 ? [{ o: o0, A, fill: 1 }] : splitRects(b.outer).filter((p) => p.A > 24 && p.o.D > 3);
  if (!ps.length) return null;
  const S = ps.reduce((s, p) => s + p.A, 0), So = ps.reduce((s, p) => s + p.o.area, 0);
  if (S < A * 0.86 || So > A * 1.22) return null;
  ps.sort((a, c) => c.o.area - a.o.area);
  const m = ps[0].o;
  const lux = nm && RES_NAME.test(nm) && lv >= 8;
  let kind = null;
  if (b.look) kind = 'elit';          // looked up by hand (build_uptown.py)
  else if (lv <= 8 && m.D <= 19 && m.D >= 7 && m.L >= 10) kind = 'khr';
  else if (lv >= 9 && lv <= 10 && m.D <= 19 && m.D >= 8.5 && m.L >= 12 && !lux && !(TW.ready && newBuild(b, m))) kind = 'p105';
  else if (lv >= 5 && m.D >= 9 && m.D <= 40 && m.L >= 12) kind = 'elit';
  if (!kind) return null;
  return ps.map((p) => ({ kind, o: p.o, wing: ps.length > 1 }));
}

const UP_SPEC = {
  p464: { cell: 3.2, fh: 2.8, fh0: 2.8, P: 0.9, parapet: 0.5, win: [1.5, 1.4], sill: 0.85, rev: 0.15 },
  brick: { cell: 3.1, fh: 2.8, fh0: 2.8, P: 0.8, parapet: 0.35, win: [1.45, 1.45], sill: 0.85, rev: 0.2 },
  s104: { cell: 3.2, fh: 2.8, fh0: 2.8, P: 1.0, parapet: 0.8, win: [1.7, 1.45], sill: 0.8, rev: 0.16 },
  s105: { cell: 3.2, fh: 2.8, fh0: 2.8, P: 1.0, parapet: 1.3, win: [1.7, 1.45], sill: 0.8, rev: 0.16 },
  s106: { cell: 3.4, fh: 2.8, fh0: 2.8, P: 1.0, parapet: 1.6, win: [1.7, 1.45], sill: 0.8, rev: 0.16 },
};

// what the far quad and the modules must agree on; h.flipped = side 1 (balconies, shops) looks the other way
function linkUp(h, rec, fits, k) {
  h.up = 1; h.rec = rec; h.wing = k;
  h.exts = []; h.shopCells = new Set();
  h.mates = fits.filter((_, i) => i !== k).map(({ o }) => ({ cx: o.cx, cz: o.cz, c: Math.cos(o.ang), s: Math.sin(o.ang), L: o.L / 2, D: o.D / 2 }));
  return h;
}

function styleUp(h, q) {
  const rec = h.rec, id = rec.id, lv = Math.round(Number(rec.levels)), k = h.wing;
  h.q = q;
  if (h.kind === 'elit') return h;
  const h1 = hashN(id, 71), h2 = hashN(id, 72);
  const series = h.series = h.kind === 'p105' ? (h1 < q.s106 ? 's106' : h2 < 0.25 ? 's104' : 's105')
    : lv >= 6 ? 's104' : h1 < q.brick * (lv === 4 ? 1.4 : 0.7) ? 'brick' : lv === 5 && h2 < q.imp ? 's104' : 'p464';
  const S = UP_SPEC[series];
  const H = (n) => hashN(id, n);
  h.S = S;
  h.floorY = (f) => S.P + f * S.fh;
  h.floorH = () => S.fh;
  h.levels = Math.round(Number(rec.levels));
  h.wallTop = S.P + h.levels * S.fh;
  h.slate = (series === 'brick' || (series === 'p464' && H(14) < 0.45)) && k === 0 && !h.mates.length && h.o.D <= 16;   // flat roofs leaked: tin on rafters came on top
  h.top = h.wallTop + (h.slate ? 2.6 : S.parapet);
  h.seed = H(1);
  // the photos of 2025 show one colour all over the city: pebble-dash the colour of sand, more or less grey
  const own = q.walls[Math.floor(H(2) * q.walls.length)], sand = PAL.khr[Math.floor(H(15) * 6)];
  const base = rec.tints ? rec.tints[0] : series === 'brick' ? BRICKS[Math.floor(H(2) * 4)] : own.map((v, i) => v * 0.35 + sand[i] * 0.65);
  const j = 0.96 + H(3) * 0.08;
  h.tint = lin(base.map((v) => Math.min(1, v * j)));
  h.accent = lin(rec.tints ? rec.tints[1] : q.accent[Math.floor(H(4) ** 1.3 * q.accent.length)]);
  h.soft = h.tint.map((v, i) => v * 0.8 + h.accent[i] * 0.2);      // screens of the loggias: a shade off the wall, no more
  h.scheme = 0;                                                    // a block of flats in Bishkek is one colour from end to end
  h.mask0 = series === 's104' || series === 's105' || series === 's106' ? 8 : H(6) < 0.35 ? 8 : 0;
  h.mask1 = series === 's105' ? (H(7) < 0.5 ? 11 : 13) : series === 'brick' ? (H(7) < 0.5 ? 6 : 9) : series === 'p464' ? (H(7) < 0.6 ? 9 : 5) : 9;
  h.endWin = series === 's106' || (series === 's105' && H(8) < 0.4) || (series === 'brick' && H(8) < 0.3);
  h.wrap = false;
  h.roofTint = lin([[0.50, 0.51, 0.50], [0.44, 0.46, 0.45], [0.42, 0.27, 0.22], [0.26, 0.38, 0.32]][Math.floor(H(10) * 4)]);
  h.canopy = Math.floor(H(11) * 4);
  h.door = lin(UP_DOORS[Math.floor(H(12) * 6)]);
  h.dirt = 0.45 + H(13) * 0.55;
  return h;
}

const upCells = (len, S) => { const n = Math.max(1, Math.round(len / S.cell)); const ns = n >= 3 ? Math.max(1, Math.floor(n / 4)) : 0; return { n, w: len / n, ns, off: Math.max(0, Math.floor((n - ns * 4) / 2)) }; };
// column inside its 4-cell section: 1 = stair, -1 = spare cell; the street side is counted from the other end
const upCol = (i, n, ns, off, side) => { const k = (side === 1 ? n - 1 - i : i) - off; return k < 0 || k >= ns * 4 ? -1 : k % 4; };

// is a point of a facade (frame matrix W, x along, z out) inside another wing of the same house
function inMate(h, W, x, z) {
  if (!h.mates.length) return false;
  const e = W.elements, px = e[12] + e[0] * x + e[8] * z, pz = e[14] + e[2] * x + e[10] * z;
  for (const m of h.mates) {
    const dx = px - m.cx, dz = pz - m.cz;
    if (Math.abs(dx * m.c + dz * m.s) < m.L - 0.02 && Math.abs(-dx * m.s + dz * m.c) < m.D - 0.02) return true;
  }
  return false;
}
const jointOf = (h, W, x, w) => { const a = inMate(h, W, x + 0.2, 0.3), c = inMate(h, W, x + w / 2, 0.3), b = inMate(h, W, x + w - 0.2, 0.3); return a && b && c ? 2 : a || b || c || inMate(h, W, x + w / 2, 1.6) ? 1 : 0; };

const UC = Object.fromEntries(Object.entries({
  conc: [0.58, 0.57, 0.54], step: [0.55, 0.54, 0.52], plinth: [0.42, 0.41, 0.39], apron: [0.50, 0.49, 0.47], dark: [0.20, 0.20, 0.20], pale: [0.80, 0.80, 0.76],
  pvc: [0.92, 0.92, 0.90], brown: [0.34, 0.22, 0.14], ac: [0.86, 0.86, 0.84], gas: [0.86, 0.68, 0.14], tin: [0.52, 0.53, 0.53], lamp: [0.85, 0.85, 0.80], iron: [0.30, 0.30, 0.30],
  deck: [0.22, 0.21, 0.20], alu: [0.72, 0.73, 0.74], wood: [0.46, 0.30, 0.18], rib: [0.74, 0.73, 0.70], hole: [0.05, 0.05, 0.05],
}).map(([k, v]) => [k, lin(v)]));
const LRAIL = RAIL.map(lin), LWOOD = FRAME_WOOD.map(lin), LINS = INSUL.map(lin);
const LSTEEL = [[0.22, 0.22, 0.22], [0.30, 0.38, 0.32], [0.78, 0.78, 0.74], [0.35, 0.25, 0.20]].map(lin);
const LWASH = [[0.88, 0.88, 0.85], [0.80, 0.78, 0.72], [0.62, 0.68, 0.76], [0.78, 0.66, 0.62], [0.70, 0.72, 0.64]].map(lin);
const LSIDING = [[0.84, 0.82, 0.76], [0.78, 0.72, 0.60], [0.66, 0.70, 0.72], [0.62, 0.44, 0.30], [0.82, 0.82, 0.82], [0.60, 0.66, 0.58]].map(lin);

const _u = new THREE.Matrix4(), _w = new THREE.Matrix4();
// where the holes of the Blender cells are, for the panes the game puts in: landing window [width, height, sill], balcony door with window [x, width, height], plane of the glass
const CELLS = {
  p464: { p: '', stair: [1.1, 1.15, 1.35], bd: [0.11, 2.24, 2.15], gz: -0.125 }, brick: { p: 'b_', stair: [1.1, 1.15, 1.35], bd: [0.135, 2.19, 2.2], gz: -0.175 },
  s104: { p: 'i_', stair: [1.4, 1.5, 0.9], bd: [0.36, 2.44, 2.15], gz: -0.135 },
};
CELLS.s105 = CELLS.s106 = CELLS.s104;

// what the owner closed a balcony with: 0 open, 1 old wooden sashes, 2 white PVC, 3 sheathed with a small window
const closed = (q) => (q < 0.15 ? 0 : q < 0.40 ? 1 : q < 0.86 ? 2 : 3);
// an open one: bars or a sheet, the sheet mostly in the paint of the house; sd: the numbers of genUp
const barred = (q, how) => q < (how ? 0.12 : 0.5);
const railPaint = (h, sd, key) => { const own = sd(key, 5); return own < 0.45 ? h.tint : own < 0.68 ? LSIDING[Math.floor(sd(key, 6) * 6)] : LRAIL[Math.floor(sd(key, 2) * 8)]; };
// the picture of a balcony for towers.js, its colour (null: the house's own) and whether that is a wall; the numbers are those of genUp
function balcony(h, side, f, i) {
  const id = h.rec.id * 1 + h.wing * 13, key = side * 100000 + f * 1000 + i, ser = h.series, how = closed(hashN(id, key, 6)), q = hashN(id, key, 61);
  const sd = (a, b) => { const v = Math.sin(a * 12.9898 + b * 78.233 + h.seed * 311.7) * 43758.5453; return v - Math.floor(v); };
  if (CELLS[ser].p === 'i_') {
    const lg = ser === 's105' && side === 1, proj = ser === 's106' && side === 1, scr = lg ? (hashN(id, 3, i >> 1) < 0.5 ? UC.rib : h.soft) : hashN(id, 4, proj ? 0 : f & 1) < 0.6 ? h.soft : UC.rib;
    if (how < 3 || lg || proj) return [['p_log3', 'p_log2', 'p_log1', 'p_log4'][how], scr, 1];
  }
  if (how === 3) return ['k_log4', LSIDING[Math.floor(sd(key, 7) * 6)], 0];
  if (!how && barred(q, how)) return ['k_log3', null, 1];
  return [['k_log5', 'k_log2', 'k_log1'][how], (how === 2 ? LSIDING[Math.floor(sd(key, 7) * 6)] : railPaint(h, sd, key)), 0];
}

function genUp(h, tier) {
  const fullP = new Acc(4), lite = new Acc(4), flat = new Acc(4), boxes = new Acc(2), fine = new Acc(2), bars = new Acc(2), glass = new Acc(3), dishes = new Acc(0);
  const S = h.S, id = h.rec.id * 1 + h.wing * 13, g0 = h.y0, near = tier === 0, ser = h.series;
  const fac = facades(h), wt = h.wallTop, thin = !near && inCells(h);      // thin: towers.js draws the walls, only entrances, signs, extensions and aerials are left
  let mute = thin;
  const sd = (a, b) => { const v = Math.sin(a * 12.9898 + b * 78.233 + h.seed * 311.7) * 43758.5453; return v - Math.floor(v); };
  const H = (...k) => hashN(id, ...k);

  const at = (W, x, y, z) => { const e = W.elements, o = _u.elements; for (let i = 0; i < 12; i++) o[i] = e[i]; for (let i = 0; i < 3; i++) o[12 + i] = e[i] * x + e[4 + i] * y + e[8 + i] * z + e[12 + i]; o[3] = o[7] = o[11] = 0; o[15] = 1; return _u; };
  const scl = (m, x, y, z) => { const o = m.elements; for (let i = 0; i < 3; i++) { o[i] *= x; o[4 + i] *= y; o[8 + i] *= z; } return m; };
  const panel = (W, x, y, w, hh, depth, kind, hole, tint, fl = 6, z = 0) => {
    if (mute) return;
    const acc = !hole ? flat : near ? fullP : lite, hl = hole || [w / 2, hh / 2, w / 2, hh / 2];
    acc.push(at(W, x, y, z), [w, hh, hole ? depth : 0.001, kind], hl, [tint[0], tint[1], tint[2], h.dirt], [hole ? fl : fl & ~1, g0 + wt, sd(x + y, z + w), g0]);
  };
  const boxTo = (acc, W, x0, x1, y0, y1, z0, z1, kind, tint, rust = 0, pat = 0) => {
    if (mute && kind !== 15 && kind !== 12) return;
    acc.push(scl(at(W, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), Math.max(0.005, x1 - x0), Math.max(0.005, y1 - y0), Math.max(0.005, z1 - z0)), [tint[0], tint[1], tint[2], rust], [kind + 64, pat, sd(x0 + z0, y0 + z1), g0]);
  };
  const box = (...a) => boxTo(boxes, ...a);
  // the cells made in Blender (panelKit.js) take the place of the boxes
  const kc = CELLS[ser], K = near && KIT.ready && (!kc.p || KIT.walls) ? {} : null, imp = kc.p === 'i_';
  const cell = (nm, W, x, y, w, tint, acc = UC.iron, frm = UC.pvc, sy = 1, sz = 1, z = 0) => {
    const name = KIT.geo[kc.p + nm] ? kc.p + nm : nm;
    (K[name] ??= new Acc(4)).push(scl(at(W, x, y, z), w / KIT_W, sy, sz), [tint[0], tint[1], tint[2], h.dirt], [name === 'door' ? 1 : 0, 0, sd(x + y, x - y + W.elements[12]), g0], [acc[0], acc[1], acc[2], 0], [frm[0], frm[1], frm[2], 0]);
  };
  const small = (...a) => { if (near) boxTo(fine, ...a); };
  const tilt = (W, cx, cy, cz, sx, sy, sz, rot, kind, tint, rust, pat, axis = 0) => {
    if (mute) return;
    _w.multiplyMatrices(W, _t.makeTranslation(cx, cy, cz)).multiply(axis ? _r.makeRotationZ(rot) : _r.makeRotationX(rot)).multiply(_s.makeScale(sx, sy, sz));
    boxes.push(_w, [tint[0], tint[1], tint[2], rust], [kind + 64, pat, sd(cx, cy), g0]);
  };
  // alpha-cut sheet of bars: rot 0 facing out, +-1 along z from the wall outwards
  const grid = (W, x, y, z, w, hh, tint, pat, rot = 0) => {
    if (mute) return;
    const m = at(W, x, y, z);
    if (rot) m.multiply(_r.makeRotationY(-Math.PI / 2));
    bars.push(scl(m, w, hh, 1), [tint[0], tint[1], tint[2], 0.4], [8, pat, sd(x, y), g0]);
  };
  const quad = (W, x, y, z, w, hh, style, frame, roomW, curtain, lit, roomD, sill, rot = 0) => {
    if (mute) return;
    const m = at(W, x, y, z);
    if (rot) m.multiply(_r.makeRotationY((rot * Math.PI) / 2));
    glass.push(scl(m, w, hh, 1), [w, hh, style, sd(x + z, y)], [frame[0], frame[1], frame[2], roomW], [curtain, lit, roomD, sill]);
  };
  const ring = (W, x0, y0, ww, wh, zb, col) => {
    if (!near) return;
    const t = 0.065, d = 0.075;
    small(W, x0, x0 + ww, y0, y0 + t, zb, zb + d, 16, col); small(W, x0, x0 + ww, y0 + wh - t, y0 + wh, zb, zb + d, 16, col);
    small(W, x0, x0 + t, y0 + t, y0 + wh - t, zb, zb + d, 16, col); small(W, x0 + ww - t, x0 + ww, y0 + t, y0 + wh - t, zb, zb + d, 16, col);
  };
  const dish = (W, x, y, z, s) => { if (near && !h.det) { _w.multiplyMatrices(W, _t.makeTranslation(x, y, z)).multiply(_r.makeRotationY((sd(x, y) - 0.5) * 0.8)).multiply(_s.makeScale(s, s, s)); dishes.push(_w); } };
  const frameOf = (key) => {
    const q = H(key);
    return q < 0.3 ? { style: 0, col: LWOOD[Math.floor(sd(key, 3) * 4)] } : q < 0.88 ? { style: 1, col: UC.pvc } : { style: 2, col: UC.brown };
  };
  const wash = (W, x0, x1, y, z, key) => {
    if (!near || h.det) return;
    small(W, x0, x1, y, y + 0.01, z, z + 0.008, 12, UC.iron);
    for (let k = 0; k < 4; k++) if (sd(key, k) > 0.3) { const x = x0 + 0.15 + (k * (x1 - x0 - 0.3)) / 4, hh = 0.35 + sd(key, k + 9) * 0.45; small(W, x, x + 0.22 + sd(key, k + 5) * 0.2, y - hh, y, z - 0.004, z + 0.01, 8, LWASH[Math.floor(sd(key, k + 20) * 5)]); }
  };

  // parapet of one balcony or loggia front between x0 and x1, bottom y, face z; sides back to zb when given
  const front = (W, x0, x1, y, z, zb, key, screen) => {
    const q = H(key, 61), bw = x1 - x0, d = z - zb;
    const side = (fn) => { if (zb !== null) { fn(x0 + 0.02); fn(x1 - 0.02); } };
    if (screen) {
      box(W, x0, x1, y, y + 1.0, z - 0.07, z, 7, screen, 0, 2);
      if (zb !== null) side((x) => box(W, x - 0.03, x + 0.03, y, y + 1.0, zb, z - 0.07, 7, screen));
    } else if (barred(q, closing(key))) {
      const c = LSTEEL[Math.floor(sd(key, 1) * 4)];
      grid(W, x0, y + 0.02, z - 0.02, bw, 1.0, c, 5);
      if (zb !== null) side((x) => grid(W, x, y + 0.02, zb, d, 1.0, c, 5, 1));
      small(W, x0, x1, y + 1.0, y + 1.04, z - 0.045, z, 8, c, 0.5);
    } else {
      const own = sd(key, 5), c = railPaint(h, sd, key), pat = own < 0.45 ? 0 : own < 0.68 ? 2 : Math.floor(sd(key, 3) * 4), ru = own < 0.68 ? 0 : sd(key, 4) ** 3 * 0.5;
      box(W, x0, x1, y, y + 1.0, z - 0.035, z, 8, c, ru, pat);
      if (zb !== null) side((x) => box(W, x - 0.018, x + 0.018, y, y + 1.0, zb, z - 0.035, 8, c, ru, pat));
      small(W, x0 - 0.02, x1 + 0.02, y + 1.0, y + 1.04, z - 0.06, z + 0.01, 8, c, 0.4);
    }
  };
  const closing = (key) => closed(H(key, 6));
  const glaze = (W, x0, x1, y, hh, z, zb, how, key) => {
    const lit = H(key, 9), d = z - zb;
    if (how === 3) {
      const c = LSIDING[Math.floor(sd(key, 7) * 6)], ww = Math.min(1.5, (x1 - x0) * 0.55), xm = (x0 + x1) / 2 + (sd(key, 8) - 0.5) * 0.5;
      const a = xm - ww / 2, b = xm + ww / 2;
      box(W, x0, a, y, y + hh, z - 0.05, z, 8, c, 0.05, 2); box(W, b, x1, y, y + hh, z - 0.05, z, 8, c, 0.05, 2);
      box(W, a, b, y + hh - 0.25, y + hh, z - 0.05, z, 8, c, 0.05, 2);
      if (zb !== null) { box(W, x0, x0 + 0.05, y, y + hh, zb, z - 0.05, 8, c, 0.05, 2); box(W, x1 - 0.05, x1, y, y + hh, zb, z - 0.05, 8, c, 0.05, 2); }
      quad(W, a, y, z - 0.02, ww, hh - 0.25, 1, UC.pvc, ww + 0.6, H(key, 7), lit, 1.2, 1.0);
      return;
    }
    const st = how === 1 ? 8 : 7, c = how === 1 ? LWOOD[Math.floor(sd(key, 7) * 4)] : sd(key, 7) < 0.85 ? UC.pvc : UC.brown;
    quad(W, x0, y, z, x1 - x0, hh, st, c, x1 - x0, H(key, 7), lit, Math.max(0.9, d || 1.2), 1.0);
    if (zb !== null) { quad(W, x0, y, zb, d, hh, st, c, d, 0.9, lit, 0.6, 1.0, -1); quad(W, x1, y, z, d, hh, st, c, d, 0.9, lit, 0.6, 1.0, 1); }
  };

  const wall = ser === 'brick' ? 4 : ser === 'p464' ? 0 : 1, seams = ser === 'brick' ? 0 : 6;
  const ents = [], an = { list: [], ents, fac }, own = Boolean(h.det);      // own: details.js hangs the small things on these places
  for (const fw of fac) {
    const W = fw.W, side = fw.side, long = side < 2;
    const { n, w, ns, off } = upCells(fw.len, S);
    fw.n = n; fw.w = w;
    const mask = side === 0 ? h.mask0 : side === 1 ? h.mask1 : 0;
    const jt = Array.from({ length: n }, (_, i) => jointOf(h, W, i * w, w));
    fw.jt = jt;
    const ends = !long && !h.endWin;
    if (long && ns) for (let i = 0; i < n; i++) if (side === 0 && upCol(i, n, ns, off, 0) === 1 && !jt[i]) ents.push(i);
    // paint blocks of a re-insulated end: two fields and a band
    const wrapTint = (f) => (f >= h.levels - 1 ? h.accent : f < 1 ? h.soft : LINS[Math.floor(h.seed * 6)]);

    for (let i = 0; i < n; i++) {
      if (jt[i] === 2) continue;
      const x = i * w, c = long ? upCol(i, n, ns, off, side) : -1;
      const stair = side === 0 && c === 1 && !jt[i];
      const shop = !stair && !jt[i] && ((side === 1 && h.rec.shops) || h.shopCells.has(side * 1000 + i));
      const bal = long && !jt[i] && c >= 0 && ((mask >> c) & 1) === 1;
      // blind area, plinth
      const kk = w / KIT_W;
      if (!stair && !(K && !shop)) box(W, x, x + w, -0.4, 0.05, 0, 0.85, 7, UC.apron);
      if (K && !stair && !shop) cell(long && i % 2 === 0 && !jt[i] ? 'plinth_v' : 'plinth', W, x, 0, w, UC.plinth, UC.iron, UC.pvc, S.P / 0.9);
      else if (!stair && !shop) {
        const vent = long && near && (i % 2 === 0) && !jt[i];
        panel(W, x, -0.6, w, S.P + 0.6, 0.3, 6, vent ? [w / 2 - 0.2, S.P * 0.5 + 0.45, w / 2 + 0.2, S.P * 0.5 + 0.65] : null, h.scheme === 3 ? h.accent.map((v) => v * 0.45 + 0.045) : UC.plinth, 2);
      }
      // ---------------- entrance
      mute = thin && !stair;
      if (stair) {
        const dw = 1.15, dh = 2.1, dy = 0.45, cx = x + w / 2, ph = S.P + 0.6 + S.fh;
        const pt = h.tint;
        const door = H(i, 12) < 0.7 ? h.door : lin(UP_DOORS[Math.floor(H(i, 13) * 6)]);
        if (K) { cell('entr', W, x, 0, w, pt); cell('door', W, x, 0, w, pt, UC.iron, door); }
        else {
          if (!thin) panel(W, x, -0.6, w, ph, 0.25, wall === 4 ? 4 : 2, [w / 2 - dw / 2, dy + 0.6, w / 2 + dw / 2, dy + 0.6 + dh], pt, 0);
          quad(W, cx - dw / 2, dy, thin ? 0.04 : -0.23, dw, dh, 5, door, 2, 0, 0.7, 2.5, 0);
        }
        const pw = 2.7, pd = 1.7, cy = dy + dh + 0.22;
        if (!K) box(W, cx - pw / 2, cx + pw / 2, -0.3, dy, 0, pd, 7, UC.step);
        if (!K) for (let k = 1; k < 4; k++) box(W, cx - 0.9, cx + 0.9, -0.3, dy - k * 0.15 + 0.03, pd + (k - 1) * 0.3, pd + k * 0.3, 7, UC.step);
        const ac = h.accent;
        if (K && h.canopy < 2) cell('canopy', W, x, 0, w, pt);
        else if (h.canopy === 0) {                                   // concrete slab with a painted edge
          box(W, cx - 1.55, cx + 1.55, cy, cy + 0.16, 0, pd + 0.1, 7, UC.conc, 0, 1);
          box(W, cx - 1.58, cx + 1.58, cy - 0.04, cy + 0.2, pd + 0.1, pd + 0.14, 8, ac, 0.3);
          for (const s of [-1, 1]) box(W, cx + s * 1.565 - 0.02, cx + s * 1.565 + 0.02, cy - 0.04, cy + 0.2, 0, pd + 0.1, 8, ac, 0.3);
        } else if (h.canopy === 1) {                            // slab on painted side walls
          box(W, cx - 1.6, cx + 1.6, cy, cy + 0.18, 0, pd + 0.15, 7, UC.conc, 0, 1);
          for (const s of [-1, 1]) box(W, cx + s * 1.42 - 0.09, cx + s * 1.42 + 0.09, -0.3, cy, 0, pd * 0.62, 2, ac);
        } else {                                                // corrugated sheet on steel posts: gable or lean-to
          for (const s of [-1, 1]) box(W, cx + s * 1.3 - 0.03, cx + s * 1.3 + 0.03, dy, cy + 0.06, pd - 0.12, pd - 0.06, 8, UC.iron, 0.4);
          box(W, cx - 1.35, cx + 1.35, cy, cy + 0.06, pd - 0.12, pd - 0.06, 8, UC.iron, 0.4);
          if (h.canopy === 2) for (const s of [-1, 1]) tilt(W, cx + s * 0.74, cy + 0.32, pd / 2 + 0.05, 1.62, 0.03, pd + 0.2, -s * 0.36, 8, ac, 0.2, 1, 1);
          else tilt(W, cx, cy + 0.2, pd / 2 + 0.05, 3.1, 0.03, pd + 0.25, 0.16, 8, ac, 0.2, 1);
        }
        small(W, cx - 0.1, cx + 0.1, cy - 0.3, cy - 0.08, 0.1, 0.28, 17, UC.lamp);
        small(W, cx + dw / 2 + 0.12, cx + dw / 2 + 0.42, dy + 1.0, dy + 1.5, 0, 0.03, 8, UC.pale, 0.1);         // notice board
        if (near) for (const s of [-1, 1]) {                      // handrail, bench, urn
          if (!K) grid(W, cx + s * (pw / 2 - 0.05), dy, 0.1, pd - 0.2, 0.9, UC.iron, 6, 1);
          if (H(i, s + 2, 14) < 0.25) continue;
          const b0 = s > 0 ? cx + 1.7 : cx - 3.2, bc = H(14) < 0.6 ? ac : UC.wood;
          for (const lx of [b0 + 0.15, b0 + 1.3]) small(W, lx, lx + 0.06, 0, 0.42, 1.0, 1.38, 8, UC.iron, 0.4);
          for (let k = 0; k < 3; k++) small(W, b0, b0 + 1.5, 0.42, 0.46, 1.0 + k * 0.14, 1.11 + k * 0.14, 16, bc);
          for (let k = 0; k < 2; k++) small(W, b0, b0 + 1.5, 0.6 + k * 0.16, 0.71 + k * 0.16, 0.95, 0.98, 16, bc);
          if (s > 0) small(W, b0 + 1.7, b0 + 2.0, 0, 0.55, 1.05, 1.35, 7, UC.conc);
        }
      }
      mute = thin;
      if (shop) {
        const glassW = w - 0.5, sc = (i + Math.floor(h.seed * 7)) % 3 === 0;
        panel(W, x, -0.6, w, S.P + 0.6 + S.fh, 0.22, 5, [0.25, 0.75, w - 0.25, 0.6 + 2.95], h.soft, 0);
        quad(W, x + 0.25, 0.15, -0.2, glassW, 2.8, 6, UC.alu, w, H(i, 88), 1.0, 5.0, 0.05);
        if (sc) { box(W, x + w / 2 - 0.8, x + w / 2 + 0.8, -0.3, 0.14, 0, 1.0, 7, UC.step); }
        if (h.rec.shops && !h.shopCells.size && i % 2 === 0 && i + 1 < n && !jt[i + 1]) box(W, x + 0.15, x + 2 * w - 0.15, 3.05, 3.68, 0, 0.1, 15, UC.pale, H(i, 15), 0);
      }

      const behind = side === 1 && h.exts.some((e) => (i + 0.5) * w > e.x0 && (i + 0.5) * w < e.x1);     // an extension stands here
      if (behind && K) cell('blank', W, x, S.P, w, h.tint);
      else if (behind) panel(W, x, S.P, w, S.fh, 0, wall, null, h.tint, seams);
      for (let f = stair || shop || behind ? 1 : 0; f < h.levels; f++) {
        const y = S.P + f * S.fh, key = side * 100000 + f * 1000 + i, apt = side * 100000 + f * 1000 + Math.floor((i + 1) / 2);
        let tint = h.tint, kd = wall, sm = seams;
        if (h.scheme === 1 && side === 0 && c === 1) tint = h.soft;
        else if (h.scheme === 2 && bal) tint = h.soft;
        else if (h.scheme === 3 && f === h.levels - 1) tint = h.soft;
        if (long && f > 0 && H(apt, 21) < 0.08) { const v = 0.90 + sd(apt, 22) * 0.14; tint = h.tint.map((t) => t * v); kd = 2; sm = 0; }      // a flat insulated by its owner: smooth plaster, nearly the same paint
        const col1 = !long && h.endWin && !jt[i] && (n < 3 ? i === 0 : i === (n >> 1));
        if (ends || jt[i] || (!long && !col1)) {
          if (!long && h.wrap) panel(W, x, y, w, S.fh, 0, 2, null, wrapTint(f), 4);
          else if (K) cell('blank', W, x, y, w, h.scheme === 3 && f === h.levels - 1 ? h.soft : h.tint);
          else panel(W, x, y, w, S.fh, 0, wall, null, h.scheme === 3 && f === h.levels - 1 ? h.soft : h.tint, seams);
          continue;
        }
        if (stair) {
          if (K) {
            cell('stair', W, x, y, w, tint, UC.iron, LWOOD[1]);
            const [sw, sh, sy] = kc.stair;
            quad(W, x + w / 2 - sw / 2 * kk, y + sy, kc.gz, sw * kk, sh, 11, LWOOD[1], w, 0.97, 0.95, 2.5, sy);
            continue;
          }
          const tall = ser === 's105' || ser === 's106', sw = tall ? 1.4 : 1.1, sh = tall ? 1.5 : 1.15, sy = tall ? 0.9 : 1.35;
          panel(W, x, y, w, S.fh, S.rev, kd, [w / 2 - sw / 2, sy, w / 2 + sw / 2, sy + sh], tint, sm | 1);
          quad(W, x + w / 2 - sw / 2, y + sy, -S.rev + 0.02, sw, sh, 4, LWOOD[1], w, 0.97, 0.95, 2.5, sy);
          ring(W, x + w / 2 - sw / 2, y + sy, sw, sh, -S.rev, LWOOD[1]);
          continue;
        }
        const fr = frameOf(apt), kitchen = c === 0 || c === 2;
        const ww = side === 0 && kitchen ? S.win[0] - 0.3 : S.win[0], wh = S.win[1], hx = w / 2 - ww / 2;
        const cur = H(apt * 3 + i, 5), lit = H(apt, 9);
        const canBal = bal && f > 0 && !(f === 1 && shop);

        // ---------------- loggias of the 105 series: recessed, rail panel flush with the wall
        if (canBal && ser === 's105' && side === 1) {
          const ld = 1.2, dB = Math.min(0.74, hx - 0.1), how = closing(key), scr = H(3, i >> 1) < 0.5 ? UC.rib : h.soft;
          if (K) {
            const frm = how === 1 ? LWOOD[Math.floor(sd(key, 7) * 4)] : UC.pvc;
            cell(fr.style === 0 ? 'log_w' : 'log_p', W, x, y, w, tint, scr, fr.col); cell('lrail', W, x, y, w, tint, scr);
            if (how !== 3) quad(W, x + 0.42 * kk, y + 0.1, -1.285, 2.36 * kk, 2.15, 11, fr.col, w, cur, lit, 3.5, 0.1);
            if (how === 3) glaze(W, x + 0.15, x + w - 0.15, y + 1.05, S.fh - 0.25 - 1.05, -0.05, null, how, key);
            else if (how) { cell(how === 1 ? 'gl_w' : 'gl_p', W, x, y, w, tint, scr, frm, 1, 1, -1); quad(W, x + 0.16 * kk, y + 1.06, -0.115, 2.88 * kk, 1.5, 12, frm, w, H(key, 7), lit, 1.15, 1.0); }
            else if (H(key, 62) < 0.4) wash(W, x + 0.2, x + w - 0.2, y + 2.05, -0.6, key);
            an.list.push({ t: 'bal', log: 1, side, f, key, x0: x + 0.15, x1: x + w - 0.15, y, z: -0.02, how });
            continue;
          }
          panel(W, x, y, w, S.fh, ld, kd, [0.15, 0, w - 0.15, S.fh - 0.25], tint, sm);
          if (how !== 3) quad(W, x + hx - dB, y + 0.1, -ld + 0.02, ww + dB, 2.15, 3, fr.col, w, cur, lit, 3.5, dB);
          box(W, x + 0.15, x + w - 0.15, y, y + 1.05, -0.12, -0.02, 7, scr, 0, 2);
          if (how) glaze(W, x + 0.15, x + w - 0.15, y + 1.05, S.fh - 0.25 - 1.05, -0.05, null, how, key);
          else if (H(key, 62) < 0.4) wash(W, x + 0.2, x + w - 0.2, y + 2.05, -0.6, key);
          an.list.push({ t: 'bal', log: 1, side, f, key, x0: x + 0.15, x1: x + w - 0.15, y, z: -0.02, how });
          if (H(key, 41) < 0.12) dish(W, x + w - 0.5, y + 1.25, -0.02, 0.9);
          continue;
        }
        if (canBal) {
          const dB = Math.min(0.74, hx - 0.1), hb = hx - dB, how = closing(key);
          if (K) {
            const q = H(key, 61), proj = ser === 's106' && side === 1;
            if (imp && (how !== 3 || proj)) {                      // precast screen, what closes it stands on top
              const sz = proj ? 1.25 / 0.95 : 1, scr = H(4, proj ? 0 : f & 1) < 0.6 ? h.soft : UC.rib, frm = how === 1 ? LWOOD[Math.floor(sd(key, 7) * 4)] : UC.pvc, X = (v) => x + v * kk;
              cell(H(16) < 0.5 ? 'scr_lat' : 'scr_rib', W, x, y, w, tint, scr, frm, 1, sz);
              if (how) {
                const z = 0.9 * sz;
                cell('blank', W, x, y, w, tint); cell(how === 1 ? 'gl_w' : 'gl_p', W, x, y, w, tint, scr, frm, 1, sz);
                quad(W, X(0.16), y + 1.06, z, 2.88 * kk, 1.54, 12, frm, w, H(key, 7), lit, z, 1.0);
                quad(W, X(0.165), y + 1.06, 0, z, 1.54, 12, frm, z, 0.9, lit, 0.6, 1.0, -1); quad(W, X(3.035), y + 1.06, z, z, 1.54, 12, frm, z, 0.9, lit, 0.6, 1.0, 1);
                if (f === h.levels - 1) box(W, X(0.06), X(3.14), y + S.fh - 0.17, y + S.fh - 0.11, -0.02, 0.95 * sz + 0.12, proj ? 7 : 8, proj ? UC.conc : LRAIL[Math.floor(sd(key, 2) * 8)], 0.6, 1);
              } else {
                cell(fr.style === 0 ? 'bdoor_w' : 'bdoor_p', W, x, y, w, tint, scr, fr.col); quad(W, X(kc.bd[0]), y + 0.1, kc.gz, kc.bd[1] * kk, kc.bd[2], 11, fr.col, w, cur, lit, 3.6, 0.1);
                if (H(key, 62) < 0.35) wash(W, X(0.3), X(2.9), y + 1.9, 0.57, key);
              }
              an.list.push({ t: 'bal', side, f, key, x0: X(0.12), x1: X(3.08), y, z: 0.95 * sz, how, over: f === 1 && (h.shopCells.has(side * 1000 + i) || behind) });
              continue;
            }
            const name = how === 1 ? 'bal_wood' : how === 2 ? 'bal_pvc' : how === 3 ? ['bal_box1', 'bal_box2', 'bal_box3'][Math.floor(sd(key, 8) * 3)] : barred(q, how) ? 'bal_bars' : 'bal_sheet';
            const acc = how >= 2 ? LSIDING[Math.floor(sd(key, 7) * 6)] : name === 'bal_bars' ? LSTEEL[Math.floor(sd(key, 1) * 4)] : railPaint(h, sd, key);
            const frm = how === 1 ? LWOOD[Math.floor(sd(key, 7) * 4)] : UC.pvc, b = KIT_BOX[name], zf = b ? b[5] : how === 2 ? 0.98 : 0.95, X = (v) => x + v * kk;
            cell(name, W, x, y, w, tint, acc, frm);
            if (how) cell('blank', W, x, y, w, tint);
            else {
              cell(fr.style === 0 ? 'bdoor_w' : 'bdoor_p', W, x, y, w, tint, acc, fr.col);
              quad(W, X(kc.bd[0]), y + 0.1, kc.gz, kc.bd[1] * kk, kc.bd[2], 11, fr.col, w, cur, lit, 3.6, 0.1);
              if (H(key, 62) < 0.35) wash(W, X(0.3), X(2.9), y + 1.9, 0.57, key);
            }
            if (b) quad(W, X(b[0]), y + b[2], b[4], (b[1] - b[0]) * kk, b[3] - b[2], 12, frm, w, H(key, 7), lit, b[4], 1.0);
            else if (how) {
              const e = how === 1 ? 0.20 : 0.18, z = how === 1 ? 0.905 : 0.935, y0 = y + 1.04, hh = 1.55;
              quad(W, X(e), y0, z, (KIT_W - 2 * e) * kk, hh, 12, frm, w, H(key, 7), lit, z, 1.0);
              quad(W, X(e), y0, 0, z, hh, 12, frm, z, 0.9, lit, 0.6, 1.0, -1); quad(W, X(KIT_W - e), y0, z, z, hh, 12, frm, z, 0.9, lit, 0.6, 1.0, 1);
              if (f === h.levels - 1) box(W, X(0.12), X(3.08), y + S.fh - 0.17, y + S.fh - 0.11, -0.02, zf + 0.12, 8, LRAIL[Math.floor(sd(key, 2) * 8)], 0.6, 1);
            }
            an.list.push({ t: 'bal', side, f, key, x0: X(b ? 0.1 : 0.18), x1: X(b ? 3.1 : 3.02), y, z: zf, how, over: f === 1 && (h.shopCells.has(side * 1000 + i) || behind) });
            continue;
          }
          const proj = ser === 's106' && side === 1;
          const bd = proj ? 1.25 : how >= 2 && H(key, 17) < 0.3 ? 1.25 : 0.95;
          panel(W, x, y, w, S.fh, S.rev, kd, [hb, 0.1, hx + ww, S.sill + wh], tint, sm);
          if (how !== 3) { quad(W, x + hb, y + 0.1, -S.rev + 0.02, ww + dB, S.sill + wh - 0.1, 3, fr.col, w, cur, lit, 3.6, dB); ring(W, x + hb, y + 0.1, ww + dB, S.sill + wh - 0.1, -S.rev, fr.col); }
          const x0 = proj ? x + 0.12 : x + 0.18, x1 = proj ? x + w - 0.12 : x + w - 0.18;
          const scr = proj || ser === 's104' ? (H(4, proj ? 0 : f & 1) < 0.6 ? h.soft : UC.rib) : null;
          box(W, x0, x1, y - 0.17, y, 0, bd, 7, UC.conc, 0.2, 3);
          front(W, x0, x1, y, bd, proj ? null : 0, key, scr);
          const gy = y + 1.0, gh = S.fh - 0.17 - 1.0;
          if (how) glaze(W, x0, x1, gy, gh, bd - 0.01, proj ? null : 0, how, key);
          else if (H(key, 62) < 0.35) wash(W, x0 + 0.1, x1 - 0.1, y + 1.9, bd * 0.6, key);
          if (f === h.levels - 1 && (how || proj || H(key, 63) < 0.4)) box(W, x0 - 0.06, x1 + 0.06, y + S.fh - 0.17, y + S.fh - 0.11, -0.02, bd + 0.12, proj ? 7 : 8, proj ? UC.conc : LRAIL[Math.floor(sd(key, 2) * 8)], 0.6, 1);
          an.list.push({ t: 'bal', side, f, key, x0, x1, y, z: bd, how, over: f === 1 && (h.shopCells.has(side * 1000 + i) || behind) });
          if (H(key, 42) < 0.1) dish(W, x1 - 0.35, y + 1.05, bd - 0.05, 0.85);
          if (!own && H(key, 44) < 0.3) { const ax = sd(key, 45) < 0.5 ? x0 + 0.12 : x1 - 0.9; box(W, ax, ax + 0.78, y + 0.2, y + 0.75, bd + 0.04, bd + 0.31, 11, UC.ac, 0.1); small(W, ax + 0.1, ax + 0.14, y + 0.11, y + 0.2, bd - 0.02, bd + 0.33, 12, UC.iron); small(W, ax + 0.64, ax + 0.68, y + 0.11, y + 0.2, bd - 0.02, bd + 0.33, 12, UC.iron); }
          continue;
        }
        // ---------------- plain window
        if (K) {
          cell(`${ww < S.win[0] ? 'kit' : 'win'}_${fr.style === 0 ? 'w' : 'p'}`, W, x, y, w, tint, UC.iron, fr.col);
          quad(W, x + w / 2 - ww * kk / 2, y + S.sill, kc.gz, ww * kk, wh, 11, fr.col, w, cur, lit, 3.8, S.sill);
        } else {
          panel(W, x, y, w, S.fh, S.rev, kd, [hx, S.sill, hx + ww, S.sill + wh], tint, sm | 1);
          quad(W, x + hx, y + S.sill, -S.rev + 0.02, ww, wh, fr.style, fr.col, w, cur, lit, 3.8, S.sill);
          ring(W, x + hx, y + S.sill, ww, wh, -S.rev, fr.col);
        }
        if (ser === 'brick' && !K) small(W, x + hx - 0.12, x + hx + ww + 0.12, y + S.sill + wh, y + S.sill + wh + 0.2, 0, 0.02, 7, UC.conc);
        if (f === 0 && H(apt, 31) < 0.55) grid(W, x + hx - 0.06, y + S.sill - 0.06, 0.06, ww + 0.12, wh + 0.12, H(33) < 0.65 ? UC.dark : UC.pale, H(apt, 34) < 0.5 ? 6 : 7);
        if (f > 0 && H(key, 43) < 0.05) dish(W, x + hx + ww + 0.45, y + S.sill + 0.3, 0, 0.8);
        if (!jt[i]) an.list.push({ t: 'win', side, f, key, x0: x + hx, x1: x + hx + ww, y0: y + S.sill, y1: y + S.sill + wh, over: f === 1 && behind });
        if (!own && H(key, 2) < (f ? 0.5 : 0.22)) {
          const ax = sd(key, 8) < 0.5 ? x + hx + ww + 0.1 : x + hx - 0.88;
          if (ax > x - 0.1 && ax + 0.78 < x + w + 0.1) {
            box(W, ax, ax + 0.78, y + 0.25, y + 0.8, 0.05, 0.32, 11, UC.ac, 0.1);
            small(W, ax + 0.1, ax + 0.14, y + 0.16, y + 0.25, 0, 0.34, 12, UC.iron); small(W, ax + 0.64, ax + 0.68, y + 0.16, y + 0.25, 0, 0.34, 12, UC.iron);
          }
        }
      }
      // ---------------- parapet; attic vents
      if (!h.slate) {
        const pt = h.scheme === 3 ? h.soft : !long && h.wrap ? h.accent : h.tint, ph = S.parapet;
        if (K) { cell(kc.p ? 'par' : 'parapet', W, x, wt, w, pt, UC.iron, UC.pvc, imp ? ph / 0.8 : 1); continue; }
        panel(W, x, wt, w, ph, 0.25, !long && h.wrap ? 2 : wall, long && ph > 0.7 && !jt[i] ? [w / 2 - 0.35, ph - 0.62, w / 2 + 0.35, ph - 0.3] : null, pt, seams & 4 ? 4 : 0);
        box(W, x - (i === 0 && long ? 0.05 : 0), x + w + (i === n - 1 && long ? 0.05 : 0), wt + ph, wt + ph + 0.05, -0.26, 0.05, 10, UC.tin, 0.4);
        box(W, x, x + w, wt, wt + ph, -0.24, -0.02, 7, UC.conc);
      } else if (K && !jt[i]) cell('corn', W, x, wt, w, h.tint);
    }
    // side fins of the projecting loggias
    if (ser === 's106' && side === 1) for (let i = 0; i < n; i++) {
      const c = upCol(i, n, ns, off, 1);
      if (jt[i] || c < 0 || !((mask >> c) & 1)) continue;
      const y0 = h.rec.shops || h.shopCells.has(1000 + i) ? S.P + 2 * S.fh - 0.17 : S.P + S.fh - 0.17;
      for (const fx of [i * w, (i + 1) * w - 0.12]) box(W, fx, fx + 0.12, y0, wt + 0.1, 0, 1.25, 7, h.tint);
    }
    // corners of a slate roof get an eave board
    if (h.slate) box(W, side < 2 ? -0.25 : 0, fw.len + (side < 2 ? 0.25 : 0), wt - 0.02, wt + 0.12, -0.1, 0.25, 16, UC.wood);
  }

  // ---------------- gas pipe over the ground floor of the yard side, risers beside the stairs
  if (!own) {
    const fw = fac[0], W = fw.W, w = fw.w, py = S.P + S.fh - 0.32;
    for (let i = 0; i < fw.n; i++) if (!fw.jt[i] && !h.shopCells.has(i)) {
      box(W, i * w, (i + 1) * w, py, py + 0.065, 0.12, 0.185, 8, UC.gas, 0.25);
      small(W, i * w + 0.5, i * w + 0.54, py - 0.03, py + 0.03, 0, 0.13, 12, UC.iron);
    }
    for (const c of ents) { const rx = (c + 1) * w + 0.2; if (rx < fw.len - 0.4 && !fw.jt[c + 1]) box(W, rx, rx + 0.045, py, S.P + (h.levels - 1) * S.fh + 1.2, 0.13, 0.175, 8, UC.gas, 0.25); }
    if (ents.length) { const rx = Math.min(fw.len - 0.4, 0.35); if (!fw.jt[0]) box(W, rx, rx + 0.05, 0, py, 0.12, 0.17, 8, UC.gas, 0.25); }
  }

  // ---------------- ground-floor extensions
  mute = false;
  for (const e of h.exts) {
    const W = fac[e.side].W, { x0, x1, d } = e, eh = 3.0, wd = x1 - x0, sh = e.shop;
    const F = new THREE.Matrix4().multiplyMatrices(W, _t.makeTranslation(x0, 0, d));
    const LW = new THREE.Matrix4().multiplyMatrices(W, _t.makeTranslation(x0, 0, 0)).multiply(_r.makeRotationY(-Math.PI / 2));
    const RW = new THREE.Matrix4().multiplyMatrices(W, _t.makeTranslation(x1, 0, d)).multiply(_r.makeRotationY(Math.PI / 2));
    const kd = [5, 2, 4, 18][Math.floor(e.q * 4)], t = kd === 4 ? lin(BRICKS[Math.floor(e.q2 * 4)]) : kd === 18 ? lin([[0.25, 0.26, 0.28], [0.62, 0.22, 0.16], [0.70, 0.70, 0.68]][Math.floor(e.q2 * 3)]) : LINS[Math.floor(e.q2 * 6)];
    const m = Math.max(1, Math.round(wd / 2.8)), cw = wd / m, dc = Math.floor(e.q2 * m);
    for (let i = 0; i < m; i++) {
      const x = i * cw;
      if (sh) {
        panel(F, x, -0.4, cw, eh + 0.4, 0.15, kd, [0.22, i === dc ? 0.55 : 0.9, cw - 0.22, 0.4 + 2.35], t, 0);
        quad(F, x + 0.22, i === dc ? 0.15 : 0.5, -0.13, cw - 0.44, i === dc ? 2.2 : 1.85, 6, UC.alu, cw, H(i, 88), 1.0, 3.5, 0.1);
      } else {
        const a = cw / 2 - 0.75;
        panel(F, x, -0.4, cw, eh + 0.4, 0.12, kd, [a, 1.35, a + 1.5, 2.65], t, 1);
        quad(F, x + a, 0.95, -0.1, 1.5, 1.3, 1, UC.pvc, cw, H(i, 89), H(i, 90), 3, 0.9);
        grid(F, x + a - 0.05, 0.9, 0.05, 1.6, 1.4, UC.dark, 6);
      }
    }
    panel(LW, 0, -0.4, d, eh + 0.4, 0, kd, null, t, 0); panel(RW, 0, -0.4, d, eh + 0.4, 0, kd, null, t, 0);
    box(W, x0 - 0.12, x1 + 0.12, eh, eh + 0.1, 0, d + 0.3, 8, sh ? h.accent : h.roofTint, 0.3, 1);
    if (sh) {
      const sw = Math.min(wd - 0.3, 5.6);
      box(F, wd / 2 - sw / 2, wd / 2 + sw / 2, eh - 0.6, eh - 0.02, 0, 0.1, 15, UC.pale, e.q3, 0);
      box(W, x0 - 0.4, x1 + 0.4, -0.3, 0.045, d, d + 1.9, 7, UC.apron);
      box(W, x0 + 0.5, x0 + 1.3, eh + 0.12, eh + 0.67, d - 0.6, d - 0.3, 11, UC.ac, 0.1);
    }
  }

  // ---------------- roof
  mute = thin;
  const hb = (x0, x1, y0, y1, z0, z1, k, t, ru = 0, p = 0) => box(h.H, x0, x1, y0, y1, z0, z1, k, t, ru, p);
  const L2 = h.L / 2, D2 = h.D / 2;
  if (!near) {
    // shadow of the whole block without its detail
    const ins = ser === 's105' ? 1.3 : 0.35;
    hb(-L2 + 0.35, L2 - 0.35, 0.3, wt - 0.05, -D2 + ins, D2 - 0.35, 7, UC.conc);
  }
  const dz = h.wing * 0.03;
  if (!h.slate) hb(-L2 + 0.1, L2 - 0.1, wt - 0.2, wt + 0.1 + dz, -D2 + 0.1, D2 - 0.1, 9, UC.deck);
  const lift = ser !== 'p464' && ser !== 'brick' && h.levels >= 8;
  for (const c of ents) {
    const x = -L2 + (c + 0.5) * fac[0].w, z1 = D2 - 1.6;
    if (h.slate) { hb(x - 0.35, x + 0.35, wt + 0.4, wt + 2.9, -0.9, -0.3, 4, h.tint); hb(x - 0.42, x + 0.42, wt + 2.9, wt + 2.98, -0.97, -0.23, 10, UC.tin, 0.5); continue; }
    const tall = lift ? 3.4 : 2.1, z0 = z1 - (lift ? 5 : 2.6);
    hb(x - 1.4, x + 1.4, wt, wt + tall, z0, z1, wall === 4 ? 4 : 1, h.tint);
    hb(x - 1.5, x + 1.5, wt + tall, wt + tall + 0.08, z0 - 0.1, z1 + 0.1, 10, UC.tin, 0.6);
    for (const k of [-1, 1]) { hb(x + k * 3.2 - 0.35, x + k * 3.2 + 0.35, wt, wt + S.parapet + 0.6, -D2 * 0.45 - 0.45, -D2 * 0.45 + 0.45, wall === 4 ? 4 : 7, h.tint); hb(x + k * 3.2 - 0.42, x + k * 3.2 + 0.42, wt + S.parapet + 0.6, wt + S.parapet + 0.67, -D2 * 0.45 - 0.52, -D2 * 0.45 + 0.52, 10, UC.tin, 0.6); }
    const na = 1 + Math.floor(H(c, 80) * 2);
    for (let a = 0; a < na; a++) {
      const ax = x + (H(c, a, 81) - 0.5) * 6, az = (H(c, a, 82) - 0.5) * (h.D - 3), hh = S.parapet + 1.8 + H(c, a, 83) * 2;
      hb(ax - 0.025, ax + 0.025, wt, wt + hh, az - 0.025, az + 0.025, 12, UC.iron, 0.8);
      for (let k = 0; k < 3; k++) small(h.H, ax - 0.45 + k * 0.1, ax + 0.45 - k * 0.1, wt + hh - 0.25 - k * 0.32, wt + hh - 0.23 - k * 0.32, az - 0.012, az + 0.012, 12, UC.iron, 0.6);
    }
  }
  return { an, panels: fullP.pack(), lite: lite.pack(), flat: flat.pack(), boxes: boxes.pack(), fine: fine.pack(), bars: bars.pack(), glass: glass.pack(), dishes: dishes.pack(), kit: K && Object.fromEntries(Object.entries(K).map(([k, a]) => [k, a.pack()])) };
}

// far quads; the shader repeats the sections, balcony columns and paint scheme from the packed numbers
function genFarUp(h, out) {
  const S = h.S, T = UP_FAR[h.series], q8 = (v) => Math.round(Math.min(1, Math.max(0, v)) * 31);
  const acc = q8(h.soft[0]) * 1024 + q8(h.soft[1]) * 32 + q8(h.soft[2]);
  const topY = h.slate ? h.wallTop : h.wallTop + S.parapet + 0.05;
  for (const fw of facades(h)) {
    const { n, w, ns, off } = upCells(fw.len, S), long = fw.side < 2;
    const mask = fw.side === 0 ? h.mask0 : fw.side === 1 ? h.mask1 : 0;
    const flags = (fw.side === 0 ? 1 : 0) + (fw.side === 1 ? 2 : 0) + (long ? 0 : h.endWin ? 16 : 4) + (!long && h.wrap ? 32 : 0) + (fw.side === 1 && h.rec.shops ? 64 : 0);
    _m.multiplyMatrices(fw.W, _t.makeTranslation(0, -0.6, 0)).multiply(_s.makeScale(fw.len, topY + 0.6, 1));
    const hx0 = w / 2 - S.win[0] / 2;
    out.push(_m, [w, S.fh, S.P + 0.6, h.levels + 32 * n], [hx0, S.sill, hx0 + S.win[0], S.sill + S.win[1]],
      [T, h.seed, flags, off + 8 * (mask + 16 * h.scheme) + 1024 * ns], [h.tint[0], h.tint[1], h.tint[2], acc]);
  }
  if (!h.slate) {
    _m.multiplyMatrices(h.H, _t.makeTranslation(-h.L / 2, h.wallTop + 0.12 + h.wing * 0.03, h.D / 2)).multiply(_r.makeRotationX(-Math.PI / 2)).multiply(_s.makeScale(h.L, h.D, 1));
    out.push(_m, [h.L, h.D, 0, 0], [0, 0, 0, 0], [T, h.seed, 8, 0], [0.05, 0.05, 0.05, 0]);
  }
}

// ---------------------------------------------------------------- once the city is known: sides, shops, extensions

// strips of free ground under the windows for front gardens, and where the porches are
function gardensOf(h, free) {
  h.gardens = []; h.porches = [];
  const id = h.rec.id, fac = facades(h);
  for (const side of [0, 1]) {
    const fw = fac[side], e = fw.W.elements, { n, w, ns, off } = upCells(fw.len, h.S), P = (x, z) => [e[12] + e[0] * x + e[8] * z, e[14] + e[2] * x + e[10] * z], cut = [];
    for (let i = 0; i < n; i++) {
      const jt = jointOf(h, fw.W, i * w, w), m = (i + 0.5) * w;
      if (side === 0 && upCol(i, n, ns, off, 0) === 1 && !jt) { cut.push([m - 3.5, m + 4.1]); h.porches.push(P(m, 3.4)); }
      else if (jt || h.shopCells.has(side * 1000 + i) || (side === 1 && h.rec.shops)) cut.push([m - w / 2 - 0.4, m + w / 2 + 0.4]);
    }
    if (side === 1) { if (h.lane < 14) continue; for (const x of h.exts) cut.push([x.x0 - 1, x.x1 + 2.2]); }
    cut.sort((a, b) => a[0] - b[0]); cut.push([fw.len - 0.4, 1e9]);
    for (let a = 0.4, k = 0; k < cut.length; k++) {
      const b = cut[k][0];
      for (let x0 = a, m = Math.max(1, Math.round((b - a) / 7)), L = (b - a) / m, j = 0; b - a > 1.8 && j < m; j++, x0 += L) {
        const g0 = x0 + 0.12, g1 = x0 + L - 0.12;
        if (hashN(id, side, k, j, 98) > 0.82) continue;
        for (const z of hashN(id, side, 99) < 0.5 ? [3.1, 2.2] : [2.4, 1.9]) {
          let ok = true;
          for (let x = g0; ok && x <= g1 + 0.1; x += Math.max(1.2, (g1 - g0) / 4)) ok = free(h.rec.outer, ...P(Math.min(x, g1), z + 0.2));
          if (ok) { h.gardens.push({ side, x0: g0, x1: g1, z0: 1.0, z1: z }); break; }
        }
      }
      a = Math.max(a, cut[k][1]);
    }
  }
  return h.gardens.length;
}

function planUp(houses, d, physics) {
  const C = 24, hash = (pts, get) => {
    const m = new Map();
    for (const p of pts) { const [x, z] = get(p), k = Math.floor(x / C) * 10007 + Math.floor(z / C); const a = m.get(k); if (a) a.push([x, z]); else m.set(k, [[x, z]]); }
    return m;
  };
  const near = (m, x, z, r) => {
    let best = r * r;
    for (let i = Math.floor((x - r) / C); i <= Math.floor((x + r) / C); i++) for (let j = Math.floor((z - r) / C); j <= Math.floor((z + r) / C); j++) {
      const a = m.get(i * 10007 + j);
      if (a) for (const p of a) best = Math.min(best, (p[0] - x) ** 2 + (p[1] - z) ** 2);
    }
    return Math.sqrt(best);
  };
  const along = (lines, step) => {
    const o = [];
    for (const l of lines) for (let i = 1; i < l.length; i++) {
      const [ax, az] = l[i - 1], [bx, bz] = l[i], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / step));
      for (let k = 0; k < n; k++) o.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n]);
    }
    return o;
  };
  const id2 = (p) => p;
  const lanes = hash(along(d.lanes.map((l) => l.pts), 6), id2), walk = hash(along(d.ped_paths, 2.5), id2);
  const trees = hash(d.trees, id2), cars = hash([...d.parked, ...(d.lots || []).flatMap((l) => l.bays.map(([t]) => [l.x + Math.cos(l.yaw) * t, l.z - Math.sin(l.yaw) * t]))], id2);
  const ways = hash(along(d.ways || [], 2.5), id2);
  const fences = hash(along((d.fences || []).map((f) => [[f[0], f[1]], [f[2], f[3]]]), 2), id2);
  const signs = hash(Object.values(d.tiles || {}).flatMap((t) => t.signs || []), id2);
  const signW = new Map(Object.values(d.tiles || {}).flatMap((t) => t.signs || []).map((s) => [`${s[0]},${s[1]}`, s[4]]));
  const free = (own, x, z) => {
    if (near(lanes, x, z, 6) < 6 || near(walk, x, z, 1.7) < 1.7 || near(ways, x, z, 4) < 4 || near(trees, x, z, 1.5) < 1.5 || near(cars, x, z, 2.6) < 2.6 || near(fences, x, z, 1.2) < 1.2) return false;
    for (const i of physics._queryGrid(physics._polyGrid, x, z, x, z)) { const p = physics.polys[i]; if (p.ring !== own && pointIn(p.ring, x, z)) return false; }
    return true;
  };
  let ext = 0, shopC = 0, gard = 0;
  const row = (h) => { if (h.kind === 'elit' || (h.kind === 'p105' && !h.series && h.seed < 0.6)) { const { len, W: { elements: m } } = facades(h)[1]; frontWall({ x: m[12], z: m[14], nx: m[8], nz: m[10], L: len, H: 4.28, P: 0.15, kind: 'new', id: Number(h.id) % 9973, fill: true }); } };
  for (const h of houses) {
    if (!h.up) { row(h); continue; }
    const c = h.cos, s = h.sin;
    // side 1 (balconies, shops) to the nearest street, entrances to the yard
    const D = [1, -1].map((k) => {
      let m = 70;
      for (const t of [-0.35, 0, 0.35]) m = Math.min(m, near(lanes, h.cx + c * h.L * t - s * k * (h.D / 2 + 2), h.cz + s * h.L * t + c * k * (h.D / 2 + 2), 70));
      return m;
    });                                                       // D[0]: the +z side of the unflipped frame
    let flip = h.flip0;
    if (Math.abs(D[0] - D[1]) > 4) flip = D[0] < D[1];
    else if (h.mates.length) { const o = h.rec.ctr; flip = (o[0] - h.cx) * -s + (o[1] - h.cz) * c < 0; }
    h.H.makeTranslation(h.cx, h.y0, h.cz).multiply(_r.makeRotationY(-(h.o.ang + (flip ? Math.PI : 0))));
    h.lane = Math.min(D[0], D[1]);
    if (!h.series) { row(h); continue; }
    // sign boards of uptown.js hang on some of these walls: a shop window under each
    const S = h.S, fac = facades(h), taken = new Set();
    for (const { side, len, W: { elements: e } } of fac) {
      const { n, w } = upCells(len, S);
      for (let i = 0; i < n; i++) {
      const p = [e[12] + e[0] * (i + 0.5) * w, e[14] + e[2] * (i + 0.5) * w];
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const q of signs.get((Math.floor(p[0] / C) + a) * 10007 + Math.floor(p[1] / C) + b) || []) {
        const lx = (q[0] - e[12]) * e[0] + (q[1] - e[14]) * e[2], lz = (q[0] - e[12]) * e[8] + (q[1] - e[14]) * e[10], sw = signW.get(`${q[0]},${q[1]}`) || 3;
        if (Math.abs(lz) < 0.9 && Math.abs(lx - (i + 0.5) * w) < (sw + w) / 2 - 0.3) { h.shopCells.add(side * 1000 + i); if (side === 1) taken.add(i); }
      }
      }
    }
    shopC += h.shopCells.size;
    if (FX_CFG.details) h.det = 1;
    // the shops themselves: shopFronts.js, one wall for every run of shop cells
    for (const { side, len, W: { elements: m } } of fac) {
      const { n, w, ns, off } = upCells(len, S), shop = (i) => i < n && !(side === 0 && upCol(i, n, ns, off, 0) === 1) && !jointOf(h, fac[side].W, i * w, w) && ((side === 1 && h.rec.shops) || h.shopCells.has(side * 1000 + i));
      for (let i = 0; i < n; i++) if (shop(i)) { let j = i; while (shop(j + 1)) j++; frontWall({ x: m[12] + m[0] * i * w, z: m[14] + m[2] * i * w, nx: m[8], nz: m[10], L: (j + 1 - i) * w, H: 4.25, P: S.P - 0.15, kind: 'old', id: h.rec.id + side + i * 7, fill: true }); i = j; }
    }
    const W = fac[1].W, e = W.elements, { n, w } = upCells(fac[1].len, S);
    const P = (x, z) => [e[12] + e[0] * x + e[8] * z, e[14] + e[2] * x + e[10] * z];
    if (h.rec.shops) continue;
    const street = h.lane < 42, id = h.rec.id + h.wing * 13;
    const want = street ? (hashN(id, 91) < 0.6 ? 1 + Math.floor(n / 14) : 0) : hashN(id, 91) < 0.3 ? 1 : 0;
    for (let k = 0; k < want; k++) {
      const m = street ? 2 + Math.floor(hashN(id, k, 92) * 3) : 1 + Math.floor(hashN(id, k, 92) * 2), dd = street ? 3 + hashN(id, k, 93) * 2 : 2.2 + hashN(id, k, 93);
      const i0 = Math.floor(hashN(id, k, 94) * Math.max(1, n - m));
      let done = false;
      for (let t = 0; t < n && !done; t += 2) for (const mm of [m, Math.max(1, m - 1)]) {
        const i = (i0 + t) % n;
        if (i + mm > n) continue;
        let ok = true;
        for (let q = i; q < i + mm && ok; q++) if (taken.has(q) || taken.has(q - 1) || taken.has(q + 1) || jointOf(h, W, q * w, w)) ok = false;
        const x0 = i * w + 0.1, x1 = (i + mm) * w - 0.1;
        for (let x = x0 - 0.6; ok && x < x1 + 1.9; x += 1.5) for (let z = 0.8; z < dd + 2.6; z += 1.4) if (!free(h.rec.outer, ...P(Math.min(x, x1 + 0.6), z))) { ok = false; break; }
        if (!ok) continue;
        h.exts.push({ side: 1, x0, x1, d: dd, shop: street, q: hashN(id, k, 95), q2: hashN(id, k, 96), q3: hashN(id, k, 97) });
        for (let q = i; q < i + mm; q++) taken.add(q);
        if (street) { const a = P(x0, dd); frontWall({ x: a[0], z: a[1], nx: e[8], nz: e[10], L: x1 - x0, H: 2.98, P: 0.15, kind: 'ext', id: h.rec.id + i, fill: true }); }
        physics.addBuildingPoly([P(x0, -0.2), P(x1, -0.2), P(x1, dd), P(x0, dd)], 0, 3.1);
        ext++; done = true;
        break;
      }
    }
  }
  if (FX_CFG.details) for (const h of houses) if (h.series) gard += gardensOf(h, free);
  return { ext, shopCells: shopC, gardens: gard, free };
}

// ---------------------------------------------------------------- painted ends and house numbers (one draw, every distance)

const ART = { tex: null, glyph: {} };
function makeArtAtlas() {
  if (ART.tex || typeof document === 'undefined') return ART.tex;
  const cv = document.createElement('canvas'); cv.width = cv.height = 2048;
  const g = cv.getContext('2d');
  const RED = '#9c3a2c', OCH = '#c9973c', BLU = '#3f6c8f', GRN = '#4f7a55', CRM = '#e6dcc2', DRK = '#3b3431', SKY = '#8fb4c4';
  const P = (c, pts, close = true) => { g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); if (close) g.closePath(); g.fillStyle = c; g.fill(); };
  const disc = (c, x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = c; g.fill(); };
  // kochkor muyuz, the ram's horn curl of felt carpets
  const horn = (c, x, y, s, rot = 0) => {
    g.save(); g.translate(x, y); g.rotate(rot); g.scale(s, s); g.strokeStyle = c; g.lineWidth = 0.2; g.lineCap = 'round';
    for (const m of [-1, 1]) { g.beginPath(); g.moveTo(0, 0.9); g.lineTo(0, 0); g.bezierCurveTo(0, -0.9, m * 1.0, -0.95, m * 0.95, -0.2); g.bezierCurveTo(m * 0.9, 0.3, m * 0.35, 0.2, m * 0.45, -0.2); g.stroke(); }
    g.restore();
  };
  const tile = (i, fn) => { g.save(); g.beginPath(); g.rect((i % 4) * 512 + 4, Math.floor(i / 4) * 512 + 4, 504, 504); g.clip(); g.translate((i % 4) * 512 + 256, Math.floor(i / 4) * 512 + 256); fn(); g.restore(); };
  const peaks = (y, c1, c2) => { P(c1, [[-240, y], [-150, y - 130], [-90, y - 70], [10, y - 210], [90, y - 90], [150, y - 150], [240, y]]); P(c2, [[-36, y - 146], [10, y - 210], [48, y - 152], [22, y - 160], [6, y - 138], [-12, y - 160]]); };
  const yurt = (x, y, s) => { P(CRM, [[x - s, y], [x - s, y - s * 0.6], [x - s * 0.35, y - s * 1.15], [x + s * 0.35, y - s * 1.15], [x + s, y - s * 0.6], [x + s, y]]); P(RED, [[x - s, y - s * 0.6], [x + s, y - s * 0.6], [x + s, y - s * 0.48], [x - s, y - s * 0.48]]); P(RED, [[x - s * 0.2, y], [x - s * 0.2, y - s * 0.45], [x + s * 0.2, y - s * 0.45], [x + s * 0.2, y]]); };
  tile(0, () => { P(RED, [[0, -240], [240, 0], [0, 240], [-240, 0]]); P(CRM, [[0, -205], [205, 0], [0, 205], [-205, 0]]); P(RED, [[0, -180], [180, 0], [0, 180], [-180, 0]]); for (let k = 0; k < 4; k++) horn(OCH, Math.sin(k * Math.PI / 2) * 95, -Math.cos(k * Math.PI / 2) * 95, 58, k * Math.PI / 2); disc(OCH, 0, 0, 24); });
  tile(1, () => { disc(SKY, 0, 0, 240); disc(OCH, 90, -110, 52); peaks(110, BLU, CRM); P(GRN, [[-240, 100], [240, 100], [240, 240], [-240, 240]]); yurt(-60, 170, 62); yurt(100, 150, 42); });
  tile(2, () => { for (let k = 0; k < 40; k++) { const a = (k * Math.PI) / 20; P(OCH, [[Math.cos(a - 0.05) * 150, Math.sin(a - 0.05) * 150], [Math.cos(a) * 236, Math.sin(a) * 236], [Math.cos(a + 0.05) * 150, Math.sin(a + 0.05) * 150]]); } disc(RED, 0, 0, 150); g.strokeStyle = OCH; g.lineWidth = 13; g.beginPath(); g.arc(0, 0, 112, 0, 7); g.stroke(); for (const s of [-1, 1]) for (const o of [-26, 0, 26]) { g.beginPath(); g.moveTo(-88, s * -88 + o * 0.9); g.quadraticCurveTo(0, o * 1.4, 88, s * 88 + o * 0.9); g.stroke(); } });
  tile(3, () => {
    disc(OCH, 0, 0, 215); g.save(); g.beginPath(); g.arc(0, 0, 215, 0, 7); g.clip(); g.translate(0, 80); peaks(140, BLU, CRM); P(BLU, [[-240, 138], [240, 138], [240, 260], [-240, 260]]); g.restore();
    g.save(); g.translate(0, -70); g.fillStyle = DRK;                       // soaring eagle: fingered wings, fan tail
    for (const m of [-1, 1]) {
      g.beginPath(); g.moveTo(0, -26); g.bezierCurveTo(m * 60, -74, m * 130, -84, m * 236, -62);
      for (let k = 0; k < 5; k++) { g.lineTo(m * (196 - k * 26), -40 + k * 9); g.lineTo(m * (206 - k * 30), -22 + k * 11); }
      g.lineTo(m * 22, 34); g.lineTo(0, 40); g.fill();
    }
    P(DRK, [[-20, 26], [20, 26], [44, 92], [15, 84], [0, 98], [-15, 84], [-44, 92]]); disc(DRK, 0, -30, 19); P(OCH, [[-6, -46], [6, -46], [0, -62]]);
    g.restore();
  });
  tile(4, () => { for (const [x, y, s] of [[-110, -60, 78], [70, -110, 92], [120, 50, 60], [-30, 60, 66]]) { g.strokeStyle = GRN; g.lineWidth = 12; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x * 0.4, y + 130, 0, 240); g.stroke(); for (let k = 0; k < 5; k++) disc(RED, x + Math.cos(k * 1.257) * s * 0.42, y + Math.sin(k * 1.257) * s * 0.42, s * 0.5); disc(DRK, x, y, s * 0.24); } });
  tile(5, () => { g.strokeStyle = CRM; g.lineWidth = 12; for (let k = 0; k < 3; k++) { g.save(); g.rotate((k * Math.PI) / 3); g.beginPath(); g.ellipse(0, 0, 225, 78, 0, 0, 7); g.stroke(); g.restore(); } disc(RED, 0, 0, 46); disc(BLU, 194, -40, 22); disc(OCH, -120, -140, 22); disc(BLU, -70, 180, 22); });
  tile(6, () => { P(BLU, [[-240, -240], [240, -240], [240, 240], [-240, 240]]); disc(OCH, 0, -20, 130); g.fillStyle = CRM; g.beginPath(); g.moveTo(-150, 40); g.bezierCurveTo(-60, 60, -40, -40, 20, -150); g.bezierCurveTo(50, -60, 60, -30, 130, -60); g.lineTo(170, -44); g.bezierCurveTo(130, 60, 40, 110, -40, 90); g.lineTo(-130, 120); g.closePath(); g.fill(); g.strokeStyle = GRN; g.lineWidth = 12; g.beginPath(); g.moveTo(160, -30); g.quadraticCurveTo(170, 60, 120, 150); g.stroke(); });
  tile(7, () => { g.strokeStyle = GRN; g.lineWidth = 26; g.beginPath(); g.moveTo(0, 240); g.lineTo(0, -180); g.stroke(); for (let k = 0; k < 4; k++) horn(k % 2 ? OCH : RED, 0, 120 - k * 95, 100 - k * 14); disc(OCH, 0, -190, 34); });
  // borders that repeat upwards on the ends of nine-storey blocks
  tile(8, () => { P(RED, [[-256, -256], [256, -256], [256, 256], [-256, 256]]); for (const y of [-128, 128]) { horn(CRM, 0, y + 20, 88); horn(OCH, -190, y, 46, Math.PI / 2); horn(OCH, 190, y, 46, -Math.PI / 2); } });
  tile(9, () => { for (let k = -2; k < 2; k++) { P(BLU, [[0, k * 128], [250, k * 128 + 64], [0, k * 128 + 128], [-250, k * 128 + 64]]); P(CRM, [[0, k * 128 + 26], [150, k * 128 + 64], [0, k * 128 + 102], [-150, k * 128 + 64]]); P(OCH, [[0, k * 128 + 44], [80, k * 128 + 64], [0, k * 128 + 84], [-80, k * 128 + 64]]); } });
  tile(10, () => { P(GRN, [[-256, -256], [256, -256], [256, 256], [-256, 256]]); for (const y of [-170, 0, 170]) { P(CRM, [[-230, y + 60], [-150, y - 60], [-70, y + 60], [0, y - 60], [70, y + 60], [150, y - 60], [230, y + 60], [150, y - 20], [70, y + 84], [0, y - 20], [-70, y + 84], [-150, y - 20]]); } });
  tile(11, () => { P(OCH, [[-256, -256], [256, -256], [256, 256], [-256, 256]]); for (let y = -192; y < 256; y += 128) for (let x = -192; x < 256; x += 128) { P(RED, [[x, y - 56], [x + 56, y], [x, y + 56], [x - 56, y]]); disc(CRM, x, y, 18); } });
  g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  [...'0123456789абвг/'].forEach((ch, i) => { const x = (i % 15) * 128; g.font = 'bold 190px "DejaVu Sans", Arial, sans-serif'; g.fillText(ch, x + 64, 1644, 120); ART.glyph[ch] = [x / 2048, 1540 / 2048, 128 / 2048, 208 / 2048]; });
  g.font = 'bold 150px "DejaVu Sans", Arial, sans-serif'; g.fillText('мкр', 192, 1880, 370); ART.glyph.m = [0, 1780 / 2048, 384 / 2048, 208 / 2048];
  g.font = 'bold 108px "DejaVu Sans", Arial, sans-serif';
  [['Асанбай', 390], ['Восток-5', 940], ['Кок-Жар', 1500]].forEach(([w, x]) => { g.fillText(w, x + 270, 1880, 520); ART.glyph[w] = [x / 2048, 1780 / 2048, 540 / 2048, 208 / 2048]; });
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.flipY = false;
  t.onUpdate = () => { t.onUpdate = null; cv.width = cv.height = 1; };      // the GPU has it: 16 MB back
  return (ART.tex = t);
}

function buildArt(houses, holder, shared) {
  const tex = makeArtAtlas();
  if (!tex) return 0;
  const mat = [], rect = [], tint = [];
  const put = (W, x, y, w, hh, r, c) => {
    _m.multiplyMatrices(W, _t.makeTranslation(x, y, 0.03)).multiply(_s.makeScale(w, hh, 1));
    mat.push(..._m.elements); rect.push(r[0], r[1] + r[3], r[2], -r[3]); tint.push(...c);
  };
  const T = (i) => [(i % 4) / 4 + 0.003, Math.floor(i / 4) / 4 + 0.003, 0.244, 0.244];
  const write = (W, x, y, size, str, c) => { for (const ch of str) { const g = ART.glyph[ch]; if (!g) continue; const w = (size * g[2]) / g[3]; put(W, x, y, w * 1.0, size, g, c); x += w * 0.96; } return x; };
  for (const h of houses) {
    if (!h.series) continue;
    const id = h.rec.id, nm = /^\s*(\d+[абвг]?(\/\d+)?)\s*$/.exec(String(h.rec.name || '').toLowerCase());
    const no = nm ? nm[1] : `${1 + Math.floor(hashN(id, 100) * 78)}${hashN(id, 101) < 0.14 ? 'а' : ''}`;
    const fac = facades(h), big = h.levels > 6, dark = h.series === 'brick' && h.tint[1] < 0.25 ? [0.85, 0.84, 0.8] : hashN(id, 102) < 0.5 ? [0.06, 0.10, 0.20] : [0.28, 0.05, 0.04];
    // plate at the corner of the yard side
    if (!inMate(h, fac[0].W, 0.5, 0.3)) write(fac[0].W, 0.45, h.floorY(1) - 0.95, 0.42, no, dark);
    if (h.endWin) continue;
    for (const s of [2, 3]) {
      const fw = fac[s], W = fw.W, D = fw.len, clear = [0.1, 0.5, 0.9].every((t) => !inMate(h, W, t * D, 0.3) && !inMate(h, W, t * D, 4));
      if (!clear || D < 7) continue;
      const sz = big ? 1.7 : 1.15, y = h.wallTop - sz - 0.7;
      const nx = s === 2 ? D - 0.8 - no.length * sz * 0.6 : 0.7;      // on the street corner of the wall
      if (hashN(id, s, 103) < 0.75) {
        write(W, Math.max(0.4, nx), y, sz, no, dark);
        if (h.q.label && hashN(id, 104) < 0.6) {
          const hs = sz * 0.62, yy = y - sz * 0.75, G = ART.glyph[h.q.label.length > 2 ? h.q.label : 'm'], gw = (hs * G[2]) / G[3];
          let x = Math.max(0.4, Math.min(nx, D - gw - 0.5 - (h.q.label.length > 2 ? 0 : h.q.label.length * hs * 0.6)));
          if (h.q.label.length <= 2) x = write(W, x, yy, hs, h.q.label, dark) + 0.1;
          put(W, x, yy, gw, hs, G, dark);
        }
      }
      const a = hashN(id, s, 105);
      if (h.wrap || h.series === 'brick' || a > (h.q.ends || 0.42) * 0.35) continue;
      const pick8 = (h.q.art + Math.floor(hashN(id, s, 106) * 5)) % 8, one = [0.60, 0.58, 0.56];
      if (big && hashN(id, s, 108) < 0.45) {                                     // ornament column up the middle of the wall
        const bw = 2.6, n = Math.floor((h.wallTop - h.S.P - 3.4) / bw), i = 8 + (h.q.art + Math.floor(a * 40)) % 4;
        for (let k = 0; k < n; k++) put(W, D / 2 - bw / 2, h.S.P + 0.6 + k * bw, bw, bw, T(i), one);
      } else {
        const m = Math.min(D - 2.6, big ? 9 : 6.8);
        put(W, D / 2 - m / 2, big ? h.wallTop - sz - 3 - m : Math.max(h.S.P + 1.2, h.wallTop - sz * 1.7 - 1.5 - m), m, m, T(pick8), one);
      }
    }
  }
  const n = tint.length / 3;
  if (!n) return 0;
  const geo = quadGeometry();
  geo.setAttribute('aRect', new THREE.InstancedBufferAttribute(new Float32Array(rect), 4));
  geo.setAttribute('aCol', new THREE.InstancedBufferAttribute(new Float32Array(tint), 3));
  const m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  m.customProgramCacheKey = () => 'sov-art';
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aRect;\nattribute vec3 aCol;\nvarying vec3 vCol;\nvarying vec2 vAw;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = aRect.xy + uv * aRect.zw;\nvCol = aCol;\n{ vec3 q = (instanceMatrix * vec4(position, 1.0)).xyz; vec3 a = normalize(instanceMatrix[0].xyz); vAw = vec2(dot(q.xz, a.xz) + a.x * 31.0, q.y); }');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${NOISE_GLSL}\nvarying vec3 vCol;\nvarying vec2 vAw;`)
      .replace('#include <map_fragment>', `#include <map_fragment>
  diffuseColor.rgb *= vCol * (0.82 + 0.25 * vnoise(vAw * 0.7));
  diffuseColor.a *= 0.9 * smoothstep(0.235, 0.27, fbm(vAw * 2.6));`);
  };
  const mesh = new THREE.InstancedMesh(geo, m, n);
  mesh.instanceMatrix.array.set(mat);
  mesh.name = 'SovArt';
  mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  holder.add(mesh);
  return n;
}

// ---------------------------------------------------------------- geometries

function panelGeometry() {
  const slice = [], off = [], nrm = [], pos = [], idx = [];
  let v = 0;
  const quad = (vs, n) => {
    for (const q of vs) { slice.push(q[0], q[1], q[2], q[3]); off.push(q[4] || 0, q[5] || 0, q[6] || 0); nrm.push(n[0], n[1], n[2]); pos.push(q[0], q[1], -q[2]); }
    idx.push(v, v + 1, v + 2, v, v + 2, v + 3); v += 4;
  };
  for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
    if (i === 1 && j === 1) continue;
    quad([[i, j, 0, 0], [i + 1, j, 0, 0], [i + 1, j + 1, 0, 0], [i, j + 1, 0, 0]], [0, 0, 1]);
  }
  quad([[1, 1, 0, 1], [1, 1, 1, 1], [1, 2, 1, 1], [1, 2, 0, 1]], [1, 0, 0]);    // left reveal
  quad([[2, 1, 1, 1], [2, 1, 0, 1], [2, 2, 0, 1], [2, 2, 1, 1]], [-1, 0, 0]);   // right reveal
  quad([[1, 1, 0, 1], [2, 1, 0, 1], [2, 1, 1, 1], [1, 1, 1, 1]], [0, 1, 0]);    // reveal bottom
  quad([[1, 2, 1, 1], [2, 2, 1, 1], [2, 2, 0, 1], [1, 2, 0, 1]], [0, -1, 0]);   // reveal top
  quad([[1, 1, 1, 3], [2, 1, 1, 3], [2, 2, 1, 3], [1, 2, 1, 3]], [0, 0, 1]);    // back cap
  // tin sill: x hole +-0.05, y [-0.05, 0] under the hole, z [0, 0.07]
  const e = 0.06, sd = 0.11, sh = -0.06;
  quad([[1, 1, 0, 2, -e, 0, sd], [2, 1, 0, 2, e, 0, sd], [2, 1, 0, 2, e, 0, 0], [1, 1, 0, 2, -e, 0, 0]], [0, 1, 0]);
  quad([[1, 1, 0, 2, -e, sh, sd], [2, 1, 0, 2, e, sh, sd], [2, 1, 0, 2, e, 0, sd], [1, 1, 0, 2, -e, 0, sd]], [0, 0, 1]);
  quad([[1, 1, 0, 2, -e, sh, 0], [2, 1, 0, 2, e, sh, 0], [2, 1, 0, 2, e, sh, sd], [1, 1, 0, 2, -e, sh, sd]], [0, -1, 0]);
  quad([[1, 1, 0, 2, -e, sh, 0], [1, 1, 0, 2, -e, sh, sd], [1, 1, 0, 2, -e, 0, sd], [1, 1, 0, 2, -e, 0, 0]], [-1, 0, 0]);
  quad([[2, 1, 0, 2, e, sh, sd], [2, 1, 0, 2, e, sh, 0], [2, 1, 0, 2, e, 0, 0], [2, 1, 0, 2, e, 0, sd]], [1, 0, 0]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('aSlice', new THREE.Float32BufferAttribute(slice, 4));
  g.setAttribute('aOff', new THREE.Float32BufferAttribute(off, 3));
  g.setIndex(idx);
  return g;
}

// the same module for the upper city's second tier: front ring and reveals, 16 triangles; and a plain wall panel, 2
function panelLiteGeometry(blank) {
  const slice = [], nrm = [], pos = [], idx = [];
  const quad = (vs, n) => { const v = pos.length / 3; for (const q of vs) { slice.push(...q); nrm.push(...n); pos.push(q[0], q[1], -q[2]); } idx.push(v, v + 1, v + 2, v, v + 2, v + 3); };
  if (blank) quad([[0, 0, 0, 0], [3, 0, 0, 0], [3, 3, 0, 0], [0, 3, 0, 0]], [0, 0, 1]);
  else {
    const O = [[0, 0], [3, 0], [3, 3], [0, 3]], I = [[1, 1], [2, 1], [2, 2], [1, 2]], N = [[0, 1, 0], [-1, 0, 0], [0, -1, 0], [1, 0, 0]];
    for (let k = 0; k < 4; k++) {
      const a = O[k], b = O[(k + 1) % 4], c = I[(k + 1) % 4], d = I[k];
      quad([[...a, 0, 0], [...b, 0, 0], [...c, 0, 0], [...d, 0, 0]], [0, 0, 1]);
      quad([[...d, 0, 1], [...c, 0, 1], [...c, 1, 1], [...d, 1, 1]], N[k]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('aSlice', new THREE.Float32BufferAttribute(slice, 4));
  g.setAttribute('aOff', new THREE.Float32BufferAttribute(new Float32Array(pos.length), 3));
  g.setIndex(idx);
  return g;
}

// satellite dish on a wall bracket, facing +z, mount at the origin
function dishGeometry() {
  const cap = new THREE.SphereGeometry(0.34, 14, 3, 0, Math.PI * 2, 0, 0.55);
  cap.scale(1, 0.35, 1);
  cap.rotateX(Math.PI / 2 - 0.35);
  cap.translate(0, 0.05, 0.36);
  const arm = new THREE.BoxGeometry(0.04, 0.04, 0.36); arm.translate(0, 0, 0.18);
  const lnbArm = new THREE.BoxGeometry(0.02, 0.02, 0.42); lnbArm.rotateX(0.5); lnbArm.translate(0, -0.08, 0.52);
  const lnb = new THREE.BoxGeometry(0.06, 0.06, 0.1); lnb.translate(0, -0.18, 0.7);
  const plate = new THREE.BoxGeometry(0.12, 0.16, 0.02); plate.translate(0, 0, 0.01);
  const gs = [cap, arm, lnbArm, lnb, plate].map((g) => { const n = g.index ? g.toNonIndexed() : g; n.deleteAttribute('uv'); return n; });
  return mergeGeometries(gs);
}

// shop signs of the yards: Russian and Kyrgyz, the way small shops in Bishkek name themselves
const SIGN_NAMES = [
  ['Продукты', '#c8231c', '#fff'], ['Аптека', '#1f8a3c', '#fff'], ['Дүкөн', '#1d4f9c', '#fff'], ['Оптика', '#f2f2ee', '#1b3e8a'],
  ['Дарыкана', '#18884a', '#fff'], ['Азык-түлүк', '#e9b410', '#2a1a0a'], ['Обмен валют', '#1a1a1c', '#f5c518'], ['Шаурма', '#d2561a', '#fff'],
  ['Ремонт телефонов', '#f2f2ee', '#c8231c'], ['Цветы', '#d23a7a', '#fff'], ['Стоматология', '#2a7bc0', '#fff'], ['Пекарня', '#7a4a22', '#f4e2c0'],
  ['Канцтовары', '#2f6db0', '#fff'], ['Ломбард', '#f5c518', '#1a1a1c'], ['Химчистка', '#3a9ad0', '#fff'], ['Самса', '#e05a12', '#fff'],
  ['Минимаркет', '#c8231c', '#fff'], ['Тигүү ательеси', '#5a2a6a', '#fff'], ['Чач тарач', '#1a1a1c', '#fff'], ['Сүт азыктары', '#2a8ad0', '#fff'],
];
const SIGNS = { tex: null, cols: 2, rows: 10, n: SIGN_NAMES.length };
function makeSignAtlas() {
  if (SIGNS.tex || typeof document === 'undefined') return SIGNS.tex;
  const cw = 1024, ch = 112, c = document.createElement('canvas');
  c.width = cw * SIGNS.cols; c.height = ch * SIGNS.rows;
  const g = c.getContext('2d');
  SIGN_NAMES.forEach(([name, bg, fg], i) => {
    const ox = Math.floor(i / SIGNS.rows) * cw, oy = (i % SIGNS.rows) * ch;
    g.fillStyle = bg; g.fillRect(ox, oy, cw, ch);
    g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(ox, oy + ch - 8, cw, 8);
    g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(ox, oy, cw, 6);
    let fs = 80;
    g.font = `bold ${fs}px "DejaVu Sans", "Noto Sans", Arial, sans-serif`;
    while (g.measureText(name).width > cw - 80 && fs > 40) { fs -= 6; g.font = `bold ${fs}px "DejaVu Sans", "Noto Sans", Arial, sans-serif`; }
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(name.toUpperCase(), ox + cw / 2, oy + ch / 2 + 3);
  });
  const t = new THREE.CanvasTexture(fit(c));
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.generateMipmaps = true;
  t.flipY = false;
  SIGNS.tex = t;
  return t;
}

function quadGeometry() {
  const g = new THREE.PlaneGeometry(1, 1);
  g.translate(0.5, 0.5, 0);
  return g;
}

// ---------------------------------------------------------------- shaders

const WALL_VERT_PARS = /* glsl */ `
attribute vec4 aTint;
attribute vec4 aMisc;
#ifdef SOV_PANEL
attribute vec4 aSlice;
attribute vec3 aOff;
attribute vec4 aDim;
attribute vec4 aHole;
#endif
varying vec3 vLoc;
varying vec4 vDimV;
varying vec4 vHoleV;
varying vec4 vTintV;
varying vec4 vMiscV;
varying vec3 vWPos;
varying vec3 vWN;
varying float vPart;
varying float vKind;
varying float vPanelRnd;
varying vec3 vSize;
`;

const WALL_BEGIN = /* glsl */ `
#ifdef SOV_PANEL
  float bx[4] = float[4](0.0, aHole.x, aHole.z, aDim.x);
  float by[4] = float[4](0.0, aHole.y, aHole.w, aDim.y);
  vec3 transformed = vec3(bx[int(aSlice.x + 0.5)], by[int(aSlice.y + 0.5)], -aSlice.z * aDim.z) + aOff;
  if (aSlice.w > 1.5 && aSlice.w < 2.5 && mod(aMisc.x, 2.0) < 0.5) transformed = vec3(aHole.x, aHole.y, 0.0);
  vLoc = transformed;
  vPart = aSlice.w;
  vKind = aDim.w;
  vDimV = aDim;
  vHoleV = aHole;
  vSize = vec3(aDim.xy, 1.0);
#else
  vec3 transformed = vec3(position);
  vSize = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
#ifdef SOV_BARS
  vLoc = position * vSize;      // a sheet with its corner at the origin
#else
  vLoc = (position + 0.5) * vSize;
#endif
  vPart = 0.0;
  vKind = aMisc.x;
  vDimV = vec4(vSize, 0.0);
  vHoleV = vec4(0.0);
#endif
  vTintV = aTint;
  vMiscV = aMisc;
  vPanelRnd = fract(sin(dot(instanceMatrix[3].xyz, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
  vWPos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
  {
    mat3 im = mat3(instanceMatrix);
    vec3 nn = normal / vec3(dot(im[0], im[0]), dot(im[1], im[1]), dot(im[2], im[2]));
    vWN = normalize(mat3(modelMatrix) * (im * nn));
  }
`;

const WALL_FRAG = /* glsl */ `
float gUp = 0.0;
${NOISE_GLSL}
${MS_PARS}
uniform sampler2D tSigns;
uniform vec3 uSignGrid;
uniform float uNight;
uniform float uSnow;
varying vec3 vLoc;
varying vec4 vDimV;
varying vec4 vHoleV;
varying vec4 vTintV;
varying vec4 vMiscV;
varying vec3 vWPos;
varying vec3 vWN;
varying float vPart;
varying float vKind;
varying float vPanelRnd;
varying vec3 vSize;

float sovLum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

void sovWall(out vec3 alb, out float rough, out float metal, out vec3 nW, out vec3 em) {
  vec3 N = normalize(vWN);
  vec3 T = abs(N.y) < 0.6 ? normalize(cross(vec3(0.0, 1.0, 0.0), N)) : vec3(1.0, 0.0, 0.0);
  vec3 B = abs(N.y) < 0.6 ? vec3(0.0, 1.0, 0.0) : normalize(cross(N, T));
  vec2 fuv = vec2(dot(vWPos, T), dot(vWPos, B));
  int kind = int(vKind + 0.5);
  bool up = false;               // upper city: softer joints, snow
  if (kind >= 64) { kind -= 64; up = true; }
#ifdef SOV_PANEL
  if (vMiscV.x > 3.5) up = true;
#endif
#ifdef SOV_BARS
  {
    float sp = 0.125, px = fwidth(vLoc.x), py = fwidth(vLoc.y);
    float hw = 0.008 + px * 0.35, hy = 0.014 + py * 0.35;
    float keep = step(abs(fract(vLoc.x / sp) - 0.5) * sp, hw);
    if (px > sp * 0.45) keep = step(fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), 0.22);
    keep = max(keep, max(step(vLoc.y, hy * 2.0), step(vSize.y - hy * 2.0, vLoc.y)));
    if (vMiscV.y > 5.5) keep = max(keep, step(abs(vLoc.y - vSize.y * 0.5), hy));
    if (vMiscV.y > 6.5) { vec2 d = vec2(vLoc.x - vSize.x * 0.5, vLoc.y); float r = length(d); keep = max(keep, step(abs(r - vSize.x * 0.34), hy)); }
    if (keep < 0.5) discard;
  }
#endif
  int part = int(vPart + 0.5);
  float seed = vMiscV.z;
  float ground = vMiscV.w;
  float gy = vWPos.y - ground;
  float dirt = vTintV.a;
  if (up) { gUp = 1.0; dirt *= 0.55; }
  vec3 tint = vTintV.rgb;
  vec3 tn = vec3(0.0, 0.0, 1.0);
  float nStr = 0.6;
  alb = tint; rough = 0.92; metal = 0.0; em = vec3(0.0);
  // the baked concrete carries the micro detail, the shader the large-scale story
  vec3 cn = vec3(texture(tMs, vec3(fuv / 2.4, 0.0)).gb * 2.0 - 1.0, 1.0);
  bool aged = false;
  float big = fbm(fuv * vec2(0.18, 0.3) + seed * 17.0);
  float mid = vnoise(fuv * 2.3 + seed * 5.0);

  if (part == 3 && vDimV.z < 0.5) {   // back of a vent / window hole
    alb = vec3(0.025); rough = 1.0;
  } else if (part == 2) {        // galvanized sill, half of them rusty
    float rs = smoothstep(0.45, 0.75, vnoise(fuv * vec2(3.0, 9.0) + seed * 9.0) + vPanelRnd * 0.3);
    alb = mix(vec3(0.52, 0.53, 0.53), vec3(0.30, 0.15, 0.07), rs);
    rough = mix(0.45, 0.85, rs); metal = mix(0.7, 0.1, rs);
  } else if (kind <= 1 || kind == 6 || kind == 7) {
    // concrete: panels, plinth, slabs
    alb = tint * (0.88 + 0.18 * big) * (0.95 + 0.1 * mid);
    msConcrete(alb, tn, fuv, up ? 0.5 : 0.85); aged = true;
    // panel to panel: +-6 % in tone, a little in hue (different batches of the same concrete)
    float pr2 = fract(vPanelRnd * 7.31);
    alb *= (0.90 + 0.19 * vPanelRnd) * vec3(1.0 + 0.04 * (pr2 - 0.5), 1.0, 1.0 - 0.04 * (pr2 - 0.5));
    if (kind == 1) alb *= 0.96 + 0.08 * vnoise(fuv * 14.0);        // pebble-dash of the 105 series
    tn = normalize(vec3(tn.xy * (kind == 1 ? 1.8 : 1.3), 1.0));
    if (kind < 2 && part == 0) msPeel(alb, tn, fuv, up ? dirt - 1.75 : dirt);
    if (kind == 6) {
      // painted plinth with chipped spots showing raw concrete
      float chip = smoothstep(0.66, 0.7, fbm(fuv * 3.1 + seed * 3.0)) * step(0.4, vnoise(fuv * 0.7 + seed));
      alb = mix(alb, vec3(0.30, 0.29, 0.27), chip * 0.8);
    }
    if (kind == 7) {
      alb *= 0.9 + 0.2 * vnoise(fuv * 0.9 + seed); rough = 0.95;
      int pat7 = int(vMiscV.y + 0.5);
      bool side7 = abs(N.y) < 0.6;
      if (pat7 == 1 && side7) {
        // canopy edge: rust-brown drips from the reinforcement, dark bottom
        float drip = smoothstep(0.55, 0.8, vnoise(vec2(fuv.x * 9.0, 0.5))) * (1.0 - vLoc.y / vSize.y);
        alb = mix(alb, vec3(0.28, 0.20, 0.14), drip * 0.6);
      }
      if ((pat7 == 1 || pat7 == 3) && N.y < -0.5) alb *= 0.75;   // soffits: soot, damp
      if (pat7 == 3 && side7) {
        // balcony slab edge: chipped, rebar showing in places
        float chip = smoothstep(0.7, 0.75, vnoise(fuv * vec2(6.0, 12.0) + seed * 9.0));
        alb = mix(alb * 0.8, vec3(0.30, 0.17, 0.09), chip);
      }
      if (pat7 == 2 && side7) {
        // ribbed rail panel of the 105 series
        float rib = sin(vLoc.x * 6.2831 / 0.2);
        tn = normalize(vec3(rib * 0.45, 0.0, 1.0));
        alb *= 0.95 + 0.08 * rib;
      }
    }
  } else if (kind == 2 || kind == 3) {
    alb = tint * (0.90 + 0.17 * big);
    msConcrete(alb, tn, fuv * 1.3, up ? 0.38 : 0.6); aged = true;
    msPeel(alb, tn, fuv, up ? dirt - 1.5 : dirt);
    // faded patches of old paint
    float patchM = smoothstep(0.55, 0.75, fbm(fuv * 0.6 + seed * 11.0));
    alb = mix(alb, alb * vec3(1.04, 1.02, 0.96) * 1.06, patchM * 0.6);
    tn = normalize(vec3(tn.xy * 1.4, 1.0));
    if (kind == 3) {
      // rustication: horizontal grooves every 0.5 m, staggered joints
      float rowH = 0.5;
      float row = floor(gy / rowH);
      float fy = fract(gy / rowH);
      float bxw = 1.3;
      float fx = fract(fuv.x / bxw + mod(row, 2.0) * 0.5);
      float gh = 1.0 - smoothstep(0.0, 0.05, min(fy, 1.0 - fy));
      float gv = 1.0 - smoothstep(0.0, 0.02, min(fx, 1.0 - fx));
      float gg = max(gh, gv * 0.8);
      alb *= 1.0 - 0.45 * gg;
      tn = normalize(tn + vec3(0.0, (fy < 0.5 ? 1.0 : -1.0) * gh * 1.6, 0.0));
    }
  } else if (kind == 4) {
    // facing brick 250 x 65 mm, 10 mm joints
    alb = tint * (0.92 + 0.12 * big);
    msBrick(alb, tn, fuv); aged = true;
    tn = normalize(tn);
    rough = 0.88;
  } else if (kind == 5) {
    // ventilated facade / cast stone bands: big tiles with thin joints
    vec2 ts = vec2(1.2, 0.6);
    vec2 tf = fract(fuv / ts);
    float j = 1.0 - smoothstep(0.0, 0.006 / ts.x, min(tf.x, 1.0 - tf.x)) * smoothstep(0.0, 0.006 / ts.y, min(tf.y, 1.0 - tf.y));
    j *= 1.0 - clamp(length(fwidth(fuv / ts)) * 3.0, 0.0, 1.0);
    alb = tint * (0.95 + 0.08 * h21(floor(fuv / ts) + seed)) * (0.94 + 0.1 * big);
    alb *= 1.0 - 0.35 * j;
    rough = 0.6;
    tn = normalize(vec3(cn.xy * 0.3, 1.0));
  } else if (kind == 18) {
    // ventilated facade: composite cassettes 1.1 x 0.55 m on a subframe, 12 mm open joints, slightly bowed faces
    vec2 ts = vec2(1.1, 0.55);
    vec2 cid = floor(fuv / ts);
    vec2 tf = fract(fuv / ts);
    float dj = min(min(tf.x, 1.0 - tf.x) * ts.x, min(tf.y, 1.0 - tf.y) * ts.y);
    float j = 1.0 - smoothstep(0.004, 0.009, dj);
    float fwc = clamp(length(fwidth(fuv / ts)) * 3.0, 0.0, 1.0);
    j *= 1.0 - fwc;
    float rr = h21(cid + seed * 17.0);
    alb = tint * (0.96 + 0.07 * rr) * (0.97 + 0.05 * big);
    alb = mix(alb, vec3(0.05), j * 0.85);
    rough = 0.38; metal = 0.35;
    vec2 bow = (tf - 0.5) * vec2(0.08, 0.12);
    tn = normalize(vec3(bow * (1.0 - fwc), 1.0));
  } else if (kind == 8 || kind == 12) {
    // painted sheet metal / rusty steel: corrugation, boards, siding; rust where the paint is gone
    int pat = int(vMiscV.y + 0.5);
    float u = dot(vLoc, vec3(1.0, 0.0, 0.0)) + dot(vLoc, vec3(0.0, 0.0, 1.0));
    float ripple = 0.0;
    if (pat == 1) ripple = sin(u * 6.2831 / 0.09);
    else if (pat == 2) ripple = smoothstep(0.9, 1.0, fract(vLoc.y / 0.14)) * 2.0 - 1.0;
    else if (pat == 3) ripple = sin(vLoc.y * 6.2831 / 0.1);
    tn = normalize(vec3((pat == 1 ? ripple * 0.35 : 0.0), (pat >= 2 ? ripple * 0.35 : 0.0), 1.0));
    float rustAmt = kind == 12 ? 0.85 : vTintV.a;
    float edge = 1.0 - smoothstep(0.0, 0.18, min(vLoc.y, vSize.y - vLoc.y));
    float rn = fbm(fuv * vec2(6.0, 1.6) + seed * 7.0) * 0.8 + 0.35 * edge + 0.2 * vnoise(fuv * vec2(30.0, 2.0));
    if (up) rn = (fbm(vec2(u, vLoc.y) * vec2(17.0, 13.0) + seed * 7.0) * 0.75 + vnoise(vec2(u, vLoc.y) * vec2(61.0, 23.0)) * 0.3) * 0.86 + 0.13 * (1.0 - smoothstep(0.0, 0.05, min(vLoc.y, vSize.y - vLoc.y)));
    float rs = smoothstep(1.02 - rustAmt * 0.45, 1.12 - rustAmt * 0.45, rn);
    vec3 paint = tint * (0.9 + 0.15 * big) * (pat == 2 ? 0.85 + 0.25 * h21(vec2(floor(vLoc.y / 0.14), seed)) : 1.0);
    vec3 rust = mix(vec3(0.16, 0.08, 0.04), vec3(0.30, 0.15, 0.07), vnoise(fuv * 20.0));
    paint *= 1.0 - 0.25 * edge * rustAmt;
    alb = mix(paint, rust, rs);
    rough = mix(pat == 3 ? 0.45 : up ? 0.42 + 0.16 * vnoise(fuv * 5.0) : 0.6, 0.9, rs);
    metal = mix(pat == 2 || pat == 3 || up ? 0.0 : 0.35, 0.05, rs);     // paint is no metal: its shine comes from the roughness
  } else if (kind == 9) {
    alb = tint * (0.8 + 0.5 * fbm(fuv * 0.8 + seed)) ;
    float patchM = smoothstep(0.55, 0.6, vnoise(fuv * 0.35 + seed * 3.0));
    if (up) { alb = vec3(0.105, 0.10, 0.095) * (0.8 + 0.4 * vnoise(fuv * 0.3)) * (0.92 + 0.16 * mid); patchM *= 0.25; }
    alb = mix(alb, vec3(0.08, 0.08, 0.08), patchM * 0.7);
    rough = mix(0.95, 0.55, patchM);
  } else if (kind == 10) {
    float rs = smoothstep(0.55, 0.8, fbm(fuv * 3.0 + seed * 3.0) + vTintV.a * 0.3) * (up ? 0.55 : 1.0);
    alb = mix(tint, vec3(0.32, 0.16, 0.07), rs);
    rough = mix(0.4, 0.85, rs); metal = mix(0.75, 0.1, rs);
  } else if (kind == 11) {
    // AC unit: white plastic, grille on the right half of the front, a dirty rim
    alb = tint * (0.95 + 0.05 * mid);
    rough = 0.5;
    if (abs(N.y) < 0.6 && vLoc.z > vSize.z - 0.02) {
      vec2 fl = vLoc.xy / vSize.xy;
      float gr = step(0.45, fl.x) * step(0.12, fl.y) * step(fl.y, 0.88) * step(fl.x, 0.95);
      float ring = abs(length((fl - vec2(0.7, 0.5)) * vec2(vSize.x, vSize.y)) - 0.18);
      alb *= 1.0 - gr * (0.55 * (1.0 - smoothstep(0.0, 0.03, ring)) + 0.15 * step(0.5, fract(vLoc.y / 0.03)));
    }
    alb *= 0.8 + 0.2 * smoothstep(0.0, 0.08, vLoc.y);
  } else if (kind == 13) {
    // red granite: polished slabs with grain
    vec2 ts = vec2(0.9, 0.45);
    vec2 tf = fract(fuv / ts);
    float j = 1.0 - smoothstep(0.0, 0.01, min(tf.x, 1.0 - tf.x) * ts.x) * smoothstep(0.0, 0.01, min(tf.y, 1.0 - tf.y) * ts.y);
    float grain = vnoise(fuv * 60.0) * 0.6 + vnoise(fuv * 13.0) * 0.4;
    alb = tint * (0.75 + 0.5 * grain) * (0.9 + 0.2 * h21(floor(fuv / ts)));
    alb *= 1.0 - 0.5 * j;
    rough = 0.35;
  } else if (kind == 15) {
    // shop signboard: a field and a row of letter-like blocks in a contrasting colour
    vec2 sp = vLoc.xy;
    float lw = 0.26, row0 = vSize.y * 0.25, row1 = vSize.y * 0.78;
    float cid = floor(sp.x / lw);
    float txtW = vSize.x * (0.45 + 0.4 * vTintV.a);
    float x0 = (vSize.x - txtW) * 0.5;
    float inTxt = step(x0, sp.x) * step(sp.x, x0 + txtW) * step(row0, sp.y) * step(sp.y, row1);
    float fx = fract(sp.x / lw);
    float letter = step(0.12, fx) * step(fx, 0.82) * step(0.12, h21(vec2(cid, vTintV.a * 50.0)));
    float hole = step(0.4, fx) * step(fx, 0.55) * step(row0 + 0.12, sp.y) * step(sp.y, row1 - 0.12) * step(0.5, h21(vec2(cid, 3.0)));
    vec3 fg = sovLum(tint) > 0.4 ? vec3(0.08, 0.06, 0.05) : vec3(0.95, 0.93, 0.88);
    alb = mix(tint, fg, inTxt * letter * (1.0 - hole));
    rough = 0.35;
    if (uSignGrid.z > 0.5 && vLoc.z > vSize.z - 0.01) {
      // a real sign from the game's shop-sign atlas (the same names as on Chuy)
      float idx = floor(vTintV.a * uSignGrid.z);
      float gc = floor(idx / uSignGrid.y), gr = mod(idx, uSignGrid.y);
      vec2 lp = vLoc.xy / vSize.xy;
      vec2 suv = vec2((gc + lp.x) / uSignGrid.x, (gr + 1.0 - lp.y) / uSignGrid.y);
      vec3 sc = texture(tSigns, suv).rgb;
      alb = sc;
      em = sc * uNight * 0.8;
    }
    if (N.y < -0.5 || N.y > 0.5) alb = vec3(0.2);
  } else if (kind == 16) {
    // window frame profile: painted wood or PVC, darker in its inner corner
    alb = tint * (0.88 + 0.12 * vnoise(fuv * vec2(40.0, 3.0) + seed * 9.0));
    rough = 0.55;
    if (N.y > 0.5) alb *= 0.8;
  } else if (kind == 17) {
    alb = tint; rough = 0.25;
    em = vec3(1.0, 0.78, 0.5) * uNight * 2.2;
  } else if (kind == 14) {
    float st = step(0.5, fract(vLoc.x / 0.5));
    alb = mix(vec3(0.75, 0.05, 0.04), vec3(0.85), st);
    rough = 0.4;
  }

  // close by: the same concrete once more at a third of the size, pebbles and brush marks, and the shine that goes with them
  if (up && part != 2 && (kind <= 4 || kind == 6 || kind == 7)) {
    float nearK = 1.0 - smoothstep(7.0, 26.0, distance(cameraPosition, vWPos));
    if (nearK > 0.0) {
      vec3 g1 = texture(tMs, vec3(fuv * mat2(0.8, 0.6, -0.6, 0.8) / 0.62, 0.0)).rgb, g2 = texture(tMs, vec3(fuv / 0.19 + 0.37, 0.0)).rgb;
      float gr = (g1.r - 0.5) * 1.1 + (g2.r - 0.5) * 0.8;
      alb *= 1.0 + gr * nearK * (kind == 4 ? 0.35 : 0.75);
      tn = normalize(tn + vec3((g1.gb * 2.0 - 1.0) * 1.1 + (g2.gb * 2.0 - 1.0) * 0.7, 0.0) * nearK * (kind == 4 ? 0.4 : 1.0));
      rough = clamp(rough - gr * 0.25 * nearK, 0.3, 1.0);
    }
    // oil and enamel paint on stairs, porches and plinths shines a little, bare panels do not
    if (kind == 2 || kind == 6) rough = clamp(0.60 + 0.22 * mid + (rough - 0.92), 0.42, 0.95);
  }

  // --- panel seams (mastic), streaks under the windows and joints, ground splash, roof wash
  if (kind <= 1) {
    alb *= vec3(1.03, 1.0, 0.95);
    // rain runoff: long vertical bands from the parapet, darker under the roof edge
    float runoff = smoothstep(0.5, 0.85, vnoise(vec2(fuv.x * 1.3 + seed * 20.0, fuv.y * 0.06)));
    alb *= 1.0 - 0.16 * runoff * dirt;
#ifdef SOV_PANEL
    float toTop = vMiscV.y - vWPos.y;
    alb *= 1.0 - 0.22 * dirt * exp(-max(toTop, 0.0) / 1.6) * (0.5 + 0.5 * vnoise(vec2(fuv.x * 4.0, 0.0)));
#endif
  }
  if (part == 0 && (kind <= 1)) {
    float isPanel = 0.0;
#ifdef SOV_PANEL
    isPanel = mod(floor(vMiscV.x / 2.0), 2.0);
#endif
    if (isPanel > 0.5) {
      float ex = min(vLoc.x, vDimV.x - vLoc.x), ey = min(vLoc.y, vDimV.y - vLoc.y);
      float e = min(ex, ey);
      float sw = 0.012 + 0.012 * vnoise(fuv * 2.5 + seed);
      float seam = 1.0 - smoothstep(sw, sw + 0.01, e);
      // re-sealed joints: black mastic smeared 3-8 cm wide, everywhere, thicker in patches
      float mastic = 0.55 + 0.45 * smoothstep(0.3, 0.6, vnoise(fuv * vec2(1.3, 0.7) + seed * 4.0));
      float mw = sw + 0.025 + 0.03 * vnoise(fuv * 3.7 + seed * 2.0);
      float smear = (1.0 - smoothstep(mw, mw + 0.015, e)) * mastic;
      float halo = (1.0 - smoothstep(sw, sw + 0.22, e));
      if (up) {
        // cement joints, darker than the panel; black mastic only on the stretches somebody has sealed
        float sealed = smoothstep(0.52, 0.6, vnoise(vec2(fuv.x * 0.23, fuv.y * 0.31) + seed * 11.0));
        seam *= 0.45 + 0.4 * sealed;
        smear *= sealed;
        halo *= 0.5; seam *= 0.75;
      }
      alb = mix(alb, alb * 0.72, halo * 0.6 * dirt);
      alb = mix(alb, vec3(0.08, 0.08, 0.08), smear * (kind == 0 ? 0.7 : 0.5));
      alb = mix(alb, vec3(0.04), seam);
      if (ex < ey) tn = normalize(tn + vec3((vLoc.x < vDimV.x * 0.5 ? -1.0 : 1.0) * seam * 1.5, 0.0, 0.0));
      else tn = normalize(tn + vec3(0.0, (vLoc.y < vDimV.y * 0.5 ? -1.0 : 1.0) * seam * 1.5, 0.0));
      // wash streaks: thin dark drips running down from the horizontal joint above and along the vertical joints
      float t = vDimV.y - vLoc.y;
      float cols = vnoise(vec2(vLoc.x * 23.0 + seed * 40.0, 0.5)) * vnoise(vec2(vLoc.x * 5.0 + seed * 13.0, 1.5));
      float len = 0.5 + 1.4 * vnoise(vec2(vLoc.x * 3.0 + seed * 7.0, 2.5));
      float drip = smoothstep(0.18, 0.45, cols) * exp(-t / len);
      alb = mix(alb, alb * vec3(0.62, 0.60, 0.57), clamp(0.75 * drip * dirt, 0.0, 0.7));
      float vj = exp(-ex / 0.12) * (0.4 + 0.6 * vnoise(vec2(vLoc.y * 1.5 + seed * 9.0, vLoc.x)));
      alb *= 1.0 - 0.18 * vj * dirt;
      // each panel its own batch: tone +-5 %, and a soft blotch of grime somewhere on it
      float blot = vnoise(vLoc.xy * 0.7 + seed * 31.0 + vPanelRnd * 17.0);
      alb *= 0.95 + 0.1 * fract(vPanelRnd * 13.7);
      alb *= 1.0 - 0.1 * smoothstep(0.45, 0.85, blot) * dirt;
    }
  }
#ifdef SOV_PANEL
  if (part == 0 && kind <= 4 && vHoleV.z - vHoleV.x > 0.05) {
    float dx = (vLoc.x - vHoleV.x) / (vHoleV.z - vHoleV.x);
    float below = vHoleV.y - vLoc.y;
    if (below > 0.0 && dx > -0.04 && dx < 1.04) {
      // dirt washed off the sill: a dark fan right under it, then streaks, strongest at the sill ends
      float len2 = 0.8 + 1.2 * vnoise(vec2(vLoc.x * 4.0 + seed * 21.0, 3.5));
      float s = exp(-below / len2) * smoothstep(-0.04, 0.1, dx) * smoothstep(1.04, 0.9, dx);
      float ends = exp(-min(dx + 0.04, 1.04 - dx) / 0.12);
      s *= 0.25 + 0.75 * max(smoothstep(0.25, 0.7, vnoise(vec2(vLoc.x * 14.0 + seed * 50.0, vLoc.y * 0.3))), ends);
      s = max(s, exp(-below / 0.18) * 0.8 * smoothstep(-0.04, 0.1, dx) * smoothstep(1.04, 0.9, dx));
      alb = mix(alb, alb * vec3(0.50, 0.47, 0.43), clamp((up ? 1.1 : 0.8) * s * dirt, 0.0, 0.8));
    }
    // reveals: darker, dusty
  }
  if (part == 1) {
    // reveal: ambient occlusion deepening towards the window, dust on the bottom
    float dz = clamp(-vLoc.z / max(vDimV.z, 0.01), 0.0, 1.0);
    alb *= mix(0.92, 0.45, dz);
    if (N.y > 0.5) alb *= 0.85;
  }
#endif
  if (aged) msAge(alb, fuv, gy, up ? 0.10 + 0.55 * dirt : clamp(0.35 + 0.65 * dirt, 0.0, 1.0));
  if (kind == 5 || kind == 13) {
    alb *= mix(vec3(0.80, 0.74, 0.66), vec3(1.0), smoothstep(0.0, 1.1, gy + 0.6 * vnoise(fuv * vec2(3.0, 0.5))));   // splash
    alb *= 0.9 + 0.1 * smoothstep(-0.2, 0.6, big);
  }
  nW = normalize(T * tn.x * nStr + B * tn.y * nStr + N * tn.z);
  if (up && N.y > 0.5 && kind != 17) {
    alb = mix(alb, vec3(0.50, 0.54, 0.60), uSnow * smoothstep(0.1, 0.4, uSnow + 0.3 * mid));
    rough = mix(rough, 0.9, uSnow); metal *= 1.0 - uSnow;
  }
}
`;

const GLASS_VERT_PARS = /* glsl */ `
attribute vec4 aG0;
attribute vec4 aG1;
attribute vec4 aG2;
varying vec4 vG0;
varying vec4 vG1;
varying vec4 vG2;
varying vec2 vQ;
varying vec3 vWPos;
varying vec3 vT;
varying vec3 vB;
varying vec3 vN;
`;
const GLASS_BEGIN = /* glsl */ `
  vec3 transformed = vec3(position);
  vG0 = aG0; vG1 = aG1; vG2 = aG2;
  vQ = position.xy;
  vWPos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
  vT = normalize(mat3(modelMatrix) * instanceMatrix[0].xyz);
  vB = normalize(mat3(modelMatrix) * instanceMatrix[1].xyz);
  vN = normalize(mat3(modelMatrix) * instanceMatrix[2].xyz);
`;

const GLASS_FRAG = /* glsl */ `
${NOISE_GLSL}
uniform float uNight;
varying vec4 vG0;
varying vec4 vG1;
varying vec4 vG2;
varying vec2 vQ;
varying vec3 vWPos;
varying vec3 vT;
varying vec3 vB;
varying vec3 vN;

// frame mask: 1 on the frame, pane id via out
float bar(float x, float c, float hw) { return 1.0 - step(hw, abs(x - c)); }
float frameOf(vec2 p, vec2 s, int style, float seed, out float pane, out float opaque, out vec3 opCol) {
  pane = 0.0; opaque = 0.0; opCol = vec3(0.0);
  float fo = 0.06;
  float m = 0.0;
  if (style == 0) {             // old wood, 3 leaves, fortochka
    fo = 0.065;
    float xm = s.x * 0.40;
    m = max(bar(p.x, xm, 0.04), step(p.x, xm) * bar(p.y, s.y * 0.70, 0.03));
    m = max(m, step(xm, p.x) * bar(p.x, xm + (s.x - xm) * 0.5, 0.025));
    pane = p.x < xm ? (p.y < s.y * 0.7 ? 0.0 : 1.0) : (p.x < xm + (s.x - xm) * 0.5 ? 2.0 : 3.0);
  } else if (style == 1 || style == 2) {    // PVC 2 leaves
    fo = 0.055;
    m = bar(p.x, s.x * 0.5, 0.030);
    float ins = 0.042;
    vec2 q = vec2(p.x < s.x * 0.5 ? p.x : p.x - s.x * 0.5, p.y);
    vec2 ss = vec2(s.x * 0.5, s.y);
    float e = min(min(q.x - fo, ss.x - q.x - 0.030), min(p.y - fo, s.y - fo - p.y));
    m = max(m, 1.0 - step(ins, e));
    pane = p.x < s.x * 0.5 ? 0.0 : 1.0;
  } else if (style == 3) {      // balcony door + window: door on the left
    float dw = vG2.w > 0.05 ? vG2.w : min(0.72, s.x * 0.34);
    fo = 0.06;
    m = bar(p.x, dw, 0.04);
    m = max(m, step(p.x, dw) * bar(p.y, 1.0, 0.04));
    m = max(m, step(dw, p.x) * bar(p.x, dw + (s.x - dw) * 0.5, 0.03));
    m = max(m, step(dw, p.x) * bar(p.y, s.y * 0.72, 0.025) * step(p.x, dw + (s.x - dw) * 0.5));
    pane = p.x < dw ? (p.y < 1.0 ? 9.0 : 0.0) : (p.x < dw + (s.x - dw) * 0.5 ? 1.0 : 2.0);
    if (p.x < dw && p.y < 1.0) { opaque = 1.0; opCol = vG1.rgb * 0.92; }
    if (p.x > dw && p.y < 0.74) { opaque = 1.0; opCol = vec3(0.30, 0.29, 0.27); pane = 8.0; }
  } else if (style == 4) {      // stair window, 4 panes
    fo = 0.06;
    m = max(bar(p.x, s.x * 0.5, 0.03), bar(p.y, s.y * 0.5, 0.03));
    pane = (p.x < s.x * 0.5 ? 0.0 : 1.0) + (p.y < s.y * 0.5 ? 0.0 : 2.0);
  } else if (style == 5 || style == 10) {   // metal door
    opaque = 1.0;
    vec3 c = vG1.rgb;
    float rn = fbm(p * vec2(3.0, 2.0) + seed * 9.0) + 0.3 * (1.0 - smoothstep(0.0, 0.4, p.y));
    float rs = smoothstep(0.72, 0.85, rn - (s.x < 1.3 ? 0.07 : 0.0));
    c = mix(c * (0.9 + 0.15 * vnoise(p * 8.0)), vec3(0.28, 0.13, 0.06), rs);
    // two leaves for wide doors, embossed panels, a handle and the intercom
    float e = min(min(p.x, s.x - p.x), min(p.y, s.y - p.y));
    c *= 1.0 - 0.35 * (1.0 - step(0.05, e));
    if (s.x > 1.3) c *= 1.0 - 0.5 * bar(p.x, s.x * 0.5, 0.012);
    vec2 pp = fract(vec2(p.x / (s.x > 1.3 ? s.x * 0.5 : s.x), p.y / (s.y * 0.5)));
    float emb = 1.0 - step(0.12, min(min(pp.x, 1.0 - pp.x), min(pp.y, 1.0 - pp.y)));
    c *= 1.0 - 0.12 * emb * step(0.05, e);
    float hd = 1.0 - step(0.04, length((p - vec2(s.x * (s.x > 1.3 ? 0.44 : 0.85), 1.0)) * vec2(1.0, 0.5)));
    c = mix(c, vec3(0.08), hd);
    if (style == 5 && s.x < 1.3) c = mix(c, vec3(0.12, 0.12, 0.13), (1.0 - step(0.07, abs(p.x - s.x * 0.85))) * (1.0 - step(0.1, abs(p.y - 1.35))));
    opCol = c;
    return 0.0;
  } else if (style == 6) {      // shop window / glass door, aluminium
    fo = 0.05;
    float nx = max(1.0, floor(s.x / 1.4 + 0.5));
    m = bar(fract(p.x / (s.x / nx)) * (s.x / nx), 0.0, 0.03) + bar(p.y, s.y - 0.6, 0.03);
    pane = floor(p.x / (s.x / nx)) + (p.y > s.y - 0.6 ? 10.0 : 0.0);
  } else if (style == 7) {      // aluminium glazing with an opaque spandrel
    fo = 0.04;
    float nx = max(1.0, floor(s.x / 0.75 + 0.5));
    float cw = s.x / nx;
    m = bar(fract(p.x / cw) * cw, 0.0, 0.025) + bar(fract(p.x / cw) * cw, cw, 0.025);
    float sp = min(0.95, s.y * 0.33);
    m = max(m, bar(p.y, sp, 0.025));
    pane = floor(p.x / cw) + (p.y < sp ? 20.0 : 0.0);
    if (p.y < sp && s.y > 1.4) { opaque = 0.6; opCol = vec3(0.10, 0.12, 0.13); }
  } else if (style == 8) {      // home-made glazing: uneven sashes, some panes boarded up
    fo = 0.045;
    float x = p.x, acc = 0.0;
    float id = 0.0;
    for (int k = 0; k < 8; k++) {
      float wk = 0.45 + 0.35 * h21(vec2(float(k), seed * 13.0));
      if (x < acc + wk || k == 7) { id = float(k); m = max(bar(x, acc, 0.03), bar(x, acc + wk, 0.03)); break; }
      acc += wk;
    }
    float ty = s.y * (0.55 + 0.2 * h21(vec2(id, seed)));
    m = max(m, bar(p.y, ty, 0.025));
    pane = id + (p.y > ty ? 10.0 : 0.0);
    float board = h21(vec2(pane, seed * 7.0));
    if (board < 0.035) { opaque = 1.0; opCol = mix(vec3(0.45, 0.36, 0.24), vec3(0.75, 0.72, 0.66), h21(vec2(pane, 3.0))); }
  } else if (style == 9) {      // stalinka: tall double window with a transom
    fo = 0.08;
    m = max(bar(p.x, s.x * 0.5, 0.045), bar(p.y, s.y * 0.72, 0.04));
    m = max(m, step(s.y * 0.72, p.y) * bar(p.x, s.x * 0.5, 0.045));
    pane = (p.x < s.x * 0.5 ? 0.0 : 1.0) + (p.y > s.y * 0.72 ? 2.0 : 0.0);
  } else if (style >= 11) {     // the frame is a real one (panelKit.js): bare panes
    pane = floor(p.x / 0.6); fo = 0.0;
  }
  float e = min(min(p.x, s.x - p.x), min(p.y, s.y - p.y));
  m = max(m, 1.0 - step(fo, e));
  return clamp(m, 0.0, 1.0);
}

vec3 wallpaper(float h) {
  if (h < 0.2) return vec3(0.62, 0.55, 0.42);
  if (h < 0.4) return vec3(0.50, 0.56, 0.48);
  if (h < 0.6) return vec3(0.62, 0.50, 0.46);
  if (h < 0.8) return vec3(0.56, 0.58, 0.62);
  return vec3(0.66, 0.62, 0.52);
}

// interior mapping: a room box behind the window, in window space (x right, y up, z out)
vec3 room(vec2 p, vec3 rd, vec2 s, float seed, float lit, int style, out float depthOut) {
  float roomW = max(vG1.a, s.x + 0.4);
  float sill = style == 3 ? 0.0 : vG2.w;
  float rD = vG2.z;
  float x0 = s.x * 0.5 - roomW * 0.5, x1 = s.x * 0.5 + roomW * 0.5;
  float y0 = -sill, y1 = -sill + 2.6;
  vec3 ro = vec3(p, 0.0);
  float tx = rd.x > 0.0 ? (x1 - ro.x) / rd.x : (x0 - ro.x) / min(rd.x, -1e-4);
  float ty = rd.y > 0.0 ? (y1 - ro.y) / rd.y : (y0 - ro.y) / min(rd.y, -1e-4);
  float tz = rD / max(-rd.z, 1e-4);
  float t = min(tx, min(ty, tz));
  vec3 hp = ro + rd * t;
  float hw = h21(vec2(seed * 91.0, 3.0));
  vec3 wall = wallpaper(hw) * (0.92 + 0.08 * step(0.5, fract(hp.x * 4.0 + hp.z * 4.0)));
  vec3 c;
  if (t == tz && (style == 7 || style == 8 || style == 12) && rD < 1.5) {
    // glazed balcony / loggia: the facade wall with the balcony door is the back
    c = vec3(0.34, 0.32, 0.29);
    float dx = hp.x - (x0 + 0.25);
    if (dx > 0.0 && dx < 0.8 && hp.y < y0 + 2.2) c = vec3(0.05, 0.05, 0.05);
    else if (dx > 0.9 && dx < roomW - 0.5 && hp.y > y0 + 0.85 && hp.y < y0 + 2.2) c = vec3(0.07, 0.07, 0.08);
    // junk stored on the balcony
    if (hp.y < y0 + 0.9 && h21(vec2(floor(hp.x * 2.0), seed)) < 0.5) c = mix(vec3(0.3, 0.22, 0.15), vec3(0.5, 0.5, 0.48), h21(vec2(floor(hp.x * 3.0), seed + 1.0)));
  } else if (t == tz) {
    c = wall;
    // furniture against the back wall: wardrobe / sofa / carpet
    float fx = (hp.x - x0) / roomW;
    float kind = h21(vec2(seed * 7.0, 1.0));
    if (kind < 0.4 && fx > 0.15 && fx < 0.6 && hp.y < y0 + 1.9) c = vec3(0.22, 0.14, 0.09);
    else if (kind < 0.75 && hp.y < y0 + 0.8 && fx > 0.1 && fx < 0.9) c = vec3(0.30, 0.20, 0.16) * (0.8 + 0.4 * h21(vec2(seed, 5.0)));
    else if (fx > 0.3 && fx < 0.7 && hp.y > y0 + 0.9 && hp.y < y0 + 2.2) c = mix(vec3(0.45, 0.10, 0.08), vec3(0.20, 0.10, 0.18), h21(vec2(seed, 9.0))) * (0.8 + 0.3 * vnoise(hp.xy * 9.0));
  } else if (t == ty) {
    c = rd.y > 0.0 ? vec3(0.72, 0.70, 0.66) : vec3(0.26, 0.17, 0.11) * (0.8 + 0.2 * step(0.5, fract(hp.x * 2.0)));
  } else {
    c = wall * 0.85;
  }
  depthOut = -hp.z;
  // daylight comes through the window: falls off with depth
  float day = (1.0 - uNight) * (0.22 / (1.0 + 0.45 * depthOut));
  float night = uNight * lit * (0.9 + 0.3 * h21(vec2(seed, 2.0)));
  vec3 lamp = vec3(1.0, 0.72, 0.42);
  return c * (day + night * lamp * 1.2);
}

void sovGlass(out vec3 alb, out float rough, out float metal, out vec3 emis, out vec3 nW) {
  vec2 s = vG0.xy;
  vec2 p = vQ * s;
  int style = int(vG0.z + 0.5);
  float seed = vG0.w;
  float pane, opaque;
  vec3 opCol;
  float fr = frameOf(p, s, style, seed, pane, opaque, opCol);
  vec3 N = normalize(vN), T = normalize(vT), B = normalize(vB);
  nW = N;
  metal = 0.0;
  emis = vec3(0.0);
  float lit = step(vG2.y, 0.33);
  if (opaque > 0.99) {
    alb = opCol; rough = 0.55; metal = style == 5 ? 0.25 : 0.0;
    if (style == 5 || style == 10) return;
  }
  if (fr > 0.5) {
    vec3 fc = vG1.rgb;
    // old painted wood: flaking paint, greyer near the bottom
    if (style == 0 || style == 4 || style == 9 || style == 8) fc *= 0.85 + 0.2 * vnoise(p * vec2(30.0, 4.0) + seed * 9.0);
    alb = fc; rough = (style == 1 || style == 6 || style == 7) ? 0.35 : 0.7;
    if (style == 6 || style == 7) metal = 0.5;
    float e = min(min(p.x, s.x - p.x), min(p.y, s.y - p.y));
    alb *= 0.62 + 0.38 * smoothstep(0.0, 0.035, e);    // contact shadow where the frame meets the reveal
    if (style == 1 || style == 2) {
      float hx = s.x * 0.5, qx = p.x < hx ? p.x : p.x - hx, d1 = min(min(qx - (p.x < hx ? 0.055 : 0.03), hx - qx - (p.x < hx ? 0.03 : 0.055)), min(p.y - 0.055, s.y - 0.055 - p.y));
      alb *= 1.0 - 0.34 * (1.0 - smoothstep(0.0, 0.007, abs(d1)));           // gap between frame and sash
      alb = mix(alb, vec3(0.03), smoothstep(0.034, 0.039, d1));              // rubber against the pane
      rough = 0.28;
    }
    return;
  }
  if (opaque > 0.5) {
    alb = opCol; rough = opaque > 0.99 ? 0.55 : 0.08; metal = 0.0;
    return;
  }
  // glass: dark, reflective; every pane tilted a little (old putty, sagging sashes) so reflections break up
  float ph = h21(vec2(pane + 1.0, seed * 37.0));
  vec2 tilt = (vec2(ph, h21(vec2(seed, pane + 4.0))) - 0.5) * (style == 7 || style == 6 ? 0.025 : 0.07);
  nW = normalize(N + T * tilt.x + B * tilt.y);
  alb = vec3(0.0); gMir = 1.0; gFace = N;
  rough = 0.04 + 0.12 * step(0.7, ph);      // some panes dusty
  vec3 V = normalize(vWPos - cameraPosition);
  vec3 rd = normalize(vec3(dot(V, T), dot(V, B), dot(V, N)));
  float dep;
  float rseed = seed + floor(pane / 10.0) * 0.37;
  if (style == 8 || style >= 11) rseed = seed;
  vec3 inside = room(p, rd, s, style == 3 ? seed : vG2.x * 13.0 + seed * 0.1, lit, style, dep);
  if (style == 6) {
    // shop behind glass: by day darker than the street. Racks with goods on the back wall, tube lights on the ceiling, tiles on the floor
    float bz = max(vG2.z, 1.6) * 0.8, tb = bz / max(-rd.z, 1e-4), tc = (rd.y > 0.0 ? 3.0 - p.y : -p.y) / (abs(rd.y) < 1e-4 ? 1e-4 : rd.y), t = min(tb, tc);
    vec3 hp = vec3(p, 0.0) + rd * t;
    vec3 back;
    if (tc < tb) {
      float tube = step(fract(hp.z / 1.5), 0.13) * step(0.15, fract(hp.x / 1.6));
      vec2 tl = abs(fract(hp.xz / 0.6) - 0.5);
      back = rd.y > 0.0 ? mix(vec3(0.42, 0.41, 0.39), vec3(3.2, 3.1, 2.8), tube) : vec3(0.36, 0.33, 0.29) * (1.0 - 0.3 * step(0.485, max(tl.x, tl.y)));
    } else {
      vec2 g = vec2(hp.x / 0.17, hp.y / 0.36), gi = floor(g), gf = g - gi;
      float hh = h21(gi + seed * 17.0), hk = h21(vec2(floor(hp.x / 0.85), gi.y) + seed * 5.0), aisle = step(0.2, fract(hp.x / 2.7 + seed * 3.0)) * step(0.12, hp.y) * step(hp.y, 2.16);
      vec3 pr = hk < 0.24 ? vec3(0.66, 0.14, 0.10) : hk < 0.46 ? vec3(0.15, 0.30, 0.55) : hk < 0.62 ? vec3(0.76, 0.60, 0.20) : hk < 0.74 ? vec3(0.20, 0.42, 0.20) : vec3(0.74, 0.73, 0.69);
      float on = step(0.07, gf.x) * step(gf.x, 0.93) * step(0.10, gf.y) * step(gf.y, 0.45 + 0.42 * hh);
      vec3 rack = mix(vec3(0.11, 0.10, 0.09), pr * (0.55 + 0.8 * hh), on);
      rack = mix(rack, pr * 0.55, clamp((fwidth(g.x) + fwidth(g.y)) * 0.9 - 0.45, 0.0, 1.0));
      back = mix(vec3(0.46, 0.44, 0.40), rack, aisle);
    }
    inside = back * (0.15 / (1.0 + 0.10 * t)) * mix(vec3(1.0), vec3(4.9, 4.4, 3.6) * (0.5 + 0.5 * smoothstep(0.0, 2.6, hp.y)), uNight);   // tubes under the ceiling: the lower shelves are darker
    // sheets of paper stuck to the inside of the glass: a coloured head, lines of text, a price in a circle
    float cell = floor(p.x / 1.15), hs = h21(vec2(cell, seed * 23.0));
    if (hs < 0.36 && s.x > 0.9) {
      vec2 sz = vec2(0.46 + 0.3 * h21(vec2(hs, 3.0)), 0.62 + 0.36 * h21(vec2(hs, 4.0))), o = vec2(cell * 1.15 + 0.12 + 0.2 * h21(vec2(hs, 5.0)), 1.0 + 0.35 * h21(vec2(hs, 6.0))), k = (p - o) / sz;
      if (k.x > 0.0 && k.x < 1.0 && k.y > 0.0 && k.y < 1.0) {
        float hc = h21(vec2(hs, 7.0)), ln = floor(k.y * 15.0), aw = fwidth(k.y) * 15.0;
        vec3 ink = hc < 0.35 ? vec3(0.62, 0.05, 0.05) : hc < 0.6 ? vec3(0.03, 0.16, 0.42) : hc < 0.8 ? vec3(0.05, 0.30, 0.12) : vec3(0.75, 0.46, 0.03), pap = vec3(0.72, 0.71, 0.67);
        float text = step(0.08, k.x) * step(k.x, 0.55 + 0.4 * h21(vec2(ln, hs))) * step(0.35, fract(k.y * 15.0)) * step(0.3, h21(vec2(floor(k.x * 34.0), ln)));
        vec3 pc = k.y > 0.66 ? mix(ink, pap, 0.85 * step(0.74, k.y) * step(k.y, 0.92) * step(0.1, k.x) * step(k.x, 0.9) * step(0.22, fract(k.x * 7.0))) : mix(pap, pap * 0.35, text * (1.0 - clamp(aw - 0.3, 0.0, 1.0)));
        if (length((k - vec2(0.7, 0.3)) * sz) < 0.13) pc = ink * 1.15;
        alb = pc * 0.75; inside = pc * (0.02 + 0.5 * uNight * lit);
      }
    }
  }
  // curtains: tulle over most windows, heavy curtains at the sides, blinds, cardboard, nothing
  float cs = vG2.x;
  vec3 tulle = vec3(0.80, 0.80, 0.76) * (1.0 - uNight * 0.85) * 0.27 + lit * uNight * vec3(0.9, 0.62, 0.36) * 0.9;
  float u = p.x / s.x;
  if (style == 4 || style == 6 || style == 7 && cs > 0.95) {
  } else if (cs < 0.45) {
    float tw = 0.55 + 0.25 * vnoise(vec2(p.x * 14.0, 0.0));
    inside = mix(inside, tulle * (0.9 + 0.1 * sin(p.x * 40.0)), tw);
  } else if (cs < 0.7) {
    float cw = 0.18 + 0.2 * h21(vec2(seed, 11.0));
    vec3 cc = mix(vec3(0.42, 0.18, 0.12), vec3(0.32, 0.36, 0.22), h21(vec2(cs, 2.0)));
    cc *= (0.6 + 0.4 * sin(p.x * 30.0)) * ((1.0 - uNight) * 0.24 + lit * uNight * 0.8);
    float side = step(u, cw) + step(1.0 - cw, u);
    inside = mix(mix(inside, tulle, 0.35), cc, side);
  } else if (cs < 0.8) {
    float sw8 = fwidth(p.y) / 0.03, sl = mix(smoothstep(0.1, 0.9, fract(p.y / 0.03)), 0.5, clamp(sw8 * 1.6 - 0.2, 0.0, 1.0));
    inside = mix(inside, vec3(0.75, 0.74, 0.70) * ((1.0 - uNight) * 0.22 + lit * uNight * 0.7), 0.85 * (0.7 + 0.3 * sl));
  }
  emis = inside;
}
`;

const FAR_VERT_PARS = /* glsl */ `
attribute vec4 aF0;
attribute vec4 aF1;
attribute vec4 aF2;
attribute vec4 aF3;
varying vec4 vF0;
varying vec4 vF1;
varying vec4 vF2;
varying vec4 vF3;
varying vec2 vQm;
varying vec3 vWPos;
`;
const FAR_BEGIN = /* glsl */ `
  vec3 transformed = vec3(position);
  vF0 = aF0; vF1 = aF1; vF2 = aF2; vF3 = aF3;
  vQm = position.xy * vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz));
  vWPos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
`;
const FAR_FRAG = /* glsl */ `
float gUp = 0.0;
${NOISE_GLSL}
uniform float uNight;
varying vec4 vF0;
varying vec4 vF1;
varying vec4 vF2;
varying vec4 vF3;
varying vec2 vQm;
varying vec3 vWPos;
uniform float uSnow;
float inRect(vec2 p, vec4 r) { return step(r.x, p.x) * step(p.x, r.z) * step(r.y, p.y) * step(p.y, r.w); }
${FARWALL_GLSL}
// upper city: types 4 .. 8 (1-464, brick, 104, 105, 106)
void sovFarUp(int type, int flags, out vec3 alb, out float rough, out vec3 emis) {
  float seed = vF2.y, cw = vF0.x, fh = vF0.y, P = vF0.z, n = floor(vF0.w / 32.0 + 0.001), lv = vF0.w - n * 32.0;
  int pk = int(vF2.w + 0.5), off = pk & 7, mask = (pk >> 3) & 15, scheme = (pk >> 7) & 7, ns = pk >> 10, ac = int(vF3.a + 0.5);
  vec3 tint = vF3.rgb, soft = vec3(float(ac >> 10), float((ac >> 5) & 31), float(ac & 31)) / 31.0;
  emis = vec3(0.0); rough = 0.9;
  if (flags == 8) { alb = mix(vec3(0.105, 0.10, 0.095) * (0.8 + 0.4 * vnoise(vQm * 0.3 + seed * 9.0)), vec3(0.50, 0.54, 0.60), uSnow); return; }
  float yy = vQm.y - P, fl = floor(yy / fh), ci = clamp(floor(vQm.x / cw), 0.0, n - 1.0);
  vec2 cp = vec2(vQm.x - ci * cw, yy - fl * fh);
  bool yard = (flags & 1) != 0, street = (flags & 2) != 0, blank = (flags & 4) != 0, endw = (flags & 16) != 0;
  int k = int(street ? n - 1.0 - ci : ci) - off, c = (k < 0 || k >= ns * 4) ? -1 : k % 4;
  bool bal = c >= 0 && ((mask >> c) & 1) == 1 && fl > 0.5 && (yard || street), stair = yard && c == 1;
  float h1 = h21(vec2(ci, fl) + seed * 19.0), h2 = h21(vec2(fl, ci) + seed * 7.0);
  vec3 wall = tint;
  if (scheme == 1 && stair || scheme == 2 && bal || scheme == 3 && fl > lv - 1.5) wall = soft;
  if ((flags & 32) != 0) wall = fl > lv - 1.5 || fl < 0.5 ? soft : vec3(0.62, 0.52, 0.38);
  wall *= 0.88 + 0.2 * fbm(vQm * 0.15 + seed * 7.0);
  msAge(wall, vQm + seed * 40.0, vQm.y, 0.8);
  vec3 col = wall; float win = 0.0;
  if (yy < 0.0) col = vec3(0.14, 0.135, 0.125);
  else if (fl < lv) {
    if (stair) win = fl < 0.5 ? inRect(cp, vec4(cw * 0.5 - 0.6, -0.5, cw * 0.5 + 0.6, 1.7)) : inRect(cp, vec4(cw * 0.5 - (type > 6 ? 0.7 : 0.55), type > 6 ? 0.9 : 1.35, cw * 0.5 + (type > 6 ? 0.7 : 0.55), type > 6 ? 2.4 : 2.5));
    else if ((flags & 64) != 0 && fl < 0.5) { win = inRect(cp, vec4(0.25, -0.75, cw - 0.25, 2.0)); col = soft; }
    else if (bal) {
      float rail = inRect(cp, vec4(0.16, 0.0, cw - 0.16, 1.0)), upper = inRect(cp, vec4(0.16, 1.0, cw - 0.16, fh - 0.2));
      vec3 rc = type >= 6 ? (h2 < 0.6 ? soft : vec3(0.5, 0.49, 0.46)) : (h1 < 0.5 ? tint : h1 < 0.68 ? vec3(0.62, 0.60, 0.53) : h1 < 0.84 ? vec3(0.36, 0.38, 0.33) : vec3(0.29, 0.22, 0.15));
      if (rail > 0.5) col = rc; else if (upper > 0.5) { if (h2 > 0.86) col = vec3(0.55, 0.50, 0.42); else win = 1.0; if (h2 < 0.15) col *= 0.6; }
    } else if (!blank && (!endw || abs(ci - floor(n * 0.5)) < 0.5)) win = inRect(cp, vF1);
    if (win < 0.5 && !bal && type != 5) {
      float ed = min(min(cp.x, cw - cp.x), min(cp.y, fh - cp.y));
      col *= 1.0 - 0.22 * (1.0 - smoothstep(0.015, 0.04, ed));
    }
  } else if (scheme == 3) col = soft * 0.8;
  if (win > 0.5) {
    float tl = step(0.4, h21(vec2(ci * 3.0, fl) + seed));
    vec2 pf = vec2(abs(cp.x - cw * 0.5), cp.y);
    col = mix(vec3(0.025), vec3(0.2, 0.2, 0.19), tl);
    if (pf.x < 0.05 && h1 < 0.7) col = vec3(0.6);
    rough = 0.1;
    emis = step(h1, 0.3) * uNight * vec3(1.0, 0.7, 0.4) * 0.6;
  }
  vec2 px = fwidth(vQm);
  float fw = smoothstep(0.16, 0.36, length(px) / cw), lw;
  if (win > 0.5 && fw < 0.5) gMir = 1.0;
  vec3 fcol = farWall(vec2(vQm.x, yy), px, cw, fh, vF1, lv * fh + 1.0, scheme == 3 && fl > lv - 1.5 ? soft : tint, seed, blank || endw, lw);
  if (yy < 0.0) fcol = col;
  alb = mix(col, fcol, fw);
  rough = mix(rough, 0.8, fw);
  emis = mix(emis, lw * farLit(vec2(ci, fl), seed, px, cw) * uNight * vec3(1.0, 0.7, 0.4) * 0.6, fw) + farFill(alb, length(vViewPosition), uNight);
}
${FAR_LOOK}
void sovFar(out vec3 alb, out float rough, out vec3 emis) {
  int type = int(vF2.x + 0.5);
  if (type >= 9) { sovFarLook(type, int(vF2.z + 0.5), alb, rough, emis); return; }
  if (type >= 4) { gUp = 1.0; sovFarUp(type, int(vF2.z + 0.5), alb, rough, emis); return; }
  int flags = int(vF2.z + 0.5);
  float seed = vF2.y;
  vec3 tint = vF3.rgb;
  emis = vec3(0.0);
  rough = 0.9;
  if (flags >= 8) { alb = vec3(0.2, 0.19, 0.18) * (0.8 + 0.4 * vnoise(vQm * 0.3 + seed * 9.0)); return; }
  float cw = vF0.x, fh = vF0.y, P = vF0.z, lv = vF0.w, fh0 = vF2.w;
  vec2 q = vQm;
  float yy = q.y - P;
  float fl = yy < fh0 ? 0.0 : 1.0 + floor((yy - fh0) / fh);
  float fy = yy < fh0 ? yy : yy - fh0 - (fl - 1.0) * fh;
  float ci = floor(q.x / cw);
  vec2 cp = vec2(q.x - ci * cw, fy);
  vec3 wall = tint * (0.88 + 0.2 * fbm(q * 0.15 + seed * 7.0));
  msAge(wall, vQm + seed * 40.0, vQm.y, 0.8);
  if (type == 3) wall = (fl < 0.5 && (flags & 2) != 0) ? vec3(0.09) : wall;
  vec3 c = wall;
  float r = 0.9;
  vec3 e = vec3(0.0);
  bool blank = (flags & 4) != 0;
  float h1 = h21(vec2(ci, fl) + seed * 19.0);
  if (yy < 0.0) {
    c = type == 2 ? vec3(0.20, 0.10, 0.09) : vec3(0.15, 0.15, 0.14);
  } else if (fl >= lv) {
    if (type == 3) c = vec3(0.80, 0.80, 0.78);
  } else {
    float win = 0.0;
    vec4 wr = vF1;
    if (type == 2 && fl == 0.0) wr = vec4(wr.x, 1.0, wr.z, 3.0);
    if (!blank) win = inRect(cp, wr);
    bool stair = (flags & 1) != 0 && mod(ci - 1.0, 4.0) < 0.5 && type <= 1;
    if (stair) win = inRect(cp, vec4(cw * 0.5 - 0.55, 1.45, cw * 0.5 + 0.55, 2.55)) * step(0.5, fl);
    float ph = seed < 0.5 ? 0.0 : 1.0;
    bool balc = (flags & 2) != 0 && fl > 0.0 && type <= 1 && !stair && !blank
      && (type == 0 ? mod(ci + ph, 2.0) < 0.5 : mod(ci + ph, 3.0) < 1.5);
    if (type == 3 && !blank) {
      float glazed = step(mod(ci, seed < 0.5 ? 3.0 : 2.0), 0.5) * step(0.5, fl);
      if (glazed > 0.5) win = inRect(cp, vec4(0.15, 0.0, cw - 0.15, fh - 0.3));
      if (fl < 0.5 && (flags & 2) != 0) win = inRect(cp, vec4(0.25, 0.05, cw - 0.25, 3.5));
      c *= 1.0 - 0.25 * (1.0 - step(0.12, abs(fy)));
    }
    bool done = false;
    if (balc) {
      float rail = inRect(cp, vec4(0.18, 0.0, cw - 0.18, 1.0));
      float upper = inRect(cp, vec4(0.18, 1.0, cw - 0.18, fh - 0.18));
      vec3 rc = h1 < 0.5 ? pow(tint, vec3(0.4545)) : mix(vec3(0.62, 0.62, 0.57), vec3(0.8, 0.8, 0.78), h1);
      if (type == 1) rc = vec3(0.60, 0.60, 0.58);
      if (rail > 0.5) { c = pow(rc, vec3(2.2)); done = true; }
      else if (upper > 0.5) win = 1.0;
    }
    if (!done && type == 2 && mod(ci, 2.0) < 0.5 && fl > 0.0 && (1.0 - step(0.28, abs(q.x - ci * cw))) > 0.5) {
      c = vec3(0.80, 0.78, 0.72); done = true;
    }
    if (!done && win > 0.5) {
      float lit = step(h1, 0.3) * uNight;
      float tl = step(0.45, h21(vec2(ci * 3.0, fl) + seed));
      c = mix(vec3(0.02), vec3(0.18, 0.18, 0.17), tl);
      r = 0.08; gMir = 1.0;
      e = lit * vec3(1.0, 0.7, 0.4) * 0.6;
    } else if (!done && type <= 1) {
      float ed = min(min(cp.x, cw - cp.x), min(cp.y, fh - cp.y));
      c *= 1.0 - 0.3 * (1.0 - smoothstep(0.02, 0.05, ed));
    }
  }
  // past ~400 m the grid is under a few pixels a cell: fade it into its average (a tinted box) instead of shimmering
  vec2 px = fwidth(q);
  float fw = smoothstep(0.16, 0.36, length(px) / cw), lw;
  if (fw > 0.5) gMir = 0.0;
  vec3 fcol = farWall(vec2(q.x, yy - fh0), px, cw, fh, vF1, (lv - 1.0) * fh + 1.0, tint, seed, blank, lw);
  if (yy < 0.0) fcol = c;
  alb = mix(c, fcol, fw);
  rough = mix(r, 0.75, fw);
  emis = mix(e, lw * farLit(vec2(ci, fl), seed, px, cw) * uNight * vec3(1.0, 0.7, 0.4) * 0.6, fw) + farFill(alb, length(vViewPosition), uNight);
}
`;

// light thrown back by the sunny ground and the houses across the yard: a wall in the shade is not sky blue
const BOUNCE = `#include <lights_fragment_maps>
#if defined( RE_IndirectDiffuse )
if (gUp > 0.5) {
#if NUM_DIR_LIGHTS > 0
  float bs = smoothstep(-0.05, 0.35, dot(normal, directionalLights[0].direction));
#else
  float bs = 0.0;
#endif
  vec3 bw = mix(vec3(2.1, 1.68, 1.22), vec3(1.12, 1.04, 0.95), bs);
#ifdef CITY_LIGHT
  bw = mix(bw, mix(vec3(1.36, 1.20, 1.0), vec3(1.0), bs), uCity.z);     // cityLight.js knows how much really comes back
#endif
  irradiance *= bw; iblIrradiance *= bw; }
#endif`;
function makeWallMaterial(tex, shared, panelMode, bars = false) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0 });
  mat.defines = panelMode ? { SOV_PANEL: '' } : bars ? { SOV_BARS: '' } : {};
  if (bars) mat.side = THREE.DoubleSide;
  mat.customProgramCacheKey = () => (panelMode ? 'sov-wall-panel' : bars ? 'sov-wall-bars' : 'sov-wall-box');
  mat.onBeforeCompile = (sh) => {
    msUniforms(sh.uniforms);
    sh.uniforms.tSigns = { value: tex.signs };
    sh.uniforms.uSignGrid = { value: tex.signGrid };
    sh.uniforms.uNight = shared.uNight;
    sh.uniforms.uSnow = shared.uSnow;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${WALL_VERT_PARS}`)
      .replace('#include <begin_vertex>', WALL_BEGIN);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${WALL_FRAG}`)
      .replace('#include <map_fragment>', `vec3 sAlb; float sRough; float sMetal; vec3 sN;\nvec3 sEm;\nsovWall(sAlb, sRough, sMetal, sN, sEm);\ndiffuseColor.rgb = sAlb;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = sRough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = sMetal;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(sN, 0.0)).xyz);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += sEm;')
      .replace('#include <lights_fragment_maps>', BOUNCE);
  };
  if (panelMode) {
    const dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    dm.defines = { SOV_PANEL: '' };
    dm.customProgramCacheKey = () => 'sov-wall-panel-depth';
    dm.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>\n${WALL_VERT_PARS}`)
        .replace('#include <begin_vertex>', WALL_BEGIN);
    };
    mat.userData.depth = dm;
  }
  return mat;
}

function makeGlassMaterial(shared) {
  const mat = new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 0.05, metalness: 0, envMapIntensity: 1.25 });
  mat.customProgramCacheKey = () => 'sov-glass';
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = shared.uNight;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${GLASS_VERT_PARS}`)
      .replace('#include <begin_vertex>', GLASS_BEGIN);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${MIRROR_PARS}${GLASS_FRAG}`)
      .replace('#include <map_fragment>', `vec3 gAlb; float gRough; float gMetal; vec3 gEm; vec3 gN;\nsovGlass(gAlb, gRough, gMetal, gEm, gN);\ndiffuseColor.rgb = gAlb;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = gMetal;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(gN, 0.0)).xyz);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += gEm;');
    sh.fragmentShader = mirrorGlass(sh.fragmentShader, 'vWPos', 'gN');
  };
  return mat;
}

function makeFarMaterial(shared) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0, envMapIntensity: 0.9 });
  mat.customProgramCacheKey = () => 'sov-far';
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = shared.uNight;
    sh.uniforms.uSnow = shared.uSnow;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${FAR_VERT_PARS}`)
      .replace('#include <begin_vertex>', FAR_BEGIN);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${MIRROR_PARS}${MS_PARS}${FAR_FRAG}`)
      .replace('#include <map_fragment>', `vec3 fAlb; float fRough; vec3 fEm;\nsovFar(fAlb, fRough, fEm);\ndiffuseColor.rgb = fAlb;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = fRough;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += fEm;')
      .replace('#include <lights_fragment_maps>', BOUNCE);
    msUniforms(sh.uniforms);
    sh.fragmentShader = mirrorGlass(sh.fragmentShader.replace('#include <lights_physical_fragment>', 'gFace = inverseTransformDirection(normal, viewMatrix);\n#include <lights_physical_fragment>'), 'vWPos', 'gFace');
  };
  return mat;
}

function makeRoofMaterial(shared) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0.45, vertexColors: true });
  mat.customProgramCacheKey = () => 'sov-tinroof';
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uSnow = shared.uSnow;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aUp;\nvarying float vSnowy;\nvarying float vNew;\nvarying vec2 vRU;\nvarying vec3 vRW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSnowy = min(aUp, 1.0) * step(0.2, normal.y);\nvNew = step(1.5, aUp);\nvRU = uv;\nvRW = (modelMatrix * vec4(position, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${NOISE_GLSL}\nuniform float uSnow;\nvarying float vSnowy;\nvarying float vNew;\nvarying vec2 vRU;\nvarying vec3 vRW;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  float seam = 1.0 - smoothstep(0.0, 0.02, abs(fract(vRU.x / 0.6) - 0.5) * 0.6 - 0.27);
  float rs = smoothstep(0.6, 0.85, fbm(vRW.xz * 0.5 + vRW.y)) * (1.0 - vNew);
  diffuseColor.rgb *= (0.85 + 0.25 * vnoise(vRW.xz * 0.3)) * (1.0 - 0.25 * seam);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.14, 0.06), rs * 0.8);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.50, 0.54, 0.60), uSnow * vSnowy);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.45, 0.9, rs);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(0.5, 0.05, rs) * (1.0 - uSnow * vSnowy);');
  };
  return mat;
}

// ---------------------------------------------------------------- dynamic instanced mesh

class DynInst {
  constructor(holder, name, geo, mat, specs, { castShadow = false, depth = null, min = 256 } = {}) {
    Object.assign(this, { holder, name, geo, mat: soften(mat), specs, castShadow, depth, min });
    this.cap = 0;
    this.mesh = null;
    primeLater(() => { if (this.mesh) return null; const min = this.min; this.min = 16; this._alloc(1); this.min = min; return this.mesh; });
  }
  _alloc(n) {
    if (this.mesh) { this.holder.remove(this.mesh); this.mesh.dispose(); this.mesh.geometry.dispose(); }
    this.cap = Math.max(this.min, Math.ceil(n * 1.4));
    const g = this.geo.clone();
    this.attrs = this.specs.map((nm) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(this.cap * 4), 4);
      a.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(nm, a);
      return a;
    });
    g.setAttribute('aF', this.fade = fadeAttr(this.cap));
    const m = new THREE.InstancedMesh(g, this.mat, this.cap);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.name = this.name;
    m.frustumCulled = false;
    m.castShadow = this.castShadow;
    m.receiveShadow = true;
    if (this.depth) m.customDepthMaterial = this.depth;
    addTwin(m);
    this.holder.add(m);
    this.mesh = m;
  }
  // chunks: [{ n, mat: Float32Array, attr: Float32Array[] }]; fade: the time of change of each (fade.js)
  set(chunks, fade = null) {
    let n = 0;
    for (const c of chunks) n += c.n;
    if (n > this.cap) this._alloc(n);
    if (!this.mesh) return;
    let o = 0;
    for (const [q, c] of chunks.entries()) {
      if (!c.n) continue;
      this.fade.array.fill(fade ? fade[q] : 0, o, o + c.n);
      this.mesh.instanceMatrix.array.set(c.mat, o * 16);
      for (let k = 0; k < this.attrs.length; k++) this.attrs[k].array.set(c.attr[k], o * 4);
      o += c.n;
    }
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    for (const a of [this.mesh.instanceMatrix, ...this.attrs, this.fade]) {
      a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize);      // not the whole capacity
      a.needsUpdate = true;
    }
  }
}

// ---------------------------------------------------------------- LOD manager

const MODS = ['panels', 'lite', 'flat', 'boxes', 'fine', 'bars', 'glass', 'dishes'];

class SovietHouseSet {
  constructor(holder, houses, mats, builder) {
    Object.assign(this, { holder, houses, builder, shared: builder.shared });
    this.cache = new Map();       // house * 2 + tier -> modules
    this.near = new Map();        // shown now: house -> tier
    this.want = new Map();
    this.swaps = new Swaps();
    this.queue = [];
    this._lx = 1e9; this._lz = 1e9;
    this.hasUp = houses.some((h) => h.up);
    this.planned = !this.hasUp;
    this.stats = { gen: 0, apply: 0 };       // worst ms of one house / of one refill since the first frame
    const pg = panelGeometry(), bg = new THREE.BoxGeometry(1, 1, 1), qg = quadGeometry();
    const P4 = ['aDim', 'aHole', 'aTint', 'aMisc'], depth = mats.panel.userData.depth, u = this.hasUp;
    this.panels = new DynInst(holder, 'SovPanels', pg, mats.panel, P4, { castShadow: true, depth, min: u ? 5000 : 256 });
    this.boxes = new DynInst(holder, 'SovBoxes', bg, mats.box, ['aTint', 'aMisc'], { castShadow: true, min: u ? 14000 : 256 });
    this.glass = new DynInst(holder, 'SovGlass', qg, mats.glass, ['aG0', 'aG1', 'aG2'], { castShadow: false, min: u ? 9000 : 256 });
    this.far = new DynInst(holder, 'SovFar', qg, mats.far, ['aF0', 'aF1', 'aF2', 'aF3'], { castShadow: false });
    this.dishes = new DynInst(holder, 'SovDishes', dishGeometry(), new THREE.MeshStandardMaterial({ color: 0xc9c9c4, roughness: 0.45, metalness: 0.25 }), [], { castShadow: true });
    if (u) {
      const bq = new THREE.PlaneGeometry(1, 1); bq.translate(0.5, 0.5, 0);
      this.lite = new DynInst(holder, 'SovLite', panelLiteGeometry(false), mats.panel, P4, { min: 7000 });
      this.flat = new DynInst(holder, 'SovFlat', panelLiteGeometry(true), mats.panel, P4, { castShadow: true, depth, min: 5000 });
      this.fine = new DynInst(holder, 'SovFine', bg, mats.box, ['aTint', 'aMisc'], { min: 12000 });
      this.bars = new DynInst(holder, 'SovBars', bq, mats.bars, ['aTint', 'aMisc'], { min: 1500 });
    }
    if (this.planned) this._far();
  }
  // the cells from Blender have arrived: houses near by are put together once more
  useKit(...mats) {
    this.kit = {};
    for (const [k, g] of Object.entries(KIT.geo)) this.kit[k] = new DynInst(this.holder, `Kit_${k}`, g, mats[KIT.set[k]], KIT_ATTR, { castShadow: !(TW.ready && /blank|plinth|par|door$|lrail|quoin|trim$/.test(k)), min: 64 });      // flat ones: the box of towers.js casts for them
    for (const q of [...this.cache.keys()]) if (!(q & 1) && (this.houses[q >> 1].series || this.houses[q >> 1].kind === 'stal')) this.cache.delete(q);
    this.queue = [...this.want].filter(([i, t]) => !this.cache.has(i * 2 + t));
    this.dirty = true;
  }
  // far quads keep fixed slots; a house shown near has its slots marked as gone, so a change touches five instances, not the city
  _far() {
    let o = 0;
    this.farChunks = this.houses.map((h) => { const a = new Acc(4); if (inCells(h)) ; else if (h.series) genFarUp(h, a); else genFar(h, a); const c = a.pack(); c.at = o; o += c.n; return c; });
    this.far.set(this.farChunks);
    if (TW.ready) this.towers = new Towers(this.holder, this.houses, this.shared, BOUNCE, { facades, jointOf, hashN, balcony });
  }
  _farFade(i, f) {
    const c = this.farChunks[i], a = this.far.fade;
    this.towers?.fade(i, f);
    if (!c.n) return;
    a.array.fill(f, c.at, c.at + c.n);
    a.addUpdateRange(c.at, c.n);
    a.needsUpdate = true;
  }
  _dist(h, x, z) {
    const dx = x - h.cx, dz = z - h.cz;
    const lx = dx * h.cos + dz * h.sin, lz = -dx * h.sin + dz * h.cos;
    const ex = Math.max(0, Math.abs(lx) - h.L / 2), ez = Math.max(0, Math.abs(lz) - h.D / 2);
    return Math.hypot(ex, ez);
  }
  // sides, shops and extensions need the streets, trees and cars of the upper city: once, before Uptown.release()
  plan(d) {
    if (this.planned) return;
    this.planned = true;
    const t = performance.now();
    const qs = d.quarters || [], q = new Map();
    for (const h of this.houses) if (h.up) {
      if (!q.has(h.rec)) q.set(h.rec, quarterOf(qs, h.rec.ctr[0], h.rec.ctr[1]));
      styleUp(h, q.get(h.rec));
      const k = h.series || h.kind;
      this.counts[k] = (this.counts[k] || 0) + 1;
    }
    this.stats.plan = planUp(this.houses, d, this.builder.physics);
    if (FX_CFG.details) this.builder.details = this.details = new CityDetails(this, d, this.builder.physics, this.stats.plan.free);
    delete this.stats.plan.free;
    addHipRoofs(this.houses.filter((h) => h.slate), this.holder, this.shared);
    this._far();
    this.stats.art = buildArt(this.houses, this.holder, this.shared);
    this.stats.planMs = Math.round(performance.now() - t);
    for (const h of this.houses) if (h.rec) h.rec.outer = null;
  }
  update(x, z, step = 3.0) {
    if (!this.planned) return;
    this.details?.update(x, z);
    const mx = Math.abs(x - this._lx), mz = Math.abs(z - this._lz);
    if (mx >= step || mz >= step) {
      const jump = Math.max(mx, mz) > 60;
      this._lx = x; this._lz = z;
      const want = new Map();
      for (let i = 0; i < this.houses.length; i++) {
        const h = this.houses[i], d = this._dist(h, x, z), was = this.want.get(i);
        if (d > (was === undefined ? NEAR_IN : NEAR_OUT)) continue;
        want.set(i, (h.up || h.series || (h.kind === 'stal' && inCells(h))) && d > (was === 0 ? UP_T0_OUT : UP_T0) ? 1 : 0);
      }
      let changed = want.size !== this.want.size;
      for (const [i, t] of want) if (this.want.get(i) !== t) changed = true;
      if (changed) {
        this.want = want;
        this.dirty = true;
        this.queue = [...want].filter(([i, t]) => !this.cache.has(i * 2 + t)).sort((a, b) => this._dist(this.houses[a[0]], x, z) - this._dist(this.houses[b[0]], x, z));
        if (jump) { for (const [i, t] of this.queue) this._mods(i, t); this.queue.length = 0; this._apply(true); return; }
      }
    }
    if (this.swaps.rested()) this.dirty = true;       // what has gone leaves the lists
    if (!this.dirty) return;
    // one frame builds houses for up to 3 ms, the refill waits for a frame of its own
    if (this.queue.length) {
      const t0 = performance.now();
      do { const [i, t] = this.queue.shift(); this._mods(i, t); } while (this.queue.length && performance.now() - t0 < 3);
      this.stats.gen = Math.max(this.stats.gen, performance.now() - t0);
      return;
    }
    const t0 = performance.now();
    this._apply();
    this.stats.apply = Math.max(this.stats.apply, performance.now() - t0);
  }
  _mods(i, tier) {
    const k = i * 2 + tier;
    let m = this.cache.get(k);
    if (!m) {
      const h = this.houses[i];
      m = h.series ? genUp(h, tier) : tier && h.kind === 'stal' ? {} : genModules(h, tier);
      if (tier && !h.series && m.panels) { m.lite = m.panels; m.panels = null; }
      this.cache.set(k, m);
      if (this.cache.size > 90) {
        for (const q of this.cache.keys()) { if (this.want.get(q >> 1) !== (q & 1)) { this.cache.delete(q); break; } }
      }
    }
    return m;
  }
  // at once: after a jump across the map nobody has seen the old look
  _apply(once = false) {
    const W = this.swaps, FAR = 2, look = (m, i) => (m.has(i) ? m.get(i) : FAR);
    W.sweep();
    if (once) W.m.clear();
    // the cells of towers.js stay on the wall of a house in its second tier
    const wall = (l, i) => l === FAR || (l === 1 && inCells(this.houses[i]));
    for (const i of new Set([...this.near.keys(), ...this.want.keys()])) {
      const from = look(this.near, i), to = look(this.want, i);
      if (from === to) continue;
      const f = once || !SPAN ? null : W.start(i, from, to, { m: from === FAR ? null : this._mods(i, from) }), a = wall(from, i), b = wall(to, i);
      if (a !== b || f) this._farFade(i, a && b ? 0 : !a && !b ? GONE : !f ? (b ? 0 : GONE) : b ? f.s : -f.s);
    }
    const mods = [], fade = [];
    for (const [i, t] of this.want) { mods.push(this._mods(i, t)); fade.push(W.m.get(i)?.s || 0); }
    for (const f of W.m.values()) if (f.m) { mods.push(f.m); fade.push(-f.s); }
    const put = (set, get) => { const c = [], t = []; mods.forEach((m, k) => { const q = get(m); if (q) { c.push(q); t.push(fade[k]); } }); set.set(c, t); };
    for (const k of MODS) if (this[k]) put(this[k], (m) => m[k]);
    if (this.kit) for (const k in this.kit) put(this.kit[k], (m) => m.kit?.[k]);
    this.near = new Map(this.want);
    this.dirty = false;
  }
}

// ---------------------------------------------------------------- entry

function loadTex(loader, url) {
  return new Promise((res) => loader.load(url, (t) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    res(t);
  }, undefined, () => res(null)));
}

function addHipRoofs(houses, holder, shared) {
  // hipped tin roofs: one merged mesh, every distance
  const pos = [], nor = [], uv = [], col = [], snow = [];
  for (const h of houses) {
    const n0 = pos.length;
    hipRoof(h, pos, nor, uv);
    for (let i = n0; i < pos.length; i += 3) { col.push(h.roofTint[0], h.roofTint[1], h.roofTint[2]); snow.push(h.look ? 2 : h.up ? 1 : 0); }
  }
  if (pos.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('aUp', new THREE.Float32BufferAttribute(snow, 1));
    const m = new THREE.Mesh(g, makeRoofMaterial(shared));
    m.name = 'SovHipRoofs';
    m.castShadow = true;
    m.receiveShadow = true;
    holder.add(m);
  }
}

// a tower as deep as it is long: these cells know long sides and ends, highEdge() of publicHouses.js goes round it with balconies
const square = (b, o) => TW.ready && newTower(b) && o.D >= 22 && o.L < o.D * 1.7;

// lists: [{ buildings, ctx, skip }]; returns the Set of OSM ids now carried by a procedural house
export async function buildSovietHouses(builder, lists, holder) {
  if (FX_CFG.towers) await loadTowers(/[?&]lite=1/.test(location.search)).catch((e) => console.warn('towers', e));
  const used = new Set();
  const houses = [];
  const counts = { khr: 0, p105: 0, stal: 0, elit: 0 };
  const upCounts = { records: 0, wings: 0 };
  // with the upper city on board (not on phones) there are cells from Blender for the old centre too
  const cells = TW.low = TW.ready && FX_CFG.kit && lists.some((l) => l.buildings.some((b) => b.up));
  for (const { buildings, ctx, skip } of lists) {
    for (const b of buildings) {
      if (skip && skip(b)) continue;
      if (!TW.ready && newTower(b)) continue;    // no facade cells (phones, ?towers=0): publicHouses.js
      const ups = b.up ? fitUp(b) : null;
      if (ups?.length === 1 && square(b, ups[0].o)) continue;
      if (ups) {
        const rec = { id: Number(b.id) || 1, name: b.name, levels: b.levels, look: b.look, tints: b.tints, shops: Boolean(b.shops), outer: b.outer, ctr: b.outer.reduce((a, p) => [a[0] + p[0] / b.outer.length, a[1] + p[1] / b.outer.length], [0, 0]) };
        ups.forEach((f, k) => {
          const h = linkUp(describe({ ...b, id: rec.id + k * 1e-3 }, f, Number(b.base || 0) + SIDEWALK_Y), rec, ups, k);
          towerLook(h, hashN) || eliteLook(h, hashN);
          houses.push(h);
          upCounts.wings++;
        });
        upCounts.records++;
        used.add(Number(b.id));
        builder.physics.addBuildingPoly(b.outer, Number(b.base), Number(b.base) + houses[houses.length - 1].top);
        continue;
      }
      const fit = b.up ? null : fitHouse(b);
      if (!fit || square(b, fit.o)) continue;
      const h = describe(b, fit, Number(b.base || 0) + SIDEWALK_Y);
      if (cells && h.kind === 'khr') {
        styleUp(linkUp(h, { id: h.id, name: b.name, levels: b.levels, shops: false, outer: b.outer, ctr: [h.cx, h.cz] }, [fit], 0), CENTRE);
        h.up = 0;                                    // its sides are known without the streets
        if (FX_CFG.details) h.det = 1;
      }
      towerLook(h, hashN) || eliteLook(h, hashN);
      houses.push(h);
      counts[h.kind]++;
      used.add(Number(b.id));
      builder.physics.addBuildingPoly(b.outer, Number(b.base), Number(b.base) + h.top);
      if (!ctx) {
        let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
        for (const p of b.outer) {
          minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
          minZ = Math.min(minZ, p[1]); maxZ = Math.max(maxZ, p[1]);
        }
        builder.landmarkRects.push({ minX: minX - 2, maxX: maxX + 2, minZ: minZ - 2, maxZ: maxZ + 2 });
      }
    }
  }
  if (!houses.length) return used;
  const L = builder.texLoader || new THREE.TextureLoader();
  const blank = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1);
  blank.needsUpdate = true;
  makeSignAtlas();
  const tex = {
    signs: SIGNS.tex || blank, signGrid: new THREE.Vector3(SIGNS.cols, SIGNS.rows, SIGNS.tex ? SIGNS.n : 0),
  };
  const shared = builder.shared;
  const mats = {
    panel: makeWallMaterial(tex, shared, true),
    box: makeWallMaterial(tex, shared, false),
    bars: makeWallMaterial(tex, shared, false, true),
    glass: makeGlassMaterial(shared),
    far: makeFarMaterial(shared),
  };
  addHipRoofs(houses.filter((h) => h.kind === 'stal' || h.look === 1), holder, shared);
  const set = new SovietHouseSet(holder, houses, mats, builder);
  builder.lodSets.push(set);
  if (!set.planned) {
    // Uptown joins the list at the end of its build(), its data still whole: the moment to plan
    const list = builder.lodSets;
    list.push = (...a) => {
      const n = Array.prototype.push.apply(list, a), up = a.find((x) => x.d?.lanes && x.d.trees);
      if (up) { delete list.push; set.plan(up.d); }
      return n;
    };
  }
  if (FX_CFG.kit && set.hasUp) loadPanelKit().then(() => set.useKit(makeKitMaterial(shared, BOUNCE), makeKitMaterial(shared, BOUNCE, true))).catch((e) => console.warn('panel kit', e));
  builder.sovietHouses = set;
  builder.stats.typical = houses.length;
  builder.stats.sovietHouses = counts;
  set.counts = upCounts;
  builder.stats.sovietUp = Object.assign(upCounts, { perf: set.stats });
  return used;
}
