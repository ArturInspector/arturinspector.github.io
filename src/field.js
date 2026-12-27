import * as THREE from 'three';
import { shadowOnly } from './instanceLod.js';

// Instances around the camera out of a city-wide list. InstanceLodSet keeps one mesh per (level, cell);
// for tens of thousands of props that is thousands of meshes, so here each (level, part) is ONE mesh
// refilled from a spatial hash when the camera has moved `step` metres. Draw calls do not depend on the map size.
//   mats: Float32Array n * 16, levels: [{ parts: [{ geometry, material }], maxDist, castShadow }] nearest first
//   (a level without parts leaves a hole for another field), colors: Float32Array n * 3 for car paint / tintAll
const CELL = 60;

export class Field {
  constructor(holder, name, mats, levels, { colors = null, tintAll = false, step = 5 } = {}) {
    Object.assign(this, { mats, colors, step, n: mats.length / 16, _x: 1e9, _z: 1e9 });
    this.R = Math.max(...levels.map((l) => l.maxDist));
    this.grid = new Map();
    for (let i = 0; i < this.n; i++) {
      const k = Math.floor(mats[i * 16 + 12] / CELL) * 10007 + Math.floor(mats[i * 16 + 14] / CELL);
      const a = this.grid.get(k);
      if (a) a.push(i); else this.grid.set(k, [i]);
    }
    this.levels = levels.map((l, li) => ({
      lim: l.maxDist * l.maxDist, pick: [],
      parts: [...l.parts, ...(l.shade ? [l.shade] : [])].map((p) => ({ ...p, cap: 0, mesh: null, name: `${name}_L${li}`, cast: Boolean(l.castShadow) && p.cast !== false,
        tint: Boolean(colors && (tintAll || p.material?.userData?.isCarPaint)) })),
    }));
    this.holder = holder;
  }

  _grow(p, n) {
    if (p.mesh) { this.holder.remove(p.mesh); p.mesh.dispose(); }
    p.cap = Math.max(16, Math.ceil(n * 1.5));
    const m = new THREE.InstancedMesh(p.geometry, p.material, p.cap);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (p.tint) m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(p.cap * 3), 3).setUsage(THREE.DynamicDrawUsage);
    m.name = p.name;
    m.castShadow = p.cast;
    m.receiveShadow = true;
    if (p.shadowOnly) shadowOnly(m);
    if (p.depth) m.customDepthMaterial = p.depth;   // alpha-cut shadows
    p.mesh = m;
    this.holder.add(m);
  }

  update(x, z) {
    if (Math.abs(x - this._x) < this.step && Math.abs(z - this._z) < this.step) return;
    this._x = x; this._z = z;
    const L = this.levels, M = this.mats, r = Math.ceil(this.R / CELL);
    for (const l of L) l.pick.length = 0;
    const gx = Math.floor(x / CELL), gz = Math.floor(z / CELL);
    for (let ix = gx - r; ix <= gx + r; ix++) {
      for (let iz = gz - r; iz <= gz + r; iz++) {
        const a = this.grid.get(ix * 10007 + iz);
        if (!a) continue;
        for (const i of a) {
          const dx = M[i * 16 + 12] - x, dz = M[i * 16 + 14] - z, d = dx * dx + dz * dz;
          for (const l of L) if (d <= l.lim) { l.pick.push(i); break; }
        }
      }
    }
    for (const l of L) {
      const n = l.pick.length;
      for (const p of l.parts) {
        if (n > p.cap) this._grow(p, n);
        if (!p.mesh) continue;
        p.mesh.count = n;
        p.mesh.visible = n > 0;
        if (!n) continue;
        const out = p.mesh.instanceMatrix.array, col = p.tint ? p.mesh.instanceColor.array : null;
        for (let k = 0; k < n; k++) {
          const i = l.pick[k] * 16;
          for (let q = 0; q < 16; q++) out[k * 16 + q] = M[i + q];
          if (col) { const c = l.pick[k] * 3; col[k * 3] = this.colors[c]; col[k * 3 + 1] = this.colors[c + 1]; col[k * 3 + 2] = this.colors[c + 2]; }
        }
        p.mesh.instanceMatrix.needsUpdate = true;
        if (col) p.mesh.instanceColor.needsUpdate = true;
        p.mesh.computeBoundingSphere();
      }
    }
  }
}

// one yaw + non-uniform scale transform written into a flat matrix array
export function putXf(out, i, x, y, z, yaw, sx = 1, sy = 1, sz = 1) {
  const c = Math.cos(yaw), s = Math.sin(yaw), o = i * 16;
  out[o] = c * sx; out[o + 1] = 0; out[o + 2] = -s * sx; out[o + 3] = 0;
  out[o + 4] = 0; out[o + 5] = sy; out[o + 6] = 0; out[o + 7] = 0;
  out[o + 8] = s * sz; out[o + 9] = 0; out[o + 10] = c * sz; out[o + 11] = 0;
  out[o + 12] = x; out[o + 13] = y; out[o + 14] = z; out[o + 15] = 1;
}
