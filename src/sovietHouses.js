import * as THREE from 'three';
import { NOISE_GLSL } from './shaders.js';
import { SIDEWALK_Y } from './config.js';
import { footprintObb } from './typicalHouses.js';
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
    if (o.D >= 10 && o.D <= 15.5 && o.L >= 24) return 'p105';
    return o.D >= 12 && o.D <= 30 ? 'elit' : null;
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
  stal: { cell: 3.0, fh: 3.2, fh0: 3.5, P: 0.9, parapet: 0, win: [1.4, 2.1], sill: 0.8, rev: 0.3 },
  elit: { cell: 3.4, fh: 3.0, fh0: 4.4, P: 0.15, parapet: 1.3, win: [1.6, 1.6], sill: 0.8, rev: 0.2 },
};

// wall kinds (wall shader): 0 khr panel, 1 105 panel, 2 plaster, 3 rusticated plaster, 4 brick, 5 vent facade / bands,
// 6 plinth, 7 raw concrete, 8 painted metal sheet, 9 roofing felt, 10 galvanized tin, 11 AC unit, 12 rusty steel,
// 13 granite, 14 barrier boom
// glass styles (glass shader): 0 old wood 3-leaf, 1 PVC white, 2 PVC brown, 3 balcony door + window, 4 stair window,
// 5 metal door, 6 shop window / glass door, 7 aluminium glazing with spandrel, 8 home-made balcony glazing,
// 9 stalinka tall wood window, 10 roof-exit door

const PAL = {
  khr: [[0.66, 0.65, 0.62], [0.70, 0.65, 0.57], [0.71, 0.62, 0.58], [0.70, 0.67, 0.58], [0.62, 0.62, 0.60], [0.72, 0.69, 0.63]],
  p105: [[0.80, 0.80, 0.78], [0.76, 0.77, 0.76], [0.82, 0.79, 0.72], [0.74, 0.76, 0.78]],
  stal: [[0.88, 0.64, 0.36], [0.90, 0.70, 0.50], [0.84, 0.58, 0.50], [0.70, 0.74, 0.56], [0.86, 0.76, 0.52], [0.80, 0.68, 0.58]],
  elit: [[0.80, 0.68, 0.52], [0.64, 0.36, 0.25], [0.88, 0.86, 0.82], [0.36, 0.36, 0.38], [0.72, 0.56, 0.42]],
};
const RAIL = [[0.52, 0.60, 0.55], [0.50, 0.56, 0.64], [0.80, 0.80, 0.78], [0.44, 0.33, 0.25], [0.58, 0.58, 0.56], [0.62, 0.46, 0.36], [0.74, 0.73, 0.66], [0.40, 0.42, 0.40]];
const FRAME_WOOD = [[0.86, 0.85, 0.80], [0.80, 0.78, 0.70], [0.42, 0.26, 0.14], [0.70, 0.72, 0.68]];
const DOORS = [[0.30, 0.18, 0.11], [0.20, 0.28, 0.22], [0.36, 0.36, 0.38], [0.40, 0.14, 0.12], [0.18, 0.18, 0.20]];

// ---------------------------------------------------------------- module accumulators

