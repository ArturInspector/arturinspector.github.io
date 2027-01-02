import * as THREE from 'three';
import { SIDEWALK_Y } from './config.js';
import { lighter } from './lod.js';
import { paint, box, rod, rnd, board, Near } from './dressing.js';
import { OUTER, ANEW, groundAt, SUBURB, findOuter } from './outerLife.js';
import { benchPosts } from './peds.js';
import { cyl, ball, join, pick, umbrella, stool } from './busy.js';
import { Game } from './yardGame.js';
import { parade, onSquare } from './parade.js';
import { PLACES, PVAR, crewsOf, showPlaces } from './places.js';

// The third layer of a living street: what people make of the empty ground. Along every street and walk the bare rectangles are
// looked for (no wall, tree, path or thing in them) and filled with a small market under tarpaulins, a row of iron garages, a tyre
// shop in a container, a yurt with kymyz, tea platforms with a brazier, a picnic on a rug, somebody's building stuff. The boarded
// pitches of the yards get their teams, the summer-houses their card players, the clothes lines their housewives.
const PI = Math.PI, M4 = () => new THREE.Matrix4();
const plane = (w, d, nx = 1, nz = 1) => new THREE.PlaneGeometry(w, d, nx, nz).rotateX(-PI / 2);
const tint = (g, f) => { const c = g.attributes.color, p = g.attributes.position, o = new THREE.Color(); for (let i = 0; i < p.count; i++) { o.fromArray(c.array, i * 3); f(o, p.getX(i), p.getY(i), p.getZ(i)); o.toArray(c.array, i * 3); } return g; };
const hash = (x, y, z) => { const s = Math.sin(x * 12.99 + y * 78.23 + z * 37.7) * 43758.5; return s - Math.floor(s); };
const lin = (hex) => new THREE.Color(hex);

// ---- iron that has stood for thirty years: rust from the ground up and along the seams
const RUST = [lin(0x6e3a1e), lin(0x8a4a26)];
const rusty = (g, k = 1) => tint(g, (c, x, y, z) => { const n = hash(Math.round(x * 5), Math.round(y * 4), Math.round(z * 5)), a = k * Math.max(0, n * 1.25 - 0.45 - y * 0.22); c.lerp(RUST[n > 0.7 ? 1 : 0], Math.min(0.9, a)); c.multiplyScalar(0.82 + 0.3 * hash(Math.round(x * 2), 3, Math.round(z * 2))); });

function garages(seed) {
  const C = [0x3f5f7a, 0x55705a, 0x7a5a42, 0x74787a, 0x8a3a2c, 0x4a6a8a, 0x6a6e52], out = [], W = 3.1, N = 6, open = 1 + Math.floor(rnd(seed, 2) * 4);
  for (let i = 0; i < N; i++) {
    const x = (i - (N - 1) / 2) * (W + 0.03), hex = pick(C, seed * 3.1 + i), h = 2.25 + 0.18 * rnd(i, seed), d = 5.4 + 0.5 * rnd(seed, i), F = d / 2 - 0.25, wall = (w, hh, dd, a, b, c, q = hex) => rusty(paint(new THREE.BoxGeometry(w, hh, dd, Math.max(1, Math.round(w * 2)), 5, Math.max(1, Math.round(dd * 1.5))).translate(a, b, c), q, 0.62, 0.25));
    out.push(wall(0.05, h, d, x - W / 2, h / 2, 0), wall(0.05, h, d, x + W / 2, h / 2, 0), wall(W, h, 0.05, x, h / 2, -d / 2));
    const roof = paint(new THREE.CylinderGeometry(3.4, 3.4, d + 0.25, 8, 6, true, PI - 0.475, 0.95).rotateX(-PI / 2).translate(x, h - 3.02, 0), 0x5a5550, 0.8, 0.2); roof.rotateY(0); out.push(rusty(roof, 1.5));
    out.push(box(W, 0.14, 0.06, x, h - 0.07, F + 0.24, hex, 0.6, 0.3), box(W, 0.05, 0.08, x, 0.03, F + 0.24, 0x3a3632, 0.9));
    const leaf = (s, a) => {   // half of the gates with its frame, hinges and lock
      const g = [wall(W / 2 - 0.08, h - 0.22, 0.04, s * (W / 4 - 0.02) - s * (W / 2 - 0.06), h / 2 - 0.02, 0)];
      for (const y of [0.35, h - 0.5]) g.push(box(W / 2 - 0.12, 0.06, 0.03, s * (W / 4) - s * (W / 2 - 0.06), y, 0.035, hex, 0.55, 0.3), box(0.08, 0.16, 0.07, -s * 0.02, y, 0.03, 0x2c2a28, 0.6, 0.5));
      g.push(box(0.03, h - 0.3, 0.05, -s * (W / 2 - 0.12), h / 2, 0.03, 0x33302c, 0.6, 0.4)); const j = join(g); if (a) j.rotateY(s * a); return j.translate(x + s * (W / 2 - 0.06), 0, F + 0.26);
    };
    const way = i === open ? 1.95 : 0; out.push(leaf(1, way), leaf(-1, way && 1.75));
    if (!way) out.push(box(0.12, 0.16, 0.07, x + 0.05, 1.05, F + 0.33, 0x1f1e1d, 0.5, 0.6), box(0.20, 0.13, 0.01, x - 0.75, h - 0.42, F + 0.30, 0xe8e4d8, 0.6));
    else {   // the open one: a bench with a vice, shelves, tyres, a lamp, a carpet on the wall
      out.push(box(W - 0.1, 0.14, d - 0.2, x, 0.06, 0, 0x47423c, 0.95), box(W - 0.4, 0.06, 0.6, x, 0.86, -d / 2 + 0.42, 0x6a4a30, 0.9), box(0.08, 0.84, 0.5, x - 1.2, 0.42, -d / 2 + 0.42, 0x4a3a2a, 0.9), box(0.08, 0.84, 0.5, x + 1.2, 0.42, -d / 2 + 0.42, 0x4a3a2a, 0.9), box(1.9, 1.05, 0.02, x, 1.62, -d / 2 + 0.05, 0x8a2622, 1), box(1.6, 0.78, 0.022, x, 1.62, -d / 2 + 0.055, 0xc9a24a, 1), box(1.3, 0.52, 0.024, x, 1.62, -d / 2 + 0.06, 0x6a1c1c, 1));
      for (let q = 0; q < 9; q++) out.push(box(0.1 + 0.16 * rnd(q, 1), 0.1 + 0.18 * rnd(q, 2), 0.16, x - 1.1 + q * 0.27, 0.98, -d / 2 + 0.36 + 0.12 * rnd(q, 5), pick([0xb8281c, 0x2a5a8a, 0xd8a42a, 0x3a3d40, 0x6a7a4a], q + seed), 0.6));
      for (let q = 0; q < 4; q++) out.push(tyre(x + W / 2 - 0.42, 0.11 + q * 0.2, -0.6)); out.push(paint(new THREE.SphereGeometry(0.05, 8, 6).translate(x, h - 0.35, -d / 2 + 0.9), 0xffdca0, 0.2, 2));
    }
  }
  return [join(out), open];
}
const tyre = (x, y, z, lie = true, r = 0.31) => { const g = paint(new THREE.TorusGeometry(r - 0.09, 0.095, 6, 14).scale(1, 1, 1.1), 0x16171a, 0.95); if (lie) g.rotateX(PI / 2); return g.translate(x, y, z); };

