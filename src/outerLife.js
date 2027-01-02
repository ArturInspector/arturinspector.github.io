import * as THREE from 'three';
import { rnd, Near } from './dressing.js';
import { putXf } from './field.js';

// Life along the real streets of the suburbs (outskirts.js): the same stalls, garages, tea beds, yurts and benches as in the city, so
// they cost no new models or draw calls, and concrete ditches along the lanes. The places are looked for once (?outer=new, then
// window.__outer) and kept in web-assets/uptown/outer_lots.json; ?outer=0 leaves the suburbs empty.
const Q = new URLSearchParams(globalThis.location?.search || ''), PI = Math.PI;
// the bare plain round the city lies a little higher north of the old strip (uptown.js, _far)
export const groundAt = (z) => (z > 300 ? -0.13 : -0.06);
export const OUTER = Q.get('outer') !== '0' && Q.get('lite') !== '1', ANEW = Q.get('outer') === 'new';
export const outerList = () => (!OUTER || ANEW ? Promise.resolve(null) : fetch('/web-assets/uptown/outer_lots.json').then((r) => (r.ok ? r.json() : null)).catch(() => null));

// share on a wide street, on a lane
const SHARE = {
  bazaar: [26, 5], tyres: [16, 3], yurt: [11, 2], tea_summer: [15, 9], lorry: [15, 6], work: [7, 6], dig: [3, 3], workout: [2, 4], garage: [0, 20],
  picnic_summer: [0, 12], chess: [0, 14], swans: [2, 16], rug_summer: [0, 16], sweep: [6, 7], flock: [2, 6], bench: [6, 44],
};
const STEP = 1.2;
export const SUBURB = (names) => new Set(Object.keys(SHARE).map((k) => names.indexOf(k)).filter((k) => k >= 0));

// -> [kind, x, z, yaw, variant] with the kinds numbered as in `names`; 99 = a bench by a gate
export function findOuter(o, ph, SETS, VAR, names) {
  const out = [], roads = new Near(24), apart = {}, taken = new Near(8), kinds = Object.keys(SHARE).filter((k) => k === 'bench' || SETS[k]);
  const size = (k) => (k === 'bench' ? [0.9, 0.45] : SETS[k]), gap = (k) => (k === 'bench' ? 34 : SETS[k][5] * 0.9);
  for (const r of o.roads) for (let i = 1; i < r.pts.length; i++) { const [a, b] = [r.pts[i - 1], r.pts[i]], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(L / 2) || 1; for (let k = 0; k <= n; k++) roads.add(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n, r.w / 2 + 0.35); }
  const free = (x, z, r) => !o.house(x, z) && !roads.any(x, z, 0) && !taken.any(x, z, 0.3) && !ph.resolveCircle(x, z, r, 0).hit;
  const at = (x, z, yaw, r, f) => [x + Math.cos(yaw) * r + Math.sin(yaw) * f, z - Math.sin(yaw) * r + Math.cos(yaw) * f];
  const clear = (x, z, yaw, w, d) => { const r = d < 1.6 ? 0.2 : 0.45, nx = Math.ceil(w / 0.9), nz = Math.ceil(d / 0.9); for (let i = -nx; i <= nx; i++) for (let j = -nz; j <= nz; j++) if (!free(...at(x, z, yaw, w * i / nx, d * j / nz), r)) return false; return true; };
  o.roads.forEach((road, ri) => {
    const wide = road.w >= 9 ? 0 : 1, every = wide ? 78 : 62; let run = 0, s = every * rnd(ri, 2), n = 0;
    for (let i = 1; i < road.pts.length; i++) {
      const [ax, az] = road.pts[i - 1], [bx, bz] = road.pts[i], len = Math.hypot(bx - ax, bz - az); if (len < 0.5) continue; const ux = (bx - ax) / len, uz = (bz - az) / len;
      for (; s < run + len; s += every * (0.6 + 0.8 * rnd(ri, n))) {
        const X = ax + ux * (s - run), Z = az + uz * (s - run), side = rnd(X, Z) < 0.5 ? 1 : -1, rx = -uz * side, rz = ux * side; n++;
        if (o.inside(X, Z)) continue;
        const all = kinds.reduce((q, k) => q + SHARE[k][wide], 0); let done = false;
        for (let t = 0; t < 4 && !done; t++) {
          let v = rnd(X * 0.37 + t * 3.1, Z * 0.53) * all, q = 0; while (q < kinds.length - 1 && (v -= SHARE[kinds[q]][wide]) > 0) q++;
          const k = kinds[q], [w, d] = size(k); if ((apart[k] ??= new Near(60)).any(X, Z, gap(k))) continue;
          for (let e = road.w / 2 + 1.75 + d; e < road.w / 2 + 16 + d && !done; e += e < road.w / 2 + 3 ? 0.4 : STEP) {   // behind the ditch
            const x = X + rx * e, z = Z + rz * e, yaw = Math.atan2(-rx, -rz); if (!clear(x, z, yaw, w, d)) continue;
            const y = +yaw.toFixed(2); out.push([k === 'bench' ? 99 : names.indexOf(k), +x.toFixed(1), +z.toFixed(1), y, k === 'bench' ? 0 : Math.floor(rnd(x, z) * VAR[k]) % VAR[k]]); apart[k].add(X, Z, 0); done = true;
            for (let a = -w; a <= w; a += 1.5) for (let b = -d; b <= d; b += 1.5) taken.add(...at(x, z, yaw, a, b), 1);
          }
        }
      }
      run += len;
    }
  });
  return out;
}

