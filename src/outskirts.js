import * as THREE from 'three';
import { hash2, makeRng, SIDEWALK_Y } from './config.js';
import { inGorge, roadX } from './alaarcha.js';
import { footprintObb } from './typicalHouses.js';

// Around the city built in detail there was one bare plain up to the mountains. Streets, houses and big buildings here are the
// real ones from OpenStreetMap (scripts/build_outskirts.py) in simple shapes, drawn in tiles; fences, trees and window rows are
// made up. Where the map is empty there are fields with poplar belts. `?outskirts=0` turns it off.
const ON = new URLSearchParams(globalThis.location?.search || '').get('outskirts') !== '0';
const Y = -0.15, C = 40, X0 = -4400, X1 = 6000, Z0 = -3200, Z1 = 9360, NX = (X1 - X0) / C, NZ = (Z1 - Z0) / C, TILE = 1100;
const CITY = [[-1000, -1250, 1620, 330]];
const lin = (c) => new THREE.Color().setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace);
const LITE = new URLSearchParams(globalThis.location?.search || '').get('lite') === '1';
const WALL = [[0.90, 0.88, 0.83], [0.86, 0.80, 0.68], [0.80, 0.84, 0.86], [0.66, 0.44, 0.34], [0.78, 0.70, 0.58], [0.88, 0.86, 0.80]].map(lin);
const FIELD = [[0.50, 0.47, 0.34], [0.38, 0.43, 0.27], [0.43, 0.39, 0.32], [0.45, 0.46, 0.31], [0.33, 0.40, 0.24]].map(lin), GARDEN = [[0.46, 0.46, 0.34], [0.50, 0.47, 0.35], [0.43, 0.44, 0.32]].map(lin), LANE = lin([0.58, 0.55, 0.50]);
const FENCE = [[0.24, 0.36, 0.29], [0.42, 0.27, 0.22], [0.56, 0.56, 0.54], [0.60, 0.42, 0.33], [0.26, 0.33, 0.44], [0.62, 0.58, 0.50]].map(lin), BLOCK = [[0.74, 0.72, 0.67], [0.66, 0.65, 0.62], [0.80, 0.76, 0.66], [0.62, 0.46, 0.38], [0.72, 0.75, 0.77], [0.84, 0.81, 0.75]].map(lin);

// unit house: x along the front, 1 x 1 x 1 to the eaves, roof 0.55 above; aP = (part, u): part 1 = roof
function houseGeo() {
  const p = [], a = [], q = (A, B, D, E, part) => { for (const [v, u, w] of [[A, 0, 0], [B, 1, 0], [D, 1, 1], [A, 0, 0], [D, 1, 1], [E, 0, 1]]) { p.push(...v); a.push(part, u, w); } }, t = (A, B, D) => { for (const v of [A, B, D]) { p.push(...v); a.push(2, 0, 0); } };
  const x = 0.5, z = 0.5, r = 1.55, o = 0.56;
  q([-x, -0.3, z], [x, -0.3, z], [x, 1, z], [-x, 1, z], 0); q([x, -0.3, -z], [-x, -0.3, -z], [-x, 1, -z], [x, 1, -z], 0); q([x, -0.3, z], [x, -0.3, -z], [x, 1, -z], [x, 1, z], 0); q([-x, -0.3, -z], [-x, -0.3, z], [-x, 1, z], [-x, 1, -z], 0);
  q([-o, 0.93, o], [o, 0.93, o], [o, r, 0], [-o, r, 0], 1); q([o, 0.93, -o], [-o, 0.93, -o], [-o, r, 0], [o, r, 0], 1); t([x, 1, z], [x, 1, -z], [x, r, 0]); t([-x, 1, -z], [-x, 1, z], [-x, r, 0]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('aP', new THREE.Float32BufferAttribute(a, 3)); g.computeVertexNormals(); return g;
}
function treeGeo() {   // a crown of two rings, unit height
  const p = [], n = 4, ring = (k, y, r, o) => { const a = ((k + o) / n) * 2 * Math.PI; return [Math.cos(a) * r, y, Math.sin(a) * r]; };
  for (let k = 0; k < n; k++) {
    const a = ring(k, 0.34, 0.46, 0), b = ring(k + 1, 0.34, 0.46, 0), c = ring(k, 0.72, 0.42, 0.5), d = ring(k + 1, 0.72, 0.42, 0.5);
    p.push(...b, ...a, ...c, ...b, ...c, ...d, ...d, ...c, 0, 1, 0, ...a, ...b, 0, 0.1, 0);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(p.map((v, i) => (i % 3 === 1 ? (v - 0.45) * 1.3 : v * 1.7)), 3)); return g;
}
function material(shared, key, vert, frag, params = {}) {
  const m = new THREE.MeshLambertMaterial(params);
  m.customProgramCacheKey = () => `outskirts-${key}`;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uSnow: shared.uSnow, uNight: shared.uNight, uAutumn: shared.uAutumn });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec3 aP;\nvarying vec3 vP;\nvarying float vId, vUp;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n\n#ifdef USE_INSTANCING\nvId = fract(sin(dot(instanceMatrix[3].xz, vec2(12.99, 78.23))) * 43758.5);\n#else\nvId = 0.5;\n#endif\n vUp = objectNormal.y; ${vert}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uSnow, uNight, uAutumn;\nvarying vec3 vP;\nvarying float vId, vUp;\nvec3 oEmit = vec3(0.0);`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${frag}`).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += oEmit;');
  };
  return m;
}