// ---- a heap of fruit: one bumpy sheet, a colour for every bump
function heap(w, d, h, hexes, x, y, z, seed, step = 0.075) {
  const nx = Math.max(3, Math.round(w / step)), nz = Math.max(3, Math.round(d / step)), g = new THREE.PlaneGeometry(w, d, nx * 2, nz * 2).rotateX(-PI / 2).toNonIndexed(), p = g.attributes.position, C = hexes.map(lin), c = new Float32Array(p.count * 3);
  const up = (a, b) => { const u = (a / w + 0.5) * nx, v = (b / d + 0.5) * nz; return h * (1 - (2 * a / w) ** 4 * 0.8) * (1 - (2 * b / d) ** 4 * 0.8) + Math.abs(Math.sin(u * PI) * Math.sin(v * PI)) * step * 0.55; };
  for (let i = 0; i < p.count; i += 3) { const a = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3, b = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3, iu = Math.floor((a / w + 0.5) * nx), iv = Math.floor((b / d + 0.5) * nz), q = C[Math.floor(hash(iu, iv, seed) * C.length) % C.length], s = 0.72 + 0.45 * hash(iv, seed, iu); for (let k = 0; k < 3; k++) c.set([q.r * s, q.g * s, q.b * s], (i + k) * 3); }
  for (let i = 0; i < p.count; i++) p.setY(i, up(p.getX(i), p.getZ(i)));
  g.computeVertexNormals(); paint(g, 0xffffff, 0.55); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g.translate(x, y, z);
}
const crate = (x, y, z, hexes, seed, tilt = 0.28) => { const out = [box(0.52, 0.02, 0.36, 0, 0.01, 0, 0xa67f50, 0.95), box(0.52, 0.13, 0.015, 0, 0.07, 0.18, 0xb08a58, 0.95), box(0.52, 0.13, 0.015, 0, 0.07, -0.18, 0xb08a58, 0.95), box(0.015, 0.13, 0.36, 0.26, 0.07, 0, 0xa67f50, 0.95), box(0.015, 0.13, 0.36, -0.26, 0.07, 0, 0xa67f50, 0.95), heap(0.5, 0.34, 0.07, hexes, 0, 0.09, 0, seed)]; return join(out).rotateX(tilt).translate(x, y, z); };
const GOODS = [[0xc8281c, 0xd83a24], [0x3f7a2f, 0x55903a], [0xb8302a, 0xd8a43a], [0x9a7448, 0xb08a58], [0xe8941c, 0xf0a83a], [0x4a1f4a, 0x5a2a5a], [0xe8c832, 0xd8b428], [0x2f6a2a, 0x4f8a3a], [0xf0ead8, 0xe0d8c0], [0xd85a1c, 0xe87a2c]];

// one trader's place; four of them stand in a row and make a market, each can be run over by itself
function bazaar(seed) {
  const T = [[0x2a6ab0, 0xe8ecf0], [0x2f8a4a, 0xf0efe6], [0xc8402a, 0xf0e6d0], [0x2456b8, 0xf2c200], [0x3a8a9a, 0xe8ecf0]], out = [], W = 2.35;
  {
    const x = 0, i = 0, [a, b] = pick(T, seed * 7.7 + i * 1.9), k = i * 13 + seed;
    out.push(box(W - 0.3, 0.05, 1.05, x, 0.62, 0.1, 0x8a6a44, 0.95), box(W - 0.28, 0.5, 0.02, x, 0.38, 0.62, a, 0.9)); for (const s of [-1, 1]) out.push(box(0.05, 0.6, 0.9, x + s * (W / 2 - 0.3), 0.3, 0.1, 0x6a4f34, 0.95));
    for (let q = 0; q < 6; q++) out.push(crate(x - 0.6 + (q % 3) * 0.6, q > 2 ? 0.80 : 0.68, q > 2 ? -0.16 : 0.32, GOODS[Math.floor(hash(q, k, 1) * GOODS.length)], k + q));
    for (let q = 0; q < 3; q++) out.push(crate(x - 0.6 + q * 0.62, 0.02, 0.98, GOODS[Math.floor(hash(q, k, 5) * GOODS.length)], k + q + 9, 0.12));
    out.push(box(0.26, 0.09, 0.22, x + 0.86, 0.71, -0.3, 0xdedede, 0.4), box(0.28, 0.015, 0.24, x + 0.86, 0.77, -0.3, 0xb8bcc0, 0.25, 0.8), box(0.5, 0.42, 0.36, x + 0.55, 0.21, -1.25, 0x9a7a50, 0.95), box(0.46, 0.38, 0.34, x + 0.52, 0.61, -1.27, 0xb09058, 0.95), ...stool(x - 0.35, -0.95, pick([0x9c3a2a, 0x3a5a7a, 0x4a7a4a], k)));
    // the tarpaulin sags between its poles, striped across
    const t = plane(W + 0.1, 3.0, 12, 8).toNonIndexed(); paint(t, a, 0.85); const c = t.attributes.color, p = t.attributes.position, B = lin(b);
    for (let v = 0; v < p.count; v += 3) if (Math.floor(((p.getX(v) + p.getX(v + 1) + p.getX(v + 2)) / 3 / W + 0.5) * 6) % 2) for (let w = 0; w < 3; w++) B.toArray(c.array, (v + w) * 3);
    for (let v = 0; v < p.count; v++) { const u = p.getX(v) / W * 2, w = p.getZ(v) / 1.5; p.setY(v, 2.32 + w * -0.17 - 0.13 * (1 - u * u) * (1 - w * w) - 0.02 * Math.sin(u * 7 + w * 5 + k)); } t.computeVertexNormals(); out.push(t.translate(x, 0, 0));
    const fr = plane(W, 0.2, 14, 1); fr.rotateX(PI / 2); paint(fr, b, 0.9); const fp = fr.attributes.position; for (let v = 0; v < fp.count; v++) if (fp.getY(v) < 0) fp.setY(v, -0.10 - 0.05 * Math.abs(Math.sin(fp.getX(v) * 9))); out.push(fr.translate(x, 2.07, 1.5));
    for (const s of [-1, 1]) for (const [z, h] of [[-1.46, 2.48], [1.46, 2.15]]) out.push(rod([x + s * W / 2, 0, z], [x + s * W / 2, h, z], 0.022, 0xb0b4b8, 0.4, 0.7));
    if (hash(k, 2, 2) < 0.6) for (let q = 0; q < 6; q++) { const a = x - 0.9 + q * 0.36, dry = q % 2; for (let j = 0; j < 5; j++) out.push(ball(dry ? 0.026 : 0.036, a + 0.022 * Math.sin(j * 2.4 + q), 1.62 + j * 0.062, 1.37 + 0.022 * Math.cos(j * 2.4 + q), dry ? 0xb8201a : 0xd8b07a, 0.6, dry ? 1.8 : 0.9, 5)); out.push(rod([a, 1.86, 1.37], [a, 2.12, 1.40], 0.004, 0xd8d0b8, 0.9, 0, 3)); }   // strings of peppers and onions
  }
  return join(out);
}

