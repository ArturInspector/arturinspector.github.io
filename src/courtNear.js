import * as THREE from 'three';
import { paint, box, rod, rnd } from './dressing.js';
import { cyl, ball, join, pick } from './busy.js';

// What stands in the yards of the microdistricts, as seen from a few steps: the simple shapes of yards.js serve from afar.
const PI = Math.PI, lin = (hex) => new THREE.Color(hex), O = new THREE.Color();
const RED = 0xb8301f, BLUE = 0x275c9e, YEL = 0xdba520, GRN = 0x2f7a3e, STEEL = 0x8e9396, WOOD = 0x8a5c30, DARK = 0x2c2e31, WHITE = 0xe2e0d8;
const rot = (x = 0, y = 0, z = 0) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(x, y, z));
const swing = (g, k = 2) => { const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setX(i, u.getX(i) + k); return g; };
// a flat field of cells, each of its own colour (null: no cell)
function cells(w, d, nx, nz, y, f, rough = 0.95) {
  const pos = [], nor = [], col = [], idx = [];
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const x0 = -w / 2 + i * w / nx, z0 = -d / 2 + j * d / nz, c = f(x0 + w / nx / 2, z0 + d / nz / 2, i, j); if (c === null) continue;
    const o = pos.length / 3; for (const [a, b] of [[0, 0], [0, 1], [1, 1], [1, 0]]) { pos.push(x0 + a * w / nx, y, z0 + b * d / nz); nor.push(0, 1, 0); col.push(c.r, c.g, c.b); } idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
  paint(g, 0xffffff, rough); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return g;
}
// a sheet hanging from y = top: nx by ny cells, cut by `keep(u, v)`, coloured by `f(u, v)`, u and v from 0 to 1 (v down)
function sheet(w, h, nx, ny, x, top, z, f, keep = null, wind = true, fold = 0.05) {
  const pos = [], nor = [], col = [], idx = [], P = (u, v) => [x + (u - 0.5) * w, top - v * h, z + fold * (0.25 + v) * Math.sin(u * 9 + x * 3) + fold * 0.5 * v * Math.sin(u * 21 + x)];
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const u = (i + 0.5) / nx, v = (j + 0.5) / ny; if (keep && !keep(u, v)) continue; const c = f(u, v, i, j), o = pos.length / 3, q = [[0, 0], [0, 1], [1, 1], [1, 0]].map(([a, b]) => P((i + a) / nx, (j + b) / ny));
    const s = fold * (0.25 + v) * 9 * Math.cos(u * 9 + x * 3) / w, l = Math.hypot(s, 1); for (const p of q) { pos.push(...p); nor.push(-s / l, 0.12, 1 / l); col.push(c.r, c.g, c.b); } idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
  paint(g, 0xffffff, wind ? 4.95 : 0.95); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return g;
}

// the felt rug of the country: a border of triangles, rams' horns in the middle
const horn = (x, y) => { const a = Math.abs(x), r1 = Math.hypot(a - 0.17, y + 0.10), r2 = Math.hypot(a - 0.17, y - 0.12); return (Math.abs(r1 - 0.105) < 0.035 && !(a < 0.17 && y > -0.10)) || (Math.abs(r2 - 0.09) < 0.03 && !(a < 0.17 && y < 0.12)) || (a < 0.035 && Math.abs(y) < 0.27) || (Math.abs(a + Math.abs(y) - 0.08) < 0.04); };
export function shyrdak(u, v, A, B, C) {
  const w = 1.5, x = u * w, e = Math.min(x, w - x, v, 1 - v); if (e < 0.03) return C;
  if (e < 0.13) { const t = (Math.min(v, 1 - v) < Math.min(x, w - x) ? x : v) * 10, k = Math.abs((t - Math.floor(t)) - 0.5) * 2; return (e - 0.03) / 0.10 < k ? A : B; }
  if (e < 0.16) return C;
  const px = (x - 0.16) / (w - 0.32) * 2, i = Math.floor(px), X = (px - i - 0.5) * 0.9, Y = (v - 0.5) * 0.95; return horn(X, Y) ? (i % 2 ? A : B) : i % 2 ? B : A;
}