const NEAR_TREES = 1085;   // nearer than this the same trees come from the usual tree fields of uptown.js
const pairs = (f) => { const o = []; for (let i = 0; i < f.length; i += 2) o.push([f[i], f[i + 1]]); return o; };
export async function loadOutskirts() {
  if (!ON) return null;
  try {
    const buf = await (await fetch('/web-assets/uptown/outskirts.json.gz')).arrayBuffer(), h = new Uint8Array(buf, 0, 2);
    if (h[0] !== 0x1f || h[1] !== 0x8b) return JSON.parse(new TextDecoder().decode(buf));   // already unpacked by the browser
    return await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
  } catch (e) { console.warn('outskirts data:', e.message); return null; }
}
// cells of 40 m where the map has nothing
const at = (x, z) => { const i = Math.floor((x - X0) / C), j = Math.floor((z - Z0) / C); return i < 0 || j < 0 || i >= NX || j >= NZ ? -1 : j * NX + i; };
function mapped(buildings, city, osm) {
  const busy = new Uint8Array(NX * NZ);
  const mark = (x, z, r) => { for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) { const k = at(x + dx * C, z + dz * C); if (k >= 0) busy[k] = 1; } };
  const line = (pts, r, closed) => { for (let i = closed ? 0 : 1; i < pts.length; i++) { const a = pts[(i || pts.length) - 1], b = pts[i], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / C) || 1; for (let k = 0; k <= n; k++) mark(a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n, r); } };
  for (const l of [buildings, city.buildings]) for (const b of l) line(b.outer, 1, true);
  for (const l of city.lanes) line(l.pts, 1);
  for (const l of city.rails || []) line(l, 1);
  for (const l of city.ped_paths || []) line(l, 0);
  for (const w of city.water || []) for (let i = 0; i < w.v.length; i += 2) mark(w.v[i], w.v[i + 1], 1);
  for (const p of [...(city.parked || []), ...(city.fences || [])]) mark(p[0], p[1], 0);
  for (const h of osm?.houses || []) mark(h[0], h[1], 1);
  for (const b of osm?.big || []) for (let i = 0; i < b[1].length; i += 2) mark(b[1][i], b[1][i + 1], 1);
  for (const w of osm?.roads || []) line(pairs(w[3]), 1);
  // mapped groves and parks stay as they are
  const grove = new Uint8Array(NX * NZ); for (const t of city.trees || []) { const k = at(t[0], t[1]); if (k >= 0 && ++grove[k] === 3) busy[k] = 1; }
  return busy;
}