// ---- a wooden platform with rails, felt rugs and cushions, a low table laid for tea, a light roof over it
function tapchan(x0, ry, a, b) {
  const wd = 0x7a5232, out = [box(2.5, 0.08, 2.1, 0, 0.42, 0, wd, 0.8), box(2.4, 0.05, 2.0, 0, 0.485, 0, a, 1), box(2.0, 0.055, 1.6, 0, 0.487, 0, b, 1), box(1.6, 0.06, 1.2, 0, 0.489, 0, a, 1), box(0.95, 0.04, 0.62, 0, 0.76, 0, 0x8a5a34, 0.6), box(0.97, 0.012, 0.64, 0, 0.783, 0, 0xf0ece0, 0.8)];
  for (const [s, t] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) out.push(rod([s * 1.2, 0, t * 1.0], [s * 1.2, 2.3, t * 1.0], 0.045, wd, 0.8), box(0.05, 0.26, 0.05, s * 0.4, 0.62, t * 0.24, wd, 0.8));
  for (const y of [0.68, 0.92]) { out.push(rod([-1.2, y, -1], [1.2, y, -1], 0.025, wd, 0.8), rod([-1.2, y, -1], [-1.2, y, 1], 0.025, wd, 0.8), rod([1.2, y, -1], [1.2, y, 1], 0.025, wd, 0.8)); }
  for (let i = 0; i < 9; i++) { out.push(rod([-1.1 + i * 0.275, 0.68, -1], [-1.1 + i * 0.275, 0.92, -1], 0.014, wd, 0.8)); for (const s of [-1, 1]) if (i < 8) out.push(rod([s * 1.2, 0.68, -0.9 + i * 0.25], [s * 1.2, 0.92, -0.9 + i * 0.25], 0.014, wd, 0.8)); }
  const top = plane(2.9, 2.5, 6, 4); paint(top, 0xb09a68, 1); const p = top.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, 2.62 - Math.abs(p.getX(i)) * 0.24 + 0.02 * hash(i, 1, 1)); out.push(top, rod([-1.4, 2.6, 0], [1.4, 2.6, 0], 0.03, wd, 0.8));
  [[-0.75, -0.72, 0xb8281c], [0.0, -0.76, 0x2a5a9a], [0.75, -0.72, 0xd8a42a]].forEach(([x, z, c]) => out.push(ball(0.2, x, 0.66, z, c, 1, 0.75, 8)));
  out.push(ball(0.085, 0.1, 0.87, -0.05, 0xf2f2ee, 0.25, 0.9, 9), rod([0.17, 0.88, -0.05], [0.25, 0.93, -0.05], 0.012, 0xf2f2ee, 0.3), cyl(0.13, 0.15, 0.035, -0.22, 0.81, 0.05, 0xc98a3c, 0.8), cyl(0.10, 0.12, 0.03, -0.2, 0.84, 0.03, 0xb87830, 0.8));
  for (const [x, z] of [[0.3, 0.18], [-0.05, 0.2], [0.35, -0.2], [-0.36, -0.18]]) out.push(cyl(0.045, 0.028, 0.045, x, 0.81, z, 0xe8eef4, 0.25, 0, 8));
  out.push(heap(0.2, 0.14, 0.03, [0x5a2a5a, 0xc8281c, 0xe8941c], 0.02, 0.79, 0.12, 3, 0.05)); return join(out).applyMatrix4(M4().makeRotationY(ry).setPosition(x0, 0, 0));
}
function tea(seed) {
  const R = [[0x8a1f22, 0xd8b04a], [0x1f4a7a, 0xc8402a], [0x7a2a5a, 0xe0c070]], [a, b] = pick(R, seed), [c, d] = pick(R, seed + 5), out = [tapchan(-1.75, 0.06, a, b), tapchan(1.55, -0.05, c, d)];
  // the brazier with skewers and its table
  out.push(join([box(1.1, 0.2, 0.3, 0, 0.78, 0, 0x26221f, 0.8, 0.4), box(1.02, 0.02, 0.22, 0, 0.875, 0, 0xe8582c, 0.9, 1.25), ...[-0.5, 0.5].flatMap((x) => [-0.12, 0.12].map((z) => rod([x, 0, z], [x, 0.7, z], 0.015, 0x26221f, 0.7, 0.4))), ...Array.from({ length: 8 }, (_, i) => [rod([-0.46 + i * 0.13, 0.905, -0.28], [-0.46 + i * 0.13, 0.905, 0.3], 0.005, 0xb8bcc0, 0.3, 0.8, 4), box(0.045, 0.035, 0.26, -0.46 + i * 0.13, 0.91, 0, i % 3 ? 0x7a3a1c : 0x9a5a2a, 0.6)]).flat()]).rotateY(PI / 2).translate(4.0, 0, 0.1));
  out.push(box(0.6, 0.04, 1.2, 4.75, 0.78, 0.2, 0xd8d4c8, 0.5), box(0.5, 0.74, 1.0, 4.75, 0.38, 0.2, 0x8a6a44, 0.9), cyl(0.16, 0.16, 0.12, 4.75, 0.86, 0.5, 0xb8bcc0, 0.3, 0.7), box(0.3, 0.05, 0.4, 4.75, 0.82, -0.1, 0xc98a3c, 0.8));
  return join(out);
}
function samovar() { return [cyl(0.13, 0.10, 0.3, 0, 0.3, 0, 0xc89a3a, 0.2, 0.9), cyl(0.05, 0.05, 0.3, 0, 0.6, 0, 0xc89a3a, 0.25, 0.9), ball(0.13, 0, 0.44, 0, 0xc89a3a, 0.2, 0.6, 10), cyl(0.12, 0.15, 0.12, 0, 0.08, 0, 0x8a6a2a, 0.3, 0.8)]; }

function picnic(seed) {
  const [a, b] = pick([[0xc8281c, 0xf0ece0], [0x2a6ab0, 0xf0ece0], [0x2f7a3a, 0xf0e8c8]], seed), g = plane(2.3, 1.8, 16, 12).toNonIndexed(), p = g.attributes.position; paint(g, a, 1); const c = g.attributes.color, B = lin(b);
  for (let i = 0; i < p.count; i += 3) { const q = Math.floor(i / 6); if (((q % 16 >> 1) + (Math.floor(q / 16) >> 1)) % 2) for (let k = 0; k < 3; k++) B.toArray(c.array, (i + k) * 3); }
  for (let i = 0; i < p.count; i++) p.setY(i, 0.085 + 0.018 * Math.sin(p.getX(i) * 5 + seed) * Math.sin(p.getZ(i) * 6)); g.computeVertexNormals();
  const out = [g, tint(ball(0.19, 0.25, 0.24, 0.1, 0x3f7a30, 0.55, 0.95, 14), (o, x, y, z) => o.multiplyScalar(Math.sin(Math.atan2(x - 0.25, z - 0.1) * 9) > 0.1 ? 1.2 : 0.5)), cyl(0.15, 0.17, 0.05, -0.2, 0.12, -0.1, 0xc98a3c, 0.8), cyl(0.045, 0.045, 0.24, -0.05, 0.22, 0.25, 0x2a6a3a, 0.2), cyl(0.016, 0.03, 0.07, -0.05, 0.37, 0.25, 0x2a6a3a, 0.2), cyl(0.05, 0.05, 0.27, 0.55, 0.22, -0.3, 0xb8281c, 0.35, 0.3), cyl(0.04, 0.05, 0.06, 0.55, 0.38, -0.3, 0xd0d4d8, 0.3, 0.6)];
  out.push(box(0.4, 0.26, 0.26, 0.95, 0.2, 0.62, 0x2a5a9a, 0.7), box(0.42, 0.05, 0.28, 0.95, 0.35, 0.62, 0xf0f0ec, 0.6), heap(0.26, 0.2, 0.05, [0xc8281c, 0x3f7a2f, 0xe8c832], -0.5, 0.10, 0.2, seed, 0.06), tint(ball(0.11, -1.5, 0.17, 0.6, 0xf2f2ee, 0.6, 1, 10), (o, x, y, z) => { if (hash(Math.round(x * 16), Math.round(y * 16), Math.round(z * 16)) > 0.68) o.setHex(0x1b1c20); }));
  for (const [x, z] of [[-0.35, 0.05], [0.1, -0.25], [0.5, 0.35], [-0.55, -0.3]]) out.push(cyl(0.035, 0.028, 0.08, x, 0.14, z, 0xf4f4f0, 0.5, 0, 7));
  return join(out);
}

