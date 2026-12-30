import * as THREE from 'three';
import { SIDEWALK_Y, makeRng } from './config.js';
import { NOISE_GLSL } from './shaders.js';
import { MS, MS_PARS } from './weather.js';
import { Field, putXf } from './field.js';

// Private houses of the upper city (b.type 'low'). claimsPrivate(b) = this module draws the whole house and adds its collider.
// Far LOD: walls + pitched roofs + chimneys of all houses merged into ONE mesh per ground tile; the shader draws brick, slate,
// metal tile and flat windows. Near LOD (< NEAR m): the shader cuts the window / door openings out of the walls and instanced
// modules (Field) with real reveals, frames, sills and doors stand in the holes, together with shutters, grilles, plinths,
// quoins, porches, gutters, dishes and street gates.
const NEAR = 95, FINE = 34, FLOOR_H = 3.0, SILL0 = 0.4, SHED = 32;

function ringArea(r) {
  let a = 0;
  for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; a += p[0] * q[1] - q[0] * p[1]; }
  return a / 2;
}

// shops on big or flat-roofed footprints, named offices and warehouses are not cottages: they stay with the other modules
export function claimsPrivate(b) {
  return b.type === 'low' && b.roof === 'hip' && !b.name && !b.holes?.length && b.levels <= 2 && Math.abs(ringArea(b.outer)) < 350;
}

// ---------------------------------------------------------------- styles
const PLASTER = 0, BRICK = 1, STUCCO = 3, PLANK = 4, SHEET = 5, SLATE = 10, PROFILE = 11, TILE = 12, SEAM = 13, TRIM = 14;
const OLD = 0, PLASTIC = 1, VERANDA = 2, GARAGE = 3, SHOP = 4;                // opening kinds
const WREF = [[1.15, 1.4], [1.5, 1.4], [2.4, 1.55], [2.5, 2.15], [2.3, 1.95]];
const C = {
  white: [[0.90, 0.89, 0.85], [0.84, 0.88, 0.90], [0.88, 0.80, 0.62], [0.72, 0.80, 0.84], [0.86, 0.84, 0.76]],
  frame: [[0.16, 0.38, 0.62], [0.20, 0.52, 0.55], [0.16, 0.42, 0.30], [0.88, 0.88, 0.85], [0.24, 0.46, 0.68], [0.45, 0.28, 0.17]],
  brick: [[0.79, 0.67, 0.46], [0.60, 0.31, 0.22], [0.82, 0.80, 0.75], [0.74, 0.58, 0.38], [0.66, 0.38, 0.27]],
  facing: [[0.80, 0.63, 0.40], [0.58, 0.29, 0.21], [0.87, 0.80, 0.64], [0.70, 0.45, 0.30]],
  stucco: [[0.91, 0.84, 0.64], [0.88, 0.74, 0.60], [0.93, 0.90, 0.83], [0.78, 0.80, 0.74], [0.86, 0.80, 0.70], [0.80, 0.66, 0.48]],
  metal: [[0.42, 0.12, 0.10], [0.13, 0.30, 0.20], [0.32, 0.17, 0.11], [0.15, 0.25, 0.42], [0.40, 0.13, 0.11], [0.35, 0.36, 0.37]],
  tin: [[0.52, 0.53, 0.53], [0.42, 0.24, 0.17], [0.26, 0.38, 0.30], [0.60, 0.61, 0.62]],
  slate: [[0.56, 0.56, 0.54], [0.50, 0.50, 0.48], [0.60, 0.59, 0.56]],
  gate: [[0.13, 0.30, 0.22], [0.36, 0.13, 0.11], [0.20, 0.22, 0.24], [0.14, 0.24, 0.42], [0.36, 0.24, 0.15], [0.48, 0.50, 0.50]],
  door: [[0.36, 0.20, 0.11], [0.26, 0.16, 0.10], [0.20, 0.36, 0.52], [0.34, 0.35, 0.36], [0.22, 0.40, 0.31]],
};
for (const [k, s] of Object.entries({ white: 0.8, frame: 0.58, brick: 0.72, facing: 0.70, stucco: 0.72, metal: 0.70, tin: 0.8, gate: 0.75, door: 0.8 })) {    // the colour grade adds saturation back
  for (const c of C[k]) { const l = c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11; c.forEach((v, i) => { c[i] = l + (v - l) * s; }); }
}
const WHITE = [0.90, 0.90, 0.88];
const shade = (c, k) => c.map((v) => Math.min(1, v * k));

function pickStyle(R, area, lv) {
  const pick = (a) => a[Math.floor(R.next() * a.length)], r = R.next(), jit = (c) => shade(c, 0.94 + 0.1 * R.next());
  if (area < SHED) {
    const w = pick([BRICK, PLASTER, SHEET, BRICK]);
    return { id: 'shed', wall: w, col: w === SHEET ? pick(C.gate).map((v) => v * 0.55 + 0.2) : w === BRICK ? jit(pick(C.brick)) : jit(pick(C.white)), roof: pick([SLATE, PROFILE, SEAM]), win: OLD, frame: pick(C.frame),
      trim: [0.45, 0.42, 0.38], pitch: 9, k: 0.1, hip: 0, door: pick(C.gate) };
  }
  if (lv === 1 && r < 0.42) {          // whitewashed adobe, painted frames, shutters, boarded gable
    const frame = pick(C.frame), roof = R.next() < 0.66 ? SLATE : SEAM;
    return { id: 'adobe', wall: PLASTER, col: jit(pick(C.white)), roof, win: OLD, frame, trim: frame, pitch: R.range(2.5, 3.1), k: R.range(0.5, 0.68), hip: R.next() < 0.25 ? 1 : 0, shutters: R.next() < 0.6,
      gable: R.next() < 0.6 ? frame : null, veranda: R.next() < 0.45, door: R.next() < 0.6 ? frame : pick(C.door), porch: 1 };
  }
  if (lv === 1 && r < 0.72) {          // plain brick of the 1970s
    const frame = pick([WHITE, ...C.frame]), roof = pick([SLATE, SLATE, PROFILE, SEAM]);
    return { id: 'brick', wall: BRICK, col: jit(pick(C.brick)), roof, win: R.next() < 0.55 ? OLD : PLASTIC, frame, trim: WHITE, pitch: R.range(2.6, 3.4), k: R.range(0.42, 0.62), hip: R.next() < 0.4 ? 1 : 0,
      gable: R.next() < 0.35 ? (frame === WHITE ? pick(C.frame) : frame) : null, veranda: R.next() < 0.35, door: pick(C.door), porch: 1, grille: R.next() < 0.5 };
  }
  if (lv === 1) {                      // renovated: stucco, plastic windows, new metal roof
    return { id: 'new1', wall: STUCCO, col: jit(pick(C.stucco)), roof: R.next() < 0.6 ? TILE : PROFILE, win: PLASTIC, frame: WHITE, trim: pick([WHITE, [0.58, 0.47, 0.37], [0.80, 0.74, 0.62]]), pitch: R.range(3.0, 3.8),
      k: R.range(0.45, 0.62), hip: R.next() < 0.7 ? 1 : 0, door: pick(C.door), porch: 2, grille: R.next() < 0.4, quoins: R.next() < 0.35, plinth: pick([[0.42, 0.33, 0.27], [0.38, 0.38, 0.38]]) };
  }
  if (r < 0.5) {                       // two-storey cottage in facing brick
    return { id: 'cottage', wall: BRICK, col: jit(pick(C.facing)), roof: R.next() < 0.7 ? TILE : PROFILE, win: PLASTIC, frame: R.next() < 0.75 ? WHITE : [0.40, 0.24, 0.14], trim: pick([[0.90, 0.85, 0.72], WHITE, [0.50, 0.38, 0.31]]),
      pitch: R.range(2.9, 3.7), k: R.range(0.48, 0.72), hip: R.next() < 0.7 ? 1 : 0, door: pick(C.door), porch: 2, quoins: 1, belt: 1, grille: R.next() < 0.5, plinth: [0.42, 0.37, 0.33] };
  }
  if (r < 0.82) {                      // two-storey stucco with light trims
    return { id: 'stucco', wall: STUCCO, col: jit(pick(C.stucco)), roof: R.next() < 0.5 ? TILE : PROFILE, win: PLASTIC, frame: WHITE, trim: pick([WHITE, [0.94, 0.90, 0.80], [0.56, 0.45, 0.36]]), pitch: R.range(2.9, 3.8),
      k: R.range(0.42, 0.68), hip: R.next() < 0.6 ? 1 : 0, door: pick(C.door), porch: 2, quoins: R.next() < 0.4, belt: 1, grille: R.next() < 0.45, plinth: [0.40, 0.36, 0.33] };
  }
  return { id: 'old2', wall: BRICK, col: jit(pick(C.brick)), roof: pick([SLATE, PROFILE, SEAM]), win: R.next() < 0.5 ? OLD : PLASTIC, frame: pick([WHITE, WHITE, C.frame[0], C.frame[5]]), trim: [0.62, 0.60, 0.56],
    pitch: R.range(2.7, 3.4), k: R.range(0.35, 0.5), hip: R.next() < 0.3 ? 1 : 0, door: pick(C.door), porch: 1, grille: R.next() < 0.4 };
}

// ---------------------------------------------------------------- merged tile geometry
class Buf {
  constructor() { this.n = 0; this.cap = 0; this._grow(4096); this.st = { c: [255, 255, 255, 0], f: [255, 255, 255, 0], a: [0, 0, 1, 0], b: [0, 0, 0, 0] }; }

  _grow(cap) {
    const g = (T, k, old) => { const a = new T(cap * k); if (old) a.set(old); return a; };
    this.pos = g(Float32Array, 3, this.pos); this.nor = g(Int8Array, 4, this.nor); this.uv = g(Float32Array, 2, this.uv);
    this.c = g(Uint8Array, 4, this.c); this.f = g(Uint8Array, 4, this.f); this.a = g(Uint8Array, 4, this.a); this.b = g(Uint8Array, 4, this.b);
    this.cap = cap;
  }

