import * as THREE from 'three';
import { SIDEWALK_Y, hash2, pointInPolygon } from './config.js';
import { NOISE_GLSL } from './shaders.js';

// The small buildings between the blocks of flats. The map only says "building", and as village cottages with chimneys they were
// nonsense there. scripts/small_houses.py finds them and says what each one is: a shop goes to publicHouses.js as a flat
// pavilion with a board over its front, kiosks, garages and substations are drawn here (after street photos of 2024-2025).
const URL_ROOT = '/web-assets/uptown/', SEEN = 700;

export const loadSmall = () => fetch(`${URL_ROOT}small_houses.json`).then((r) => (r.ok ? r.json() : null), () => null);
export const claimsSmall = (b) => Boolean(b.small);

// before the houses are built
export function applySmall(d, S) {
  if (!S) return;
  const gone = new Set(S.gone), tiles = Object.values(d.tiles).filter((t) => t.signs), lost = d.buildings.filter((b) => gone.has(Number(b.id)) || S.move[b.id]);
  const by = (x, z) => lost.some((b) => Math.abs(b.outer[0][0] - x) < 60 && Math.abs(b.outer[0][1] - z) < 60 && b.outer.some((p, i) => { const q = b.outer[(i + 1) % b.outer.length], t = Math.max(0, Math.min(1, ((x - p[0]) * (q[0] - p[0]) + (z - p[1]) * (q[1] - p[1])) / ((q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2))); return Math.hypot(p[0] + (q[0] - p[0]) * t - x, p[1] + (q[1] - p[1]) * t - z) < 0.6; }));
  for (const t of tiles) if (t.signs.some((s) => by(s[0], s[1]))) t.signs = t.signs.filter((s) => !by(s[0], s[1]));
  const moved = Object.values(S.move);
  if (moved.length) { d.trees = d.trees.filter(([x, z]) => !moved.some((o) => pointInPolygon(x, z, o))); d.parked = d.parked.filter(([x, z]) => !moved.some((o) => pointInPolygon(x, z, o))); }
  d.buildings = d.buildings.filter((b) => !gone.has(Number(b.id)));
  for (const b of d.buildings) {
    const h = S.houses[b.id];
    if (!h || (d.handmade || []).includes(b)) continue;
    const [k, x, z, nx, nz, L, cell] = h;
    if (S.move[b.id]) b.outer = S.move[b.id];
    b.roof = 'flat';
    if (k === 's') {
      if (S.move[b.id] || !b.roof_i) {        // a flat roof instead of the pitched one
        const holes = b.holes || [], V2 = (r) => r.map((p) => new THREE.Vector2(p[0], p[1])), all = [...b.outer, ...holes.flat()];
        b.roof_v = all.flat(); b.roof_i = THREE.ShapeUtils.triangulateShape(V2(b.outer), holes.map(V2)).flat();
      }
      b.type = 'modern'; b.levels = Math.min(b.levels, 3); b.sign_at = [x, z, x, z];
      if (cell === undefined || L < 3) continue;
      const w = Math.min(5.2, L * 0.7), t = tiles.find((q) => q.signs.length && Math.abs(q.signs[0][0] - x) < 160 && Math.abs(q.signs[0][1] - z) < 160) || tiles[0];
      t.signs.push([x + nx * 0.12, z + nz * 0.12, nx, nz, w, cell]);
    } else b.small = h;
  }
}

// ---------------------------------------------------------------- kiosks, garages, substations
const lin = (s) => [1, 3, 5].map((i) => (parseInt(s.slice(i, i + 2), 16) / 255) ** 2.2);
const LS = (a) => a.map(lin), pick = (q, a) => a[Math.min(a.length - 1, Math.floor(q * a.length))];
const FASCIA = LS(['#1f7a3e', '#1f7a3e', '#a8201e', '#1c4a8c', '#d9a016', '#c9541a', '#2a2c30', '#6d2140']);
const BODY = LS(['#e6e4dd', '#d9d3c4', '#c9cccd', '#2f6b48', '#35588c', '#8a3a2c', '#5b5e62']);
const DOOR = LS(['#5d6a72', '#3f5e52', '#7a3b2c', '#4a4d52', '#335a80', '#8b8d8c']);
const WALL = LS(['#cfc9ba', '#b9b2a2', '#d8d6cf', '#a9836a']);
const WHITE = lin('#ebebe6'), TIN = lin('#8d9294'), DARK = lin('#26282b'), CONC = lin('#98958c'), YELLOW = lin('#e8b81c');
// surfaces of the shader: paint, corrugated sheet, siding, shelves behind glass, roller shutter, sign, brick, steel door
const PAINT = 0, RIB = 1, LAP = 2, GLASS = 3, ROLL = 4, SIGN = 5, BRICK = 6, GATE = 7, LATTICE = 8;

class Buf {
  constructor() { this.p = []; this.n = []; this.uv = []; this.c = []; this.i = []; }
  // corners counter-clockwise from outside, from the lower left; uv in metres unless given
  quad(P, n, c, k, uv, r = 0) {
    const o = this.p.length / 3, w = Math.hypot(P[1][0] - P[0][0], P[1][1] - P[0][1], P[1][2] - P[0][2]), h = Math.hypot(P[3][0] - P[0][0], P[3][1] - P[0][1], P[3][2] - P[0][2]), [a, b, e, f] = uv || [0, 0, w, h];
    for (const q of P) { this.p.push(...q); this.n.push(...n); this.c.push(...c, k + r * 0.9); }
    this.uv.push(a, b, e, b, e, f, a, f); this.i.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
}

// everything of one house is put together in the frame of its front: u to the viewer's right, y up, o outwards
function frame(B, x, z, nx, nz) {
  const at = (u, y, o) => [x + nz * u + nx * o, y, z - nx * u + nz * o];
  const N = { f: [nx, 0, nz], b: [-nx, 0, -nz], r: [nz, 0, -nx], l: [-nz, 0, nx], t: [0, 1, 0], d: [0, -1, 0] };
  const box = (u0, u1, y0, y1, o0, o1, c, k = PAINT, sides = 'fblrt', uv = null, r = 0) => {
    const a = (i, j, m) => at(i ? u1 : u0, j ? y1 : y0, m ? o1 : o0), q = (s, P) => { if (sides.includes(s)) B.quad(P, N[s], c, k, s === 'f' ? uv : null, r); };
    q('f', [a(0, 0, 1), a(1, 0, 1), a(1, 1, 1), a(0, 1, 1)]); q('b', [a(1, 0, 0), a(0, 0, 0), a(0, 1, 0), a(1, 1, 0)]);
    q('r', [a(1, 0, 1), a(1, 0, 0), a(1, 1, 0), a(1, 1, 1)]); q('l', [a(0, 0, 0), a(0, 0, 1), a(0, 1, 1), a(0, 1, 0)]);
    q('t', [a(0, 1, 1), a(1, 1, 1), a(1, 1, 0), a(0, 1, 0)]); q('d', [a(0, 0, 0), a(1, 0, 0), a(1, 0, 1), a(0, 0, 1)]);
  };
  return { at, box, N };
}

function kiosk(B, F, W, D, id, cell) {
  const R = (n) => hash2(id * 0.013, n), y0 = SIDEWALK_Y, H = 2.75 + R(1) * 0.3, body = pick(R(2), BODY), fas = cell === 0 ? FASCIA[0] : pick(R(3), FASCIA), skin = pick(R(4), [RIB, LAP, LAP, PAINT]), h = W / 2, { box, at, N } = F;
  box(-h - 0.06, h + 0.06, -0.3, y0 + 0.1, -D - 0.06, 0.06, CONC);                                        // slab
  box(-h, h, y0 + 0.1, y0 + H, -D, 0, body, skin, 'blr');
  const skirt = R(5) < 0.45, sill = y0 + (R(6) < 0.35 ? 0.35 : 0.95), top = y0 + 2.2, dw = 0.95, left = R(7) < 0.5, wide = W > 3.4;
  const d0 = wide ? (left ? -h + 0.12 : h - 0.12 - dw) : 9, a0 = wide && left ? d0 + dw + 0.1 : -h + 0.1, a1 = wide && !left ? d0 - 0.1 : h - 0.1;
  // front: posts, wall under the windows, windows in white frames, door
  box(-h, h, top, y0 + H, -0.12, 0, body, skin, 'f'); box(-h, a0, y0 + 0.1, top, -0.1, 0, body, PAINT, 'f'); box(a1, h, y0 + 0.1, top, -0.1, 0, body, PAINT, 'f');
  box(a0, a1, y0 + 0.1, sill, -0.1, 0, skirt ? WHITE : fas, skirt ? LATTICE : skin, 'f');
  const n = Math.max(1, Math.round((a1 - a0) / 1.15)), w = (a1 - a0) / n;
  for (let i = 0; i < n; i++) {
    const x0 = a0 + i * w, shut = R(20 + i) < 0.14;
    box(x0 + 0.05, x0 + w - 0.05, sill + 0.05, top - 0.05, -0.12, shut ? -0.03 : -0.08, shut ? TIN : DARK, shut ? ROLL : GLASS, 'f', null, R(30 + i));
    for (const [p, q] of [[x0, x0 + 0.05], [x0 + w - 0.05, x0 + w]]) box(p, q, sill, top, -0.08, 0, WHITE, PAINT, 'flr');
    box(x0, x0 + w, sill, sill + 0.05, -0.08, 0, WHITE, PAINT, 'ft'); box(x0, x0 + w, top - 0.05, top, -0.08, 0, WHITE, PAINT, 'fd');
    if (!shut && R(40 + i) < 0.4) box(x0 + 0.1, x0 + w - 0.1, top - 0.45, top - 0.43, -0.08, -0.05, WHITE, PAINT, 'f');
  }
  if (sill > 0.9) box(a0 - 0.03, a1 + 0.03, sill - 0.05, sill, 0, 0.28, TIN, PAINT, 'flrtd');                                 // counter
  if (wide) {
    box(d0, d0 + dw, y0 + 0.1, top, -0.12, -0.05, WHITE, PAINT, 'f'); box(d0 + 0.12, d0 + dw - 0.12, y0 + 0.95, top - 0.12, -0.12, -0.045, DARK, GLASS, 'f', null, 0.3);
    box(d0 + (left ? dw - 0.1 : 0.06), d0 + (left ? dw - 0.06 : 0.1), y0 + 1.0, y0 + 1.25, -0.05, 0.02, TIN); box(d0 - 0.1, d0 + dw + 0.1, -0.2, y0 + 0.08, 0, 0.55, CONC);
  }
  // roof: a thin lid that stands out, the coloured band with the name on it
  const out = 0.3 + R(8) * 0.45, fh = 0.62, y1 = y0 + H - 0.28;
  box(-h - 0.1, h + 0.1, y1, y1 + fh, -D * 0.25, out, fas, R(9) < 0.5 ? RIB : PAINT, 'flrd'); box(-h - 0.12, h + 0.12, y1 + fh, y1 + fh + 0.05, -D - 0.12, out + 0.02, TIN, PAINT, 'fblrt');
  box(-h - 0.1, h + 0.1, y0 + H, y1 + fh, -D - 0.1, -D * 0.25, TIN, PAINT, 'blr');
  if (cell !== undefined) { const sh = Math.min(0.56, (W * 0.86) / 4.6), sw = sh * 4.6; B.quad([at(-sw / 2, y1 + fh / 2 - sh / 2, out + 0.04), at(sw / 2, y1 + fh / 2 - sh / 2, out + 0.04), at(sw / 2, y1 + fh / 2 + sh / 2, out + 0.04), at(-sw / 2, y1 + fh / 2 + sh / 2, out + 0.04)], N.f, [1, 1, 1], SIGN, [(cell % 4) / 4, 1 - (Math.floor(cell / 4) + 1) / 12, (cell % 4) / 4 + 0.25, 1 - Math.floor(cell / 4) / 12]); }
  if (R(10) < 0.6) { const u = -h * 0.4 + R(11) * h * 0.6; box(u, u + 0.78, y0 + 1.75, y0 + 2.29, -D - 0.34, -D - 0.06, WHITE); }     // air conditioner at the back
  return y0 + H + 0.35;
}

function utility(B, F, W, D, id) {
  const R = (n) => hash2(id * 0.013, n), y0 = SIDEWALK_Y, { box } = F, row = W > 8.5 && W / D > 1.5, H = row ? 2.7 : 3.0 + R(1) * 0.5, h = W / 2, wall = pick(R(2), WALL), kind = row && R(3) < 0.4 ? RIB : R(3) < 0.75 ? BRICK : PAINT;
  box(-h, h, -0.4, y0 + H, -D, 0, wall, kind, 'fblr'); box(-h - 0.03, h + 0.03, -0.4, y0 + 0.35, -D - 0.03, 0.03, CONC, PAINT, 'fblrt');
  box(-h - 0.22, h + 0.22, y0 + H, y0 + H + 0.18, -D - 0.22, 0.28, CONC);                                   // roof slab
  const n = row ? Math.floor((W - 0.4) / 3.1) : W > 5 ? 2 : 1, p = W / n;
  for (let i = 0; i < n; i++) {
    const u = -h + (i + 0.5) * p, w = row ? 2.5 : 1.5, c = row ? pick(R(10 + i), DOOR) : pick(R(4), DOOR), t = y0 + (row ? 2.25 : 2.2);
    box(u - w / 2 - 0.07, u + w / 2 + 0.07, y0 + 0.05, t + 0.07, 0, 0.03, TIN, PAINT, 'flrt'); box(u - w / 2, u + w / 2, y0 + 0.08, t, 0, 0.055, c, GATE, 'flrt', [0, 0, 2, 1]);
    if (!row) { box(u - 0.46, u - 0.2, y0 + 1.45, y0 + 1.68, 0.05, 0.062, YELLOW, PAINT, 'f'); box(u - w / 2 - 0.2, u + w / 2 + 0.2, t + 0.18, t + 0.23, 0, 0.6, TIN, PAINT, 'flrtd'); }
  }
  if (!row) for (const s of [-1, 1]) box(s * h * 0.55 - 0.35, s * h * 0.55 + 0.35, y0 + H - 0.65, y0 + H - 0.25, -D - 0.03, -D, DARK, ROLL, 'b');
  return y0 + H + 0.18;
}

function material(shared, map) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.8 });
  m.customProgramCacheKey = () => 'small-houses';
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uSnow: shared.uSnow, uNight: shared.uNight, tSigns: { value: map } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aC; varying vec3 vC; varying vec2 vQ; varying vec3 vW0; varying float vUp; flat varying float vK;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvC = aC.rgb; vK = aC.a; vQ = uv; vW0 = position; vUp = normal.y;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
${NOISE_GLSL}
uniform float uSnow, uNight; uniform sampler2D tSigns; varying vec3 vC; varying vec2 vQ; varying vec3 vW0; varying float vUp; flat varying float vK;
float shLine(float x, float p, float w) { float f = abs(fract(x / p + 0.5) - 0.5) * p, a = fwidth(x); return (1.0 - smoothstep(w, w + a, f)) * smoothstep(p * 0.6, p * 0.2, a); }`)
      .replace('#include <map_fragment>', `