// ---- a yurt that sells kymyz: felt walls, a band of ornament, ropes, the crown on top, a carved door; a table under an umbrella
function yurt() {
  const R = 2.55, H = 1.55, out = [], N = 40, wall = paint(new THREE.CylinderGeometry(R, R, H, N, 8, true).translate(0, H / 2, 0).toNonIndexed(), 0xeae4d4, 1), prof = [[R + 0.06, H - 0.02], [R - 0.12, H + 0.22], [R * 0.76, H + 0.72], [R * 0.52, H + 1.10], [R * 0.30, H + 1.36], [0.42, H + 1.46]];
  const dome = paint(new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), N).toNonIndexed(), 0xefe9da, 1), red = lin(0x9a1f22), gold = lin(0xd8a83a), blue = lin(0x1f3f7a);
  const band = (g, y0, y1, n) => { const p = g.attributes.position, c = g.attributes.color; for (let i = 0; i < p.count; i += 3) { const x = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3, y = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3, z = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3; if (y < y0 || y > y1) continue; const u = (Math.atan2(x, z) / PI * n + 99) % 1, q = Math.abs(u - 0.5) * 2 < 0.5 ? gold : red; for (let k = 0; k < 3; k++) (g === dome ? red : q).toArray(c.array, (i + k) * 3); } };
  tint(wall, (o, x, y, z) => o.multiplyScalar(0.86 + 0.16 * hash(Math.round(x * 3), Math.round(y * 3), Math.round(z * 3)) - 0.18 * Math.max(0, 0.4 - y))); band(wall, 1.16, 1.55, 10); out.push(wall, dome);
  for (const y of [0.45, 0.85]) out.push(paint(new THREE.TorusGeometry(R + 0.015, 0.018, 4, N).rotateX(PI / 2).translate(0, y, 0), 0x8a7a5a, 1));
  for (let i = 0; i < 16; i++) { const a = i / 16 * 2 * PI, s = Math.sin(a), c = Math.cos(a); for (let k = 0; k < prof.length - 1; k++) out.push(rod([s * (prof[k][0] + 0.015), prof[k][1], c * (prof[k][0] + 0.015)], [s * (prof[k + 1][0] + 0.015), prof[k + 1][1], c * (prof[k + 1][0] + 0.015)], 0.013, i % 2 ? 0x9a1f22 : 0x8a7a5a, 1, 0, 4)); }
  out.push(paint(new THREE.TorusGeometry(0.42, 0.05, 6, 20).rotateX(PI / 2).translate(0, H + 1.47, 0), 0x9a1f22, 0.6)); for (let i = -1; i <= 1; i++) { out.push(paint(new THREE.TorusGeometry(0.42, 0.018, 4, 10, PI).translate(0, 0, i * 0.12).scale(1, 0.6, 1).translate(0, H + 1.47, 0), 0x9a1f22, 0.6), paint(new THREE.TorusGeometry(0.42, 0.018, 4, 10, PI).translate(0, 0, i * 0.12).rotateY(PI / 2).scale(1, 0.6, 1).translate(0, H + 1.47, 0), 0x9a1f22, 0.6)); }
  out.push(box(1.24, 1.92, 0.16, 0, 0.96, R - 0.03, 0x7a2a1c, 0.6), box(1.0, 1.72, 0.17, 0, 0.88, R - 0.01, 0x2a5a8a, 0.6)); for (const s of [-1, 1]) out.push(box(0.44, 1.62, 0.19, s * 0.24, 0.86, R - 0.01, 0xa8421c, 0.6), box(0.30, 0.6, 0.20, s * 0.24, 1.22, R - 0.01, 0xd8a83a, 0.6), box(0.20, 0.44, 0.21, s * 0.24, 1.22, R - 0.01, 0x9a1f22, 0.6), box(0.30, 0.5, 0.20, s * 0.24, 0.46, R - 0.01, 0xd8a83a, 0.6), box(0.2, 0.34, 0.21, s * 0.24, 0.46, R - 0.01, 0x1f3f7a, 0.6)); void blue;
  for (const s of [-1, 1]) out.push(rod([s * 0.95, 0, R + 0.2], [s * 0.95, 2.45, R + 0.2], 0.03, 0x7a5232, 0.8)); out.push(rod([-0.95, 2.42, R + 0.2], [0.95, 2.42, R + 0.2], 0.03, 0x7a5232, 0.8));
  // outside: a table with bowls and a leather churn, benches, an umbrella
  const T = [box(1.6, 0.05, 0.8, 0, 0.74, 0, 0x8a5a34, 0.7), box(1.62, 0.012, 0.82, 0, 0.772, 0, 0xc8281c, 0.9), ...[-0.65, 0.65].map((x) => box(0.08, 0.72, 0.6, x, 0.36, 0, 0x6a4628, 0.8)), ...[-0.75, 0.75].flatMap((z) => [box(1.5, 0.05, 0.3, 0, 0.43, z, 0x8a5a34, 0.8), box(0.07, 0.42, 0.26, -0.6, 0.21, z, 0x6a4628, 0.8), box(0.07, 0.42, 0.26, 0.6, 0.21, z, 0x6a4628, 0.8)]), umbrella(0, 0, 0xf4f1ea, 0xc8281c)];
  for (let i = 0; i < 6; i++) T.push(cyl(0.075, 0.04, 0.06, -0.55 + (i % 3) * 0.5, 0.81, i > 2 ? 0.2 : -0.2, i % 2 ? 0xf4f4ee : 0xb0783a, 0.35, 0, 10)); out.push(join(T).rotateY(0.25).translate(2.75, 0, 3.2));
  out.push(join([cyl(0.14, 0.26, 0.8, 0, 0.4, 0, 0x7a4a26, 0.7), cyl(0.07, 0.13, 0.2, 0, 0.88, 0, 0x6a3f20, 0.7), rod([0, 0.6, 0], [0.03, 1.4, 0], 0.02, 0xa67f50, 0.8), paint(new THREE.TorusGeometry(0.21, 0.02, 5, 14).rotateX(PI / 2).translate(0, 0.42, 0), 0xd8a83a, 0.7)]).translate(-1.45, 0, 3.0), join(samovar()).translate(1.35, 0, 2.95));
  return join(out);
}

function tyres(seed) {
  const hex = pick([0x2a5f9a, 0x3a7a5a, 0xa8502a], seed), L = 6, W = 2.4, H = 2.5, out = [], rib = (w, h, x, y, z, ry) => { const g = new THREE.PlaneGeometry(w, h, Math.round(w * 8), 3), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, (i % 4 < 2 ? 0.03 : -0.03)); const q = rusty(paint(g.toNonIndexed(), hex, 0.6, 0.3), 0.8); q.computeVertexNormals(); q.rotateY(ry); return q.translate(x, y, z); };
  out.push(rib(L, H, 0, H / 2 + 0.1, -W / 2, PI), rib(W, H, L / 2, H / 2 + 0.1, 0, PI / 2), rib(W, H, -L / 2, H / 2 + 0.1, 0, -PI / 2), rib(L * 0.42, H, -L * 0.29, H / 2 + 0.1, W / 2, 0), box(L, 0.08, W, 0, H + 0.1, 0, hex, 0.7, 0.2), box(L, 0.1, W, 0, 0.08, 0, 0x3a332c, 0.9), box(L * 0.58, 0.32, 0.05, L * 0.21, H - 0.05, W / 2, hex, 0.6, 0.3), box(L - 0.2, H - 0.2, 0.02, 0, H / 2, -W / 2 + 0.1, 0x5a5650, 0.9));
  for (const [x, z] of [[-L / 2, -W / 2], [L / 2, -W / 2], [-L / 2, W / 2], [L / 2, W / 2]]) out.push(box(0.12, H + 0.1, 0.12, x, H / 2 + 0.05, z, hex, 0.55, 0.3));
  for (let i = 0; i < 5; i++) for (let k = 0; k < 4 + Math.floor(3 * rnd(i, seed)); k++) out.push(tyre(-2.55 + i * 0.66 + 0.04 * rnd(k, i), 0.11 + k * 0.205, 1.62 + 0.05 * rnd(i, k)));   // stacks of old tyres
  for (let i = 0; i < 6; i++) out.push(tyre(0.1 + i * 0.27, 1.55, -0.85, false).rotateY(0)); for (let i = 0; i < 4; i++) out.push(tyre(3.55, 0.33, -0.7 + i * 0.26, false).translate(0, 0, 0));
  out.push(box(0.9, 0.35, 0.4, 1.0, 0.55, 0.2, 0xb8281c, 0.4, 0.3), cyl(0.2, 0.2, 0.9, 0, 0, 0, 0xb8281c, 0.4, 0.3).rotateZ(PI / 2).translate(1.0, 0.36, 0.2), cyl(0.36, 0.42, 0.7, 2.3, 0.5, 0, 0xd8a42a, 0.4, 0.3), cyl(0.33, 0.33, 0.05, 2.3, 0.88, 0, 0x8b8f92, 0.3, 0.8), tyre(2.3, 1.0, 0), box(0.5, 0.12, 0.25, 1.6, 0.08, 2.1, 0xc8281c, 0.4, 0.4), ball(0.06, 1.6, 2.35, 0.4, 0xfff2c8, 0.2));
  out.push(cyl(0.42, 0.42, 0.24, 0.9, 0.14, 2.3, 0x4a4e52, 0.4, 0.6), box(2.8, 0.66, 0.06, 0, 2.92, 1.21, 0x33302c, 0.6), rod([-1.2, 2.5, 1.2], [-1.2, 3.2, 1.2], 0.03, 0x33302c, 0.6), rod([1.2, 2.5, 1.2], [1.2, 3.2, 1.2], 0.03, 0x33302c, 0.6));
  return join(out);
}