  surf(col, type) { this.st.c = [...col.map((v) => Math.round(v * 255)), type]; this.st.a = [0, 0, 1, 0]; return this; }
  // openings of a wall: count, door slot (-1 none), floors, seed; width, height, sill (m), kind; frame and door colours
  open(n, door, floors, seed, w, h, sill, kind, frame) {
    this.st.a = [n, door + 1, floors, seed]; this.st.b = [Math.round(w * 50), Math.round(h * 50), Math.round(sill * 25), kind];
    this.st.f = [...frame.map((v) => Math.round(v * 255)), 0];
  }

  v(p, n, u, L) {
    if (this.n === this.cap) this._grow(this.cap * 2);
    const i = this.n++, s = this.st;
    this.pos.set(p, i * 3); this.uv[i * 2] = u; this.uv[i * 2 + 1] = L;
    this.nor[i * 4] = Math.round(n[0] * 127); this.nor[i * 4 + 1] = Math.round(n[1] * 127); this.nor[i * 4 + 2] = Math.round(n[2] * 127);
    this.c.set(s.c, i * 4); this.f.set(s.f, i * 4); this.a.set(s.a, i * 4); this.b.set(s.b, i * 4);
  }

  // o = rough outward direction: fixes the winding
  tri(p, q, r, o, ua = 0, ub = 0, uc = 0, L = 1) {
    const ax = q[0] - p[0], ay = q[1] - p[1], az = q[2] - p[2], bx = r[0] - p[0], by = r[1] - p[1], bz = r[2] - p[2];
    let n = [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
    const l = Math.hypot(...n);
    if (l < 1e-5) return;
    const flip = n[0] * o[0] + n[1] * o[1] + n[2] * o[2] < 0, k = (flip ? -1 : 1) / l;
    n = [n[0] * k, n[1] * k, n[2] * k];
    this.v(p, n, ua, L);
    if (flip) { this.v(r, n, uc, L); this.v(q, n, ub, L); } else { this.v(q, n, ub, L); this.v(r, n, uc, L); }
  }

  quad(p, q, r, s, o, ua = 0, ub = 0, uc = 0, ud = 0, L = 1) { this.tri(p, q, r, o, ua, ub, uc, L); this.tri(p, r, s, o, ua, uc, ud, L); }

  geometry() {
    const g = new THREE.BufferGeometry(), n = this.n;
    g.setAttribute('position', new THREE.BufferAttribute(this.pos.slice(0, n * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nor.slice(0, n * 4), 4, true));
    g.setAttribute('uv', new THREE.BufferAttribute(this.uv.slice(0, n * 2), 2));
    g.setAttribute('aCol', new THREE.BufferAttribute(this.c.slice(0, n * 4), 4));
    g.setAttribute('aFr', new THREE.BufferAttribute(this.f.slice(0, n * 4), 4));
    g.setAttribute('aOp', new THREE.BufferAttribute(this.a.slice(0, n * 4), 4));
    g.setAttribute('aSz', new THREE.BufferAttribute(this.b.slice(0, n * 4), 4));
    g.computeBoundingSphere();
    return g;
  }
}

// ---------------------------------------------------------------- shaders
const PANE_GLSL = /* glsl */ `
// p 0..1 over the opening, r = random of the window
vec3 pvPane(vec2 p, float r, float day, float night, out vec3 em) {
  float r2 = fract(r * 7.13 + 0.31), r3 = fract(r * 13.7 + 0.17), side = min(p.x, 1.0 - p.x);
  float fold = 0.80 + 0.20 * sin(p.x * 46.0 + 3.0 * sin(p.x * 9.0 + r * 20.0));
  vec3 room = mix(vec3(0.030, 0.034, 0.040), vec3(0.075, 0.066, 0.055), p.y);
  vec3 cloth = r3 < 0.5 ? vec3(0.62, 0.61, 0.57) : r3 < 0.75 ? vec3(0.40, 0.24, 0.16) : vec3(0.34, 0.38, 0.30);
  float cov = r2 < 0.55 ? smoothstep(0.30, 0.24, side) : r2 < 0.80 ? 0.72 : 0.0;
  vec3 c = mix(room, cloth * fold * 0.42, cov);
  float lit = step(fract(r * 5.37 + 0.77), 0.44) * night;
  em = lit * mix(vec3(1.0, 0.68, 0.36), cloth * vec3(1.0, 0.74, 0.46) * fold, cov * 0.75) * (0.55 + 0.5 * p.y) * 0.95;
  return c * mix(1.0, 0.5, night);
}
`;

const TILE_VERT = /* glsl */ `
attribute vec4 aCol;
attribute vec4 aFr;
attribute vec4 aOp;
attribute vec4 aSz;
varying vec3 vCol;
varying vec3 vFr;
varying vec2 vU;
varying vec3 vW;
varying vec3 vN0;
flat varying float vType;
flat varying vec4 vOp;
flat varying vec4 vSz;
`;
const TILE_FRAG = /* glsl */ `
${MS_PARS}
${NOISE_GLSL}
${PANE_GLSL}
uniform float uNight;
uniform float uSnow;
uniform float uWetness;
uniform vec2 uCut;
varying vec3 vCol;
varying vec3 vFr;
varying vec2 vU;
varying vec3 vW;
varying vec3 vN0;
flat varying float vType;
flat varying vec4 vOp;
flat varying vec4 vSz;
float aastep(float e, float x, float w) { return smoothstep(e - w, e + w, x); }
void pvSurface(out vec3 c, out float rough, out float metal, out vec3 em) {
  em = vec3(0.0); rough = 0.92; metal = 0.0; c = vCol;
  int type = int(vType + 0.5);
  vec3 n = normalize(vN0);
  float y = vW.y;
  if (type >= 10) {
    vec2 h = normalize(n.xz + vec2(1e-5));
    float al = dot(vW.xz, vec2(-h.y, h.x)), dn = dot(vW.xz, h) / max(n.y, 0.2), fa = fwidth(al), fd = fwidth(dn);
    float blot = vnoise(vW.xz * 0.45), fine = vnoise(vec2(al, dn) * 6.0);
    c *= 0.86 + 0.22 * blot;
    if (type == 10) {
      float row = floor(dn / 1.45), sh = floor((al + row * 0.5) / 1.05);
      c *= 0.90 + 0.18 * h21(vec2(sh, row));
      c *= 1.0 - 0.34 * smoothstep(0.55, 1.0, 0.5 + 0.5 * cos(al * 41.9)) * smoothstep(0.10, 0.03, fa);
      c *= 1.0 - 0.45 * smoothstep(0.06, 0.0, fract(dn / 1.45) * 1.45) * smoothstep(0.2, 0.04, fd);
      c = mix(c, vec3(0.20, 0.21, 0.13), smoothstep(0.60, 0.85, blot * 0.6 + fine * 0.4) * 0.45);
    } else if (type == 11) {
      float f = abs(fract(al / 0.2) - 0.5);
      c *= 1.0 - 0.32 * smoothstep(0.34, 0.12, f) * smoothstep(0.10, 0.03, fa) + 0.12 * smoothstep(0.42, 0.5, f) * smoothstep(0.10, 0.03, fa);
      rough = 0.66; metal = 0.05;
    } else if (type == 12) {
      float s = fract(dn / 0.35);
      c *= 1.0 - (0.42 * smoothstep(0.14, 0.0, 1.0 - s) + 0.10 * s - 0.05) * smoothstep(0.22, 0.05, fd);
      c *= 1.0 - 0.26 * (0.5 + 0.5 * cos(al * 34.0)) * smoothstep(0.10, 0.03, fa);
      rough = 0.64; metal = 0.0;
    } else if (type == 13) {
      float s = abs(fract(al / 0.62) - 0.5) * 0.62;
      c *= 1.0 - 0.38 * smoothstep(0.035, 0.012, s) * smoothstep(0.12, 0.03, fa);
      c *= 0.94 + 0.12 * h21(vec2(floor(al / 0.62 + 0.5), floor(dn / 1.9)));
      c = mix(c, vec3(0.24, 0.105, 0.05), smoothstep(0.55, 0.80, fbm(vW.xz * 0.8)) * 0.65);
      rough = 0.68; metal = 0.08;
    }
    if (type < 14 && !gl_FrontFacing) { c = vec3(0.20, 0.145, 0.095); rough = 0.95; metal = 0.0; }   // boards of the eaves from below
  } else {
    float along = vU.x, w = fwidth(along), wy = fwidth(y), det = smoothstep(0.045, 0.012, max(w, wy));
    vec2 wp = vec2(along + dot(vW.xz, vec2(0.13, 0.07)), y);
    float big = fbm(wp * 0.55 + n.xz * 7.0);
    if (type == 1) {
      float row = floor(y / 0.077), bx = along / 0.262 + 0.5 * mod(row, 2.0);
      float br = h21(vec2(floor(bx), row) + floor(vCol.rg * 90.0));
      vec2 j = vec2(fract(bx) * 0.262, fract(y / 0.077) * 0.077);
      float mortar = 1.0 - smoothstep(0.004, 0.012, min(min(j.x, 0.262 - j.x), min(j.y, 0.077 - j.y)) );
      vec3 bc = c * (0.87 + 0.24 * br);
      c *= 0.90 + 0.10 * h21(vec2(floor(row / 5.0), 5.0)) + 0.10 * h21(vec2(floor(along / 1.55 + 0.5 * mod(floor(row / 5.0), 2.0)), floor(row / 5.0)));     // pallets of different firing: readable where single bricks are not
      bc *= c / max(vCol, vec3(0.01));
      c = mix(mix(c * 0.965, bc, smoothstep(0.075, 0.03, max(w, wy))), mix(bc, vec3(0.44, 0.42, 0.39), mortar * 0.75), det);
      c *= 0.90 + 0.18 * big;
      msAge(c, wp, y, 0.45);
    } else if (type == 0) {
      c *= 0.90 + 0.16 * big;
      c = mix(c, vec3(0.42, 0.33, 0.23), smoothstep(0.62, 0.80, fbm(wp * 0.9 + 31.0)) * smoothstep(2.2, 0.4, y) * 0.55);   // plaster off, adobe shows
      vec3 t0 = vec3(0.0); msConcrete(c, t0, wp, 0.6); msPeel(c, t0, wp, 0.5); msAge(c, wp, y, 0.6);
    } else if (type == 3) {
      c *= 0.94 + 0.10 * big;
      c *= 0.93 + 0.14 * vnoise(wp * 55.0) * smoothstep(0.02, 0.006, w);
    } else if (type == 4) {
      float b = along / 0.13;
      c *= (0.86 + 0.24 * h21(vec2(floor(b), 3.0))) * (1.0 - 0.5 * smoothstep(0.08, 0.0, min(fract(b), 1.0 - fract(b))) * det);
      c = mix(c, vec3(0.30, 0.26, 0.21), smoothstep(0.55, 0.8, vnoise(vec2(b, y * 1.3))) * 0.4);
    } else if (type == 5) {
      c *= 1.0 - 0.32 * smoothstep(0.35, 0.1, abs(fract(along / 0.2) - 0.5)) * det;
      c = mix(c, vec3(0.22, 0.10, 0.05), smoothstep(0.6, 0.85, big) * 0.5); rough = 0.6; metal = 0.2;
    }
    c *= 1.0 - 0.30 * smoothstep(0.75, 0.15, y) * (0.6 + 0.6 * vnoise(vec2(along * 1.7, 1.0)));             // splashes above the ground
    if (y < 0.4 && type < 4) c = vec3(0.24, 0.23, 0.215) * (0.85 + 0.3 * big);
    if (vOp.x > 0.5) {
      float P = vU.y / vOp.x, i = clamp(floor(along / P), 0.0, vOp.x - 1.0), f = clamp(floor((y - 0.4) / 3.0), 0.0, vOp.z - 1.0);
      float du = along - (i + 0.5) * P, yl = y - f * 3.0, ww = vSz.x * 0.02, hh = vSz.y * 0.02, s0 = vSz.z * 0.04;
      bool door = f < 0.5 && abs(i - vOp.y + 1.0) < 0.5;
      if (door) { ww = 1.0; hh = 2.1; s0 = 0.4; }
      vec2 q = vec2(du / ww + 0.5, (yl - s0) / hh), hole = min(q, 1.0 - q);
      if (hole.x > 0.0 && hole.y > 0.0) {
        vec2 ctr = vW.xz - vec2(n.z, -n.x) * du;
        if (distance(ctr, uCut) <= ${NEAR.toFixed(1)}) discard;
        float r = fract(i * 0.3819 + f * 0.6180 + vOp.w / 255.0), kind = vSz.w;
        vec2 e = hole * vec2(ww, hh), fw = max(vec2(w, wy), vec2(0.01));
        if (door) { c = vFr * (0.8 - 0.3 * aastep(0.12, min(e.x, e.y), 0.02)); c = mix(c, vec3(0.30, 0.19, 0.12), 0.35); rough = 0.7; }
        else if (kind > 2.5 && kind < 3.5) { c = vFr * (0.85 - 0.5 * (1.0 - smoothstep(0.01, 0.01 + fw.x, abs(du)))); rough = 0.6; }
        else {
          float bars = kind < 0.5 ? min(abs(du), abs(q.y - 0.70) * hh) : kind < 1.5 ? abs(q.x - 0.40) * ww : kind < 2.5 ? min(abs(fract(q.x * 5.0 + 0.5) - 0.5) * ww / 5.0, abs(fract(q.y * 3.0 + 0.5) - 0.5) * hh / 3.0) : abs(du);
          float fr = 1.0 - min(smoothstep(0.065, 0.065 + fw.x, min(e.x, e.y)), smoothstep(kind > 1.5 ? 0.02 : 0.045, (kind > 1.5 ? 0.02 : 0.045) + fw.x, bars));
          vec3 g = pvPane(q, r, 1.0, uNight, em);
          c = mix(g, vFr * 0.85, fr); em *= 1.0 - fr; rough = mix(0.10, 0.6, fr);
          c *= 1.0 - 0.5 * smoothstep(0.10, 0.0, (1.0 - q.y) * hh);                                    // shadow of the lintel
        }
      } else if (vSz.w < 0.5 && !door && hole.x * ww > -0.11 && hole.y * hh > -0.11) c = vFr * 0.9;       // painted casing
    }
  }
  float up = type >= 10 ? (gl_FrontFacing ? n.y : -1.0) : n.y;
  float sn = uSnow * smoothstep(0.35, 0.65, up) * smoothstep(0.10, 0.45, vnoise(vW.xz * 0.7) * 0.5 + uSnow * 0.6);
  c = mix(c, vec3(0.50, 0.54, 0.60), sn); rough = mix(rough, 0.95, sn); metal *= 1.0 - sn;
}
`;

function tileMaterial(shared, cut) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, side: THREE.DoubleSide });
  m.customProgramCacheKey = () => 'private-tile';
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uNight: shared.uNight, uSnow: shared.uSnow, uWetness: shared.uWetness, uCut: cut, ...MS });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${TILE_VERT}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vCol = pow(aCol.rgb / 255.0, vec3(2.2)); vType = aCol.a; vFr = pow(aFr.rgb / 255.0, vec3(2.2)); vOp = aOp; vSz = aSz; vU = uv; vW = position; vN0 = normal;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${TILE_FRAG}`)
      .replace('#include <map_fragment>', 'vec3 pC, pE; float pR, pM;\npvSurface(pC, pR, pM, pE);\ndiffuseColor.rgb = pC;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = pR;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = pM;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += pE;');
  };
  return m;
}

// one material for all modules. Vertex: aC = rgb + mode (0 own colour, 1 tint, 2 glass, 3 wall colour);
// instance colour is raw data: packed tint, packed wall colour, random
function partMaterial(shared) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 });
  m.customProgramCacheKey = () => 'private-part';
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uNight: shared.uNight, uSnow: shared.uSnow });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
attribute vec4 aC;
varying vec3 vC;
varying vec2 vP;
varying vec3 vNw;
flat varying float vMode;
flat varying float vR;
vec3 unpackC(float v) { return pow(vec3(floor(v / 65536.0), mod(floor(v / 256.0), 256.0), mod(v, 256.0)) / 255.0, vec3(2.2)); }`)
      .replace('#include <color_vertex>', 'vMode = aC.a; vP = uv; vR = instanceColor.z;\nvC = pow(aC.rgb, vec3(2.2)) * (aC.a == 1.0 ? unpackC(instanceColor.x) : aC.a == 3.0 ? unpackC(instanceColor.y) : vec3(1.0));')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvNw = mat3(instanceMatrix) * (objectNormal / vec3(dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz), dot(instanceMatrix[1].xyz, instanceMatrix[1].xyz), dot(instanceMatrix[2].xyz, instanceMatrix[2].xyz)));');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
