import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lighter } from './lod.js';
import { SIDEWALK_Y } from './config.js';
import { benchPosts } from './peds.js';
import { paint, box, rod, wheel, rnd, board, posters, vertexMat } from './dressing.js';
import { onSquare, ROWS } from './parade.js';

// The second layer of a living street, over dressing.js: street traders with their goods and buyers, concrete bowls and beds of
// flowers, water machines, advertising columns, bicycle racks, cabinets, flags on the lamp posts of the avenues. Everything is
// drawn here out of simple shapes; every kind is one mesh round the camera. Whoever trades, queues or sits is a `post` of the crowd.
const PI = Math.PI, TAU = PI * 2;
const at = (g, x = 0, y = 0, z = 0, ry = 0) => { if (ry) g.rotateY(ry); return g.translate(x, y, z); };
export const cyl = (r0, r1, h, x, y, z, hex, rough = 0.7, metal = 0, n = 14) => paint(new THREE.CylinderGeometry(r0, r1, h, n).translate(x, y, z), hex, rough, metal);
export const ball = (r, x, y, z, hex, rough = 0.6, sy = 1, n = 8) => paint(new THREE.SphereGeometry(r, n, Math.max(4, n - 2)).scale(1, sy, 1).translate(x, y, z), hex, rough);
export const join = (list) => mergeGeometries(list.flat(9).map((g) => { for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color', 'uv'].includes(k)) g.deleteAttribute(k); return g.index ? g.toNonIndexed() : g; }));
export const pick = (a, k) => a[Math.floor(rnd(k, a.length * 3.1) * a.length) % a.length];

// ---- plants: a flower is a flat star on a stalk, the green under it is crossed blades
const PETAL = [[0xd8203a, 0xf2f0ea], [0xe8a21c, 0xd8481c], [0xc23a8e, 0xf0d2e6], [0xf0d030, 0xf6f2dc], [0x7a3ab0, 0xf0f0f4]];
function flowers(n, spot, hues, h = 0.2, size = 0.05, seed = 1) {
  const pos = [], nor = [], col = [], c = new THREE.Color();
  const tri = (a, b, d, hex, up = 0.8, k = 1) => { c.set(hex); for (const v of [a, b, d]) { pos.push(...v); nor.push(0, up, 0.35); col.push(c.r * k, c.g * k, c.b * k); } };
  for (let i = 0; i < n; i++) {
    const [x, z, y0 = 0] = spot(i, rnd(i, seed), rnd(seed, i * 1.7)), H = h * (0.6 + 0.6 * rnd(i * 3, seed)), a = rnd(i, 9) * TAU, lean = 0.05 * (rnd(i, 4) - 0.5);
    for (let k = 0; k < 3; k++) { const b = a + k * 2.1, r = size * (1.1 + rnd(i, k)), s = Math.sin(b), q = Math.cos(b), g = [0x2f6a24, 0x3f7f2c, 0x568f38][(i + k) % 3]; tri([x - q * 0.018, y0, z + s * 0.018], [x + q * 0.018, y0, z - s * 0.018], [x + s * r * 1.5, y0 + H * (0.55 + 0.35 * rnd(k, i)), z + q * r * 1.5], g, 0.7, 0.55 + 0.45 * rnd(i, k + 7)); }
    if (rnd(i, 13) < 0.12) continue;
    const hex = hues[Math.floor(rnd(i, 21) * hues.length)], X = x + lean, Z = z + lean, R = size * (0.75 + 0.6 * rnd(i, 5)), Y = y0 + H;
    for (let k = 0; k < 5; k++) { const b = a + k * TAU / 5, e = b + TAU / 5 * 0.86; tri([X, Y - R * 0.25, Z], [X + Math.sin(b) * R, Y + R * 0.15, Z + Math.cos(b) * R], [X + Math.sin(e) * R, Y + R * 0.15, Z + Math.cos(e) * R], hex, 0.9, 0.8 + 0.2 * (k % 2)); }
    tri([X - R * 0.22, Y + 0.004, Z - R * 0.2], [X + R * 0.22, Y + 0.004, Z - R * 0.2], [X, Y + 0.004, Z + R * 0.26], 0xf0c030, 1);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const u = new Float32Array(pos.length / 3 * 2); for (let i = 0; i < u.length; i += 2) u[i] = 0.8; g.setAttribute('uv', new THREE.BufferAttribute(u, 2)); return g;
}
const inDisc = (R, y) => (i, a, b) => { const r = Math.sqrt(a) * R, t = b * TAU; return [Math.sin(t) * r, Math.cos(t) * r, y + 0.07 * (1 - (r / R) ** 2)]; };

function bowl(k) {
  const lathe = paint(new THREE.LatheGeometry([[0.26, 0], [0.30, 0.05], [0.24, 0.12], [0.34, 0.24], [0.56, 0.44], [0.62, 0.52], [0.61, 0.57], [0.54, 0.57], [0.50, 0.50]].map((p) => new THREE.Vector2(...p)), 20), 0x9b978c, 0.92);
  return [join([lathe, cyl(0.52, 0.5, 0.02, 0, 0.5, 0, 0x33261a, 1), flowers(150, inDisc(0.5, 0.5), PETAL[k], 0.22, 0.055, k + 2)]), join([lathe.clone(), flowers(34, inDisc(0.5, 0.5), PETAL[k], 0.2, 0.11, k + 2)])];
}
// a bed 3.6 x 1.3 m inside a whitewashed kerb, planted in stripes
function bed(k) {
  const L = 3.6, W = 1.3, kerb = [], m = (hex, i) => (i % 2 ? hex : 0xdedbd2);
  for (let i = 0; i < 6; i++) for (const s of [-1, 1]) kerb.push(box(L / 6 - 0.015, 0.16, 0.1, -L / 2 + L / 6 * (i + 0.5), 0.08, s * W / 2, m(0xcfccc2, i), 0.9));
  for (let i = 0; i < 2; i++) for (const s of [-1, 1]) kerb.push(box(0.1, 0.16, W / 2 - 0.015, s * L / 2, 0.08, (i - 0.5) * W / 2, m(0xcfccc2, i), 0.9));
  const soil = box(L - 0.08, 0.1, W - 0.08, 0, 0.05, 0, 0x3a2a1c, 1), H = PETAL[k], G = PETAL[(k + 2) % 5];
  const row = (hues, z0, w, n, h, s, sz) => flowers(n, (i, a, b) => [(a - 0.5) * (L - 0.3), z0 + (b - 0.5) * w, 0.09], hues, h, sz, s);
  return [join([kerb, soil, row(H, -0.36, 0.42, 130, 0.24, 3, 0.055), row(G, 0, 0.32, 110, 0.32, 5, 0.06), row(H, 0.36, 0.42, 130, 0.22, 7, 0.055)]), join([kerb.map((g) => g.clone()), soil.clone(), row(H, -0.36, 0.42, 26, 0.22, 3, 0.12), row(G, 0, 0.32, 22, 0.3, 5, 0.13), row(H, 0.36, 0.42, 26, 0.2, 7, 0.12)])];
}

// ---- traders. Front is +z, the seller stands or sits at -z
export function umbrella(x, z, hex, hex2, R = 1.15, H = 2.25) {
  const top = new THREE.ConeGeometry(R, 0.38, 8, 1, true).toNonIndexed(); paint(top, hex, 0.9); const c = top.attributes.color.array, q = new THREE.Color(hex2).toArray();
  for (let i = 0; i < c.length / 9; i++) if (i % 2) for (let v = 0; v < 3; v++) c.set(q, i * 9 + v * 3);
  const skirt = new THREE.CylinderGeometry(R, R * 0.985, 0.13, 8, 1, true).toNonIndexed(); paint(skirt, hex2, 0.9);
  return [top.translate(x, H, z), skirt.translate(x, H - 0.25, z), rod([x, 0, z], [x, H + 0.1, z], 0.02, 0xd0d0cc, 0.4, 0.6), cyl(0.2, 0.24, 0.08, x, 0.04, z, 0x55575a, 0.9)];
}
export const table = (w, d, h, cloth, x = 0, z = 0) => [box(w, 0.03, d, x, h, z, cloth, 0.9), box(w + 0.01, 0.34, 0.012, x, h - 0.17, z + d / 2, cloth, 0.95), box(0.012, 0.34, d, x - w / 2, h - 0.17, z, cloth, 0.95), box(0.012, 0.34, d, x + w / 2, h - 0.17, z, cloth, 0.95),
  ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => rod([x + a * (w / 2 - 0.05), 0, z + b * (d / 2 - 0.05)], [x + a * (w / 2 - 0.05), h, z + b * (d / 2 - 0.05)], 0.014, 0x8c9094, 0.5, 0.6))];
export const stool = (x, z, hex) => [box(0.32, 0.03, 0.32, x, 0.44, z, hex, 0.6), ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => box(0.03, 0.43, 0.03, x + a * 0.13, 0.215, z + b * 0.13, hex, 0.6))];

function seeds() {   // sacks of seeds, kurut, nuts and dried apricots, a glass on each
  const out = [table(1.5, 0.62, 0.7, 0x2b5f8a), umbrella(0.62, -0.35, 0xc8281c, 0xf4f1ea), stool(-0.1, -0.72, 0x9c3a2a)];
  [0x1c1a18, 0xefe8d8, 0xd88a2c, 0x8a5a30, 0xb8763a, 0x4a2a1c, 0xe6cf9a, 0x6a3a22].forEach((c, i) => {
    const x = -0.56 + (i % 4) * 0.37, z = (i > 3 ? -0.15 : 0.15);
    out.push(cyl(0.155, 0.125, 0.14, x, 0.785, z, 0xd9d2bf, 0.95, 0, 10), ball(0.145, x, 0.85, z, c, 0.8, 0.42, 9), cyl(0.03, 0.024, 0.07, x + 0.03, 0.93, z, 0xdfe9ea, 0.15, 0, 7));
    for (let k = 0; k < 9; k++) out.push(ball(0.017, x + (rnd(k, i) - 0.5) * 0.2, 0.895 + 0.01 * rnd(i, k), z + (rnd(i * 3, k) - 0.5) * 0.2, c, 0.8, 0.8, 4));
  });
  return join(out);
}
function melons() {
  const out = [box(2.1, 0.12, 1.5, 0, 0.06, 0.1, 0x9a7448, 0.9), box(2.14, 0.42, 0.04, 0, 0.30, 0.98, 0xa67f50, 0.9), box(0.04, 0.42, 1.76, -1.05, 0.30, 0.1, 0xa67f50, 0.9), box(0.04, 0.42, 1.76, 1.05, 0.30, 0.1, 0xa67f50, 0.9), umbrella(0, -0.55, 0x2a7a34, 0xf4f1ea, 1.5, 2.4)];
  const stripes = (g, x, y, z) => { const c = g.attributes.color.array, p = g.attributes.position.array; for (let i = 0; i < c.length; i += 3) { const a = Math.atan2(p[i] - x, p[i + 2] - z), k = Math.sin(a * 9 + 3 * (p[i + 1] - y)) > 0.1 ? 1 : 0.42; c[i] *= k; c[i + 1] *= k; c[i + 2] *= k; } return g; };
  let n = 0;
  for (let l = 0; l < 3; l++) for (let i = 0; i < 6 - l; i++) for (let j = 0; j < 4 - l; j++) {
    const r = 0.155 + 0.035 * rnd(n, 3), x = -0.82 + l * 0.17 + i * 0.33, z = -0.40 + l * 0.17 + j * 0.35, y = 0.26 + l * 0.24, yellow = i >= 4 - (l > 0 ? 1 : 0); n++;
    out.push(yellow ? ball(r * 0.94, x, y, z, rnd(n, 1) < 0.5 ? 0xd9a93a : 0xc9b45a, 0.6, 1, 11) : stripes(ball(r, x, y, z, 0x4f8a3a, 0.35, 0.93, 16), x, y, z));
  }
  out.push(paint(new THREE.SphereGeometry(0.17, 14, 8, 0, PI).rotateX(-0.5).translate(0.2, 0.99, 0.16), 0x3f7a30, 0.5), paint(new THREE.CircleGeometry(0.155, 16).rotateX(-0.5).translate(0.2, 0.993, 0.165), 0xd8303a, 0.5));
  out.push(box(0.5, 0.72, 0.4, 1.38, 0.36, -0.3, 0x8c6a42, 0.9), box(0.34, 0.09, 0.28, 1.38, 0.77, -0.3, 0xdedede, 0.4), box(0.36, 0.02, 0.30, 1.38, 0.83, -0.3, 0xb8bcc0, 0.25, 0.8));
  return join(out);
}
function books() {
  const out = [table(1.9, 0.66, 0.72, 0x5a3a2a), stool(1.22, 0.02, 0x3a5a7a), box(1.7, 0.9, 0.05, 0, 1.18, -0.29, 0x6a4a30, 0.9), box(1.7, 0.03, 0.2, 0, 1.12, -0.2, 0x7a5638, 0.9)], C = [0x7a1f1c, 0x1f3a6a, 0x2a5a34, 0xd8c890, 0x3a2a4a, 0xb8541c, 0xe6e2d6, 0x1c4a52, 0x8a6a2a];
  for (const [y, z, w] of [[0.735, 0.1, 0.03], [0.735, -0.14, 0.028], [1.135, -0.2, 0.034]]) for (let x = -0.82, i = 0; x < 0.82; i++) { const t = 0.018 + 0.03 * rnd(i, y * 9), h = 0.17 + 0.07 * rnd(i, z * 7); out.push(box(t * 0.94, h, 0.15, x + t / 2, y + h / 2, z, pick(C, i + y * 50), 0.7)); x += t; }
  for (let i = 0; i < 9; i++) out.push(box(0.15, 0.022, 0.21, -0.8 + i * 0.2, 0.748, 0.29, pick(C, i * 5 + 1), 0.6, 0, new THREE.Matrix4().makeRotationY((rnd(i, 2) - 0.5) * 0.3)));
  return join(out);
}
function clothes() {
  const out = [rod([-1, 0, 0], [-1, 1.62, 0], 0.018, 0xb8bcc0, 0.3, 0.8), rod([1, 0, 0], [1, 1.62, 0], 0.018, 0xb8bcc0, 0.3, 0.8), rod([-1.05, 1.62, 0], [1.05, 1.62, 0], 0.018, 0xb8bcc0, 0.3, 0.8), rod([-1, 0.02, -0.3], [-1, 0.02, 0.3], 0.02, 0xb8bcc0, 0.3, 0.8), rod([1, 0.02, -0.3], [1, 0.02, 0.3], 0.02, 0xb8bcc0, 0.3, 0.8), table(1.5, 0.5, 0.6, 0x7a6a9a, 0, 0.62)];
  const C = [0xc8281c, 0x2a4a7a, 0xe8e4da, 0x1c1c20, 0x3f7a5a, 0xd8a43a, 0xb05a8a, 0x6a7a8a];
  for (let i = 0; i < 17; i++) {
    const x = -0.92 + i * 0.115 + (rnd(i, 4) - 0.5) * 0.03, hex = pick(C, i * 1.3), len = 0.58 + 0.3 * rnd(i, 8), turn = new THREE.Matrix4().makeRotationY((rnd(i, 6) - 0.5) * 0.35), g = new THREE.BoxGeometry(0.03, len, 0.42, 1, 4, 5), p = g.attributes.position;
    for (let k = 0; k < p.count; k++) { const v = p.getY(k) / len + 0.5, z = p.getZ(k); p.setZ(k, z * (0.86 + 0.2 * (1 - v)) ); p.setX(k, p.getX(k) * (0.7 + 0.6 * (1 - v)) + 0.012 * Math.sin(z * 26 + i) * (1 - v)); p.setY(k, p.getY(k) - Math.abs(z) * 0.28 * v); }
    g.computeVertexNormals(); out.push(paint(g.applyMatrix4(turn).translate(x, 1.52 - len / 2, 0), hex, 0.95));
    for (const s of [-1, 1]) out.push(paint(new THREE.BoxGeometry(0.028, 0.5, 0.1).rotateX(s * -0.16).translate(0, 1.21, s * 0.235).applyMatrix4(turn).translate(x, 0, 0), hex, 0.95));
    out.push(rod([x, 1.5, 0], [x, 1.645, 0], 0.005, 0x9a9a9a, 0.4, 0.8, 4));
  }
  for (let i = 0; i < 12; i++) out.push(box(0.2, 0.05 + 0.05 * rnd(i, 1), 0.17, -0.6 + (i % 6) * 0.24, 0.65, 0.5 + Math.floor(i / 6) * 0.22, pick(C, i * 7 + 2), 0.9));
  return join(out);
}
function icebox() {
  const out = [box(1.1, 0.72, 0.62, 0, 0.44, 0, 0xf2f4f6, 0.3), box(1.14, 0.06, 0.66, 0, 0.83, 0, 0xc8ced4, 0.3, 0.3), box(1.0, 0.012, 0.54, 0, 0.866, 0, 0xa8d0e6, 0.08), box(1.12, 0.1, 0.64, 0, 0.06, 0, 0x33383e, 0.7), umbrella(0.75, -0.2, 0x2a78c8, 0xf4f4f0, 1.2)];
  for (let i = 0; i < 10; i++) out.push(box(0.085, 0.006, 0.17, -0.42 + (i % 5) * 0.2, 0.876, (i > 4 ? 0.13 : -0.13), pick([0xd8203a, 0xf0c030, 0x3a78c8, 0x8a4a2a, 0xf2a0b8], i + 3), 0.5));
  return join(out);
}
function popcorn() {
  const red = 0xc3161c, out = [box(0.86, 0.5, 0.6, 0, 0.72, 0, red, 0.5), box(0.92, 0.04, 0.66, 0, 0.98, 0, 0xf4ead8, 0.5), box(0.84, 0.3, 0.58, 0, 1.13, 0, 0xf0dca0, 0.95), box(0.94, 0.06, 0.68, 0, 1.86, 0, red, 0.5), box(0.9, 0.28, 0.02, 0, 2.06, 0.41, red, 0.5)];
  for (const [x, z] of [[-0.42, -0.29], [0.42, -0.29], [-0.42, 0.29], [0.42, 0.29]]) out.push(box(0.03, 0.88, 0.03, x, 1.42, z, 0xe0b040, 0.3, 0.7));
  for (let i = 0; i < 70; i++) out.push(ball(0.032, (rnd(i, 1) - 0.5) * 0.76, 1.29 + 0.05 * rnd(i, 2), (rnd(i, 3) - 0.5) * 0.5, [0xfaf0cc, 0xf2dc94][i % 2], 0.9, 0.9, 4));
  for (const s of [-1, 1]) { out.push(paint(new THREE.TorusGeometry(0.34, 0.02, 5, 22).rotateY(PI / 2).translate(s * 0.5, 0.36, 0), 0xe0b040, 0.4, 0.6)); for (let k = 0; k < 6; k++) out.push(rod([s * 0.5, 0.36, 0], [s * 0.5, 0.36 + Math.sin(k * PI / 3) * 0.33, Math.cos(k * PI / 3) * 0.33], 0.008, 0xe0b040, 0.4, 0.6)); }
  for (let i = 0; i < 5; i++) out.push(ball(0.13, 0.62, 1.0 + i * 0.27, 0.12 * Math.sin(i * 2.4), i % 2 ? 0xf6b8d0 : 0xb8dcf4, 1, 1.2, 8));   // bags of candy floss on a pole
  out.push(rod([0.62, 0, 0], [0.62, 2.3, 0], 0.014, 0xd0d0cc, 0.4, 0.6));
  return join(out);
}
function balloons() {
  const C = [0xe0203a, 0xf0c020, 0x2a78d8, 0x3aa84a, 0xe85aa0, 0xf08020, 0x8a4ac0, 0xf4f4f4], out = [cyl(0.11, 0.11, 1.0, 0, 0.55, 0, 0x7a4a3a, 0.5, 0.3), ball(0.11, 0, 1.05, 0, 0x7a4a3a, 0.5), box(0.4, 0.04, 0.3, 0, 0.04, 0, 0x3a3e42, 0.6), rod([-0.16, 0.05, -0.14], [-0.16, 1.15, -0.2], 0.014, 0x3a3e42, 0.5, 0.5), rod([0.16, 0.05, -0.14], [0.16, 1.15, -0.2], 0.014, 0x3a3e42, 0.5, 0.5)];
  for (let i = 0; i < 26; i++) { const a = i * 2.4, r = 0.13 + 0.135 * Math.sqrt(i), y = 2.62 - r * 0.45 + 0.25 * rnd(i, 3), x = Math.sin(a) * r, z = Math.cos(a) * r; out.push(ball(0.145, x, y, z, C[i % 8], 0.18, 1.2, 10), rod([x, y - 0.17, z], [0, 1.1, 0], 0.0022, 0xe8e8e8, 0.9, 0, 3)); }
  return join(out);
}
function bouquets() {
  const out = [umbrella(0, -0.45, 0x2f7a4a, 0xf4f1ea, 1.35, 2.3), stool(0.75, -0.6, 0xe8e4da)];
  for (let l = 0; l < 3; l++) out.push(box(1.7, 0.03, 0.32, 0, 0.12 + l * 0.22, 0.55 - l * 0.32, 0x8a6a44, 0.9), box(1.7, 0.12 + l * 0.22, 0.03, 0, (0.12 + l * 0.22) / 2, 0.70 - l * 0.32, 0x6f5334, 0.9));
  for (let i = 0; i < 18; i++) { const l = Math.floor(i / 6), x = -0.7 + (i % 6) * 0.28, y = 0.135 + l * 0.22, z = 0.55 - l * 0.32, f = flowers(26, inDisc(0.12, 0), PETAL[(i * 3 + l) % 5], 0.17, 0.05, i + 11); out.push(cyl(0.095, 0.075, 0.2, x, y + 0.1, z, pick([0x2a2e32, 0x3a6a8a, 0xb8bcc0], i), 0.5, 0, 10), f.translate(x, y + 0.2, z)); }
  return join(out);
}
function kvass() {   // the yellow barrel on wheels
  const Y = 0xf0b81c, out = [paint(new THREE.CylinderGeometry(0.56, 0.56, 1.9, 22).rotateZ(PI / 2).translate(0, 1.12, 0), Y, 0.38), paint(new THREE.SphereGeometry(0.56, 18, 10).scale(0.28, 1, 1).translate(-0.95, 1.12, 0), Y, 0.38), paint(new THREE.SphereGeometry(0.56, 18, 10).scale(0.28, 1, 1).translate(0.95, 1.12, 0), Y, 0.38)];
  for (const x of [-0.62, 0, 0.62]) out.push(paint(new THREE.TorusGeometry(0.565, 0.018, 6, 26).rotateY(PI / 2).translate(x, 1.12, 0), 0x9a6a14, 0.5));
  out.push(cyl(0.16, 0.16, 0.1, 0, 1.72, 0, 0xd0a020, 0.4), box(1.7, 0.08, 0.6, 0, 0.5, 0, 0x3a3e42, 0.6, 0.4), rod([0.9, 0.5, 0], [1.75, 0.38, 0], 0.035, 0x3a3e42, 0.6, 0.4), rod([1.7, 0.38, 0], [1.7, 0.02, 0], 0.03, 0x3a3e42, 0.6, 0.4), box(0.5, 0.03, 0.34, -1.2, 0.86, 0.1, 0xc8ccd0, 0.3, 0.7), rod([-1.09, 0.95, 0], [-1.25, 0.95, 0], 0.02, 0xc8ccd0, 0.25, 0.9), rod([-1.25, 0.95, 0], [-1.25, 0.90, 0], 0.016, 0xc8ccd0, 0.25, 0.9));
  for (const z of [-0.5, 0.5]) out.push(paint(new THREE.CylinderGeometry(0.29, 0.29, 0.15, 18).rotateX(PI / 2).translate(-0.1, 0.29, z), 0x17181a, 0.9), paint(new THREE.CylinderGeometry(0.15, 0.15, 0.16, 14).rotateX(PI / 2).translate(-0.1, 0.29, z), 0xb0b4b8, 0.4, 0.5));
  for (let i = 0; i < 6; i++) out.push(cyl(0.038, 0.03, 0.1, -1.36 + (i % 3) * 0.1, 0.93, 0.14 + Math.floor(i / 3) * 0.1, i % 3 ? 0xf2f2ee : 0x9a5a28, 0.4, 0, 8));
  out.push(umbrella(-1.3, -0.35, 0xf0b81c, 0xc8281c, 1.05));
  return join(out);
}

// ---- things that just stand there
const waterBox = () => join([box(1.12, 2.1, 0.9, 0, 1.08, 0, 0xdde6ea, 0.4), box(1.16, 0.08, 0.94, 0, 2.17, 0, 0x1668b8, 0.4), box(1.14, 0.07, 0.92, 0, 0.035, 0, 0x6a6e72, 0.9), box(0.44, 0.62, 0.03, -0.2, 0.92, 0.445, 0x23292e, 0.5), box(0.4, 0.03, 0.22, -0.2, 0.62, 0.5, 0xaab0b4, 0.3, 0.8), rod([-0.2, 1.2, 0.47], [-0.2, 1.12, 0.47], 0.02, 0xd0d4d8, 0.2, 0.9), box(0.26, 0.34, 0.03, 0.3, 1.3, 0.45, 0x2f3b46, 0.3), box(0.2, 0.1, 0.01, 0.3, 1.38, 0.468, 0x8fe0c0, 0.2), ...[0, 1, 2, 3, 4, 5].map((i) => box(0.05, 0.035, 0.012, 0.23 + (i % 3) * 0.07, 1.22 - Math.floor(i / 3) * 0.05, 0.468, i === 5 ? 0x3aa84a : 0xe0e4e8, 0.5)), box(0.12, 0.02, 0.012, 0.3, 1.06, 0.468, 0x101214, 0.5),
  // the other sides: a service door with a lock, a grille, a blue band, a water meter
  box(1.13, 0.16, 0.91, 0, 1.92, 0, 0x1668b8, 0.4), box(0.78, 1.5, 0.012, 0, 0.98, -0.453, 0xc9d3d8, 0.45), box(0.74, 1.46, 0.014, 0, 0.98, -0.455, 0xd3dde2, 0.45), box(0.03, 0.14, 0.03, 0.30, 0.98, -0.47, 0x50565c, 0.3, 0.8), ...[0, 1, 2, 3, 4, 5, 6].map((i) => box(0.44, 0.016, 0.014, 0, 1.42 + i * 0.034, -0.464, 0x2a3036, 0.8)), ...[-1, 1].flatMap((s) => [0, 1, 2, 3, 4].map((i) => box(0.014, 0.016, 0.4, s * 0.562, 0.42 + i * 0.034, 0, 0x2a3036, 0.8)))]);
const cabinet = (hex) => { const out = [box(1.0, 1.28, 0.46, 0, 0.80, 0, hex, 0.65), box(1.08, 0.05, 0.54, 0, 1.46, 0, hex, 0.65), box(1.04, 0.17, 0.5, 0, 0.085, 0, 0x8f8b82, 0.95), box(0.012, 1.18, 0.006, 0, 0.8, 0.232, 0x1c1e20, 0.8)]; for (let k = 0; k < 7; k++) for (const s of [-1, 1]) out.push(box(0.3, 0.014, 0.012, s * 0.25, 1.18 + k * 0.03, 0.234, 0x22262a, 0.8)); out.push(box(0.03, 0.12, 0.03, 0.05, 0.85, 0.24, 0xb8bcc0, 0.3, 0.8), box(0.14, 0.13, 0.006, -0.25, 0.98, 0.234, 0xf0c81c, 0.6)); return join(out); };
export function bike(x, hex, tilt) {
  const k = 0x1b1d20, out = [], T = (z) => { out.push(paint(new THREE.TorusGeometry(0.33, 0.018, 5, 24).rotateY(PI / 2).translate(0, 0.35, z), k, 0.9)); for (let i = 0; i < 8; i++) out.push(rod([0, 0.35, z], [0, 0.35 + Math.sin(i * PI / 4) * 0.32, z + Math.cos(i * PI / 4) * 0.32], 0.003, 0xc8ccd0, 0.3, 0.8, 3)); };
  T(-0.52); T(0.52);
  const P = { r: [0, 0.35, -0.52], bb: [0, 0.30, -0.08], s: [0, 0.80, -0.20], h: [0, 0.82, 0.34], f: [0, 0.35, 0.52] };
  for (const [a, b] of [['r', 'bb'], ['r', 's'], ['bb', 's'], ['s', 'h'], ['bb', 'h'], ['h', 'f']]) out.push(rod(P[a], P[b], 0.016, hex, 0.35, 0.3));
  out.push(rod(P.h, [0, 0.96, 0.30], 0.014, 0xc8ccd0, 0.3, 0.8), rod([-0.27, 0.98, 0.26], [0.27, 0.98, 0.26], 0.013, k, 0.5), box(0.13, 0.05, 0.25, 0, 0.88, -0.23, k, 0.8), rod(P.s, [0, 0.87, -0.22], 0.012, 0xc8ccd0, 0.3, 0.8), cyl(0.09, 0.09, 0.012, 0, 0, 0, 0x8a8e92, 0.4, 0.8).rotateZ(PI / 2).translate(0.04, 0.30, -0.08));
  return out.map((g) => g.rotateZ(tilt).translate(x, 0, 0));
}
const rack = () => join([[-1.2, -0.6, 0, 0.6, 1.2].map((x) => paint(new THREE.TorusGeometry(0.34, 0.022, 6, 16, PI).scale(1, 1.5, 1).rotateY(PI / 2).translate(x, 0.24, 0.3), 0xb8bcc0, 0.3, 0.8)), [-1.2, -0.6, 0, 0.6, 1.2].flatMap((x) => [-0.34, 0.34].map((z) => rod([x, 0, 0.3 + z], [x, 0.25, 0.3 + z], 0.022, 0xb8bcc0, 0.3, 0.8))), bike(-1.12, 0xc8281c, 0.05), bike(-0.5, 0x2a6ab0, -0.05), bike(0.68, 0x3a8a4a, 0.06)]);
const column = () => [join([cyl(0.62, 0.68, 0.3, 0, 0.15, 0, 0x77736a, 0.95, 0, 24), cyl(0.74, 0.62, 0.12, 0, 3.02, 0, 0x2f3b36, 0.5, 0, 24), paint(new THREE.ConeGeometry(0.72, 0.34, 24).translate(0, 3.25, 0), 0x2f4a40, 0.5), ball(0.07, 0, 3.45, 0, 0xc8a040, 0.4)]),
  new THREE.CylinderGeometry(0.58, 0.58, 2.66, 28, 1, true).translate(0, 1.63, 0)];

// ---- cloth on the lamp posts of the avenues: the flag of the country and ornament banners
function flagMat(shared) {
  const W = 256, H = 512, cv = document.createElement('canvas'); cv.width = W * 4; cv.height = H; const g = cv.getContext('2d');
  const horn = (x, y, s, up) => { g.save(); g.translate(x, y); g.scale(s, s * up); g.beginPath(); g.moveTo(0, 40); g.lineTo(0, -6); g.moveTo(0, -4); g.bezierCurveTo(-8, -40, -62, -44, -60, -6); g.bezierCurveTo(-58, 18, -26, 16, -28, -4); g.moveTo(0, -4); g.bezierCurveTo(8, -40, 62, -44, 60, -6); g.bezierCurveTo(58, 18, 26, 16, 28, -4); g.stroke(); g.restore(); };
  const sun = (x, y, r) => { g.fillStyle = '#ffd91a'; for (let i = 0; i < 40; i++) { const a = i / 40 * TAU; g.beginPath(); g.moveTo(x + Math.cos(a - 0.07) * r * 0.66, y + Math.sin(a - 0.07) * r * 0.66); g.lineTo(x + Math.cos(a + 0.03) * r, y + Math.sin(a + 0.03) * r); g.lineTo(x + Math.cos(a + 0.07) * r * 0.66, y + Math.sin(a + 0.07) * r * 0.66); g.fill(); }
    g.beginPath(); g.arc(x, y, r * 0.60, 0, TAU); g.fill(); g.strokeStyle = '#e8112d'; g.lineWidth = r * 0.055; g.beginPath(); g.arc(x, y, r * 0.44, 0, TAU); g.stroke();
    g.lineWidth = r * 0.04; for (const s of [-1, 1]) for (const k of [-0.13, 0, 0.13]) { g.beginPath(); g.ellipse(x, y + k * r * 0.2, r * 0.44, r * (0.13 + Math.abs(k)), s * PI / 4, 0, TAU); g.stroke(); } };
  const bg = (i, c) => { g.fillStyle = c; g.fillRect(i * W, 0, W, H); };
  bg(0, '#e8112d'); sun(W / 2, H / 2, 96);
  [['#1f5fae', '#f4f1e6'], ['#f4f1e6', '#c3161c'], ['#c3161c', '#f6d24a']].forEach(([b, ink], n) => { const i = n + 1, X = i * W; bg(i, b); g.strokeStyle = ink; g.lineWidth = 13; g.lineCap = 'round'; for (let k = 0; k < 3; k++) { horn(X + W / 2, 118 + k * 138, 1.35, 1); } g.lineWidth = 9; g.strokeRect(X + 16, 16, W - 32, H - 32); });
  const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const m = new THREE.MeshStandardMaterial({ map, roughness: 0.85, side: THREE.DoubleSide }); m.customProgramCacheKey = () => 'lamp-flag';
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = shared.uTime || { value: 0 };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>
{ float _k = position.x > 0.0 ? 0.0 : 1.0 + floor(3.0 * fract(sin(dot(floor(instanceMatrix[3].xz * 0.02), vec2(12.9898, 78.233))) * 43758.5453)); vMapUv = vec2((_k + clamp(uv.x, 0.01, 0.99)) / 4.0, uv.y); }`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
{ float _f = 1.0 - uv.y, _p = uTime * 2.1 + instanceMatrix[3].x * 0.31 + instanceMatrix[3].z * 0.23 + sign(position.x) * 0.7; transformed.z += (sin(_p - _f * 4.2 + abs(position.x) * 2.0) * 0.11 + 0.05 * sin(_p * 2.3 + abs(position.x) * 6.0)) * (0.15 + _f); }`);
  };
  return m;
}
const cloths = () => mergeGeometries([1, -1].map((s) => new THREE.PlaneGeometry(0.72, 1.7, 5, 10).translate(s * 0.47, 5.0, 0)));
const arms = () => join([1, -1].flatMap((s) => [5.87, 4.14].map((y) => rod([0, y, 0], [s * 0.87, y, 0], 0.014, 0x9a9da1, 0.4, 0.7))));