// ---- strings of bulbs over the counters and tables: a sagging wire, bulbs that burn from dusk (metal 2 of vertexMat); the light itself is a street lamp's
const string = (a, b, n, sag = 0.12) => { const at = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t], w = [], q = []; for (let i = 0; i < n; i++) { w.push(rod(at(i / n), at((i + 1) / n), 0.006, 0x15161a, 0.8, 0, 3)); const p = at((i + 0.5) / n); w.push(cyl(0.014, 0.018, 0.045, p[0], p[1] - 0.02, p[2], 0x15161a, 0.8, 0, 5)); q.push(paint(new THREE.SphereGeometry(0.032, 6, 5).scale(1, 1.15, 1).translate(p[0], p[1] - 0.068, p[2]), 0xffc478, 0.2, 2)); } return [w, q]; };
const strings = (list) => { const w = [], q = []; for (const s of list) { const [a, b] = string(...s); w.push(...a); q.push(...b); } return [join(w), join(q)]; };
function yardWork(seed) {
  const out = [], pile = (r, h, hex, x, z) => { const n = new THREE.RingGeometry(0.01, r, 30, 9).rotateX(-PI / 2), p = n.attributes.position; for (let i = 0; i < p.count; i++) { const a = p.getX(i), b = p.getZ(i), q = Math.min(1, Math.hypot(a, b) / r); p.setY(i, Math.max(0.005, h * (1 - q) ** 1.15 * (1 + 0.25 * Math.sin(Math.atan2(a, b) * 3 + seed)) + 0.04 * (hash(Math.round(a * 9), 1, Math.round(b * 9)) - 0.5) * (1 - q))); } n.computeVertexNormals(); return tint(paint(n.toNonIndexed(), hex, 1), (o, a, b, c) => o.multiplyScalar(0.8 + 0.35 * hash(Math.round(a * 14), Math.round(b * 14), Math.round(c * 14)))).translate(x, 0, z); };
  out.push(pile(1.7, 1.05, 0xc9ad78, -2.6, -0.5), pile(1.3, 0.75, 0x8b8a86, 0.4, -1.1));
  const pallet = (x, z, hex, n, ry) => { const q = []; for (let i = 0; i < 5; i++) q.push(box(1.05, 0.03, 0.12, 0, 0.13, -0.42 + i * 0.21, 0x9a7a50, 0.95)); for (const a of [-0.45, 0, 0.45]) q.push(box(0.08, 0.1, 1.0, a, 0.06, 0, 0x8a6a44, 0.95)); for (let l = 0; l < n; l++) for (let i = 0; i < 4; i++) for (let k = 0; k < 4; k++) { if (l === n - 1 && hash(i, k, seed + x) < 0.35) continue; q.push(tint(box(0.25, 0.088, 0.24, -0.38 + i * 0.255, 0.19 + l * 0.092, -0.37 + k * 0.248, hex, 0.95), (o) => o.multiplyScalar(0.8 + 0.4 * hash(i * 3 + l, k, x)))); } return join(q).rotateY(ry).translate(x, 0, z); };
  out.push(pallet(2.6, -1.3, 0xa8502c, 7, 0.1), pallet(3.9, -1.2, 0xa8502c, 4, -0.15), pallet(3.4, 0.4, 0xb8b4a8, 5, 0.3));
  // the mixer, bags of cement, a barrow, reinforcement, cones
  out.push(join([paint(new THREE.SphereGeometry(0.46, 14, 10).scale(1, 1.15, 1).rotateX(0.7).translate(0, 1.02, 0), 0xd86a1c, 0.5, 0.2), paint(new THREE.CylinderGeometry(0.24, 0.40, 0.34, 14, 1, true).rotateX(0.7).translate(0, 1.38, 0.32), 0xd86a1c, 0.5, 0.2), rod([-0.5, 0.1, -0.4], [-0.5, 1.05, 0], 0.03, 0x3a3d40, 0.6, 0.4), rod([0.5, 0.1, -0.4], [0.5, 1.05, 0], 0.03, 0x3a3d40, 0.6, 0.4), rod([-0.5, 1.05, 0], [-0.5, 0, 0.5], 0.03, 0x3a3d40, 0.6, 0.4), rod([0.5, 1.05, 0], [0.5, 0, 0.5], 0.03, 0x3a3d40, 0.6, 0.4), box(0.3, 0.34, 0.3, 0.62, 0.75, -0.1, 0x3a3d40, 0.6), tyre(-0.58, 0.2, -0.4, false, 0.24).rotateY(0), paint(new THREE.TorusGeometry(0.47, 0.03, 5, 18).rotateX(PI / 2 + 0.7).translate(0, 1.04, 0), 0x26282a, 0.7)]).translate(1.4, 0, 1.1));
  for (let i = 0; i < 9; i++) out.push(paint(new THREE.BoxGeometry(0.58, 0.13, 0.36, 3, 2, 3), 0xb8b2a4, 0.95).translate(-0.6 + (i % 2) * 0.62, 0.08 + Math.floor(i / 2) * 0.125, 1.5 + 0.03 * rnd(i, 1)));
  for (let i = 0; i < 12; i++) out.push(rod([-4.3, 0.04 + 0.022 * (i % 3), 1.55 + i * 0.03], [-0.9 - 0.6 * rnd(i, 3), 0.04 + 0.022 * (i % 3), 1.7 + i * 0.035], 0.009, 0x7a4a30, 0.7, 0.4, 4));
  out.push(join([box(0.62, 0.3, 0.75, 0, 0.5, 0, 0x3f7a4c, 0.6, 0.2), box(0.56, 0.05, 0.68, 0, 0.63, 0, 0xb0a48c, 1), rod([-0.24, 0.45, -0.3], [-0.26, 0.6, -1.05], 0.018, 0x3a3d40, 0.5), rod([0.24, 0.45, -0.3], [0.26, 0.6, -1.05], 0.018, 0x3a3d40, 0.5), rod([-0.24, 0.42, -0.3], [-0.24, 0, -0.45], 0.018, 0x3a3d40, 0.5), rod([0.24, 0.42, -0.3], [0.24, 0, -0.45], 0.018, 0x3a3d40, 0.5), paint(new THREE.CylinderGeometry(0.19, 0.19, 0.08, 14).rotateZ(PI / 2).translate(0, 0.19, 0.42), 0x1b1c1f, 0.9)]).rotateY(0.9).translate(-0.7, 0, 0.5));
  for (const [x, z] of [[-4.2, 2.3], [-1.4, 2.5], [1.4, 2.6], [4.2, 2.3]]) out.push(cyl(0.03, 0.15, 0.62, x, 0.33, z, 0xe8561c, 0.7), cyl(0.075, 0.10, 0.13, x, 0.40, z, 0xf4f4f0, 0.6), box(0.36, 0.03, 0.36, x, 0.02, z, 0x26282a, 0.9));
  return join(out);
}

// goals of pipe on a trodden piece of ground
function pitch() {
  const X = 8.2, Z = 4.6, g = plane(X * 2 + 1.6, Z * 2 + 1.2, 60, 36).toNonIndexed(), p = g.attributes.position, out = [], keep = [], o = lin(0), col = [];
  // bare earth where they run most: before the goals and in the middle, with ragged edges
  for (let i = 0; i < p.count; i += 3) {
    const x = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3, z = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3, n = 0.5 * hash(Math.round(x * 1.1), 1, Math.round(z * 1.1)) + 0.5 * hash(Math.round(x * 3), 2, Math.round(z * 3));
    const w = Math.max(1 - Math.hypot((Math.abs(x) - X + 0.9) / 3.0, z / 2.6), 1 - Math.hypot(x / 6.8, z / 3.1)); if (w < 0.10 + n * 0.34) continue;
    for (let k = 0; k < 3; k++) { keep.push(p.getX(i + k), 0.014, p.getZ(i + k)); o.setHex(0x6f5c3e).multiplyScalar(0.86 + 0.28 * n).toArray(col, col.length); }
  }
  const e = new THREE.BufferGeometry(); e.setAttribute('position', new THREE.Float32BufferAttribute(keep, 3)); e.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(keep.length / 3 * 2), 2)); e.computeVertexNormals(); paint(e, 0xffffff, 1); e.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  for (const s of [-1, 1]) { for (const z of [-1.5, 1.5]) out.push(rod([s * X, 0, z], [s * X, 1.95, z], 0.045, 0xf0f0ec, 0.5, 0.2), rod([s * X, 1.95, z], [s * (X + 0.9), 0, z], 0.022, 0x8b8f92, 0.5, 0.4)); out.push(rod([s * X, 1.95, -1.5], [s * X, 1.95, 1.5], 0.045, 0xf0f0ec, 0.5, 0.2), rod([s * (X + 0.9), 0.03, -1.5], [s * (X + 0.9), 0.03, 1.5], 0.022, 0x8b8f92, 0.5, 0.4));
    for (let k = 0; k <= 10; k++) out.push(rod([s * X, 1.95, -1.5 + k * 0.3], [s * (X + 0.9), 0.02, -1.5 + k * 0.3], 0.004, 0xe0e0da, 0.9, 0, 3)); for (let k = 1; k < 7; k++) out.push(rod([s * (X + 0.9 * k / 7), 1.95 - 1.93 * k / 7, -1.5], [s * (X + 0.9 * k / 7), 1.95 - 1.93 * k / 7, 1.5], 0.004, 0xe0e0da, 0.9, 0, 3)); }
  return [join(out), e];
}