${PANE_GLSL}
uniform float uNight;
uniform float uSnow;
varying vec3 vC;
varying vec2 vP;
varying vec3 vNw;
flat varying float vMode;
flat varying float vR;`)
      .replace('#include <color_fragment>', `vec3 pE = vec3(0.0); float pR = 0.62; diffuseColor.rgb = vC;
if (vMode == 2.0) { diffuseColor.rgb = pvPane(vP, vR, 1.0, uNight, pE); pR = 0.07; }
else diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.50, 0.54, 0.60), uSnow * smoothstep(0.5, 0.8, normalize(vNw).y) * 0.9);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = pR;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += pE;');
  };
  return m;
}

// ---------------------------------------------------------------- modules (x = viewer's right, y up, z out of the wall; origin on the wall plane)
class Parts {
  constructor(lo = false) { this.lo = lo; this.p = []; this.n = []; this.uv = []; this.c = []; }

  face(a, b, c, d, n, col, mode, uv = [0, 0, 1, 0, 1, 1, 0, 1]) {
    const V = [a, b, c, a, c, d], U = [0, 1, 2, 0, 2, 3];
    V.forEach((v, i) => { this.p.push(...v); this.n.push(...n); this.uv.push(uv[U[i] * 2], uv[U[i] * 2 + 1]); this.c.push(...col, mode); });
  }

  // sides: subset of 'fblrtu' (front back left right top under)
  box(x0, x1, y0, y1, z0, z1, col, mode = 0, sides = 'flrtu') {
    const f = this.lo ? 'f' : sides;
    if (f.includes('f')) this.face([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], col, mode);
    if (f.includes('b')) this.face([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], col, mode);
    if (f.includes('l')) this.face([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], col, mode);
    if (f.includes('r')) this.face([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], col, mode);
    if (f.includes('t')) this.face([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], col, mode);
    if (f.includes('u')) this.face([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], col, mode);
    return this;
  }

  // the four inner sides of the opening
  reveal(w, h, d, col = [0.9, 0.9, 0.9], mode = 3) {
    const a = -w / 2, b = w / 2, z = -d;
    this.face([a, 0, 0], [a, 0, z], [a, h, z], [a, h, 0], [1, 0, 0], col, mode);
    this.face([b, 0, z], [b, 0, 0], [b, h, 0], [b, h, z], [-1, 0, 0], col, mode);
    this.face([a, h, z], [b, h, z], [b, h, 0], [a, h, 0], [0, -1, 0], col.map((v) => v * 0.8), mode);
    this.face([a, 0, 0], [b, 0, 0], [b, 0, z], [a, 0, z], [0, 1, 0], col, mode);
    return this;
  }

  ring(x0, x1, y0, y1, t, z0, z1, col, mode, sides = 'flrtu') {
    return this.box(x0, x0 + t, y0, y1, z0, z1, col, mode, sides).box(x1 - t, x1, y0, y1, z0, z1, col, mode, sides)
      .box(x0 + t, x1 - t, y0, y0 + t, z0, z1, col, mode, sides).box(x0 + t, x1 - t, y1 - t, y1, z0, z1, col, mode, sides);
  }

  glass(w, h, z, y0 = 0) { this.face([-w / 2, y0, z], [w / 2, y0, z], [w / 2, y0 + h, z], [-w / 2, y0 + h, z], [0, 0, 1], [0, 0, 0], 2); return this; }

  geo() {
    const g = new THREE.BufferGeometry();
    for (const [k, a, n] of [['position', this.p, 3], ['normal', this.n, 3], ['uv', this.uv, 2], ['aC', this.c, 4]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n));
    return g;
  }
}

