// Detailed one-off models (statues, hedges of a park, market stalls, monuments) were drawn whole from across the city: eighty
// thousand triangles in sixty pixels. Each gets a light version (lod.js: the same vertices, a shorter list of triangles) that
// takes over once the detail is finer than a pixel or two. Made one at a time, between frames. ?heavylod=0 = off.
import * as THREE from 'three';
import { lighter } from './lod.js';

const ON = new URLSearchParams(globalThis.location?.search || '').get('heavylod') !== '0';
const MIN = 5000, BIG = 95, AGAIN = 4000;      // triangles, metres, ms between looks for new models
const s = new THREE.Sphere();

export class HeavyLod {
  constructor(scene) { Object.assign(this, { scene, list: [], known: new WeakSet(), made: new WeakMap(), next: 0, cost: 0 }); }

  // before the arrays of a model leave the memory (uptown.js, release)
  prepare(g) {
    const n = (g.index ? g.index.count : g.attributes.position?.count || 0) / 3; if (!ON || n < MIN || g.groups.length > 1 || !g.attributes.normal || this.made.has(g)) return;
    if (!g.boundingSphere) g.computeBoundingSphere(); if (g.boundingSphere.radius > BIG) return;
    const t = performance.now(); this.made.set(g, lighter(g, 0.16, 0.03, 0.25)); this.cost += performance.now() - t;
  }

  _scan() {
    this.scene.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh || o.isBatchedMesh || this.known.has(o)) return; this.known.add(o);
      const g = o.geometry, n = (g.index ? g.index.count : g.attributes.position?.count || 0) / 3; if (n < MIN || g.isInstancedBufferGeometry || g.groups.length > 1 || g.morphAttributes.position || !this.made.has(g) && !(g.attributes.position?.array && g.attributes.normal?.array)) return;
      for (let p = o; p; p = p.parent) if (p.isLOD) return;                                  // has its own
      if (!g.boundingSphere) g.computeBoundingSphere(); const r = g.boundingSphere.radius; if (!(r > 0) || r > BIG) return;
      this.list.push({ o, near: g, n, far: false });
    });
  }

  update(x, z, _s, y = 2) {
    if (!ON) return; const now = performance.now();
    if (now > this.next) { this.next = now + AGAIN; this._scan(); this.list = this.list.filter((e) => e.o.parent); }
    let work = null; const L = this.list, k = this.at = ((this.at || 0) + 1) % 4;
    for (let i = k; i < L.length; i += 4) {
      const e = L[i], { o } = e; if (!o.visible) continue; s.copy(e.near.boundingSphere).applyMatrix4(o.matrixWorld);
      // a triangle covers about r^2 * 4 / n square metres: far is where that is under 1.6 px at 1000 lines
      const d = Math.max(0, Math.hypot(s.center.x - x, s.center.y - y, s.center.z - z) - s.radius), lim = Math.max(26, s.radius * 2 / Math.sqrt(e.n) * 620), far = d > lim * (e.far ? 0.92 : 1.08);
      if (far === e.far) continue; const g = far ? this.made.get(e.near) : e.near;
      if (g) { if (o.geometry === e.near || o.geometry === this.made.get(e.near)) o.geometry = g; e.far = far; } else if (!e.near.attributes.position.array) e.o = { visible: false, parent: true }; else if (!work) work = e;
    }
    if (work && now > (this.rest || 0)) { const t = performance.now(); this.made.set(work.near, lighter(work.near, 0.16, 0.03, 0.25)); const c = performance.now() - t; this.cost += c; this.rest = now + 60 + c * 8; }
  }
}