// name: half width, half depth, share on a big street, on a small one, by a walk; how near another of its kind may stand
const SETS = { bazaar: [5.1, 2.5, 22, 17, 1, 160], tyres: [3.9, 2.9, 16, 8, 0, 260], yurt: [3.7, 4.0, 14, 4, 5, 260], garage: [9.7, 3.3, 0, 26, 3, 90], work: [5.0, 2.9, 6, 14, 1, 170], tea_summer: [5.3, 2.4, 16, 12, 12, 150], pitch: [9.6, 5.6, 4, 12, 14, 240], picnic_summer: [1.7, 1.4, 0, 4, 44, 55], flock: [7.0, 5.2, 0, 0, 0, 420], ...PLACES };   // lots.json knows them by number: new ones go to the end
const STEP = 1.5;    // metres between the soundings across a street

// `baked`: the places found last time (web-assets/uptown/lots.json: kind, x, z, yaw, variant). Looking for them takes seconds, so the
// game only checks that they are still free; ?lots=new looks for them anew and leaves the list in window.__lots to be saved
export function lots(dr, F, mat, lists, baked, outer) {
  const t0 = performance.now(), { data: d, physics: ph, taken, path, paved, cross } = dr, posts = dr.posts, L = Object.fromEntries(Object.keys(SETS).map((k) => [k, []])), out = { smoke: [], games: [], sheep: [], lights: [], count: {} };
  const spot = (x, z, yaw, r, f) => [x + Math.cos(yaw) * r + Math.sin(yaw) * f, z - Math.sin(yaw) * r + Math.cos(yaw) * f];
  const free = (x, z, way) => !parade(x, z, 2) && !taken.any(x, z, 0.35) && !path.any(x, z, way) && paved(x, z) && !ph.resolveCircle(x, z, 0.5, SIDEWALK_Y).hit;
  // corners and sides first: most of the bad places fall there
  const clear = (x, z, yaw, w, dd, way) => {
    const nx = Math.ceil(w / 1.0), nz = Math.ceil(dd / 1.0), ok = (i, j) => free(...spot(x, z, yaw, w * i / nx, dd * j / nz), way);
    for (const i of [-nx, nx, 0]) for (const j of [-nz, nz, 0]) if (!ok(i, j)) return false;
    for (let i = -nx; i <= nx; i++) for (let j = -nz; j <= nz; j++) if (!ok(i, j)) return false; return true;
  };
  const claim = (x, z, yaw, w, dd) => { for (let a = -w; a <= w; a += 1.6) for (let b = -dd; b <= dd; b += 1.6) taken.add(...spot(x, z, yaw, a, b), 1.0); };
  const G = {}, near = (k, x, z, r) => { const g = G[k] ??= new Map(), i = Math.floor(x / r), j = Math.floor(z / r); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const q of g.get((i + a) * 10007 + j + b) || []) if ((q[0] - x) ** 2 + (q[1] - z) ** 2 < r * r) return true; return false; };
  const mark = (k, x, z, r) => { const g = G[k] ??= new Map(), key = Math.floor(x / r) * 10007 + Math.floor(z / r); if (!g.has(key)) g.set(key, []); g.get(key).push([x, z]); };
  const post = (x, z, yaw, r, f, turn, o) => { const [a, b] = spot(x, z, yaw, r, f); posts.push({ x: a, z: b, yaw: yaw + turn, kind: 'stand', still: true, must: 1, ...o }); };
  const solid = (x, z, yaw, r, f, w, dd, h) => ph.addBox(...spot(x, z, yaw, r, f), w, dd, yaw, h);
  const stalls = [[], [], [], [], []]; let level; const settled = (n, x, z, yaw, c) => { L[n].push([x, z, yaw, c]); claim(x, z, yaw, SETS[n][0], SETS[n][1]); crews[n](x, z, yaw, Math.floor(rnd(z, x) * 997), c); };
  const lamp = (x, z, yaw, r, f, y, intensity, color = 0xffb860, summer = 0) => { const [a, b] = spot(x, z, yaw, r, f); out.lights.push({ x: a, y: SIDEWALK_Y + y, z: b, color, intensity, small: 0.3, summer }); };
  const crews = {
    bazaar(x, z, yaw, s) { lamp(x, z, yaw, -2.4, 0.7, 1.95, 4); lamp(x, z, yaw, 2.4, 0.7, 1.95, 4); for (let i = 0; i < 4; i++) { const r = (i - 1.5) * 2.35, [a, b] = spot(x, z, yaw, r, 0); solid(x, z, yaw, r, 0.2, 2.2, 1.6, 1.1); stalls[Math.floor(rnd(a, b) * 5) % 5].push([a, b, yaw, 0, level]); post(x, z, yaw, r + 0.25, -0.85, 0, { seller: 1, act: 1, pose: rnd(s, i) < 0.5 ? 'talk' : null }); for (let k = 0; k < 2; k++) if (rnd(s + i, k + 3) < 0.72) post(x, z, yaw, r - 0.45 + k * 0.9, 1.65 + 0.35 * rnd(k, s + i), PI + (rnd(i, s + k) - 0.5) * 0.8, rnd(k, i + s) < 0.3 ? { act: 1, pose: 'talk' } : {}); } },
    garage(x, z, yaw, s, v) { solid(x, z, yaw, 0, 0, 18.8, 5.7, 2.4); const r = (out.open[v] - 2.5) * 3.13; lamp(x, z, yaw, r, 0.4, 1.9, 4, 0xffd9a0); post(x, z, yaw, r - 0.5, 3.5, 0.9, { act: 1, sex: 'm', pose: 'talk' }); post(x, z, yaw, r + 0.6, 3.9, -2.2, { act: 1, sex: 'm' }); },
    tea_summer(x, z, yaw, s) { lamp(x, z, yaw, -1.75, 0.5, 2.0, 4.5, 0xffb050, 1); lamp(x, z, yaw, 1.55, 0.5, 2.0, 4.5, 0xffb050, 1); lamp(x, z, yaw, 4.2, 0.9, 1.9, 2.5, 0xff8a40, 1); for (const c of [-1.75, 1.55]) { solid(x, z, yaw, c, 0, 2.6, 2.2, 0.9); [[-0.72, 0.15, PI / 2], [0.72, 0.1, -PI / 2], [0.05, -0.62, 0], [0.1, 0.72, PI]].forEach(([a, b, t], i) => { if (rnd(s + c, i) < 0.72) post(x, z, yaw, c + a, b, t + (rnd(i, s) - 0.5) * 0.3, { act: 1, pose: 'floor', y: SIDEWALK_Y + 0.50, summer: 1 }); }); } solid(x, z, yaw, 4.3, 0.1, 1.2, 1.3, 0.9); post(x, z, yaw, 3.45, 0.1, PI / 2, { act: 1, sex: 'm', pose: 'talk', summer: 1, seller: 1 }); const q = spot(x, z, yaw, 4.0, 0.1); out.smoke.push([q[0], SIDEWALK_Y + 0.95, q[1], 1, 1]); },
    picnic_summer(x, z, yaw, s) { [[-0.85, 0.1, PI / 2], [0.9, -0.15, -PI / 2], [0.1, 0.72, PI], [0.1, -0.75, 0]].forEach(([a, b, t], i) => { if (i < 2 || rnd(s, i) < 0.45) post(x, z, yaw, a, b, t + (rnd(i, s) - 0.5) * 0.5, { act: 1, pose: 'floor', y: SIDEWALK_Y + 0.08, summer: 1 }); }); },
    yurt(x, z, yaw, s) { lamp(x, z, yaw, 0.2, 2.9, 2.2, 5); lamp(x, z, yaw, 2.75, 2.5, 1.9, 3); const [a, b] = spot(x, z, yaw, 0, -0.7); ph.addCircle(a, b, 2.6, 3); solid(x, z, yaw, 2.75, 2.5, 1.7, 1.9, 0.9); post(x, z, yaw, -0.85, 2.7, 0.2, { act: 1, sex: 'f', pose: 'talk', seller: 1 }); const c = spot(x, z, yaw, 2.75, 2.5), t = yaw + 0.25; for (const [r, f, w] of [[-0.35, -0.75, 0], [0.4, -0.75, 0], [-0.3, 0.75, PI], [0.4, 0.75, PI]]) if (rnd(s + r, f) < 0.75) { const [e, g] = spot(c[0], c[1], t, r, f); posts.push({ x: e, z: g, yaw: t + w, kind: 'sit', must: 1 }); } post(x, z, yaw, 0.2, 3.3, PI - 0.4, {}); },
    tyres(x, z, yaw, s) { lamp(x, z, yaw, 0.3, 1.5, 2.6, 5, 0xfff0d8); solid(x, z, yaw, 0, -0.5, 6.2, 2.5, 2.7); solid(x, z, yaw, -1.2, 1.15, 3.4, 0.7, 1.2); post(x, z, yaw, 1.7, 1.5, 0.3, { act: 1, sex: 'm', pose: 'talk', seller: 1 }); if (rnd(s, 1) < 0.7) post(x, z, yaw, 2.3, 2.5, PI - 0.3, { act: 1, sex: 'm' }); },
    work(x, z, yaw, s) { const [a, b] = spot(x, z, yaw, -2.6, -0.5), [c, e] = spot(x, z, yaw, 0.4, -1.1); ph.addCircle(a, b, 1.2, 0.8); ph.addCircle(c, e, 0.9, 0.6); solid(x, z, yaw, 3.2, -0.6, 2.6, 2.4, 0.9); const v = { act: 1, sex: 'm', tint: 0xf0641a, dye: 0.92 }; post(x, z, yaw, 0.4, 0.6, 0.6, v); post(x, z, yaw, -0.1, 1.05 + 0.3, 2.6, { ...v, pose: 'talk' }); if (rnd(s, 4) < 0.6) post(x, z, yaw, 2.3, 1.4, -1.9, v); },
    flock(x, z, yaw, s) { out.sheep.push([x, z]); post(x, z, yaw, 5.6, -4.4 * (rnd(s, 1) < 0.5 ? 1 : -1), -PI / 2, { act: 1, sex: 'm', kalpak: 1 }); },
    pitch(x, z, yaw, s) { out.games.push(new Game(x, z, yaw, 8.0, 4.5, posts, s, 6)); for (let i = 0; i < 3; i++) if (rnd(s, i + 7) < 0.7) post(x, z, yaw, -3 + i * 2.6, 5.35, PI + (rnd(i, s) - 0.5) * 0.5, { act: 1, pose: i % 2 ? 'talk' : null }); },
  };
  Object.assign(crews, crewsOf({ post, solid, spot, lamp, posts, out }));
  const VAR = { flock: 1, bazaar: 1, garage: 3, tea_summer: 2, picnic_summer: 3, tyres: 2, work: 1, yurt: 1, pitch: 1, ...PVAR }, gar = [0, 1, 2].map((v) => garages(v * 3 + 1)); out.open = gar.map((g) => g[1]);
  const names = Object.keys(SETS), fits = (n, x, z) => n === 'sweep' || !onSquare(x, z);
  // tries what suits the place, from the street inwards; it looks at the street, sometimes at right angles to it
  const settle = (X, Z, rx, rz, col, reach, seed, way) => {
    // soundings straight away from the street: where the ground is free and for how long
    const n0 = Math.ceil(reach / STEP), run = new Float32Array(n0 + 1); let any = 0;
    let bad = 0, m = n0; for (let i = 0; i < n0; i++) { const o = 1.5 + i * STEP; if (free(X + rx * o, Z + rz * o, way)) { run[i] = 1; bad = 0; } else if (++bad > 3 && o > 7) { m = i; break; } }   // a house: what is behind it belongs to another street
    for (let i = m - 1; i >= 0; i--) { run[i] = run[i] ? run[i + 1] + STEP : 0; any = Math.max(any, run[i]); }
    if (any < 2.6) return null;
    const all = names.reduce((s, k) => s + SETS[k][col], 0), edge = col === 3 && (Z > 6100 || X < -1050 || X > 2750);   // sheep only where the city ends
    for (let t = edge ? -1 : 0; t < 3; t++) {
      let v = rnd(seed + t * 7.1, X * 0.31 + Z * 0.17) * all, k = 0; if (t < 0) k = names.indexOf('flock'); else while (k < names.length - 1 && (v -= SETS[names[k]][col]) > 0) k++;
      const n = names[k], [w, dd, , , , apart] = SETS[n]; if (!fits(n, X, Z) || (t >= 0 && !SETS[n][col]) || any < dd * 2 - STEP || near(n, X, Z, apart)) continue;
      for (const side of w > dd * 1.6 ? [0, 1] : [0]) for (let i = 0, got = 0; i < n0 && got < 3; i++) {
        const deep = side ? w : dd; if (run[i] < deep * 2 - STEP) continue; got++;
        const o = 1.5 + i * STEP + deep, x = X + rx * o, z = Z + rz * o, yaw = Math.atan2(-rx, -rz) + (side ? PI / 2 : 0); if (cross.any(x, z, w * 0.8) || !clear(x, z, yaw, w, dd, way)) continue;   // not at a bus stop, a crossing or somebody's door
        mark(n, x, z, apart); settled(n, +x.toFixed(1), +z.toFixed(1), +yaw.toFixed(2), Math.floor(rnd(x, z) * VAR[n]) % VAR[n]); return n;
      }
    }
    return null;
  };
  const laid = new Near(16); for (const [a, b, , k] of dr.yards || []) laid.add(a, b, k === 1 ? 13 : 6.5); const onYard = (x, z) => laid.any(x, z, 0);   // the yards may have been laid anew since the baking
  if (baked) for (const [k, x, z, yaw, c] of baked) { const n = names[k], [w, dd] = SETS[n]; if (n === 'picnic_summer') continue;      // nobody has a picnic by the road any more: people sit at the tables of the cafes (dressing.js)
    if (fits(n, x, z) && !onYard(x, z) && free(x, z, 0.3) && free(...spot(x, z, yaw, w * 0.9, dd * 0.9), 0.3) && free(...spot(x, z, yaw, -w * 0.9, -dd * 0.9), 0.3)) settled(n, x, z, yaw, c); }
  else (d.lanes || []).forEach((l, li) => {
    if (l.gorge || !l.pts || !/primary|secondary|tertiary|residential|living|unclassified/.test(l.hw)) return;
    const col = l.hw === 'primary' || l.hw === 'secondary' ? 2 : 3; let run = 0, s = 30 * rnd(li, 8), n = 0;
    for (let i = 1; i < l.pts.length; i++) {
      const [ax, az] = l.pts[i - 1], [bx, bz] = l.pts[i], len = Math.hypot(bx - ax, bz - az); if (len < 0.5) continue; const ux = (bx - ax) / len, uz = (bz - az) / len;
      for (; s < run + len; s += 26 * (0.7 + 0.6 * rnd(li, n))) { const X = ax + ux * (s - run), Z = az + uz * (s - run); n++; if (![1.7, 2.9, 4.1].some((o) => paved(X - uz * o, Z + ux * o))) continue; settle(X, Z, -uz, ux, col, 34, li + n, 0.6); }
      run += len;
    }
  });
  if (!baked) (d.ped_paths || []).forEach((l, li) => {
    if (l.low || l.quiet) return; let run = 0, s = 16 * rnd(li, 8), n = 0;
    for (let i = 1; i < l.length; i++) {
      const [ax, az] = l[i - 1], [bx, bz] = l[i], len = Math.hypot(bx - ax, bz - az); if (len < 0.5) continue; const ux = (bx - ax) / len, uz = (bz - az) / len;
      for (; s < run + len; s += 27 * (0.6 + 0.8 * rnd(li, n))) { const X = ax + ux * (s - run), Z = az + uz * (s - run), sd = rnd(X, Z) < 0.5 ? 1 : -1; n++; if (!settle(X, Z, -uz * sd, ux * sd, 4, 13, li * 3 + n, 0.8)) settle(X, Z, uz * sd, -ux * sd, 4, 13, li * 5 + n, 0.8); }
      run += len;
    }
  });
  if (!baked) window.__lots = JSON.stringify(names.flatMap((n, k) => L[n].map(([x, z, yaw, c]) => [k, x, z, yaw, c])));
  // the suburbs stand lower than the pavements of the city: whatever a place brings with it goes down with it
  if (dr.outer && OUTER) {
    const kinds = SUBURB(names), list = outer || (ANEW ? findOuter(dr.outer, ph, SETS, VAR, names) : []);
    if (ANEW) window.__outer = JSON.stringify(list);
    for (const [k, x, z, yaw, c] of list) {
      if (names[k] === 'picnic_summer') continue;      // none here either
      const from = [posts.length, out.lights.length, out.smoke.length], down = groundAt(z) - SIDEWALK_Y; level = groundAt(z);
      if (k === 99) { lists.bench.push([x, z, yaw, 0, level]); ph.addCircle(x, z, 0.5, 0.9); posts.push(...benchPosts(x, z, yaw)); }
      else if (kinds.has(k)) { L[names[k]].push([x, z, yaw, c, level]); crews[names[k]](x, z, yaw, Math.floor(rnd(z, x) * 997), c); }
      for (let i = from[0]; i < posts.length; i++) posts[i].y = (posts[i].y ?? SIDEWALK_Y) + down;
      for (let i = from[1]; i < out.lights.length; i++) out.lights[i].y += down;
      for (let i = from[2]; i < out.smoke.length; i++) out.smoke[i][1] += down;
    }
    out.count.outer = list.length; level = undefined;
  }
  const t1 = performance.now();
  const by = (n, v) => L[n].filter((q) => q[3] === v), two = (g, k = 0.25, extra = []) => [[{ geometry: g, material: mat }, ...extra], [{ geometry: lighter(g, k, 0.05, 0.3), material: mat }, ...extra]], sign = (k, ry = 0) => { const b = board(k, dr.shared); if (ry) b.geometry = b.geometry.clone().rotateY(ry); return [b]; };
  for (let v = 0; v < 3; v++) { F(`LT_iron${v}`, two(gar[v][0], 0.4), by('garage', v), 300, 60); F(`LT_rug${v}_summer`, two(picnic(v * 4 + 1), 0.4), by('picnic_summer', v), 130, 26); }
  // what is lit in the evening
  for (const q of (lists.terrace || []).flat()) lamp(q[0], q[1], q[2] || 0, 0, 0, 2.05, 2.4, 0xffc070, 1);   // under the umbrellas of the cafes
  const lit = (g, k, list, extra = []) => { const [w, q] = strings(list); return [[{ geometry: join([g, w, q]), material: mat }, ...extra], [{ geometry: join([lighter(g, k, 0.05, 0.3), q]), material: mat }, ...extra]]; };   // the bulbs are seen from afar too
  const row = (z, y, n) => [[[-2.95, y, z], [-0.55, y, z], n], [[0.35, y, z], [2.75, y, z], n]], ring = Array.from({ length: 12 }, (_, i) => { const p = (k) => { const a = -PI * 0.62 + k / 12 * PI * 1.24; return [Math.sin(a) * 2.64, 1.62, Math.cos(a) * 2.64]; }; return [p(i), p(i + 1), 2, 0.05]; });
  stalls.forEach((q, v) => F(`LT_stall${v}`, lit(bazaar(v * 5 + 2), 0.3, [[[-1.15, 2.08, 0.55], [1.15, 2.08, 0.55], 5, 0.07]]), q, 260, 42));
  for (let v = 0; v < 2; v++) { F(`LT_tea${v}_summer`, lit(tea(v * 3 + 1), 0.3, [...row(1.05, 2.28, 8), ...row(-1.0, 2.28, 6), [[2.75, 2.28, 1.05], [4.9, 2.0, 0.9], 5, 0.2]]), by('tea_summer', v), 220, 40); F(`LT_tyres${v}`, two(tyres(v), 0.35, sign('tyre')), by('tyres', v).map(([x, z, y, c, g]) => [...spot(x, z, y, 0, -0.5), y, c, g]), 260, 46); }
  { const [goals, earth] = pitch(); F('LT_pitch', [[{ geometry: goals, material: mat }]], L.pitch, 260, 80); F('LT_earth_summer', [[{ geometry: earth, material: mat }]], L.pitch, 170, 60); }
  F('LT_yurt', lit(yurt(), 0.45, [...ring, [[0.95, 2.44, 2.75], [2.75, 2.3, 3.2], 6, 0.12]], sign('kymyz')), L.yurt.map(([x, z, y, c, g]) => [...spot(x, z, y, 0, -0.7), y, c, g]), 300, 60); F('LT_work', two(yardWork(3), 0.35), L.work, 220, 36);

  showPlaces({ F, two, by, L, sign, spot });

  // ---- the yards: teams on the boarded pitches, old men in the summer-houses, women at the lines, parents by the slides
  (dr.yards || []).forEach(([x, z, yaw, k], n) => {
    const s = n * 1.37;
    if (k === 1) { if (rnd(n, 1) < 0.8) { out.games.push(new Game(x, z, yaw, 10.4, 5.5, posts, n, 8)); for (let i = 0; i < 4; i++) if (rnd(n, i + 5) < 0.6) post(x, z, yaw, -4 + i * 2.4, 6.7, PI, { act: 1, pose: i % 2 ? 'talk' : null }); } }
    else if (k === 3) { if (rnd(s, 9) < 0.6) lamp(x, z, yaw, 0, 0, 2.1, 3.5); if (rnd(n, 2) < 0.75) for (let i = 1; i < 6; i++) if (rnd(s, i) < 0.62) { const a = (i + 0.5) / 6 * 2 * PI, r = 1.42; posts.push({ x: spot(x, z, yaw, Math.sin(a) * r, Math.cos(a) * r)[0], z: spot(x, z, yaw, Math.sin(a) * r, Math.cos(a) * r)[1], yaw: yaw + a + PI, kind: 'sit', y: SIDEWALK_Y + 0.05, must: 1 }); } }
    else if (k === 2) { if (rnd(n, 3) < 0.3) post(x, z, yaw, -1.2 + rnd(n, 4) * 2.4, -1.4, 0, { act: 1, sex: 'f', pose: 'talk' }); }
    else if (k === 0) { for (let i = 0; i < 4; i++) if (rnd(n, i + 6) < 0.55) post(x, z, yaw, -2.6 + i * 1.7, 4.0 + 0.3 * rnd(i, n), PI + (i % 2 ? 0.8 : -0.8), { act: 1, pose: i % 2 ? 'talk' : null }); }
  });
  lists.stall[1].forEach(([x, z, yaw]) => { const q = spot(x, z, yaw, -0.4, 0.3); out.smoke.push([q[0], 2.5, q[1], 0.8, 0]); });
  // every third of those who just stand looks at a telephone
  for (const q of posts) if (q.act && !q.pose && !q.seller && !q.step && !q.kalpak && rnd(q.x * 1.3, q.z * 0.7) < 0.36) q.pose = 'phone';
  for (const k of names) out.count[k] = L[k].length; out.count.games = out.games.length; out.places = L; dr.stats.lots = out.count; dr.stats.lotsMs = [Math.round(t1 - t0), Math.round(performance.now() - t1)];
  return out;
}
