import * as THREE from 'three';
import { clamp } from './config.js';

// Sheet metal that gives way: a blow pushes the panels in round the place it came from, and they stay so till the car is set
// down anew. Only the player's own car, only the parts within reach of the blow, only at the moment of the blow.
// Up to some 50 km/h it is a dent. Faster than that the car loses its shape: the nose or the tail is pushed in by up to
// three quarters of a metre over the whole width, the bonnet folds upwards, a side caves in as far as the seats.
const DEEP = 0.2, CRUSH = 0.75;       // the deepest dent, the deepest crush
const LITE = new URLSearchParams(globalThis.location?.search || '').get('lite') === '1';   // phones: no copies ahead of the first blow
const v = new THREE.Vector3(), at = new THREE.Vector3(), inv = new THREE.Matrix4(), root = new THREE.Matrix4(), q = new THREE.Matrix3();

export class Dents {
  constructor(car) { this.car = car; this.parts = null; this.sum = 0; this.t = 0; this.ahead(3); }

  ahead(sec) { this.warm = LITE ? undefined : sec; }

  // the panels that can bend. Nothing is copied yet: a panel gets its own vertices only when a blow first reaches it (_own)
  _take() {
    const body = this.car.hero?.body; if (!body) return false;
    this.parts = [];
    body.traverse((o) => {
      const P = o.geometry?.attributes.position, N = o.geometry?.attributes.normal;
      if (!o.isMesh || !P || !N || P.count < 50) return;
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      this.parts.push({ o, p0: null, n0: null, ball: o.geometry.boundingSphere });
    });
    return this.parts.length > 0;
  }

  // its own copy of what will bend, the rest is still shared with the traffic
  _own(part) {
    const o = part.o, g = new THREE.BufferGeometry(); for (const [n, a] of Object.entries(o.geometry.attributes)) g.setAttribute(n, a); g.setIndex(o.geometry.index);
    for (const n of ['position', 'normal']) {
      const a = o.geometry.attributes[n], f = new Float32Array(a.count * 3); for (let i = 0; i < a.count; i++) { f[i * 3] = a.getX(i); f[i * 3 + 1] = a.getY(i); f[i * 3 + 2] = a.getZ(i); }
      g.setAttribute(n, new THREE.BufferAttribute(f, 3));
    }
    g.boundingSphere = o.geometry.boundingSphere; o.geometry = g;
    part.p0 = g.attributes.position.array.slice(); part.n0 = g.attributes.normal.array.slice();
  }