const ONE = [1, 1, 1], TIN = [0.62, 0.64, 0.65], DARK = [0.12, 0.12, 0.13], STEEL = [0.72, 0.73, 0.74];
const MOD = {
  // wooden double window with a "fortochka", carved casing, tin sill
  old(lo) {
    const [w, h] = WREF[OLD], P = new Parts(lo), a = w / 2;
    P.reveal(w, h, 0.13).glass(w, h, -0.105).ring(-a, a, 0, h, 0.07, -0.13, -0.06, ONE, 1, 'flrtu');
    P.box(-0.035, 0.035, 0.07, h - 0.07, -0.105, -0.06, ONE, 1, 'flr').box(-a + 0.07, a - 0.07, h * 0.7 - 0.03, h * 0.7 + 0.03, -0.105, -0.055, ONE, 1, 'ftu');
    P.box(-a - 0.11, -a, -0.06, h, 0, 0.03, ONE, 1, 'flrt').box(a, a + 0.11, -0.06, h, 0, 0.03, ONE, 1, 'flrt').box(-a - 0.11, a + 0.11, h, h + 0.13, 0, 0.03, ONE, 1, 'flru');
    P.box(-a - 0.17, a + 0.17, h + 0.13, h + 0.175, 0, 0.085, ONE, 1, 'flrtu').box(-a - 0.06, a + 0.06, -0.05, -0.015, 0, 0.10, TIN, 0, 'flrtu');
    if (!lo) P.box(-0.16, 0.16, h + 0.175, h + 0.26, 0, 0.03, ONE, 1, 'flrt').box(-a - 0.08, -a - 0.03, 0.1, h - 0.1, 0.03, 0.042, [0.8, 0.8, 0.8], 1, 'flr').box(a + 0.03, a + 0.08, 0.1, h - 0.1, 0.03, 0.042, [0.8, 0.8, 0.8], 1, 'flr');
    return P.geo();
  },
  // plastic window: blind part + tilting sash, white slopes, flat surround in the wall colour
  plastic(lo) {
    const [w, h] = WREF[PLASTIC], P = new Parts(lo), a = w / 2, m = -a + w * 0.4;
    P.reveal(w, h, 0.17, WHITE, 0).glass(w, h, -0.14).ring(-a, a, 0, h, 0.06, -0.17, -0.10, ONE, 1);
    P.box(m - 0.04, m + 0.04, 0.06, h - 0.06, -0.14, -0.10, ONE, 1, 'flr').ring(m + 0.045, a - 0.065, 0.065, h - 0.065, 0.055, -0.14, -0.082, ONE, 1);
    P.box(-a - 0.07, a + 0.07, -0.045, -0.01, -0.0, 0.11, WHITE, 0, 'flrtu');
    if (!lo) P.box(m + 0.055, m + 0.08, h * 0.45, h * 0.45 + 0.12, -0.082, -0.055, STEEL, 0, 'flrtu');
    P.box(-a - 0.12, -a, 0, h, 0, 0.022, ONE, 3, 'flr').box(a, a + 0.12, 0, h, 0, 0.022, ONE, 3, 'flr').box(-a - 0.12, a + 0.12, h, h + 0.12, 0, 0.022, ONE, 3, 'flrtu');
    return P.geo();
  },
  // glazed veranda: 5 x 3 small panes
  veranda(lo) {
    const [w, h] = WREF[VERANDA], P = new Parts(lo), a = w / 2;
    P.reveal(w, h, 0.09, ONE, 1).glass(w, h, -0.075).ring(-a, a, 0, h, 0.07, -0.09, -0.02, ONE, 1);
    for (let i = 1; i < 5; i++) P.box(-a + w * i / 5 - 0.02, -a + w * i / 5 + 0.02, 0.07, h - 0.07, -0.075, -0.035, ONE, 1, 'flr');
    for (let j = 1; j < 3; j++) P.box(-a + 0.07, a - 0.07, h * j / 3 - 0.018, h * j / 3 + 0.018, -0.075, -0.037, ONE, 1, 'ftu');
    P.box(-a - 0.1, a + 0.1, -0.06, -0.02, 0, 0.09, ONE, 1, 'flrtu');
    return P.geo();
  },
  garage() {
    const [w, h] = WREF[GARAGE], P = new Parts(), a = w / 2;
    P.reveal(w, h, 0.12).ring(-a, a, 0, h, 0.08, -0.12, 0.01, [0.75, 0.75, 0.75], 1).box(-a, a, 0, h, -0.14, -0.10, ONE, 1, 'f');
    for (const s of [-1, 1]) {
      const x0 = s < 0 ? -a + 0.09 : 0.01, x1 = s < 0 ? -0.01 : a - 0.09;
      P.box(x0, x1, 0.09, h - 0.09, -0.10, -0.055, ONE, 1, 'flrt').ring(x0 + 0.03, x1 - 0.03, 0.12, h - 0.12, 0.05, -0.055, -0.035, [0.82, 0.82, 0.82], 1);
      P.box(x0 + 0.08, x1 - 0.08, h / 2 - 0.025, h / 2 + 0.025, -0.055, -0.035, [0.82, 0.82, 0.82], 1);
      for (const y of [0.4, h - 0.45]) P.box(s * (a - 0.1) - 0.03, s * (a - 0.1) + 0.03, y, y + 0.14, -0.055, -0.01, DARK);
    }
    P.box(-0.09, 0.09, 1.0, 1.06, -0.035, -0.01, DARK).box(-0.04, 0.04, 0.9, 1.0, -0.035, -0.005, STEEL);
    return P.geo();
  },
  shop() {
    const [w, h] = WREF[SHOP], P = new Parts(), a = w / 2;
    P.reveal(w, h, 0.12, WHITE, 0).glass(w, h, -0.09).ring(-a, a, 0, h, 0.06, -0.12, -0.05, ONE, 1).box(-0.03, 0.03, 0.06, h - 0.06, -0.09, -0.05, ONE, 1, 'flr');
    P.box(-a, a, h - 0.42, h - 0.37, -0.09, -0.05, ONE, 1, 'ftu').box(-a - 0.05, a + 0.05, h, h + 0.2, 0, 0.16, [0.7, 0.7, 0.72]).box(-a - 0.05, a + 0.05, -0.05, -0.01, 0, 0.1, TIN);
    return P.geo();
  },
  door() {
    const w = 1.0, h = 2.1, P = new Parts(), a = w / 2;
    P.reveal(w, h, 0.12).ring(-a, a, -0.05, h, 0.06, -0.12, -0.03, [0.8, 0.8, 0.8], 1).box(-a + 0.06, a - 0.06, 0, h - 0.06, -0.12, -0.075, ONE, 1, 'f');
    for (const [y0, y1] of [[0.14, 0.82], [0.98, 1.88]]) P.ring(-a + 0.15, a - 0.15, y0, y1, 0.03, -0.075, -0.055, [0.72, 0.72, 0.72], 1).box(-a + 0.24, a - 0.24, y0 + 0.09, y1 - 0.09, -0.075, -0.06, [1.1, 1.1, 1.1].map((v) => Math.min(1, v)), 1);
    P.box(a - 0.15, a - 0.11, 0.86, 1.06, -0.075, -0.05, STEEL).box(a - 0.24, a - 0.11, 0.98, 1.01, -0.05, -0.025, STEEL);
    P.box(-a - 0.1, -a, 0, h, 0, 0.03, ONE, 3).box(a, a + 0.1, 0, h, 0, 0.03, ONE, 3).box(-a - 0.1, a + 0.1, h, h + 0.1, 0, 0.03, ONE, 3).box(-a, a, -0.03, 0, -0.1, 0.02, [0.4, 0.39, 0.37]);
    return P.geo();
  },
  shutters() {
    const [w, h] = WREF[OLD], P = new Parts();
    for (const s of [-1, 1]) {
      const x0 = s < 0 ? -w - 0.10 : w / 2 + 0.13, x1 = x0 + w / 2 - 0.03, d = [0.84, 0.84, 0.84];
      P.box(x0, x1, 0, h, 0.012, 0.045, ONE, 1).ring(x0 + 0.05, x1 - 0.05, 0.07, h * 0.46, 0.035, 0.045, 0.058, d, 1).ring(x0 + 0.05, x1 - 0.05, h * 0.53, h - 0.07, 0.035, 0.045, 0.058, d, 1);
      const xm = (x0 + x1) / 2;
      for (const ym of [h * 0.265, h * 0.73]) P.face([xm, ym - 0.17, 0.052], [xm + 0.09, ym, 0.052], [xm, ym + 0.17, 0.052], [xm - 0.09, ym, 0.052], [0, 0, 1], WHITE, 0);
    }
    return P.geo();
  },
  // welded window grille: bars + a sun in the corner
  grille() {
    const [w, h] = WREF[PLASTIC], P = new Parts(), a = w / 2, z0 = 0.03, z1 = 0.046;
    P.ring(-a - 0.02, a + 0.02, 0.0, h + 0.02, 0.022, z0, z1, ONE, 1, 'flrtu');
    for (let i = 1; i < 9; i++) P.box(-a + w * i / 9 - 0.007, -a + w * i / 9 + 0.007, 0.02, h, z0, z1, ONE, 1, 'flr');
    for (const y of [h * 0.3, h * 0.7]) P.box(-a, a, y - 0.009, y + 0.009, z0 + 0.002, z1 + 0.004, ONE, 1, 'ftu');
    return P.geo();
  },
  unit() { return new Parts().box(-0.5, 0.5, 0, 1, 0, 1, ONE, 1, 'fblrtu').geo(); },
  // unit tube along x
  tube() {
    const P = new Parts(), N = 7;
    for (let i = 0; i < N; i++) {
      const a = i / N * 6.2832, b = (i + 1) / N * 6.2832, m = (a + b) / 2, A = [Math.cos(a), Math.sin(a)], B = [Math.cos(b), Math.sin(b)];
      P.face([-0.5, B[0], B[1]], [-0.5, A[0], A[1]], [0.5, A[0], A[1]], [0.5, B[0], B[1]], [0, Math.cos(m), Math.sin(m)], ONE, 1);
    }
    return P.geo();
  },
  dish() {
    const P = new Parts(), N = 14, R = 0.42, tilt = 0.45, c = Math.cos(tilt), s = Math.sin(tilt);
    const T = (x, y, z) => [x, y * c + z * s, -y * s + z * c + 0.42];
    const ringPt = (i, k) => { const a = i / N * 6.2832; return T(Math.cos(a) * R * k, Math.sin(a) * R * k * 1.08, 0.13 * k * k); };
    for (let i = 0; i < N; i++) {
      for (const [k0, k1] of [[0, 0.6], [0.6, 1]]) {
        const [a, b, d, e] = [ringPt(i, k0), ringPt(i, k1), ringPt(i + 1, k1), ringPt(i + 1, k0)], n = T(0, 0, 1);
        P.face(a, b, d, e, [0, s, c], [0.86, 0.86, 0.85], 0); P.face(e, d, b, a, [0, -s, -c], [0.6, 0.6, 0.6], 0);
      }
    }
    P.box(-0.025, 0.025, -0.03, 0.03, 0, 0.42, STEEL, 0, 'flrtu').box(-0.012, 0.012, -0.36, -0.33, 0.45, 0.85, STEEL, 0, 'flrtu').box(-0.04, 0.04, -0.36, -0.26, 0.82, 0.92, DARK, 0, 'fblrtu');
    return P.geo();
  },
  // street gate: two leaves with forged ornament and spikes + a wicket, brick posts; visible from both sides, stands over the fence sheet
  gate() {
    const P = new Parts(), post = (x) => {
      P.box(x - 0.23, x + 0.23, 0, 2.45, -0.23, 0.23, ONE, 3, 'fblr').box(x - 0.29, x + 0.29, 2.45, 2.52, -0.29, 0.29, [0.62, 0.61, 0.58], 0, 'fblrtu').box(x - 0.18, x + 0.18, 2.52, 2.62, -0.18, 0.18, [0.62, 0.61, 0.58], 0, 'fblrt');
    };
    post(-2.0); post(1.6); post(2.95);
    for (const [x0, x1] of [[-1.75, -0.2], [-0.18, 1.36], [1.84, 2.71]]) {
      P.box(x0, x1, 0.06, 2.1, -0.07, 0.07, ONE, 1, 'fblrt');
      for (const s of [1, -1]) {
        const z0 = s > 0 ? 0.07 : -0.095, z1 = s > 0 ? 0.095 : -0.07, d = [0.78, 0.78, 0.78], xm = (x0 + x1) / 2, W = x1 - x0;
        P.ring(x0 + 0.02, x1 - 0.02, 0.08, 2.08, 0.05, z0, z1, d, 1, 'fblrtu').box(x0 + 0.07, x1 - 0.07, 1.42, 1.47, z0, z1, d, 1, 'fblrtu');
        for (const k of [0.25, 0.75]) {              // gilded rhombs
          const x = x0 + W * k, z = s * 0.082, q = [[x, 1.52, z], [x + 0.13, 1.75, z], [x, 1.98, z], [x - 0.13, 1.75, z]];
          if (s > 0) P.face(...q, [0, 0, 1], [0.60, 0.50, 0.32], 0); else P.face(q[3], q[2], q[1], q[0], [0, 0, -1], [0.60, 0.50, 0.32], 0);
        }
        if (W > 1) P.box(xm - 0.02, xm + 0.02, 0.13, 1.42, z0, z1, d, 1, 'fblr');
      }
      for (let x = x0 + 0.1; x < x1; x += 0.19) P.box(x - 0.012, x + 0.012, 2.1, 2.32, -0.012, 0.012, [0.7, 0.7, 0.7], 1, 'fblr');
      P.box(x0, x1, 2.2, 2.225, -0.014, 0.014, [0.7, 0.7, 0.7], 1, 'fbtu');
    }
    P.box(1.9, 1.94, 1.0, 1.16, -0.13, 0.13, STEEL, 0, 'fblrtu').box(-0.27, -0.23, 1.0, 1.2, -0.13, 0.13, STEEL, 0, 'fblrtu');
    return P.geo();
  },
};

