import * as THREE from 'three';
import { SIDEWALK_Y } from './config.js';
import { hangBrands } from './sovietHouses.js';

// Signs of the brands of Bishkek: boxes over the shop fronts, projecting signs, 6 x 3 m billboards on a leg, fuel price
// boards and light boxes at the stops. Places: scripts/brands.py; artwork: tools/brands/. One mesh per material.
const URL_ROOT = '/web-assets/uptown/', CELL = 100;            // CELL: sign cells from here on are drawn by this file

export async function loadBrands() {
  try { const [d, uv, gaps] = await Promise.all(['brands.json', 'brands_uv.json', 'fronts_gaps.json'].map((f) => fetch(URL_ROOT + f).then((r) => { if (!r.ok) throw new Error(`${f}: HTTP ${r.status}`); return r.json(); }))); return { ...d, uv, gaps }; } catch (e) { console.warn('brands', e); return null; }
}

// before the houses are built: a brand takes the place of the small signs under it, and its house leaves room for it
export function prepareBrands(d, br) {
  if (!br) return;
  hangBrands(br.signs.filter((s) => !s.off));
  const tiles = Object.values(d.tiles).filter((t) => t.signs?.length), grid = new Map(), key = (x, z) => Math.floor(x / 20) * 4099 + Math.floor(z / 20);
  for (const s of br.signs) if (!s.off) for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const k = key(s[1] + a * 20, s[2] + b * 20); (grid.get(k) ?? grid.set(k, []).get(k)).push(s); }
  for (const t of tiles) t.signs = t.signs.filter(([x, z, nx, nz, w]) => !(grid.get(key(x, z)) || []).some((s) => nx * s[3] + nz * s[4] > 0.7 && Math.hypot(x - s[1], z - s[2]) < (w + s[5]) / 2 + 0.5));
  for (const s of br.signs) {
    if (s.off || s[2] < 294) continue;
    let best = null, bd = 1e9; for (const t of tiles) for (const q of t.signs.slice(0, 1)) { const e = Math.hypot(q[0] - s[1], q[1] - s[2]); if (e < bd) { bd = e; best = t; } }
    best?.signs.push([s[1], s[2], s[3], s[4], s[5], CELL]);
  }
  const front = br.boards.map(([, x, z, a]) => [x, z, Math.sin(a), Math.cos(a)]);
  const free = (x, z, r) => !front.some(([bx, bz, nx, nz]) => { const dx = x - bx, dz = z - bz; if (Math.abs(dx) > 26 || Math.abs(dz) > 26) return false; const f = dx * nx + dz * nz, s = dx * nz - dz * nx; return Math.abs(f) < 24 && Math.abs(s) < r + Math.abs(f) * 0.05; });
  const poles = [...br.fuel, ...br.posters], open = (x, z, r) => !poles.some((p) => Math.abs(p[1] - x) < r && Math.abs(p[2] - z) < r);
  d.trees = d.trees.filter(([x, z]) => free(x, z, 4.6) && open(x, z, 2.6));
  d.lamps = d.lamps.filter(([x, z]) => !front.some((b) => Math.hypot(b[0] - x, b[1] - z) < 4));
  d.fences = d.fences.filter((f) => { const x = (f[0] + f[2]) / 2, z = (f[1] + f[3]) / 2; return open(x, z, 3) && !front.some((b) => Math.hypot(b[0] - x, b[1] - z) < 3); });
  d.parked = d.parked.filter(([x, z]) => open(x, z, 3) && !front.some((b) => Math.hypot(b[0] - x, b[1] - z) < 4));
}