  // the blow: where it came, metres to the left and ahead of the middle, the way it pushes (nx, nz of the world), how hard, m/s
  hit(lx, lz, nx, nz, speed) {
    if (speed < 2.6 || (this.t > 0 && speed < this.last * 1.3)) return null;
    if (this.car.soft?.on) { this.t = 0.18; this.last = speed; return this.car.soft.hit(lx, lz, nx, nz, speed); }      // the bus does not dent, it bends (softBus.js)
    if (!this.parts && !this._take()) return null;
    this.t = 0.18; this.last = speed;
    const { W, END } = this.car.size, c = Math.cos(this.car.yaw), s = Math.sin(this.car.yaw), dx = c * nx - s * nz, dz = s * nx + c * nz;
    const x = clamp(lx, -W, W), z = clamp(lz, -END, END), y = 0.42 + Math.random() * 0.25;
    // the ends give way as far as the wheels, a side as far as the seats
    const hubs = this.car.hero?.info?.hubs, wheel = hubs ? Math.min(...hubs.map((h) => END - Math.abs(h[2]) - h[3])) : 0.6, end = Math.abs(z) > END - 0.5 && Math.abs(dz) > Math.abs(dx) * 0.7;
    const most = end ? clamp(wheel - 0.04, DEEP, CRUSH) : 0.34, hard = clamp((speed - 13.5) / 17, 0, 1);
    const r = clamp(0.38 + speed * 0.045, 0.45, end ? 1.75 : 1.35), deep = (clamp((speed - 1.8) * 0.017, 0.015, DEEP) + (most - DEEP) * hard) * clamp(1.25 - this.sum * 0.08, 0.35, 1), lim = Math.max(0.3, deep * 1.15);
    this.sum += Math.min(deep, DEEP * 1.5) * 10; this.crushed = Math.max(this.crushed || 0, hard);
    this.car.root.updateWorldMatrix(true, false); root.copy(this.car.root.matrixWorld).invert();
    for (const part of this.parts) {
      const o = part.o; o.updateWorldMatrix(true, false);
      inv.multiplyMatrices(root, o.matrixWorld);          // the part -> the car
      const e = inv.elements, sc = Math.hypot(e[0], e[1], e[2]) || 1;
      // a panel out of reach of the blow is not touched at all
      if (v.copy(part.ball.center).applyMatrix4(inv).distanceTo(at.set(x, y, z)) > part.ball.radius * sc + r + 0.3) continue;
      if (!part.p0) this._own(part);
      const p0 = part.p0; q.setFromMatrix4(inv).transpose(); v.set(dx, -0.12, dz).applyMatrix3(q).normalize(); at.set(0, 1, 0).applyMatrix3(q).normalize();
      const P = o.geometry.attributes.position, N = o.geometry.attributes.normal, a = P.array, n = N.array; let any = false;
      for (let i = 0; i < a.length; i += 3) {
        const X = e[0] * a[i] + e[4] * a[i + 1] + e[8] * a[i + 2] + e[12] - x, Y = e[1] * a[i] + e[5] * a[i + 1] + e[9] * a[i + 2] + e[13] - y, Z = e[2] * a[i] + e[6] * a[i + 1] + e[10] * a[i + 2] + e[14] - z;
        const d = Math.sqrt(X * X + Y * Y * (1.7 - 0.9 * hard) + Z * Z) / r; if (d >= 1) continue;
        // creases: the sheet folds, it does not sink like dough
        const f = (1 - d * d) ** 2, w = 0.72 + 0.28 * Math.sin((X + z) * 17 + Y * 9) * Math.sin((Z + x) * 15 - Y * 13), h = (deep * f * w) / sc;
        const was = Math.hypot(a[i] - p0[i], a[i + 1] - p0[i + 1], a[i + 2] - p0[i + 2]) * sc, room = clamp(1 - was / lim, 0, 1);
        a[i] += v.x * h * room; a[i + 1] += v.y * h * room; a[i + 2] += v.z * h * room;
        // a hard one: what was pushed in has to go somewhere, the sheet above the bumper folds upwards in ridges
        if (hard > 0 && Y > 0.12) { const up = (h * room * hard * 0.5 * (0.35 + 0.65 * Math.abs(Math.sin((X * dz - Z * dx) * 3.1 + (X * dx + Z * dz) * 7.3))) * clamp(1.5 - Y, 0, 1)); a[i] += at.x * up; a[i + 1] += at.y * up; a[i + 2] += at.z * up; }
        const t = Math.min(0.55, deep * 5) * f * room, j = (X + z) * 23 + Y * 19, u = (Z + x) * 21 - Y * 17;
        n[i] += Math.sin(j) * t; n[i + 1] += Math.sin(u + 1.3) * t * 0.8; n[i + 2] += Math.cos(u) * t;
        const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; n[i] /= l; n[i + 1] /= l; n[i + 2] /= l; any = true;
      }
      if (any) P.needsUpdate = N.needsUpdate = true;
    }
    const X = this.car.root.position.x + c * x + s * z, Z = this.car.root.position.z - s * x + c * z;
    return { x: X, y: this.car.root.position.y + y, z: Z, deep, left: x, ahead: z, hard };
  }

  step(dt) {
    this.t -= dt;
    // the copies are made ahead, one panel in a quiet frame, so that the first blow costs nothing extra
    if (this.warm === undefined || (this.warm -= dt) > 0) return;
    if (!this.parts && !this._take()) { this.warm = 1; return; }
    const part = this.parts.find((q) => !q.p0); if (!part) { this.warm = undefined; return; }
    this._own(part); this.warm = 0.25;
  }

  mend() {
    this.crushed = 0;
    if (!this.parts || !this.sum) return;
    this.sum = 0;
    for (const { o, p0, n0 } of this.parts) { if (!p0) continue; const { position: P, normal: N } = o.geometry.attributes; P.array.set(p0); N.array.set(n0); P.needsUpdate = N.needsUpdate = true; }
  }
}
