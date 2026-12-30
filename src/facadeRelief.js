import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Field } from './field.js';
import { MARGIN, BAY, WIN_SIZE } from './config.js';

// What catches the light on a wall. The facade shader paints cornices, plinths and window sills; here they stand out
// of the wall for real, so that the sun draws a line of shadow under each of them.
//   bands: cornice, string course, plinth. Same buffer and material as the wall, no extra draw calls.
//   kits:  window sills and surrounds, air conditioners with a fan and a hose, vents of the cellar, yellow gas pipes.

const AWN = [[0.42, 0.05, 0.04], [0.04, 0.17, 0.10], [0.05, 0.10, 0.28], [0.48, 0.22, 0.04], [0.22, 0.05, 0.09]];
const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

// a corner pushed out so that the bands of two walls meet in a mitre
function mitres(ring) {
  const N = ring.map((p, i) => { const q = ring[(i + 1) % ring.length], x = q[0] - p[0], z = q[1] - p[1], l = Math.hypot(x, z) || 1; return [z / l, -x / l]; });
  return ring.map((p, i) => { const a = N[(i + N.length - 1) % N.length], b = N[i], d = 1 + a[0] * b[0] + a[1] * b[1]; return d < 0.35 ? b : [(a[0] + b[0]) / d, (a[1] + b[1]) / d]; });
}

// ya..yb above the base, out metres from the wall
function band(mb, ring, M, base, ya, yb, out, seed, col, cu, topCap = true) {
  for (let k = 0; k < ring.length; k++) {
    const j = (k + 1) % ring.length, p = ring[k], q = ring[j], dx = q[0] - p[0], dz = q[1] - p[1], L = Math.hypot(dx, dz);
    if (L < 0.3) continue;
    const t = [dx / L, 0, dz / L], n = [dz / L, 0, -dx / L], y0 = base + ya, y1 = base + yb, uv2 = [L, seed];
    const A = [p[0] + M[k][0] * out, p[1] + M[k][1] * out], B = [q[0] + M[j][0] * out, q[1] + M[j][1] * out];
    mb.quad([A[0], y0, A[1]], [B[0], y0, B[1]], [B[0], y1, B[1]], [A[0], y1, A[1]], n, t, [0, ya], [L, ya], [L, yb], [0, yb], uv2, col, cu);
    mb.quad([p[0], y0, p[1]], [q[0], y0, q[1]], [B[0], y0, B[1]], [A[0], y0, A[1]], [0, -1, 0], t, [0, ya], [L, ya], [L, ya], [0, ya], uv2, col, cu);
    if (topCap) mb.quad([A[0], y1, A[1]], [B[0], y1, B[1]], [q[0], y1, q[1]], [p[0], y1, p[1]], [0, 1, 0], t, [0, yb - 0.02], [L, yb - 0.02], [L, yb - 0.02], [0, yb - 0.02], uv2, col, cu);
  }
}

export function wallBands(mb, ring, base, top, fh, plinth, tid, shops, seed, col, cu) {
  const H = top - base; if (H < 3 || ring.length < 3) return;
  const M = mitres(ring), b = (a, c, o, cap) => band(mb, ring, M, base, a, c, o, seed, col, cu, cap), old = tid === 1 || tid === 8;
  if (plinth > 0.15) b(0, plinth, 0.05);
  if (old) { b(H - 0.80, H - 0.62, 0.12, false); b(H - 0.62, H - 0.30, 0.24, false); b(H - 0.30, H, 0.38); }
  else if (tid === 2 || tid === 6) { b(H - 0.42, H - 0.20, 0.09, false); b(H - 0.20, H, 0.20); }
  else b(H - 0.26, H, tid === 3 ? 0.08 : 0.14);
  if (old && !shops && H > plinth + fh * 1.6) b(plinth + fh * 0.92, plinth + fh, 0.09);
}