export function courtNear() {
  const out = [], X = 11, Z = 6, L = [lin(0x3d6a30), lin(0x44743a), lin(0x6e6040)];
  const line = (x, z) => Math.abs(Math.abs(x) - X + 0.3) < 0.09 || Math.abs(x) < 0.09 || Math.abs(Math.abs(z) - Z + 0.3) < 0.09 || Math.abs(Math.hypot(x, z) - 1.8) < 0.1 || (Math.abs(x) > X - 3.2 && Math.abs(Math.hypot(Math.abs(x) - X + 0.3, z) - 2.6) < 0.09);
  out.push(cells(X * 2, Z * 2, 176, 96, 0.03, (x, z, i, j) => { const worn = Math.max(1 - Math.hypot((Math.abs(x) - X + 1.2) / 2.6, z / 2.1), 0.8 - Math.hypot(x / 2.2, z / 1.6)) + 0.35 * (rnd(i >> 2, j >> 2) - 0.5), n = 0.84 + 0.24 * rnd(i, j); return line(x, z) && worn < 0.62 ? lin(0xd8d8ce).multiplyScalar(n) : O.clone().copy(L[Math.floor((x + X) / 1.375) % 2]).lerp(L[2], Math.min(0.85, Math.max(0, worn - 0.15) * 1.5)).multiplyScalar(n); }));
  const post = (x, z) => out.push(rod([x, 0, z], [x, 3, z], 0.04, BLUE, 0.5, 0.35, 8), ball(0.05, x, 3, z, BLUE, 0.5)), board = (x, z, w, turned) => { const q = [box(w, 0.95, 0.03, 0, 0.52, 0, BLUE, 0.5, 0.35), box(w, 0.06, 0.075, 0, 1.0, 0, 0x1f4a80, 0.5, 0.35), box(w, 0.06, 0.06, 0, 0.08, 0, 0x1f4a80, 0.5, 0.35), box(0.05, 0.92, 0.06, 0, 0.52, 0, 0x1f4a80, 0.5, 0.35)]; const g = join(q); if (turned) g.rotateY(PI / 2); out.push(g.translate(x, 0, z)); };
  for (let k = 0; k <= 8; k++) for (const s of [-1, 1]) { const x = -X + k * 2.75; post(x, s * Z); if (k < 8 && !(s > 0 && x > -1 && x < 2)) board(x + 1.375, s * Z, 2.68, false); }
  for (const s of [-1, 1]) for (let k = 0; k < 4; k++) { post(s * X, -Z + k * 3); board(s * X, -Z + k * 3 + 1.5, 2.92, true); }
  for (let y = 1.35; y <= 3.01; y += 0.33) for (const s of [-1, 1]) out.push(rod([-X, y, s * Z], [X, y, s * Z], y > 2.9 ? 0.022 : 0.006, STEEL, 0.4, 0.7, 4), rod([s * X, y, -Z], [s * X, y, Z], y > 2.9 ? 0.022 : 0.006, STEEL, 0.4, 0.7, 4));
  for (const s of [-1, 1]) { const x = s * (X - 0.5), b = s * (X - 0.12);
    for (const z of [-1.5, 1.5]) out.push(rod([x, 0, z], [x, 2, z], 0.05, WHITE, 0.5, 0.2, 9), rod([b, 0, z], [b, 1.5, z], 0.02, STEEL, 0.4, 0.7), rod([x, 2, z], [b, 1.5, z], 0.02, STEEL, 0.4, 0.7)); out.push(rod([x, 2, -1.5], [x, 2, 1.5], 0.05, WHITE, 0.5, 0.2, 9));
    for (let k = 1; k < 16; k++) out.push(rod([b, 0, -1.5 + k * 0.1875], [b, 1.5, -1.5 + k * 0.1875], 0.004, WHITE, 0.9, 0, 3), rod([b, 1.5, -1.5 + k * 0.1875], [x, 2, -1.5 + k * 0.1875], 0.004, WHITE, 0.9, 0, 3)); for (let k = 0; k < 8; k++) out.push(rod([b, 0.05 + k * 0.19, -1.5], [b, 0.05 + k * 0.19, 1.5], 0.004, WHITE, 0.9, 0, 3));
    out.push(rod([b, 0, 0], [b, 3.6, 0], 0.055, STEEL, 0.45, 0.6, 9), rod([b, 3.2, 0], [s * (X - 0.55), 3.3, 0], 0.03, STEEL, 0.45, 0.6), box(0.04, 0.95, 1.5, s * (X - 0.58), 3.3, 0, WHITE, 0.4)); for (const [w, h, y] of [[0.62, 0.05, 3.02], [0.62, 0.05, 3.45]]) out.push(box(0.012, h, w, s * (X - 0.605), y, 0, RED, 0.5)); for (const z of [-0.29, 0.29]) out.push(box(0.012, 0.45, 0.05, s * (X - 0.605), 3.235, z, RED, 0.5));
    out.push(paint(new THREE.TorusGeometry(0.23, 0.014, 6, 18).rotateX(PI / 2).translate(s * (X - 0.86), 3.0, 0), RED, 0.4, 0.4)); for (let k = 0; k < 10; k++) { const a = k * PI / 5, e = a + PI / 5; out.push(rod([s * (X - 0.86) + Math.sin(a) * 0.23, 3.0, Math.cos(a) * 0.23], [s * (X - 0.86) + Math.sin(e) * 0.13, 2.6, Math.cos(e) * 0.13], 0.004, WHITE, 0.9, 0, 3), rod([s * (X - 0.86) + Math.sin(e) * 0.23, 3.0, Math.cos(e) * 0.23], [s * (X - 0.86) + Math.sin(a) * 0.13, 2.6, Math.cos(a) * 0.13], 0.004, WHITE, 0.9, 0, 3)); } }
  return join(out);
}