class Xf {
  constructor() { this.m = []; this.c = []; }
  data(tint, wall, r) { const p = (c) => Math.round(c[0] * 255) * 65536 + Math.round(c[1] * 255) * 256 + Math.round(c[2] * 255); this.c.push(p(tint), p(wall), r); }
  put(x, y, z, yaw, sx, sy, sz, tint, wall = tint, r = 0) { const t = this._t ||= []; putXf(t, 0, x, y, z, yaw, sx, sy, sz); this.m.push(...t); this.data(tint, wall, r); }
  // free basis: columns X Y Z
  basis(X, Y, Z, o, tint) { this.m.push(X[0], X[1], X[2], 0, Y[0], Y[1], Y[2], 0, Z[0], Z[1], Z[2], 0, o[0], o[1], o[2], 1); this.data(tint, tint, 0); }
}

// ---------------------------------------------------------------- footprints
function cleanRing(outer) {
  let r = outer.map((p) => [p[0], p[1]]).filter((p, i, a) => { const q = a[(i + 1) % a.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.12; });
  for (let i = 0; i < r.length && r.length > 4;) {      // drop points on a straight wall
    const a = r[(i + r.length - 1) % r.length], b = r[i], c = r[(i + 1) % r.length], L = Math.hypot(c[0] - a[0], c[1] - a[1]);
    if (L > 0.3 && Math.abs((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / L < 0.12) r.splice(i, 1); else i++;
  }
  if (r.length < 3) return null;
  if (ringArea(r) < 0) r = r.reverse();
  return r;
}

function inPoly(x, z, r) {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > z) !== (r[j][1] > z) && x < (r[j][0] - r[i][0]) * (z - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c;
  return c;
}

// right-angled outline -> its maximal rectangles: hip roofs of one pitch over them unite into the exact roof with valleys
function rectsOf(r) {
  let L = 0, a0 = 0;
  const E = r.map((p, i) => { const q = r[(i + 1) % r.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]), a = Math.atan2(q[1] - p[1], q[0] - p[0]); if (l > L) { L = l; a0 = a; } return [l, a]; });
  for (const [l, a] of E) {
    const d = Math.abs((((a - a0 + Math.PI / 4) % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2) - Math.PI / 4);
    if (d * l > 0.5 && d > 0.06) return null;
  }
  const c = Math.cos(a0), s = Math.sin(a0), P = r.map(([x, z]) => [x * c + z * s, -x * s + z * c]);
  const axis = (k) => {
    const v = P.map((p) => p[k]).sort((a, b) => a - b), out = [];
    for (let i = 0; i < v.length;) { let j = i, sum = 0; while (j < v.length && v[j] - v[i] < 0.5) sum += v[j++]; out.push(sum / (j - i)); i = j; }
    return out;
  };
  const U = axis(0), V = axis(1), nu = U.length - 1, nv = V.length - 1;
  if (nu < 1 || nv < 1 || nu > 9 || nv > 9) return null;
  const S = Array.from({ length: nu + 1 }, () => new Array(nv + 1).fill(0));        // prefix sums of the covered cells
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) S[i + 1][j + 1] = S[i][j + 1] + S[i + 1][j] - S[i][j] + (inPoly((U[i] + U[i + 1]) / 2, (V[j] + V[j + 1]) / 2, P) ? 1 : 0);
  const full = (i0, i1, j0, j1) => i0 >= 0 && j0 >= 0 && i1 <= nu && j1 <= nv && S[i1][j1] - S[i0][j1] - S[i1][j0] + S[i0][j0] === (i1 - i0) * (j1 - j0);
  const out = [];
  for (let i0 = 0; i0 < nu; i0++) for (let i1 = i0 + 1; i1 <= nu; i1++) for (let j0 = 0; j0 < nv; j0++) for (let j1 = j0 + 1; j1 <= nv; j1++) {
    if (!full(i0, i1, j0, j1) || full(i0 - 1, i1, j0, j1) || full(i0, i1 + 1, j0, j1) || full(i0, i1, j0 - 1, j1) || full(i0, i1, j0, j1 + 1)) continue;
    out.push([U[i0], V[j0], U[i1], V[j1]]);
  }
  if (!out.length || out.length > 9) return null;
  out.sort((a, b) => (b[2] - b[0]) * (b[3] - b[1]) - (a[2] - a[0]) * (a[3] - a[1]));
  const W = (u, v) => [u * c - v * s, u * s + v * c];
  return out.map(([u0, v0, u1, v1]) => { const q = [W(u0, v0), W(u1, v0), W(u1, v1), W(u0, v1)]; return u1 - u0 >= v1 - v0 ? q : [q[1], q[2], q[3], q[0]]; });
}

function quadOf(r) {
  for (let i = 0; i < 4; i++) { const a = r[i], b = r[(i + 1) % 4], c = r[(i + 2) % 4]; if ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) <= 0) return null; }
  const l = (i) => Math.hypot(r[(i + 1) % 4][0] - r[i][0], r[(i + 1) % 4][1] - r[i][1]);
  return l(0) + l(2) >= l(1) + l(3) ? r : [r[1], r[2], r[3], r[0]];
}

const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
// corner of two edge lines a->b, b->c pushed out by oa, ob
function offsetCorner(a, b, c, oa, ob) {
  const d1 = [b[0] - a[0], b[1] - a[1]], d2 = [c[0] - b[0], c[1] - b[1]], l1 = Math.hypot(...d1) || 1, l2 = Math.hypot(...d2) || 1;
  const p = [b[0] + d1[1] / l1 * oa, b[1] - d1[0] / l1 * oa], q = [b[0] + d2[1] / l2 * ob, b[1] - d2[0] / l2 * ob], k = cross(d1, d2);
  if (Math.abs(k) < 0.2 * l1 * l2) return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  const t = cross([q[0] - p[0], q[1] - p[1]], d2) / k;
  return [p[0] + d1[0] * t, p[1] + d1[1] * t];
}