const box = (w, h, d, x, y, z, c) => { const g = new THREE.BoxGeometry(w, h, d).translate(x, y, z); return paint(g, c); };
function paint(g, c) { const k = new THREE.Color(c), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([k.r, k.g, k.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; }
const join = (list) => { const g = mergeGeometries(list.map((q) => { const r = q.index ? q.toNonIndexed() : q; r.deleteAttribute('uv'); return r; })); g.computeBoundingSphere(); return g; };

// unit window: x across -0.5..0.5, y 0..1 from the sill up, z out of the wall in metres
function windowKit(tid, w, h) {
  const u = 1 / w, v = 1 / h, trim = 0xffffff, tin = 0xb9bcbd, a = [];
  a.push(box(1 + 0.10 * u, 0.035 * v, 0.17, 0, -0.02 * v, 0.055, tin), box(1 + 0.10 * u, 0.05 * v, 0.012, 0, -0.05 * v, 0.136, tin));   // tin sill with a drip edge
  if (tid === 1 || tid === 8) {
    a.push(box(0.13 * u, 1 + 0.10 * v, 0.07, -0.5 - 0.065 * u, 0.5, 0.03, trim), box(0.13 * u, 1 + 0.10 * v, 0.07, 0.5 + 0.065 * u, 0.5, 0.03, trim));
    a.push(box(1 + 0.42 * u, 0.16 * v, 0.09, 0, 1 + 0.10 * v, 0.04, trim), box(1 + 0.56 * u, 0.06 * v, 0.18, 0, 1 + 0.21 * v, 0.085, trim));   // lintel with a little cornice
    a.push(box(0.18 * u, 0.26 * v, 0.13, 0, 1 + 0.11 * v, 0.06, trim));   // keystone
    a.push(box(1 + 0.30 * u, 0.09 * v, 0.10, 0, -0.085 * v, 0.045, trim));
  } else if (tid === 6 || tid === 7) a.push(box(1 + 0.24 * u, 0.12 * v, 0.06, 0, 1 + 0.07 * v, 0.025, trim));
  return join(a);
}

export function acGeometry() {   // same body as before (0.80 x 0.56 x 0.30), now with a fan, louvres, brackets and a hose
  const W = 0xdcdcd6, D = 0x24272a, a = [box(0.80, 0.56, 0.28, 0, 0, 0, W), box(0.82, 0.03, 0.31, 0, 0.285, 0, 0xc9c9c2)];
  const ring = paint(new THREE.TorusGeometry(0.205, 0.018, 5, 18).translate(-0.13, 0, 0.145), 0xc4c5c1), hole = paint(new THREE.CircleGeometry(0.2, 18).translate(-0.13, 0, 0.1425), D), hub = paint(new THREE.CircleGeometry(0.05, 10).translate(-0.13, 0, 0.15), 0x8d8f8e);
  a.push(ring, hole, hub);
  for (let i = 0; i < 5; i++) { const f = paint(new THREE.PlaneGeometry(0.15, 0.055).translate(0.11, 0, 0).rotateX(0.0).rotateZ(i * 1.2566), 0x4b4f52); f.translate(-0.13, 0, 0.146); a.push(f); }
  for (let i = -2; i <= 2; i++) a.push(box(0.40, 0.008, 0.012, -0.13, i * 0.07, 0.152, 0xb6b8b5));
  for (let i = 0; i < 6; i++) a.push(box(0.16, 0.014, 0.01, 0.27, -0.16 + i * 0.05, 0.145, 0x9b9d9b));
  for (const x of [-0.28, 0.28]) a.push(box(0.035, 0.035, 0.40, x, -0.30, -0.03, 0x6b6d6e), box(0.03, 0.30, 0.03, x, -0.44, -0.20, 0x6b6d6e));
  a.push(box(0.028, 0.95, 0.028, 0.44, -0.55, -0.16, 0xd8d6cc), box(0.05, 0.04, 0.10, 0.43, -0.08, -0.10, 0xd8d6cc));   // hose down the wall
  return join(a);
}
export const paintedMaterial = (o) => new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.6, ...o });

export class WallKits {
  constructor() { this.win = new Map(); this.vents = []; this.pipe = []; this.shop = []; this.awn = { m: [], c: [] }; }