class Buf {
  constructor() { this.p = []; this.n = []; this.t = []; this.i = []; }
  // four corners counter-clockwise seen from outside, starting at the lower left
  quad(P, n, uv = [0, 0, 1, 1]) { const o = this.p.length / 3, [a, b, c, d] = uv; for (const q of P) this.p.push(...q); for (let k = 0; k < 4; k++) this.n.push(...n); this.t.push(a, b, c, b, c, d, a, d); this.i.push(o, o + 1, o + 2, o, o + 2, o + 3); }
  mesh(m, name, root, cast) { if (!this.i.length) return null; const g = new THREE.BufferGeometry(); for (const [k, v, s] of [['position', this.p, 3], ['normal', this.n, 3], ['uv', this.t, 2]]) g.setAttribute(k, new THREE.Float32BufferAttribute(v, s)); g.setIndex(this.i); const q = new THREE.Mesh(g, m); q.name = name; q.castShadow = Boolean(cast); q.receiveShadow = true; q.matrixAutoUpdate = false; root.add(q); return q; }
}
// a box in a frame that looks along (nx, nz): c centre, w across, h up, d deep; which faces get a picture
function box(buf, x, y, z, nx, nz, w, h, d, pic, front, back) {
  const rx = nz, rz = -nx, at = (a, b, c) => [x + rx * a * w / 2 + nx * c * d / 2, y + b * h / 2, z + rz * a * w / 2 + nz * c * d / 2];
  (front ? pic : buf).quad([at(-1, -1, 1), at(1, -1, 1), at(1, 1, 1), at(-1, 1, 1)], [nx, 0, nz], front);
  (back ? pic : buf).quad([at(1, -1, -1), at(-1, -1, -1), at(-1, 1, -1), at(1, 1, -1)], [-nx, 0, -nz], back);
  buf.quad([at(1, -1, 1), at(1, -1, -1), at(1, 1, -1), at(1, 1, 1)], [rx, 0, rz]); buf.quad([at(-1, -1, -1), at(-1, -1, 1), at(-1, 1, 1), at(-1, 1, -1)], [-rx, 0, -rz]);
  buf.quad([at(-1, 1, 1), at(1, 1, 1), at(1, 1, -1), at(-1, 1, -1)], [0, 1, 0]); buf.quad([at(-1, -1, -1), at(1, -1, -1), at(1, -1, 1), at(-1, -1, 1)], [0, -1, 0]);
}
function pole(buf, x, z, r, y0, y1, n = 10) { for (let i = 0; i < n; i++) { const a = (i * 2 * Math.PI) / n, b = ((i + 1) * 2 * Math.PI) / n, m = (a + b) / 2, A = [Math.sin(a) * r, Math.cos(a) * r], B = [Math.sin(b) * r, Math.cos(b) * r]; buf.quad([[x + A[0], y0, z + A[1]], [x + B[0], y0, z + B[1]], [x + B[0], y1, z + B[1]], [x + A[0], y1, z + A[1]]], [Math.sin(m), 0, Math.cos(m)]); } }