// small bare patches between the houses get the usual trees of the game (call before they are built); big ones are left to buildOutskirts
export function plantGaps({ buildings, city, rect }) {
  if (!ON) return;
  const busy = mapped(buildings, city), seen = new Uint8Array(NX * NZ), rnd = makeRng(77), R = () => rnd.next();
  const inside = (k) => { const x = X0 + ((k % NX) + 0.5) * C, z = Z0 + (Math.floor(k / NX) + 0.5) * C; return x > rect[0] + 20 && x < rect[2] - 20 && z > rect[1] + 60 && z < rect[3] - 20; };
  for (let k0 = 0; k0 < busy.length; k0++) {
    if (busy[k0] || seen[k0] || !inside(k0)) continue;
    const cells = [k0]; seen[k0] = 1;
    for (let q = 0; q < cells.length; q++) for (const n of [cells[q] - 1, cells[q] + 1, cells[q] - NX, cells[q] + NX]) if (n >= 0 && n < busy.length && !busy[n] && !seen[n] && inside(n)) { seen[n] = 1; cells.push(n); }
    if (cells.length > 40) continue;
    for (const k of cells) for (let n = 3 + Math.floor(2.5 * R()); n > 0; n--) { const p = R() < 0.25 ? 1 + Math.floor(2 * R()) : 0; city.trees.push([X0 + ((k % NX) + R()) * C, Z0 + (Math.floor(k / NX) + R()) * C, (p ? 10 : 6) + 7 * R(), p]); }
  }
}