int k = int(vK + 0.001); float rnd = fract(vK + 0.001) / 0.9, rough = 0.78, metal = 0.0; vec3 c = vC, em = vec3(0.0); vec2 q = vQ;
float fine = smoothstep(0.03, 0.006, fwidth(q.x) + fwidth(q.y));
if (k == ${RIB}) { float a = fract(q.x / 0.2); c *= 1.0 - 0.36 * (smoothstep(0.0, 0.12, a) - smoothstep(0.38, 0.5, a)) * smoothstep(0.12, 0.03, fwidth(q.x)); rough = 0.55; metal = 0.15; }
else if (k == ${LAP}) { c *= 1.0 - 0.45 * shLine(q.y, 0.2, 0.008); c *= 0.95 + 0.07 * fract(q.y / 0.2); rough = 0.6; }
else if (k == ${BRICK}) {
  float row = floor(q.y / 0.077), bx = q.x / 0.262 + 0.5 * mod(row, 2.0); vec2 j = vec2(fract(bx) * 0.262, fract(q.y / 0.077) * 0.077);
  float mo = 1.0 - smoothstep(0.004, 0.012, min(min(j.x, 0.262 - j.x), min(j.y, 0.077 - j.y)));
  c = mix(c, mix(c * (0.84 + 0.28 * h21(vec2(floor(bx), row))), vec3(0.36, 0.34, 0.31), mo * 0.7), fine); rough = 0.92;
}
else if (k == ${GATE}) { c *= 1.0 - 0.6 * smoothstep(0.012, 0.004, abs(fract(q.x) - 0.5) < 0.49 ? abs(q.x - 1.0) : 1.0); vec2 e = vec2(fract(q.x), q.y), b = min(e, 1.0 - e); float r = smoothstep(0.07, 0.085, b.x) * smoothstep(0.05, 0.06, b.y); c *= 0.86 + 0.14 * r; if (abs(q.x - 1.08) < 0.035 && abs(q.y - 0.48) < 0.03) c = vec3(0.03); rough = 0.6; metal = 0.1; }
else if (k == ${ROLL}) { c *= 0.72 + 0.36 * fract(q.y / 0.085); rough = 0.5; metal = 0.25; }
else if (k == ${LATTICE}) { vec2 g = vec2(q.x + q.y, q.x - q.y) / 0.16; vec2 f = abs(fract(g) - 0.5); float a = fwidth(g.x) + 0.02, on = 1.0 - smoothstep(0.10, 0.10 + a, min(f.x, f.y)); c = mix(vec3(0.05, 0.05, 0.045), c, mix(on, 0.4, smoothstep(0.3, 0.9, a))); }
else if (k == ${GLASS}) {
  // goods stand in groups of the same thing: boxes, tins and bottles of a few sizes
  float row = floor(q.y / 0.31), y = fract(q.y / 0.31) * 0.31, grp = floor(q.x / 0.42 + row * 0.37), h = h21(vec2(grp, row + rnd * 90.0)), h2 = h21(vec2(grp + 31.0, row + 7.0));
  float w = h2 < 0.35 ? 0.07 : h2 < 0.7 ? 0.105 : 0.14, u = fract(q.x / w) - 0.5, top = h2 < 0.35 ? 0.24 : 0.12 + 0.13 * h;
  float half_ = h2 < 0.35 ? (y > 0.15 ? 0.16 : 0.38) : 0.44;                                  // bottles have a neck
  vec3 good = h < 0.22 ? vec3(0.62, 0.58, 0.50) : h < 0.38 ? vec3(0.46, 0.05, 0.04) : h < 0.52 ? vec3(0.60, 0.40, 0.06) : h < 0.64 ? vec3(0.07, 0.22, 0.08) : h < 0.76 ? vec3(0.24, 0.12, 0.05) : h < 0.86 ? vec3(0.05, 0.14, 0.34) : vec3(0.55, 0.56, 0.56);
  good = mix(good, vec3(0.62, 0.60, 0.55), 0.75 * step(abs(y - top * 0.45), top * 0.16));       // the label
  good *= 0.72 + 0.28 * (1.0 - 4.0 * u * u);
  float on = step(y, top) * step(abs(u), half_) * step(h21(vec2(floor(q.x / w), row + 3.0)), 0.9);
  vec3 far = vec3(0.22, 0.21, 0.19), room = mix(vec3(0.05, 0.048, 0.044), good, on * smoothstep(0.09, 0.02, fwidth(q.x))); room = mix(room, vec3(0.42, 0.40, 0.36), step(0.95, fract(q.y / 0.31)));
  c = mix(far, room, smoothstep(0.16, 0.05, fwidth(q.x))) * 0.42; em = c * (0.5 + 3.2 * uNight) * vec3(1.0, 0.93, 0.8); rough = 0.08;
}
else if (k == ${SIGN}) { vec3 t = texture2D(tSigns, q).rgb; c = t; em = t * uNight * 0.9; rough = 0.45; }
if (k != ${GLASS} && k != ${SIGN}) {
  float d = fbm(vec2(vW0.x + vW0.z, vW0.y * 0.5) * 0.9), low = smoothstep(0.9, 0.12, vW0.y);
  c *= 0.86 + 0.24 * d; c = mix(c, vec3(0.20, 0.18, 0.15), low * (0.25 + 0.35 * d));
  c *= 1.0 - 0.16 * smoothstep(0.55, 0.8, vnoise(vec2((vW0.x + vW0.z) * 5.0, vW0.y * 0.35)));
}
c = mix(c, vec3(0.62, 0.65, 0.70), uSnow * smoothstep(0.35, 0.7, vUp));
diffuseColor.rgb = c;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rough;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metal;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += em;');
  };
  return m;
}