class Acc {
  constructor(nAttr) { this.n = 0; this.mat = []; this.attr = Array.from({ length: nAttr }, () => []); }
  push(m, ...vs) {
    this.n++;
    for (let i = 0; i < 16; i++) this.mat.push(m.elements[i]);
    for (let k = 0; k < vs.length; k++) this.attr[k].push(vs[k][0], vs[k][1], vs[k][2], vs[k][3]);
  }
  pack() {
    return { n: this.n, mat: new Float32Array(this.mat), attr: this.attr.map((a) => new Float32Array(a)) };
  }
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
    id, kind, S, o, L: o.L, D: o.D, levels, H, y0, tint, seed: r(), r,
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

function genModules(h) {
  const panels = new Acc(4), boxes = new Acc(2), glass = new Acc(3), dishes = new Acc(0);
  const S = h.S, r = rngOf(h.id * 7 + 13), g0 = h.y0;
  const fac = facades(h);
  const dirt = 0.6 + h.seed * 0.6;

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
          if (i % 2 === 0) {
            const sc = lin(pick(rngOf(h.id + i * 7), [[0.80, 0.12, 0.10], [0.10, 0.30, 0.65], [0.12, 0.50, 0.25], [0.92, 0.75, 0.10], [0.92, 0.92, 0.90], [0.15, 0.15, 0.16], [0.85, 0.40, 0.10]]));
            box(fw, x + 0.2, Math.min(fw.len, x + 2 * w) - 0.2, 3.62, 4.3, 0, 0.12, 15, sc, hashN(h.id, i, 15), 0);
          }
          if (i === 0 && h.kind === 'p105') box(fw, 0.1, fw.len - 0.1, 3.5, 3.56, 0, 1.1, 8, lin(pick(r, [[0.18, 0.40, 0.30], [0.55, 0.15, 0.12], [0.30, 0.32, 0.40]])), 0.3, 1);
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
        // owners who insulated their flat from outside: foam + coloured plaster over the panel, no joints
        let wTint = h.tint, wKind = wallKind, wSeams = seams;
        if ((h.kind === 'khr' || h.kind === 'p105') && f > 0 && hashN(h.id, aptKey, 21) < 0.09) {
          wTint = lin(pick(rngOf(aptKey + h.id), [[0.86, 0.76, 0.60], [0.84, 0.70, 0.62], [0.80, 0.80, 0.74], [0.72, 0.78, 0.70]]));
          wKind = 2; wSeams = 0;
        }
        const ww = S.win[0], wh = h.kind === 'stal' && f === 0 ? 2.1 : S.win[1];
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
          const glazedB = hashN(h.id, key, 6) < 0.5;
          const rc = lin(pick(r, RAIL)), rust = r() * r() * (glazedB ? 0.6 : 1.0);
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
  return { panels: panels.pack(), boxes: boxes.pack(), glass: glass.pack(), dishes: dishes.pack() };
}

// ---------------------------------------------------------------- far facade quads (one per facade + roof)

function genFar(h, out) {
  const S = h.S;
  const fac = facades(h);
  const T = { khr: 0, p105: 1, stal: 2, elit: 3 }[h.kind];
  const topY = h.kind === 'stal' ? h.wallTop : h.wallTop + S.parapet + 0.05;
  for (const fw of fac) {
    const n = Math.max(1, Math.round(fw.len / S.cell));
    const w = fw.len / n;
    const blank = fw.side >= 2 && (h.kind === 'khr' || h.kind === 'p105');
    const flags = (fw.side === 0 ? 1 : 0) + (fw.side === 1 || (fw.side === 0 && h.bothBalc) ? 2 : 0) + (blank ? 4 : 0);
    _m.multiplyMatrices(fw.W, _t.makeTranslation(0, -0.6, 0)).multiply(_s.makeScale(fw.len, topY + 0.6, 1));
    const hx0 = w / 2 - S.win[0] / 2;
    out.push(_m, [w, S.fh, S.P + 0.6, h.levels], [hx0, S.sill, hx0 + S.win[0], S.sill + S.win[1]], [T, h.seed, flags, S.fh0],
      [h.tint[0], h.tint[1], h.tint[2], h.wallTop + 0.6]);
  }
  if (h.kind !== 'stal') {
    _m.multiplyMatrices(h.H, _t.makeTranslation(-h.L / 2, h.wallTop + 0.12, h.D / 2));
    _m.multiply(_r.makeRotationX(-Math.PI / 2)).multiply(_s.makeScale(h.L, h.D, 1));
    out.push(_m, [h.L, h.D, 0, 0], [0, 0, 0, 0], [T, h.seed, 8, 0], [0.05, 0.05, 0.05, 0]);
  }
}

// hipped tin roof (stalinka), merged for all houses
function hipRoof(h, pos, nor, uv) {
  const ov = 0.6;
  const a = h.L / 2 + ov, b = h.D / 2 + ov, y0 = h.wallTop, rh = Math.min(4.5, h.D * 0.32);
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
  tri(c[0], c[1], r1); tri(c[0], r1, r0);          // front
  tri(c[2], c[3], r0); tri(c[2], r0, r1);          // back
  tri(c[1], c[2], r1);                             // right
  tri(c[3], c[0], r0);                             // left
  // eave soffit (underside), so the roof is closed from below
  for (const [p, q, s] of [[c[0], c[2], c[1]], [c[0], c[3], c[2]]]) tri(p, q, s);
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
  const t = new THREE.CanvasTexture(c);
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
  vLoc = (position + 0.5) * vSize;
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
${NOISE_GLSL}
uniform sampler2D tConc;
uniform sampler2D tConcN;
uniform sampler2D tPlas;
uniform sampler2D tPlasN;
uniform sampler2D tSigns;
uniform vec3 uSignGrid;
uniform float uNight;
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
  int part = int(vPart + 0.5);
  float seed = vMiscV.z;
  float ground = vMiscV.w;
  float gy = vWPos.y - ground;
  float dirt = vTintV.a;
  vec3 tint = vTintV.rgb;
  vec3 tn = vec3(0.0, 0.0, 1.0);
  float nStr = 0.6;
  alb = tint; rough = 0.92; metal = 0.0; em = vec3(0.0);
  // the CC0 concrete / plaster scans carry the micro detail (normals), the shader the large-scale story
  vec3 cc = texture(tConc, fuv * vec2(0.5, 1.0) * 0.55).rgb;
  vec3 cn = texture(tConcN, fuv * vec2(0.5, 1.0) * 0.55).xyz * 2.0 - 1.0;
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
    float l = (sovLum(cc) - 0.52) * 6.0;
    alb = tint * (1.0 + 0.10 * l) * (0.86 + 0.22 * big) * (0.95 + 0.1 * mid);
    // panel to panel: +-6 % in tone, a little in hue (different batches of the same concrete)
    float pr2 = fract(vPanelRnd * 7.31);
    alb *= (0.94 + 0.12 * vPanelRnd) * vec3(1.0 + 0.04 * (pr2 - 0.5), 1.0, 1.0 - 0.04 * (pr2 - 0.5));
    if (kind == 1) alb *= 0.96 + 0.08 * vnoise(fuv * 14.0);        // pebble-dash of the 105 series
    tn = normalize(vec3(cn.xy * (kind == 1 ? 1.4 : 1.0), 1.0));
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
    vec3 pc = texture(tPlas, fuv * 0.45).rgb;
    vec3 pn = texture(tPlasN, fuv * 0.45).xyz * 2.0 - 1.0;
    float l = (sovLum(pc) - 0.83) * 8.0;
    alb = tint * (1.0 + 0.08 * l) * (0.88 + 0.2 * big);
    // faded patches of old paint
    float patchM = smoothstep(0.55, 0.75, fbm(fuv * 0.6 + seed * 11.0));
    alb = mix(alb, alb * vec3(1.04, 1.02, 0.96) * 1.06, patchM * 0.6);
    tn = normalize(vec3(pn.xy * 1.2, 1.0));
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
    vec2 bs = vec2(0.26, 0.077);
    float row = floor(fuv.y / bs.y);
    vec2 bc = vec2(fuv.x / bs.x + mod(row, 2.0) * 0.5, fuv.y / bs.y);
    vec2 bid = floor(bc);
    vec2 bf = fract(bc);
    float r1 = h21(bid + seed * 31.0);
    vec2 jw = vec2(0.012 / bs.x, 0.012 / bs.y);
    float joint = 1.0 - (smoothstep(0.0, jw.x, bf.x) * smoothstep(0.0, jw.x, 1.0 - bf.x) * smoothstep(0.0, jw.y, bf.y) * smoothstep(0.0, jw.y, 1.0 - bf.y));
    vec3 brick = tint * (0.86 + 0.26 * r1) * (0.92 + 0.12 * big);
    vec3 mortar = mix(vec3(0.62, 0.60, 0.56), tint, 0.25);
    // joints alias away at a distance: blend to their average by the footprint of a brick on screen
    float fw = clamp(length(fwidth(bc)) * 1.5, 0.0, 1.0);
    joint = mix(joint, 0.2, fw);
    alb = mix(brick, mortar, joint);
    tn = normalize(vec3(cn.xy * 0.6, 1.0) + vec3((bf.x < 0.5 ? -1.0 : 1.0), (bf.y < 0.5 ? -1.0 : 1.0), 0.0) * joint * 0.6 * (1.0 - fw));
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
    float rs = smoothstep(1.02 - rustAmt * 0.45, 1.12 - rustAmt * 0.45, rn);
    vec3 paint = tint * (0.9 + 0.15 * big) * (pat == 2 ? 0.85 + 0.25 * h21(vec2(floor(vLoc.y / 0.14), seed)) : 1.0);
    vec3 rust = mix(vec3(0.16, 0.08, 0.04), vec3(0.30, 0.15, 0.07), vnoise(fuv * 20.0));
    paint *= 1.0 - 0.25 * edge * rustAmt;
    alb = mix(paint, rust, rs);
    rough = mix(pat == 3 ? 0.45 : 0.6, 0.9, rs);
    metal = mix(pat == 2 || pat == 3 ? 0.0 : 0.35, 0.05, rs);
  } else if (kind == 9) {
    alb = tint * (0.8 + 0.5 * fbm(fuv * 0.8 + seed)) ;
    float patchM = smoothstep(0.55, 0.6, vnoise(fuv * 0.35 + seed * 3.0));
    alb = mix(alb, vec3(0.08, 0.08, 0.08), patchM * 0.7);
    rough = mix(0.95, 0.55, patchM);
  } else if (kind == 10) {
    float rs = smoothstep(0.55, 0.8, fbm(fuv * 3.0 + seed * 3.0) + vTintV.a * 0.3);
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
      alb = mix(alb, alb * vec3(0.50, 0.47, 0.43), clamp(0.8 * s * dirt, 0.0, 0.8));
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
  if (kind <= 7 || kind == 13) {
    alb *= mix(vec3(0.80, 0.74, 0.66), vec3(1.0), smoothstep(0.0, 1.1, gy + 0.6 * vnoise(fuv * vec2(3.0, 0.5))));   // splash
    alb *= 0.9 + 0.1 * smoothstep(-0.2, 0.6, big);
  }
  nW = normalize(T * tn.x * nStr + B * tn.y * nStr + N * tn.z);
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
    fo = 0.075;
    m = bar(p.x, s.x * 0.5, 0.045);
    float ins = 0.055;
    vec2 q = vec2(p.x < s.x * 0.5 ? p.x : p.x - s.x * 0.5, p.y);
    vec2 ss = vec2(s.x * 0.5, s.y);
    float e = min(min(q.x - fo, ss.x - q.x - 0.045), min(p.y - fo, s.y - fo - p.y));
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
    float rs = smoothstep(0.72, 0.85, rn);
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
    if (board < 0.12) { opaque = 1.0; opCol = mix(vec3(0.45, 0.36, 0.24), vec3(0.75, 0.72, 0.66), h21(vec2(pane, 3.0))); }
  } else if (style == 9) {      // stalinka: tall double window with a transom
    fo = 0.08;
    m = max(bar(p.x, s.x * 0.5, 0.045), bar(p.y, s.y * 0.72, 0.04));
    m = max(m, step(s.y * 0.72, p.y) * bar(p.x, s.x * 0.5, 0.045));
    pane = (p.x < s.x * 0.5 ? 0.0 : 1.0) + (p.y > s.y * 0.72 ? 2.0 : 0.0);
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
  if (t == tz && (style == 7 || style == 8) && rD < 1.5) {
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
    alb *= 0.75 + 0.25 * smoothstep(0.0, 0.03, e);    // contact shadow where the frame meets the reveal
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
  alb = vec3(0.0);
  rough = 0.04 + 0.12 * step(0.7, ph);      // some panes dusty
  vec3 V = normalize(vWPos - cameraPosition);
  vec3 rd = normalize(vec3(dot(V, T), dot(V, B), dot(V, N)));
  float dep;
  float rseed = seed + floor(pane / 10.0) * 0.37;
  if (style == 8) rseed = seed;
  vec3 inside = room(p, rd, s, style == 3 ? seed : vG2.x * 13.0 + seed * 0.1, lit, style, dep);
  if (style == 6) {
    // shop: a lit hall seen through glass - soft bands of shelves, warm ceiling light, depth falls off into haze
    vec3 ro = vec3(p, 0.0);
    float tz = vG2.z / max(-rd.z, 1e-4);
    vec3 hp = ro + rd * tz;
    float bandY = smoothstep(0.1, 0.5, hp.y) * (1.0 - smoothstep(1.9, 2.3, hp.y));
    float rack = 0.5 + 0.5 * sin(hp.y * 6.2831 / 0.45) * 0.4 + 0.3 * vnoise(vec2(hp.x * 1.3 + seed * 7.0, hp.y * 0.6));
    vec3 hue = mix(vec3(0.75, 0.55, 0.40), vec3(0.45, 0.55, 0.70), vnoise(vec2(hp.x * 0.35 + seed * 3.0, 0.5)));
    vec3 back = mix(vec3(0.82, 0.80, 0.74), hue * rack, bandY * 0.75);
    vec3 ceil = vec3(1.0, 0.95, 0.85) * (0.8 + 0.2 * step(0.6, fract(hp.x / 1.2)));
    float upper = smoothstep(2.4, 3.0, p.y + rd.y * 0.0);
    back = mix(back, ceil, upper * 0.6);
    float haze = smoothstep(0.0, 1.0, dep / max(vG2.z, 0.5));
    inside = mix(back, vec3(0.80, 0.78, 0.72), haze * 0.45);
    inside *= (0.55 / (1.0 + 0.05 * dep)) * (1.0 + uNight * 2.0);
    // a counter and silhouettes near the glass, soft
    float counter = (1.0 - smoothstep(0.85, 1.0, p.y)) * smoothstep(0.3, 0.5, vnoise(vec2(p.x * 0.6 + seed * 5.0, 0.2)));
    inside = mix(inside, inside * 0.55, counter * 0.6);
    if (vG0.x > 1.5 && p.y > 0.6 && p.y < 1.4 && h21(vec2(floor(p.x / 0.8), seed)) < 0.25) inside = mix(vec3(0.9, 0.2, 0.15), vec3(0.95, 0.9, 0.3), h21(vec2(seed, 2.0))) * 0.5;
  }
  // curtains: tulle over most windows, heavy curtains at the sides, blinds, cardboard, nothing
  float cs = vG2.x;
  vec3 tulle = vec3(0.80, 0.80, 0.76) * (1.0 - uNight * 0.85) * 0.42 + lit * uNight * vec3(0.9, 0.62, 0.36) * 0.9;
  float u = p.x / s.x;
  if (style == 4 || style == 6 || style == 7 && cs > 0.95) {
  } else if (cs < 0.45) {
    float tw = 0.55 + 0.25 * vnoise(vec2(p.x * 14.0, 0.0));
    inside = mix(inside, tulle * (0.9 + 0.1 * sin(p.x * 40.0)), tw);
  } else if (cs < 0.7) {
    float cw = 0.18 + 0.2 * h21(vec2(seed, 11.0));
    vec3 cc = mix(vec3(0.42, 0.18, 0.12), vec3(0.32, 0.36, 0.22), h21(vec2(cs, 2.0)));
    cc *= (0.6 + 0.4 * sin(p.x * 30.0)) * ((1.0 - uNight) * 0.35 + lit * uNight * 0.8);
    float side = step(u, cw) + step(1.0 - cw, u);
    inside = mix(mix(inside, tulle, 0.35), cc, side);
  } else if (cs < 0.8) {
    float sl = step(0.5, fract(p.y / 0.03));
    inside = mix(inside, vec3(0.75, 0.74, 0.70) * ((1.0 - uNight) * 0.32 + lit * uNight * 0.7), 0.85 * (0.7 + 0.3 * sl));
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
${NOISE_GLSL}
uniform float uNight;
varying vec4 vF0;
varying vec4 vF1;
varying vec4 vF2;
varying vec4 vF3;
varying vec2 vQm;
varying vec3 vWPos;
float inRect(vec2 p, vec4 r) { return step(r.x, p.x) * step(p.x, r.z) * step(r.y, p.y) * step(p.y, r.w); }
void sovFar(out vec3 alb, out float rough, out vec3 emis) {
  int type = int(vF2.x + 0.5);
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
      vec3 rc = mix(vec3(0.5, 0.6, 0.55), vec3(0.8, 0.8, 0.78), h1);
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
      r = 0.08;
      e = lit * vec3(1.0, 0.7, 0.4) * 0.6;
    } else if (!done && type <= 1) {
      float ed = min(min(cp.x, cw - cp.x), min(cp.y, fh - cp.y));
      c *= 1.0 - 0.3 * (1.0 - smoothstep(0.02, 0.05, ed));
    }
  }
  // past ~400 m the grid is under a few pixels a cell: fade it into its average (a tinted box) instead of shimmering
  float fw = smoothstep(0.25, 0.6, length(fwidth(q)) / cw);
  float wf = blank ? 0.0 : 0.3;
  alb = mix(c, mix(tint * 0.9, vec3(0.06), wf), fw);
  rough = mix(r, 0.75, fw);
  emis = e * (1.0 - fw);
}
`;

function makeWallMaterial(tex, shared, panelMode) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0 });
  mat.defines = panelMode ? { SOV_PANEL: '' } : {};
  mat.customProgramCacheKey = () => (panelMode ? 'sov-wall-panel' : 'sov-wall-box');
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.tConc = { value: tex.conc };
    sh.uniforms.tConcN = { value: tex.concN };
    sh.uniforms.tPlas = { value: tex.plas };
    sh.uniforms.tPlasN = { value: tex.plasN };
    sh.uniforms.tSigns = { value: tex.signs };
    sh.uniforms.uSignGrid = { value: tex.signGrid };
    sh.uniforms.uNight = shared.uNight;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${WALL_VERT_PARS}`)
      .replace('#include <begin_vertex>', WALL_BEGIN);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${WALL_FRAG}`)
      .replace('#include <map_fragment>', `vec3 sAlb; float sRough; float sMetal; vec3 sN;\nvec3 sEm;\nsovWall(sAlb, sRough, sMetal, sN, sEm);\ndiffuseColor.rgb = sAlb;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = sRough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = sMetal;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(sN, 0.0)).xyz);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += sEm;');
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
      .replace('#include <common>', `#include <common>\n${GLASS_FRAG}`)
      .replace('#include <map_fragment>', `vec3 gAlb; float gRough; float gMetal; vec3 gEm; vec3 gN;\nsovGlass(gAlb, gRough, gMetal, gEm, gN);\ndiffuseColor.rgb = gAlb;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = gMetal;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(gN, 0.0)).xyz);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += gEm;');
  };
  return mat;
}

function makeFarMaterial(shared) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0, envMapIntensity: 0.9 });
  mat.customProgramCacheKey = () => 'sov-far';
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = shared.uNight;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${FAR_VERT_PARS}`)
      .replace('#include <begin_vertex>', FAR_BEGIN);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${FAR_FRAG}`)
      .replace('#include <map_fragment>', `vec3 fAlb; float fRough; vec3 fEm;\nsovFar(fAlb, fRough, fEm);\ndiffuseColor.rgb = fAlb;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = fRough;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += fEm;');
  };
  return mat;
}

