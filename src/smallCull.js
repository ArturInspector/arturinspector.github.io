import * as THREE from 'three';
import { eye, send } from './field.js';
import { lod, watchLod } from './lodBias.js';

// Props placed once for the whole map (steps, doors, manholes, drainpipes, lamps, chairs...) used to be drawn everywhere, however
// far: millions of triangles smaller than a pixel. An instance is skipped when its diameter on screen is under MIN_PX (at 720 lines).
// Sets that are heavy to draw also leave out what is behind the camera (near things stay: their shadow may be in view).
const MIN_PX = 4, HEAVY = 4000, SHADOW = 80, OUTLINE = new URLSearchParams(globalThis.location?.search || '').get('outline') !== '0';
const K = (720 / 2 / Math.tan(THREE.MathUtils.degToRad(30))) * 2 / MIN_PX;   // max distance = radius * K
const FAR_PX = 40, FAR2 = (MIN_PX / FAR_PX) ** 2, FAR_MIN2 = 85 * 85;      // smaller than 40 px and further than its shadow reaches: the outline will do

// A prop far away needs its outline only: the same vertices, but just the biggest triangles, those that make 86 % of its surface.
// For a street lamp that is the pole and the larger faces of the head, a fraction of the triangles; under 40 px nobody can tell.
export function outline(g, share = 0.86) {
  const pos = g.attributes.position, idx = g.index;
  if (!idx?.array || !pos?.array) return null;
  const groups = g.groups.length ? g.groups : [{ start: 0, count: idx.count, materialIndex: 0 }], out = [], og = [];
  const P = pos.array, st = pos.isInterleavedBufferAttribute ? pos.data.stride : 3, off = pos.isInterleavedBufferAttribute ? pos.offset : 0, A = pos.isInterleavedBufferAttribute ? pos.data.array : P;
  for (const gr of groups) {
    const tris = []; let total = 0;
    for (let i = gr.start; i < Math.min(idx.count, gr.start + gr.count); i += 3) {
      const a = idx.array[i], b = idx.array[i + 1], c = idx.array[i + 2], ia = a * st + off, ib = b * st + off, ic = c * st + off;
      const ux = A[ib] - A[ia], uy = A[ib + 1] - A[ia + 1], uz = A[ib + 2] - A[ia + 2], vx = A[ic] - A[ia], vy = A[ic + 1] - A[ia + 1], vz = A[ic + 2] - A[ia + 2];
      const area = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
      tris.push([area, a, b, c]); total += area;
    }
    tris.sort((x, y) => y[0] - x[0]);
    const start = out.length; let acc = 0;
    for (const t of tris) { if (acc > total * share) break; out.push(t[1], t[2], t[3]); acc += t[0]; }
    og.push([start, out.length - start, gr.materialIndex]);
  }
  const f = new THREE.BufferGeometry();
  for (const k in g.attributes) f.setAttribute(k, g.attributes[k]);      // the same vertex buffers: only a new, shorter list of triangles
  f.setIndex(out); if (g.groups.length) for (const x of og) f.addGroup(x[0], x[1], x[2]);
  f.boundingSphere = g.boundingSphere; f.boundingBox = g.boundingBox;
  return { geo: f, tris: out.length / 3 };
}

export class SmallCull {
  // roots: groups of static props; skip(mesh) -> true for meshes something else already manages
  constructor(roots, skip = () => false) {
    this.sets = []; this.single = []; watchLod(this); const twins = [];
    this._x = this._y = this._z = 1e9;
    const m = new THREE.Matrix4(), c = new THREE.Vector3();
    for (const root of roots) root?.updateMatrixWorld(true);
    for (const root of roots) root?.traverse((o) => {
      if (!o.isMesh || skip(o) || o.userData.outline || !o.geometry.attributes.position?.array) return;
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
      const col = o.instanceColor ? o.instanceColor.array.slice() : null;
      // a second mesh of outlines for the far ones (?outline=0: as before)
      let far = null; const f = tris > HEAVY && tris / n >= 150 && OUTLINE ? outline(o.geometry) : null;
      if (f && f.tris < (tris / n) * 0.62) {
        far = new THREE.InstancedMesh(f.geo, o.material, n); far.name = `${o.name}_far`; far.userData.outline = true;
        far.instanceMatrix.array.set(src); far.computeBoundingSphere(); far.count = 0; far.visible = false;
        far.castShadow = false; far.receiveShadow = o.receiveShadow; far.frustumCulled = o.frustumCulled; far.renderOrder = o.renderOrder; far.layers.mask = o.layers.mask;
        far.matrixAutoUpdate = false; far.matrix.copy(o.matrix);
        if (col) far.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
        twins.push([o, far]);
      }
      this.sets.push({ o, src, at, n, heavy: tris > HEAVY, r: s.radius * 1.5 + 6, near: o.castShadow ? SHADOW : 0, col, far, last: '' });
    });
    for (const [o, far] of twins) o.parent.add(far);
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
      const { at, src, o, col, far } = s, out = o.instanceMatrix.array, co = col && o.instanceColor.array, fo = far && far.instanceMatrix.array, fc = far && col && far.instanceColor.array;
      let n = 0, nf = 0, sig = 0;
      for (let i = 0; i < s.n; i++) {
        const a = i * 4, dx = at[a] - x, dy = at[a + 1] - y, dz = at[a + 2] - z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > at[a + 3] * k2) continue;
        if (view) { const d = dx * dx + dz * dz; if (d > near && dx * eye.dx + dz * eye.dz < eye.cos * Math.sqrt(d) - s.r) continue; }
        const f = i * 16;
        if (far && d2 > Math.max(FAR_MIN2, at[a + 3] * FAR2 * k2)) {
          const t = nf * 16; for (let j = 0; j < 16; j++) fo[t + j] = src[f + j];
          if (fc) { fc[nf * 3] = col[i * 3]; fc[nf * 3 + 1] = col[i * 3 + 1]; fc[nf * 3 + 2] = col[i * 3 + 2]; }
          sig = (sig * 31 + i + 7919) | 0; nf++; continue;
        }
        const t = n * 16;
        for (let k = 0; k < 16; k++) out[t + k] = src[f + k];
        if (co) { co[n * 3] = col[i * 3]; co[n * 3 + 1] = col[i * 3 + 1]; co[n * 3 + 2] = col[i * 3 + 2]; }
        sig = (sig * 31 + i) | 0;
        n++;
      }
      if (n === s.count && nf === s.nf && sig === s.sig) continue;   // the same ones: nothing to upload
      s.count = n; s.nf = nf; s.sig = sig;
      o.count = n;
      o.visible = n > 0;
      if (far) { far.count = nf; far.visible = nf > 0; if (nf) { send(far.instanceMatrix, nf * 16); if (fc) send(far.instanceColor, nf * 3); } }
      if (!n) continue;
      send(o.instanceMatrix, n * 16);
      if (co) send(o.instanceColor, n * 3);
    }
  }
}