  add(ring, base, top, fh, plinth, tid, shops, seed, rgb, taken) {
    const H = top - base, ws = WIN_SIZE[tid], levels = Math.max(1, Math.floor((H - plinth) / fh + 0.05)), sill = (1 - ws[1]) * 0.55;
    const gas = !shops && [1, 2, 3, 6].includes(tid) && H < 20 && hash(seed, 7) < 0.6;
    ring.forEach((p, k) => {
      const q = ring[(k + 1) % ring.length], dx = q[0] - p[0], dz = q[1] - p[1], L = Math.hypot(dx, dz), use = L - 2 * MARGIN; if (use <= 1.2) return;
      const t = [dx / L, dz / L], n = [dz / L, -dx / L], nb = Math.max(1, Math.floor(use / BAY[tid] + 0.5)), bw = use / nb, w = ws[0] * bw, h = ws[1] * fh;
      const at = (u, y, o) => [p[0] + t[0] * u + n[0] * o, base + y, p[1] + t[1] * u + n[1] * o];
      for (let i = 0; i < nb; i++) {
        const u = MARGIN + (i + 0.5) * bw;
        for (let f = shops ? 1 : 0; f < levels; f++) {
          const y = plinth + f * fh + sill * fh; if (y + h > H - 0.2 || taken(k, i, f, L)) continue;
          let s = this.win.get(tid); if (!s) this.win.set(tid, s = { m: [], c: [] });
          const c = at(u, y, 0); s.m.push(-t[0] * w, 0, -t[1] * w, 0, 0, h, 0, 0, n[0], 0, n[1], 0, c[0], c[1], c[2], 1);
          s.c.push(...rgb.map((v) => Math.min(1, Math.pow(v, 2.2) * 0.55 + 0.30)));
        }
        if (plinth > 0.45 && !shops && i % 2 === 0) { const c = at(u + bw * 0.5 * (hash(seed, i + k) < 0.5 ? 0 : 0.6), plinth * 0.55, 0.055); this.vents.push(-t[0], 0, -t[1], 0, 0, 1, 0, 0, n[0], 0, n[1], 0, c[0], c[1], c[2], 1); }
      }
      if (shops) {   // aluminium frames of the shop windows, an awning over every third or so (the opening is 0.07..0.93 of a bay, see f_layout)
        const top3 = 0.35 + (plinth + fh - 0.35) * 0.70, g = Math.floor(hash(seed, k + 40) * AWN.length);
        for (let i = 0; i < nb; i++) {
          const u = MARGIN + (i + 0.5) * bw, c = at(u, 0.35, 0);
          this.shop.push(-t[0] * bw * 0.86, 0, -t[1] * bw * 0.86, 0, 0, top3 - 0.35, 0, 0, n[0], 0, n[1], 0, c[0], c[1], c[2], 1);
          if (L > 7 && hash(seed * 3 + Math.floor(i / 3), k + 9) < 0.36) { const e = at(u, top3 + 0.03, 0.02); this.awn.m.push(-t[0] * bw * 0.98, 0, -t[1] * bw * 0.98, 0, 0, 1, 0, 0, n[0], 0, n[1], 0, e[0], e[1], e[2], 1); this.awn.c.push(...AWN[(g + Math.floor(i / 3)) % AWN.length]); }
        }
      }
      if (gas && L > 9 && plinth + fh * 0.9 < H - 0.6) {   // the gas main runs above the ground floor windows, a riser every few flats
        const y = plinth + fh * 0.885, run = (a, b) => this.pipe.push([a, b]);
        run(at(0.25, y, 0.14), at(L - 0.25, y, 0.14));
        for (let u = MARGIN + bw * 2; u < L - 1; u += bw * 4) if (levels > 1) run(at(u, y, 0.14), at(u, Math.min(H - 1.2, plinth + (levels - 0.3) * fh), 0.14));
        run(at(0.25, 0.1, 0.14), at(0.25, y, 0.14));
      }
    });
  }