export function buildOutskirts({ root, shared, physics, buildings, city, rect, osm, streetPts }) {
  if (!ON) return null;
  const busy = mapped(buildings, city, osm);
  const boxes = [rect, ...CITY], away = (x, z) => Math.min(...boxes.map(([a, b, c, d]) => Math.hypot(Math.max(a - x, 0, x - c), Math.max(b - z, 0, z - d))));   // metres outside the mapped city
  const deep = (x, z) => (x > CITY[0][0] && x < CITY[0][2] && z > CITY[0][1] && z < CITY[0][3]);
  const free = (x, z) => { const k = at(x, z); return k >= 0 && !busy[k] && !deep(x, z) && !inGorge(x, z, -150) && !(z > 7200 && Math.abs(x - roadX(z)) < 70); };
  const base = (x, z) => (x > rect[0] && x < rect[2] && z > rect[1] + 38 && z < rect[3] ? SIDEWALK_Y : Y);   // the mapped ground lies higher than the plain
  const H = new Map(), T = new Map(), S = [], put = (M, x, z, v) => { const k = `${Math.floor(x / TILE)},${Math.floor(z / TILE)}`; (M.get(k) ?? M.set(k, []).get(k)).push(v); };
  const tree = (x, z, h, w) => { if (free(x, z)) put(T, x, z, [x, z, h, w]); };
  const strip = (x, z, along, len, wid, col) => S.push([x, z, along, len, wid, col]);
  const CW = 480, CH = 400;
  for (let cz = Z0; cz < Z1; cz += CH) for (let cx = X0; cx < X1; cx += CW) {
    const mx = cx + CW / 2, mz = cz + CH / 2, d = away(mx, mz), s = Math.round(cx * 3 + cz * 7) >>> 0, rnd = makeRng(s + 11), R = () => rnd.next(); if (d > 2600 || deep(mx, mz)) continue;
    const near = 1 - THREE.MathUtils.smoothstep(d, 500, 1500), village = hash2(cx / CW, cz / CH) < (osm ? 0 : 0.18 + 0.72 * near), turn = hash2(cz / CH, cx / CW + 5) < 0.5;
    const L = turn ? CH : CW, D = turn ? CW : CH, W = (u, v) => (turn ? [mx + v, mz + u] : [mx + u, mz + v]);
    if (village) for (let v = -D / 2 + 33; v < D / 2 - 20; v += 66) {
      // a lane with a row of lots on both sides, in pieces of 80 m: only where nothing mapped stands
      for (let u = -L / 2 + 40; u < L / 2; u += 80) { const [x, z] = W(u, v); if (!free(x, z)) continue; strip(x, z, turn, 80.5, 62, GARDEN[Math.floor(R() * 3)]); strip(x, z, turn, 80.5, 6, LANE); }
      for (let u = -L / 2 + 10; u < L / 2; u += 19 + 3 * R()) for (const k of [-1, 1]) {
        const back = 9 + 5 * R(), [x, z] = W(u, v + k * back);
        if (R() < 0.84 && free(x, z)) put(H, x, z, [x, z, 8 + 5 * R(), 6.5 + 3 * R(), R() < 0.14 ? 5.6 : 2.7 + 0.7 * R(), (turn ? Math.PI / 2 : 0) + (R() < 0.3 ? Math.PI / 2 : 0), Math.floor(R() * WALL.length)]);
        for (let n = R() < 0.6 ? 2 : 1; n > 0; n--) { const h = 4 + 4.5 * R(); tree(...W(u + 9 * (R() - 0.5), v + k * (17 + 13 * R())), h, h * (0.75 + 0.3 * R())); }
      }
    } else {
      // fields with belts of poplars
      const n = 2 + Math.floor(R() * 2);
      for (let i = 0; i < n; i++) { const v = -D / 2 + ((i + 0.5) * D) / n, col = FIELD[Math.floor(R() * FIELD.length)]; for (let u = -L / 2 + 40; u < L / 2; u += 80) { const [x, z] = W(u, v); if (free(x, z)) strip(x, z, turn, 80.5, D / n - 3, col); } }
      if (R() < 0.45) { const v0 = -D / 2 + D / n / 2, half = D / n / 2 - 12; for (let u = -L / 2 + 12; u < L / 2 - 8; u += LITE ? 20 : 13) for (let q = -half; q < half; q += LITE ? 20 : 13) if (R() < 0.9) { const h = 4.5 + 1.5 * R(); tree(...W(u, v0 + q), h, h * 0.95); } }   // an orchard
      for (const e of [-1, 1, ...(n > 2 ? [1 / 3, -1 / 3] : [0])]) if (R() < (LITE ? 0.6 : 0.9)) for (let u = -L / 2; u < L / 2; u += 6.5 + 2 * R()) { const h = 11 + 7 * R(); if (R() < 0.93) tree(...W(u, e * (D / 2 - 3) + 1.5 * R()), h, h * 0.24); }
    }
  }
  // --- the real suburbs ---
  const F = 4, FX = (X1 - X0) / F, FZ = (Z1 - Z0) / F, fine = new Uint8Array(FX * FZ), fat = (x, z) => { const i = Math.floor((x - X0) / F), j = Math.floor((z - Z0) / F); return i < 0 || j < 0 || i >= FX || j >= FZ ? -1 : j * FX + i; };
  const out = (x, z) => inGorge(x, z, -150) || (z > 7330 && Math.abs(x - roadX(z)) < 24), rr = makeRng(4242), Q1 = () => rr.next(), roads = new Map(), blocks = new Map(), fences = new Map(), addF = (x, z, v) => { const k = `${Math.floor(x / TILE)},${Math.floor(z / TILE)}`; (fences.get(k) ?? fences.set(k, []).get(k)).push(v); };
  const treeAt = (x, z, h, w) => { const k = fat(x, z); if (k >= 0 && !fine[k] && !out(x, z)) put(T, x, z, [x, z, h, w]); };
  if (osm) {
    const ways = osm.roads.map(([w, paved, name, f]) => ({ w, paved, name, pts: pairs(f) })).sort((a, b) => a.paved - b.paved || a.w - b.w);
    for (const o of ways) {   // pieces of at most 40 m, so the ribbon follows the relief
      const p = [];
      o.pts.forEach((b, i) => { if (!i) return void p.push(b); const a = o.pts[i - 1], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 40) || 1; for (let k = 1; k <= n; k++) p.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]); });
      o.pts = p;
      for (let i = 1; i < p.length; i++) { const [a, b] = [p[i - 1], p[i]], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / L, nz = (b[0] - a[0]) / L; for (let s = 0; s <= L; s += 3) for (let d = -o.w / 2 - 1; d <= o.w / 2 + 1; d += 3) { const k = fat(a[0] + ((b[0] - a[0]) * s) / L + nx * d, a[1] + ((b[1] - a[1]) * s) / L + nz * d); if (k >= 0) fine[k] = 1; } }
      if (o.name && streetPts) for (let i = 0; i < p.length; i++) if (!out(...p[i])) streetPts.push([p[i][0], p[i][1], o.name]);
    }
    for (const [x, z, a, b, yaw, lv] of osm.houses) {
      if (out(x, z)) continue;
      const c = Math.cos(yaw), s = Math.sin(yaw), h = lv > 1 ? 5.4 + 0.6 * Q1() : 2.7 + 0.7 * Q1();
      for (let u = -a / 2; u <= a / 2 + 1; u += 3) for (let v = -b / 2; v <= b / 2 + 1; v += 3) { const k = fat(x + u * c - v * s, z + u * s + v * c); if (k >= 0 && !fine[k]) fine[k] = 2; }
      put(H, x, z, [x, z, a, b, h, -yaw, Math.floor(Q1() * WALL.length)]);
    }
    for (const [lv, f] of osm.big) {
      const ring = pairs(f), o = footprintObb(ring); if (out(o.cx, o.cz) || ring.length < 3) continue;
      const h = lv ? Math.max(4.2, lv * 3.05 + 0.8) : 5.5 + 3 * Q1(), k = `${Math.floor(o.cx / TILE)},${Math.floor(o.cz / TILE)}`; (blocks.get(k) ?? blocks.set(k, []).get(k)).push([ring, h, Math.floor(Q1() * BLOCK.length), lv ? 0 : 2]);
      for (let u = -o.L / 2; u <= o.L / 2; u += 3) for (let v = -o.D / 2; v <= o.D / 2; v += 3) { const q = fat(o.cx + u * Math.cos(o.ang) - v * Math.sin(o.ang), o.cz + u * Math.sin(o.ang) + v * Math.cos(o.ang)); if (q >= 0) fine[q] = 2; }
      if (physics) { if (physics.addBuildingPoly) physics.addBuildingPoly(ring, -1, h); else physics.addBox(o.cx, o.cz, o.L, o.D, -o.ang, h); }
    }
    for (const o of ways) {
      const pos = [], att = [], p = o.pts;
      for (let i = 0; i < p.length; i++) {
        const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (-(b[1] - a[1]) / L) * o.w * 0.5, nz = ((b[0] - a[0]) / L) * o.w * 0.5;
        pos.push([p[i][0] - nx, p[i][1] - nz, p[i][0] + nx, p[i][1] + nz]); att.push(i ? att[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]) : 0);
      }
      for (let i = 1; i < p.length; i++) {
        const [x, z] = p[i]; if (out(x, z) || out(...p[i - 1])) continue;
        const k = `${Math.floor(x / TILE)},${Math.floor(z / TILE)}`; (roads.get(k) ?? roads.set(k, []).get(k)).push([pos[i - 1], pos[i], att[i - 1], att[i], o.w, o.paved]);
        // fences before the yards, poplars along the wider streets
        const a = p[i - 1], L = Math.hypot(x - a[0], z - a[1]), ux = (x - a[0]) / (L || 1), uz = (z - a[1]) / (L || 1);
        if (L < 3) continue;
        for (const e of [-1, 1]) {
          const n = Math.max(1, Math.round(L / 13)), d = e * (o.w / 2 + 3.2), P2 = (t, q) => [a[0] + ux * t - uz * q, a[1] + uz * t + ux * q];
          if (o.w < 8) for (let m = 0; m < n; m++) {
            const t = ((m + 0.5) * L) / n, [fx, fz] = P2(t, d); let yard = false;
            for (const q of [5, 9, 13, 18, 24, 30]) for (const g of [-7, 0, 7]) { const c = fat(...P2(t + g, d + e * q)); if (c >= 0 && fine[c] === 2) yard = true; }
            if (yard && ![-L / n / 2, 0, L / n / 2].some((g) => { const c = fat(...P2(t + g, d)); return c < 0 || fine[c]; })) addF(fx, fz, [fx, fz, L / n, -Math.atan2(uz, ux), Math.floor(Q1() * FENCE.length), 1.6 + 0.6 * Q1()]);
          } else for (let t = 4; t < L; t += 9) if (Q1() < (LITE ? 0.3 : 0.66)) { const h = 9 + 7 * Q1(); treeAt(...P2(t, d), h, h * (Q1() < 0.6 ? 0.28 : 0.7)); }
        }
      }
    }
    for (const [x, z, a, b, yaw] of osm.houses) for (let n = LITE ? (Q1() < 0.6 ? 1 : 0) : 1 + Math.floor(2.6 * Q1()); n > 0; n--) { const t = 6.283 * Q1(), q = Math.max(a, b) / 2 + 2 + 8 * Q1(), h = 4.5 + 5 * Q1(); treeAt(x + q * Math.cos(t), z + q * Math.sin(t), h, h * (0.75 + 0.3 * Q1())); }
    for (const [kind, f] of osm.green) {   // parks, orchards, graveyards: trees by their kind; meadows stay open
      if (kind > 3) continue;
      const ring = pairs(f), xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]), st = kind === 1 ? 11 : kind === 2 ? 9 : 22;
      for (let z = Math.min(...zs); z < Math.max(...zs); z += st) for (let x = Math.min(...xs); x < Math.max(...xs); x += st) {
        const px = x + (kind === 2 ? 0 : st * 0.8 * Q1()), pz = z + (kind === 2 ? 0 : st * 0.8 * Q1()); let odd = false;
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) if (ring[i][1] > pz !== ring[j][1] > pz && px < ((ring[j][0] - ring[i][0]) * (pz - ring[i][1])) / (ring[j][1] - ring[i][1]) + ring[i][0]) odd = !odd;
        if (odd && Q1() < (LITE ? 0.4 : 0.8) && !(px > rect[0] && px < rect[2] && pz > rect[1] && pz < rect[3])) { const h = kind === 2 ? 4 + Q1() : 8 + 8 * Q1(); treeAt(px, pz, h, h * (kind === 2 ? 0.95 : 0.55)); }
      }
    }
  }
  const group = new THREE.Group(); group.name = 'Outskirts'; root.add(group);
  const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), K = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
  const mesh = (geo, mat, n, name) => { const m = new THREE.InstancedMesh(geo, mat, n); m.name = name; m.matrixAutoUpdate = false; group.add(m); return m; };
  const done = (m) => { m.computeBoundingSphere(); m.boundingSphere.radius += 260; m.instanceMatrix.needsUpdate = true; };   // the relief lifts a tile against the camera
  const hg = houseGeo(), tg = treeGeo();
  const hm = material(shared, 'house', 'vP = aP;', `
if (vP.x == 1.0) {
  diffuseColor.rgb = vId < 0.42 ? vec3(0.27, 0.27, 0.26) : vId < 0.68 ? vec3(0.25, 0.085, 0.060) : vId < 0.84 ? vec3(0.075, 0.150, 0.110) : vec3(0.10, 0.16, 0.26);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.82, 0.88), smoothstep(0.2, 0.7, uSnow));
} else if (vP.x == 0.0) {
  vec2 g = vec2(fract(vP.y * 3.0), vP.z), px = fwidth(vec2(vP.y * 3.0, vP.z));
  float w = smoothstep(0.30 - px.x, 0.30 + px.x, g.x) * smoothstep(0.70 + px.x, 0.70 - px.x, g.x) * smoothstep(0.45 - px.y, 0.45 + px.y, g.y) * smoothstep(0.80 + px.y, 0.80 - px.y, g.y);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.045, 0.055, 0.070), w * 0.85);
  oEmit = vec3(1.0, 0.68, 0.36) * w * uNight * step(0.55, fract(vId * 91.7 + floor(vP.y * 3.0) * 0.37)) * 0.9;
}`), tm = material(shared, 'tree', `vP = position; if (distance(instanceMatrix[3].xz, cameraPosition.xz) < ${NEAR_TREES.toFixed(1)}) transformed = vec3(0.0);`, `
diffuseColor.rgb = mix(vec3(0.060, 0.092, 0.026), vec3(0.120, 0.140, 0.042), vId) * (0.62 + 0.55 * vP.y);
diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.36, 0.25, 0.05), vec3(0.30, 0.13, 0.04), step(0.7, vId)) * (0.6 + 0.5 * vP.y), clamp(uAutumn * 1.3 - 0.3 * vId, 0.0, 1.0));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.29, 0.29), smoothstep(0.2, 0.7, uSnow) * 0.85);`), sm = material(shared, 'strip', 'vP = position;', `
diffuseColor.rgb *= 0.90 + 0.2 * vId;
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.70, 0.74, 0.80), smoothstep(0.2, 0.7, uSnow) * 0.92);`, { depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 });
  let houses = 0, trees = 0;
  for (const l of H.values()) {
    const m = mesh(hg, hm, l.length, 'OutHouses'); houses += l.length;
    l.forEach(([x, z, w, dd, h, a, c], i) => { m.setMatrixAt(i, M4.compose(P.set(x, base(x, z), z), Q.setFromAxisAngle(UP, a), K.set(w, h, dd))); m.setColorAt(i, WALL[c]); physics?.addBox(x, z, w, dd, a, h); }); done(m);
  }
  for (const l of T.values()) for (const [x, z, h, w] of l) city.trees.push([x, z, w < h * 0.35 ? h / 1.2 : h, w < h * 0.35 ? 1 : 0]);
  for (const l of T.values()) { const m = mesh(tg, tm, l.length, 'OutTrees'); trees += l.length; l.forEach(([x, z, h, w], i) => m.setMatrixAt(i, M4.compose(P.set(x, base(x, z), z), Q.setFromAxisAngle(UP, (x * 7) % 6), K.set(w, h, w)))); done(m); }
  // --- meshes of the real streets, fences and big buildings ---
  const geo = (pos, aP, col) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aP', new THREE.Float32BufferAttribute(aP, 3)); if (col) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return g; };
  const solid = (g, mat, name) => { const m = new THREE.Mesh(g, mat); m.name = name; m.matrixAutoUpdate = false; g.computeBoundingSphere(); g.boundingSphere.radius += 260; group.add(m); return m; };
  const rm = material(shared, 'road', 'vP = aP;', `
float hw = abs(vP.z), px = fwidth(vP.x) + 1e-4, wear = 0.965 + 0.07 * fract(sin(floor(vP.y * 0.11) * 12.9 + floor(vP.x * 0.9) * 4.1) * 437.5);
vec3 tar = vec3(0.105, 0.105, 0.108) * wear, dirt = vec3(0.330, 0.285, 0.225) * wear;
float mid = step(4.4, hw) * (1.0 - smoothstep(0.08, 0.08 + px, abs(vP.x))) * (hw > 5.4 ? 1.0 : step(0.5, fract(vP.y / 9.0)));
diffuseColor.rgb = vP.z > 0.0 ? mix(tar, vec3(0.72), mid * 0.8 * (1.0 - smoothstep(0.1, 0.6, px))) : dirt;
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.50, 0.50, 0.51), smoothstep(0.2, 0.7, uSnow) * (vP.z > 0.0 ? 0.55 : 0.85));`, { depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -10 });
  let km = 0;
  for (const l of roads.values()) {
    const pos = [], aP = [], nor = [];
    for (const [a, b, s, e, w, paved] of l) {
      const y = Y + 0.12, k = (paved ? 1 : -1) * w / 2, v = [[a[0], a[1], -1, s], [a[2], a[3], 1, s], [b[2], b[3], 1, e], [b[0], b[1], -1, e]];
      for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(v[i][0], y, v[i][1]); aP.push((v[i][2] * w) / 2, v[i][3], k); nor.push(0, 1, 0); }
      km += (e - s) / 1000;
    }
    const g = geo(pos, aP); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); solid(g, rm, 'OutRoads').renderOrder = 4.6;
  }
  const bm = material(shared, 'block', 'vP = aP;', `
if (vP.x == 1.0) diffuseColor.rgb = mix(vec3(0.20, 0.20, 0.205), vec3(0.78, 0.82, 0.88), smoothstep(0.2, 0.7, uSnow));
else if (vP.x == 2.0) {   // sheds and halls: sheet metal, gates
  float pw = fwidth(vP.y);
  diffuseColor.rgb *= 0.90 + 0.14 * step(0.5, fract(vP.y * 1.6)) * (1.0 - smoothstep(0.15, 0.5, pw));
  vec2 g = vec2(mod(vP.y, 24.0) - 12.0, vP.z);
  if (abs(g.x) < 2.0 && g.y < 3.9) diffuseColor.rgb = vec3(0.10, 0.12, 0.14) * (0.85 + 0.3 * step(0.5, fract(vP.z * 2.5)));
} else {
  vec2 q = vec2(vP.y / 3.1, vP.z / 3.05), g = fract(q), px = fwidth(q);
  float w = smoothstep(0.26 - px.x, 0.26 + px.x, g.x) * smoothstep(0.74 + px.x, 0.74 - px.x, g.x) * smoothstep(0.32 - px.y, 0.32 + px.y, g.y) * smoothstep(0.80 + px.y, 0.80 - px.y, g.y);
  vec2 e = abs(g - vec2(0.50, 0.56)) - vec2(0.24, 0.24); float fr = max(e.x * 3.1, e.y * 3.05), thin = 1.0 - smoothstep(0.2, 0.5, max(px.x, px.y));
  diffuseColor.rgb *= 1.0 - thin * (0.22 * (1.0 - smoothstep(0.02, 0.05, g.y)) + 0.35 * step(vP.z, 0.7));   // panel seams, plinth
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62), thin * step(0.0, fr) * step(fr, 0.09));
  if (thin > 0.5 && abs(g.x - 0.5) < 0.012) w = 0.0;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.050, 0.062, 0.080), mix(w, 0.24, smoothstep(0.25, 0.8, max(px.x, px.y))) * 0.88);
  oEmit = vec3(1.0, 0.70, 0.38) * w * uNight * step(0.62, fract(sin(dot(floor(q), vec2(12.9, 78.2))) * 4375.5)) * 0.9;
}`, { vertexColors: true, side: THREE.DoubleSide });
  let big = 0;
  for (const l of blocks.values()) {
    const pos = [], aP = [], c3 = [], put3 = (x, y, z, a, b, c, c0) => { pos.push(x, y, z); aP.push(a, b, c); c3.push(c0.r, c0.g, c0.b); };
    for (const [ring, h, c, kind] of l) {
      const c0 = BLOCK[c], area = THREE.ShapeUtils.area(ring.map((p) => ({ x: p[0], y: p[1] }))), R0 = area > 0 ? ring : [...ring].reverse(); let u = 0; big++;
      for (let i = 0; i < R0.length; i++) {
        const a = R0[i], b = R0[(i + 1) % R0.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), v = [[a, Y - 0.6, u, -0.6], [a, h, u, h], [b, h, u + L, h], [b, Y - 0.6, u + L, -0.6]];
        for (const k of [0, 1, 2, 0, 2, 3]) put3(v[k][0][0], v[k][1], v[k][0][1], kind, v[k][2], v[k][3], c0); u += L;
      }
      const V = R0.map((p) => new THREE.Vector2(p[0], p[1])); for (const t of THREE.ShapeUtils.triangulateShape(V, [])) for (const k of [t[0], t[2], t[1]]) put3(R0[k][0], h, R0[k][1], 1, 0, 0, c0);
    }
    const g = geo(pos, aP, c3); g.computeVertexNormals(); solid(g, bm, 'OutBlocks');
  }
  const fg = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), fm = material(shared, 'fence', 'vP = position;', `
diffuseColor.rgb *= (0.86 + 0.2 * step(0.5, fract(vP.x * 34.0)) * (1.0 - smoothstep(0.2, 0.7, fwidth(vP.x * 34.0)))) * (0.82 + 0.2 * vP.y);
if (vId > 0.72 && abs(vP.x - 0.12) < 0.15) diffuseColor.rgb = vec3(0.055, 0.075, 0.095) * (1.0 + step(abs(vP.x - 0.12), 0.004));   // gate`, { side: THREE.DoubleSide });
  let nf = 0;
  for (const l of fences.values()) {
    const m = mesh(fg, fm, l.length, 'OutFences'); nf += l.length;
    l.forEach(([x, z, L, a, c, h], i) => { m.setMatrixAt(i, M4.compose(P.set(x, Y, z), Q.setFromAxisAngle(UP, a), K.set(L, h, 1))); m.setColorAt(i, FENCE[c]); physics?.addBox(x, z, L, 0.25, a, h); }); done(m);
  }
  // from the street the far tiles are behind the houses or smaller than a pixel
  const FAR = { OutFences: [500, 1700], OutRoads: [1000, 5000], OutTrees: [1500, 6500], OutHouses: [1600, 7500], OutBlocks: [2200, 9000] };
  const update = (x, z, low) => { for (const m of group.children) { const far = FAR[m.name], c = m.isInstancedMesh ? m.boundingSphere?.center : m.geometry.boundingSphere?.center; if (far && c) m.visible = Math.hypot(c.x - x, c.z - z) < far[low ? 0 : 1] + 780; } };
  const plane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), order = [...S].sort((a, b) => (a[5] === LANE) - (b[5] === LANE)), m = mesh(plane, sm, S.length, 'OutFields');
  m.renderOrder = 4.5; order.forEach(([x, z, along, len, wid, c], i) => { m.setMatrixAt(i, M4.compose(P.set(x, base(x, z) + (c === LANE ? 0.08 : 0.04), z), Q.setFromAxisAngle(UP, along ? Math.PI / 2 : 0), K.set(len, 1, wid))); m.setColorAt(i, col.copy(c)); }); done(m);
  return { houses, trees, big, fences: nf, km: Math.round(km), strips: S.length, meshes: group.children.length, update };
}