export async function buildBrands(up, br) {
  if (!br) return;
  const root = new THREE.Group(), { physics, shared, maxAniso } = up.b, L = new THREE.TextureLoader(); root.name = 'Brands'; up.root.add(root);
  const tex = await Promise.all(['brands.webp', 'shops.webp'].map((f) => L.loadAsync(URL_ROOT + f)));
  for (const t of tex) { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxAniso || 8; }
  // glow: a light box shines through its whole face, a billboard only gets the light of its lamps
  const lit = (map, k, day = 0) => { const m = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: day, roughness: 0.42 }); m.onBeforeRender = () => { m.emissiveIntensity = day + shared.uNight.value * k; }; return m; };
  const B = { sign: new Buf(), board: new Buf(), stand: new Buf(), side: new Buf(), steel: new Buf(), base: new Buf(), lamp: new Buf() }, uv = (k) => br.uv[k].slice(1, 5);
  const on = (s) => !s.off && !up.b._nearLandmark?.(s[1], s[2]);        // off: a hand-made shop stands there (shops.js)
  up.b.stats.brands = br.signs.filter(on).length;
  for (const s of br.signs) if (on(s)) { const [k, x, z, nx, nz, w, h, y] = s; const d = 0.2 + (s.out || 0), c = 0.02 + d / 2; box(B.side, x + nx * c, y, z + nz * c, nx, nz, w, h, d, B.sign, uv(k)); }
  for (const [k, x, z, nx, nz, y, n] of br.blades) {
    if (!on(br.signs[n])) continue;
    const s = 0.72, c = 0.18 + s / 2 + (br.signs[n].out || 0);                                              // seen along the street: stands across the wall
    box(B.side, x + nx * c, y, z + nz * c, nz, -nx, s, s, 0.14, B.sign, uv(`blade_${k}`), uv(`blade_${k}`));
    for (const q of [-0.22, 0.22]) box(B.steel, x + nx * 0.09, y + q, z + nz * 0.09, nx, nz, 0.04, 0.04, 0.2);
  }
  for (const [k, x, z, a, k2] of br.boards) {
    const nx = Math.sin(a), nz = Math.cos(a), rx = nz, rz = -nx, y0 = 4.35, h = 3, w = 6;
    box(B.base, x, 0.28, z, nx, nz, 1.3, 0.56, 1.3); pole(B.steel, x, z, 0.17, 0.3, y0 + 0.2, 12);
    box(B.steel, x, y0 + h / 2, z, nx, nz, w + 0.24, h + 0.24, 0.34); box(B.steel, x, y0 - 0.2, z, nx, nz, w * 0.8, 0.14, 0.16);
    box(B.steel, x, y0 + h / 2, z, nx, nz, w - 0.02, h - 0.02, 0.36, B.board, uv(`board_${k}`), uv(`board_${k2}`));
    for (const s of [-1.9, 0, 1.9]) for (const f of [-1, 1]) { const X = x + rx * s, Z = z + rz * s; box(B.steel, X + nx * f * 0.52, y0 + h + 0.16, Z + nz * f * 0.52, nx, nz, 0.04, 0.04, 0.8); box(B.lamp, X + nx * f * 0.92, y0 + h + 0.12, Z + nz * f * 0.92, nx, nz, 0.34, 0.09, 0.2); }
    physics.addCircle(x, z, 0.62, 4);
  }
  for (const [k, x, z, a] of br.fuel) { const nx = Math.sin(a), nz = Math.cos(a), u = uv(`fuel_${k}`); box(B.base, x, 0.2, z, nx, nz, 2.3, 0.4, 0.7); box(B.side, x, 2.55, z, nx, nz, 2.1, 4.3, 0.34); box(B.side, x, 2.6, z, nx, nz, 2.0, 4.0, 0.36, B.stand, u, u); physics.addBox(x, z, 2.1, 0.5, a, 4.7); }
  for (const [k, x, z, a] of br.posters) { const nx = Math.sin(a), nz = Math.cos(a), u = uv(`poster_${k}`); box(B.steel, x, SIDEWALK_Y + 0.3, z, nx, nz, 1.0, 0.6, 0.12); box(B.steel, x, 1.68, z, nx, nz, 1.36, 2.0, 0.2); box(B.steel, x, 1.68, z, nx, nz, 1.2, 1.8, 0.22, B.stand, u, u); physics.addBox(x, z, 1.36, 0.24, a, 2.7); }
  const metal = (c, r = 0.55, m = 0.4) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m }), lamp = new THREE.MeshStandardMaterial({ color: 0x6a6d70, emissive: 0xfff0d0, emissiveIntensity: 0 });
  lamp.onBeforeRender = () => { lamp.emissiveIntensity = shared.uNight.value * 2.2; };
  B.sign.mesh(lit(tex[0], 0.85), 'BrandSigns', root); B.board.mesh(lit(tex[0], 0.6), 'Billboards', root); B.stand.mesh(lit(tex[1], 0.9), 'BrandStands', root);
  B.side.mesh(metal(0x3b3d41), 'BrandSides', root); B.steel.mesh(metal(0x74787c), 'BrandSteel', root, true); B.base.mesh(metal(0xa9a59c, 0.95, 0), 'BrandBases', root, true); B.lamp.mesh(lamp, 'BrandLamps', root);
  return tex[1];
}
