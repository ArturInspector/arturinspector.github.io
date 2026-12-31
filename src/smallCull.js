import * as THREE from 'three';
import { eye, send } from './field.js';
import { lod, watchLod } from './lodBias.js';

// Props placed once for the whole map (steps, doors, manholes, drainpipes, lamps, chairs...) used to be drawn everywhere, however
// far: millions of triangles smaller than a pixel. An instance is skipped when its diameter on screen is under MIN_PX (at 720 lines).
// Sets that are heavy to draw also leave out what is behind the camera (near things stay: their shadow may be in view).
const MIN_PX = 4, HEAVY = 4000, SHADOW = 80;
const K = (720 / 2 / Math.tan(THREE.MathUtils.degToRad(30))) * 2 / MIN_PX;   // max distance = radius * K

export class SmallCull {
  // roots: groups of static props; skip(mesh) -> true for meshes something else already manages
  constructor(roots, skip = () => false) {
    this.sets = []; this.single = []; watchLod(this);
    this._x = this._y = this._z = 1e9;
    const m = new THREE.Matrix4(), c = new THREE.Vector3();
    for (const root of roots) root?.updateMatrixWorld(true);
    for (const root of roots) root?.traverse((o) => {
      if (!o.isMesh || skip(o) || !o.geometry.attributes.position?.array) return;
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      const s = o.geometry.boundingSphere;
      if (!o.isInstancedMesh) {
        const r = s.radius * o.matrixWorld.getMaxScaleOnAxis();
        if (r < 6 && o.visible) this.single.push({ o, p: s.center.clone().applyMatrix4(o.matrixWorld), d: r * K });
        return;
      }
      if (o.count < 3 || o.instanceMatrix.usage !== THREE.StaticDrawUsage) return;
      const n = o.count, src = o.instanceMatrix.array.slice(0, n * 16), at = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) {
        m.fromArray(src, i * 16).premultiply(o.matrixWorld);
        c.copy(s.center).applyMatrix4(m);
        at.set([c.x, c.y, c.z, (s.radius * m.getMaxScaleOnAxis() * K) ** 2], i * 4);
      }
      o.computeBoundingSphere();   // over all of them: stays valid for any subset
      const tris = (o.geometry.index?.count || o.geometry.attributes.position.count) / 3 * n;
      this.sets.push({ o, src, at, n, heavy: tris > HEAVY, r: s.radius * 1.5 + 6, near: o.castShadow ? SHADOW : 0, col: o.instanceColor ? o.instanceColor.array.slice() : null, last: '' });
    });
  }

  rebias() { this._x = 1e9; }

  // lod.k (lodBias.js): on a weak device the smallest size worth drawing grows with it
  update(x, z, _step, y = 2) {
    const k = lod.k, k2 = k * k;
    const moved = Math.hypot(x - this._x, y - this._y, z - this._z) >= 6, wide = eye.cos < 0, a = eye.yaw - this._yaw;
    if (!moved && wide === this._wide && (wide || Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < 0.15)) return;
    if (moved) { this._x = x; this._y = y; this._z = z; }
    this._yaw = eye.yaw; this._wide = wide;
    if (moved) for (const e of this.single) e.o.visible = Math.hypot(e.p.x - x, e.p.y - y, e.p.z - z) < e.d * k;
    for (const s of this.sets) {
      if (!moved && !s.heavy) continue;
      const view = s.heavy && !wide, near = Math.max(s.near, s.r + 6) ** 2;
      const { at, src, o, col } = s, out = o.instanceMatrix.array, co = col && o.instanceColor.array;
      let n = 0, sig = 0;
      for (let i = 0; i < s.n; i++) {
        const a = i * 4, dx = at[a] - x, dy = at[a + 1] - y, dz = at[a + 2] - z;
        if (dx * dx + dy * dy + dz * dz > at[a + 3] * k2) continue;
        if (view) { const d = dx * dx + dz * dz; if (d > near && dx * eye.dx + dz * eye.dz < eye.cos * Math.sqrt(d) - s.r) continue; }
        const f = i * 16, t = n * 16;
        for (let k = 0; k < 16; k++) out[t + k] = src[f + k];
        if (co) { co[n * 3] = col[i * 3]; co[n * 3 + 1] = col[i * 3 + 1]; co[n * 3 + 2] = col[i * 3 + 2]; }
        sig = (sig * 31 + i) | 0;
        n++;
      }
      if (n === s.count && sig === s.sig) continue;   // the same ones: nothing to upload
      s.count = n; s.sig = sig;
      o.count = n;
      o.visible = n > 0;
      if (!n) continue;
      send(o.instanceMatrix, n * 16);
      if (co) send(o.instanceColor, n * 3);
    }
  }
}
