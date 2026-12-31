import * as THREE from 'three';
import { primeLater } from './prime.js';
import { shadowOnly } from './instanceLod.js';
import { lod, watchLod } from './lodBias.js';

// Only the part in use goes to the video card, not the whole buffer
export function send(at, n) { at.clearUpdateRanges(); at.addUpdateRange(0, n); at.needsUpdate = true; }

// Instances around the camera out of a city-wide list. InstanceLodSet keeps one mesh per (level, cell);
// for tens of thousands of props that is thousands of meshes, so here each (level, part) is ONE mesh
// refilled from a spatial hash when the camera has moved `step` metres. Draw calls do not depend on the map size.
//   mats: Float32Array n * 16, levels: [{ parts: [{ geometry, material }], maxDist, castShadow }] nearest first
//   (a level without parts leaves a hole for another field), colors: Float32Array n * 3 for car paint / tintAll
//   view: what the camera cannot see is left out (its shadow is not); refilled when the camera has turned as well
const CELL = 60;
// where the camera looks on the ground: set once a frame, before the fields are updated
export const eye = { x: 0, z: 0, dx: 0, dz: 1, cos: -1, yaw: 0 }, dir = new THREE.Vector3();
export function fieldEye(camera) {
  camera.getWorldDirection(dir);
  const flat = Math.hypot(dir.x, dir.z), half = Math.atan(Math.tan(camera.fov * Math.PI / 360) * Math.max(1, camera.aspect)) + 0.3;      // 0.3 rad: the turn a refill waits for, and some more
  eye.x = camera.position.x; eye.z = camera.position.z; eye.yaw = Math.atan2(dir.x, dir.z);
  if (flat < 0.8 || half > 1.5) eye.cos = -1; else { eye.dx = dir.x / flat; eye.dz = dir.z / flat; eye.cos = Math.cos(half); }
}

export class Field {
  constructor(holder, name, mats, levels, { colors = null, tintAll = false, step = 5, view = false } = {}) {
    Object.assign(this, { name, view, mats, colors, step, n: mats.length / 16, _x: 1e9, _z: 1e9 });
    this.R0 = Math.max(...levels.map((l) => l.maxDist)); this.R = this.R0 * Math.max(1, lod.far, lod.k);
    this.grid = new Map();
    for (let i = 0; i < this.n; i++) {
      const k = Math.floor(mats[i * 16 + 12] / CELL) * 10007 + Math.floor(mats[i * 16 + 14] / CELL);
      const a = this.grid.get(k);
      if (a) a.push(i); else this.grid.set(k, [i]);
    }
    this.levels = levels.map((l, li) => ({
      max: l.maxDist, lim: (l.maxDist * (li === levels.length - 1 ? lod.far : lod.k)) ** 2, pick: [], seen: [],
      parts: [...l.parts, ...(l.shade ? [l.shade] : [])].map((p) => ({ ...p, cap: 0, mesh: null, name: `${name}_L${li}`, cast: Boolean(l.castShadow) && p.cast !== false,
        tint: Boolean(colors && (tintAll || p.material?.userData?.isCarPaint)) })),
    }));
    this.holder = holder; watchLod(this);
    for (const l of this.levels) for (const p of l.parts) primeLater(() => { if (p.mesh) return null; this._grow(p, 1); return p.mesh; });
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

  rebias() { const L = this.levels; L.forEach((l, i) => { l.lim = (l.max * (i === L.length - 1 ? lod.far : lod.k)) ** 2; }); this.R = this.R0 * Math.max(1, lod.far, lod.k); this._x = 1e9; }

  update(x, z) {
    const V = this.view, wide = eye.cos < 0;
    if (Math.abs(x - this._x) < this.step && Math.abs(z - this._z) < this.step && (!V || (wide === this._wide && (wide || Math.abs(Math.atan2(Math.sin(eye.yaw - this._yaw), Math.cos(eye.yaw - this._yaw))) < 0.15)))) return;
    this._x = x; this._z = z; this._yaw = eye.yaw; this._wide = wide;
    const L = this.levels, M = this.mats, r = Math.ceil(this.R / CELL);
    for (const l of L) l.pick.length = l.seen.length = 0;
    const gx = Math.floor(x / CELL), gz = Math.floor(z / CELL);
    for (let ix = gx - r; ix <= gx + r; ix++) {
      for (let iz = gz - r; iz <= gz + r; iz++) {
        const a = this.grid.get(ix * 10007 + iz);
        if (!a) continue;
        for (const i of a) {
          const dx = M[i * 16 + 12] - x, dz = M[i * 16 + 14] - z, d = dx * dx + dz * dz;
          for (const l of L) if (d <= l.lim) {
            l.pick.push(i);
            // 5 m: half a car and the step of the camera
            if (V && (wide || d < 49 || dx * eye.dx + dz * eye.dz > eye.cos * Math.sqrt(d) - 5)) l.seen.push(i);
            break;
          }
        }
      }
    }
    for (const l of L) {
      for (const p of l.parts) {
        const pick = V && !p.shadowOnly && !p.cast ? l.seen : l.pick, n = pick.length;
        if (n > p.cap) this._grow(p, n);
        if (!p.mesh) continue;
        p.mesh.count = n;
        p.mesh.visible = n > 0;
        if (!n) continue;
        const out = p.mesh.instanceMatrix.array, col = p.tint ? p.mesh.instanceColor.array : null;
        for (let k = 0; k < n; k++) {
          const i = pick[k] * 16;
          for (let q = 0; q < 16; q++) out[k * 16 + q] = M[i + q];
          if (col) { const c = pick[k] * 3; col[k * 3] = this.colors[c]; col[k * 3 + 1] = this.colors[c + 1]; col[k * 3 + 2] = this.colors[c + 2]; }
        }
        send(p.mesh.instanceMatrix, n * 16);
        if (col) send(p.mesh.instanceColor, n * 3);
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