export function buildSmallHouses(up, list, signs) {
  const bufs = new Map(), ph = up.b.physics;
  for (const b of list) {
    const [k, x, z, nx, nz, , cell] = b.small, r = b.outer, id = Number(b.id) % 99991; let f = [x, z, nx, nz];
    if (k === 'u') {                        // a garage or a substation opens on its long side
      let best = 0; const s = r.reduce((a, p, i) => { const q = r[(i + 1) % r.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0) > 0 ? 1 : -1;
      r.forEach((p, i) => { const q = r[(i + 1) % r.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]), m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (s * (q[1] - p[1])) / L, (-s * (q[0] - p[0])) / L]; const v = L * (ph.groundHeight(m[0] + m[2] * 4, m[1] + m[3] * 4) < 0.1 ? 1.3 : 1); if (v > best) { best = v; f = m; } });
    }
    // the box round the outline that looks the same way
    let u0 = 1e9, u1 = -1e9, dp = 0; for (const p of r) { const dx = p[0] - f[0], dz = p[1] - f[1], u = dx * f[3] - dz * f[2]; u0 = Math.min(u0, u); u1 = Math.max(u1, u); dp = Math.max(dp, -(dx * f[2] + dz * f[3])); }
    const c = (u0 + u1) / 2, X = f[0] + f[3] * c, Z = f[1] - f[2] * c, t = up._tileAt(X, Z) || up.tiles[0]; let B = bufs.get(t); if (!B) bufs.set(t, B = new Buf());
    const F = frame(B, X, Z, f[2], f[3]), W = u1 - u0;
    ph.addBuildingPoly(r, b.base, k === 'k' ? kiosk(B, F, W, dp, id, cell) : utility(B, F, W, dp, id));
  }
  const mat = material(up.b.shared, signs);
  for (const [t, B] of bufs) {
    const g = new THREE.BufferGeometry();
    for (const [n, v, s] of [['position', B.p, 3], ['normal', B.n, 3], ['uv', B.uv, 2], ['aC', B.c, 4]]) g.setAttribute(n, new THREE.Float32BufferAttribute(v, s));
    g.setIndex(B.i); t.add(g, mat, 'SmallHouses', SEEN); t.meshes[t.meshes.length - 1][0].castShadow = true;
  }
  up.b.stats.smallHouses = list.length;
}
