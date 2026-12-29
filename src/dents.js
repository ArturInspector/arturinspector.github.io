import * as THREE from 'three';
import { clamp } from './config.js';

// Sheet metal that gives way: a blow pushes the panels in round the place it came from, and they stay so till the car is set
// down anew. Only the player's own car, only the parts within reach of the blow, only at the moment of the blow.
const DEEP = 0.2, W = 0.94, END = 2.42;       // the deepest dent; half the width and half the length of the body
const v = new THREE.Vector3(), inv = new THREE.Matrix4(), q = new THREE.Matrix3();

export class Dents {
  constructor(car) { this.car = car; this.parts = null; this.sum = 0; this.t = 0; }

  _take() {
    const body = this.car.hero?.body; if (!body) return false;
    this.parts = [];
    body.traverse((o) => {
      const P = o.geometry?.attributes.position, N = o.geometry?.attributes.normal;
      if (!o.isMesh || !P || !N || P.count < 50) return;
      // its own copy of what will bend, the rest is still shared with the traffic
      const g = new THREE.BufferGeometry(); for (const [n, a] of Object.entries(o.geometry.attributes)) g.setAttribute(n, a); g.setIndex(o.geometry.index);
      for (const n of ['position', 'normal']) {
        const a = o.geometry.attributes[n], f = new Float32Array(a.count * 3); for (let i = 0; i < a.count; i++) { f[i * 3] = a.getX(i); f[i * 3 + 1] = a.getY(i); f[i * 3 + 2] = a.getZ(i); }
        g.setAttribute(n, new THREE.BufferAttribute(f, 3));
      }
      g.boundingSphere = o.geometry.boundingSphere; o.geometry = g;
      this.parts.push({ o, p0: g.attributes.position.array.slice(), n0: g.attributes.normal.array.slice() });
    });
    return this.parts.length > 0;
  }

  // the blow: metres ahead of the middle, the way it pushes (nx, nz of the world), closing speed in m/s
  hit(at, nx, nz, speed) {
    if (speed < 2.6 || (this.t > 0 && speed < this.last * 1.3)) return null;
    if (!this.parts && !this._take()) return null;
    this.t = 0.18; this.last = speed;
    const c = Math.cos(this.car.yaw), s = Math.sin(this.car.yaw), dx = c * nx - s * nz, dz = s * nx + c * nz;
    // where that way in crosses the outline of the body
    const k = Math.min(Math.abs(dx) > 0.05 ? W / Math.abs(dx) : 9, Math.abs(dz) > 0.05 ? Math.max(0.1, END - Math.sign(-dz) * at) / Math.abs(dz) : 9);
    const x = clamp(-dx * k, -W, W), z = clamp(at - dz * k, -END, END), y = 0.42 + Math.random() * 0.25;
    const r = clamp(0.38 + speed * 0.045, 0.45, 0.95), deep = clamp((speed - 1.8) * 0.017, 0.015, DEEP) * clamp(1.25 - this.sum * 0.08, 0.35, 1);
    this.sum += deep * 10;
    for (const { o, p0 } of this.parts) {
      o.updateWorldMatrix(true, false); this.car.root.updateWorldMatrix(true, false);
      inv.copy(this.car.root.matrixWorld).invert().multiply(o.matrixWorld);          // the part -> the car
      const e = inv.elements, sc = Math.hypot(e[0], e[1], e[2]) || 1; q.setFromMatrix4(inv).transpose(); v.set(dx, -0.12, dz).applyMatrix3(q).normalize();
      const P = o.geometry.attributes.position, N = o.geometry.attributes.normal, a = P.array, n = N.array; let any = false;
      for (let i = 0; i < a.length; i += 3) {
        const X = e[0] * a[i] + e[4] * a[i + 1] + e[8] * a[i + 2] + e[12] - x, Y = e[1] * a[i] + e[5] * a[i + 1] + e[9] * a[i + 2] + e[13] - y, Z = e[2] * a[i] + e[6] * a[i + 1] + e[10] * a[i + 2] + e[14] - z;
        const d = Math.sqrt(X * X + Y * Y * 1.7 + Z * Z) / r; if (d >= 1) continue;
        // creases: the sheet folds, it does not sink like dough
        const f = (1 - d * d) ** 2, w = 0.72 + 0.28 * Math.sin((X + z) * 17 + Y * 9) * Math.sin((Z + x) * 15 - Y * 13), h = (deep * f * w) / sc;
        const was = Math.hypot(a[i] - p0[i], a[i + 1] - p0[i + 1], a[i + 2] - p0[i + 2]) * sc, room = clamp(1 - was / 0.3, 0, 1);
        a[i] += v.x * h * room; a[i + 1] += v.y * h * room; a[i + 2] += v.z * h * room;
        const t = Math.min(0.55, deep * 5) * f * room, j = (X + z) * 23 + Y * 19, u = (Z + x) * 21 - Y * 17;
        n[i] += Math.sin(j) * t; n[i + 1] += Math.sin(u + 1.3) * t * 0.8; n[i + 2] += Math.cos(u) * t;
        const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; n[i] /= l; n[i + 1] /= l; n[i + 2] /= l; any = true;
      }
      if (any) P.needsUpdate = N.needsUpdate = true;
    }
    const X = this.car.root.position.x + c * x + s * z, Z = this.car.root.position.z - s * x + c * z;
    return { x: X, y: this.car.root.position.y + y, z: Z, deep, left: x, ahead: z };
  }

  step(dt) { this.t -= dt; }

  mend() {
    if (!this.parts || !this.sum) return;
    this.sum = 0;
    for (const { o, p0, n0 } of this.parts) { const { position: P, normal: N } = o.geometry.attributes; P.array.set(p0); N.array.set(n0); P.needsUpdate = N.needsUpdate = true; }
  }
}