const LITE = new URLSearchParams(globalThis.location?.search).get('lite') === '1';   // phones: half of the things, none in the yards
const EVERY = { primary: 9, secondary: 11, tertiary: 15, residential: 32, living_street: 32, unclassified: 40 };
// name, radius, height of the collider, share on a big street, on a small one, where the seller is, how many buyers
const KINDS = [
  ['SL_bowl', 0.66, 0.7, 26, 12], ['SL_bedflower', 0, 0.3, 17, 16], ['SL_seeds_summer', 0.95, 1.2, 8, 7, 'sit', 1], ['SL_melon_summer', 1.3, 1.2, 5, 6, 'stand', 2], ['SL_books', 1.1, 1.4, 5, 2, 'sit', 2], ['SL_clothes', 1.15, 1.5, 4, 3, 'stand', 1],
  ['SL_ice_summer', 0.75, 1, 6, 4, 'stand', 2], ['SL_corn_summer', 0.7, 2, 4, 1, 'stand', 2], ['SL_balloon_summer', 0.45, 1.2, 3, 0, 'stand', 1], ['SL_bouquet', 1.1, 1, 4, 3, 'stand', 1], ['SL_kvass_summer', 1.35, 1.7, 3, 2, 'stand', 2],
  ['SL_water', 0.72, 2.2, 3, 8, null, 1], ['SL_cabinet', 0.6, 1.5, 4, 14], ['SL_bikes', 1.45, 1, 4, 4], ['SL_column', 0.7, 3.4, 4, 0],
];