const FASCIA = 0.17;
// pitched roof over a convex quad (q0q1 long side). gable = [end q3q0, end q1q2]; o = overhangs of the 4 sides; returns the ridge
function quadRoof(B, q, gable, k, o, top, st) {
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], mA = mid(q[3], q[0]), mB = mid(q[1], q[2]), L = Math.hypot(mB[0] - mA[0], mB[1] - mA[1]) || 1;
  const D = (Math.hypot(q[0][0] - q[3][0], q[0][1] - q[3][1]) + Math.hypot(q[1][0] - q[2][0], q[1][1] - q[2][1])) / 2;
  const run = Math.min(D / 2, gable[0] || gable[1] ? L * 0.9 : L / 2), H = k * D / 2, t = [(mB[0] - mA[0]) / L, (mB[1] - mA[1]) / L];
  const P = q.map((p, i) => { const oa = o[(i + 3) % 4], ob = o[i], c = offsetCorner(q[(i + 3) % 4], p, q[(i + 1) % 4], oa, ob), side = i === 0 || i === 3 ? 0 : 1; return [c[0], top - k * (gable[side] ? o[i < 2 ? 0 : 2] : Math.min(oa, ob)), c[1]]; });
  const rA = gable[0] ? -o[3] : run, rB = gable[1] ? -o[1] : run;
  const RA = [mA[0] + t[0] * rA, top + H, mA[1] + t[1] * rA], RB = [mB[0] - t[0] * rB, top + H, mB[1] - t[1] * rB], UP = [0, 1, 0];
  B.surf(st.roofCol, st.roof);
  B.quad(P[0], P[1], RB, RA, UP); B.quad(P[2], P[3], RA, RB, UP);
  if (!gable[0]) B.tri(P[3], P[0], RA, UP);
  if (!gable[1]) B.tri(P[1], P[2], RB, UP);
  B.surf(st.fascia, TRIM);
  const low = (p) => [p[0], p[1] - FASCIA, p[2]];
  const board = (a, b, out) => B.quad(low(a), low(b), b, a, out);
  const nS = [t[1], 0, -t[0]], nN = [-t[1], 0, t[0]], eA = [-t[0], 0, -t[1]], eB = [t[0], 0, t[1]];
  board(P[0], P[1], nS); board(P[2], P[3], nN);
  if (gable[0]) { board(P[3], RA, eA); board(RA, P[0], eA); } else board(P[3], P[0], eA);
  if (gable[1]) { board(P[1], RB, eB); board(RB, P[2], eB); } else board(P[1], P[2], eB);
  B.surf(shade(st.roofCol, 0.85), TRIM);                                                    // ridge cap
  for (const n of [nS, nN]) { const e = (r) => [r[0] + n[0] * 0.16, r[1] + 0.035 - 0.16 * k, r[2] + n[2] * 0.16], u = (r) => [r[0], r[1] + 0.045, r[2]]; B.quad(e(RA), e(RB), u(RB), u(RA), UP); }
  // gable walls
  const slot = Math.round(D * 10) % 7 / 7;
  for (const [g, a, b, m, out] of [[gable[0], q[3], q[0], mA, eA], [gable[1], q[1], q[2], mB, eB]]) {
    if (!g) continue;
    B.surf(st.gable || st.col, st.gable ? PLANK : st.wall);
    if (H > 1.75 && D > 5) { B.open(1, -1, 1, Math.round(slot * 255), 0.8, 0.8, top + 0.3, st.win === OLD ? OLD : PLASTIC, st.frame); st.attic?.push([m, out, st.win === OLD ? OLD : PLASTIC, top + 0.3, slot]); }
    const W = Math.hypot(b[0] - a[0], b[1] - a[1]);
    // viewer's left is the end of the edge
    B.tri([b[0], top, b[1]], [a[0], top, a[1]], [m[0], top + H, m[1]], out, 0, W, W / 2, W);
  }
  return { RA, RB, H, D, L, t };
}

