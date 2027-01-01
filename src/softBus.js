import * as THREE from 'three';
import { clamp } from './config.js';

// The city bus is made of butter. A blow does not dent it, it bends the whole of it: round a pole like a bagel, in on itself
// like an accordion, up in the middle like a caterpillar, and the roof comes down when it lands on it. All of it wobbles for
// a while after, and leans in the bends like jelly. Only the player's bus, only how it looks: the road and the walls still
// feel twelve straight metres.
// cf, cr: the nose and the tail pushed in (share of the half); sit: the roof down; tw: twisted along itself, rad at the ends;
// lean, nod: the top slides to the left, forwards (rad); arch: the middle up, rad over the whole length; bow: the ends round to the left
const KEYS = ['cf', 'cr', 'sit', 'tw', 'lean', 'nod', 'arch', 'bow'];
const LIM = { cf: [0, 0.58], cr: [0, 0.58], sit: [0, 0.5], tw: [-0.8, 0.8], lean: [-0.4, 0.4], nod: [-0.3, 0.3], arch: [-0.25, 1.5], bow: [-5.2, 5.2] };
const W = { cf: 14, cr: 14, sit: 13, tw: 8, lean: 6.5, nod: 6.5, arch: 7, bow: 7 }, Z = { cf: 0.35, cr: 0.35, sit: 0.3, tw: 0.2, lean: 0.16, nod: 0.16, arch: 0.2, bow: 0.2 };
const EPS = { cf: 0.002, cr: 0.002, sit: 0.002, tw: 0.002, lean: 0.002, nod: 0.002, arch: 0.002, bow: 0.002 };
const LITE = new URLSearchParams(globalThis.location?.search || '').get('lite') === '1';
const L = 12, FLOOR = 0.04, m4 = new THREE.Matrix4(), m3 = new THREE.Matrix3();

// A long flat panel cannot bend: the roof of the model is a dozen triangles. Every edge longer than max is halved, on both sides of it alike
function finer(g, max) {
  const count = g.attributes.position.count, names = Object.keys(g.attributes).filter((n) => !g.attributes[n].isInstancedBufferAttribute && !g.attributes[n].isInterleavedBufferAttribute && g.attributes[n].count === count);      // what each vertex has; what the whole car has (its look) goes over as it is
  const A = names.map((n) => g.attributes[n]), data = A.map((a) => Array.from(a.array)), size = A.map((a) => a.itemSize), P = data[names.indexOf('position')];
  let tris = g.index ? Array.from(g.index.array) : Array.from({ length: P.length / 3 }, (_, i) => i);
  const mid = new Map(), m2 = max * max;
  const at = g.attributes.position, X = []; for (let i = 0; i < count; i++) X.push(at.getX(i), at.getY(i), at.getZ(i));      // in metres, whatever the numbers are kept as
  const len2 = (i, j) => { const a = i * 3, b = j * 3, x = X[a] - X[b], y = X[a + 1] - X[b + 1], z = X[a + 2] - X[b + 2]; return x * x + y * y + z * z; };
  const half = (i, j) => {
    const k = i < j ? i * 4194304 + j : j * 4194304 + i; let m = mid.get(k);
    if (m === undefined) { m = P.length / 3; for (let c = 0; c < 3; c++) X.push((X[i * 3 + c] + X[j * 3 + c]) / 2); data.forEach((d, q) => { const n = size[q]; for (let c = 0; c < n; c++) d.push((d[i * n + c] + d[j * n + c]) / 2); }); mid.set(k, m); }
    return m;
  };
  for (let pass = 0; pass < 40; pass++) {
    const out = []; let cut = 0;
    for (let t = 0; t < tris.length; t += 3) {
      const a = tris[t], b = tris[t + 1], c = tris[t + 2], ab = len2(a, b), bc = len2(b, c), ca = len2(c, a), top = Math.max(ab, bc, ca);
      if (top <= m2) { out.push(a, b, c); continue; }
      cut++;
      if (top === ab) { const m = half(a, b); out.push(a, m, c, m, b, c); } else if (top === bc) { const m = half(b, c); out.push(a, b, m, a, m, c); } else { const m = half(c, a); out.push(a, b, m, m, b, c); }
    }
    tris = out; if (!cut) break;
  }
  if (!mid.size) return g;
  const o = new THREE.BufferGeometry(), N = g.attributes.normal?.array instanceof Float32Array ? data[names.indexOf('normal')] : null;
  if (N) for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; }
  for (const [n, a] of Object.entries(g.attributes)) { const q = names.indexOf(n); o.setAttribute(n, q < 0 ? a : new THREE.BufferAttribute(new a.array.constructor(data[q]), size[q], a.normalized)); }
  o.setIndex(tris); o.boundingSphere = g.boundingSphere; o.boundingBox = g.boundingBox;
  return o;
}