export function busy(dr, F, mat, lists) {
  const t0 = performance.now();
  const { data: d, room, put, taken, physics: ph } = dr, L = Object.fromEntries(KINDS.map((k) => [k[0], []])), posts = dr.posts = [], hues = [0, 1, 2, 3, 4].map(() => []), beds = [0, 1, 2].map(() => []);
  const wide = KINDS.reduce((s, k) => s + k[3], 0), small = KINDS.reduce((s, k) => s + k[4], 0);
  // from the place of a thing: r to its right, f in front of it
  const spot = (x, z, yaw, r, f) => [x + Math.cos(yaw) * r + Math.sin(yaw) * f, z - Math.sin(yaw) * r + Math.cos(yaw) * f];
  const free = (x, z) => !ph.resolveCircle(x, z, 0.3, SIDEWALK_Y).hit && !dr.path.any(x, z, 0.1) && ph.groundHeight(x, z) > 0.1;
  const buyers = (x, z, yaw, r, n, seed) => { for (let k = 0; k < n; k++) { if (rnd(seed + k, x) < 0.25) continue; const [a, b] = spot(x, z, yaw, (k - (n - 1) / 2) * 0.85 + (rnd(k, z) - 0.5) * 0.3, r + 0.55 + rnd(z, k) * 0.35); if (free(a, b)) posts.push({ x: a, z: b, yaw: yaw + PI + (rnd(a, b) - 0.5) * 0.7, kind: 'stand', still: true }); } };
  for (const [x0, z0, x1, z1, dx, dz] of ROWS) {
    const len = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / len, uz = (z1 - z0) / len, yaw = Math.atan2(dx, dz), n = Math.floor(len / 4.4), hue = Math.floor(rnd(x0, z0) * 5);
    for (let i = 0; i <= n; i++) {
      const s = (len - n * 4.4) / 2 + i * 4.4, x = x0 + ux * s, z = z0 + uz * s; if (Math.abs(s - len / 2) < 4.6) continue;
      const kind = ['bowl', 'bench', 'bowl', 'bed'][i % 4];
      if (kind === 'bed') { if (![-1.3, 0, 1.3].every((q) => room(x + ux * q, z + uz * q, 0.75, 0.3, true))) continue; beds[hue % 3].push([x, z, Math.atan2(-uz, ux)]); for (const q of [-1.3, 0, 1.3]) taken.add(x + ux * q, z + uz * q, 0.8); ph.addCircle(x, z, 0.8, 0.35); }
      else if (!room(x, z, 0.7, 0.3, true)) continue;
      else if (kind === 'bowl') { hues[hue].push([x, z, i]); taken.add(x, z, 0.66); ph.addCircle(x, z, 0.6, 0.7); }
      else { put(lists.bench, x, z, yaw, 0.5, 0.9); if (room(x + ux * 1.35, z + uz * 1.35, 0.02, 0.2, true)) put(lists.bin, x + ux * 1.35, z + uz * 1.35, 0, 0.2, 0.8); }
    }
  }
  (d.lanes || []).forEach((l, li) => {
    const every = EVERY[l.hw] * (LITE ? 2 : 1); if (!every || !l.pts || l.pts.length < 2) return;
    const big = l.hw === 'primary' || l.hw === 'secondary'; let s = every * rnd(li, 5), run = 0, n = 0;
    for (let i = 1; i < l.pts.length; i++) {
      const [ax, az] = l.pts[i - 1], [bx, bz] = l.pts[i], len = Math.hypot(bx - ax, bz - az); if (len < 0.5) continue;
      const ux = (bx - ax) / len, uz = (bz - az) / len, rx = -uz, rz = ux, out = Math.atan2(rx, rz);
      for (; s < run + len; s += every * (0.65 + rnd(li, n * 2.9) * 0.7)) {
        const X = ax + ux * (s - run), Z = az + uz * (s - run); n++;
        let o = 0; for (const t of [1.7, 2.5, 3.3, 4.1]) if (dr.paved(X + rx * t, Z + rz * t)) { o = t; break; }
        if (!o) continue;
        let v = rnd(X * 0.53, Z * 0.41) * (big ? wide : small), k = 0; while (k < KINDS.length - 1 && (v -= KINDS[k][big ? 3 : 4]) > 0) k++;
        const [name, r, top, , , seller, crowd = 0] = KINDS[k], lie = name === 'SL_bedflower', R = r || 0.95, seed = rnd(Z, X) * 99;
        for (const w of big ? [R + 0.4, R + 2.6, R + 4.2, R + 6, R + 8, R + 10.5] : [R + 0.4, R + 2.4, R + 4]) {
          const x = X + rx * (o + w), z = Z + rz * (o + w); let ok = room(x, z, R, seller ? 0.25 : 0.35);
          if (ok && lie) for (const q of [-1.3, 1.3]) if (!room(x + ux * q, z + uz * q, 0.75, 0.3)) ok = false;
          if (!ok) continue;
          const yaw = lie ? Math.atan2(-uz, ux) : w < R + 1 ? out : out + PI;   // by the kerb it looks at the houses, further in at the street
          if (lie) { beds[Math.floor(seed) % 3].push([x, z, yaw]); for (const q of [-1.3, 0, 1.3]) { taken.add(x + ux * q, z + uz * q, 0.8); } ph.addCircle(x, z, 0.8, 0.35); }
          else if (name === 'SL_bowl') {   // they stand in a row along the kerb
            const c = Math.floor(seed) % 5, m = 1 + Math.floor(rnd(seed, 3) * 4); let got = 0;
            for (let j = 0; j < m; j++) { const a = x + ux * j * 2.6, b = z + uz * j * 2.6; if (j && !room(a, b, R, 0.3)) break; hues[c].push([a, b, rnd(a, b) * 6]); ph.addCircle(a, b, 0.6, top); got++; }
            for (let j = 0; j < got; j++) taken.add(x + ux * j * 2.6, z + uz * j * 2.6, R);
          } else {
            const from = posts.length; put(L[name], x, z, yaw, R, top);
            if (seller === 'sit') { const [a, b] = spot(x, z, yaw, name === 'SL_books' ? 1.22 : -0.1, name === 'SL_books' ? 0 : -0.82); posts.push({ x: a, z: b, yaw, kind: 'sit', seller: 1 }); }
            if (seller === 'stand') { const [a, b] = spot(x, z, yaw, name === 'SL_kvass_summer' ? -1.75 : 0, name === 'SL_kvass_summer' ? 0 : -R - 0.05); posts.push({ x: a, z: b, yaw, kind: 'stand', still: true, seller: 1 }); }
            if (crowd) buyers(x, z, yaw, R, crowd, seed);
            if (/_summer/.test(name)) for (let j = from; j < posts.length; j++) posts[j].summer = 1;   // put away for the winter together with the trade
          }
          break;
        }
      }
      run += len;
    }
  });
  // along the walks of squares, parks and yards: somewhere to sit, flowers, somebody with sunflower seeds
  const WALK = [['bench', 34], ['bed', 17], ['bowl', 17], ['SL_bikes', 7], ['SL_seeds_summer', 6], ['SL_balloon_summer', 2], ['SL_ice_summer', 3], ['SL_cabinet', 5], ['SL_water', 4]], all = WALK.reduce((s, k) => s + k[1], 0);
  if (!LITE) (d.ped_paths || []).forEach((l, li) => {
    if (l.low || l.quiet) return; let s = 21 * rnd(li, 3), run = 0, n = 0;
    for (let i = 1; i < l.length; i++) {
      const [ax, az] = l[i - 1], [bx, bz] = l[i], len = Math.hypot(bx - ax, bz - az); if (len < 0.5) continue;
      const ux = (bx - ax) / len, uz = (bz - az) / len;
      for (; s < run + len; s += 21 * (0.5 + rnd(li, n * 3.3))) {
        const X = ax + ux * (s - run), Z = az + uz * (s - run), side = rnd(X, Z) < 0.5 ? 1 : -1; n++;
        let v = rnd(Z * 0.31, X * 0.83) * all, k = 0; while (k < WALK.length - 1 && (v -= WALK[k][1]) > 0) k++;
        const name = WALK[k][0] === 'SL_cabinet' && onSquare(X, Z) ? 'bowl' : WALK[k][0], K = KINDS.find((q) => q[0] === name), R = K ? K[1] : name === 'bench' ? 0.75 : name === 'bed' ? 0.95 : 0.66;
        for (const sd of [side, -side]) { let done = false; for (const w of [R + 0.95, R + 2, R + 3.4]) {
          const rx = -uz * sd, rz = ux * sd, x = X + rx * w, z = Z + rz * w, yaw = Math.atan2(-rx, -rz); if (!room(x, z, R, 0.55)) continue;
          if (name === 'bench') { put(lists.bench, x, z, yaw, 0.5, 0.9); const a = x + ux * 1.25, b = z + uz * 1.25; if (room(a, b, 0.02, 0.4)) put(lists.bin, a, b, 0, 0.2, 0.8); }
          else if (name === 'bed') { if (!room(x + ux * 1.3, z + uz * 1.3, 0.75, 0.4) || !room(x - ux * 1.3, z - uz * 1.3, 0.75, 0.4)) continue; beds[Math.floor(rnd(x, z) * 3)].push([x, z, Math.atan2(-uz, ux)]); for (const q of [-1.3, 0, 1.3]) taken.add(x + ux * q, z + uz * q, 0.8); ph.addCircle(x, z, 0.8, 0.35); }
          else if (name === 'bowl') { hues[Math.floor(rnd(x, z) * 5)].push([x, z, 0]); taken.add(x, z, R); ph.addCircle(x, z, 0.6, 0.7); }
          else { const from = posts.length; put(L[name], x, z, yaw, R, K[2]); if (K[5]) { const [a, b] = spot(x, z, yaw, K[5] === 'sit' ? -0.1 : 0, K[5] === 'sit' ? -0.82 : -R - 0.05); posts.push({ x: a, z: b, yaw, kind: K[5], still: true, seller: 1 }); } if (K[6]) buyers(x, z, yaw, R, K[6], x); if (/_summer/.test(name)) for (let j = from; j < posts.length; j++) posts[j].summer = 1; }
          done = true; break;
        } if (done) break; }
      }
      run += len;
    }
  });
  const one = (g, extra = []) => [[{ geometry: g, material: mat }, ...extra]], two = (g, k = 0.22, extra = []) => [[{ geometry: g, material: mat }, ...extra], [{ geometry: lighter(g, k, 0.05, 0.3), material: mat }, ...extra]];
  const sign = (kind) => [board(kind, dr.shared)];
  const green = vertexMat(dr.shared);
  hues.forEach((q, i) => { const [a, b] = bowl(i); F(`SL_planter${i}`, [[{ geometry: a, material: green }], [{ geometry: b, material: green }]], q, 150, 24); });
  beds.forEach((q, i) => { const [a, b] = bed(i); F(`SL_planterbed${i}`, [[{ geometry: a, material: green }], [{ geometry: b, material: green }]], q, 150, 24); });
  F('SL_seeds_summer', two(seeds()), L.SL_seeds_summer, 170, 30); F('SL_fruitmelon_summer', two(melons(), 0.25, sign('melon')), L.SL_melon_summer, 180, 34);
  F('SL_books', two(books()), L.SL_books, 150, 30); F('SL_clothes', two(clothes(), 0.5), L.SL_clothes, 160, 40);
  F('SL_ice_summer', two(icebox(), 0.5, sign('ice')), L.SL_ice_summer, 170, 34); F('SL_corn_summer', two(popcorn(), 0.25, sign('corn')), L.SL_corn_summer, 170, 34);
  F('SL_balloon_summer', two(balloons(), 0.3), L.SL_balloon_summer, 200, 40); F('SL_bouquet', two(bouquets(), 0.25), L.SL_bouquet, 160, 30);
  const kv = board('kvass', dr.shared); F('SL_shoro_kvass_summer', two(kvass(), 0.35, [kv]), L.SL_kvass_summer, 190, 40);
  F('SL_atmwater', one(waterBox(), sign('water')), L.SL_water, 170, 60);
  const cab = [[], []]; L.SL_cabinet.forEach((q, i) => cab[i % 2].push(q)); [0x8d9a8c, 0xa8a59b].forEach((c, i) => F(`SL_cabinet${i}`, one(cabinet(c)), cab[i], 140, 40));
  F('SL_bikes', two(rack(), 0.4), L.SL_bikes, 140, 30);
  const [drum, wrap] = column(), ad = new THREE.MeshStandardMaterial({ map: posters(), roughness: 0.8 }), uv = wrap.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 0.999); F('SL_column', one(drum, [{ geometry: wrap, material: ad }]), L.SL_column, 260, 80);

  // cloth on the posts of the avenues, square to the road
  const main = [], big = new Set(), C = 20, key = (x, z) => Math.floor(x / C) * 10007 + Math.floor(z / C);
  for (const l of d.lanes || []) if (l.hw === 'primary') for (let i = 1; i < l.pts.length; i++) { const [ax, az] = l.pts[i - 1], [bx, bz] = l.pts[i], n = Math.ceil(Math.hypot(bx - ax, bz - az) / 10), a = Math.atan2(bx - ax, bz - az); for (let j = 0; j <= n; j++) { const k = key(ax + (bx - ax) * j / n, az + (bz - az) * j / n); if (!big.has(k)) { big.add(k); main.push([k, a]); } } }
  const dir = new Map(main), flags = [];
  for (const [x, z, , kind] of [...(d.lamps || []), ...(dr.lamps || [])]) { if (kind === 2) continue; let a = null; for (let i = -1; i <= 1 && a === null; i++) for (let j = -1; j <= 1; j++) { const q = dir.get(key(x, z) + i * 10007 + j); if (q !== undefined) { a = q; break; } } if (a !== null) flags.push([x, z, a]); }
  F('SL_flags', [[{ geometry: cloths(), material: flagMat(dr.shared) }, { geometry: arms(), material: mat }]], flags, 230, 110);

  // who sits at the tables of the cafes, on the benches, who buys at the stalls that were here before
  lists.terrace.flat().forEach(([x, z, yaw], n) => { for (let i = 0; i < 4; i++) { if (rnd(n, i * 7.3) < 0.42) continue; const a = i * PI / 2 + PI / 4 + (i % 2) * 0.22 + yaw, s = Math.sin(a), c = Math.cos(a); posts.push({ x: x + s * 0.72, z: z + c * 0.72, yaw: a + PI, kind: 'sit', summer: 1 }); } });
  for (const [x, z, yaw] of lists.bench) posts.push(...benchPosts(x, z, yaw));
  lists.stall.forEach((q, k) => q.forEach(([x, z, yaw]) => { const r = [0.95, 1.75, 1.45, 0.95, 1.45, 1.8][k]; if (k === 0 || k === 2 || k === 3) { const [a, b] = spot(x, z, yaw, 0, -r + 0.1); posts.push({ x: a, z: b, yaw, kind: 'stand', still: true, seller: 1 }); } buyers(x, z, yaw, r, 2, x); }));
  dr.stats.posts = posts.length; dr.stats.busyMs = Math.round(performance.now() - t0);
}