// The ditches: kilometres of them, so only those round the player exist. One tray is three metres long and lies between the road and
// the fences; every fifth one or so carries a bridge.
const REACH = 150, CELL = 60, TRAY = 3;
export class OuterDitches {
  // parts: { wet, dry, slab, grass: [geometry, material, how many at most, own holder] }
  constructor(holder, o, parts) {
    this.grid = new Map(); this.x = this.z = 1e9; this.o = o;
    o.roads.forEach((r, ri) => { if (r.w > 12 || rnd(ri, 21) < 0.12) return; for (let i = 1; i < r.pts.length; i++) { const [a, b] = [r.pts[i - 1], r.pts[i]], k = Math.floor((a[0] + b[0]) / 2 / CELL) * 10007 + Math.floor((a[1] + b[1]) / 2 / CELL); (this.grid.get(k) ?? this.grid.set(k, []).get(k)).push([a, b, r.w, ri]); } });
    this.sets = Object.fromEntries(Object.entries(parts).map(([k, [g, m, cap, own]]) => { const q = new THREE.InstancedMesh(g, m, cap); q.name = `Out_${k}`; q.count = 0; q.visible = false; q.frustumCulled = false; q.receiveShadow = true; q.instanceMatrix.setUsage(THREE.DynamicDrawUsage); (own || holder).add(q); return [k, q]; }));
    this.crossed = new Near(24); for (const r of o.roads) for (let i = 1; i < r.pts.length; i++) { const [a, b] = [r.pts[i - 1], r.pts[i]], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 3) || 1; for (let k = 0; k <= n; k++) this.crossed.add(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n, r.w / 2 + 0.2); }
  }

  update(x, z) {
    if (Math.abs(x - this.x) < 20 && Math.abs(z - this.z) < 20) return;
    this.x = x; this.z = z;
    const n = { wet: 0, dry: 0, slab: 0, grass: 0 }, S = this.sets, R = Math.ceil(REACH / CELL), gx = Math.floor(x / CELL), gz = Math.floor(z / CELL);
    const put = (k, X, Z, yaw, y, w = 1, h = 1) => { const m = S[k]; if (m && n[k] < m.instanceMatrix.count) putXf(m.instanceMatrix.array, n[k]++, X, y, Z, yaw, w, h, 1); };
    for (let i = gx - R; i <= gx + R; i++) for (let j = gz - R; j <= gz + R; j++) for (const [a, b, w, ri] of this.grid.get(i * 10007 + j) || []) {
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]), m = Math.max(1, Math.round(L / TRAY)); if (L < 2) continue;
      const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L, yaw = Math.atan2(-uz, ux), kind = rnd(ri, 5) < 0.6 ? 'wet' : 'dry';
      for (const e of w < 6 ? [rnd(ri, 8) < 0.5 ? 1 : -1] : [-1, 1]) for (let q = 0; q < m; q++) {
        const t = (q + 0.5) * L / m, d = e * (w / 2 + 1.25), X = a[0] + ux * t - uz * d, Z = a[1] + uz * t + ux * d;
        if (Math.hypot(X - x, Z - z) > REACH || this.o.inside(X, Z) || this.o.house(X, Z) || this.crossed.any(X, Z, 0.5)) continue;   // another street crosses here
        const y = groundAt(Z) - 0.01; put(kind, X, Z, yaw, y, L / m / TRAY);
        if (rnd(X, Z) < 0.22) put('slab', X, Z, yaw, y); else if (rnd(Z, X) < 0.75) put('grass', X, Z, yaw, y, 1, 0.7 + 0.5 * rnd(X, 3));
      }
    }
    for (const [k, m] of Object.entries(S)) { m.count = n[k]; m.visible = n[k] > 0; m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, n[k] * 16); m.instanceMatrix.needsUpdate = true; }
  }
}