// ---------------------------------------------------------------- build
// up: Uptown (up.b = CityBuilder, up.root = holder group, up.fields.push(new Field(...)) for camera-ring instances), list: claimed records
export async function buildPrivateHouses(up, list) {
  if (!list.length) return;
  const t0 = performance.now(), ph = up.b.physics, shared = up.b.shared;
  // neighbours: every footprint of the upper city in a hash of 24 m cells
  const G = new Map(), CS = 24;
  const recs = [...(up.b.data.buildings || []), ...(up.b.data.ctx_buildings || up.d.buildings)].map((b) => {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const p of b.outer) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
    const e = { b, x0, x1, z0, z1 };
    for (let i = Math.floor(x0 / CS); i <= Math.floor(x1 / CS); i++) for (let j = Math.floor(z0 / CS); j <= Math.floor(z1 / CS); j++) { const k = i * 10007 + j, a = G.get(k); if (a) a.push(e); else G.set(k, [e]); }
    return e;
  });
  const other = (x, z, me) => { for (const e of G.get(Math.floor(x / CS) * 10007 + Math.floor(z / CS)) || []) if (e.b !== me && x > e.x0 && x < e.x1 && z > e.z0 && z < e.z1 && inPoly(x, z, e.b.outer)) return true; return false; };
  const pts = (arr, X, Z) => { const m = new Map(); for (const p of arr) { const k = Math.floor(X(p) / CS) * 10007 + Math.floor(Z(p) / CS), a = m.get(k); if (a) a.push(p); else m.set(k, [p]); } return m; };
  const doorHash = pts(up.d.doors, (d) => d.x + Math.sin(d.yaw) * 1.6, (d) => d.z + Math.cos(d.yaw) * 1.6), signHash = pts(Object.values(up.d.tiles).flatMap((t) => t.signs), (s) => s[0], (s) => s[1]);
  const near = (m, x, z, R, f) => { for (let i = Math.floor((x - R) / CS); i <= Math.floor((x + R) / CS); i++) for (let j = Math.floor((z - R) / CS); j <= Math.floor((z + R) / CS); j++) for (const p of m.get(i * 10007 + j) || []) f(p); };

  const bufs = new Map(), X = {};
  for (const k of ['old', 'plastic', 'veranda', 'garage', 'shop', 'door', 'shutters', 'grille', 'trim', 'tube', 'dish', 'gate']) X[k] = new Xf();
  const WIN = ['old', 'plastic', 'veranda', 'garage', 'shop'], CONC = [0.56, 0.55, 0.52];
  const stat = {}, street = (e) => [4, 7, 10].some((d) => ph.groundHeight((e.p[0] + e.q[0]) / 2 + e.nx * d, (e.p[1] + e.q[1]) / 2 + e.nz * d) < 0.1);

  for (const b of list) {
    const r = cleanRing(b.outer);
    if (!r) { ph.addBuildingPoly(b.outer, b.base, b.top); continue; }
    const n = r.length, area = ringArea(r), R = makeRng((Number(b.id) * 2654435761) >>> 0), shed = area < SHED;
    const lv = shed ? 1 : b.levels, st = pickStyle(R, area, lv);
    stat[st.id] = (stat[st.id] || 0) + 1;
    let top = shed ? R.range(2.6, 2.95) : b.top;
    let cx = 0, cz = 0;
    for (const p of r) { cx += p[0] / n; cz += p[1] / n; }
    st.roofCol = shade(R.next() < 0.9 ? (st.roof === SLATE ? C.slate : st.roof === SEAM ? C.tin : C.metal)[R.int(0, st.roof === SLATE ? 2 : st.roof === SEAM ? 3 : 5)] : C.tin[3], R.range(0.9, 1.08));
    st.fascia = st.id === 'adobe' || st.id === 'brick' ? shade(st.frame, 0.9) : st.roof === SLATE ? [0.42, 0.36, 0.30] : R.next() < 0.5 ? [0.80, 0.79, 0.76] : shade(st.roofCol, 0.9);
    st.attic = [];

    // edges: outward normal, party walls, signs
    const E = r.map((p, i) => {
      const q = r[(i + 1) % n], L = Math.hypot(q[0] - p[0], q[1] - p[1]), tx = (q[0] - p[0]) / L, tz = (q[1] - p[1]) / L, e = { p, q, L, tx, tz, nx: tz, nz: -tx, party: false, signs: 0, n: 0, door: -1, kind: st.win };
      for (const f of L > 6 ? [0.12, 0.37, 0.63, 0.88] : [0.2, 0.5, 0.8]) if (other(p[0] + tx * L * f + e.nx * 0.55, p[1] + tz * L * f + e.nz * 0.55, b)) { e.party = true; break; }
      return e;
    });
    let signH = 0;
    if (!shed) for (const e of E) {
      const mx = (e.p[0] + e.q[0]) / 2, mz = (e.p[1] + e.q[1]) / 2;
      near(signHash, mx, mz, e.L / 2 + 1, (s) => {
        const d = (s[0] - e.p[0]) * e.nx + (s[1] - e.p[1]) * e.nz, u = (s[0] - e.p[0]) * e.tx + (s[1] - e.p[1]) * e.tz;
        if (Math.abs(d) < 0.7 && u > 0 && u < e.L && s[2] * e.nx + s[3] * e.nz > 0.9) { e.signs++; signH = Math.max(signH, s[4] / 4.6); }
      });
    }
    if (signH && lv === 1) top = Math.max(top, SIDEWALK_Y + 3.1 + signH + 0.38);        // a shop is taller: its sign has to fit under the eaves
    if (!b.town) ph.addBuildingPoly(b.outer, b.base, top);

    // street door: where the orders lead, else the freest long wall
    let de = null, du = 0;
    near(doorHash, cx, cz, 14, (d) => {
      const x = d.x + Math.sin(d.yaw) * 1.6, z = d.z + Math.cos(d.yaw) * 1.6;
      for (const e of E) { const dist = (x - e.p[0]) * e.nx + (z - e.p[1]) * e.nz, u = (x - e.p[0]) * e.tx + (z - e.p[1]) * e.tz; if (!de && Math.abs(dist) < 0.6 && u > 0 && u < e.L && e.L > 1.6) { de = e; du = u; } }
    });
    if (!de) {
      let best = -1;
      for (const e of E) {
        if (e.party || e.L < (shed ? 1.5 : 2.4)) continue;
        const mx = (e.p[0] + e.q[0]) / 2 + e.nx * 1.8, mz = (e.p[1] + e.q[1]) / 2 + e.nz * 1.8, s = Math.min(e.L, 9) * (0.55 + 0.45 * R.next()) * (other(mx, mz, b) ? 0.1 : 1) * (e.signs ? 3 : 1);
        if (s > best) { best = s; de = e; }
      }
      if (de) du = de.L * (0.2 + 0.6 * R.next());
    }

    // openings
    const longest = Math.max(...E.map((e) => e.L));
    let ver = null;
    if (st.veranda) { for (const e of E) if (!e.party && e.L > 5.2 && (!ver || (e === de) > (ver === de))) ver = e; }
    for (const e of E) {
      if (shed) {
        if (e !== de) continue;
        e.n = 1;
        if (area > 13 && e.L > 3.0) { e.kind = GARAGE; e.w = Math.round(Math.min(2.7, e.L - 0.5) * 50) / 50; e.h = 2.0; e.sill = 0.16; } else { e.kind = OLD; e.door = 0; e.w = 1; e.h = 1; e.sill = 1; }
        continue;
      }
      if (e.party && !e.signs) continue;
      let pitch = st.pitch;
      if (e.signs) { e.kind = SHOP; pitch = 3.0; } else if (e === ver) { e.kind = VERANDA; pitch = 2.65; }
      e.n = Math.min(12, Math.floor((e.L - 0.3) / pitch));
      if (!e.n && e.L > 2.0) e.n = 1;
      if (e.n && e.kind !== SHOP && e !== de && e !== ver && e.L < longest * 0.95 && R.next() < (st.win === OLD ? 0.35 : 0.2) && !street(e)) e.n = 0;      // blind side wall
      if (!e.n) continue;
      const P = e.L / e.n, [w, h] = WREF[e.kind];
      e.w = e.kind === VERANDA ? Math.min(w * 1.25, P - 0.25) : Math.min(w * (e.kind === PLASTIC ? (st.big ??= R.range(0.85, 1.2)) : 1), P - 0.5);
      e.w = Math.round(e.w * 50) / 50; e.h = Math.round(h * 50) / 50; e.sill = e.kind === SHOP ? 0.64 : e.kind === VERANDA ? 1.12 : 1.28;   // steps of the packed attributes
      if (e === de) e.door = Math.max(0, Math.min(e.n - 1, Math.floor((e.L - du) / P)));
    }

    // roof
    const tile = (b.town ? up._townTile(cx, cz) : up._tileAt(cx, cz) || up.tiles[0]);
    let B = bufs.get(tile);
    if (!B) bufs.set(tile, B = new Buf());
    const partyAt = (a, c) => { const L = Math.hypot(c[0] - a[0], c[1] - a[1]), nx = (c[1] - a[1]) / L, nz = -(c[0] - a[0]) / L; return [0.2, 0.5, 0.8].some((f) => other(a[0] + (c[0] - a[0]) * f + nx * 0.75, a[1] + (c[1] - a[1]) * f + nz * 0.75, b)); };
    const quad4 = !shed && n === 4 ? quadOf(r) : null, quads = quad4 ? [quad4] : shed ? null : rectsOf(r);
    let topAt = () => top, k = st.k, gables = [], ridge = null;
    if (quads) {
      const Dm = Math.max(...quads.map((q) => Math.min(Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]), Math.hypot(q[2][0] - q[1][0], q[2][1] - q[1][1]))));
      k = Math.min(k, 3.3 / (Dm / 2));
      quads.forEach((q, qi) => {
        const o = q.map((p, i) => (partyAt(p, q[(i + 1) % 4]) ? 0.04 : lv > 1 ? 0.55 : 0.45));
        const inEarlier = (a, c) => { const m = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2], nx = (c[1] - a[1]), nz = -(c[0] - a[0]), l = Math.hypot(nx, nz); return quads.slice(0, qi).some((g) => inPoly(m[0] - nx / l * 0.4, m[1] - nz / l * 0.4, g)); };
        const g = st.hip ? [false, false] : [!inEarlier(q[3], q[0]), !inEarlier(q[1], q[2])];
        if (!g[0] || !g[1]) { const m = Math.min(...o); if (!g[0] && !g[1]) o.fill(m); }
        if (g[0]) o[3] = Math.min(o[3], 0.35);
        if (g[1]) o[1] = Math.min(o[1], 0.35);
        const res = quadRoof(B, q, g, k, o, top, st);
        if (!qi) ridge = res;
        if (g[0]) gables.push([q[3], q[0]]);
        if (g[1]) gables.push([q[1], q[2]]);
      });
    } else {        // lean-to roof over any outline
      let e = E[0];
      for (const f of E) if (f.L * (f === de ? 0.3 : 1) * (f.party ? 0.3 : 1) > e.L * (e === de ? 0.3 : 1) * (e.party ? 0.3 : 1)) e = f;
      const d = (x, z) => x * e.nx + z * e.nz, ds = r.map((p) => d(p[0], p[1])), dm = Math.max(...ds), kk = Math.min(shed ? 0.14 : 0.2, 1.7 / Math.max(1, dm - Math.min(...ds)));
      topAt = (x, z) => top + kk * (dm - d(x, z));
      const O = r.map((p, i) => { const c = offsetCorner(r[(i + n - 1) % n], p, r[(i + 1) % n], E[(i + n - 1) % n].party ? 0.03 : 0.28, E[i].party ? 0.03 : 0.28), l = Math.hypot(c[0] - p[0], c[1] - p[1]); return l > 0.7 ? [p[0] + (c[0] - p[0]) * 0.7 / l, p[1] + (c[1] - p[1]) * 0.7 / l] : c; });
      const Y = O.map((p) => [p[0], topAt(p[0], p[1]) + 0.02, p[1]]);
      B.surf(st.roofCol, st.roof);
      for (const [a, c, f] of THREE.ShapeUtils.triangulateShape(O.map((p) => new THREE.Vector2(p[0], p[1])), [])) B.tri(Y[a], Y[c], Y[f], [0, 1, 0]);
      B.surf(st.fascia, TRIM);
      Y.forEach((p, i) => { const q = Y[(i + 1) % n]; B.quad([p[0], p[1] - 0.14, p[2]], [q[0], q[1] - 0.14, q[2]], q, p, [E[i].nx, 0, E[i].nz]); });
    }

    // walls
    const seedB = R.int(0, 255);
    E.forEach((e, i) => {
      const seed = (seedB + i * 47) % 256, ya = topAt(e.p[0], e.p[1]), yb = topAt(e.q[0], e.q[1]);
      B.surf(st.col, st.wall);
      const upper = e.kind === SHOP && lv > 1, face = (y0, y1, y2) => B.quad([e.q[0], y0, e.q[1]], [e.p[0], y0, e.p[1]], [e.p[0], y1, e.p[1]], [e.q[0], y2, e.q[1]], [e.nx, 0, e.nz], 0, e.L, e.L, 0, e.L);   // u runs from the viewer's left (= q)
      if (e.n) B.open(e.n, e.door, upper ? 1 : lv, seed, e.w, e.h, e.sill, e.kind, e.kind === GARAGE || (e.door === 0 && e.n === 1) ? st.door : e.kind === SHOP ? WHITE : st.frame);
      if (upper) {         // living floor over the shop windows
        face(0, 3.4, 3.4);
        B.surf(st.col, st.wall); B.open(e.n, -1, 1, seed, 1.5, 1.4, 4.28, PLASTIC, st.frame);
        face(3.4, ya, yb);
      } else face(0, ya, yb);
      const yaw = Math.atan2(e.nx, e.nz), at = (u, z = 0) => [e.q[0] - e.tx * u + e.nx * z, e.q[1] - e.tz * u + e.nz * z];
      const trim = (u, y, z, w, h, d, col) => { const [x, zz] = at(u, z); X.trim.put(x, y, zz, yaw, w, h, d, col); };
      const P = e.n ? e.L / e.n : 0;
      for (let f = 0; f < (e.n ? lv : 0); f++) for (let s = 0; s < e.n; s++) {
        const u = (s + 0.5) * P, [x, z] = at(u), rnd = (s * 0.3819 + (upper ? 0 : f * 0.618) + seed / 255) % 1;
        if (upper && f) { X.plastic.put(x, 4.28, z, yaw, 1, 1, 1, st.frame, st.win === PLASTIC ? st.trim : st.col, rnd); continue; }
        if (f === 0 && s === e.door) {
          X.door.put(x, SILL0, z, yaw, 1, 1, 1, st.door, shed ? shade(st.col, 0.9) : st.win === OLD ? st.frame : st.trim, rnd);
          if (shed) { trim(u, 0.15, 0.0, 1.2, 0.2, 0.35, CONC); continue; }
          const [ox, oz] = at(u, 1.7);
          if (e.party || other(ox, oz, b) || ph.groundHeight(ox, oz) < 0.1) { trim(u, 0.12, 0, 1.3, 0.26, 0.34, CONC); continue; }
          const big = st.porch > 1, w = Math.min(big ? 2.3 : 1.7, P + 0.6), d = big ? 1.35 : 1.0, cy = SILL0 + 2.32;
          trim(u, 0.1, 0.0, w, 0.29, d, CONC); trim(u, 0.1, d, w * 0.8, 0.15, 0.32, shade(CONC, 0.92));
          if (cy + 0.45 < top) {        // canopy on two posts or brackets
            const run = d + 0.15, dr = big ? 0.34 : 0.26, l = Math.hypot(run, dr), hw = w + 0.15, [mx, mz] = at(u, 0);
            X.trim.basis([-e.tx * hw, 0, -e.tz * hw], [e.nx * 0.06 * dr / l, 0.06 * run / l, e.nz * 0.06 * dr / l], [e.nx * run, -dr, e.nz * run], [mx, cy + dr, mz], st.roof === SLATE ? [0.5, 0.5, 0.48] : st.roofCol);
            for (const s2 of [-1, 1]) if (big || R.next() < 0.7) trim(u + s2 * (w / 2 - 0.08), SILL0 - 0.02, d - 0.16, big && st.wall === STUCCO ? 0.2 : 0.09, cy - SILL0 + 0.06, big && st.wall === STUCCO ? 0.2 : 0.09, big ? st.trim : st.frame);
          }
          continue;
        }
        const [wr, hr] = WREF[e.kind], surr = st.win === PLASTIC ? (st.wall === BRICK && !st.quoins ? shade(st.col, 0.8) : st.trim) : st.col, y = e.sill + f * FLOOR_H;
        X[WIN[e.kind]].put(x, y, z, yaw, e.w / wr, e.h / hr, 1, e.kind === GARAGE ? st.door : e.kind === SHOP ? WHITE : st.frame, e.kind === GARAGE ? st.col : surr, rnd);
        if (st.shutters && e.kind === OLD && P > e.w * 2.25) X.shutters.put(x, y, z, yaw, e.w / wr, e.h / hr, 1, st.frame);
        if (st.grille && f === 0 && e.kind === PLASTIC) X.grille.put(x, y, z, yaw, e.w / wr, e.h / hr, 1, rnd < 0.5 ? WHITE : [0.13, 0.13, 0.14]);
        if (st.win === PLASTIC && f === lv - 1 && rnd > 0.8 && P > e.w + 2.2) {      // air conditioner on its bracket
          const v = u + e.w / 2 + 0.7;
          trim(v, y - 0.2, 0.08, 0.78, 0.54, 0.27, [0.84, 0.84, 0.82]); trim(v - 0.12, y - 0.14, 0.35, 0.42, 0.42, 0.012, [0.40, 0.41, 0.42]); trim(v, y - 0.25, 0, 0.6, 0.05, 0.36, [0.3, 0.3, 0.3]);
        }
      }
      if (shed) return;
      // plinth in pieces around the door, belt course, quoins
      const pl = st.plinth || [0.48, 0.47, 0.44], dU = e.door >= 0 ? (e.door + 0.5) * P : -1;
      if (dU < 0) trim(e.L / 2, 0.02, 0, e.L + 0.1, 0.42, 0.05, pl);
      else for (const [a, c] of [[-0.05, dU - 0.5], [dU + 0.5, e.L + 0.05]]) if (c - a > 0.1) trim((a + c) / 2, 0.02, 0, c - a, 0.42, 0.05, pl);
      if (st.belt && lv > 1) trim(e.L / 2, 3.32, 0, e.L + 0.08, 0.2, 0.04, st.trim);
      if (st.quoins && !e.party && e.L > 2.5) for (const u of [0.17, e.L - 0.17]) for (let y = 0.44, j = 0; y < top - 0.5; y += 0.42, j++) trim(j % 2 ? u : u < 1 ? u - 0.04 : u + 0.04, y, 0, j % 2 ? 0.34 : 0.26, 0.38, 0.03, st.trim);
      // gutter and downpipe on the eaves side
      if (!quads || e.party || e.L < 2.5) return;
      const mx = (e.p[0] + e.q[0]) / 2, mz = (e.p[1] + e.q[1]) / 2;
      if (gables.some(([a, c]) => { const l = Math.hypot(c[0] - a[0], c[1] - a[1]), tx = (c[0] - a[0]) / l, tz = (c[1] - a[1]) / l; return Math.abs((mx - a[0]) * tz - (mz - a[1]) * tx) < 0.3 && Math.abs(tx * e.tx + tz * e.tz) > 0.9; })) {
        if (R.next() < 0.22) { const [x, z] = at(0.9); X.dish.put(x, top - 0.35, z, yaw, 1, 1, 1, WHITE); }
        return;
      }
      if (st.roof === SLATE && R.next() < 0.6) return;
      const o = lv > 1 ? 0.55 : 0.45, gy = top - k * o - 0.1, gc = st.roof === TILE || st.roof === PROFILE ? shade(st.roofCol, 1.1) : [0.58, 0.60, 0.61], [gx, gz] = at(e.L / 2, o + 0.05);
      X.tube.basis([-e.tx * e.L, 0, -e.tz * e.L], [0, 0.065, 0], [e.nx * 0.065, 0, e.nz * 0.065], [gx, gy, gz], gc);
      const [px, pz] = at(0.22, 0.09), ph0 = gy - 0.45 - 0.3;
      X.tube.basis([0, ph0, 0], [-e.tx * 0.045, 0, -e.tz * 0.045], [-e.nx * 0.045, 0, -e.nz * 0.045], [px, 0.3 + ph0 / 2, pz], gc);
      const [ex, ez] = at(0.22, (0.09 + o) / 2), dz = o - 0.04;
      X.tube.basis([e.nx * dz, 0.45, e.nz * dz], [-e.nx * 0.03, 0.03, -e.nz * 0.03], [e.tx * 0.045, 0, e.tz * 0.045], [ex, gy - 0.23, ez], gc);
    });
    for (const [m, out, kind, y, rnd] of st.attic) { const [wr, hr] = WREF[kind]; X[WIN[kind]].put(m[0], Math.round(y * 25) / 25, m[1], Math.atan2(out[0], out[2]), 0.8 / wr, 0.8 / hr, 1, st.frame, st.win === PLASTIC ? st.trim : st.col, Math.round(rnd * 255) / 255); }

    // brick chimney near the ridge
    if (ridge && R.next() < (lv === 1 ? 0.85 : 0.6)) {
      const f = R.range(0.25, 0.75), off = R.next() < 0.5 ? 0.45 : -0.45, { RA, RB, t } = ridge, x = RA[0] + (RB[0] - RA[0]) * f - t[1] * off, z = RA[2] + (RB[2] - RA[2]) * f + t[0] * off, y0 = RA[1] - 1.0, y1 = RA[1] + R.range(0.55, 0.95);
      const bx = (hw, a, c, col, type) => {
        const q = [[-hw, -hw], [hw, -hw], [hw, hw], [-hw, hw]].map(([u, v]) => [x + t[0] * u - t[1] * v, z + t[1] * u + t[0] * v]);
        B.surf(col, type);
        q.forEach((p, i) => { const s = q[(i + 1) % 4]; B.quad([p[0], a, p[1]], [s[0], a, s[1]], [s[0], c, s[1]], [p[0], c, p[1]], [(p[0] + s[0]) / 2 - x, 0, (p[1] + s[1]) / 2 - z], 0, hw * 2, hw * 2, 0); });
        B.surf(shade(col, 0.8), TRIM); B.quad(...q.map((p) => [p[0], c, p[1]]), [0, 1, 0]);
      };
      if (Math.abs(x * 7.31 + z * 3.17) % 1 < 0.7) (up.chimneys ??= []).push([x, y1 + 0.4, z, 0.55, 2]);   // smoke.js: the stoves are lit in winter
      bx(0.26, y0, y1, R.next() < 0.7 ? C.brick[1] : C.brick[2], BRICK); bx(0.32, y1, y1 + 0.09, [0.5, 0.49, 0.47], TRIM); bx(0.13, y1 + 0.09, y1 + 0.32, [0.12, 0.11, 0.11], TRIM);
    }
  }

  // street gates in front of the plots, over the sheet fences drawn by uptown.js
  up.d.fences.forEach(([ax, az, bx, bz, c, h], i) => {
    const R = makeRng(i * 7919 + 13), L = Math.hypot(bx - ax, bz - az);
    if (L > 8 && R.next() < 0.8) {
      const u = R.range(3.2, L - 4.2) / L, tx = (bx - ax) / L, tz = (bz - az) / L, yaw = Math.atan2(tz, -tx), b0 = C.brick[R.int(0, 4)];
      X.gate.put(ax + (bx - ax) * u, SIDEWALK_Y, az + (bz - az) * u, yaw, 1, Math.max(0.94, h / 2.25), 1, C.gate[R.int(0, 5)], b0);
    }
    const cy = -Math.atan2(bz - az, bx - ax);        // the unit box starts at its back side: half a cap back
    X.trim.put(ax - Math.sin(cy) * 0.27, SIDEWALK_Y + h + 0.25, az - Math.cos(cy) * 0.27, cy, 0.54, 0.07, 0.54, [0.62, 0.61, 0.58]);
  });

  const cut = { value: new THREE.Vector2(1e9, 1e9) }, mat = tileMaterial(shared, cut), casters = [];
  let verts = 0;
  for (const [t, B] of bufs) {
    t.add(B.geometry(), mat, 'PrivateHouses', 1800);
    casters.push([t, t.meshes[t.meshes.length - 1][0]]);
    verts += B.n;
  }

  const pm = partMaterial(shared), g = (n, lo) => [{ geometry: MOD[n](lo), material: pm }], F = [];
  const add = (key, levels) => { if (X[key].m.length) F.push(new Field(up.root, `Private_${key}`, new Float32Array(X[key].m), levels, { colors: new Float32Array(X[key].c), tintAll: true, step: 1e-3 })); };
  for (const k of ['old', 'plastic', 'veranda']) add(k, [{ parts: g(k), maxDist: FINE }, { parts: g(k, true), maxDist: NEAR }]);
  for (const k of ['garage', 'shop', 'door']) add(k, [{ parts: g(k), maxDist: NEAR }]);
  add('shutters', [{ parts: g('shutters'), maxDist: NEAR }]);
  add('grille', [{ parts: g('grille'), maxDist: 45 }]);
  add('trim', [{ parts: g('unit'), maxDist: 80, castShadow: true }]);
  add('tube', [{ parts: g('tube'), maxDist: 65 }]);
  add('dish', [{ parts: g('dish'), maxDist: 110 }]);
  add('gate', [{ parts: g('gate'), maxDist: 110, castShadow: true }]);
  // all rings move together: the wall shader cuts its holes around the same centre
  up.fields.push({ _x: 1e9, _z: 1e9, update(x, z) {
    if (Math.hypot(x - this._x, z - this._z) < 5) return;
    this._x = x; this._z = z;
    for (const f of F) { f._x = 1e9; f.update(x, z); }
    cut.value.set(x, z);
    for (const [t, m] of casters) m.castShadow = Math.max(Math.abs(x - t.cx) - t.hx, Math.abs(z - t.cz) - t.hz) < 75;
  } });
  up.b.stats.private = { houses: list.length, styles: stat, tris: verts / 3, windows: (X.old.m.length + X.plastic.m.length + X.veranda.m.length) / 16, mb: Math.round(Object.values(X).reduce((a, x) => a + (x.m.length + x.c.length) * 4, 0) / 1e6), ms: Math.round(performance.now() - t0) };
  console.log('private houses', JSON.stringify(up.b.stats.private));
}