export class SoftBus {
  constructor(car) { this.car = car; this.on = false; this.p = null; this._v = [0, 0]; this._skip = 0; this.load(null, false); }

  // another car is taken (car.js): the bus keeps its shape with its pack
  save() { return this.on ? { p: this.p, zc: this.zc, za: this.za } : null; }
  load(o, on) {
    this.on = Boolean(on); this.parts = null; this._v = [this.car.vx || 0, this.car.vz || 0];
    this.p = o?.p || Object.fromEntries(KEYS.map((k) => [k, { x: 0, v: 0, set: 0, was: 0 }]));
    const hubs = this.car.hero?.info?.hubs; if (!this.on || !hubs) return;
    const zf = Math.max(...hubs.map((h) => h[2])), zr = Math.min(...hubs.map((h) => h[2]));
    this.zc = (zf + zr) / 2; this.za = (zf - zr) / 2;       // the middle between the axles, half the wheelbase
  }

  // the panels, each with a copy of its own: the same ones the dents would bend (dents.js)
  _take() {
    const D = this.car.dents, body = this.car.hero?.body; if (!body || (!D.parts && !D._take())) return false;
    body.updateWorldMatrix(true, false); const inv = m4.copy(body.matrixWorld).invert();
    this.parts = D.parts.map((part) => {
      if (!part.fine) { part.o.geometry = finer(part.o.geometry, LITE ? 1.0 : 0.7); part.p0 = null; part.fine = true; }
      if (!part.p0) D._own(part);
      const o = part.o; o.updateWorldMatrix(true, false); o.frustumCulled = false;
      const M = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld), e = M.elements, same = e.every((v, i) => Math.abs(v - (i % 5 ? 0 : 1)) < 1e-5);
      if (same) return { part, b: part.p0, n: part.n0, back: null };
      // a panel with a frame of its own: what it is in the frame of the body, and the way back
      const b = part.p0.slice(), n = part.n0.slice(), q = m3.setFromMatrix4(M).elements, v = new THREE.Vector3();
      for (let i = 0; i < b.length; i += 3) { v.fromArray(b, i).applyMatrix4(M).toArray(b, i); const x = n[i], y = n[i + 1], z = n[i + 2]; n[i] = q[0] * x + q[3] * y + q[6] * z; n[i + 1] = q[1] * x + q[4] * y + q[7] * z; n[i + 2] = q[2] * x + q[5] * y + q[8] * z; }
      return { part, b, n, back: M.clone().invert() };
    });
    return this.parts.length > 0;
  }

  _add(k, d) { const q = this.p[k], [a, b] = LIM[k]; q.set = clamp(q.set + d, a, b); }

  // The blow (as dents.js takes it): where it came, metres to the left and ahead of the middle, the way it pushes, how hard, m/s
  hit(lx, lz, nx, nz, speed) {
    const C = this.car, { W: HW, END } = C.size, c = Math.cos(C.yaw), s = Math.sin(C.yaw), dx = c * nx - s * nz, dz = s * nx + c * nz;
    const k = clamp((speed - 2.6) / 22, 0, 1.5), x = clamp(lx, -HW, HW), z = clamp(lz, -END, END), P = this.p, R = Math.random;
    if (Math.abs(z) > END - 1.5 && Math.abs(dz) > Math.abs(dx) * 0.7) {
      // on the nose or the tail: it goes in on itself, and a beam pushed on its end buckles, to the side and up in the middle
      const front = z > 0, side = Math.abs(x) > 0.35 ? Math.sign(x) : R() < 0.5 ? 1 : -1;
      this._add(front ? 'cf' : 'cr', 0.42 * k); this._add('bow', side * (0.22 * k + 1.5 * k * k)); this._add('arch', 0.1 * k + 0.55 * k * k); this._add('tw', (R() - 0.5) * 0.5 * k);
      P.nod.v -= Math.sign(z) * speed * 0.05; P.arch.v += speed * 0.07;
    } else {
      // from the side: it wraps round what it met. Hit in the middle, both ends come round; hit on an end, that end is pushed away
      const side = Math.sign(x) || 1, mid = Math.abs(z - this.zc) < 2.6;
      this._add('bow', side * (mid ? 1 : -0.6) * (0.3 * k + 2.6 * k * k)); this._add('tw', side * (z > this.zc ? 1 : -1) * 0.3 * k);
      P.lean.v -= side * speed * 0.06; P.bow.v += side * speed * 0.03;
    }
    P.sit.v += speed * 0.01; this._skip = 0;
    return { x: C.root.position.x + c * x + s * z, y: C.root.position.y + 0.9, z: C.root.position.z - s * x + c * z, deep: 0.1 + 0.3 * Math.min(1, k), left: x, ahead: z, hard: clamp((speed - 13.5) / 17, 0, 1) };
  }

  // down from a jump (v m/s): it sits down flat and sags; over on its side or its roof (tumble.js)
  land(v) { if (!this.on || v < 2.5) return; const k = clamp((v - 2.5) / 9, 0, 1.4); this._add('sit', 0.16 * k * k); this._add('arch', -0.12 * k); this.p.sit.v += v * 0.05; this.p.arch.v -= v * 0.06; }
  slam(kind, v) {
    if (!this.on) return; const k = clamp(v / 9, 0, 1.3);
    if (kind === 'roof') { this._add('sit', 0.3 * k); this.p.sit.v += v * 0.06; } else if (kind === 'side') { this._add('tw', (Math.random() < 0.5 ? -1 : 1) * 0.25 * k); this._add('bow', (Math.random() - 0.5) * 1.2 * k); this.p.lean.v += v * 0.08; }
  }

  mend() { if (!this.on) return; for (const k of KEYS) { const q = this.p[k]; q.x = q.v = q.set = 0; } this._apply(); }

  step(dt) {
    if (!this.on || !this.car.hero) return;
    const C = this.car, P = this.p, h = Math.min(dt, 0.05), c = Math.cos(C.yaw), s = Math.sin(C.yaw);
    // jelly: what the road does to the bus throws its top the other way
    const ax = (C.vx - this._v[0]) / Math.max(h, 1e-3), az = (C.vz - this._v[1]) / Math.max(h, 1e-3); this._v[0] = C.vx; this._v[1] = C.vz;
    const left = clamp(ax * c - az * s, -14, 14), ahead = clamp(ax * s + az * c, -14, 14);
    let live = false;
    for (let i = 0, n = Math.max(1, Math.ceil(h / 0.012)), t = h / n; i < n; i++) {
      for (const k of KEYS) {
        const q = P[k], w = W[k], push = k === 'lean' ? -0.34 * left : k === 'nod' ? -0.25 * ahead : 0;
        q.v += (-w * w * (q.x - q.set) - 2 * Z[k] * w * q.v + push) * t; q.x += q.v * t;
        const [a, b] = LIM[k]; if (q.x < a - 0.05) { q.x = a - 0.05; q.v = Math.max(0, q.v); } else if (q.x > b + 0.05) { q.x = b + 0.05; q.v = Math.min(0, q.v); }
      }
    }
    for (const k of KEYS) if (Math.abs(P[k].x - P[k].was) > EPS[k]) live = true;
    if (!live || (LITE && (this._skip ^= 1))) return;
    this._apply();
  }

  // every vertex from where it was made to where the butter has it now
  _apply() {
    if (!this.parts && !this._take()) return;
    const P = this.p, cf = Math.max(0, P.cf.x), cr = Math.max(0, P.cr.x), sit = Math.max(0, P.sit.x), tw = P.tw.x, lean = P.lean.x, nod = P.nod.x, ka = P.arch.x / L, kb = P.bow.x / L, zc = this.zc;
    for (const k of KEYS) P[k].was = P[k].x;
    const crush = cf > 1e-3 || cr > 1e-3, twist = Math.abs(tw) > 1e-3, arch = Math.abs(ka) > 1e-4, bow = Math.abs(kb) > 1e-4;
    const sa = this.za * (1 - (cf + cr) / 2), Ra = arch ? 1 / ka : 0, Rb = bow ? 1 / kb : 0, ya = arch ? Ra * Math.cos(ka * sa) : 0, xb = bow ? Rb * (1 - Math.cos(kb * sa)) : 0;
    // one point of the body: x left, y up, s ahead of the middle between the axles. Returns the turn of its frame too (for the normals)
    const map = (x, y, s, o) => {
      let ct = 1, st = 0, ca = 1, sn = 0, cb = 1, sb = 0;
      if (crush) { const c = s > 0 ? cf : cr, w = c * Math.min(1, Math.abs(s) / 4.5), rip = Math.sin(s * 7); s *= 1 - c; x *= 1 + 0.3 * w + 0.2 * w * rip * (y > 0.5 ? 1 : 0.3); y *= 1 + 0.07 * w * (1 - rip); }
      if (sit > 1e-3 && y > 0.9) { x *= 1 + 0.22 * sit * Math.min(1, (y - 0.9) / 2); y = 0.9 + (y - 0.9) * (1 - sit); }
      if (twist) { const t = (tw * s) / 6; ct = Math.cos(t); st = Math.sin(t); const h = y - 0.6, x1 = x * ct - h * st; y = 0.6 + x * st + h * ct; x = x1; }
      x += lean * y; s += nod * y;
      if (bow) { const f = kb * s, r = Rb - x; cb = Math.cos(f); sb = Math.sin(f); x = Rb - r * cb - xb; s = r * sb; }
      if (arch) { const f = ka * s, r = Ra + y; ca = Math.cos(f); sn = Math.sin(f); y = r * ca - ya; s = r * sn; }
      if (y < FLOOR) y = FLOOR + (y - FLOOR) * 0.05;       // what would go under the road lies down on it
      o[0] = x; o[1] = y; o[2] = s + zc; o[3] = ct; o[4] = st; o[5] = cb; o[6] = sb; o[7] = ca; o[8] = sn;
    };
    const o = new Float64Array(9), v = new THREE.Vector3();
    for (const { part, b, n, back } of this.parts) {
      const A = part.o.geometry.attributes, a = A.position.array, m = A.normal.array, q = back ? m3.setFromMatrix4(back).elements : null;
      for (let i = 0; i < b.length; i += 3) {
        map(b[i], b[i + 1], b[i + 2] - zc, o);
        let nx = n[i], ny = n[i + 1], nz = n[i + 2];
        if (twist) { const x = nx * o[3] - ny * o[4]; ny = nx * o[4] + ny * o[3]; nx = x; }
        if (bow) { const x = nx * o[5] + nz * o[6]; nz = -nx * o[6] + nz * o[5]; nx = x; }
        if (arch) { const y = ny * o[7] - nz * o[8]; nz = nz * o[7] + ny * o[8]; ny = y; }
        if (back) { v.set(o[0], o[1], o[2]).applyMatrix4(back).toArray(a, i); m[i] = q[0] * nx + q[3] * ny + q[6] * nz; m[i + 1] = q[1] * nx + q[4] * ny + q[7] * nz; m[i + 2] = q[2] * nx + q[5] * ny + q[8] * nz; }
        else { a[i] = o[0]; a[i + 1] = o[1]; a[i + 2] = o[2]; m[i] = nx; m[i + 1] = ny; m[i + 2] = nz; }
      }
      A.position.needsUpdate = A.normal.needsUpdate = true;
    }
    // the wheels go where the floor under them went (car.js adds it to where they stand)
    for (const w of this.car.wheels) { const B = w.basePos; map(B.x, B.y, B.z - zc, o); w.ox = o[0] - B.x - lean * B.y; w.oz = o[2] - B.z - nod * B.y; w.oyaw = Math.atan2(o[6], o[5]); }
    this.car.dents.sum = Math.max(this.car.dents.sum, KEYS.some((k) => Math.abs(P[k].set) > 0.01) ? 1 : 0);
  }
}