  build(holder, sets) {
    const mat = paintedMaterial({ roughness: 0.75 });
    for (const [tid, s] of this.win) sets.push(new Field(holder, 'WinKit' + tid, new Float32Array(s.m), [{ parts: [{ geometry: windowKit(tid, WIN_SIZE[tid][0] * BAY[tid], WIN_SIZE[tid][1] * 3), material: mat }], maxDist: 130, castShadow: true }], { colors: new Float32Array(s.c), tintAll: true, step: 8 }));
    if (this.shop.length) {
      const D = 0x3a3d40, g = join([box(0.03, 1, 0.09, -0.5, 0.5, 0.02, D), box(0.03, 1, 0.09, 0.5, 0.5, 0.02, D), box(0.016, 1, 0.06, 0, 0.5, 0.02, D), box(1.02, 0.03, 0.11, 0, 1, 0.03, D), box(1.0, 0.012, 0.05, 0, 0.76, 0.02, D), box(1.04, 0.045, 0.20, 0, -0.01, 0.07, 0x8b8a86)]);
      sets.push(new Field(holder, 'ShopFrames', new Float32Array(this.shop), [{ parts: [{ geometry: g, material: mat }], maxDist: 110, castShadow: true }], { step: 8 }));
    }
    if (this.awn.m.length) {   // canvas on two arms, white stripes, scalloped valance
      const a = [], N = 8, drop = 0.42, out = 1.15;
      for (let i = 0; i < N; i++) {
        const x = -0.5 + (i + 0.5) / N, c = i % 2 ? 0xffffff : 0x000000, w = 1 / N;   // black = takes the instance colour, see below
        const top = new THREE.PlaneGeometry(w, Math.hypot(out, drop)).rotateX(-Math.PI / 2 + Math.atan2(drop, out)).translate(x, -drop / 2, out / 2), v = new THREE.PlaneGeometry(w, 0.2).translate(x, -drop - 0.1 - (i % 2) * 0.03, out);
        a.push(paint(top, c), paint(v, c));
      }
      const g = join(a), arms = join([box(0.012, 0.03, out, -0.46, -drop, out / 2, 0x54575a), box(0.012, 0.03, out, 0.46, -drop, out / 2, 0x54575a)]);
      const cloth = paintedMaterial({ roughness: 0.9, side: THREE.DoubleSide });
      cloth.customProgramCacheKey = () => 'chuy-awning';
      cloth.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <color_vertex>', `#include <color_vertex>
#ifdef USE_INSTANCING_COLOR
vColor.rgb = mix( instanceColor.rgb, vec3( 0.80, 0.78, 0.73 ), color.r );
#endif`); };
      sets.push(new Field(holder, 'ShopAwnings', new Float32Array(this.awn.m), [{ parts: [{ geometry: g, material: cloth }], maxDist: 160, castShadow: true }], { colors: new Float32Array(this.awn.c), tintAll: true, step: 8 }));
      sets.push(new Field(holder, 'AwningArms', new Float32Array(this.awn.m), [{ parts: [{ geometry: arms, material: mat }], maxDist: 60 }], { step: 8 }));
    }
    if (this.vents.length) {
      const g = join([box(0.34, 0.20, 0.02, 0, 0, 0, 0x15171a), box(0.42, 0.04, 0.05, 0, 0.115, 0.005, 0x8a8781), box(0.42, 0.04, 0.05, 0, -0.115, 0.005, 0x8a8781), ...[-0.12, -0.04, 0.04, 0.12].map((x) => box(0.012, 0.2, 0.02, x, 0, 0.012, 0x55575a))]);
      sets.push(new Field(holder, 'CellarVents', new Float32Array(this.vents), [{ parts: [{ geometry: g, material: mat }], maxDist: 70 }], { step: 8 }));
    }
    if (this.pipe.length) {
      const m = [], a = new THREE.Vector3(), b = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), Q = new THREE.Quaternion(), M = new THREE.Matrix4();
      for (const [p, q] of this.pipe) {   // pieces of six metres: a Field looks at the middle of a piece
        a.set(...p); b.set(...q); const d = b.clone().sub(a), len = d.length(), k = Math.max(1, Math.ceil(len / 6)); Q.setFromUnitVectors(up, d.clone().normalize());
        for (let i = 0; i < k; i++) { M.compose(a.clone().addScaledVector(d, (i + 0.5) / k), Q, new THREE.Vector3(1, len / k, 1)); m.push(...M.elements); }
      }
      const g = new THREE.CylinderGeometry(0.03, 0.03, 1, 6, 1, true), clip = new THREE.CylinderGeometry(0.042, 0.042, 0.008, 6);
      const y = join([paint(g, 0xb58a1e), paint(clip, 0x6a5a2a)]);
      sets.push(new Field(holder, 'GasPipes', new Float32Array(m), [{ parts: [{ geometry: y, material: paintedMaterial({ roughness: 0.55 }) }], maxDist: 120, castShadow: true }], { step: 8 }));
    }
  }
}