function makeRoofMaterial(shared) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0.45, vertexColors: true });
  mat.customProgramCacheKey = () => 'sov-tinroof';
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vRU;\nvarying vec3 vRW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRU = uv;\nvRW = (modelMatrix * vec4(position, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${NOISE_GLSL}\nvarying vec2 vRU;\nvarying vec3 vRW;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  float seam = 1.0 - smoothstep(0.0, 0.02, abs(fract(vRU.x / 0.6) - 0.5) * 0.6 - 0.27);
  float rs = smoothstep(0.6, 0.85, fbm(vRW.xz * 0.5 + vRW.y) );
  diffuseColor.rgb *= (0.85 + 0.25 * vnoise(vRW.xz * 0.3)) * (1.0 - 0.25 * seam);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.14, 0.06), rs * 0.8);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.45, 0.9, rs);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(0.5, 0.05, rs);');
  };
  return mat;
}

// ---------------------------------------------------------------- dynamic instanced mesh

class DynInst {
  constructor(holder, name, geo, mat, specs, { castShadow = false, depth = null } = {}) {
    Object.assign(this, { holder, name, geo, mat, specs, castShadow, depth });
    this.cap = 0;
    this.mesh = null;
  }
  _alloc(n) {
    if (this.mesh) { this.holder.remove(this.mesh); this.mesh.dispose(); this.mesh.geometry.dispose(); }
    this.cap = Math.max(256, Math.ceil(n * 1.4));
    const g = this.geo.clone();
    this.attrs = this.specs.map((nm) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(this.cap * 4), 4);
      a.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(nm, a);
      return a;
    });
    const m = new THREE.InstancedMesh(g, this.mat, this.cap);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.name = this.name;
    m.frustumCulled = false;
    m.castShadow = this.castShadow;
    m.receiveShadow = true;
    if (this.depth) m.customDepthMaterial = this.depth;
    this.holder.add(m);
    this.mesh = m;
  }
  // chunks: [{ n, mat: Float32Array, attr: Float32Array[] }]
  set(chunks) {
    let n = 0;
    for (const c of chunks) n += c.n;
    if (n > this.cap) this._alloc(n);
    if (!this.mesh) return;
    let o = 0;
    for (const c of chunks) {
      if (!c.n) continue;
      this.mesh.instanceMatrix.array.set(c.mat, o * 16);
      for (let k = 0; k < this.attrs.length; k++) this.attrs[k].array.set(c.attr[k], o * 4);
      o += c.n;
    }
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    for (const a of this.attrs) a.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- LOD manager

class SovietHouseSet {
  constructor(holder, houses, mats) {
    this.houses = houses;
    this.cache = new Map();
    this.near = new Set();
    this._lx = 1e9; this._lz = 1e9;
    const pg = panelGeometry(), bg = new THREE.BoxGeometry(1, 1, 1), qg = quadGeometry();
    this.panels = new DynInst(holder, 'SovPanels', pg, mats.panel, ['aDim', 'aHole', 'aTint', 'aMisc'], { castShadow: true, depth: mats.panel.userData.depth });
    this.boxes = new DynInst(holder, 'SovBoxes', bg, mats.box, ['aTint', 'aMisc'], { castShadow: true });
    this.glass = new DynInst(holder, 'SovGlass', qg, mats.glass, ['aG0', 'aG1', 'aG2'], { castShadow: false });
    this.far = new DynInst(holder, 'SovFar', qg, mats.far, ['aF0', 'aF1', 'aF2', 'aF3'], { castShadow: false });
    this.dishes = new DynInst(holder, 'SovDishes', dishGeometry(), new THREE.MeshStandardMaterial({ color: 0xc9c9c4, roughness: 0.45, metalness: 0.25 }), [], { castShadow: true });
    this.farChunks = houses.map((h) => { const a = new Acc(4); genFar(h, a); return a.pack(); });
    this._apply();
  }
  _dist(h, x, z) {
    const dx = x - h.cx, dz = z - h.cz;
    const lx = dx * h.cos + dz * h.sin, lz = -dx * h.sin + dz * h.cos;
    const ex = Math.max(0, Math.abs(lx) - h.L / 2), ez = Math.max(0, Math.abs(lz) - h.D / 2);
    return Math.hypot(ex, ez);
  }
  update(x, z, step = 3.0) {
    if (Math.abs(x - this._lx) < step && Math.abs(z - this._lz) < step) return;
    this._lx = x; this._lz = z;
    let changed = false;
    for (let i = 0; i < this.houses.length; i++) {
      const h = this.houses[i];
      const d = this._dist(h, x, z);
      const isNear = this.near.has(i);
      if (!isNear && d < NEAR_IN) { this.near.add(i); changed = true; }
      else if (isNear && d > NEAR_OUT) { this.near.delete(i); changed = true; }
    }
    if (changed) this._apply();
  }
  _mods(i) {
    let m = this.cache.get(i);
    if (!m) {
      m = genModules(this.houses[i]);
      this.cache.set(i, m);
      if (this.cache.size > 40) {
        for (const k of this.cache.keys()) { if (!this.near.has(k)) { this.cache.delete(k); break; } }
      }
    }
    return m;
  }
  _apply() {
    const near = [...this.near].map((i) => this._mods(i));
    this.panels.set(near.map((m) => m.panels));
    this.boxes.set(near.map((m) => m.boxes));
    this.glass.set(near.map((m) => m.glass));
    this.dishes.set(near.map((m) => m.dishes));
    this.far.set(this.farChunks.filter((_, i) => !this.near.has(i)));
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

// lists: [{ buildings, ctx, skip }]; returns the Set of OSM ids now carried by a procedural house
export async function buildSovietHouses(builder, lists, holder) {
  const used = new Set();
  const houses = [];
  const counts = { khr: 0, p105: 0, stal: 0, elit: 0 };
  for (const { buildings, ctx, skip } of lists) {
    for (const b of buildings) {
      if (skip && skip(b)) continue;
      const fit = fitHouse(b);
      if (!fit) continue;
      const h = describe(b, fit, Number(b.base || 0) + SIDEWALK_Y);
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
  const [conc, concN, plas, plasN] = await Promise.all([
    loadTex(L, '/assets/chuy/tex/acg/Concrete034_Color.jpg'),
    loadTex(L, '/assets/chuy/tex/acg/Concrete034_NormalGL.jpg'),
    loadTex(L, '/assets/chuy/tex/acg/Plaster001_Color.jpg'),
    loadTex(L, '/assets/chuy/tex/acg/Plaster001_NormalGL.jpg'),
  ]);
  const blank = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1);
  blank.needsUpdate = true;
  makeSignAtlas();
  const tex = {
    conc: conc || blank, concN: concN || blank, plas: plas || blank, plasN: plasN || blank,
    signs: SIGNS.tex || blank, signGrid: new THREE.Vector3(SIGNS.cols, SIGNS.rows, SIGNS.tex ? SIGNS.n : 0),
  };
  for (const t of [conc, plas]) if (t) t.colorSpace = THREE.SRGBColorSpace;
  const shared = builder.shared;
  const mats = {
    panel: makeWallMaterial(tex, shared, true),
    box: makeWallMaterial(tex, shared, false),
    glass: makeGlassMaterial(shared),
    far: makeFarMaterial(shared),
  };
  // hipped tin roofs: one merged mesh, every distance
  const pos = [], nor = [], uv = [], col = [];
  for (const h of houses) {
    if (h.kind !== 'stal') continue;
    const n0 = pos.length;
    hipRoof(h, pos, nor, uv);
    for (let i = n0; i < pos.length; i += 3) col.push(h.roofTint[0], h.roofTint[1], h.roofTint[2]);
  }
  if (pos.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const m = new THREE.Mesh(g, makeRoofMaterial(shared));
    m.name = 'SovHipRoofs';
    m.castShadow = true;
    m.receiveShadow = true;
    holder.add(m);
  }
  const set = new SovietHouseSet(holder, houses, mats);
  builder.lodSets.push(set);
  builder.sovietHouses = set;
  builder.stats.typical = houses.length;
  builder.stats.sovietHouses = counts;
  return used;
}
